import { RatValue } from "../../src/core/rational.js";

export type Waveform = "sine" | "triangle" | "square" | "sawtooth" | "noise";

export interface ScheduledNoteEvent {
  readonly hz: number;
  readonly onsetBeat: RatValue;
  readonly durBeat: RatValue;
  readonly gain: number;
  readonly waveform: Waveform;
}

export interface LookaheadAudioEngine {
  scheduleNoteAt(note: {
    readonly hz: number;
    readonly atSec: number;
    readonly durSec: number;
    readonly gain: number;
    readonly waveform: Waveform;
  }): void;
  stopAll(): void;
}

export type SchedulerState = "ready" | "playing" | "paused" | "finished" | "cancelled";

export interface LookaheadScheduler {
  readonly state: () => SchedulerState;
  readonly bpm: () => number;
  readonly currentBeat: () => number;
  readonly totalBeats: () => number;
  readonly scheduledCount: () => number;
  readonly setNotes: (notes: readonly ScheduledNoteEvent[], totalBeats: number) => void;
  readonly queueReplacement: (notes: readonly ScheduledNoteEvent[], totalBeats: number, boundaryBeats: number) => boolean;
  readonly setTempo: (nextBpm: number, audioNowSec: number) => void;
  readonly play: (audioNowSec: number) => void;
  readonly pause: (audioNowSec: number) => void;
  readonly resume: (audioNowSec: number) => void;
  readonly stop: () => void;
  readonly reset: () => void;
  readonly tick: (audioNowSec: number) => { readonly beat: number; readonly finished: boolean; readonly scheduledThisTick: number };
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
  readonly engine: LookaheadAudioEngine;
}): LookaheadScheduler {
  let currentBpm = Math.max(20, Math.min(600, opts.bpm));
  let total = Math.max(0.25, opts.totalBeats);
  let activeNotes = opts.notes.slice();
  const lookaheadSec = opts.lookaheadSec ?? 0.12;
  const maxNotesPerTick = opts.maxNotesPerTick ?? 32;
  const maxSessionNotes = opts.maxSessionNotes ?? 512;

  let st: SchedulerState = "ready";
  let anchorAudioSec = 0;
  let anchorBeat = 0;
  let cursorBeat = 0;
  let scheduledCount = 0;
  const scheduledIndices = new Set<number>();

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
    currentBeat: () => anchorBeat,
    totalBeats: () => total,
    scheduledCount: () => scheduledCount,

    setNotes(notes, totalBeats) {
      activeNotes = notes.slice();
      total = Math.max(0.25, totalBeats);
      scheduledIndices.clear();
      pendingReplacement = null;
    },

    queueReplacement(notes, totalBeats, boundaryBeats) {
      if (!Number.isFinite(totalBeats) || totalBeats <= 0 || !Number.isFinite(boundaryBeats) || boundaryBeats <= 0) {
        return false;
      }
      const nextBoundary = Math.ceil(Math.max(cursorBeat, anchorBeat) / boundaryBeats) * boundaryBeats;
      pendingReplacement = {
        notes: notes.slice(),
        totalBeats,
        boundaryBeat: nextBoundary,
      };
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
        scheduledIndices.clear();
      }
      anchorAudioSec = audioNowSec;
      st = "playing";
    },

    pause(audioNowSec) {
      if (st !== "playing") return;
      anchorBeat = beatAt(audioNowSec);
      cursorBeat = anchorBeat;
      st = "paused";
      opts.engine.stopAll();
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
      scheduledIndices.clear();
      pendingReplacement = null;
      opts.engine.stopAll();
    },

    tick(audioNowSec) {
      if (st !== "playing") {
        return { beat: anchorBeat, finished: st === "finished", scheduledThisTick: 0 };
      }

      let nowBeat = beatAt(audioNowSec);
      anchorBeat = nowBeat;
      anchorAudioSec = audioNowSec;

      if (pendingReplacement && nowBeat >= pendingReplacement.boundaryBeat) {
        activeNotes = pendingReplacement.notes.slice();
        total = Math.max(0.25, pendingReplacement.totalBeats);
        scheduledIndices.clear();
        anchorBeat = 0;
        anchorAudioSec = audioNowSec;
        cursorBeat = 0;
        nowBeat = 0;
        pendingReplacement = null;
      }

      const windowEndBeat = Math.min(total, nowBeat + secondsToBeat(lookaheadSec, currentBpm));
      let scheduledThisTick = 0;

      for (let i = 0; i < activeNotes.length; i++) {
        if (scheduledIndices.has(i)) continue;
        if (scheduledThisTick >= maxNotesPerTick || scheduledCount >= maxSessionNotes) break;
        const n = activeNotes[i]!;
        const onset = n.onsetBeat.n / n.onsetBeat.d;
        if (onset >= cursorBeat && onset < windowEndBeat) {
          scheduledIndices.add(i);
          const delaySec = Math.max(0, beatToSeconds(onset - nowBeat, currentBpm));
          const durSec = Math.max(0.02, beatToSeconds(n.durBeat.n / n.durBeat.d, currentBpm));
          opts.engine.scheduleNoteAt({
            hz: n.hz,
            atSec: audioNowSec + delaySec,
            durSec,
            gain: n.gain,
            waveform: n.waveform,
          });
          scheduledThisTick++;
          scheduledCount++;
        }
      }

      cursorBeat = windowEndBeat;
      if (nowBeat >= total) {
        st = "finished";
        return { beat: total, finished: true, scheduledThisTick };
      }
      return { beat: nowBeat, finished: false, scheduledThisTick };
    },
  };
}
