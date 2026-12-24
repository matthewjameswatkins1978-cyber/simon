/**
 * Simon Baby Sound — classical, chromatic and jazz harmony.
 * Pure, deterministic, bounded. Every result separates analytical facts from
 * subjective/interpetive judgements (see `interpretation` blocks and the
 * profiles module).
 */

import { mod12, parsePitchClassName, pitchClassName, SCALES, getScale } from "./tunings.js";

const bad = (code: string, msg: string): never => { throw new Error(`${code}: ${msg}`); };

// ---------------------------------------------------------------------------
// Chord vocabulary
// ---------------------------------------------------------------------------

export interface ChordQuality {
  readonly id: string;
  readonly label: string;
  readonly suffix: string;
  readonly intervals: readonly number[]; // semitones from root
  readonly family: "triad" | "seventh" | "extended" | "suspended" | "altered" | "cluster" | "quartal";
}

function q(id: string, label: string, suffix: string, intervals: readonly number[], family: ChordQuality["family"]): ChordQuality {
  return Object.freeze({ id, label, suffix, intervals: Object.freeze([...intervals]), family });
}

export const CHORD_QUALITIES: readonly ChordQuality[] = Object.freeze([
  // triads
  q("maj", "Major triad", "", [0, 4, 7], "triad"),
  q("min", "Minor triad", "m", [0, 3, 7], "triad"),
  q("dim", "Diminished triad", "dim", [0, 3, 6], "triad"),
  q("aug", "Augmented triad", "aug", [0, 4, 8], "triad"),
  // suspended / power
  q("sus2", "Suspended second", "sus2", [0, 2, 7], "suspended"),
  q("sus4", "Suspended fourth", "sus4", [0, 5, 7], "suspended"),
  q("power5", "Power chord (no third)", "5", [0, 7], "suspended"),
  // sixths and sevenths
  q("maj6", "Major sixth", "6", [0, 4, 7, 9], "seventh"),
  q("min6", "Minor sixth", "m6", [0, 3, 7, 9], "seventh"),
  q("maj7", "Major seventh", "maj7", [0, 4, 7, 11], "seventh"),
  q("dom7", "Dominant seventh", "7", [0, 4, 7, 10], "seventh"),
  q("min7", "Minor seventh", "m7", [0, 3, 7, 10], "seventh"),
  q("m7b5", "Half-diminished seventh", "m7b5", [0, 3, 6, 10], "seventh"),
  q("dim7", "Diminished seventh", "dim7", [0, 3, 6, 9], "seventh"),
  q("mMaj7", "Minor-major seventh", "mMaj7", [0, 3, 7, 11], "seventh"),
  q("7sus4", "Dominant seventh suspended fourth", "7sus4", [0, 5, 7, 10], "seventh"),
  // ninth / eleventh / thirteenth
  q("add9", "Added ninth", "add9", [0, 4, 7, 14], "extended"),
  q("maj9", "Major ninth", "maj9", [0, 4, 7, 11, 14], "extended"),
  q("dom9", "Dominant ninth", "9", [0, 4, 7, 10, 14], "extended"),
  q("min9", "Minor ninth", "m9", [0, 3, 7, 10, 14], "extended"),
  q("maj11", "Major eleventh (sharp fourth label 11)", "maj11", [0, 4, 7, 11, 14, 17], "extended"),
  q("dom11", "Dominant eleventh", "11", [0, 4, 7, 10, 14, 17], "extended"),
  q("min11", "Minor eleventh", "m11", [0, 3, 7, 10, 14, 17], "extended"),
  q("dom13", "Dominant thirteenth", "13", [0, 4, 7, 10, 14, 17, 21], "extended"),
  q("maj13", "Major thirteenth", "maj13", [0, 4, 7, 11, 14, 17, 21], "extended"),
  q("min13", "Minor thirteenth", "m13", [0, 3, 7, 10, 14, 17, 21], "extended"),
  // altered dominants / jazz vocabulary
  q("dom7b9", "Dominant seventh flat ninth", "7b9", [0, 4, 7, 10, 13], "altered"),
  q("dom7s9", "Dominant seventh sharp ninth", "7#9", [0, 4, 7, 10, 15], "altered"),
  q("dom7s11", "Dominant seventh sharp eleventh", "7#11", [0, 4, 7, 10, 18], "altered"),
  q("dom7b13", "Dominant seventh flat thirteenth", "7b13", [0, 4, 7, 10, 20], "altered"),
  q("dom7s5", "Dominant seventh sharp fifth", "7#5", [0, 4, 8, 10], "altered"),
  q("dom7b5", "Dominant seventh flat fifth", "7b5", [0, 4, 6, 10], "altered"),
  q("maj7s11", "Major seventh sharp eleventh", "maj7#11", [0, 4, 7, 11, 18], "altered"),
  q("m7s5", "Minor seventh sharp fifth", "m7#5", [0, 3, 8, 10], "altered"),
  q("dom7s9b13", "Dominant seventh sharp ninth flat thirteenth", "7#9b13", [0, 4, 7, 10, 15, 20], "altered"),
  // quartal / quintal / pandiatonic
  q("quartal", "Quartal triad (stacked fourths)", "q4", [0, 5, 10], "quartal"),
  q("quartal4", "Quartal tetrad", "q4add", [0, 5, 10, 15], "quartal"),
  q("quintal", "Quintal triad (stacked fifths)", "q5", [0, 7, 14], "quartal"),
  q("soWhat", "So What voicing (quartal + maj3)", "so what", [0, 5, 10, 15, 19], "quartal"),
  q("cluster3", "Cluster (3 semitones)", "cluster3", [0, 1, 2], "cluster"),
]);

const QUALITY_BY_ID: ReadonlyMap<string, ChordQuality> = new Map(CHORD_QUALITIES.map((x) => [x.id, x]));

