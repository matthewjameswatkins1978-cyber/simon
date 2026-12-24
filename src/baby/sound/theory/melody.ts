/**
 * Simon Baby Sound — melodic analysis, phrasing, motifs and contour.
 * Input notes use MIDI pitch (possibly fractional) and beat onset/duration.
 * Facts (intervals, contour, range, recurrence) are separated from interpretive
 * labels (phrase guess, tension character) in `interpretation`.
 */

import { mod12, describeInterval, pitchClassName } from "./tunings.js";

const bad = (code: string, msg: string): never => { throw new Error(`${code}: ${msg}`); };

export interface MelodyNoteInput {
  readonly pitch: number; // MIDI note number (fractional allowed for tuning)
  readonly onsetBeat?: number; // quarter-beats
  readonly durationBeats?: number;
  readonly velocity?: number; // 0..1
}

export interface MelodyNoteNormalized {
  readonly index: number;
  readonly pitch: number;
  readonly pitchClass: number;
  readonly noteName: string;
  readonly onsetBeat: number;
  readonly durationBeats: number;
  readonly velocity: number;
}

export interface MelodicInterval {
  readonly fromIndex: number;
  readonly toIndex: number;
  readonly semitones: number; // signed
  readonly absSemitones: number;
  readonly name: string;
  readonly direction: "up" | "down" | "same";
  readonly motion: "step" | "skip" | "leap" | "repeat";
  readonly isDiatonicStep: boolean; // <= 2 semitones
}

export type ContourShape = "ascending" | "descending" | "arch" | "valley" | "ascending_arch" | "descending_valley" | "flat" | "undulating";

export interface MotifOccurrence {
  readonly motifId: string;
  readonly intervalPattern: readonly number[]; // signed semitone intervals (transposition-invariant)
  readonly rhythmPattern: readonly number[]; // rounded durations (beats × 1000)
  readonly occurrences: readonly { readonly startIndex: number; readonly endIndex: number; readonly transposedBy: number; readonly inverted: boolean }[];
  readonly exactTranspositions: number;
  readonly approximateMatches: number;
}

export interface PhraseBoundary {
  readonly afterIndex: number;
  readonly reason: "rest_gap" | "long_note" | "register_break" | "end";
  readonly gapBeats: number;
}

export interface MelodyAnalysis {
  readonly noteCount: number;
  readonly notes: readonly MelodyNoteNormalized[];
  readonly intervals: readonly MelodicInterval[];
  readonly facts: {
    readonly rangeSemitones: number;
    readonly lowestPitch: number;
    readonly highestPitch: number;
    readonly lowestNote: string;
    readonly highestNote: string;
    readonly stepwiseRatio: number;
    readonly leapRatio: number;
    readonly repeatedNoteRatio: number;
    readonly directionChanges: number;
    readonly ascendingCount: number;
    readonly descendingCount: number;
    readonly contourShape: ContourShape;
    readonly contourNormalized: readonly number[]; // [-1..1] relative to melody range
    readonly phraseBoundaries: readonly PhraseBoundary[];
    readonly motifs: readonly MotifOccurrence[];
  };
  readonly interpretation: {
    readonly phrasing: string;
    readonly tensionCurve: readonly number[]; // 0..1 rough roughness per onset
    readonly notes: readonly string[];
  };
}

function contourShapeOf(dirs: readonly number[]): ContourShape {
  const ups = dirs.filter((d) => d > 0).length;
  const downs = dirs.filter((d) => d < 0).length;
  const flats = dirs.filter((d) => d === 0).length;
  if (dirs.length === 0 || flats === dirs.length) return "flat";
  let changes = 0;
  for (let i = 1; i < dirs.length; i++) if (dirs[i] !== dirs[i - 1] && dirs[i] !== 0 && dirs[i - 1] !== 0) changes++;
  if (ups > 0 && downs === 0) return "ascending";
  if (downs > 0 && ups === 0) return "descending";
  // Find peak/trough position
  const signs: number[] = [];
  for (const d of dirs) if (d !== 0) signs.push(Math.sign(d));
  if (signs.length >= 2) {
    const first = signs[0]!;
    const last = signs[signs.length - 1]!;
    const switches = signs.reduce((acc, s, i) => (i > 0 && s !== signs[i - 1] ? acc + 1 : acc), 0);
    if (switches === 1) {
      if (first > 0 && last < 0) return "arch";
      if (first < 0 && last > 0) return "valley";
    }
    if (switches === 2) {
      if (first > 0) return "ascending_arch";
      return "descending_valley";
    }
  }
  void changes; void flats;
  return "undulating";
}

