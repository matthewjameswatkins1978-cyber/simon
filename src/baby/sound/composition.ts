/**
 * Simon Baby Sound — Stage B demonstration composition.
 * Four-bar original piece: global voicing (accepted stdlib DP, unchanged) drives
 * bass/pad steps; groovebox supplies drums + polyrhythmic lead; sampler drums
 * are rendered by the host layer. Pure data construction only.
 */
import { makeRat, type RatValue } from "../../core/rational.js";
import { solveGlobalVoicing, type VoicingSolveOutcome } from "../../stdlib/music-voicing.js";
import { applyGroove, buildScore, chainSections, makeFillBar, varyTrack, type BabyPattern, type BabyScore, type BabyStep, type ChainedScore } from "./groovebox.js";
import { BabySoundError } from "./presets.js";

const rat = (n: number, d = 1): RatValue => makeRat(n, d, undefined, "DIVISION_BY_ZERO");
const on = (step: number, velocity = 0.8, extra: Partial<BabyStep> = {}): BabyStep => ({ on: true, step, velocity, ...extra });
const off: BabyStep = { on: false };

export interface DemoComposition {
  readonly score: BabyScore;
  readonly voicing: VoicingSolveOutcome;
  readonly pattern: BabyPattern;
}

export function buildFourBarDemo(): DemoComposition {
  const voicing = solveGlobalVoicing({
    tuning: "12-edo",
    voices: [
      { id: "bass", min: -24, max: -1, maxLeap: 12 },
      { id: "tenor", min: -12, max: 7, maxLeap: 7 },
      { id: "alto", min: -5, max: 12, maxLeap: 7 },
      { id: "soprano", min: 0, max: 19, maxLeap: 7 },
    ],
    chords: [
      { name: "I", pcs: [0, 4, 7] },
      { name: "vi", pcs: [9, 0, 4] },
      { name: "IV", pcs: [5, 9, 0] },
      { name: "V", pcs: [7, 11, 2] },
    ],
    style: { forbidParallelIntervals: [7, 0], maxSpacing: 12, allowUnison: false },
  });
  if (!voicing.ok) throw new BabySoundError(voicing.code, `demo voicing infeasible: ${voicing.message}`);

  const bassSteps: BabyStep[] = [];
  const padSteps: BabyStep[] = [];
  for (let bar = 0; bar < 4; bar++) {
    const steps = voicing.steps[bar]!;
    for (let s = 0; s < 16; s++) {
      bassSteps.push(s % 4 === 0 ? on(steps[0]!, s === 0 ? 0.95 : 0.8, s === 8 ? { accent: true } : {}) : off);
      padSteps.push(s === 0 || s === 8 ? on(steps[3]!, 0.55, { gateBeats: rat(2, 1) }) : s === 4 || s === 12 ? on(steps[2]!, 0.45, { gateBeats: rat(2, 1) }) : off);
    }
  }
  const kickSteps: BabyStep[] = Array.from({ length: 16 }, (_, i) => (i % 4 === 0 ? on(0, 0.95) : off));
  const snareSteps: BabyStep[] = Array.from({ length: 16 }, (_, i) => (i === 4 || i === 12 ? on(0, 0.9, { accent: true }) : off));
  // hat: independent length 12 over 16-step bars -> polyrhythm; every other step on
  const hatSteps: BabyStep[] = Array.from({ length: 12 }, (_, i) => (i % 2 === 0 ? on(0, i % 4 === 0 ? 0.7 : 0.45) : off));
  // lead arp: independent length 12, ratchet flam on step 5, probability ghost at 9
  const leadNotes = [12, 16, 19, 24, 19, 16, 12, 16, 19, 24, 21, 19];
  const leadSteps: BabyStep[] = leadNotes.map((n, i) => i === 5 ? on(n, 0.7, { ratchet: 2 }) : i === 9 ? on(n, 0.5, { probability: 0.75 }) : on(n, 0.62));

  const pattern: BabyPattern = {
    id: "baby_sound_four_bar_demo",
    bars: 4,
    stepsPerBar: 16,
    subdivisionBeats: rat(1, 4),
    swing: 0.125, // 1/8: exact at PPQ 480 (documents the INEXACT_TICK_CONVERSION boundary)
    seed: 42,
    tracks: [
      { id: "kick", presetId: "drum_kick", kind: "drums", lengthSteps: 16, steps: kickSteps, channel: 9 },
      { id: "snare", presetId: "drum_snare", kind: "sampler", lengthSteps: 16, steps: snareSteps, chokeGroup: "drums", channel: 9 },
      { id: "hat", presetId: "drum_hat", kind: "drums", lengthSteps: 12, steps: hatSteps, chokeGroup: "drums", channel: 9 },
      { id: "bass", presetId: "bass_sub_round", kind: "synth", lengthSteps: 64, steps: bassSteps, channel: 0 },
      { id: "pad", presetId: "pad_warm_nowhere", kind: "synth", lengthSteps: 64, steps: padSteps, channel: 1 },
      { id: "lead", presetId: "lead_glass_fm", kind: "synth", lengthSteps: 12, steps: leadSteps, channel: 2 },
    ],
  };
  const score = buildScore(pattern, "12-edo", rat(112, 1));
  return { score, voicing, pattern };
}

/**
 * End-to-end arrangement demo: A (four-bar demo) -> B (lead variation + laid-back
 * groove) -> fill bar -> A. 13 bars total. Exercises chaining, variation,
 * groove, fills and the renderer as one integration path.
 */
export function buildChainedDemo(): ChainedScore {
  const { pattern } = buildFourBarDemo();
  const bSection = applyGroove(varyTrack(pattern, "lead", { rotate: 3, shiftSteps: 12 }), "laid_back", 0.8);
  const fill = makeFillBar("snare_fill", "drum_snare", 16, rat(1, 4), 42);
  return chainSections([pattern, bSection, fill, pattern], "12-edo", rat(112, 1));
}
