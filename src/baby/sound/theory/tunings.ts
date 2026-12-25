/**
 * Simon Baby Sound — theory core: tunings, scales, intervals, modes.
 * Pure, bounded, deterministic; zero node:*, eval, Function, dependencies.
 * Pitch classes are 0-indexed with C = 0. Explicit tuning is always required
 * for Hz/cents conversions (no implicit global tuning state).
 */

export const THEORY_LIMITS = Object.freeze({
  maxScaleSteps: 64,
  maxPitchClasses: 12,
  maxNotes: 1024,
  maxEvents: 4096,
  maxMotifLength: 16,
});

const bad = (code: string, msg: string): never => { throw new Error(`${code}: ${msg}`); };

/** Canonical pitch-class names (sharps) for 12-TET. */
export const PITCH_CLASS_NAMES: readonly string[] = Object.freeze([
  "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B",
]);

export const FLAT_PITCH_CLASS_NAMES: readonly string[] = Object.freeze([
  "C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B",
]);

export function mod12(n: number): number {
  const r = n % 12;
  return r < 0 ? r + 12 : r;
}

export function pitchClassName(pc: number, preferFlats = false): string {
  const m = mod12(Math.round(pc));
  return (preferFlats ? FLAT_PITCH_CLASS_NAMES : PITCH_CLASS_NAMES)[m]!;
}

/** Parse a pitch-class name ("C#", "Bb", "F##") to 0..11. */
export function parsePitchClassName(name: string): number {
  if (typeof name !== "string" || name.length === 0) bad("INVALID_PITCH", "pitch-class name must be non-empty text");
  const base: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const letter = name[0]!.toUpperCase();
  if (!(letter in base)) bad("INVALID_PITCH", `unknown pitch-class letter '${letter}'`);
  let pc = base[letter]!;
  for (let i = 1; i < name.length; i++) {
    const c = name[i]!;
    if (c === "#" || c === "s") pc += 1;
    else if (c === "b" || c === "f") pc -= 1;
    else bad("INVALID_PITCH", `unexpected accidental '${c}' in '${name}'`);
  }
  return mod12(pc);
}

// ---------------------------------------------------------------------------
// Intervals
// ---------------------------------------------------------------------------

export interface IntervalInfo {
  readonly semitones: number;
  readonly simpleSemitones: number; // 0..11 within octave
  readonly octaves: number;
  readonly name: string; // e.g. "P5", "m3", "TT", "P8"
  readonly direction: "up" | "down" | "unison";
  readonly cents12Edo: number;
}

const INTERVAL_NAMES: readonly string[] = Object.freeze([
  "P1", "m2", "M2", "m3", "M3", "P4", "TT", "P5", "m6", "M6", "m7", "M7",
]);

/** Describe an interval in semitones (12-TET). Facts only. */
export function describeInterval(semitones: number): IntervalInfo {
  if (typeof semitones !== "number" || !Number.isFinite(semitones)) bad("INVALID_INTERVAL", "semitones must be finite");
  const rounded = Math.round(semitones);
  if (Math.abs(semitones - rounded) > 1e-9) {
    const absC = Math.abs(semitones) * 100;
    return Object.freeze({
      semitones,
      simpleSemitones: mod12(semitones),
      octaves: Math.floor(Math.abs(semitones) / 12) * Math.sign(semitones || 1),
      name: `${absC.toFixed(1)}c`,
      direction: semitones > 0 ? "up" : semitones < 0 ? "down" : "unison",
      cents12Edo: semitones * 100,
    });
  }
  const abs = Math.abs(rounded);
  const octaves = Math.floor(abs / 12);
  const simple = abs % 12;
  let name = INTERVAL_NAMES[simple]!;
  if (octaves > 0) name = `${name === "P1" ? "P" : name}+${octaves}oct`;
  return Object.freeze({
    semitones,
    simpleSemitones: simple,
    octaves: rounded < 0 ? -octaves : octaves,
    name: (rounded < 0 ? "-" : "") + name,
    direction: rounded > 0 ? "up" : rounded < 0 ? "down" : "unison",
    cents12Edo: semitones * 100,
  });
}

// ---------------------------------------------------------------------------
// Scales and modes
// ---------------------------------------------------------------------------

export interface ScaleDefinition {
  readonly id: string;
  readonly label: string;
  readonly intervals: readonly number[]; // ascending semitone steps from root within one octave
  readonly family: "diatonic" | "minor" | "modal" | "pentatonic" | "symmetric" | "chromatic" | "other";
  readonly description: string;
}

function scale(id: string, label: string, intervals: readonly number[], family: ScaleDefinition["family"], description: string): ScaleDefinition {
  const sorted = [...intervals].sort((a, b) => a - b);
  return Object.freeze({ id, label, intervals: Object.freeze(sorted), family, description });
}

