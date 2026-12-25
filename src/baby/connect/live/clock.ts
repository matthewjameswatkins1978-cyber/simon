/**
 * Simon Baby Connect — the shared authoritative timing contract.
 *
 * One clock exposes every live domain over the existing exact-rational
 * `Timebase`:
 *   - monotonic host time (ms, never wall-clock Date.now)
 *   - audio sample time (integer frame index)
 *   - exact musical time (quarter-beat rational)
 *   - MIDI clock time (24 PPQ ticks)
 *   - video frame time
 *   - lighting cue time (seconds)
 *   - OSC timetag seconds (NTP epoch offset supplied by the host)
 *
 * Layout mirrors the accepted Stage B model: pure rational conversions for
 * structural time, float sampling at the exact presentation instant. No
 * interpreter execution, allocation-free requirement, or real-time guarantee
 * is claimed here — this is the authoritative *contract* host adapters drive.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { addRat, assertCanonicalRat, assertPositiveRat, cmpRat, makeRat, mulRat, subRat, type RatValue } from "../../../core/rational.js";
import { quarterBeatsToSeconds, validateTimebase, type Timebase } from "../../shared/index.js";
import { beatsToSeconds, secondsToBeats, secondsToFrames, secondsToSamples } from "../time.js";

export const MIDI_CLOCK_PPQ = 24;

export type ClockDomain =
  | "host_ms"
  | "audio_sample"
  | "musical_beat"
  | "midi_clock"
  | "video_frame"
  | "lighting_cue"
  | "osc_timetag";

/** Explicit clock ownership: exactly one domain is authoritative at a time. */
export type ClockOwner = "host" | "audio" | "midi" | "manual";

export type TransportState = "stopped" | "playing" | "paused";

export type LateEventPolicy = "fire" | "drop" | "refuse";

export interface TempoPoint {
  readonly beat: RatValue;
  readonly bpm: RatValue;
}

export interface GroovePoint {
  readonly beat: RatValue;
  /** Rational offset added to the sounding beat at/after `beat`. */
  readonly offsetBeats: RatValue;
}

export interface SharedClockOptions {
  readonly owner?: ClockOwner;
  readonly tempoMap?: readonly TempoPoint[];
  readonly grooveMap?: readonly GroovePoint[];
  /** Host-reported offset between monotonic host ms and OSC/NTP seconds. */
  readonly oscEpochOffsetMs?: number;
  /** Events later than this are subject to `latePolicy` (default 50 ms). */
  readonly lateToleranceMs?: number;
  /** Bound for the in-memory schedule. */
  readonly maxScheduledEvents?: number;
}

export interface ClockSnapshot {
  readonly hostMs: number;
  readonly transport: TransportState;
  readonly owner: ClockOwner;
  /** Seconds elapsed on the current transport origin (paused time excluded). */
  readonly transportSeconds: number;
  /** Exact rational quarter-beat position (including paused offset). */
  readonly beats: RatValue;
  /** Sounding beat after the groove map (preserves expressive timing). */
  readonly soundingBeats: RatValue;
  readonly midiClockTicks: number;
  readonly audioSample: number;
  readonly videoFrame: number;
  readonly lightingCueSeconds: number;
  readonly oscTimetagSeconds: number;
}

export interface DriftEstimate {
  readonly ok: true;
  readonly samples: number;
  /** Slave drift relative to master in parts per million (positive = slave faster). */
  readonly driftPpm: number;
  /** Observed residual RMS in domain units. */
  readonly rmsResidual: number;
  readonly maxResidual: number;
  readonly windowStart: number;
  readonly windowEnd: number;
}

export interface DriftRefusal {
  readonly ok: false;
  readonly code: "INSUFFICIENT_SAMPLES" | "NON_MONOTONIC" | "NON_FINITE";
  readonly message: string;
}

export interface ClockObservation {
  readonly hostMs: number;
  /** Observed value in the compared domain (e.g. midi clock ms or audio sample). */
  readonly domainValue: number;
  /** Domain units per second (e.g. audio sampleRate, 24 MIDI clocks/s, 1000 for ms). */
  readonly domainUnitsPerSecond: number;
}

export interface ScheduledEvent<T = unknown> {
  readonly id: string;
  readonly atBeat: RatValue;
  readonly priority: number;
  readonly payload: T;
}

export interface DueEvent<T = unknown> {
  readonly event: ScheduledEvent<T>;
  readonly latenessMs: number;
  readonly action: "fire" | "dropped";
}