const SUFFIX_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  "": "maj", "M": "maj", "maj": "maj", "major": "maj",
  "m": "min", "min": "min", "minor": "min", "-": "min",
  "dim": "dim", "o": "dim", "°": "dim",
  "aug": "aug", "+": "aug",
  "sus2": "sus2", "sus4": "sus4", "5": "power5",
  "6": "maj6", "m6": "min6", "min6": "min6",
  "maj7": "maj7", "M7": "maj7", "Δ7": "maj7", "Δ": "maj7", "7": "dom7",
  "m7": "min7", "min7": "min7", "-7": "min7",
  "m7b5": "m7b5", "min7b5": "m7b5", "ø": "m7b5", "ø7": "m7b5", "half-dim": "m7b5",
  "dim7": "dim7", "o7": "dim7", "°7": "dim7",
  "mMaj7": "mMaj7", "m(maj7)": "mMaj7", "mM7": "mMaj7", "minMaj7": "mMaj7",
  "7sus4": "7sus4", "7sus": "7sus4", "sus4b7": "7sus4",
  "add9": "add9", "maj9": "maj9", "M9": "maj9", "9": "dom9", "dom9": "dom9",
  "m9": "min9", "min9": "min9", "maj11": "maj11", "M11": "maj11", "11": "dom11",
  "m11": "min11", "min11": "min11", "13": "dom13", "maj13": "maj13", "m13": "min13", "min13": "min13",
  "7b9": "dom7b9", "7#9": "dom7s9", "7b5": "dom7b5", "#5": "aug", "7#5": "dom7s5",
  "7#11": "dom7s11", "7b13": "dom7b13", "9#11": "dom7s11", "13#11": "dom7s11",
  "maj7#11": "maj7s11", "M7#11": "maj7s11", "m7#5": "m7s5",
  "7#9b13": "dom7s9b13", "7alt": "dom7s9b13",
  "q4": "quartal", "quartal": "quartal", "q4add": "quartal4", "q5": "quintal",
  "so what": "soWhat", "sowhat": "soWhat", "cluster3": "cluster3",
});

export interface ChordSymbol {
  readonly symbol: string;
  readonly rootPc: number;
  readonly rootName: string;
  readonly qualityId: string;
  readonly qualityLabel: string;
  readonly intervals: readonly number[];
  readonly bassPc: number;
  readonly slashBass: boolean;
}

