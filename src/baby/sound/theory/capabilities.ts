/**
 * Simon Baby Sound — searchable machine-readable theory capabilities.
 * Each entry declares inputs, outputs, determinism, and facts/interpretation
 * boundaries. Search is deterministic lexical scoring (no hidden model).
 */

export interface TheoryCapability {
  readonly id: string;
  readonly category: "tunings" | "melody" | "harmony" | "counterpoint" | "set_theory" | "twelve_tone" | "rhythm" | "profiles" | "animation" | "instruments";
  readonly summary: string;
  readonly inputs: readonly string[];
  readonly outputs: readonly string[];
  readonly deterministic: true;
  readonly factsVsInterpretation: string;
  readonly examples: readonly { readonly call: string; readonly expected: string }[];
  readonly keywords: readonly string[];
}

export const THEORY_CAPABILITIES: readonly TheoryCapability[] = Object.freeze([
  {
    id: "baby.sound.theory.tunings",
    category: "tunings",
    summary: "Scales, modes, intervals, alternative tunings (12/19/31/24-EDO, 5-limit just, Pythagorean), scale quantization and explicit Hz/cents conversions.",
    inputs: ["rootPc", "scaleId|mode|tuningId", "step"],
    outputs: ["scale intervals", "cents", "Hz", "quantized pitch class"],
    deterministic: true,
    factsVsInterpretation: "Pure numerical/musical definitions; no interpretation.",
    examples: [
      { call: "tuningStepToCents(4, '12-edo')", expected: "400" },
      { call: "tuningCentsToStep(700, '19-edo')", expected: "11.0833..." },
    ],
    keywords: ["scale", "mode", "interval", "tuning", "edo", "just intonation", "cents", "hz", "quantize"],
  },
  {
    id: "baby.sound.theory.melody",
    category: "melody",
    summary: "Melodic analysis: intervals, contour, range, stepwise/leap ratios, phrase boundaries, transposition-invariant motifs and normalized contour; melodic similarity by interval edit distance.",
    inputs: ["notes[{pitch,onsetBeat?,durationBeats?,velocity?}]"],
    outputs: ["facts{intervals,contour,motifs,phrases}", "interpretation{tensionCurve,phrasing,notes}"],
    deterministic: true,
    factsVsInterpretation: "Intervals, range, ratios and motif recurrence are measured facts; contour shape label, phrasing and tension curve are labelled interpretation.",
    examples: [
      { call: "analyseMelody([{pitch:60},{pitch:62},{pitch:64}])", expected: "contourShape 'ascending', stepwiseRatio 1" },
    ],
    keywords: ["melody", "contour", "motif", "phrase", "interval", "phrasing", "similarity"],
  },
  {
    id: "baby.sound.theory.harmony",
    category: "harmony",
    summary: "Chord vocabulary (triads through altered/extended/quartal), chord parsing and identification, diatonic function, roman numerals, cadences, chromatic harmony, substitutions and key estimation/modulation.",
    inputs: ["chord symbols", "pitch classes", "key root/mode"],
    outputs: ["chord symbols", "roman numerals", "functions", "cadences", "key estimates", "substitutions"],
    deterministic: true,
    factsVsInterpretation: "Pitch-class content, intervals and vocabulary matches are facts; root/function readings, cadence classification and key estimates are interpretive and labelled.",
    examples: [
      { call: "identifyChord([0,4,7])", expected: "{recognized:true, symbol:'C', qualityId:'maj'}" },
      { call: "classifyCadence('G7','Cmaj7',0)", expected: "type 'authentic'" },
      { call: "tritoneSubstitution('G7')", expected: "symbol 'Db7'" },
    ],
    keywords: ["chord", "harmony", "roman", "cadence", "modulation", "key", "jazz", "substitution", "secondary dominant", "borrowed", "quartal", "quintal", "pandiatonic"],
  },
  {
    id: "baby.sound.theory.counterpoint",
    category: "counterpoint",
    summary: "SATB ranges, voicing generation, two-chord voice-leading violation report (parallels, hidden, crossing, overlap, spacing, leading tone) and species 1/2 counterpoint validation/generation.",
    inputs: ["SATB voicings", "pitch classes", "cantus firmus"],
    outputs: ["violations", "cost", "voicing", "counterpoint solution"],
    deterministic: true,
    factsVsInterpretation: "Rule violations are checked directly against explicit classical rule sets; acceptability depends on the selected profile.",
    examples: [
      { call: "checkVoiceLeading({S:72,A:67,T:64,B:60},{S:74,A:67,T:65,B:62})", expected: "hardViolationCount 0" },
    ],
    keywords: ["voice leading", "four-part", "SATB", "counterpoint", "species", "parallel fifths", "counterpoint generation"],
  },
  {
    id: "baby.sound.theory.set_theory",
    category: "set_theory",
    summary: "Post-tonal pitch-class set analysis: normal form, prime form, interval-class vector, Forte reference label (curated), transformations T/I/M, complement, symmetry, Z-relation and subsets.",
    inputs: ["pitch classes 0..11"],
    outputs: ["normalForm", "primeForm", "intervalClassVector", "symmetries", "forte|null"],
    deterministic: true,
    factsVsInterpretation: "All set-theoretic outputs are exact discrete facts under documented conventions.",
    examples: [
      { call: "primeForm([0,4,7]).string", expected: "'037'" },
      { call: "analyseSet([0,4,7]).intervalClassVector", expected: "[0,0,1,1,1,0] (ic1..ic6)" },
    ],
    keywords: ["set theory", "pitch class", "prime form", "forte", "interval class vector", "inversion", "symmetry", "post-tonal"],
  },
  {
    id: "baby.sound.theory.twelve_tone",
    category: "twelve_tone",
    summary: "Twelve-tone row validation, P/I/R/RI transforms, 12x12 serial matrix construction and validation, all 48 forms, row equivalence and hexachord invariants.",
    inputs: ["row of 12 pitch classes or note names"],
    outputs: ["validation issues", "transformed rows", "matrix + labels", "equivalence"],
    deterministic: true,
    factsVsInterpretation: "Order and membership are exact facts; row form analysis is structural.",
    examples: [
      { call: "validateRow([0,1,2,3,4,5,6,7,8,9,10,11]).valid", expected: "true" },
      { call: "twelveToneMatrix(chromaticRow).rows.length", expected: "12" },
    ],
    keywords: ["twelve-tone", "serial", "row", "matrix", "P I R RI", "permutation", "hexachord"],
  },
  {
    id: "baby.sound.theory.rhythm",
    category: "rhythm",
    summary: "Rhythmic analysis: IOI statistics, metric strength, pulse clarity, syncopation index, swing ratio estimation, expressive timing deviations and velocity statistics.",
    inputs: ["events[{onsetBeat,durationBeats?,velocity?,instrument?}]"],
    outputs: ["ioIs", "swing analysis", "syncopation", "expressive timing", "facts", "interpretation"],
    deterministic: true,
    factsVsInterpretation: "Onset offsets, IOIs and velocity statistics are facts; swing style labels and groove interpretation are labelled interpretation.",
    examples: [
      { call: "analyseRhythm([{onsetBeat:0},{onsetBeat:0.75},{onsetBeat:1},{onsetBeat:1.75}]).swing.ratio", expected: "~3.0 or swung long/short if pairs qualify" },
    ],
    keywords: ["rhythm", "swing", "groove", "syncopation", "groove analysis", "expressive timing", "velocity", "metric"],
  },
  {
    id: "baby.sound.theory.profiles",
    category: "profiles",
    summary: "Explicit selectable stylistic profiles (classical, baroque, bebop, swing, gospel, soul, funk, blues, modal, quartal/pandiatonic, post-tonal, twelve-tone, pop/rock) with vocabulary, progressions, rules and example.",
    inputs: ["profileId", "pitch classes or chord symbols"],
    outputs: ["profile definition", "vocabulary match", "interpretation"],
    deterministic: true,
    factsVsInterpretation: "Vocabulary membership is factual; style labels and profile rules are explicit selectable interpretive lenses.",
    examples: [
      { call: "listStyleProfiles().map(p=>p.id)", expected: "includes 'jazz_bebop', 'gospel', 'funk', 'blues', 'modal'" },
    ],
    keywords: ["profile", "style", "jazz", "gospel", "soul", "funk", "blues", "modal", "classical", "rules"],
  },
  {
    id: "baby.sound.theory.animation_fold",
    category: "animation",
    summary: "Deterministic baby.sound.animation_fold.v1 export for Graphics: per-event pitch/register/contour/onset/harmony/motif fields and per-bar harmonic tension/root motion, rational beat timing, no competing clock.",
    inputs: ["melody notes", "chord timeline", "rhythm events", "optional profileId/seed/sections"],
    outputs: ["animation_fold.v1 object with provenance digest"],
    deterministic: true,
    factsVsInterpretation: "Carries both measured fields and labelled interpretive harmonic tension; sections only when caller supplies them.",
    examples: [
      { call: "buildAnimationFold({melody:[...], chords:[...]})", expected: "contract 'baby.sound.animation_fold.v1'" },
    ],
    keywords: ["animation", "graphics", "fold", "visual", "timing", "contour", "tension", "motif"],
  },
  {
    id: "baby.sound.instruments",
    category: "instruments",
    summary: "Playable offline instrument models: acoustic piano, tine and reed electric pianos, drawbar/tonewheel organ, synthesis drum kit, and sampled drum kit with user sample libraries (velocity layers, round-robin, choke groups).",
    inputs: ["instrument events (note, startBeat/durationBeats, velocity, tuningCents, articulation)", "parameters", "optional sample library"],
    outputs: ["Float64Array samples", "peak/rms/clipped", "voice accounting", "tuning report"],
    deterministic: true,
    factsVsInterpretation: "Offline synthesis, not real-time or human-auditioned; labelled as approximations where physical models are simplified.",
    examples: [
      { call: "renderInstrument({instrument:'acoustic_piano', events:[...]})", expected: "deterministic samples + voice report" },
    ],
    keywords: ["piano", "electric piano", "tine", "reed", "organ", "drawbar", "tonewheel", "drum kit", "sampler", "velocity", "sustain", "articulation"],
  },
]);