export const SCALES: readonly ScaleDefinition[] = Object.freeze([
  scale("major", "Major (Ionian)", [0, 2, 4, 5, 7, 9, 11], "diatonic", "Seven-note major scale; reference for functional harmony."),
  scale("natural_minor", "Natural minor (Aeolian)", [0, 2, 3, 5, 7, 8, 10], "minor", "Aeolian mode of the major scale."),
  scale("harmonic_minor", "Harmonic minor", [0, 2, 3, 5, 7, 8, 11], "minor", "Minor with raised seventh; dominant-function V."),
  scale("melodic_minor_asc", "Melodic minor (ascending)", [0, 2, 3, 5, 7, 9, 11], "minor", "Jazz melodic minor; raised 6 and 7 ascending."),
  scale("dorian", "Dorian", [0, 2, 3, 5, 7, 9, 10], "modal", "Minor mode with raised sixth."),
  scale("phrygian", "Phrygian", [0, 1, 3, 5, 7, 8, 10], "modal", "Minor mode with lowered second."),
  scale("lydian", "Lydian", [0, 2, 4, 6, 7, 9, 11], "modal", "Major mode with raised fourth."),
  scale("mixolydian", "Mixolydian", [0, 2, 4, 5, 7, 9, 10], "modal", "Major mode with lowered seventh."),
  scale("locrian", "Locrian", [0, 1, 3, 5, 6, 8, 10], "modal", "Diminished tonic mode."),
  scale("major_pentatonic", "Major pentatonic", [0, 2, 4, 7, 9], "pentatonic", "Five-note major pentatonic."),
  scale("minor_pentatonic", "Minor pentatonic", [0, 3, 5, 7, 10], "pentatonic", "Five-note minor pentatonic; common in blues/rock."),
  scale("blues", "Blues", [0, 3, 5, 6, 7, 10], "pentatonic", "Minor pentatonic plus raised fourth (blue note)."),
  scale("whole_tone", "Whole tone", [0, 2, 4, 6, 8, 10], "symmetric", "Six-note symmetric whole-tone collection."),
  scale("octatonic_wh", "Octatonic (whole–half)", [0, 2, 3, 5, 6, 8, 9, 11], "symmetric", "Eight-note alternating whole/half symmetric scale."),
  scale("octatonic_hw", "Octatonic (half–whole)", [0, 1, 3, 4, 6, 7, 9, 10], "symmetric", "Eight-note alternating half/whole symmetric scale."),
  scale("chromatic", "Chromatic", [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], "chromatic", "All twelve pitch classes."),
  scale("phrygian_dominant", "Phrygian dominant", [0, 1, 4, 5, 7, 8, 10], "modal", "Fifth mode of harmonic minor; flamenco colour."),
  scale("altered", "Altered (super Locrian)", [0, 1, 3, 4, 6, 8, 10], "modal", "Seventh mode of melodic minor."),
]);

const SCALE_BY_ID: ReadonlyMap<string, ScaleDefinition> = new Map(SCALES.map((s) => [s.id, s]));

export function getScale(id: string): ScaleDefinition {
  const s = SCALE_BY_ID.get(id);
  if (!s) bad("UNKNOWN_SCALE", `unknown scale '${id}'. Known: ${SCALES.map((x) => x.id).join(", ")}`);
  return s!;
}

export type ModeName = "ionian" | "dorian" | "phrygian" | "lydian" | "mixolydian" | "aeolian" | "locrian";

export interface ModeDefinition {
  readonly name: ModeName;
  readonly degree: number; // 1..7 of major scale
  readonly intervals: readonly number[];
  readonly scaleId: string;
  readonly description: string;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
function rotateFromDegree(base: readonly number[], idx: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < base.length; i++) {
    const v = base[(idx + i) % base.length]! + (idx + i >= base.length ? 12 : 0) - base[idx]!;
    out.push(v);
  }
  return out;
}

export const MODES: readonly ModeDefinition[] = Object.freeze([
  { name: "ionian", degree: 1, intervals: Object.freeze(rotateFromDegree(MAJOR, 0)), scaleId: "major", description: "Major scale mode (degree 1)." },
  { name: "dorian", degree: 2, intervals: Object.freeze(rotateFromDegree(MAJOR, 1)), scaleId: "dorian", description: "Minor mode with natural sixth (degree 2)." },
  { name: "phrygian", degree: 3, intervals: Object.freeze(rotateFromDegree(MAJOR, 2)), scaleId: "phrygian", description: "Minor mode with flat second (degree 3)." },
  { name: "lydian", degree: 4, intervals: Object.freeze(rotateFromDegree(MAJOR, 3)), scaleId: "lydian", description: "Major mode with raised fourth (degree 4)." },
  { name: "mixolydian", degree: 5, intervals: Object.freeze(rotateFromDegree(MAJOR, 4)), scaleId: "mixolydian", description: "Major mode with flat seventh (degree 5)." },
  { name: "aeolian", degree: 6, intervals: Object.freeze(rotateFromDegree(MAJOR, 5)), scaleId: "natural_minor", description: "Natural minor mode (degree 6)." },
  { name: "locrian", degree: 7, intervals: Object.freeze(rotateFromDegree(MAJOR, 6)), scaleId: "locrian", description: "Diminished mode (degree 7)." },
]);

