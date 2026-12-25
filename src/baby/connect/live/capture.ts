/**
 * Simon Baby Connect — performance MIDI capture (SIMON-CONNECT-PERFORMANCE-002).
 *
 * Count-in and recording transport over the authoritative SharedClock. Every
 * captured event is timestamped twice: exact rational quarter-beats relative
 * to the take's start (structural, replay-safe across tempo changes) and
 * monotonic host ms (real-world evidence). Original takes are frozen at
 * commit time; every edit lives in an explicit derived-take patch list, so
 * source takes remain unchanged.
 *
 * Recording state machine:
 *   idle -> counting_in -> recording -> review -> idle (host commits or not)
 *                       \-> cancelled (from counting_in or recording)
 *
 * Bounded by construction: max takes, max events per take, max derived takes
 * and edits. The engine revalidates the Timebase it is given and never
 * invents timing facts. The host supplies each ClockSnapshot; no wall clock
 * is consulted here.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { addRat, cmpRat, makeRat, mulRat, subRat, type RatValue } from "../../../core/rational.js";
import { barBeatToQuarterBeats, quarterBeatsToSeconds, validateTimebase, type Timebase, type TimeMeter } from "../../shared/index.js";
import type { ClockSnapshot, SharedClock } from "./clock.js";
import { quantizeBeatPreservingExpression } from "./clock.js";
import type { Midi1Event } from "./midi.js";

export type CaptureState =
  | "idle"
  | "counting_in"
  | "recording"
  | "review"
  | "cancelled";

export type CapturedEventKind =
  | "noteOn"
  | "noteOff"
  | "controlChange"
  | "pitchBend"
  | "channelPressure"
  | "programChange"
  | "polyPressure";

/** One timestamped, frozen capture event. `beat` is relative to take start (0 = downbeat of recording). */
export interface CapturedEvent {
  readonly id: string;
  readonly kind: CapturedEventKind;
  /** Channel 0..15. */
  readonly channel: number;
  /** Note number or controller number 0..127. */
  readonly key: number;
  /** Velocity / CC value / pressure 0..127; pitch bend 0..16383. */
  readonly value: number;
  /** Exact rational quarter-beat offset from take start. */
  readonly beat: RatValue;
  readonly hostMs: number;
  /** Source endpoint id ("virtual:*" for software fixtures). */
  readonly sourceId: string;
}

export type CaptureErrorCode =
  | "WRONG_STATE"
  | "NOT_RECORDING"
  | "TAKE_FULL"
  | "TOO_MANY_TAKES"
  | "INVALID_COUNT_IN"
  | "INVALID_EVENT"
  | "UNKNOWN_TAKE"
  | "INVALID_EDIT"
  | "EDIT_BUDGET_EXCEEDED"
  | "COUNT_IN_UNFINISHED";

export interface CapturedTake {
  readonly id: string;
  readonly index: number;
  readonly sourceId: string;
  /** Exact beat position where recording began on the authoritative clock. */
  readonly startedAtBeat: RatValue;
  readonly timebase: Timebase;
  readonly meter: TimeMeter;
  readonly startedHostMs: number;
  readonly endedHostMs: number;
  readonly events: readonly CapturedEvent[];
}

export type DerivedEdit =
  | { readonly kind: "quantize"; readonly grid: RatValue; readonly mode?: "floor" | "nearest"; readonly preserveOffset?: RatValue }
  | { readonly kind: "transpose"; readonly semitones: number }
  | { readonly kind: "velocityScale"; readonly factor: number }
  | { readonly kind: "trim"; readonly startBeat: RatValue; readonly endBeat: RatValue };

export interface DerivedTake {
  readonly id: string;
  readonly schema: "simon.connect.derived-take.v1";
  readonly from: string;
  readonly edits: readonly DerivedEdit[];
  readonly events: readonly CapturedEvent[];
  readonly createdAt: string;
}

export const CAPTURE_LIMITS = Object.freeze({
  maxTakes: 64,
  maxEventsPerTake: 4096,
  maxDerivedTakes: 64,
  maxDerivedEdits: 8,
  countInBarsMin: 1,
  countInBarsMax: 8,
});

export interface CaptureEngineOptions {
  readonly maxTakes?: number;
  readonly maxEventsPerTake?: number;
  readonly maxDerivedTakes?: number;
  readonly maxDerivedEdits?: number;
}

