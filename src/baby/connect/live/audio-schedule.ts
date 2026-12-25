/**
 * Simon Baby Connect — audio event scheduling seam
 * (SIMON-CONNECT-PERFORMANCE-002, capability area 4).
 *
 * Smallest useful interface between the authoritative SharedClock and a host
 * audio adapter: a recorded/derived take becomes a bounded sample-domain
 * schedule; each audio callback block polls exactly the events whose onset
 * falls inside the half-open window [blockStart, blockStart + blockFrames).
 * The host adapter decides what sounding those events means: rendered buffer
 * segments stay in host synthesis (e.g. Sound's engine fed across
 * src/host/baby-sound-render.ts). This module synthesises no audio.
 *
 * Honesty labels: fully native-tested against deterministic virtual time.
 * Real-time device scheduling is NOT claimed — measured latency remains the
 * host adapter's job (see src/live-host/audio-node.ts and the
 * LIVE_CAPABILITY_MATRIX).
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { quarterBeatsToSeconds, validateTimebase, type Timebase } from "../../shared/index.js";
import type { CapturedEvent, CapturedTake, DerivedTake } from "./capture.js";

export interface ScheduledAudioEvent {
  readonly id: string;
  readonly kind: CapturedEvent["kind"];
  readonly channel: number;
  readonly key: number;
  readonly value: number;
  /** Absolute sample index of the onset on the capture timebase. */
  readonly onsetSample: number;
  /** Offset inside a polled block, when the onset lands inside one. */
  readonly offsetInBlock?: number;
  readonly sourceId: string;
}

export type AudioScheduleErrorCode = "INVALID_EVENT" | "NEGATIVE_ONSET" | "SCHEDULE_EMPTY" | "SCHEDULE_FULL" | "WRONG_STATE";

const AUDIO_SCHEDULE_LIMITS = Object.freeze({ maxEvents: 4096 });

/** Exact sample index (floor) for a quarter-beat offset on the timebase. */
export function beatSampleIndex(beat: { readonly n: number; readonly d: number }, timebase: Timebase): number {
  const sec = quarterBeatsToSeconds(beat, timebase.tempoBpm);
  return Math.floor((sec.n * timebase.sampleRate) / sec.d);
}

/** Normalize a capture event value into [0,1]; bend scales over its 14-bit range. */
export function normalizedEventValue(ev: CapturedEvent): number {
  if (ev.kind === "pitchBend") return ev.value / 16383;
  return ev.value / 127;
}

function onsetLess(a: ScheduledAudioEvent, b: ScheduledAudioEvent): number {
  return a.onsetSample - b.onsetSample || (a.id < b.id ? -1 : 1);
}

/**
 * Build a sample-domain schedule from captured or derived events. Onsets are
 * computed exactly from each event's rational `beat` under the supplied
 * timebase; original event ids are preserved for provenance.
 */
export function buildAudioSchedule(
  events: readonly CapturedEvent[],
  timebase: Timebase
): { readonly ok: true; readonly result: readonly ScheduledAudioEvent[] } | { readonly ok: false; readonly code: AudioScheduleErrorCode; readonly message: string } {
  validateTimebase(timebase);
  if (events.length > AUDIO_SCHEDULE_LIMITS.maxEvents) {
    return { ok: false, code: "SCHEDULE_FULL", message: `audio schedule budget (${AUDIO_SCHEDULE_LIMITS.maxEvents}) exceeded` };
  }
  const out: ScheduledAudioEvent[] = [];
  for (const ev of events) {
    if (!Number.isFinite(ev.hostMs) || !(ev.beat.n >= 0)) {
      return { ok: false, code: "INVALID_EVENT", message: `event '${ev.id}' has a non-finite timestamp` };
    }
    const onset = beatSampleIndex(ev.beat, timebase);
    if (onset < 0) return { ok: false, code: "NEGATIVE_ONSET", message: `event '${ev.id}' onset is negative` };
    out.push(Object.freeze({
      id: ev.id,
      kind: ev.kind,
      channel: ev.channel,
      key: ev.key,
      value: ev.value,
      onsetSample: onset,
      sourceId: ev.sourceId,
    }));
  }
  return { ok: true, result: Object.freeze(out.sort(onsetLess)) };
}

/** Take/derived-take convenience wrapper; derived takes need an explicit timebase. */
export function audioScheduleForTake(
  take: CapturedTake | DerivedTake,
  timebase?: Timebase
): { readonly ok: true; readonly result: readonly ScheduledAudioEvent[] } | { readonly ok: false; readonly code: AudioScheduleErrorCode; readonly message: string } {
  const tb = timebase ?? ("timebase" in take ? take.timebase : undefined);
  if (!tb) return { ok: false, code: "INVALID_EVENT", message: "derived takes need an explicit timebase" };
  return buildAudioSchedule(take.events, tb);
}

export interface AudioBlockPoll {
  readonly blockStartSample: number;
  readonly blockFrames: number;
  /** Events with onset in [blockStart, blockStart+blockFrames), offsetInBlock set. */
  readonly started: readonly ScheduledAudioEvent[];
  /** note-offs whose matching note-on already started (key-level pairing). */
  readonly pairEvents: readonly ScheduledAudioEvent[];
  readonly futureOnsetSample: number | null;
}

/**
 * Bounded sample-window scheduler. The host feeds monotonic sample positions
 * from its own callback clock — this seam maps them, never advances them.
 */
