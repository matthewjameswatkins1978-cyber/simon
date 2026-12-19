/**
 * Glass Field — SOUND-002 ambient/microtonal piece (Priority 1 range).
 * A 19-EDO slow study for pads, sparse bells and sampler texture: the piece
 * samples its own 2-bar opening phrase (time-stretched + granular bed) and
 * plays it back under a sparser second half. Deliberate silence is structural:
 * no drums anywhere, pad drops out entirely in the middle section.
 * Pure data + deterministic buffer synthesis; host wiring lives in tests.
 */
import { makeRat, type RatValue } from "../../core/rational.js";
import { solveGlobalVoicing } from "../../stdlib/music-voicing.js";
import { applyGroove, buildScore, chainSections, type BabyPattern, type BabyScore, type BabyStep, type ChainedScore } from "./groovebox.js";
import { BabySoundError } from "./presets.js";

const gRat = (n: number, d = 1): RatValue => makeRat(n, d, undefined, "DIVISION_BY_ZERO");
const gOn = (step: number, velocity = 0.8, extra: Partial<BabyStep> = {}): BabyStep => ({ on: true, step, velocity, ...extra });
const gOff: BabyStep = { on: false };

export const GLASS_FIELD_BPM = 72;
export const GLASS_FIELD_SEED = 707;
export const GLASS_FIELD_TUNING = "19-edo";

/** 19-EDO major-shaped triads (6-step third, 11-step fifth) on a modal cycle. */
const FIELD_CHORDS: readonly { readonly name: string; readonly pcs: readonly number[] }[] = [
  { name: "field I", pcs: [0, 6, 11] },
  { name: "field IV", pcs: [7, 13, 18] },
  { name: "field v", pcs: [11, 16, 3] },
  { name: "field VI", pcs: [4, 10, 15] },
];

export interface GlassFieldPlan {
  readonly chained: ChainedScore;
  readonly sectionPatterns: readonly BabyPattern[];
  readonly seedPhrase: BabyPattern;
  readonly voicingCost: number;
  readonly sections: readonly string[];
  readonly stretchBeats: { readonly n: number; readonly d: number };
  readonly stretchFactor: number;
  readonly grainBeats: number;
}

/**
 * 8 bars @72bpm. A (bars 1-4): pads + seed bell phrase. B (bars 5-6): pad
 * only under the stretched seed + granular bed (bells rest). C (bars 7-8):
 * bells return transposed up a fourth with shimmer.
 */