export interface CapabilitySearchResult {
  readonly query: string;
  readonly matches: readonly { readonly capability: TheoryCapability; readonly score: number; readonly matchedTerms: readonly string[] }[];
}

/** Deterministic lexical search over capability id, summary, keywords and category. */
export function searchTheoryCapabilities(query: string, limit = 8): CapabilitySearchResult {
  const q = String(query ?? "").toLowerCase().trim();
  const terms = q.split(/\s+/).filter((t) => t.length > 0);
  const max = Math.max(1, Math.min(20, Math.floor(limit)));
  const scored = THEORY_CAPABILITIES.map((capability) => {
    const haystack = `${capability.id} ${capability.category} ${capability.summary} ${capability.keywords.join(" ")} ${capability.examples.map((e) => e.call).join(" ")}`.toLowerCase();
    const matchedTerms: string[] = [];
    let score = 0;
    for (const term of terms) {
      if (haystack.includes(term)) {
        score += 1;
        matchedTerms.push(term);
        if (capability.id.toLowerCase().includes(term)) score += 2;
        if (capability.keywords.some((k) => k.toLowerCase() === term)) score += 1.5;
        if (capability.category.toLowerCase() === term) score += 1;
      }
    }
    return { capability, score, matchedTerms };
  }).filter((r) => r.score > 0);
  scored.sort((a, b) => b.score - a.score || a.capability.id.localeCompare(b.capability.id));
  return Object.freeze({
    query,
    matches: Object.freeze(scored.slice(0, max).map((r) => Object.freeze({ capability: r.capability, score: Math.round(r.score * 100) / 100, matchedTerms: Object.freeze(r.matchedTerms) }))),
  });
}

/** Machine-readable index for AI discovery. */
export function describeTheoryCapabilities(): { readonly contract: string; readonly count: number; readonly capabilities: readonly { readonly id: string; readonly category: string; readonly summary: string; readonly inputs: readonly string[]; readonly outputs: readonly string[]; readonly factsVsInterpretation: string; readonly examples: readonly { readonly call: string; readonly expected: string }[] }[] } {
  return Object.freeze({
    contract: "baby.sound.theory.capabilities.v1",
    count: THEORY_CAPABILITIES.length,
    capabilities: Object.freeze(THEORY_CAPABILITIES.map((c) => Object.freeze({
      id: c.id,
      category: c.category,
      summary: c.summary,
      inputs: c.inputs,
      outputs: c.outputs,
      factsVsInterpretation: c.factsVsInterpretation,
      examples: c.examples,
    }))),
  });
}
