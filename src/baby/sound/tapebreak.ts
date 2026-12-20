import { makeRat } from "../../core/rational.js";
import { solveGlobalVoicing } from "../../stdlib/music-voicing.js";
import { applyGroove, chainSections } from "./groovebox.js";
import { BabySoundError } from "./presets.js";
/**
 * Tape Break appendix for sound002.ts — sampler-showcase composition data.
 * Pure + browser-safe. All sample math is deterministic (seeded LCG); the
 * 12-bit quantisation, slicing, stretch, granular and stutter derivations
 * happen host-side in tests via the unchanged sampler module.
 */
import type { BabyPattern, BabyScore, BabyStep, ChainedScore } from "./groovebox.js";

export const TAPE_BREAK_BPM = 100;
export const TAPE_BREAK_SEED = 505;
export const TAPE_BREAK_SLICES = 16;

const tRat = (n: number, d = 1) => makeRat(n, d, undefined, "DIVISION_BY_ZERO");
const tOn = (step: number, velocity = 0.8, extra: Partial<BabyStep> = {}): BabyStep => ({ on: true, step, velocity, ...extra });
const tOff: BabyStep = { on: false };

/**
 * Deterministic original 2-bar funk break buffer (8 beats @100bpm).
 * Kick/snare/hats synthesized sample-by-sample with a seeded LCG for noise;
 * the host quantises to 12-bit when the slot is added.
 */
export function synthBreakBuffer(sampleRate: number, seed = TAPE_BREAK_SEED): Float32Array {
  if (!Number.isSafeInteger(sampleRate) || sampleRate < 8000 || sampleRate > 96000) {
    throw new BabySoundError("INVALID_SAMPLE_RATE", "sampleRate must be integer in [8000, 96000]");
  }
  const spb = 60 / TAPE_BREAK_BPM;
  const n = Math.floor(8 * spb * sampleRate);
  const out = new Float32Array(n);
  let a = seed >>> 0;
  const rnd = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return (a / 4294967296) * 2 - 1; };
  const at = (beat: number) => Math.floor(beat * spb * sampleRate);
  const kick = (beat: number, gain: number) => {
    const s = at(beat); const len = Math.floor(0.28 * sampleRate);
    let phase = 0;
    for (let i = 0; i < len && s + i < n; i++) {
      const t = i / sampleRate;
      phase += (38 + 60 * Math.exp(-t * 30)) / sampleRate;
      out[s + i]! += Math.sin(2 * Math.PI * phase) * Math.exp(-t * 11) * gain;
    }
  };
  const snare = (beat: number, gain: number) => {
    const s = at(beat); const len = Math.floor(0.22 * sampleRate);
    for (let i = 0; i < len && s + i < n; i++) {
      const t = i / sampleRate;
      out[s + i]! += (rnd() * 0.6 * Math.exp(-t * 22) + Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 30) * 0.4) * gain;
    }
  };
  const hat = (beat: number, gain: number, open: boolean) => {
    const s = at(beat); const len = Math.floor((open ? 0.3 : 0.06) * sampleRate);
    for (let i = 0; i < len && s + i < n; i++) {
      const t = i / sampleRate;
      out[s + i]! += rnd() * Math.exp(-t * (open ? 12 : 90)) * gain;
    }
  };
  for (const [b, g] of [[0, 0.55], [1.75, 0.45], [2, 0.55], [4, 0.55], [4.5, 0.4], [6, 0.55], [6.75, 0.45]] as const) kick(b, g);
  for (const [b, g] of [[1, 0.8], [3, 0.85], [5, 0.8], [7, 0.85], [7.5, 0.3]] as const) snare(b, g);
  for (let b = 0; b < 8; b += 0.5) hat(b, b % 2 === 0 ? 0.3 : 0.2, b === 3.5);
  return out;
}

export interface TapeVoicePlan {
  readonly slotId: "tape_break" | "tape_stutter" | "tape_stretch" | "tape_grains";
  /** Piece-beat onset as exact {n,d}. */
  readonly beat: { readonly n: number; readonly d: number };
  readonly rate: number;
  readonly reverse?: boolean;
  /** Index into the 16 break slices (tape_break voices only). */
  readonly slice?: number;
  /** Loop sub-fragment as fractions of the slice (freeze voice). */
  readonly loopFrac?: { readonly start: number; readonly end: number };
  readonly gain: number;
}

