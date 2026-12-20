import { RatValue } from "../../src/core/rational.js";

export type Waveform = "sine" | "triangle" | "square" | "sawtooth" | "noise";
export type TransitionPolicy = "truncate" | "let_ring";
export type LimitExhaustedReason = "max_notes_per_tick" | "max_session_notes" | null;

export interface ScheduledNoteEvent {
  readonly hz: number;
  readonly onsetBeat: RatValue;
  readonly durBeat: RatValue;
  readonly gain: number;
  readonly waveform: Waveform;
}

export interface ScopedCancelOptions {
  readonly sessionId?: string;
  readonly genBelow?: number;
  readonly truncateActive?: boolean;
}

export interface LookaheadAudioEngine {
  scheduleNoteAt(note: {
    readonly hz: number;
    readonly atSec: number;
    readonly durSec: number;
    readonly gain: number;
    readonly waveform: Waveform;
    readonly sessionId?: string;
    readonly gen?: number;
  }): void;
  cancelAfter?: (boundarySec: number, opts?: ScopedCancelOptions) => number | void;
  stopAll(): void;
}

export type SchedulerState = "ready" | "playing" | "paused" | "finished" | "cancelled";

export interface TickResult {
  readonly beat: number;
  readonly finished: boolean;
  readonly scheduledThisTick: number;
  readonly deferredThisTick: number;
  readonly limitExhausted: LimitExhaustedReason;
}

export interface LookaheadScheduler {
  readonly state: () => SchedulerState;
  readonly bpm: () => number;
  readonly generation: () => number;
  readonly currentBeat: () => number;
  readonly totalBeats: () => number;
  readonly scheduledCount: () => number;
  readonly pendingBoundaryBeat: () => number | null;
  readonly setNotes: (notes: readonly ScheduledNoteEvent[], totalBeats: number) => void;
  readonly queueReplacement: (notes: readonly ScheduledNoteEvent[], totalBeats: number, boundaryBeats: number) => boolean;
  readonly setTempo: (nextBpm: number, audioNowSec: number) => void;
  readonly play: (audioNowSec: number) => void;
  readonly pause: (audioNowSec: number) => void;
  readonly resume: (audioNowSec: number) => void;
  readonly stop: () => void;
  readonly reset: () => void;
  readonly tick: (audioNowSec: number) => TickResult;
}

export function beatToSeconds(beat: number, bpm: number): number {
  return (beat * 60) / bpm;
}

export function secondsToBeat(sec: number, bpm: number): number {
  return (sec * bpm) / 60;
}