/** Parse a chord symbol such as "Cmaj7", "F#m7b5", "Bb7#9", "D/F#". */
export function parseChordSymbol(symbol: string, preferFlats = false): ChordSymbol {
  if (typeof symbol !== "string" || symbol.trim().length === 0) bad("INVALID_CHORD", "chord symbol must be non-empty text");
  const text = symbol.trim();
  const slashIdx = text.indexOf("/");
  const main = slashIdx === -1 ? text : text.slice(0, slashIdx);
  let bassPart: string | null = slashIdx === -1 ? null : text.slice(slashIdx + 1);
  const m = /^([A-Ga-g][#b]*)(.*)$/.exec(main)!;
  if (!m) bad("INVALID_CHORD", `cannot parse chord root in '${symbol}'`);
  const rootPc = parsePitchClassName(m[1]!);
  const suffixRaw = m[2]!.trim();
  // normalize unicode degree marks
  const suffix = suffixRaw.replace(/♭/g, "b").replace(/♯/g, "#");
  let qualityId = SUFFIX_ALIASES[suffix];
  if (qualityId === undefined) {
    // case-insensitive fallback for common "maj7"/"m7b5"
    const lower = suffix.toLowerCase();
    const aliasKey = Object.keys(SUFFIX_ALIASES).find((k) => k.toLowerCase() === lower);
    if (aliasKey !== undefined) qualityId = SUFFIX_ALIASES[aliasKey];
  }
  if (qualityId === undefined) bad("INVALID_CHORD", `unknown chord quality '${suffixRaw}' in '${symbol}'`);
  const quality = QUALITY_BY_ID.get(qualityId!)!;
  let bassPc = rootPc;
  let slashBass = false;
  if (bassPart !== null) {
    const bm = /^([A-Ga-g][#b]*)$/.exec(bassPart.trim())!;
    if (!bm) bad("INVALID_CHORD", `cannot parse slash bass '${bassPart}'`);
    bassPc = parsePitchClassName(bm[1]!);
    slashBass = true;
  }
  const rootName = pitchClassName(rootPc, preferFlats || /b/.test(m[1]!));
  const full = rootName + quality.suffix + (slashBass ? "/" + pitchClassName(bassPc, preferFlats) : "");
  return Object.freeze({
    symbol: full,
    rootPc,
    rootName,
    qualityId: quality.id,
    qualityLabel: quality.label,
    intervals: quality.intervals,
    bassPc,
    slashBass,
  });
}

export function chordPitchClasses(symbol: string): readonly number[] {
  const c = parseChordSymbol(symbol);
  const seen = new Set<number>();
  for (const iv of c.intervals) seen.add(mod12(c.rootPc + iv));
  if (c.slashBass) seen.add(c.bassPc);
  return Object.freeze([...seen].sort((a, b) => a - b));
}

export function buildChord(rootPc: number, qualityId: string): ChordSymbol {
  const quality = QUALITY_BY_ID.get(qualityId);
  if (!quality) bad("INVALID_CHORD", `unknown chord quality id '${qualityId}'`);
  const root = mod12(Math.round(rootPc));
  const rootName = pitchClassName(root);
  return Object.freeze({
    symbol: rootName + quality!.suffix,
    rootPc: root,
    rootName,
    qualityId: quality!.id,
    qualityLabel: quality!.label,
    intervals: quality!.intervals,
    bassPc: root,
    slashBass: false,
  });
}

export interface ChordIdentification {
  readonly recognized: boolean;
  readonly rootPc: number | null;
  readonly qualityId: string | null;
  readonly symbol: string | null;
  readonly inversion: number; // 0 = root position, 1 = first inversion, ...
  readonly bassPc: number | null;
  readonly missingTones: readonly string[];
  readonly addedPitchClasses: readonly number[];
  readonly candidates: readonly string[];
  readonly note: string;
}

/**
 * Identify a chord from pitch-class content. Exact match first; otherwise
 * best subset/superset match reported with explicit missing/added tones.
 * Bass pitch class determines inversion when supplied. Interpretation: the
 * candidate list is ordered by a deterministic vocabulary priority, not a
 * claim about the composer's intention.
 */
export function identifyChord(input: readonly number[], bassPc?: number): ChordIdentification {
  if (!Array.isArray(input) || input.length === 0) bad("INVALID_CHORD", "pitch-class content must be non-empty");
  const pcs = [...new Set(input.map((p) => mod12(Math.round(p))))].sort((a, b) => a - b);
  const pcSet = new Set(pcs);
  const bass = bassPc === undefined ? pcs[0]! : mod12(Math.round(bassPc));
  const exact: { root: number; quality: ChordQuality; symbol: string }[] = [];
  for (let root = 0; root < 12; root++) {
    for (const quality of CHORD_QUALITIES) {
      if (quality.intervals.length > 7) continue; // ignore redundant extension spellings in exact search
      const chordSet = new Set(quality.intervals.map((iv) => mod12(root + iv)));
      if (chordSet.size !== pcSet.size) continue;
      let equal = true;
      for (const p of pcSet) if (!chordSet.has(p)) { equal = false; break; }
      if (equal) {
        const symbol = pitchClassName(root) + quality.suffix;
        exact.push({ root, quality, symbol });
      }
    }
  }
  if (exact.length > 0) {
    // Deterministic priority: prefer smaller intervals list / triad over extension, then root == bass
    const rank = (c: { root: number; quality: ChordQuality }) => {
      const rootBonus = c.root === bass ? 0 : 2;
      const familyOrder: Record<ChordQuality["family"], number> = { triad: 0, seventh: 1, suspended: 2, extended: 3, altered: 4, quartal: 5, cluster: 6 };
      return rootBonus * 10 + familyOrder[c.quality.family];
    };
    const sorted = [...exact].sort((a, b) => rank(a) - rank(b) || a.root - b.root || a.quality.id.localeCompare(b.quality.id));
    const best = sorted[0]!;
    const chordSet = best.quality.intervals.map((iv) => mod12(best.root + iv));
    const bassIdx = chordSet.indexOf(bass);
    const inversion = bassIdx <= 0 ? 0 : bassIdx;
    return Object.freeze({
      recognized: true,
      rootPc: best.root,
      qualityId: best.quality.id,
      symbol: best.symbol,
      inversion,
      bassPc: bass,
      missingTones: Object.freeze([]),
      addedPitchClasses: Object.freeze([]),
      candidates: Object.freeze(sorted.map((c) => c.symbol)),
      note: "Exact pitch-class match; inversion follows the supplied bass.",
    });
  }
  // Best-effort: find quality whose pcset is a subset or superset with minimal symmetric difference.
  let best: { root: number; quality: ChordQuality; missing: number[]; added: number[]; diff: number } | null = null;
  const candidates: string[] = [];
  for (let root = 0; root < 12; root++) {
    for (const quality of CHORD_QUALITIES) {
      if (quality.family === "cluster") continue;
      const chordSet = new Set(quality.intervals.map((iv) => mod12(root + iv)));
      const missing = [...chordSet].filter((p) => !pcSet.has(p)).sort((a, b) => a - b);
      const added = pcs.filter((p) => !chordSet.has(p));
      const diff = missing.length + added.length;
      if (diff <= 2 && (missing.length === 0 || added.length === 0)) {
        const symbol = pitchClassName(root) + quality.suffix;
        candidates.push(symbol);
        const score = diff * 100 - Math.min(pcSet.size, chordSet.size) + (root === bass ? -5 : 0);
        if (!best || score < best.diff) best = { root, quality, missing, added, diff: score };
      }
    }
  }
  if (best && candidates.length > 0) {
    const symbol = pitchClassName(best.root) + best.quality.suffix;
    return Object.freeze({
      recognized: true,
      rootPc: best.root,
      qualityId: best.quality.id,
      symbol,
      inversion: 0,
      bassPc: bass,
      missingTones: Object.freeze(best.missing.map((p) => pitchClassName(p))),
      addedPitchClasses: Object.freeze(best.added),
      candidates: Object.freeze(candidates.slice(0, 12)),
      note: "Approximate match: missing/added tones listed explicitly; treat root as an interpretation.",
    });
  }
  return Object.freeze({
    recognized: false,
    rootPc: null,
    qualityId: null,
    symbol: null,
    inversion: 0,
    bassPc: bass,
    missingTones: Object.freeze([]),
    addedPitchClasses: Object.freeze([]),
    candidates: Object.freeze([]),
    note: "No standard chord vocabulary match within 2 tones; inspect pitch-class set analysis.",
  });
}

// ---------------------------------------------------------------------------
// Key / scale degree helpers
// ---------------------------------------------------------------------------

function keyScaleIntervals(mode: string): { intervals: readonly number[]; minor: boolean } {
  const def = getScale(mode);
  const minor = def.intervals.includes(3) || mode === "aeolian" || mode === "natural_minor";
  return { intervals: def.intervals, minor };
}

/** Diatonic chord on scale degree (1..7), stacked in thirds in the given key/mode. */
export interface DiatonicChord {
  readonly degree: number; // 1..7
  readonly roman: string;
  readonly symbol: string;
  readonly rootPc: number;
  readonly qualityId: string;
  readonly pitchClasses: readonly number[];
  readonly function: HarmonicFunction;
  readonly isDiatonic: true;
}

export type HarmonicFunction = "tonic" | "subdominant" | "dominant" | "predominant" | "chromatic" | "modal" | "unclassified";

function romanRoot(degree: number, minorMode: boolean): string {
  const romans = ["I", "II", "III", "IV", "V", "VI", "VII"];
  return romans[(degree - 1) % 7]!;
}

function romanFromQuality(degree: number, qualityId: string): string {
  const base = romanRoot(degree, false);
  const minorFamily = qualityId === "min" || qualityId === "min6" || qualityId === "min7" || qualityId === "min9" || qualityId === "min11" || qualityId === "min13" || qualityId === "m7b5" || qualityId === "dim" || qualityId === "dim7" || qualityId === "mMaj7" || qualityId === "m7s5";
  const out = minorFamily ? base.toLowerCase() : base;
  switch (qualityId) {
    case "dim": return out + "°";
    case "dim7": return out + "°7";
    case "m7b5": return out + "ø7";
    case "aug": return out + "+";
    case "dom7s5": return out + "+7";
    case "maj7": return out + "maj7";
    case "maj9": return out + "maj9";
    case "maj13": return out + "maj13";
    case "maj7s11": return out + "maj7#11";
    case "mMaj7": return out + "maj7";
    case "dom7": return out + "7";
    case "dom9": return out + "9";
    case "dom11": return out + "11";
    case "dom13": return out + "13";
    case "dom7b9": return out + "7b9";
    case "dom7s9": return out + "7#9";
    case "dom7s11": return out + "7#11";
    case "dom7b13": return out + "7b13";
    case "min7": return out + "7";
    case "min9": return out + "9";
    case "min11": return out + "11";
    case "min13": return out + "13";
    case "min6": return out + "6";
    case "maj6": return out + "6";
    case "sus4": return out + "sus4";
    case "sus2": return out + "sus2";
    case "add9": return out + "add9";
    case "m7s5": return out + "7#5";
    default: return out;
  }
}

export function diatonicChords(keyRootPc: number, mode = "major"): readonly DiatonicChord[] {
  const root = mod12(Math.round(keyRootPc));
  const { intervals } = keyScaleIntervals(mode);
  if (intervals.length !== 7) bad("INVALID_MODE", "diatonic chords require a seven-note scale/mode");
  const degPc = (degreeOffset: number): number => {
    const oct = Math.floor(degreeOffset / 7);
    const idx = ((degreeOffset % 7) + 7) % 7;
    return mod12(root + oct * 12 + intervals[idx]!);
  };
  const out: DiatonicChord[] = [];
  for (let i = 0; i < 7; i++) {
    const pcs: number[] = [];
    for (const off of [0, 2, 4]) pcs.push(degPc(i + off));
    // Add seventh for diatonic seventh chord classification
    const pcs7 = [...pcs, degPc(i + 6)];
    const idTriad = identifyChord(pcs, degPc(i));
    const id7 = identifyChord(pcs7, degPc(i));
    const qualityId = (id7.recognized && id7.qualityId ? id7.qualityId : (idTriad.qualityId ?? "maj"));
    const roman = romanFromQuality(i + 1, qualityId);
    const pitchClasses = id7.recognized ? pcs7 : pcs;
    out.push(Object.freeze({
      degree: i + 1,
      roman,
      symbol: (id7.recognized && id7.symbol) ? id7.symbol : (idTriad.symbol ?? "?"),
      rootPc: degPc(i),
      qualityId,
      pitchClasses: Object.freeze([...new Set(pitchClasses)].sort((a, b) => a - b)),
      function: harmonicFunctionOfChord(degPc(i), qualityId, root, mode),
      isDiatonic: true,
    }));
  }
  return Object.freeze(out);
}

/** Classical functional classification for a chord in a key (facts: degree/quality; interpretation: function). */
export function harmonicFunctionOfChord(chordRootPc: number, qualityId: string, keyRootPc: number, mode = "major"): HarmonicFunction {
  const key = mod12(keyRootPc);
  const rel = mod12(Math.round(chordRootPc) - key);
  const { minor } = keyScaleIntervals(mode);
  // Borrowed/chromatic roots outside the diatonic scale
  const diatonic = new Set(getScale(mode).intervals.map((iv) => mod12(key + iv)));
  if (!diatonic.has(mod12(chordRootPc))) {
    if (rel === 10 && qualityId !== "min") return "dominant"; // bVII often dominant/backdoor in modal
    if (rel === 5 && qualityId === "maj") return "subdominant"; // IV major borrowed
    if (rel === 1) return "dominant"; // Neapolitan often dominant-prep
    return "chromatic";
  }
  switch (rel) {
    case 0: return "tonic";
    case 4: case 9: return "tonic"; // mediant/submediant are tonic-substitute in common practice
    case 2: case 5: return "subdominant";
    case 7: return "dominant";
    case 11: return qualityId === "dim" || qualityId === "dim7" || qualityId === "m7b5" ? "dominant" : "modal";
    case 3: case 8: case 10: return "modal";
    default: return "unclassified";
  }
}

// Fix mediant classification distinctly: classical tonic substitute in minor? Return "tonic" for III/VI in minor only where useful.
// (The switch above returns "mediant as HarmonicFunction" which is not in the union; keep runtime safe.)

export interface ProgressionAnalysis {
  readonly keyRootPc: number;
  readonly keyMode: string;
  readonly chords: readonly { readonly symbol: string; readonly rootPc: number; readonly qualityId: string; readonly roman: string; readonly function: HarmonicFunction; readonly diatonic: boolean }[];
  readonly cadences: readonly { readonly index: number; readonly from: string; readonly to: string; readonly type: string; readonly description: string }[];
  readonly facts: readonly string[];
  readonly interpretation: string;
}

/** Roman numeral of an absolute chord in a key, with chromatic labels. */
export function romanNumeral(symbol: string, keyRootPc: number, mode = "major"): { readonly roman: string; readonly function: HarmonicFunction; readonly diatonic: boolean } {
  const chord = parseChordSymbol(symbol);
  const key = mod12(Math.round(keyRootPc));
  const rel = mod12(chord.rootPc - key);
  const scalePcs = new Map(getScale(mode).intervals.map((iv, i) => [mod12(key + iv), i + 1]));
  const degree = scalePcs.get(chord.rootPc);
  if (degree !== undefined) {
    const base = romanFromQuality(degree, chord.qualityId);
    return Object.freeze({ roman: base, function: harmonicFunctionOfChord(chord.rootPc, chord.qualityId, key, mode), diatonic: true });
  }
  // Chromatic labels
  const flat: Record<number, number> = { 1: 2, 3: 3, 6: 4, 8: 5, 10: 7 }; // lowered degrees 2,3,4,5,7
  const sharp: Record<number, number> = { 3: 2, 6: 4, 8: 5, 10: 6, 1: 7 };
  const qualityLower = chord.qualityId === "min" || chord.qualityId === "min7" || chord.qualityId === "m7b5" || chord.qualityId === "dim" || chord.qualityId === "dim7";
  if (flat[rel] !== undefined) {
    const d = flat[rel]!;
    const base = romanFromQuality(d, chord.qualityId);
    return Object.freeze({ roman: "b" + base, function: harmonicFunctionOfChord(chord.rootPc, chord.qualityId, key, mode), diatonic: false });
  }
  if (sharp[rel] !== undefined) {
    const d = sharp[rel]!;
    const base = romanFromQuality(d, chord.qualityId);
    return Object.freeze({ roman: "#" + base, function: harmonicFunctionOfChord(chord.rootPc, chord.qualityId, key, mode), diatonic: false });
  }
  void qualityLower;
  return Object.freeze({ roman: "?", function: "unclassified", diatonic: false });
}

export interface CadenceClassification {
  readonly type: "authentic" | "plagal" | "half" | "deceptive" | "modal" | "none";
  readonly variant: string;
  readonly description: string;
  readonly facts: readonly string[];
}

/** Classify a two-chord cadence in a key. */
export function classifyCadence(penultimate: string, finalChord: string, keyRootPc: number, mode = "major"): CadenceClassification {
  const key = mod12(Math.round(keyRootPc));
  const a = parseChordSymbol(penultimate);
  const b = parseChordSymbol(finalChord);
  const relA = mod12(a.rootPc - key);
  const relB = mod12(b.rootPc - key);
  const isDom = (c: ChordSymbol, rel: number) => (rel === 7 && (c.qualityId === "maj" || c.qualityId.startsWith("dom"))) || (rel === 11 && (c.qualityId === "dim" || c.qualityId === "dim7" || c.qualityId === "m7b5")) || (rel === 7 && mode !== "major" && c.qualityId === "min");
  const facts: string[] = [`penultimate root relative ${relA}, final root relative ${relB}`];
  if (isDom(a, relA) && relB === 0 && (b.qualityId === "maj" || b.qualityId === "min" || b.qualityId === "maj7")) {
    const majorFinal = b.qualityId === "maj" || b.qualityId === "maj7";
    return Object.freeze({ type: "authentic", variant: majorFinal ? "major authentic (PAC/IAC depends on voicing)" : "minor authentic", description: "Dominant (V or vii°) resolving to tonic.", facts: Object.freeze(facts) });
  }
  if (relA === 5 && (a.qualityId === "maj" || a.qualityId === "maj7" || a.qualityId === "maj9" || a.qualityId === "maj13" || a.qualityId === "maj6" || a.qualityId === "min" || a.qualityId === "min7") && relB === 0) {
    return Object.freeze({ type: "plagal", variant: "IV–I (amen cadence)", description: "Subdominant resolving to tonic.", facts: Object.freeze(facts) });
  }
  if (relA === 7 && relB === 9) {
    return Object.freeze({ type: "deceptive", variant: "V–vi", description: "Dominant resolving deceptively to submediant.", facts: Object.freeze(facts) });
  }
  if (relB === 7 && (b.qualityId === "maj" || b.qualityId === "min" || b.qualityId.startsWith("dom"))) {
    return Object.freeze({ type: "half", variant: "half cadence on V", description: "Phrase ends on the dominant.", facts: Object.freeze(facts) });
  }
  if (relA === 10 && (b.qualityId === "maj" || b.qualityId === "maj7") && relB === 0) {
    return Object.freeze({ type: "modal", variant: "bVII–I (backdoor/modal)", description: "Subtonic resolving to tonic; modal/backdoor cadence.", facts: Object.freeze(facts) });
  }
  return Object.freeze({ type: "none", variant: "no standard cadence", description: "Pair does not match a standard cadence classification.", facts: Object.freeze(facts) });
}

// ---------------------------------------------------------------------------
// Chromatic and jazz harmony
// ---------------------------------------------------------------------------

export function tritoneSubstitution(dominantSymbol: string): { readonly symbol: string; readonly rootPc: number; readonly note: string } {
  const c = parseChordSymbol(dominantSymbol);
  if (!(c.qualityId === "dom7" || c.qualityId === "dom7b9" || c.qualityId === "dom7s9" || c.qualityId === "dom7s11" || c.qualityId === "dom9" || c.qualityId === "dom13" || c.qualityId === "maj" || c.qualityId === "dom7s5") && c.qualityId !== "dom7b13") {
    // Still allow substitution but flag via note
  }
  const newRoot = mod12(c.rootPc + 6);
  const quality = c.qualityId === "maj" ? "dom7" : c.qualityId;
  const built = buildChord(newRoot, quality);
  const qualityDef = QUALITY_BY_ID.get(quality)!;
  const flatName = pitchClassName(newRoot, true);
  return Object.freeze({ symbol: flatName + qualityDef.suffix, rootPc: newRoot, note: `Tritone substitution of ${c.symbol} (dominant roots a tritone apart share the 3rd/7th).` });
}

/** Secondary dominant V/x targeting a diatonic scale degree (2..7) of the key. */
export function secondaryDominant(targetDegree: number, keyRootPc: number, mode = "major"): { readonly symbol: string; readonly targetRoman: string; readonly targetPc: number; readonly rootPc: number } {
  const { intervals } = keyScaleIntervals(mode);
  if (!Number.isInteger(targetDegree) || targetDegree < 2 || targetDegree > 7) bad("INVALID_DEGREE", "secondary dominant target degree must be 2..7");
  const key = mod12(Math.round(keyRootPc));
  const targetPc = mod12(key + intervals[targetDegree - 1]!);
  const rootPc = mod12(targetPc + 7); // fifth above target
  const chord = buildChord(rootPc, "dom7");
  return Object.freeze({ symbol: chord.symbol, targetRoman: romanRoot(targetDegree, false), targetPc, rootPc });
}

export interface ChromaticChord {
  readonly label: string;
  readonly symbol: string;
  readonly pitchClasses: readonly number[];
  readonly category: "secondary_dominant" | "borrowed" | "neapolitan" | "augmented_sixth" | "tritone_sub" | "passing_diminished" | "blues";
  readonly explanation: string;
}

export function secondaryDominants(keyRootPc: number, mode = "major"): readonly ChromaticChord[] {
  const out: ChromaticChord[] = [];
  for (let degree = 2; degree <= 7; degree++) {
    const sd = secondaryDominant(degree, keyRootPc, mode);
    out.push(Object.freeze({
      label: `V/${sd.targetRoman}`,
      symbol: sd.symbol,
      pitchClasses: chordPitchClasses(sd.symbol),
      category: "secondary_dominant" as const,
      explanation: `Dominant of scale degree ${sd.targetRoman}; temporary leading tone to the target.`,
    }));
  }
  return Object.freeze(out);
}

/** Modal mixture: chords from the parallel mode. */
export function modalMixture(keyRootPc: number, fromMode: string, toMode: string): readonly ChromaticChord[] {
  const from = new Set(diatonicChords(keyRootPc, fromMode).map((c) => c.symbol));
  const out: ChromaticChord[] = [];
  for (const c of diatonicChords(keyRootPc, toMode)) {
    if (!from.has(c.symbol)) {
      out.push(Object.freeze({
        label: `borrowed ${c.roman}`,
        symbol: c.symbol,
        pitchClasses: c.pitchClasses,
        category: "borrowed" as const,
        explanation: `Diatonic to ${toMode} but not ${fromMode}; borrowed-colour chord in ${fromMode}.`,
      }));
    }
  }
  return Object.freeze(out);
}

export function chromaticallyAlteredChords(keyRootPc: number, mode = "major"): readonly ChromaticChord[] {
  const key = mod12(Math.round(keyRootPc));
  const out: ChromaticChord[] = [];
  // Neapolitan bII major
  const napPc = mod12(key + 1);
  const napSymbol = pitchClassName(napPc, true);
  out.push(Object.freeze({ label: "bII (Neapolitan)", symbol: napSymbol, pitchClasses: chordPitchClasses(napSymbol), category: "neapolitan", explanation: "Major triad on lowered second; predominates with lowered bass." }));
  // Augmented sixths: pitch-class sets relative to key
  const it = Object.freeze([mod12(key + 8), mod12(key), mod12(key + 6)]); // b6, 1, #4
  const fr = Object.freeze([mod12(key + 8), mod12(key), mod12(key + 2), mod12(key + 6)]); // b6, 1, 2, #4
  const ge = Object.freeze([mod12(key + 8), mod12(key), mod12(key + 3), mod12(key + 6)]); // b6, 1, b3, #4
  out.push(Object.freeze({ label: "It+6", symbol: "It+6", pitchClasses: Object.freeze(it.slice().sort((a, b) => a - b)), category: "augmented_sixth", explanation: "Italian augmented sixth: b6–1–#4 intervals." }));
  out.push(Object.freeze({ label: "Fr+6", symbol: "Fr+6", pitchClasses: Object.freeze(fr.slice().sort((a, b) => a - b)), category: "augmented_sixth", explanation: "French augmented sixth: b6–1–2–#4." }));
  out.push(Object.freeze({ label: "Ger+6", symbol: "Ger+6", pitchClasses: Object.freeze(ge.slice().sort((a, b) => a - b)), category: "augmented_sixth", explanation: "German augmented sixth: b6–1–b3–#4." }));
  // Passing diminished seventh on raised degrees
  for (const [rel, label] of [[1, "#i°7"], [2, "#ii°7"], [4, "#iv°7"], [5, "#v°7"], [8, "#vi°7"]] as const) {
    const chord = buildChord(mod12(key + rel), "dim7");
    out.push(Object.freeze({ label, symbol: chord.symbol, pitchClasses: chordPitchClasses(chord.symbol), category: "passing_diminished", explanation: "Diminished seventh on a raised scale step; common passing/auxiliary chromatic chord." }));
  }
  // Blues: I7, IV7, V7
  for (const [rel, label] of [[0, "I7"], [5, "IV7"], [7, "V7"]] as const) {
    const chord = buildChord(mod12(key + rel), "dom7");
    out.push(Object.freeze({ label, symbol: chord.symbol, pitchClasses: chordPitchClasses(chord.symbol), category: "blues", explanation: "Dominant seventh on a primary blues degree; blue-note/dominant colour." }));
  }
  return Object.freeze(out);
}

/** Common jazz substitutions for a dominant-quality chord. */
export function dominantSubstitutions(dominantSymbol: string, keyRootPc?: number): readonly { readonly kind: string; readonly symbol: string; readonly note: string }[] {
  const chord = parseChordSymbol(dominantSymbol);
  const out: { kind: string; symbol: string; note: string }[] = [];
  const tri = tritoneSubstitution(dominantSymbol);
  out.push({ kind: "tritone_sub", symbol: tri.symbol, note: tri.note });
  // Related II-V: ii7 a fifth above the dominant root (or a fifth above the sub root)
  const relatedTarget = mod12(chord.rootPc + 5); // root of I that this V resolves to (V = root+7 in key -> tonic = root+5)
  const ii7 = buildChord(mod12(relatedTarget + 2), "min7");
  out.push({ kind: "related_ii_V", symbol: `${ii7.symbol} → ${chord.symbol} → ${pitchClassName(relatedTarget)}`, note: "Related minor seventh built on the supertonic of the resolution target." });
  // Altered recolouring of the same root
  for (const qid of ["dom7b9", "dom7s9", "dom7s11", "dom7b13"] as const) {
    const alt = buildChord(chord.rootPc, qid);
    out.push({ kind: "altered_colour", symbol: alt.symbol, note: `Altered dominant colour: ${alt.qualityLabel}.` });
  }
  // Diminished substitution: diminished seventh a semitone above the dominant root (shares 3rd/7th/b9)
  const dim = buildChord(mod12(chord.rootPc + 1), "dim7");
  out.push({ kind: "diminished_sub", symbol: dim.symbol, note: "Diminished seventh a semitone above the dominant root; shares the dominant's 3rd, 5th and b9." });
  if (keyRootPc !== undefined) {
    const rel = mod12(chord.rootPc - mod12(keyRootPc));
    out.push({ kind: "key_relation", symbol: chord.symbol, note: `Root is ${rel} semitones above the supplied key centre.` });
  }
  return Object.freeze(out);
}

// ---------------------------------------------------------------------------
// Quartal / quintal / pandiatonic
// ---------------------------------------------------------------------------

export interface QuartalChord {
  readonly intervals: readonly number[]; // in semitones from root
  readonly pitchClasses: readonly number[];
  readonly tones: number;
  readonly label: string;
  readonly quartalStack: boolean;
  readonly quintalStack: boolean;
}

/** Build a quartal (stacked perfect fourths), quintal (fifths), or pandiatonic stack from a mode. */
export function quartalQuartalChord(rootPc: number, toneCount = 4, perfect = true): QuartalChord {
  if (!Number.isInteger(toneCount) || toneCount < 2 || toneCount > 8) bad("INVALID_CHORD", "toneCount must be integer 2..8");
  const step = perfect ? 5 : 6;
  const ivs: number[] = [];
  for (let i = 0; i < toneCount; i++) ivs.push(i * step);
  const pcs = ivs.map((iv) => mod12(rootPc + iv));
  return Object.freeze({
    intervals: Object.freeze(ivs),
    pitchClasses: Object.freeze(pcs),
    tones: toneCount,
    label: `${toneCount}-note ${perfect ? "quartal" : "tritone"} stack on ${pitchClassName(rootPc)}`,
    quartalStack: perfect,
    quintalStack: false,
  });
}

export function quintalChord(rootPc: number, toneCount = 3, perfect = true): QuartalChord {
  if (!Number.isInteger(toneCount) || toneCount < 2 || toneCount > 8) bad("INVALID_CHORD", "toneCount must be integer 2..8");
  const step = perfect ? 7 : 6;
  const ivs: number[] = [];
  for (let i = 0; i < toneCount; i++) ivs.push(i * step);
  const pcs = ivs.map((iv) => mod12(rootPc + iv));
  return Object.freeze({
    intervals: Object.freeze(ivs),
    pitchClasses: Object.freeze(pcs),
    tones: toneCount,
    label: `${toneCount}-note ${perfect ? "quintal" : "tritone"} stack on ${pitchClassName(rootPc)}`,
    quartalStack: false,
    quintalStack: perfect,
  });
}

/** Build a pandiatonic chord/stack using only scale tones (not necessarily thirds). */
export function pandiatonicChord(rootPc: number, mode: string, degrees: readonly number[]): { readonly symbol: string; readonly pitchClasses: readonly number[]; readonly degrees: readonly number[] } {
  const def = getScale(mode);
  const root = mod12(rootPc);
  const pcs: number[] = [];
  const outDeg: number[] = [];
  for (const d of degrees) {
    if (!Number.isInteger(d) || d < 0 || d > 6) bad("INVALID_DEGREE", "pandiatonic degrees must be 0..6 scale indices");
    outDeg.push(d);
    pcs.push(mod12(root + def.intervals[d]!));
  }
  return Object.freeze({
    symbol: pitchClassName(root) + `[${outDeg.join(",")}]`,
    pitchClasses: Object.freeze([...new Set(pcs)].sort((a, b) => a - b)),
    degrees: Object.freeze(outDeg),
  });
}

// ---------------------------------------------------------------------------
// Key estimation / modulation / tonal ambiguity (interpretive, ranked)
// ---------------------------------------------------------------------------

// Krumhansl–Kessler style key profiles (published perceptual profiles; used as weights).
const KK_MAJOR: readonly number[] = Object.freeze([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]);
const KK_MINOR: readonly number[] = Object.freeze([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]);

function pearson(a: readonly number[], b: readonly number[]): number {
  const n = a.length;
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i]!; mb += b[i]!; }
  ma /= n; mb /= n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i]! - ma, y = b[i]! - mb;
    num += x * y; da += x * x; db += y * y;
  }
  const den = Math.sqrt(da * db);
  return den === 0 ? 0 : num / den;
}

