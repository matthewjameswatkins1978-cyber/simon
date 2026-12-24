import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

import {
  // tunings
  describeInterval, pitchClassName, mod12, getScale, getMode, MODES, SCALES, scalePitchClasses, quantizeToScale,
  tuningStepToCents, tuningStepToHz, tuningCentsToStep, hzToTuningStep, midiToHzExpressive, tuningIntervalCents, compareTuningStep,
  // set theory
  normalForm, primeForm, intervalClassVector, analyseSet, transposeSet, invertSet, multiplySet, complementSet, subsets, areZRelated, sameSetClass,
  // twelve-tone
  parseRow, validateRow, transformRow, twelveToneMatrix, validateTwelveToneMatrix, allRowForms, rowsEquivalent, rowNames, hexachordInvariants,
  // harmony
  parseChordSymbol, chordPitchClasses, buildChord, identifyChord, diatonicChords, romanNumeral, classifyCadence, harmonicFunctionOfChord,
  tritoneSubstitution, secondaryDominant, secondaryDominants, modalMixture, chromaticallyAlteredChords, dominantSubstitutions,
  quartalQuartalChord, quintalChord, pandiatonicChord, estimateKey, chordHistogram, analyseProgression, analyseHarmonyProgression,
  // melody
  analyseMelody, melodicSimilarity,
  // counterpoint
  SATB_RANGES, validateSATBVoicing, checkVoiceLeading, generateSATBVoicings, voiceFourParts, checkSpeciesCounterpoint, generateSpeciesCounterpoint,
  // rhythm
  metricStrength, analyseSwing, analyseRhythm, applySwingToOnsets, quantizeOnsets,
  // profiles
  STYLE_PROFILES, getStyleProfile, listStyleProfiles, profileVocabularyMatch, interpretWithProfile,
  // capabilities
  THEORY_CAPABILITIES, searchTheoryCapabilities, describeTheoryCapabilities,
  // animation
  buildAnimationFold,
} from "../src/baby/sound/theory/index.js";
import { velvetFunkScore } from "../src/baby/sound/index.js";

// ---------------------------------------------------------------------------
// Tunings, scales, intervals
// ---------------------------------------------------------------------------

test("theory tunings: EDO, just intonation and explicit Hz/cents conversions", () => {
  assert.equal(tuningStepToCents(4, "12-edo"), 400);
  assert.ok(Math.abs(tuningStepToCents(4, "19-edo") - (4800 / 19)) < 1e-9);
  assert.ok(Math.abs(tuningStepToCents(4, "31-edo") - (4800 / 31)) < 1e-9);
  assert.ok(Math.abs(tuningStepToCents(4, "just-5limit") - 386.3137138648348) < 1e-9);
  assert.ok(Math.abs(tuningStepToCents(7, "just-5limit") - 701.9550008653874) < 1e-9);
  assert.ok(Math.abs(tuningCentsToStep(400, "12-edo") - 4) < 1e-12);
  // 12-EDO step 1 = 100 cents
  assert.ok(Math.abs(tuningStepToHz(0, "12-edo", 440) - 440) < 1e-9);
  assert.ok(Math.abs(tuningStepToHz(12, "12-edo", 440) - 880) < 1e-9);
  assert.equal(hzToTuningStep(880, "12-edo", 440), 12);
  assert.ok(Math.abs(midiToHzExpressive(69) - 440) < 1e-9);
  assert.ok(Math.abs(midiToHzExpressive(69, 1200) - 880) < 1e-9);
  assert.ok(Math.abs(midiToHzExpressive(69, 50) / midiToHzExpressive(69, 0) - Math.pow(2, 50 / 1200)) < 1e-12);
  assert.ok(Math.abs(tuningIntervalCents(0, 4, "just-5limit") - 386.3137138648348) < 1e-9);
  const cmp = compareTuningStep(4, "19-edo");
  assert.ok(cmp.deviationFrom12EdoCents !== 0);
});