export function getMode(name: string): ModeDefinition {
  const key = name.toLowerCase();
  const m = MODES.find((x) => x.name === key);
  if (!m) bad("UNKNOWN_MODE", `unknown mode '${name}'. Known: ${MODES.map((x) => x.name).join(", ")}`);
  return m!;
}

export function scalePitchClasses(rootPc: number, scaleId: string): readonly number[] {
  const root = mod12(Math.round(rootPc));
  const def = getScale(scaleId);
  const out = def.intervals.map((iv) => mod12(root + iv));
  return Object.freeze(out);
}

export interface ScaleQuantization {
  readonly inputPc: number;
  readonly quantizedPc: number;
  readonly scaleDegree: number; // 0-based
  readonly deviationSemitones: number; // signed nearest distance
  readonly deviationCents: number;
}

/** Quantize a (possibly fractional) pitch class to the nearest scale member. Deterministic tie: lower degree. */
export function quantizeToScale(pc: number, rootPc: number, scaleId: string): ScaleQuantization {
  if (typeof pc !== "number" || !Number.isFinite(pc)) bad("INVALID_PITCH", "pc must be finite");
  const pcs = scalePitchClasses(rootPc, scaleId);
  let bestIdx = 0;
  let bestDist = Infinity;
  let bestDev = 0;
  for (let i = 0; i < pcs.length; i++) {
    let d = pc - pcs[i]!;
    d = ((d % 12) + 12) % 12;
    if (d > 6) d -= 12;
    const abs = Math.abs(d);
    if (abs < bestDist - 1e-12) {
      bestDist = abs; bestIdx = i; bestDev = d;
    }
  }
  return Object.freeze({
    inputPc: mod12(pc),
    quantizedPc: pcs[bestIdx]!,
    scaleDegree: bestIdx,
    deviationSemitones: bestDev,
    deviationCents: bestDev * 100,
  });
}

// ---------------------------------------------------------------------------
// Alternative tunings (explicit; no global state)
// ---------------------------------------------------------------------------

export interface TuningDefinition {
  readonly id: string;
  readonly label: string;
  readonly kind: "edo" | "just" | "cents";
  readonly divisions: number; // octave divisions (for EDO) or scale length
  readonly description: string;
}

export const TUNINGS: readonly TuningDefinition[] = Object.freeze([
  { id: "12-edo", label: "12-EDO", kind: "edo", divisions: 12, description: "Twelve equal divisions of the octave (100 cents each)." },
  { id: "19-edo", label: "19-EDO", kind: "edo", divisions: 19, description: "Nineteen equal divisions; closer pure thirds and sevenths." },
  { id: "31-edo", label: "31-EDO", kind: "edo", divisions: 31, description: "Thirty-one equal divisions; near-meantone intonation." },
  { id: "24-edo", label: "24-EDO (quarter tones)", kind: "edo", divisions: 24, description: "Quarter-tone equal temperament." },
  { id: "just-5limit", label: "5-limit just intonation", kind: "just", divisions: 12, description: "Twelve 5-limit ratios anchored on C." },
  { id: "pythagorean", label: "Pythagorean", kind: "just", divisions: 12, description: "Twelve Pythagorean ratios (3-limit)." },
]);

export const JUST_5_LIMIT_RATIOS: readonly number[] = Object.freeze([
  1, 16 / 15, 9 / 8, 6 / 5, 5 / 4, 4 / 3, 45 / 32, 3 / 2, 8 / 5, 5 / 3, 9 / 5, 15 / 8,
]);
export const PYTHAGOREAN_RATIOS: readonly number[] = Object.freeze([
  1, 256 / 243, 9 / 8, 32 / 27, 81 / 64, 4 / 3, 729 / 512, 3 / 2, 128 / 81, 27 / 16, 16 / 9, 243 / 128,
]);

export function getTuning(id: string): TuningDefinition {
  const t = TUNINGS.find((x) => x.id === id);
  if (!t) bad("UNKNOWN_TUNING", `unknown tuning '${id}'. Known: ${TUNINGS.map((x) => x.id).join(", ")}`);
  return t!;
}