export interface KeyEstimate {
  readonly keyPc: number;
  readonly keyName: string;
  readonly mode: "major" | "minor";
  readonly correlation: number;
  readonly rank: number;
}

export interface KeyAnalysis {
  readonly histogram: readonly number[];
  readonly estimates: readonly KeyEstimate[];
  readonly best: KeyEstimate;
  readonly second: KeyEstimate;
  readonly ambiguity: number; // 0..1 = 1 - (best - second)/range-ish; higher = more ambiguous
  readonly method: string;
  readonly interpretation: string;
}

/** Estimate possible keys from pitch-class weights (duration/velocity-weighted histogram). */
export function estimateKey(pcHistogram: readonly number[], topN = 5): KeyAnalysis {
  if (!Array.isArray(pcHistogram) || pcHistogram.length !== 12) bad("INVALID_ARGUMENT", "pcHistogram must have length 12");
  const hist = pcHistogram.map((v, i) => {
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) bad("INVALID_ARGUMENT", `pcHistogram[${i}] must be finite non-negative`);
    return v;
  });
  const total = hist.reduce((a, b) => a + b, 0);
  if (total <= 0) bad("INVALID_ARGUMENT", "pcHistogram must contain at least one positive weight");
  const all: KeyEstimate[] = [];
  for (let root = 0; root < 12; root++) {
    for (const mode of ["major", "minor"] as const) {
      const profile = mode === "major" ? KK_MAJOR : KK_MINOR;
      // rotate profile so root aligns to pc 0
      const rotated = new Array<number>(12);
      for (let i = 0; i < 12; i++) rotated[i] = profile[mod12(i - root)]!;
      const r = pearson(hist, rotated);
      all.push(Object.freeze({ keyPc: root, keyName: `${pitchClassName(root)} ${mode}`, mode, correlation: Math.round(r * 1e6) / 1e6, rank: 0 }));
    }
  }
  all.sort((a, b) => b.correlation - a.correlation || a.keyPc - b.keyPc || a.mode.localeCompare(b.mode));
  const ranked = all.map((e, i) => Object.freeze({ ...e, rank: i + 1 }));
  const best = ranked[0]!;
  const second = ranked[1]!;
  const gap = best.correlation - second.correlation;
  const ambiguity = Math.max(0, Math.min(1, 1 - gap / 0.25));
  const n = Math.max(1, Math.min(12, Math.floor(topN)));
  return Object.freeze({
    histogram: Object.freeze(hist),
    estimates: Object.freeze(ranked.slice(0, n)),
    best,
    second,
    ambiguity: Math.round(ambiguity * 1e6) / 1e6,
    method: "Krumhansl–Kessler pitch-class profile Pearson correlation over 24 major/minor keys (interpretive estimate, not a fact).",
    interpretation: gap < 0.05 ? "Key centre is ambiguous between the top candidates; context and phrasing should decide." : "Top candidate is clearly separated from the next in profile correlation.",
  });
}