export interface SchedulePollResult<T = unknown> {
  readonly due: readonly DueEvent<T>[];
  readonly dropped: number;
  readonly refused: number;
}

export interface QuantizeOptions {
  readonly grid: RatValue;
  readonly mode?: "floor" | "nearest";
  /** Keep a bounded slice of the performer's microtiming around the grid. */
  readonly preserveOffset?: RatValue;
  /** Maximum distance from the grid still accepted; larger values pass through. */
  readonly catchWindow?: RatValue;
}

function assertNonNegativeFinite(v: number, label: string): void {
  if (!Number.isFinite(v) || v < 0) throw new Error(`INVALID_CLOCK: ${label} must be finite and >= 0, got ${String(v)}`);
}

/** Bounded robust drift estimator: least-squares slope over a bounded window. */
export function estimateClockDrift(observations: readonly ClockObservation[], maxSamples = 256): DriftEstimate | DriftRefusal {
  if (!Array.isArray(observations) || observations.length < 2) {
    return { ok: false, code: "INSUFFICIENT_SAMPLES", message: "at least two observations are required" };
  }
  const slice = observations.length > maxSamples ? observations.slice(observations.length - maxSamples) : observations;
  let n = 0;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  let prevX = -Infinity;
  for (const o of slice) {
    if (!Number.isFinite(o.hostMs) || !Number.isFinite(o.domainValue) || !Number.isFinite(o.domainUnitsPerSecond) || o.domainUnitsPerSecond <= 0) {
      return { ok: false, code: "NON_FINITE", message: "observation contains a non-finite or non-positive value" };
    }
    if (o.hostMs <= prevX) {
      return { ok: false, code: "NON_MONOTONIC", message: "hostMs must be strictly increasing" };
    }
    prevX = o.hostMs;
    // Compare expected master-domain units per ms with observed units per ms.
    const y = o.domainValue / (o.domainUnitsPerSecond / 1000);
    const x = o.hostMs;
    n += 1;
    sx += x;
    sy += y;
    sxx += x * x;
    sxy += x * y;
  }
  const denom = n * sxx - sx * sx;
  if (!Number.isFinite(denom) || denom === 0) {
    return { ok: false, code: "NON_FINITE", message: "degenerate observation window" };
  }
  const slope = (n * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / n;
  let sumSq = 0;
  let maxResidual = 0;
  for (const o of slice) {
    const y = o.domainValue / (o.domainUnitsPerSecond / 1000);
    const residual = Math.abs((slope * o.hostMs + intercept) - y);
    sumSq += residual * residual;
    if (residual > maxResidual) maxResidual = residual;
  }
  return {
    ok: true,
    samples: n,
    driftPpm: Math.round((slope - 1) * 1e6),
    rmsResidual: Math.sqrt(sumSq / n),
    maxResidual,
    windowStart: slice[0]!.hostMs,
    windowEnd: slice[slice.length - 1]!.hostMs,
  };
}

/** Tap tempo: median of bounded inter-tap intervals, refusing wild taps. */
export class TapTempoEstimator {
  private readonly taps: number[] = [];
  private readonly maxTaps: number;
  private readonly minIntervalMs: number;
  private readonly maxIntervalMs: number;

  constructor(options: { readonly maxTaps?: number; readonly minIntervalMs?: number; readonly maxIntervalMs?: number } = {}) {
    this.maxTaps = options.maxTaps ?? 8;
    this.minIntervalMs = options.minIntervalMs ?? 120;
    this.maxIntervalMs = options.maxIntervalMs ?? 4000;
  }

  tap(hostMs: number): { readonly ok: true; readonly bpm: RatValue } | { readonly ok: false; readonly code: "INVALID_TAP" | "NEED_MORE_TAPS"; readonly message: string } {
    if (!Number.isFinite(hostMs)) return { ok: false, code: "INVALID_TAP", message: "tap time must be finite" };
    const last = this.taps[this.taps.length - 1];
    if (last !== undefined) {
      const dt = hostMs - last;
      if (dt < this.minIntervalMs || dt > this.maxIntervalMs) {
        return { ok: false, code: "INVALID_TAP", message: `tap interval ${dt.toFixed(1)}ms outside [${this.minIntervalMs}, ${this.maxIntervalMs}]ms` };
      }
    }
    this.taps.push(hostMs);
    if (this.taps.length > this.maxTaps) this.taps.shift();
    if (this.taps.length < 2) return { ok: false, code: "NEED_MORE_TAPS", message: "at least two valid taps are required" };
    const intervals: number[] = [];
    for (let i = 1; i < this.taps.length; i++) intervals.push(this.taps[i]! - this.taps[i - 1]!);
    intervals.sort((a, b) => a - b);
    const mid = intervals.length >> 1;
    const median = intervals.length % 2 === 0 ? (intervals[mid - 1]! + intervals[mid]!) / 2 : intervals[mid]!;
    // bpm = 60000 / medianMs, represented as a canonical rational in integer 0.01 BPM.
    const centi = Math.round((60000 / median) * 100);
    return { ok: true, bpm: makeRat(centi, 100) };
  }

  reset(): void {
    this.taps.length = 0;
  }

  get tapCount(): number {
    return this.taps.length;
  }
}

function grooveOffsetAt(beat: RatValue, grooveMap: readonly GroovePoint[]): RatValue {
  let offset: RatValue = makeRat(0, 1);
  for (const g of grooveMap) {
    if (cmpRat(g.beat, beat) <= 0) offset = g.offsetBeats;
    else break;
  }
  return offset;
}

function tempoAt(beat: RatValue, tempoMap: readonly TempoPoint[] | undefined, fallback: RatValue): RatValue {
  if (!tempoMap || tempoMap.length === 0) return fallback;
  let bpm = tempoMap[0]!.bpm;
  for (const point of tempoMap) {
    if (cmpRat(point.beat, beat) <= 0) bpm = point.bpm;
    else break;
  }
  return bpm;
}

/**
 * SharedClock: authoritative transport + conversion + scheduler state.
 *
 * `tick(hostMs)` is the only mutating time input. Everything else derives from
 * the exact rational beat position, so frame/audio/lighting consumers observe
 * the same musical instant without per-frame accumulation drift.
 */
export class SharedClock<T = unknown> {
  private readonly timebase: Timebase;
  private readonly options: {
    owner: ClockOwner;
    oscEpochOffsetMs: number;
    lateToleranceMs: number;
    maxScheduledEvents: number;
    tempoMap?: readonly TempoPoint[];
    grooveMap?: readonly GroovePoint[];
  };
  private transport: TransportState = "stopped";
  private anchorHostMs = 0;
  private anchorBeat: RatValue = makeRat(0, 1);
  private pausedHostMs: number | null = null;
  private lastHostMs = 0;
  private tempoOverride: RatValue | null = null;
  private scheduleItems: ScheduledEvent<T>[] = [];
  private readonly tempoMap?: readonly TempoPoint[];
  private readonly grooveMap: readonly GroovePoint[];

  constructor(timebase: Timebase, options: SharedClockOptions = {}) {
    this.timebase = validateTimebase(timebase);
    this.tempoMap = options.tempoMap ? [...options.tempoMap].sort((a, b) => cmpRat(a.beat, b.beat)) : undefined;
    this.grooveMap = options.grooveMap ?? [];
    for (const g of this.grooveMap) {
      assertCanonicalRat(g.beat);
      assertCanonicalRat(g.offsetBeats);
    }
    this.options = {
      owner: options.owner ?? "manual",
      oscEpochOffsetMs: options.oscEpochOffsetMs ?? 0,
      lateToleranceMs: options.lateToleranceMs ?? 50,
      maxScheduledEvents: options.maxScheduledEvents ?? 4096,
      tempoMap: options.tempoMap,
      grooveMap: options.grooveMap,
    };
  }

  get owner(): ClockOwner {
    return this.options.owner;
  }

  /** Live tempo override (centi-BPM exact rational) or null when following the configured timebase. */
  get liveTempoBpm(): RatValue | null {
    return this.tempoOverride;
  }

  get state(): TransportState {
    return this.transport;
  }

  /** Change explicit clock ownership (host must decide; never implicit). */
  setOwner(owner: ClockOwner, hostMs: number): void {
    assertNonNegativeFinite(hostMs, "hostMs");
    // Re-anchor to keep the current musical position continuous.
    const snap = this.snapshot(hostMs);
    this.anchorBeat = snap.beats;
    this.anchorHostMs = hostMs;
    this.options.owner = owner;
    this.lastHostMs = Math.max(this.lastHostMs, hostMs);
  }

  start(hostMs: number): void {
    assertNonNegativeFinite(hostMs, "hostMs");
    this.anchorHostMs = hostMs;
    this.pausedHostMs = null;
    this.transport = "playing";
    this.lastHostMs = hostMs;
  }

  /**
   * Live tempo mutation on the authoritative clock (granted host executor
   * seam). Deterministic: a playing clock is re-anchored against its current
   * exact beat with the OLD tempo, then the override applies; a stopped or
   * paused clock keeps its transport state. Centi-BPM exact rational; persists
   * until changed again (no silent reset).
   */
  setTempo(bpm: number, hostMs: number): void {
    assertNonNegativeFinite(hostMs, "hostMs");
    if (!(Number.isFinite(bpm) && bpm >= 10 && bpm <= 999)) {
      throw new Error("bpm must be a finite number between 10 and 999");
    }
    if (this.transport === "playing") {
      const snap = this.snapshot(hostMs);
      this.anchorBeat = snap.beats;
      this.anchorHostMs = hostMs;
      this.pausedHostMs = null;
    } else if (this.transport === "paused") {
      this.lastHostMs = hostMs;
    }
    const centi = Math.round(bpm * 100);
    this.tempoOverride = makeRat(centi, 100);
    this.lastHostMs = hostMs;
  }

  stop(hostMs: number): void {
    assertNonNegativeFinite(hostMs, "hostMs");
    this.transport = "stopped";
    this.anchorBeat = makeRat(0, 1);
    this.anchorHostMs = hostMs;
    this.pausedHostMs = null;
    this.lastHostMs = hostMs;
  }

  pause(hostMs: number): void {
    assertNonNegativeFinite(hostMs, "hostMs");
    if (this.transport !== "playing") return;
    const snap = this.snapshot(hostMs);
    this.anchorBeat = snap.beats;
    this.pausedHostMs = hostMs;
    this.transport = "paused";
    this.lastHostMs = hostMs;
  }

  resume(hostMs: number): void {
    assertNonNegativeFinite(hostMs, "hostMs");
    if (this.transport !== "paused") return;
    this.anchorHostMs = hostMs;
    this.pausedHostMs = null;
    this.transport = "playing";
    this.lastHostMs = hostMs;
  }

  seek(beat: RatValue, hostMs: number): void {
    assertNonNegativeFinite(hostMs, "hostMs");
    const b = assertCanonicalRat(beat);
    if (b.n < 0) throw new Error("INVALID_CLOCK: seek beat must be non-negative");
    this.anchorBeat = b;
    this.anchorHostMs = hostMs;
    this.lastHostMs = Math.max(this.lastHostMs, hostMs);
  }

  reset(hostMs: number): void {
    assertNonNegativeFinite(hostMs, "hostMs");
    this.transport = "stopped";
    this.anchorBeat = makeRat(0, 1);
    this.anchorHostMs = hostMs;
    this.pausedHostMs = null;
    this.lastHostMs = hostMs;
    this.scheduleItems = [];
  }

  /** Advance monotonic host time; returns the observed clock discontinuity, if any. */
  tick(hostMs: number): { readonly jumped: boolean; readonly deltaMs: number } {
    assertNonNegativeFinite(hostMs, "hostMs");
    const deltaMs = hostMs - this.lastHostMs;
    const jumped = deltaMs < 0 || deltaMs > 1000;
    if (hostMs > this.lastHostMs) this.lastHostMs = hostMs;
    return { jumped, deltaMs };
  }

  snapshot(hostMs: number): ClockSnapshot {
    assertNonNegativeFinite(hostMs, "hostMs");
    const elapsedMs = this.transport === "playing" ? Math.max(0, hostMs - this.anchorHostMs) : 0;
    let remaining = makeRat(Math.round(elapsedMs * 1000), 1_000_000);
    let beats = this.anchorBeat;
    let tempo = this.tempoOverride ?? tempoAt(beats, this.tempoMap, this.timebase.tempoBpm);    if (this.tempoMap && this.tempoMap.length > 0) {
      for (const point of this.tempoMap) {
        if (cmpRat(point.beat, beats) <= 0) continue;
        const segBeats = subRat(point.beat, beats);
        const segSec = quarterBeatsToSeconds(segBeats, tempo);
        if (cmpRat(remaining, segSec) >= 0) {
          remaining = subRat(remaining, segSec);
          beats = point.beat;
          tempo = point.bpm;
        } else {
          break;
        }
      }
    }
    if (remaining.n > 0) {
      beats = addRat(beats, secondsToBeats(remaining, { ...this.timebase, tempoBpm: tempo }));
    }
    const grooveOffset = grooveOffsetAt(beats, this.grooveMap);
    const soundingBeats = addRat(beats, grooveOffset);
    // R2-aware timeline coherence (SIMON-TERRABAT-CONNECT-REMAINING): domain
    // positions integrate the LIVE tempo (override replaces any tempo map),
    // so transportSeconds / audioSample / videoFrame agree exactly with
    // beatToSeconds/beatToSamples at the current beat.
    const totalSec = this.secondsForBeats(beats);
    const totalSecFloat = totalSec.n / totalSec.d;
    const midiTicks = Math.floor((beats.n * MIDI_CLOCK_PPQ) / beats.d);
    return Object.freeze({
      hostMs,
      transport: this.transport,
      owner: this.options.owner,
      transportSeconds: totalSecFloat,
      beats,
      soundingBeats,
      midiClockTicks: midiTicks,
      audioSample: secondsToSamples(totalSec, this.timebase, "floor"),
      videoFrame: secondsToFrames(totalSec, this.timebase, "floor"),
      lightingCueSeconds: totalSecFloat,
      oscTimetagSeconds: (hostMs + this.options.oscEpochOffsetMs) / 1000,
    });
  }

  /**
   * Exact integration of the live timeline: seconds from the musical origin
   * to `beats`, under the effective tempo (live override replaces any tempo
   * map; otherwise timebase tempo, else per-point integration). Interior
   * helper only; never advanced by wall-time input.
   */
  private secondsForBeats(beats: RatValue): RatValue {
    if (this.tempoOverride) return quarterBeatsToSeconds(beats, this.tempoOverride);
    if (!this.tempoMap || this.tempoMap.length === 0) return quarterBeatsToSeconds(beats, this.timebase.tempoBpm);
    let acc = makeRat(0, 1);
    let from = makeRat(0, 1);
    let tempo = this.tempoMap[0]!.bpm;
    for (const point of this.tempoMap) {
      if (cmpRat(point.beat, beats) <= 0) {
        acc = addRat(acc, quarterBeatsToSeconds(subRat(point.beat, from), tempo));
        from = point.beat;
        tempo = point.bpm;
      } else {
        break;
      }
    }
    return addRat(acc, quarterBeatsToSeconds(subRat(beats, from), tempo));
  }

  /** Convert an exact beat position to a target domain through the shared timebase. */
  beatToSeconds(beat: RatValue, tempo?: RatValue): RatValue {
    const b = assertCanonicalRat(beat);
    return quarterBeatsToSeconds(b, tempo ?? this.tempoOverride ?? tempoAt(b, this.tempoMap, this.timebase.tempoBpm));
  }

  beatToSamples(beat: RatValue): number {
    return secondsToSamples(this.beatToSeconds(beat), this.timebase, "floor");
  }

  beatToFrames(beat: RatValue): number {
    return secondsToFrames(this.beatToSeconds(beat), this.timebase, "floor");
  }

  /** Exact MIDI-clock tick position (24 PPQ). */
  beatToMidiClockTicks(beat: RatValue): number {
    const b = assertCanonicalRat(beat);
    const num = b.n * MIDI_CLOCK_PPQ;
    if (num % b.d !== 0) throw new Error(`INEXACT_MIDI_CLOCK: beat ${b.n}/${b.d} is not an integer MIDI clock tick`);
    return num / b.d;
  }

  /** Independent-but-related rhythmic process phase in [0,1). */
  rhythmPhase(snapshot: ClockSnapshot, cycleBeats: RatValue, offsetBeats: RatValue = makeRat(0, 1)): number {
    const cycle = assertPositiveRat(cycleBeats);
    const local = subRat(snapshot.beats, offsetBeats);
    const cycles = (local.n * cycle.d) / (local.d * cycle.n);
    const frac = cycles - Math.floor(cycles);
    return frac < 0 ? frac + 1 : frac;
  }

  /** Schedule a bounded future event at an exact beat. */
  schedule(event: ScheduledEvent<T>): { readonly ok: true } | { readonly ok: false; readonly code: "SCHEDULE_FULL" | "INVALID_SCHEDULE"; readonly message: string } {
    if (!event || typeof event.id !== "string" || event.id === "") {
      return { ok: false, code: "INVALID_SCHEDULE", message: "event id is required" };
    }
    const atBeat = assertCanonicalRat(event.atBeat);
    if (atBeat.n < 0) return { ok: false, code: "INVALID_SCHEDULE", message: "event beat must be non-negative" };
    if (this.scheduleItems.length >= this.options.maxScheduledEvents) {
      return { ok: false, code: "SCHEDULE_FULL", message: `schedule bound (${this.options.maxScheduledEvents}) reached` };
    }
    const item: ScheduledEvent<T> = { ...event, atBeat };
    this.scheduleItems.push(item);
    this.scheduleItems.sort((a, b) => {
      const c = cmpRat(a.atBeat, b.atBeat);
      if (c !== 0) return c;
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
    return { ok: true };
  }

  /**
   * Poll events due at `hostMs`. Late events follow the explicit policy:
   * - fire: emit with measured lateness
   * - drop: emit nothing, count as dropped
   * - refuse: keep refused event out and report refusal (returns it as dropped with lateness)
   */
  pollDue(hostMs: number, policy: LateEventPolicy = "fire"): SchedulePollResult<T> {
    const snap = this.snapshot(hostMs);
    const due: DueEvent<T>[] = [];
    let dropped = 0;
    let refused = 0;
    const remaining: ScheduledEvent<T>[] = [];
    for (const event of this.scheduleItems) {
      if (cmpRat(event.atBeat, snap.beats) > 0) {
        remaining.push(event);
        continue;
      }
      // Lateness is measured on the transport timeline, not the absolute host
      // epoch: an event due at the transport's due-time-at-beat is on time even
      // when the transport started later than host 0 (TerraBat W1 witness).
      const dueSec = this.secondsForBeats(event.atBeat);
      const anchorSec = this.secondsForBeats(this.anchorBeat);
      const delta = subRat(dueSec, anchorSec);
      const dueMs = this.anchorHostMs + (delta.n / delta.d) * 1000;
      const latenessMs = Math.max(0, hostMs - dueMs);
      if (latenessMs > this.options.lateToleranceMs && policy !== "fire") {
        if (policy === "drop") {
          dropped += 1;
          due.push(Object.freeze({ event, latenessMs, action: "dropped" as const }));
        } else {
          refused += 1;
        }
        continue;
      }
      due.push(Object.freeze({ event, latenessMs, action: "fire" as const }));
    }
    this.scheduleItems = remaining;
    return { due, dropped, refused };
  }

  scheduleSize(): number {
    return this.scheduleItems.length;
  }
}

/**
 * Quantize a beat to a grid while explicitly preserving a bounded slice of
 * expressive microtiming. If the raw beat is outside the catch window it passes
 * through unchanged rather than being silently pulled.
 */
export function quantizeBeatPreservingExpression(beat: RatValue, options: QuantizeOptions): RatValue {
  const b = assertCanonicalRat(beat);
  const grid = assertPositiveRat(options.grid);
  const mode = options.mode ?? "nearest";
  // grid index = beat / grid = (b.n * grid.d) / (b.d * grid.n)
  const q = (b.n * grid.d) / (b.d * grid.n);
  const index = mode === "floor" ? Math.floor(q) : Math.round(q);
  const snapped = mulRat(makeRat(index, 1), grid);
  if (options.catchWindow) {
    const window = assertCanonicalRat(options.catchWindow);
    const delta = subRat(b, snapped);
    const absDelta = makeRat(Math.abs(delta.n), delta.d);
    if (cmpRat(absDelta, window) > 0) return b;
  }
  if (options.preserveOffset) {
    const offset = assertCanonicalRat(options.preserveOffset);
    if (offset.n < 0) throw new Error("INVALID_QUANTIZE: preserveOffset must be non-negative");
    const delta = subRat(b, snapped);
    const clamped = (Math.abs(delta.n) * offset.d <= offset.n * delta.d) ? delta : {
      n: delta.n < 0 ? -offset.n : offset.n,
      d: offset.d,
    };
    return addRat(snapped, makeRat(clamped.n, clamped.d));
  }
  return snapped;
}

/** Convenience: build a canonical beat rational from integer ticks at 24 PPQ. */
export function midiClockTicksToBeat(ticks: number): RatValue {
  if (!Number.isSafeInteger(ticks) || ticks < 0) throw new Error(`INVALID_CLOCK: ticks must be a non-negative safe integer, got ${String(ticks)}`);
  return makeRat(ticks, MIDI_CLOCK_PPQ);
}

export { beatsToSeconds, secondsToBeats };