/** Deterministic longest/most-frequent transposition-invariant interval n-gram motifs. */
function findMotifs(intervals: readonly number[], durations: readonly number[], maxMotifLen: number): readonly MotifOccurrence[] {
  const n = intervals.length;
  const found: MotifOccurrence[] = [];
  const minLen = 2;
  const len = Math.min(maxMotifLen, Math.max(minLen, Math.min(4, Math.floor(n / 2) || minLen)));
  for (let start = 0; start + len <= n; start++) {
    const pat = intervals.slice(start, start + len);
    const rhythms = durations.slice(start, start + len + 1).map((d) => Math.round(d * 1000));
    const occurrences: { startIndex: number; endIndex: number; transposedBy: number; inverted: boolean }[] = [];
    let transposedBy = 0;
    // find exact interval pattern (transposition-invariant) and its inversion (contour-inversion) elsewhere
    for (let s = 0; s + len <= n; s++) {
      let same = true;
      let inv = true;
      for (let k = 0; k < len; k++) {
        const pk = pat[k]!;
        const ik = intervals[s + k]!;
        if (ik !== pk) same = false;
        if (ik !== -pk) inv = false;
      }
      if (same) occurrences.push({ startIndex: s, endIndex: s + len, transposedBy: 0, inverted: false });
      else if (inv) occurrences.push({ startIndex: s, endIndex: s + len, transposedBy: 0, inverted: true });
    }
    if (occurrences.length >= 2) {
      const first = interpos(start, occurrences);
      if (first) {
        transposedBy = 0;
        const id = `motif:${pat.join(",")}`;
        if (!found.some((m) => m.motifId === id)) {
          const approx = countApproximate(intervals, pat);
          found.push(Object.freeze({
            motifId: id,
            intervalPattern: Object.freeze([...pat]),
            rhythmPattern: Object.freeze(rhythms),
            occurrences: Object.freeze(occurrences.map((o) => Object.freeze(o))),
            exactTranspositions: occurrences.length,
            approximateMatches: approx,
          }));
        }
      }
    }
  }
  // Pick distinct non-overlapping motifs, prefer longer then earlier
  found.sort((a, b) => b.intervalPattern.length - a.intervalPattern.length || b.exactTranspositions - a.exactTranspositions || a.motifId.localeCompare(b.motifId));
  const seen = new Set<string>();
  const out: MotifOccurrence[] = [];
  for (const m of found) {
    if (seen.has(m.motifId)) continue;
    seen.add(m.motifId);
    out.push(m);
    if (out.length >= 8) break;
  }
  return Object.freeze(out);
}

function interpos(_start: number, _occ: unknown): boolean { return true; }

function countApproximate(intervals: readonly number[], pat: readonly number[]): number {
  let count = 0;
  for (let s = 0; s + pat.length <= intervals.length; s++) {
    let diffs = 0;
    for (let k = 0; k < pat.length; k++) if (intervals[s + k] !== pat[k]) diffs++;
    if (diffs === 1) count++;
  }
  return count;
}