export class LiveAudioScheduler {
  private readonly timebase: Timebase;
  private events: ScheduledAudioEvent[] = [];
  private cursor = 0;
  private readonly activeKeys = new Map<string, number>(); // multiset: repeated same-pitch overlaps pair correctly
  private running = false;
  private lastBlockEnd = -1;

  constructor(timebase: Timebase) {
    this.timebase = validateTimebase(timebase);
  }

  get loadedCount(): number {
    return this.events.length;
  }

  get isRunning(): boolean {
    return this.running;
  }

  /** Load (replace) the event list; must already be in schedule format. */
  load(events: readonly ScheduledAudioEvent[]): { readonly ok: true; readonly loaded: number } | { readonly ok: false; readonly code: AudioScheduleErrorCode; readonly message: string } {
    if (events.length > AUDIO_SCHEDULE_LIMITS.maxEvents) {
      return { ok: false, code: "SCHEDULE_FULL", message: `audio schedule budget (${AUDIO_SCHEDULE_LIMITS.maxEvents}) exceeded` };
    }
    this.events = [...events].sort(onsetLess);
    this.cursor = 0;
    return { ok: true, loaded: this.events.length };
  }

  start(fromSample = 0): { readonly ok: true; readonly fromSample: number } | { readonly ok: false; readonly code: AudioScheduleErrorCode; readonly message: string } {
    if (this.events.length === 0) return { ok: false, code: "SCHEDULE_EMPTY", message: "no events loaded" };
    if (!Number.isInteger(fromSample) || fromSample < 0) return { ok: false, code: "WRONG_STATE", message: "fromSample must be a non-negative integer" };
    this.running = true;
    this.lastBlockEnd = -1;
    // Fast-forward the cursor past onsets before the start sample.
    this.cursor = 0;
    while (this.cursor < this.events.length && this.events[this.cursor]!.onsetSample < fromSample) this.cursor += 1;
    return { ok: true, fromSample };
  }

  /** Poll one audio block. Monotonic blocks only (host callback contract). */
  poll(blockStartSample: number, blockFrames: number): { readonly ok: true; readonly result: AudioBlockPoll } | { readonly ok: false; readonly code: AudioScheduleErrorCode; readonly message: string } {
    if (!Number.isInteger(blockStartSample) || blockStartSample < 0 || !Number.isInteger(blockFrames) || blockFrames < 1) {
      return { ok: false, code: "WRONG_STATE", message: "blockStartSample must be >= 0 and blockFrames a positive integer" };
    }
    if (!this.running) return { ok: false, code: "WRONG_STATE", message: "scheduler not started" };
    if (this.lastBlockEnd !== -1 && blockStartSample !== this.lastBlockEnd) {
      return { ok: false, code: "WRONG_STATE", message: `non-contiguous block: expected start ${this.lastBlockEnd}, got ${blockStartSample}` };
    }
    const blockEnd = blockStartSample + blockFrames;
    this.lastBlockEnd = blockEnd;
    const started: ScheduledAudioEvent[] = [];
    const pairEvents: ScheduledAudioEvent[] = [];
    let i = this.cursor;
    while (i < this.events.length && this.events[i]!.onsetSample < blockEnd) {
      const ev = this.events[i]!;
      if (ev.onsetSample >= blockStartSample) {
        const withOffset: ScheduledAudioEvent = { ...ev, offsetInBlock: ev.onsetSample - blockStartSample };
        // Active-note identity pairs noteOn/noteOff by channel/pitch ONLY — not by event
        // kind (a noteOff key would otherwise never equal a tracked noteOn key). The
        // multiset count preserves ownership for repeated same-pitch overlaps; separate
        // channels are independent; unmatched noteOffs surface in `started` without
        // disturbing active state.
        if (ev.kind === "noteOn") {
          const voice = `${ev.channel}:${ev.key}`;
          this.activeKeys.set(voice, (this.activeKeys.get(voice) ?? 0) + 1);
          started.push(withOffset);
        } else if (ev.kind === "noteOff") {
          const voice = `${ev.channel}:${ev.key}`;
          const count = this.activeKeys.get(voice) ?? 0;
          if (count > 0) {
            if (count === 1) this.activeKeys.delete(voice);
            else this.activeKeys.set(voice, count - 1);
            pairEvents.push(withOffset);
          } else {
            started.push(withOffset);
          }
        } else {
          started.push(withOffset);
        }
      }
      i += 1;
    }
    this.cursor = i;
    return {
      ok: true,
      result: {
        blockStartSample,
        blockFrames,
        started: Object.freeze(started),
        pairEvents: Object.freeze(pairEvents),
        futureOnsetSample: i < this.events.length ? this.events[i]!.onsetSample : null,
      },
    };
  }

  /** Remaining (unstarted) event count, useful for cancel/restart reporting. */
  remainingCount(): number {
    return this.events.length - this.cursor;
  }

  /** Explicit stop; cursor state is kept so restart stays deterministic. */
  stop(): void {
    this.running = false;
  }

  reset(): void {
    this.lastBlockEnd = -1;
    this.events = [];
    this.cursor = 0;
    this.activeKeys.clear();
    this.running = false;
  }

  get stats(): { readonly loaded: number; readonly consumed: number; readonly activeVoices: number; readonly running: boolean } {
    return { loaded: this.events.length, consumed: this.cursor, activeVoices: this.activeKeys.size, running: this.running };
  }
}