export function createLookaheadScheduler(opts: {
  readonly bpm: number;
  readonly totalBeats: number;
  readonly notes: readonly ScheduledNoteEvent[];
  readonly lookaheadSec?: number;
  readonly maxNotesPerTick?: number;
  readonly maxSessionNotes?: number;
  readonly transitionPolicy?: TransitionPolicy;
  readonly sessionId?: string;
  readonly engine: LookaheadAudioEngine;
}): LookaheadScheduler {
  let currentBpm = Math.max(20, Math.min(600, opts.bpm));
  let total = Math.max(0.25, opts.totalBeats);
  let activeNotes = opts.notes.slice();
  const lookaheadSec = opts.lookaheadSec ?? 0.12;
  const maxNotesPerTick = Math.max(1, opts.maxNotesPerTick ?? 32);
  const maxSessionNotes = Math.max(1, opts.maxSessionNotes ?? 512);
  const transitionPolicy: TransitionPolicy = opts.transitionPolicy ?? "truncate";
  const sessionId = opts.sessionId ?? "default";

  let st: SchedulerState = "ready";
  let gen = 1;
  let anchorAudioSec = 0;
  let anchorBeat = 0;
  let cursorBeat = 0;
  let scheduledCount = 0;
  // Map of noteIndex -> onsetBeat so pause() can unmark only future cancelled notes (>= pauseBeat)
  const scheduledNotes = new Map<number, number>();

  let pendingReplacement: {
    readonly notes: readonly ScheduledNoteEvent[];
    readonly totalBeats: number;
    readonly boundaryBeat: number;
  } | null = null;

  function beatAt(audioNowSec: number): number {
    if (st !== "playing") return anchorBeat;
    const elapsedSec = Math.max(0, audioNowSec - anchorAudioSec);
    return anchorBeat + secondsToBeat(elapsedSec, currentBpm);
  }

  return {
    state: () => st,
    bpm: () => currentBpm,
    generation: () => gen,
    currentBeat: () => anchorBeat,
    totalBeats: () => total,
    scheduledCount: () => scheduledCount,
    pendingBoundaryBeat: () => (pendingReplacement ? pendingReplacement.boundaryBeat : null),

    setNotes(notes, totalBeats) {
      activeNotes = notes.slice();
      total = Math.max(0.25, totalBeats);
      scheduledNotes.clear();
      pendingReplacement = null;
    },

    queueReplacement(notes, totalBeats, boundaryBeats) {
      if (!Number.isFinite(totalBeats) || totalBeats <= 0 || !Number.isFinite(boundaryBeats) || boundaryBeats <= 0) {
        return false;
      }
      if (st === "finished" || st === "cancelled" || anchorBeat >= total) {
        return false;
      }
      let nextBoundary = Math.ceil(Math.max(cursorBeat, anchorBeat) / boundaryBeats) * boundaryBeats;
      if (nextBoundary <= anchorBeat) {
        nextBoundary += boundaryBeats;
      }
      // Clamp to finite piece end so replacements beyond `total` apply deterministically before finish
      const effectiveBoundary = Math.min(nextBoundary, total);
      pendingReplacement = {
        notes: notes.slice(),
        totalBeats,
        boundaryBeat: effectiveBoundary,
      };
      if (st === "playing" && transitionPolicy === "truncate" && opts.engine.cancelAfter) {
        const boundarySec = anchorAudioSec + beatToSeconds(Math.max(0, effectiveBoundary - anchorBeat), currentBpm);
        opts.engine.cancelAfter(boundarySec, { sessionId, genBelow: gen + 1, truncateActive: true });
      }
      return true;
    },

    setTempo(nextBpm, audioNowSec) {
      const clamped = Math.max(20, Math.min(600, nextBpm));
      if (st === "playing") {
        anchorBeat = beatAt(audioNowSec);
        anchorAudioSec = audioNowSec;
      }
      currentBpm = clamped;
    },

    play(audioNowSec) {
      if (st === "finished" || st === "cancelled") {
        anchorBeat = 0;
        cursorBeat = 0;
        scheduledNotes.clear();
      }
      anchorAudioSec = audioNowSec;
      st = "playing";
    },

    pause(audioNowSec) {
      if (st !== "playing") return;
      const pauseBeat = beatAt(audioNowSec);
      anchorBeat = pauseBeat;
      cursorBeat = pauseBeat;
      st = "paused";
      opts.engine.stopAll();
      for (const [idx, onset] of scheduledNotes.entries()) {
        if (onset >= pauseBeat) {
          scheduledNotes.delete(idx);
        }
      }
    },

    resume(audioNowSec) {
      if (st !== "paused") return;
      anchorAudioSec = audioNowSec;
      st = "playing";
    },

    stop() {
      st = "cancelled";
      pendingReplacement = null;
      opts.engine.stopAll();
    },

    reset() {
      st = "ready";
      anchorBeat = 0;
      anchorAudioSec = 0;
      cursorBeat = 0;
      scheduledNotes.clear();
      pendingReplacement = null;
      opts.engine.stopAll();
    },

    tick(audioNowSec) {
      if (st !== "playing") {
        return { beat: anchorBeat, finished: st === "finished", scheduledThisTick: 0, deferredThisTick: 0, limitExhausted: null };
      }

      const prevAnchorBeat = anchorBeat;
      const prevAnchorAudioSec = anchorAudioSec;
      let nowBeat = beatAt(audioNowSec);
      anchorBeat = nowBeat;
      anchorAudioSec = audioNowSec;

      if (pendingReplacement && nowBeat >= pendingReplacement.boundaryBeat) {
        const boundarySec =
          prevAnchorAudioSec + beatToSeconds(Math.max(0, pendingReplacement.boundaryBeat - prevAnchorBeat), currentBpm);
        gen += 1;
        if (transitionPolicy === "truncate") {
          if (opts.engine.cancelAfter) {
            opts.engine.cancelAfter(boundarySec, { sessionId, genBelow: gen, truncateActive: true });
          } else {
            opts.engine.stopAll();
          }
        }
        const overshootBeats = Math.max(0, nowBeat - pendingReplacement.boundaryBeat);
        activeNotes = pendingReplacement.notes.slice();
        total = Math.max(0.25, pendingReplacement.totalBeats);
        scheduledNotes.clear();
        anchorBeat = overshootBeats;
        anchorAudioSec = audioNowSec;
        cursorBeat = 0;
        nowBeat = overshootBeats;
        pendingReplacement = null;
      }

      const baseEndBeat = Math.min(total, nowBeat + secondsToBeat(lookaheadSec, currentBpm));
      const windowEndBeat = pendingReplacement ? Math.min(baseEndBeat, pendingReplacement.boundaryBeat) : baseEndBeat;

      const eligible: { readonly idx: number; readonly note: ScheduledNoteEvent; readonly onset: number }[] = [];
      for (let i = 0; i < activeNotes.length; i++) {
        if (scheduledNotes.has(i)) continue;
        const n = activeNotes[i]!;
        const onset = n.onsetBeat.n / n.onsetBeat.d;
        if (onset >= cursorBeat && onset < windowEndBeat) {
          eligible.push({ idx: i, note: n, onset });
        }
      }
      eligible.sort((a, b) => a.onset - b.onset || a.idx - b.idx);

      let scheduledThisTick = 0;
      let deferredThisTick = 0;
      let limitExhausted: LimitExhaustedReason = null;
      let earliestDeferredOnset = windowEndBeat;

      for (let k = 0; k < eligible.length; k++) {
        if (scheduledCount >= maxSessionNotes) {
          limitExhausted = "max_session_notes";
          deferredThisTick = eligible.length - k;
          earliestDeferredOnset = windowEndBeat;
          break;
        }
        if (scheduledThisTick >= maxNotesPerTick) {
          limitExhausted = "max_notes_per_tick";
          deferredThisTick = eligible.length - k;
          earliestDeferredOnset = eligible[k]!.onset;
          break;
        }
        const { idx, note, onset } = eligible[k]!;
        scheduledNotes.set(idx, onset);
        const delaySec = Math.max(0, beatToSeconds(onset - nowBeat, currentBpm));
        let noteDurBeats = note.durBeat.n / note.durBeat.d;
        if (transitionPolicy === "truncate" && pendingReplacement && onset + noteDurBeats > pendingReplacement.boundaryBeat) {
          noteDurBeats = Math.max(0.02, pendingReplacement.boundaryBeat - onset);
        }
        const durSec = Math.max(0.02, beatToSeconds(noteDurBeats, currentBpm));
        opts.engine.scheduleNoteAt({
          hz: note.hz,
          atSec: audioNowSec + delaySec,
          durSec,
          gain: note.gain,
          waveform: note.waveform,
          sessionId,
          gen,
        });
        scheduledThisTick++;
        scheduledCount++;
      }

      cursorBeat = limitExhausted === "max_notes_per_tick" ? Math.min(windowEndBeat, earliestDeferredOnset) : windowEndBeat;

      if (nowBeat >= total && !pendingReplacement) {
        st = "finished";
        return { beat: total, finished: true, scheduledThisTick, deferredThisTick, limitExhausted };
      }
      return { beat: nowBeat, finished: false, scheduledThisTick, deferredThisTick, limitExhausted };
    },
  };
}
