/**
 * Simon Baby Sound — SOUND-002 expressive compositions (Priority 1).
 * Longer original pieces with groove, motif development, dynamic arrangement,
 * deliberate silence, and expressive modulation. Pure data construction only;
 * rendering/analysis happen in tests via the unchanged host renderer.
 */
import { makeRat, type RatValue } from "../../core/rational.js";
import { solveGlobalVoicing } from "../../stdlib/music-voicing.js";
import {
  applyGroove, buildScore, chainSections, makeFillBar, varyTrack,
  type BabyPattern, type BabyScore, type BabyStep, type ChainedScore,
} from "./groovebox.js";
import { BabySoundError } from "./presets.js";

const rat = (n: number, d = 1): RatValue => makeRat(n, d, undefined, "DIVISION_BY_ZERO");
const on = (step: number, velocity = 0.8, extra: Partial<BabyStep> = {}): BabyStep => ({ on: true, step, velocity, ...extra });
const off: BabyStep = { on: false };

export interface FunkComposition {
  readonly chained: ChainedScore;
  readonly sectionPatterns: readonly BabyPattern[];
  readonly voicingCost: number;
  readonly sections: readonly string[];
}

/**
 * Velvet Funk: 9-bar funk/jazz arrangement (A 4 bars full, B 2 bars breakdown
 * with deliberate space, C 2 bars full + 1 bar drum fill). ii–V–I–VI turnaround
 * with 7th-chord pitch classes; syncopated bass, offbeat keys stabs, developed
 * lead motif, ghost snare, house-push groove on A/C and laid-back B.
 */
/** Triad pitch classes plus the 7th interval voiced as arrangement color in keys stabs. */
const FUNK_CHORDS: readonly { readonly name: string; readonly pcs: readonly number[]; readonly seventh: number }[] = [
  { name: "Dm7", pcs: [2, 5, 9], seventh: 10 },
  { name: "G7", pcs: [7, 11, 2], seventh: 10 },
  { name: "Cmaj7", pcs: [0, 4, 7], seventh: 11 },
  { name: "A7", pcs: [9, 1, 4], seventh: 10 },
  { name: "Dm7", pcs: [2, 5, 9], seventh: 10 },
  { name: "G7", pcs: [7, 11, 2], seventh: 10 },
  { name: "Em7", pcs: [4, 7, 11], seventh: 10 },
  { name: "A7", pcs: [9, 1, 4], seventh: 10 },
];