export function buildGlassField(): GlassFieldPlan {
  const voicing = solveGlobalVoicing({
    tuning: GLASS_FIELD_TUNING,
    voices: [
      { id: "bass", min: -24, max: -6, maxLeap: 11 },
      { id: "tenor", min: -12, max: 5, maxLeap: 11 },
      { id: "alto", min: -2, max: 12, maxLeap: 11 },
      { id: "soprano", min: 4, max: 19, maxLeap: 11 },
    ],
    chords: FIELD_CHORDS.map((c) => ({ name: c.name, pcs: [...c.pcs] })),
    style: { forbidParallelIntervals: [11, 0], maxSpacing: 19, allowUnison: false },
  });
  if (!voicing.ok) throw new BabySoundError(voicing.code, `glass field voicing infeasible: ${voicing.message}`);
  const steps = voicing.steps;

  // The 2-bar seed phrase: sparse bells from voiced soprano/alto, long gates.
  const seedBell = (bar: number, transpose: number): BabyStep[] => {
    const v = steps[bar]!;
    return Array.from({ length: 16 }, (_, i) =>
      i === 0 ? gOn(v[3]! + transpose, 0.55, { gateBeats: gRat(3, 1) })
      : i === 6 ? gOn(v[2]! + transpose, 0.45, { gateBeats: gRat(2, 1) })
      : i === 11 ? gOn(v[3]! + transpose + 2, 0.4, { gateBeats: gRat(2, 1) })
      : gOff);
  };
  const seedPhrase: BabyPattern = {
    id: "glass_seed", bars: 2, stepsPerBar: 16, subdivisionBeats: gRat(1, 4),
    swing: 0, seed: GLASS_FIELD_SEED,
    tracks: [{
      id: "bells", presetId: "lead_bell_fm", kind: "synth", lengthSteps: 32,
      steps: [...seedBell(0, 0), ...seedBell(1, 0)], channel: 2,
    }],
  };

  const padBar = (soprano: number): BabyStep[] =>
    Array.from({ length: 16 }, (_, i) => (i === 0 ? gOn(soprano, 0.42, { gateBeats: gRat(4, 1) }) : gOff));
  const buildSection = (
    id: string, bars: number, chordIdx: readonly number[],
    opts: { bells: "seed" | "rest" | "fourth"; pad: boolean; grooveAmt: number; seed: number },
  ): BabyPattern => {
    const bellSteps: BabyStep[] = [];
    const padSteps: BabyStep[] = [];
    chordIdx.forEach((ci) => {
      const v = steps[ci]!;
      if (opts.bells === "seed") bellSteps.push(...seedBell(ci, 0));
      else if (opts.bells === "fourth") bellSteps.push(...seedBell(ci, 7).map((s) => (s.on ? { ...s, velocity: Math.min(1, (s.velocity ?? 0.5) + 0.08) } : s)));
      else bellSteps.push(...Array.from({ length: 16 }, () => gOff));
      padSteps.push(...(opts.pad ? padBar(v[3]!) : Array.from({ length: 16 }, () => gOff)));
    });
    let pattern: BabyPattern = {
      id, bars, stepsPerBar: 16, subdivisionBeats: gRat(1, 4), swing: 0, seed: opts.seed,
      tracks: [
        { id: "bells", presetId: "lead_bell_fm", kind: "synth", lengthSteps: bars * 16, steps: bellSteps, channel: 2 },
        { id: "pad", presetId: "pad_glacier", kind: "synth", lengthSteps: bars * 16, steps: padSteps, channel: 3 },
      ],
    };
    if (opts.grooveAmt > 0) pattern = applyGroove(pattern, "laid_back", opts.grooveAmt);
    return pattern;
  };

  const sectionA = buildSection("glass_A", 4, [0, 1, 2, 3], { bells: "seed", pad: true, grooveAmt: 0.4, seed: 701 });
  const sectionB = buildSection("glass_B", 2, [0, 1], { bells: "rest", pad: true, grooveAmt: 0.6, seed: 702 });
  const sectionC = buildSection("glass_C", 2, [2, 3], { bells: "fourth", pad: true, grooveAmt: 0.4, seed: 703 });
  const chained = chainSections([sectionA, sectionB, sectionC], GLASS_FIELD_TUNING, gRat(GLASS_FIELD_BPM, 1));
  return {
    chained, seedPhrase, voicingCost: voicing.ok ? voicing.cost : -1, sections: chained.sections,
    sectionPatterns: Object.freeze([sectionA, sectionB, sectionC]),
    stretchBeats: { n: 16, d: 1 }, stretchFactor: 2, grainBeats: 32,
  };
}

/** Render-ready score wrapper for Glass Field. */
export function glassFieldScore(): { score: BabyScore } {
  const { chained } = buildGlassField();
  return {
    score: {
      id: chained.id, tempoBpm: chained.tempoBpm, tuning: chained.tuning,
      pattern: {
        id: chained.id, bars: 8, stepsPerBar: 16, subdivisionBeats: gRat(1, 4),
        swing: 0, seed: 701, tracks: [],
      },
      events: chained.events, totalBeats: chained.totalBeats,
    },
  };
}

/** Standalone render-ready score for the 2-bar seed phrase (the sample source). */
export function glassSeedScore(): { score: BabyScore } {
  const { seedPhrase } = buildGlassField();
  const events = buildScore(seedPhrase, GLASS_FIELD_TUNING, gRat(GLASS_FIELD_BPM, 1)).events;
  return {
    score: {
      id: seedPhrase.id, tempoBpm: gRat(GLASS_FIELD_BPM, 1), tuning: GLASS_FIELD_TUNING,
      pattern: seedPhrase, events, totalBeats: gRat(8, 1),
    },
  };
}