test("theory scales/modes: pitch classes, modes, quantization, intervals", () => {
  assert.deepEqual(scalePitchClasses(0, "major"), [0, 2, 4, 5, 7, 9, 11]);
  assert.deepEqual(scalePitchClasses(0, "dorian"), [0, 2, 3, 5, 7, 9, 10]);
  assert.deepEqual(scalePitchClasses(9, "natural_minor"), [9, 11, 0, 2, 4, 5, 7]);
  assert.equal(getMode("dorian").intervals.length, 7);
  assert.deepEqual(getMode("lydian").intervals, [0, 2, 4, 6, 7, 9, 11]);
  assert.ok(MODES.length === 7);
  assert.ok(SCALES.some((s) => s.id === "harmonic_minor"));
  const q = quantizeToScale(1, 0, "major");
  // tied between 0 and 2: deterministic tie picks lower degree (C)
  assert.equal(q.quantizedPc, 0);
  assert.equal(q.deviationSemitones, 1);
  const q2 = quantizeToScale(1.1, 0, "major");
  assert.equal(q2.quantizedPc, 2);
  assert.ok(Math.abs(q2.deviationCents + 90) < 1e-9);
  assert.equal(describeInterval(7).name, "P5");
  assert.equal(describeInterval(-3).name, "-m3");
  assert.equal(describeInterval(6).name, "TT");
  assert.equal(pitchClassName(10), "A#");
  assert.equal(pitchClassName(10, true), "Bb");
  assert.equal(mod12(-1), 11);
});

// ---------------------------------------------------------------------------
// Set theory (independent fixtures verified with Baby Maths)
// ---------------------------------------------------------------------------

test("theory set theory: prime forms and ICVs match independent fixtures", () => {
  const cases: [number[], number[], number[]][] = [
    [[0, 4, 7], [0, 3, 7], [0, 0, 1, 1, 1, 0]],
    [[9, 0, 4], [0, 3, 7], [0, 0, 1, 1, 1, 0]],
    [[0, 1, 2, 3], [0, 1, 2, 3], [3, 2, 1, 0, 0, 0]],
    [[0, 2, 4, 7, 9], [0, 2, 4, 7, 9], [0, 3, 2, 1, 4, 0]],
    [[0, 2, 4, 5, 7, 9, 11], [0, 1, 3, 5, 6, 8, 10], [2, 5, 4, 3, 6, 1]],
    [[0, 2, 4, 6, 8, 10], [0, 2, 4, 6, 8, 10], [0, 6, 0, 6, 0, 3]],
  ];
  for (const [input, pf, icv] of cases) {
    assert.deepEqual([...primeForm(input).primeForm], pf, `prime form of ${input}`);
    assert.deepEqual([...intervalClassVector(input)], icv, `ICV of ${input}`);
  }
  // dominant seventh = half-diminished class 4-27 (inversionally related)
  assert.equal(primeForm([0, 4, 7, 10]).string, primeForm([0, 3, 6, 10]).string);
  assert.equal(primeForm([0, 4, 7, 10]).string, "0258");
  assert.equal(primeForm([0, 4, 7, 11]).string, "0158");
  assert.equal(primeForm([0, 4, 7, 11]).string.length, 4);
});

test("theory set theory: normal form, transformations, symmetry, Forte labels, Z-relation", () => {
  assert.deepEqual(normalForm([9, 0, 4]).normalForm, [0, 3, 7]);
  assert.equal(normalForm([9, 0, 4]).transposition, 9);
  assert.equal(normalForm([9, 0, 4]).span, 7);
  const aug = analyseSet([0, 4, 8]);
  assert.equal(aug.primeFormString, "048");
  assert.equal(aug.forte, "3-12");
  assert.equal(aug.inversionallySymmetrical, true);
  assert.equal(aug.transpositionallySymmetrical, true);
  assert.equal(aug.symmetryOrder, 3);
  assert.equal(analyseSet([0, 4, 7]).forte, "3-11");
  assert.equal(analyseSet([0, 3, 6, 9]).forte, "4-28");
  // Z-related pair 4-Z15 / 4-Z29 share ICV but differ in prime form
  assert.equal(areZRelated([0, 1, 4, 6], [0, 1, 3, 7]), true);
  assert.equal(areZRelated([0, 4, 7], [0, 3, 7]), false);
  assert.deepEqual([...transposeSet([0, 4, 7], 2)], [2, 6, 9]);
  assert.deepEqual([...invertSet([0, 4, 7])], [0, 5, 8]);
  assert.deepEqual([...multiplySet([0, 4, 7], 5)], [0, 8, 11]);
  assert.deepEqual([...complementSet([0, 4, 7])], [1, 2, 3, 5, 6, 8, 9, 10, 11]);
  assert.equal(subsets([0, 4, 7], 2, 2).length, 3);
  assert.equal(sameSetClass([0, 4, 7], [2, 6, 9]), true);
});