export function buildVelvetFunk(): FunkComposition {
  // Two 4-chord DP calls (same scale as the proven Stage B demo): an 8-chord
  // single call exceeds the accepted 25k transition budget.
  const voiceSpec = {
    tuning: "12-edo" as const,
    voices: [
      { id: "bass", min: -24, max: -1, maxLeap: 12 },
      { id: "tenor", min: -12, max: 7, maxLeap: 7 },
      { id: "alto", min: -5, max: 12, maxLeap: 7 },
      { id: "soprano", min: 0, max: 19, maxLeap: 7 },
    ],
    style: { forbidParallelIntervals: [7, 0], maxSpacing: 12, allowUnison: false },
  };
  const half1 = solveGlobalVoicing({ ...voiceSpec, chords: FUNK_CHORDS.slice(0, 4).map((c) => ({ name: c.name, pcs: c.pcs })) });
  if (!half1.ok) throw new BabySoundError(half1.code, `velvet funk voicing infeasible (bars 1-4): ${half1.message}`);
  const half2 = solveGlobalVoicing({ ...voiceSpec, chords: FUNK_CHORDS.slice(4).map((c) => ({ name: c.name, pcs: c.pcs })) });
  if (!half2.ok) throw new BabySoundError(half2.code, `velvet funk voicing infeasible (bars 5-8): ${half2.message}`);
  const steps = [...half1.steps, ...half2.steps];
  const voicingCost = half1.cost + half2.cost;
  if (steps.length !== 8) throw new BabySoundError("INTERNAL", `expected 8 voiced chords, got ${steps.length}`);

  // Funk drum vocabulary shared by A/C sections.
  const kickA = [0, 6, 8, 14].map((s, i) => ({ s, v: [0.95, 0.7, 0.9, 0.75][i]! }));
  const mkDrums = (dense: boolean, seed: number): Pick<BabyPattern, "tracks"> & { seed: number } => {
    const kickSteps: BabyStep[] = Array.from({ length: 16 }, (_, i) => {
      const hit = kickA.find((k) => k.s === i);
      return hit && (dense || i === 0 || i === 8) ? on(0, dense ? hit.v : 0.85) : off;
    });
    const snareSteps: BabyStep[] = Array.from({ length: 16 }, (_, i) => {
      if (i === 4 || i === 12) return on(0, dense ? 0.9 : 0.8, { accent: true });
      if (dense && i === 15) return on(0, 0.4, { probability: 0.6 });
      return off;
    });
    const hatSteps: BabyStep[] = Array.from({ length: 16 }, (_, i) =>
      i % 2 === 0 ? on(0, i % 4 === 0 ? 0.7 : dense ? 0.45 : 0.35) : off);
    return {
      seed,
      tracks: [
        { id: "kick", presetId: "drum_kick", kind: "drums", lengthSteps: 16, steps: kickSteps, channel: 9 },
        { id: "snare", presetId: "drum_snare", kind: "drums", lengthSteps: 16, steps: snareSteps, chokeGroup: "drums", channel: 9 },
        { id: "hat", presetId: "drum_hat_open", kind: "drums", lengthSteps: 16, steps: hatSteps, chokeGroup: "drums", channel: 9 },
      ] as BabyPattern["tracks"],
    };
  };

  // Syncopated funk bass from the voiced bass line: root, fifth, octave, passing tone.
  const bassFigure = (root: number, bar: number): BabyStep[] => {
    const fifth = root + 7;
    const oct = root + 12;
    const passing = root + 2;
    const pat: (null | { st: number; v: number; a?: boolean })[] = [
      { st: root, v: 0.95 }, null, null, { st: fifth, v: 0.55 },
      null, null, { st: oct, v: 0.75 }, null,
      { st: root, v: 0.85, a: true }, null, { st: passing, v: 0.5 }, null,
      null, null, { st: fifth, v: 0.65 }, { st: root, v: 0.6 },
    ];
    // Bar 4 of A pushes the turnaround: octave anticipation on step 14.
    if (bar === 3) pat[14] = { st: oct, v: 0.8 };
    return pat.map((p) => (p ? on(p.st, p.v, p.a ? { accent: true } : {}) : off));
  };
  const sparseBass = (root: number): BabyStep[] =>
    Array.from({ length: 16 }, (_, i) => (i === 0 ? on(root, 0.9) : i === 10 ? on(root + 7, 0.55) : off));

  // Offbeat keys stabs from voiced alto/soprano plus the chord 7th as arrangement
  // color (the DP voices triads; the 7th sounds in the stab, not the voice leading).
  const stabBar = (alto: number, soprano: number, seventh: number): BabyStep[] =>
    Array.from({ length: 16 }, (_, i) =>
      i === 2 ? on(alto, 0.6) : i === 7 ? on(soprano, 0.55) : i === 11 ? on(alto, 0.5) : i === 14 ? on(seventh, 0.62) : off);

  // Lead motif: 2-bar 12-step phrase, developed per section.
  const motif = [12, 14, 16, 19, 16, 14, 12, 14, 16, 21, 19, 16];
  const leadTrack = (notes: readonly number[], preset: string): BabyPattern["tracks"][number] => ({
    id: "lead", presetId: preset, kind: "synth", lengthSteps: 12,
    steps: notes.map((n, i) =>
      i === 4 ? on(n, 0.72, { ratchet: 2 }) : i === 9 ? on(n, 0.5, { probability: 0.7 }) : on(n, 0.62)),
    channel: 2,
  });

  const buildSection = (
    id: string, bars: number, chordIdx: readonly number[],
    opts: { dense: boolean; groove: "house_push" | "laid_back" | null; grooveAmt: number; leadShift: number; leadPreset: string; seed: number; bass: "funk" | "sparse"; keys: boolean; pad: boolean },
  ): BabyPattern => {
    const n = bars * 16;
    const bassSteps: BabyStep[] = [];
    const keySteps: BabyStep[] = [];
    const padSteps: BabyStep[] = [];
    chordIdx.forEach((ci, b) => {
      const v = steps[ci]!;
      const bf = opts.bass === "funk" ? bassFigure(v[0]!, b) : sparseBass(v[0]!);
      bassSteps.push(...bf);
      const st = opts.keys ? stabBar(v[2]!, v[3]!, v[0]! + 12 + FUNK_CHORDS[ci]!.seventh) : Array.from({ length: 16 }, () => off);
      keySteps.push(...st);
      // Pad sustains whole-bar chords where present; silent in breakdown.
      for (let s = 0; s < 16; s++) {
        padSteps.push(opts.pad && (s === 0) ? on(v[3]!, 0.5, { gateBeats: rat(4, 1) }) : off);
      }
    });
    const drums = mkDrums(opts.dense, opts.seed);
    const lead = leadTrack(motif.map((m) => m + opts.leadShift), opts.leadPreset);
    let pattern: BabyPattern = {
      id, bars, stepsPerBar: 16, subdivisionBeats: rat(1, 4), swing: 0.125, seed: opts.seed,
      tracks: [
        ...drums.tracks,
        { id: "bass", presetId: "bass_finger_pluck", kind: "synth", lengthSteps: n, steps: bassSteps, channel: 0 },
        { id: "keys", presetId: "keys_tine_fm", kind: "synth", lengthSteps: n, steps: keySteps, channel: 1 },
        ...(opts.pad ? [{ id: "pad", presetId: "keys_organ", kind: "synth" as const, lengthSteps: n, steps: padSteps, channel: 3 }] : []),
        lead,
      ],
    };
    if (opts.groove) pattern = applyGroove(pattern, opts.groove, opts.grooveAmt);
    return pattern;
  };

  const sectionA = buildSection("velvet_funk_A", 4, [0, 1, 2, 3],
    { dense: true, groove: "house_push", grooveAmt: 0.6, leadShift: 0, leadPreset: "lead_saw_cry", seed: 101, bass: "funk", keys: true, pad: true });
  const sectionB = buildSection("velvet_funk_B", 2, [4, 5],
    { dense: false, groove: "laid_back", grooveAmt: 0.8, leadShift: -5, leadPreset: "lead_vowel_pd", seed: 202, bass: "sparse", keys: false, pad: false });
  const sectionC = buildSection("velvet_funk_C", 2, [6, 7],
    { dense: true, groove: "house_push", grooveAmt: 0.8, leadShift: 12, leadPreset: "lead_saw_cry", seed: 303, bass: "funk", keys: true, pad: true });
  // Varied reprise of the motif an octave up in C (melodic development, not repetition).
  const variedC = varyTrack(sectionC, "lead", { rotate: 4, shiftSteps: 0, velocityScale: 1 });
  const fill = makeFillBar("snare_fill", "drum_snare", 16, rat(1, 4), 404);

  const chained = chainSections([sectionA, sectionB, variedC, fill], "12-edo", rat(98, 1));
  return { chained, voicingCost, sections: chained.sections, sectionPatterns: Object.freeze([sectionA, sectionB, variedC, fill]) };
}