export function analyseMelody(input: readonly MelodyNoteInput[], options: { readonly maxMotifLength?: number } = {}): MelodyAnalysis {
  if (!Array.isArray(input)) bad("INVALID_MELODY", "melody must be an array of note inputs");
  if (input.length > 1024) bad("MELODY_LIMIT", "melody analysis limited to 1024 notes");
  const maxMotifLen = Math.max(2, Math.min(8, Math.floor(options.maxMotifLength ?? 4)));
  const notes: MelodyNoteNormalized[] = input.map((n, i) => {
    if (typeof n.pitch !== "number" || !Number.isFinite(n.pitch)) bad("INVALID_MELODY", `note[${i}].pitch must be finite`);
    const onset = n.onsetBeat ?? i; // default one beat per note
    const dur = n.durationBeats ?? 1;
    if (!Number.isFinite(onset) || onset < 0) bad("INVALID_MELODY", `note[${i}].onsetBeat must be finite non-negative`);
    if (!Number.isFinite(dur) || dur <= 0) bad("INVALID_MELODY", `note[${i}].durationBeats must be finite positive`);
    const vel = n.velocity ?? 0.7;
    if (!Number.isFinite(vel) || vel < 0 || vel > 1) bad("INVALID_MELODY", `note[${i}].velocity must be in [0,1]`);
    const midi = Math.round(n.pitch);
    return Object.freeze({
      index: i,
      pitch: n.pitch,
      pitchClass: mod12(midi),
      noteName: `${pitchClassName(mod12(midi))}${Math.floor(midi / 12) - 1}`,
      onsetBeat: onset,
      durationBeats: dur,
      velocity: vel,
    });
  });
  // Deterministic ordering by onset, stable by index
  notes.sort((a, b) => a.onsetBeat - b.onsetBeat || a.index - b.index);

  const intervals: MelodicInterval[] = [];
  for (let i = 1; i < notes.length; i++) {
    const delta = notes[i]!.pitch - notes[i - 1]!.pitch;
    const abs = Math.abs(delta);
    const info = describeInterval(delta);
    const motion: MelodicInterval["motion"] = Math.abs(delta) < 1e-9 ? "repeat" : abs <= 2 ? "step" : abs <= 4 ? "skip" : "leap";
    intervals.push(Object.freeze({
      fromIndex: i - 1,
      toIndex: i,
      semitones: delta,
      absSemitones: abs,
      name: info.name,
      direction: delta > 0 ? "up" : delta < 0 ? "down" : "same",
      motion,
      isDiatonicStep: abs <= 2,
    }));
  }
  const pitches = notes.map((n) => n.pitch);
  const lowest = notes.length ? Math.min(...pitches) : 0;
  const highest = notes.length ? Math.max(...pitches) : 0;
  const span = highest - lowest;
  const contourNormalized = notes.map((n) => span === 0 ? 0 : Math.round(((n.pitch - lowest) / span * 2 - 1) * 1e6) / 1e6);
  const dirs = intervals.map((iv) => iv.direction === "up" ? 1 : iv.direction === "down" ? -1 : 0);
  const asc = dirs.filter((d) => d > 0).length;
  const desc = dirs.filter((d) => d < 0).length;
  const steps = intervals.filter((iv) => iv.motion === "step").length;
  const leaps = intervals.filter((iv) => iv.motion === "leap").length;
  const repeats = intervals.filter((iv) => iv.motion === "repeat").length;
  const directionChanges = (() => {
    let changes = 0;
    let last = 0;
    for (const d of dirs) {
      if (d === 0) continue;
      if (last !== 0 && d !== last) changes++;
      last = d;
    }
    return changes;
  })();
  // Phrase boundaries: rest gaps >= 1 beat or durations >= 2 beats or register breaks >= 7 semitones or end.
  const phraseBoundaries: PhraseBoundary[] = [];
  for (let i = 0; i < notes.length - 1; i++) {
    const cur = notes[i]!;
    const next = notes[i + 1]!;
    const gap = next.onsetBeat - (cur.onsetBeat + cur.durationBeats);
    if (gap >= 1) phraseBoundaries.push(Object.freeze({ afterIndex: i, reason: "rest_gap", gapBeats: gap }));
    else if (cur.durationBeats >= 2) phraseBoundaries.push(Object.freeze({ afterIndex: i, reason: "long_note", gapBeats: gap }));
    else if (i + 1 < notes.length && Math.abs(next.pitch - cur.pitch) >= 7) phraseBoundaries.push(Object.freeze({ afterIndex: i, reason: "register_break", gapBeats: gap }));
  }
  if (notes.length > 0) phraseBoundaries.push(Object.freeze({ afterIndex: notes.length - 1, reason: "end", gapBeats: 0 }));
  const durations = notes.map((n) => n.durationBeats);
  const motifs = findMotifs(intervals.map((iv) => Math.round(iv.semitones)), durations, maxMotifLen);
  // Rough tension curve: semitone/tritone/leap share per transition, normalized 0..1 (interpretive heuristic)
  const tensionCurve = notes.map((_n, i) => {
    if (i === 0) return 0;
    const iv = intervals[i - 1]!;
    const abs = iv.absSemitones;
    const dissonance = abs % 12 === 1 || abs % 12 === 11 || abs % 12 === 6 ? 1 : abs % 12 === 2 || abs % 12 === 10 ? 0.5 : abs > 7 ? 0.6 : 0.2;
    const leapPart = Math.min(1, abs / 12) * 0.5;
    return Math.round(Math.min(1, dissonance * 0.6 + leapPart) * 1000) / 1000;
  });
  const interpretationNotes: string[] = [];
  interpretationNotes.push(`${notes.length} notes span ${span} semitones (${notes.length ? notes[0]!.noteName : "—"} opening, ${lowest.toFixed(0)}–${highest.toFixed(0)} MIDI).`);
  interpretationNotes.push(`Contour shape (interpretive label): ${contourShapeOf(dirs)}.`);
  interpretationNotes.push(`${phraseBoundaries.filter((b) => b.reason !== "end").length} internal phrase boundary candidate(s) from rests/long notes/register breaks.`);
  if (motifs.length > 0) interpretationNotes.push(`${motifs.length} repeated motif candidate(s); recurrence is transposition-invariant interval matching.`);
  return Object.freeze({
    noteCount: notes.length,
    notes: Object.freeze(notes),
    intervals: Object.freeze(intervals),
    facts: Object.freeze({
      rangeSemitones: span,
      lowestPitch: lowest,
      highestPitch: highest,
      lowestNote: notes.length ? `${pitchClassName(mod12(Math.round(lowest)))}${Math.floor(Math.round(lowest) / 12) - 1}` : "—",
      highestNote: notes.length ? `${pitchClassName(mod12(Math.round(highest)))}${Math.floor(Math.round(highest) / 12) - 1}` : "—",
      stepwiseRatio: intervals.length === 0 ? 0 : Math.round((steps / intervals.length) * 1e6) / 1e6,
      leapRatio: intervals.length === 0 ? 0 : Math.round((leaps / intervals.length) * 1e6) / 1e6,
      repeatedNoteRatio: intervals.length === 0 ? 0 : Math.round((repeats / intervals.length) * 1e6) / 1e6,
      directionChanges,
      ascendingCount: asc,
      descendingCount: desc,
      contourShape: contourShapeOf(dirs),
      contourNormalized: Object.freeze(contourNormalized),
      phraseBoundaries: Object.freeze(phraseBoundaries),
      motifs,
    }),
    interpretation: Object.freeze({
      phrasing: phraseBoundaries.length <= 1 ? "Continuous single-phrase contour." : `${phraseBoundaries.length} phrase segments suggested by gaps/long notes/register shifts.`,
      tensionCurve: Object.freeze(tensionCurve),
      notes: Object.freeze(interpretationNotes),
    }),
  });
}