export interface CountInConfig {
  readonly meter: TimeMeter;
  /** Positive integer 1..8 measures of count-in before the recording downbeat. */
  readonly bars: number;
}

const RECORDABLE: ReadonlySet<Midi1Event["kind"]> = new Set([
  "noteOn",
  "noteOff",
  "controlChange",
  "pitchBend",
  "channelPressure",
  "programChange",
  "polyPressure",
]);

function eventFromMidi1(ev: Midi1Event): CapturedEventKind | null {
  return RECORDABLE.has(ev.kind) ? (ev.kind as CapturedEventKind) : null;
}

function captureFields(ev: Extract<Midi1Event, { kind: CapturedEventKind }>): { channel: number; key: number; value: number } {
  if (ev.kind === "controlChange") return { channel: ev.channel, key: ev.controller, value: ev.value };
  if (ev.kind === "programChange") return { channel: ev.channel, key: 0, value: ev.program };
  if (ev.kind === "polyPressure") return { channel: ev.channel, key: ev.note, value: ev.pressure };
  if (ev.kind === "channelPressure") return { channel: ev.channel, key: 0, value: ev.pressure };
  if (ev.kind === "pitchBend") return { channel: ev.channel, key: 0, value: ev.value };
  return { channel: ev.channel, key: ev.note, value: ev.velocity };
}

/** Recording-session state held between arming and review. */
interface ActiveCapture {
  readonly meter: TimeMeter;
  readonly sourceId: string;
  readonly startedAtBeat: RatValue;
  readonly startedHostMs: number;
  readonly events: CapturedEvent[];
  /** Open (un-note-offed) notes: key `${channel}:${note}` -> event id. */
  readonly openNotes: Map<string, string>;
}

type CaptureOutcome<T> = { readonly ok: true; readonly result: T } | { readonly ok: false; readonly code: CaptureErrorCode; readonly message: string };

/**
 * Performance capture engine. One engine owns one recording session at a
 * time; the authoritative SharedClock is the only timing authority. The host
 * polls `tick(snapshot)` (which it builds from its own monotonic ms) and
 * feeds deterministically decoded MIDI events from `LiveMidiSession.drain()`.
 */
export class CaptureEngine {
  private readonly timebase: Timebase;
  private readonly limits: Required<CaptureEngineOptions>;
  private state: CaptureState = "idle";
  private readonly takes: CapturedTake[] = [];
  private readonly derived: DerivedTake[] = [];
  private active: ActiveCapture | null = null;
  private countInEndBeat: RatValue | null = null;

  /** Read-only observation for hosts/integration (no mutation authority). */
  get captureState(): CaptureState {
    return this.state;
  }

  /** Count of frozen takes taken so far (read-only observation). */
  get takenCount(): number {
    return this.takes.length;
  }
  private lastEventCounter = 0;
  private takeCounter = 0;

  constructor(timebase: Timebase, options: CaptureEngineOptions = {}) {
    this.timebase = validateTimebase(timebase);
    const maxTakes = options.maxTakes ?? CAPTURE_LIMITS.maxTakes;
    const maxEvents = options.maxEventsPerTake ?? CAPTURE_LIMITS.maxEventsPerTake;
    const maxDerived = options.maxDerivedTakes ?? CAPTURE_LIMITS.maxDerivedTakes;
    const maxEdits = options.maxDerivedEdits ?? CAPTURE_LIMITS.maxDerivedEdits;
    for (const [label, v] of [
      ["maxTakes", maxTakes],
      ["maxEventsPerTake", maxEvents],
      ["maxDerivedTakes", maxDerived],
      ["maxDerivedEdits", maxEdits],
    ] as const) {
      if (!Number.isInteger(v) || v < 1) throw new Error(`INVALID_CAPTURE: ${label} must be a positive integer`);
    }
    this.limits = { maxTakes, maxEventsPerTake: maxEvents, maxDerivedTakes: maxDerived, maxDerivedEdits: maxEdits };
  }

  get currentState(): CaptureState {
    return this.state;
  }

  get validatedTimebase(): Timebase {
    return this.timebase;
  }