/** Render-ready score wrapper (ChainedScore already satisfies BabyRenderableScore). */
export function velvetFunkScore(): { score: BabyScore; tempo: RatValue } {
  const { chained } = buildVelvetFunk();
  const score: BabyScore = {
    id: chained.id, tempoBpm: chained.tempoBpm, tuning: chained.tuning,
    pattern: {
      id: chained.id, bars: 9, stepsPerBar: 16, subdivisionBeats: rat(1, 4),
      swing: 0.125, seed: 101, tracks: [],
    },
    events: chained.events, totalBeats: chained.totalBeats,
  };
  return { score, tempo: chained.tempoBpm };
}


// ---------------------------------------------------------------------------
// Rev B — targeted creative revision per Matthew's listening verdict (19 Dec).
// Shortens alternating keys stabs for breathing room, drops keys level under
// the high lead in section C, keeps bass and drums byte-identical for A/B,
// and adds a decisive final ensemble hit. Original buildVelvetFunk is untouched.
// ---------------------------------------------------------------------------

function shortenAlternatingStabs(steps: readonly BabyStep[]): readonly BabyStep[] {
  return steps.map((s, i) => {
    if (!s.on) return s;
    if (i === 2 || i === 11) return { ...s, gateBeats: rat(1, 8) };
    return s;
  });
}