// ---------------------------------------------------------------------------
// Twelve-tone
// ---------------------------------------------------------------------------

const ROW = [0, 2, 4, 7, 9, 11, 1, 3, 5, 6, 8, 10];

test("theory twelve-tone: validation, transformations and matrix match Maths fixtures", () => {
  assert.equal(validateRow(ROW).valid, true);
  const badDup = validateRow([0, 0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.equal(badDup.valid, false);
  assert.ok(badDup.issues.some((i) => i.includes("repeats")));
  const missing = validateRow([0, 1, 2]);
  assert.equal(missing.valid, false);

  assert.deepEqual([...transformRow(ROW, "I", 0).row], [0, 10, 8, 5, 3, 1, 11, 9, 7, 6, 4, 2]);
  assert.deepEqual([...transformRow(ROW, "P", 5).row], [5, 7, 9, 0, 2, 4, 6, 8, 10, 11, 1, 3]);
  assert.deepEqual([...transformRow(ROW, "I", 5).row], [5, 3, 1, 10, 8, 6, 4, 2, 0, 11, 9, 7]);
  assert.deepEqual([...transformRow(ROW, "R", 0).row], [10, 8, 6, 5, 3, 1, 11, 9, 7, 4, 2, 0]);
  assert.deepEqual([...transformRow(ROW, "RI", 0).row], [2, 4, 6, 7, 9, 11, 1, 3, 5, 8, 10, 0]);

  const m = twelveToneMatrix(ROW);
  assert.equal(m.rows.length, 12);
  assert.deepEqual([...m.rows[0]!], ROW);
  assert.deepEqual(m.rows.map((r) => r[0]), [0, 10, 8, 5, 3, 1, 11, 9, 7, 6, 4, 2]);
  assert.equal(m.rows[2]![5], 7);
  assert.equal(m.rows[5]![2], 5);
  assert.equal(m.rows[11]![11], 0);
  assert.equal(validateTwelveToneMatrix(ROW, m).valid, true);
  assert.equal(m.rowLabels[0], "P0");
  assert.equal(m.columnLabels[0], "I0");
  // Transposition of the row input normalises the matrix top row to start at 0
  const shifted = twelveToneMatrix(ROW.map((p) => (p + 5) % 12));
  assert.deepEqual([...shifted.rows[0]!], ROW);
  assert.equal(allRowForms(ROW).length, 48);
  assert.deepEqual(rowsEquivalent(ROW, transformRow(ROW, "RI", 7).row), { equivalent: true, form: "RI", transposition: 7 });
  assert.deepEqual([...rowNames(ROW)].slice(0, 7), ["C", "D", "E", "G", "A", "B", "C#"]);
  assert.equal(hexachordInvariants(ROW).length, 11);
  assert.throws(() => parseRow([0, 1]), /12 pitch classes/);
});

// ---------------------------------------------------------------------------
// Harmony
// ---------------------------------------------------------------------------

test("theory harmony: chord parsing, identification, inversions and vocabulary", () => {
  assert.equal(parseChordSymbol("Cmaj7").rootPc, 0);
  assert.equal(parseChordSymbol("Cmaj7").qualityId, "maj7");
  assert.deepEqual([...chordPitchClasses("Dm7")], [0, 2, 5, 9]);
  assert.deepEqual([...chordPitchClasses("G7b9")], [2, 5, 7, 8, 11]);
  assert.deepEqual([...chordPitchClasses("D/F#")], [2, 6, 9]);
  assert.equal(parseChordSymbol("D/F#").slashBass, true);
  assert.equal(parseChordSymbol("Bb7#9").rootPc, 10);
  const c = identifyChord([0, 4, 7]);
  assert.equal(c.recognized, true);
  assert.equal(c.symbol, "C");
  assert.equal(c.qualityId, "maj");
  const inv = identifyChord([0, 4, 7], 4);
  assert.equal(inv.symbol, "C");
  assert.equal(inv.inversion, 1);
  assert.deepEqual(inv.candidates.includes("C"), true);
  assert.equal(identifyChord([0, 3, 7], 0).symbol, "Cm");
  assert.equal(identifyChord([9, 0, 4, 7], 9).symbol, "Am7");
  assert.equal(identifyChord([0, 1, 2, 3]).recognized, false);
  const approx = identifyChord([0, 4, 7, 10, 1]); // C7 + Db (b9)
  assert.equal(approx.recognized, true);
  assert.ok(approx.candidates.length > 0);
});

test("theory harmony: diatonic chords, functions, roman numerals and cadences", () => {
  const diat = diatonicChords(0, "major");
  assert.deepEqual(diat.map((c) => c.roman), ["Imaj7", "ii7", "iii7", "IVmaj7", "V7", "vi7", "viiø7"]);
  assert.deepEqual(diat.map((c) => c.symbol), ["Cmaj7", "Dm7", "Em7", "Fmaj7", "G7", "Am7", "Bm7b5"]);
  assert.equal(diat[0]!.function, "tonic");
  assert.equal(diat[4]!.function, "dominant");
  const minor = diatonicChords(9, "natural_minor");
  assert.equal(minor[0]!.rootPc, 9);
  assert.equal(romanNumeral("G7", 0, "major").roman, "V7");
  assert.equal(romanNumeral("Dm7", 0, "major").roman, "ii7");
  assert.equal(romanNumeral("Db7", 0, "major").roman, "bII7");
  assert.equal(harmonicFunctionOfChord(7, "dom7", 0, "major"), "dominant");
  assert.equal(classifyCadence("G7", "Cmaj7", 0, "major").type, "authentic");
  assert.equal(classifyCadence("Fmaj7", "Cmaj7", 0, "major").type, "plagal");
  assert.equal(classifyCadence("G7", "Am7", 0, "major").type, "deceptive");
  assert.equal(classifyCadence("Dm7", "G7", 0, "major").type, "half");
  assert.equal(classifyCadence("Bb7", "Cmaj7", 0, "major").type, "modal");
  assert.equal(classifyCadence("C", "Dm", 0, "major").type, "none");
});

test("theory harmony: chromatic harmony, jazz extended chords and substitutions", () => {
  const vv = secondaryDominant(5, 0, "major"); // V/V in C = D7
  assert.equal(vv.symbol, "D7");
  assert.equal(vv.targetPc, 7);
  const sds = secondaryDominants(0, "major");
  assert.equal(sds.length, 6);
  assert.ok(sds.some((c) => c.label === "V/V" && c.symbol === "D7"));
  const tri = tritoneSubstitution("G7");
  assert.equal(tri.symbol, "Db7");
  assert.equal(tri.rootPc, 1);
  const sub9 = dominantSubstitutions("G7", 0);
  assert.ok(sub9.some((s) => s.kind === "tritone_sub" && s.symbol === "Db7"));
  assert.ok(sub9.some((s) => s.kind === "related_ii_V"));
  assert.ok(sub9.some((s) => s.kind === "altered_colour"));
  const mixture = modalMixture(0, "major", "natural_minor");
  const syms = mixture.map((c) => c.symbol);
  assert.ok(syms.includes("Abmaj7") || syms.includes("G#maj7"));
  assert.ok(syms.includes("Bb7") || syms.includes("A#7"));
  const altered = chromaticallyAlteredChords(0, "major");
  assert.ok(altered.some((c) => c.label === "bII (Neapolitan)" && c.symbol === "Db"));
  const ger = altered.find((c) => c.label === "Ger+6")!;
  assert.deepEqual([...ger.pitchClasses], [0, 3, 6, 8]);
  assert.equal(buildChord(2, "dom7s9").symbol, "D7#9");
  assert.deepEqual([...chordPitchClasses("D7#9")], [0, 2, 5, 6, 9]);
});

test("theory harmony: quartal/quintal/pandiatonic and key estimation/progression analysis", () => {
  const q4 = quartalQuartalChord(2, 4);
  assert.deepEqual([...q4.pitchClasses], [2, 7, 0, 5]);
  assert.equal(q4.quartalStack, true);
  const q5 = quintalChord(0, 3);
  assert.deepEqual([...q5.pitchClasses], [0, 7, 2]);
  assert.equal(q5.quintalStack, true);
  const pan = pandiatonicChord(0, "dorian", [0, 2, 4, 6]);
  assert.deepEqual([...pan.pitchClasses], [0, 3, 7, 10]);
  const est = estimateKey(chordHistogram(["C", "F", "G", "C"]), 5);
  assert.equal(est.best.keyPc, 0);
  assert.equal(est.best.mode, "major");
  assert.ok(est.estimates.length === 5);
  const prog = analyseProgression(["Dm7", "G7", "Cmaj7"], 0, "major");
  assert.equal(prog.chords[2]!.roman, "Imaj7");
  assert.ok(prog.cadences.some((c) => c.type === "authentic"));
  assert.ok(prog.facts.length >= 3);
  // Auto key detection when key omitted
  const auto = analyseProgression(["C", "F", "G", "C"]);
  assert.equal(auto.keyRootPc, 0);
  // Modulation windows detect key-centre change across C major -> G major section
  const mod = analyseHarmonyProgression(["C", "F", "G", "C", "G", "C", "D7", "G"], 0, "major");
  assert.ok(mod.modulation.length > 0);
  const usingProfile = interpretWithProfile("jazz_bebop", ["Dm7", "G7", "Cmaj7"]);
  assert.ok(usingProfile.interpretation.includes("Jazz"));
});

// ---------------------------------------------------------------------------
// Melody
// ---------------------------------------------------------------------------

test("theory melody: intervals, contour, phrases, motifs and similarity", () => {
  const phrase = [
    { pitch: 60, onsetBeat: 0, durationBeats: 1, velocity: 0.7 },
    { pitch: 62, onsetBeat: 1, durationBeats: 0.5, velocity: 0.8 },
    { pitch: 64, onsetBeat: 1.5, durationBeats: 0.25, velocity: 0.8 },
    { pitch: 62, onsetBeat: 3.0, durationBeats: 1, velocity: 0.6 },
    { pitch: 60, onsetBeat: 4.0, durationBeats: 1, velocity: 0.7 },
  ];
  const a = analyseMelody(phrase);
  assert.equal(a.noteCount, 5);
  assert.deepEqual(a.intervals.map((i) => i.semitones), [2, 2, -2, -2]);
  assert.equal(a.facts.contourShape, "arch");
  assert.equal(a.facts.stepwiseRatio, 1);
  assert.equal(a.facts.rangeSemitones, 4);
  assert.deepEqual([...a.facts.contourNormalized], [-1, 0, 1, 0, -1]);
  assert.ok(a.facts.phraseBoundaries.some((p) => p.reason === "rest_gap"));
  // Motif [2,2] repeats at index 0 and its contour inversion [-2,-2] at index 2
  assert.ok(a.facts.motifs.some((m) => m.exactTranspositions >= 2));
  assert.ok(a.facts.motifs.some((m) => m.occurrences.some((o) => o.inverted)));
  // Similarity: transposed copy is identical shape
  const transposed = phrase.map((n) => ({ ...n, pitch: n.pitch + 7 }));
  assert.equal(melodicSimilarity(phrase, transposed).distance, 0);
  const altered = [{ pitch: 60 }, { pitch: 65 }, { pitch: 60 }, { pitch: 65 }];
  assert.ok(melodicSimilarity(phrase, altered).distance > 0);
  // Facts vs interpretation separated
  assert.ok(Array.isArray(a.interpretation.tensionCurve));
  assert.equal(a.interpretation.tensionCurve.length, 5);
  assert.throws(() => analyseMelody([{ pitch: 60, velocity: 2 }]), /velocity/);
});

// ---------------------------------------------------------------------------
// Voice leading and counterpoint
// ---------------------------------------------------------------------------

test("theory counterpoint: SATB validation, parallel fifths detection and cost", () => {
  const good = { S: 72, A: 67, T: 64, B: 60 };
  assert.equal(validateSATBVoicing(good).length, 0);
  const badRange = validateSATBVoicing({ S: 90, A: 50, T: 64, B: 60 });
  assert.ok(badRange.some((v) => v.code === "RANGE"));
  assert.ok(badRange.some((v) => v.code === "VOICE_CROSSING"));
  // Parallel fifths: C/G -> D/A in outer voices
  const p5 = checkVoiceLeading({ S: 67, A: 64, T: 60, B: 48 }, { S: 69, A: 65, T: 62, B: 50 });
  assert.ok(p5.violations.some((v) => v.code === "PARALLEL_FIFTHS"));
  assert.equal(p5.acceptable, false);
  assert.equal(p5.cost, 2 + 1 + 2 + 2);
  // Acceptable stepwise contrary motion
  const ok = checkVoiceLeading({ S: 72, A: 67, T: 64, B: 60 }, { S: 71, A: 67, T: 65, B: 60 });
  assert.equal(ok.hardViolationCount, 0);
  assert.equal(ok.cost, 1 + 0 + 1 + 0);
  const voicings = generateSATBVoicings([0, 4, 7], 64);
  assert.ok(voicings.length > 0);
  for (const v of voicings.slice(0, 10)) {
    assert.ok(v.S >= SATB_RANGES.S.min && v.S <= SATB_RANGES.S.max);
    assert.ok(v.B >= SATB_RANGES.B.min && v.B <= SATB_RANGES.B.max);
    for (const name of ["S", "A", "T", "B"] as const) assert.ok([0, 4, 7].includes(v[name] % 12));
  }
  const four = voiceFourParts({ S: 72, A: 67, T: 64, B: 60 }, [0, 4, 7]);
  assert.ok(four.alternativesConsidered > 0);
  assert.ok(four.report.hardViolationCount === 0);
});

test("theory counterpoint: species 1/2 validation and bounded generation", () => {
  const cf = [60, 62, 64, 65, 67, 65];
  assert.equal(checkSpeciesCounterpoint(cf, [72, 74, 76, 77, 79, 79], 1).valid, false); // end not perfect
  const valid = checkSpeciesCounterpoint([60, 62, 65, 67], [72, 69, 69, 79], 1);
  assert.equal(valid.hardViolationCount, 0);
  assert.equal(valid.valid, true);
  // Dissonance on strong beat rejected
  const diss = checkSpeciesCounterpoint([60, 62], [72, 73], 1);
  assert.ok(diss.violations.some((v) => v.code === "BAD_INTERVAL"));
  // Fixed counterpoint with parallel perfect fifths rejected
  const cf3 = [60, 62, 64];
  const par = checkSpeciesCounterpoint(cf3, [67, 69, 71], 1);
  assert.ok(par.violations.some((v) => v.code === "PARALLEL_PERFECT"));
  const sol = generateSpeciesCounterpoint({ species: 1, cantusFirmus: [60, 62, 65, 67], fixedStart: 72 });
  assert.equal(sol.report.valid, true);
  assert.equal(sol.counterpoint.length, 4);
  // Second species solution includes twice as many counterpoint notes
  const sol2 = generateSpeciesCounterpoint({ species: 2, cantusFirmus: [60, 62, 65, 67] });
  assert.equal(sol2.counterpoint.length, 8);
  assert.equal(sol2.report.valid, true);
  assert.equal(checkSpeciesCounterpoint([60, 62, 65, 67], sol2.counterpoint, 2).valid, true);
});

// ---------------------------------------------------------------------------
// Rhythm
// ---------------------------------------------------------------------------

test("theory rhythm: metric strength, swing ratio, syncopation and expressive timing", () => {
  assert.equal(metricStrength(0, 4), 1);
  assert.equal(metricStrength(2, 4), 0.875);
  assert.equal(metricStrength(1, 4), 0.75);
  assert.equal(metricStrength(0.5, 4), 0.5);
  // Triplet swing pattern: long 2/3, short 1/3 => ratio 2
  const swung = [0, 2 / 3, 1, 5 / 3, 2].map((t) => ({ onsetBeat: t }));
  const s = analyseSwing(swung);
  assert.ok(s.ratio !== null);
  assert.ok(Math.abs(s.ratio - 2) < 1e-6);
  assert.ok(s.confidence > 0);
  assert.equal(analyseSwing([{ onsetBeat: 0 }, { onsetBeat: 0.5 }, { onsetBeat: 1 }]).ratio, 1);
  assert.equal(analyseSwing([{ onsetBeat: 0 }]).ratio, null);
  const straight = analyseRhythm([{ onsetBeat: 0 }, { onsetBeat: 1 }, { onsetBeat: 2 }, { onsetBeat: 3 }]);
  const sync = analyseRhythm([{ onsetBeat: 0 }, { onsetBeat: 0.25 }, { onsetBeat: 0.5 }, { onsetBeat: 2.75 }]);
  assert.ok(sync.syncopationIndex > straight.syncopationIndex);
  assert.equal(straight.pulseClarity, 1);
  assert.ok(straight.medianIoiBeats === 1);
  assert.ok(straight.ioIs.every((v) => v === 1));
  // Expressive deviation: 10 ms late at 120 BPM = 0.02 beats
  const late = analyseRhythm([{ onsetBeat: 0 }, { onsetBeat: 1.02 }, { onsetBeat: 2.0 }], { grid: 0.25 });
  assert.ok(Math.abs(late.expressiveTiming.meanDeviationBeats - 0.006667) < 0.004);
  // Applied swing: offbeat 0.5 moves to 2/3 for ratio 2
  const applied = applySwingToOnsets([0, 0.5, 1, 1.5], 2, 1);
  assert.ok(Math.abs(applied[1]! - 2 / 3) < 1e-9);
  assert.ok(Math.abs(applied[3]! - 5 / 3) < 1e-9);
  assert.deepEqual([...quantizeOnsets([0.26, 0.99], 0.25)], [0.25, 1]);
});

// ---------------------------------------------------------------------------
// Profiles & capabilities
// ---------------------------------------------------------------------------

test("theory profiles: explicit selectable style profiles and vocabulary checks", () => {
  const ids = listStyleProfiles().map((p) => p.id);
  for (const id of ["classical_common_practice", "baroque_counterpoint", "jazz_bebop", "jazz_swing", "gospel", "soul", "funk", "blues", "modal", "quartal_pandiatonic", "post_tonal", "twelve_tone", "pop_rock"]) {
    assert.ok(ids.includes(id), `missing profile ${id}`);
  }
  assert.ok(STYLE_PROFILES.length >= 13);
  const gospel = getStyleProfile("gospel");
  assert.ok(gospel.rules.length > 0);
  assert.ok(gospel.characteristicProgressions.length > 0);
  assert.throws(() => getStyleProfile("nope"), /unknown style profile/);
  const match = profileVocabularyMatch("jazz_bebop", [0, 4, 7, 10]);
  assert.ok(match.matchedChordIds.includes("C7"));
  assert.ok(match.explanation.includes("fact"));
  const noMatch = profileVocabularyMatch("baroque_counterpoint", [0, 1, 2, 3]);
  assert.equal(noMatch.matchedChordIds.length, 0);
});

test("theory capabilities: machine-readable searchable registry and examples", () => {
  assert.ok(THEORY_CAPABILITIES.length >= 10);
  const desc = describeTheoryCapabilities();
  assert.equal(desc.contract, "baby.sound.theory.capabilities.v1");
  assert.equal(desc.count, THEORY_CAPABILITIES.length);
  for (const c of THEORY_CAPABILITIES) {
    assert.equal(c.deterministic, true);
    assert.ok(c.examples.length > 0);
    assert.ok(c.factsVsInterpretation.length > 0);
  }
  const search = searchTheoryCapabilities("twelve tone matrix");
  assert.equal(search.matches[0]!.capability.id, "baby.sound.theory.twelve_tone");
  const h = searchTheoryCapabilities("gospel profile modal");
  assert.ok(h.matches.some((m) => m.capability.id === "baby.sound.theory.profiles"));
  assert.deepEqual(searchTheoryCapabilities("twelve tone matrix").matches.map((m) => m.capability.id), search.matches.map((m) => m.capability.id));
  assert.equal(searchTheoryCapabilities("zzzznonexistent").matches.length, 0);
});

// ---------------------------------------------------------------------------
// Animation fold export
// ---------------------------------------------------------------------------

test("animation fold: deterministic rational-beat contract with per-event and per-bar fields", () => {
  const input = {
    melody: [
      { pitch: 60, onsetBeat: 0, durationBeats: 1, velocity: 0.7 },
      { pitch: 64, onsetBeat: 1, durationBeats: 0.5, velocity: 0.9 },
      { pitch: 67, onsetBeat: 1.5, durationBeats: 2.5, velocity: 0.6 },
    ],
    chords: [{ symbol: "Cmaj7", startBeat: 0, durationBeats: 4 }, { symbol: "G7", startBeat: 4, durationBeats: 4 }],
    rhythm: [{ onsetBeat: 0, velocity: 0.7 }, { onsetBeat: 1, velocity: 0.9 }, { onsetBeat: 1.5, velocity: 0.6 }],
    keyRootPc: 0,
    keyMode: "major",
    profileId: "classical_common_practice",
    seed: 42,
    beatsPerBar: 4,
    bpm: 120,
  };
  const a = buildAnimationFold(input);
  const b = buildAnimationFold(input);
  assert.equal(a.contract, "baby.sound.animation_fold.v1");
  assert.deepEqual(a, b);
  assert.equal(a.provenance.digest, b.provenance.digest);
  assert.equal(a.timing.unit, "beat");
  assert.equal(a.timing.rational, "n/d");
  assert.equal(a.timing.beatsPerBar, 4);
  assert.equal(a.events.length, 3);
  assert.deepEqual(a.events[1]!.beat, { n: 1, d: 1 });
  assert.equal(a.events[1]!.durationBeats!.n, 1);
  assert.equal(a.events[1]!.durationBeats!.d, 2);
  assert.equal(a.events[0]!.harmony.symbol, "Cmaj7");
  assert.equal(a.events[0]!.harmony.roman, "Imaj7");
  assert.equal(a.events[2]!.pitch.register01, 1);
  assert.ok(a.events[1]!.pitch.contourSlope > 0);
  assert.equal(a.events.length, a.melody.contourNormalized.length);
  assert.equal(a.bars.length, 2);
  assert.equal(a.bars[0]!.index, 0);
  assert.ok(a.bars[0]!.harmonicTension01 >= 0 && a.bars[0]!.harmonicTension01 <= 1);
  assert.equal(a.bars[1]!.rootMotionSemi, 7); // C -> G root motion
  assert.equal(a.rhythm !== null, true);
  assert.equal("sections" in a, false, "sections must not be invented");
  assert.ok(a.melody.phraseBoundaries.length >= 1);
  const withSections = buildAnimationFold({ ...input, sections: [{ label: "A", startBeat: 0, durationBeats: 4 }] });
  assert.ok(withSections.sections && withSections.sections[0]!.label === "A");
  // Different profile/seed changes provenance digest but same musical values
  const c = buildAnimationFold({ ...input, profileId: "jazz_bebop" });
  assert.notEqual(a.provenance.digest, c.provenance.digest);
  // Schema file matches contract fields
  const schema = JSON.parse(readFileSync(new URL("../../schema/baby-sound-animation-fold.schema.json", import.meta.url), "utf8"));
  assert.equal(schema.properties.contract.const, "baby.sound.animation_fold.v1");
  for (const key of ["timing", "provenance", "bars", "events", "melody"]) assert.ok(schema.required.includes(key));
});

// ---------------------------------------------------------------------------
// Authorised supplied material: analyse/transform existing repo demo material
// ---------------------------------------------------------------------------

test("theory transforms on authorised supplied demo material preserve set-class invariants", () => {
  const score = velvetFunkScore().score;
  const synthEvents = score.events.filter((e) => e.kind === "synth" && e.presetId.startsWith("keys"));
  assert.ok(synthEvents.length > 0);
  const notes = synthEvents.slice(0, 64).map((e) => ({
    pitch: 60 + e.step,
    onsetBeat: e.onset.n / e.onset.d,
    durationBeats: e.duration.n / e.duration.d,
    velocity: e.velocity,
  }));
  const analysis = analyseMelody(notes);
  assert.equal(analysis.noteCount, notes.length);
  assert.ok(analysis.facts.rangeSemitones >= 0);
  assert.ok(Array.isArray(analysis.facts.contourNormalized));
  const pcs = [...new Set(notes.map((n) => ((Math.round(n.pitch) % 12) + 12) % 12))];
  const original = analyseSet(pcs);
  const transposed = analyseSet(transposeSet(pcs, 5));
  const inverted = analyseSet(invertSet(pcs));
  assert.equal(original.primeFormString, transposed.primeFormString);
  assert.equal(original.primeFormString, inverted.primeFormString);
  assert.deepEqual([...original.intervalClassVector], [...transposed.intervalClassVector]);
  assert.deepEqual([...original.intervalClassVector], [...inverted.intervalClassVector]);
  // Rhythm analysis of the demo's percussion events is bounded and deterministic
  const drums = score.events.filter((e) => e.kind === "drums").slice(0, 128).map((e) => ({
    onsetBeat: e.onset.n / e.onset.d,
    durationBeats: e.duration.n / e.duration.d,
    velocity: e.velocity,
  }));
  const r1 = analyseRhythm(drums, { beatsPerBar: 4 });
  const r2 = analyseRhythm(drums, { beatsPerBar: 4 });
  assert.deepEqual(r1, r2);
  assert.ok(r1.syncopationIndex >= 0 && r1.syncopationIndex <= 1);
});