  /** Host pulse. Drives the count-in boundary and keeps the last observed beat snapshot. */
  tick(snapshot: ClockSnapshot): { readonly state: CaptureState; readonly countInBeatsRemaining: RatValue | null; readonly recordingStarted: boolean } {
    if (this.state === "counting_in" && this.countInEndBeat && this.active) {
      const remaining = subRat(this.countInEndBeat, snapshot.beats);
      if (cmpRat(remaining, makeRat(0, 1)) <= 0) {
        // Recording downbeat reached: restart the capture window exactly here.
        const meter = this.active.meter;
        const sourceId = this.active.sourceId;
        const completed = this.active.events.length;
        void completed;
        this.active = {
          meter,
          sourceId,
          startedAtBeat: this.countInEndBeat,
          startedHostMs: snapshot.hostMs,
          events: [],
          openNotes: new Map(),
        };
        this.countInEndBeat = null;
        this.state = "recording";
        return { state: this.state, countInBeatsRemaining: makeRat(0, 1), recordingStarted: true };
      }
      return { state: this.state, countInBeatsRemaining: remaining, recordingStarted: false };
    }
    return { state: this.state, countInBeatsRemaining: null, recordingStarted: false };
  }

  /**
   * Begin a count-in of `bars` measures of `meter`. The count-in occupies
   * [currentBeat, currentBeat + bars*beatsPerBar); recording starts exactly
   * on the boundary. Requires a playing transport and an idle engine.
   */
  armCountIn(clock: SharedClock, config: CountInConfig, hostMs: number, sourceId = "virtual"): CaptureOutcome<{ readonly recordingStartsAtBeat: RatValue; readonly countInBeats: RatValue }> {
    if (this.state !== "idle") {
      return { ok: false, code: "WRONG_STATE", message: `capture engine is '${this.state}', needs idle to arm` };
    }
    const meter = config.meter;
    const meterProblem = validateMeterShape(meter);
    if (meterProblem) return { ok: false, code: "INVALID_COUNT_IN", message: meterProblem };
    if (!Number.isInteger(config.bars) || config.bars < CAPTURE_LIMITS.countInBarsMin || config.bars > CAPTURE_LIMITS.countInBarsMax) {
      return { ok: false, code: "INVALID_COUNT_IN", message: `count-in bars must be ${CAPTURE_LIMITS.countInBarsMin}..${CAPTURE_LIMITS.countInBarsMax}` };
    }
    if (this.takes.length >= this.limits.maxTakes) {
      return { ok: false, code: "TOO_MANY_TAKES", message: `take budget (${this.limits.maxTakes}) reached` };
    }
    const snap = clock.snapshot(hostMs);
    if (snap.transport !== "playing") {
      return { ok: false, code: "WRONG_STATE", message: `clock transport is '${snap.transport}'; start the transport before arming` };
    }
    const endBeat = addRat(snap.beats, mulRat(quarterBeatsPerBar(meter), makeRat(config.bars, 1)));
    this.active = {
      meter: { ...meter },
      sourceId,
      startedAtBeat: snap.beats,
      startedHostMs: hostMs,
      events: [],
      openNotes: new Map(),
    };
    this.countInEndBeat = endBeat;
    this.state = "counting_in";
    return { ok: true, result: { recordingStartsAtBeat: endBeat, countInBeats: subRat(endBeat, snap.beats) } };
  }

  /** Arm recording immediately (no count-in). Requires playing transport and idle engine. */
  armImmediate(clock: SharedClock, hostMs: number, meter: TimeMeter, sourceId = "virtual"): CaptureOutcome<{ readonly recordingStartsAtBeat: RatValue }> {
    if (this.state !== "idle") return { ok: false, code: "WRONG_STATE", message: `capture engine is '${this.state}', needs idle` };
    const meterProblem = validateMeterShape(meter);
    if (meterProblem) return { ok: false, code: "INVALID_COUNT_IN", message: meterProblem };
    if (this.takes.length >= this.limits.maxTakes) return { ok: false, code: "TOO_MANY_TAKES", message: `take budget (${this.limits.maxTakes}) reached` };
    const snap = clock.snapshot(hostMs);
    if (snap.transport !== "playing") return { ok: false, code: "WRONG_STATE", message: `clock transport is '${snap.transport}'` };
    this.active = {
      meter: { ...meter },
      sourceId,
      startedAtBeat: snap.beats,
      startedHostMs: hostMs,
      events: [],
      openNotes: new Map(),
    };
    this.countInEndBeat = null;
    this.state = "recording";
    return { ok: true, result: { recordingStartsAtBeat: snap.beats } };
  }