function quietKeysInC(steps: readonly BabyStep[]): readonly BabyStep[] {
  return steps.map((s) => (s.on ? { ...s, velocity: (s.velocity ?? 0.8) * 0.7 } : s));
}

export function buildVelvetFunkRevB(): FunkComposition {
  const orig = buildVelvetFunk();
  const [pA, pB, pC, pFill] = orig.sectionPatterns;
  if (!pA || !pB || !pC || !pFill) throw new BabySoundError("INTERNAL", "expected 4 section patterns");
  const modSection = (pat: BabyPattern, fn: (steps: readonly BabyStep[]) => readonly BabyStep[]): BabyPattern => ({
    ...pat,
    tracks: pat.tracks.map((t) => (t.id === "keys" ? { ...t, steps: fn(t.steps) } : t)),
  });
  const revA = modSection(pA, shortenAlternatingStabs);
  const revB = modSection(pB, (s) => s);
  const revC = modSection(pC, (s) => quietKeysInC(shortenAlternatingStabs(s)));
  // Decisive final ensemble hit: snare accent + bass root + keys stab on the
  // very last step of the fill bar, all with extended gate.
  const fillSteps = (pFill.tracks.find((t) => t.id === "snare_fill")?.steps ?? []).map((s, i) =>
    i === 15 ? { ...s, on: true as const, step: 0, velocity: 1, accent: true, gateBeats: rat(1, 1) } : s);
  const revFill: BabyPattern = {
    ...pFill,
    tracks: [
      ...pFill.tracks.map((t) => (t.id === "snare_fill" ? { ...t, steps: fillSteps } : t)),
      { id: "bass_hit", presetId: "bass_finger_pluck", kind: "synth" as const, lengthSteps: 16,
        steps: Array.from({ length: 16 }, (_, i) => (i === 15 ? { on: true as const, step: 0, velocity: 1, accent: true, gateBeats: rat(1, 1) } : { on: false as const })), channel: 0 },
      { id: "keys_hit", presetId: "keys_tine_fm", kind: "synth" as const, lengthSteps: 16,
        steps: Array.from({ length: 16 }, (_, i) => (i === 15 ? { on: true as const, step: 12, velocity: 1, accent: true, gateBeats: rat(1, 1) } : { on: false as const })), channel: 1 },
    ],
  };
  const chained = chainSections([revA, revB, revC, revFill], "12-edo", rat(98, 1));
  return {
    chained, voicingCost: orig.voicingCost, sections: chained.sections,
    sectionPatterns: Object.freeze([revA, revB, revC, revFill]),
  };
}

/** Render-ready score wrapper for Velvet Funk Rev B. */
export function velvetFunkRevBScore(): { score: BabyScore } {
  const { chained } = buildVelvetFunkRevB();
  return {
    score: {
      id: chained.id, tempoBpm: chained.tempoBpm, tuning: chained.tuning,
      pattern: {
        id: chained.id, bars: 9, stepsPerBar: 16, subdivisionBeats: rat(1, 4),
        swing: 0.125, seed: 101, tracks: [],
      },
      events: chained.events, totalBeats: chained.totalBeats,
    },
  };
}