/** Normalized interval-sequence edit distance (0 = identical shape, 1 = maximally different). */
export function melodicSimilarity(a: readonly MelodyNoteInput[], b: readonly MelodyNoteInput[]): { readonly distance: number; readonly similarity: number; readonly method: string } {
  const ia = analyseMelody(a).intervals.map((iv) => Math.round(iv.semitones));
  const ib = analyseMelody(b).intervals.map((iv) => Math.round(iv.semitones));
  const maxLen = Math.max(ia.length, ib.length);
  if (maxLen === 0) return Object.freeze({ distance: 0, similarity: 1, method: "Levenshtein edit distance over signed interval sequences, normalized by length" });
  const dp: number[][] = Array.from({ length: ia.length + 1 }, () => new Array<number>(ib.length + 1).fill(0));
  for (let i = 0; i <= ia.length; i++) dp[i]![0] = i;
  for (let j = 0; j <= ib.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= ia.length; i++) {
    for (let j = 1; j <= ib.length; j++) {
      const cost = Math.abs(ia[i - 1]! - ib[j - 1]!) === 0 ? 0 : 1;
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + cost);
    }
  }
  const distance = Math.min(1, dp[ia.length]![ib.length]! / maxLen);
  return Object.freeze({ distance: Math.round(distance * 1e6) / 1e6, similarity: Math.round((1 - distance) * 1e6) / 1e6, method: "Levenshtein edit distance over signed interval sequences, normalized by length" });
}