  /** Record one inbound MIDI event against the current clock position. */
  record(clock: SharedClock, ev: Midi1Event, hostMs: number, sourceId?: string): CaptureOutcome<CapturedEvent> {
    if (this.state !== "recording" || !this.active) {
      return { ok: false, code: "NOT_RECORDING", message: `capture engine is '${this.state}'` };
    }
    const kind = eventFromMidi1(ev);
    if (!kind) return { ok: false, code: "INVALID_EVENT", message: `event kind '${ev.kind}' is not a recordable performance event` };
    const fields = captureFields(ev as Extract<Midi1Event, { kind: CapturedEventKind }>);
    const check = checkValue(kind, fields.key, fields.value);
    if (check) return { ok: false, code: "INVALID_EVENT", message: check };
    if (this.active.events.length >= this.limits.maxEventsPerTake) {
      return { ok: false, code: "TAKE_FULL", message: `take budget (${this.limits.maxEventsPerTake} events) reached; stop or cancel this take` };
    }
    const snap = clock.snapshot(hostMs);
    const beat = subRat(snap.beats, this.active.startedAtBeat);
    const event: CapturedEvent = Object.freeze({
      id: `ev.${++this.lastEventCounter}`,
      kind,
      channel: fields.channel,
      key: fields.key,
      value: fields.value,
      beat: Object.freeze({ ...beat }),
      hostMs,
      sourceId: sourceId ?? this.active.sourceId,
    });
    this.active.events.push(event);
    return { ok: true, result: event };
  }

  /** Finish the active take into review. Refuses mid-count-in (cancel instead). */
  stopReview(hostMs: number): CaptureOutcome<CapturedTake> {
    if (this.state === "counting_in") {
      return { ok: false, code: "COUNT_IN_UNFINISHED", message: "count-in must finish or be cancelled before review" };
    }
    if (this.state !== "recording" || !this.active) {
      return { ok: false, code: "WRONG_STATE", message: `capture engine is '${this.state}'` };
    }
    const active = this.active;
    const take: CapturedTake = Object.freeze({
      id: `take.${++this.takeCounter}`,
      index: this.takes.length + 1,
      sourceId: active.sourceId,
      startedAtBeat: Object.freeze({ ...active.startedAtBeat }),
      timebase: this.timebase,
      meter: Object.freeze({ ...active.meter }),
      startedHostMs: active.startedHostMs,
      endedHostMs: hostMs,
      events: Object.freeze([...active.events]),
    });
    this.takes.push(take);
    this.active = null;
    this.countInEndBeat = null;
    this.state = "review";
    return { ok: true, result: take };
  }

  /** Cancel the active count-in or recording; active events are discarded. */
  cancel(): { readonly ok: true; readonly discardedEvents: number } {
    const discardedEvents = this.active?.events.length ?? 0;
    this.active = null;
    this.countInEndBeat = null;
    this.state = "cancelled";
    return { ok: true, discardedEvents };
  }

  /** Explicit acknowledgement that 'cancelled' was observed; returns the engine to idle. */
  acknowledgeCancelled(): void {
    if (this.state === "cancelled") this.state = "idle";
  }

  /** Return to idle after review. The take list is unaffected. */
  resetToIdle(): void {
    this.state = "idle";
  }

  list(): readonly CapturedTake[] {
    return [...this.takes];
  }

  get(takeId: string): CapturedTake | undefined {
    return this.takes.find((t) => t.id === takeId);
  }

  /**
   * Derive an edited take. The original take is never modified; edits are
   * recorded explicitly and replayed in order over a copy of the events.
   */
  derive(takeId: string, edits: readonly DerivedEdit[]): CaptureOutcome<DerivedTake> {
    const original = this.get(takeId);
    if (!original) return { ok: false, code: "UNKNOWN_TAKE", message: `no take '${takeId}'` };
    if (edits.length > this.limits.maxDerivedEdits) {
      return { ok: false, code: "EDIT_BUDGET_EXCEEDED", message: `edit budget is ${this.limits.maxDerivedEdits}` };
    }
    if (this.derived.length >= this.limits.maxDerivedTakes) {
      return { ok: false, code: "EDIT_BUDGET_EXCEEDED", message: `derived-take budget (${this.limits.maxDerivedTakes}) reached` };
    }
    for (const edit of edits) {
      const problem = validateEdit(edit);
      if (problem) return { ok: false, code: "INVALID_EDIT", message: problem };
    }
    let events: CapturedEvent[] = [...original.events];
    for (const edit of edits) events = applyEdit(edit, events);
    const derived: DerivedTake = Object.freeze({
      id: `derived.${this.derived.length + 1}`,
      schema: "simon.connect.derived-take.v1",
      from: takeId,
      edits: Object.freeze([...edits]),
      events: Object.freeze(events),
      // Deterministic label, not a wall-clock claim: host may supply its own.
      createdAt: `hostMs-host-supplied;take=${takeId}`,
    });
    this.derived.push(derived);
    return { ok: true, result: derived };
  }