function tuningDivisions(tuningId: string): number {
  const t = getTuning(tuningId);
  if (t.kind !== "edo") bad("INVALID_TUNING", `tuning '${tuningId}' is not an EDO tuning`);
  return t.divisions;
}

/** Convert an explicit pitch step to cents relative to step 0 for a named tuning. */
export function tuningStepToCents(step: number, tuningId: string): number {
  if (typeof step !== "number" || !Number.isFinite(step)) bad("INVALID_TUNING", "step must be finite");
  const t = getTuning(tuningId);
  if (t.kind === "edo") return (step * 1200) / t.divisions;
  const ratios = tuningId === "just-5limit" ? JUST_5_LIMIT_RATIOS : PYTHAGOREAN_RATIOS;
  const n = ratios.length;
  const oct = Math.floor(step / n);
  const idx = ((step % n) + n) % n;
  return 1200 * (oct + Math.log2(ratios[idx]!));
}

/** Convert an explicit pitch step to Hz given a reference frequency at step 0. */
export function tuningStepToHz(step: number, tuningId: string, refHz = 261.6255653005986): number {
  if (!Number.isFinite(refHz) || refHz <= 0) bad("INVALID_TUNING", "refHz must be finite positive");
  const cents = tuningStepToCents(step, tuningId);
  return refHz * Math.pow(2, cents / 1200);
}

/** Convert cents to step (possibly fractional) in a named tuning. */
export function tuningCentsToStep(cents: number, tuningId: string): number {
  if (!Number.isFinite(cents)) bad("INVALID_TUNING", "cents must be finite");
  const t = getTuning(tuningId);
  if (t.kind === "edo") return (cents * t.divisions) / 1200;
  // Just tunings: choose nearest octave + nearest ratio; linear log interpolation is not meaningful across jumps.
  const ratios = tuningId === "just-5limit" ? JUST_5_LIMIT_RATIOS : PYTHAGOREAN_RATIOS;
  const n = ratios.length;
  const oct = Math.floor(cents / 1200);
  const rem = cents - oct * 1200;
  let best = 0; let bestD = Infinity;
  for (let i = 0; i < n; i++) {
    const c = 1200 * Math.log2(ratios[i]!);
    const d = Math.abs(c - rem);
    if (d < bestD) { bestD = d; best = i; }
  }
  return oct * n + best;
}

/** Nearest tuning step index to a frequency. Explicit refHz. */
export function hzToTuningStep(hz: number, tuningId: string, refHz = 261.6255653005986): number {
  if (!Number.isFinite(hz) || hz <= 0) bad("INVALID_TUNING", "hz must be finite positive");
  const cents = 1200 * Math.log2(hz / refHz);
  const t = getTuning(tuningId);
  if (t.kind === "edo") return Math.round((cents * t.divisions) / 1200);
  return Math.round(tuningCentsToStep(cents, tuningId));
}

/** Interval between two steps in cents under a named tuning. */
export function tuningIntervalCents(fromStep: number, toStep: number, tuningId: string): number {
  return tuningStepToCents(toStep, tuningId) - tuningStepToCents(fromStep, tuningId);
}

export interface TuningComparison {
  readonly tuningId: string;
  readonly step: number;
  readonly cents: number;
  readonly hz: number;
  readonly deviationFrom12EdoCents: number;
}

/** Compare one tuning step at the same nominal 12-TET pitch. */
export function compareTuningStep(step: number, tuningId: string, refHz = 261.6255653005986): TuningComparison {
  const cents = tuningStepToCents(step, tuningId);
  const t = getTuning(tuningId);
  const nominal12 = t.kind === "edo" ? (step * 1200) / 12 : (step * 1200) / 12;
  return Object.freeze({
    tuningId,
    step,
    cents,
    hz: tuningStepToHz(step, tuningId, refHz),
    deviationFrom12EdoCents: cents - nominal12,
  });
}

/** Standard MIDI note to Hz under explicit tuning (12-EDO anchored A4=440 by default). */
export function midiToHzExpressive(midiNote: number, tuningCentsOffset = 0, a4Hz = 440): number {
  if (!Number.isFinite(midiNote) || midiNote < 0 || midiNote > 127) bad("INVALID_PITCH", "midi note must be in [0,127]");
  if (!Number.isFinite(tuningCentsOffset) || Math.abs(tuningCentsOffset) > 2400) bad("INVALID_PITCH", "tuningCentsOffset must be finite in [-2400,2400]");
  if (!Number.isFinite(a4Hz) || a4Hz <= 0) bad("INVALID_TUNING", "a4Hz must be finite positive");
  return a4Hz * Math.pow(2, (midiNote - 69 + tuningCentsOffset / 100) / 12);
}

export { tuningDivisions };