export interface TapeBreakPlan {
  readonly chained: ChainedScore;
  readonly sectionPatterns: readonly BabyPattern[];
  readonly voicingCost: number;
  readonly sections: readonly string[];
  readonly voices: readonly TapeVoicePlan[];
  readonly sliceOrderA: readonly number[];
  readonly sliceOrderB: readonly number[];
  readonly sliceOrderC: readonly number[];
}

/**
 * Tape Break: 8-bar sampler-led piece. The break is sliced 16 ways and
 * resequenced (A straight, B reordered, C pitched up); the breakdown drops
 * the break for a time-stretched tail + granular bed; bar 8 ends in a stutter
 * edit; a frozen slice fragment drones under C (loop modulation). Sparse
 * synth bass/keys/pad back the sampler; the sampler is the lead.
 */
export function buildTapeBreak(): TapeBreakPlan {
  const voicing = solveGlobalVoicing({
    tuning: "12-edo",
    voices: [
      { id: "bass", min: -24, max: -1, maxLeap: 12 },
      { id: "tenor", min: -12, max: 7, maxLeap: 7 },
      { id: "alto", min: -5, max: 12, maxLeap: 7 },
      { id: "soprano", min: 0, max: 19, maxLeap: 7 },
    ],
    chords: [
      { name: "Am7", pcs: [9, 0, 4] },
      { name: "D7", pcs: [2, 6, 9] },
      { name: "Gmaj7", pcs: [7, 11, 2] },
      { name: "Em7", pcs: [4, 7, 11] },
    ],
    style: { forbidParallelIntervals: [7, 0], maxSpacing: 12, allowUnison: false },
  });
  if (!voicing.ok) throw new BabySoundError(voicing.code, `tape break voicing infeasible: ${voicing.message}`);
  const v = voicing.steps;

  const sparseBass = (root: number): BabyStep[] =>
    Array.from({ length: 16 }, (_, i) => (i === 0 ? tOn(root, 0.85) : i === 10 ? tOn(root + 7, 0.5) : tOff));
  const softStab = (alto: number, seventh: number): BabyStep[] =>
    Array.from({ length: 16 }, (_, i) =>
      i === 4 ? tOn(alto, 0.45) : i === 12 ? tOn(seventh, 0.4) : tOff);

  const SEVENTH = [10, 10, 11, 10]; // Am7 D7 Gmaj7 Em7
  const buildBacking = (
    id: string, bars: number, chordIdx: readonly number[],
    opts: { groove: "house_push" | "laid_back" | null; grooveAmt: number; seed: number; keys: boolean; padBars: number },
  ): BabyPattern => {
    const bassSteps: BabyStep[] = [];
    const keySteps: BabyStep[] = [];
    const padSteps: BabyStep[] = [];
    chordIdx.forEach((ci, b) => {
      const vv = v[ci]!;
      bassSteps.push(...sparseBass(vv[0]!));
      keySteps.push(...(opts.keys ? softStab(vv[2]!, vv[0]! + 12 + SEVENTH[ci]!) : Array.from({ length: 16 }, () => tOff)));
      for (let s = 0; s < 16; s++) {
        padSteps.push(opts.padBars > b && s === 0 ? tOn(vv[3]!, 0.42, { gateBeats: tRat(4, 1) }) : tOff);
      }
    });
    let pattern: BabyPattern = {
      id, bars, stepsPerBar: 16, subdivisionBeats: tRat(1, 4), swing: 0.125, seed: opts.seed,
      tracks: [
        { id: "bass", presetId: "bass_sub_round", kind: "synth", lengthSteps: bars * 16, steps: bassSteps, channel: 0 },
        { id: "keys", presetId: "keys_soft_square", kind: "synth", lengthSteps: bars * 16, steps: keySteps, channel: 1 },
        { id: "pad", presetId: "pad_glacier", kind: "synth", lengthSteps: bars * 16, steps: padSteps, channel: 3 },
      ],
    };
    if (opts.groove) pattern = applyGroove(pattern, opts.groove, opts.grooveAmt);
    return pattern;
  };

  // 4-chord loop across 8 bars; pad only opens the piece (bars 1-2), then space.
  const backA = buildBacking("tape_back_A", 4, [0, 1, 2, 3],
    { groove: "house_push", grooveAmt: 0.6, seed: 606, keys: true, padBars: 2 });
  const backB = buildBacking("tape_back_B", 2, [0, 1],
    { groove: "laid_back", grooveAmt: 0.8, seed: 707, keys: false, padBars: 0 });
  const backC = buildBacking("tape_back_C", 2, [2, 3],
    { groove: "house_push", grooveAmt: 0.8, seed: 808, keys: true, padBars: 0 });
  const chained = chainSections([backA, backB, backC], "12-edo", tRat(TAPE_BREAK_BPM, 1));

  // Sampler arrangement. 16 slices over the 2-bar break: slice i = break beats
  // [i/2, (i+1)/2). Voices below are scheduled in piece beats (32 total).
  const sliceOrderA = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
  const sliceOrderB = [0, 1, 4, 5, 2, 3, 6, 7, 12, 13, 8, 9, 14, 15, 10, 11];
  const sliceOrderC = [12, 13, 14, 15, 8, 9, 10, 11];
  const voices: TapeVoicePlan[] = [];
  sliceOrderA.forEach((s, i) => voices.push({
    slotId: "tape_break", beat: { n: i, d: 2 }, rate: 1, slice: s, gain: 0.5,
  }));
  sliceOrderB.forEach((s, i) => voices.push({
    slotId: "tape_break", beat: { n: 16 + i, d: 2 }, rate: 1, slice: s,
    reverse: s === 10 || s === 15, gain: 0.48,
  }));
  // Breakdown: stretched tail + granular bed replace the break (beats 16-24).
  voices.push({ slotId: "tape_stretch", beat: { n: 16, d: 1 }, rate: 1, gain: 0.22 });
  voices.push({ slotId: "tape_grains", beat: { n: 16, d: 1 }, rate: 1, gain: 0.18 });
  // C: pitched-up reorder (+2 semitones ≈ 1.122) plus a frozen slice fragment.
  sliceOrderC.forEach((s, i) => voices.push({
    slotId: "tape_break", beat: { n: 48 + i, d: 2 }, rate: 1.122, slice: s, gain: 0.5,
  }));
  voices.push({
    slotId: "tape_break", beat: { n: 24, d: 1 }, rate: 0.5, slice: 11,
    loopFrac: { start: 0.4, end: 0.6 }, gain: 0.18,
  });
  // Bar 8: six straight slices then the stutter edit lands on beat 30.5.
  [0, 1, 2, 3, 4, 5].forEach((s, i) => voices.push({
    slotId: "tape_break", beat: { n: 56 + i, d: 2 }, rate: 1, slice: s, gain: 0.5,
  }));
  voices.push({ slotId: "tape_stutter", beat: { n: 61, d: 2 }, rate: 1, gain: 0.5 });

  return {
    chained, voicingCost: voicing.ok ? voicing.cost : -1, sections: chained.sections,
    sectionPatterns: Object.freeze([backA, backB, backC]),
    voices: Object.freeze(voices), sliceOrderA: Object.freeze(sliceOrderA),
    sliceOrderB: Object.freeze(sliceOrderB), sliceOrderC: Object.freeze(sliceOrderC),
  };
}

/** Render-ready synth-backing score wrapper for the Tape Break. */
export function tapeBreakScore(): { score: BabyScore } {
  const { chained } = buildTapeBreak();
  return {
    score: {
      id: chained.id, tempoBpm: chained.tempoBpm, tuning: chained.tuning,
      pattern: {
        id: chained.id, bars: 8, stepsPerBar: 16, subdivisionBeats: tRat(1, 4),
        swing: 0.125, seed: 606, tracks: [],
      },
      events: chained.events, totalBeats: chained.totalBeats,
    },
  };
}