  listDerived(): readonly DerivedTake[] {
    return [...this.derived];
  }

  get stats(): { readonly state: CaptureState; readonly takes: number; readonly derived: number; readonly eventsRecorded: number; readonly openNotes: number } {
    return {
      state: this.state,
      takes: this.takes.length,
      derived: this.derived.length,
      eventsRecorded: this.takes.reduce((acc, t) => acc + t.events.length, 0),
      openNotes: this.active?.openNotes.size ?? 0,
    };
  }
}

function checkValue(kind: CapturedEventKind, key: number, value: number): string | null {
  if (!Number.isInteger(key) || key < 0 || key > 127 && kind !== "pitchBend") {
    if (kind !== "programChange" && kind !== "channelPressure" && kind !== "pitchBend") {
      return `key must be integer 0..127 for ${kind}, got ${String(key)}`;
    }
  }
  if (kind === "pitchBend") {
    if (!Number.isInteger(value) || value < 0 || value > 16383) return `pitch bend value must be integer 0..16383, got ${String(value)}`;
  } else if (!Number.isInteger(value) || value < 0 || value > 127) {
    return `value must be integer 0..127 for ${kind}, got ${String(value)}`;
  }
  return null;
}

function validateEdit(edit: DerivedEdit): string | null {
  switch (edit.kind) {
    case "quantize":
      return !(edit.grid.n > 0) ? "quantize grid must be positive" : null;
    case "transpose":
      return !Number.isInteger(edit.semitones) || edit.semitones < -96 || edit.semitones > 96
        ? "transpose must be integer -96..96 semitones"
        : null;
    case "velocityScale":
      return !Number.isFinite(edit.factor) || edit.factor <= 0 || edit.factor > 4
        ? "velocityScale factor must be in (0, 4]"
        : null;
    case "trim":
      return cmpRat(edit.startBeat, edit.endBeat) >= 0 ? "trim startBeat must be < endBeat" : null;
  }
}

function applyEdit(edit: DerivedEdit, events: CapturedEvent[]): CapturedEvent[] {
  switch (edit.kind) {
    case "transpose":
      return events.map((e) =>
        e.kind === "noteOn" || e.kind === "noteOff" ? { ...e, key: Math.min(127, Math.max(0, e.key + edit.semitones)) } : e
      );
    case "velocityScale":
      return events.map((e) =>
        e.kind === "noteOn" || e.kind === "noteOff"
          ? { ...e, value: Math.round(Math.min(127, Math.max(0, e.value * edit.factor))) }
          : e
      );
    case "trim":
      return events.filter((e) => e.kind !== "noteOn" || (cmpRat(e.beat, edit.startBeat) >= 0 && cmpRat(e.beat, edit.endBeat) < 0));
    case "quantize":
      return events.map((e) => ({
        ...e,
        beat: quantizeBeatPreservingExpression(e.beat, { grid: edit.grid, mode: edit.mode ?? "nearest", preserveOffset: edit.preserveOffset }),
      }));
  }
}

/** Exact quarter-beats per bar for the shared meter shape. */
function quarterBeatsPerBar(meter: TimeMeter): RatValue {
  return subRat(barBeatToQuarterBeats(2, 1, meter), barBeatToQuarterBeats(1, 1, meter));
}

/** Shape check for TimeMeter; returns an error message or null. */
function validateMeterShape(meter: TimeMeter): string | null {
  if (!Number.isInteger(meter.num) || meter.num < 1 || meter.num > 64) return "meter.num must be integer 1..64";
  if (!Number.isInteger(meter.den) || meter.den < 1 || meter.den > 64) return "meter.den must be integer 1..64";
  if (meter.beatUnit !== "quarter" && meter.beatUnit !== "meter_denominator") return "meter.beatUnit must be 'quarter' or 'meter_denominator'";
  return null;
}

/** Seconds duration of a captured beat span under a take's timebase (exact rational). */
export function capturedBeatSeconds(beat: RatValue, timebase: Timebase): RatValue {
  return quarterBeatsToSeconds(beat, timebase.tempoBpm);
}