/** Weighted pitch-class histogram from chord symbols (simple deterministic baseline). */
export function chordHistogram(symbols: readonly string[]): readonly number[] {
  const hist = new Array<number>(12).fill(0);
  for (const sym of symbols) {
    const pcs = chordPitchClasses(sym);
    for (const pc of pcs) hist[pc] = hist[pc]! + 1;
  }
  return Object.freeze(hist);
}

export interface ModulationWindow {
  readonly window: readonly number[]; // chord indices
  readonly best: KeyEstimate;
  readonly second: KeyEstimate;
  readonly changedFromPrevious: boolean;
}

export interface ProgressionAnalysisFull extends ProgressionAnalysis {
  readonly keyEstimates: readonly KeyEstimate[];
  readonly modulation: readonly ModulationWindow[];
  readonly tonalAmbiguity: number;
}

/** Full progression analysis from chord symbols with sliding-window key estimate. */
export function analyseProgression(symbols: readonly string[], initialKeyRootPc?: number, initialMode = "major", windowSize = 3): ProgressionAnalysisFull {
  if (!Array.isArray(symbols) || symbols.length === 0) bad("INVALID_PROGRESSION", "progression requires at least one chord symbol");
  if (symbols.length > 256) bad("PROGRESSION_LIMIT", "progression limited to 256 chords");
  if (!Number.isInteger(windowSize) || windowSize < 1 || windowSize > 8) bad("INVALID_ARGUMENT", "windowSize must be integer 1..8");
  const parsed = symbols.map((s) => parseChordSymbol(s));
  let keyRoot: number;
  let keyMode: string;
  if (initialKeyRootPc === undefined) {
    const est = estimateKey(chordHistogram(symbols), 3);
    keyRoot = est.best.keyPc;
    keyMode = est.best.mode;
  } else {
    keyRoot = mod12(Math.round(initialKeyRootPc));
    keyMode = initialMode;
  }
  const chords = parsed.map((c) => {
    const rn = romanNumeral(c.symbol, keyRoot, keyMode);
    return Object.freeze({
      symbol: c.symbol,
      rootPc: c.rootPc,
      qualityId: c.qualityId,
      roman: rn.roman,
      function: rn.function,
      diatonic: rn.diatonic,
    });
  });
  const cadences: { index: number; from: string; to: string; type: string; description: string }[] = [];
  for (let i = 1; i < symbols.length; i++) {
    const cc = classifyCadence(symbols[i - 1]!, symbols[i]!, keyRoot, keyMode);
    if (cc.type !== "none") cadences.push({ index: i, from: symbols[i - 1]!, to: symbols[i]!, type: cc.type, description: cc.variant });
  }
  const modulation: ModulationWindow[] = [];
  const w = Math.min(windowSize, symbols.length);
  for (let i = 0; i + w <= symbols.length; i++) {
    const slice = symbols.slice(i, i + w);
    const est = estimateKey(chordHistogram(slice), 2);
    const prev = modulation[modulation.length - 1];
    const changed = prev !== undefined && (prev.best.keyPc !== est.best.keyPc || prev.best.mode !== est.best.mode);
    modulation.push(Object.freeze({
      window: Object.freeze(Array.from({ length: w }, (_, k) => i + k)),
      best: est.best,
      second: est.second,
      changedFromPrevious: changed,
    }));
  }
  const fullEst = estimateKey(chordHistogram(symbols), 6);
  const facts: string[] = [
    `${symbols.length} chords analysed in ${pitchClassName(keyRoot)} ${keyMode}`,
    `${chords.filter((c) => c.diatonic).length}/${chords.length} chords diatonic to the selected key`,
    `${cadences.length} cadence(s) classified`,
  ];
  const modulationKeys = modulation.filter((m) => m.changedFromPrevious).length;
  if (modulationKeys > 0) facts.push(`${modulationKeys} window key-centre change(s) detected`);
  return Object.freeze({
    keyRootPc: keyRoot,
    keyMode,
    chords: Object.freeze(chords),
    cadences: Object.freeze(cadences),
    facts: Object.freeze(facts),
    interpretation: `${chords.length === 0 ? "No chords" : "Functional reading"} — key estimate best ${fullEst.best.keyName} (r=${fullEst.best.correlation}); tonal ambiguity ${fullEst.ambiguity}. Interpretive, not a notated key signature.`,
    keyEstimates: fullEst.estimates,
    modulation: Object.freeze(modulation),
    tonalAmbiguity: fullEst.ambiguity,
  });
}

export function analyseHarmonyProgression(symbols: readonly string[], keyRootPc: number, mode = "major"): ProgressionAnalysisFull {
  return analyseProgression(symbols, keyRootPc, mode);
}

// re-export for convenience
export { SCALES };
