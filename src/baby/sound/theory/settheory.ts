/**
 * Simon Baby Sound — post-tonal pitch-class set theory.
 * Pure, deterministic, bounded. Pitch classes are integers 0..11 (C = 0).
 * Conventions:
 *  - Normal form: the rotation of the sorted pitch-class set with minimal
 *    span (last - first), ties broken by lexicographically smallest ascending
 *    interval sequence from the first element.
 *  - Prime form: normal form transposed to 0 compared with the normal form of
 *    the inversion transposed to 0; lexicographically smaller wins (Forte-style).
 */

import { mod12 } from "./tunings.js";

const bad = (code: string, msg: string): never => { throw new Error(`${code}: ${msg}`); };

export function normalizePitchClasses(input: readonly number[]): number[] {
  if (!Array.isArray(input)) bad("INVALID_SET", "pitch-class set must be an array");
  if (input.length > 64) bad("SET_LIMIT", "pitch-class set input too large");
  const seen = new Set<number>();
  for (const p of input) {
    if (typeof p !== "number" || !Number.isFinite(p)) bad("INVALID_SET", "pitch classes must be finite numbers");
    seen.add(mod12(Math.round(p)));
  }
  return [...seen].sort((a, b) => a - b);
}

export function transposeSet(pcs: readonly number[], n: number): readonly number[] {
  return Object.freeze(normalizePitchClasses(pcs.map((p) => mod12(p + n))));
}

export function invertSet(pcs: readonly number[], axis = 0): readonly number[] {
  return Object.freeze(normalizePitchClasses(pcs.map((p) => mod12(axis - p))));
}

/** M_n multiplication modulo 12 (n = 5, 7 or 11 are the classical M-operations). */
export function multiplySet(pcs: readonly number[], n: number): readonly number[] {
  if (!Number.isFinite(n)) bad("INVALID_SET", "multiplier must be finite");
  return Object.freeze(normalizePitchClasses(pcs.map((p) => mod12(p * Math.round(n)))));
}

export function complementSet(pcs: readonly number[]): readonly number[] {
  const set = new Set(normalizePitchClasses(pcs));
  const out: number[] = [];
  for (let i = 0; i < 12; i++) if (!set.has(i)) out.push(i);
  return Object.freeze(out);
}

export interface NormalFormResult {
  readonly normalForm: readonly number[];
  readonly transposition: number; // subtract to get normalForm[0] = 0
  readonly span: number; // last - first in normalForm space (0..11)
}

function packedRotation(sorted: readonly number[], offset: number): number[] {
  const n = sorted.length;
  const base = sorted[offset]!;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const v = sorted[(offset + i) % n]!;
    out.push(v - base + (offset + i >= n ? 12 : 0));
  }
  return out;
}

function lexLess(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < a.length && i < b.length; i++) {
    if (a[i]! !== b[i]!) return a[i]! < b[i]!;
  }
  return a.length < b.length;
}

export function normalForm(pcs: readonly number[]): NormalFormResult {
  const sorted = normalizePitchClasses(pcs);
  if (sorted.length === 0) return Object.freeze({ normalForm: Object.freeze([]), transposition: 0, span: 0 });
  if (sorted.length === 1) return Object.freeze({ normalForm: Object.freeze([0]), transposition: sorted[0]!, span: 0 });
  let best: number[] | null = null;
  let bestSpan = Infinity;
  let bestTransposition = 0;
  for (let offset = 0; offset < sorted.length; offset++) {
    const rot = packedRotation(sorted, offset);
    const span = rot[rot.length - 1]!;
    if (span < bestSpan - 1e-12 || (Math.abs(span - bestSpan) < 1e-12 && (best === null || lexLess(rot, best)))) {
      best = rot; bestSpan = span; bestTransposition = sorted[offset]!;
    }
  }
  const nf = Object.freeze(best!);
  return Object.freeze({ normalForm: nf, transposition: bestTransposition, span: bestSpan });
}

export interface PrimeFormResult {
  readonly primeForm: readonly number[];
  readonly string: string; // e.g. "037"
  readonly normalForm: readonly number[];
  readonly inversionNormalForm: readonly number[];
}

export function primeForm(pcs: readonly number[]): PrimeFormResult {
  const sorted = normalizePitchClasses(pcs);
  if (sorted.length === 0) return Object.freeze({ primeForm: Object.freeze([]), string: "", normalForm: Object.freeze([]), inversionNormalForm: Object.freeze([]) });
  const nf = normalForm(sorted);
  const nfPacked = nf.normalForm.map((v) => v - nf.normalForm[0]!);
  // Normal form of the inversion transposed to 0
  const inv = invertSet(sorted);
  const invNf = normalForm(inv);
  const invPacked = invNf.normalForm.map((v) => v - invNf.normalForm[0]!);
  const chosen = lexLess(invPacked, nfPacked) ? invPacked : nfPacked;
  const pf = Object.freeze(chosen);
  return Object.freeze({
    primeForm: pf,
    string: pf.join(""),
    normalForm: nf.normalForm,
    inversionNormalForm: invNf.normalForm,
  });
}

/** Interval-class vector [ic1, ic2, ic3, ic4, ic5, ic6]. */
export function intervalClassVector(pcs: readonly number[]): readonly number[] {
  const sorted = normalizePitchClasses(pcs);
  const v = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const d = Math.abs(sorted[j]! - sorted[i]!);
      const ic = Math.min(d, 12 - d);
      if (ic >= 1 && ic <= 6) v[ic - 1] = v[ic - 1]! + 1;
    }
  }
  return Object.freeze(v);
}

/**
 * Curated Forte set-class labels for common collections. Identity is always
 * primeForm + intervalClassVector; Forte numbers are reference labels only.
 */
const FORTE_BY_PRIME: Readonly<Record<string, string>> = Object.freeze({
  "01": "1-1", "012": "3-1", "013": "3-2", "014": "3-3", "015": "3-4", "016": "3-5",
  "024": "3-6", "025": "3-7", "026": "3-8", "027": "3-9", "036": "3-10", "037": "3-11", "048": "3-12",
  "0123": "4-1", "0124": "4-2", "0125": "4-3", "0126": "4-4", "0127": "4-5", "0134": "4-6",
  "0136": "4-9", "0137": "4-10", "0145": "4-7", "0146": "4-8", "0147": "4-12", "0148": "4-19",
  "0156": "4-14", "0157": "4-15", "0158": "4-20", "0167": "4-17", "0235": "4-16", "0236": "4-18",
  "0237": "4-13", "0246": "4-21", "0247": "4-22", "0248": "4-23", "0257": "4-24", "0258": "4-27",
  "0268": "4-25", "0347": "4-11", "0358": "4-26", "0369": "4-28",
  "02479": "5-35", "02579": "5-34", "01358": "5-27", "01369": "5-28", "01479": "5-32", "02379": "5-33",
  "012345": "6-1", "024579": "6-20", "012567": "6-z6", "013689": "6-15", "023568": "6-30",
});

export interface SetClassAnalysis {
  readonly cardinality: number;
  readonly pitchClasses: readonly number[];
  readonly normalForm: readonly number[];
  readonly primeForm: readonly number[];
  readonly primeFormString: string;
  readonly intervalClassVector: readonly number[];
  readonly inversionallySymmetrical: boolean;
  readonly transpositionallySymmetrical: boolean;
  readonly symmetryOrder: number | null; // number of transpositions mapping set to itself (excluding nothing), null if unknown
  readonly sustainedDissonance: number; // share of ic1 + ic6 + ic2? simple informational measure from ICV
  readonly forte: string | null;
}

export function analyseSet(pcs: readonly number[]): SetClassAnalysis {
  const sorted = normalizePitchClasses(pcs);
  const pf = primeForm(sorted);
  const icv = intervalClassVector(sorted);
  const all = new Set(sorted);
  const inv = invertSet(sorted);
  const invKey = inv.join(",");
  const inversionallySymmetrical = (() => {
    // inversionally symmetrical if some transposition of the inversion equals the set
    for (let t = 0; t < 12; t++) {
      const shifted = invertSet(inv, t).join(",");
      if (shifted === sorted.join(",")) return true;
    }
    void invKey;
    return false;
  })();
  let symmetryOrder = 0;
  for (let t = 0; t < 12; t++) {
    const shifted = transposeSet(sorted, t);
    if (shifted.length === sorted.length && shifted.every((v, i) => v === sorted[i])) symmetryOrder++;
  }
  const transpositionallySymmetrical = symmetryOrder > 1;
  const totalPairs = icv.reduce((a, b) => a + b, 0);
  const icDissonant = (icv[0]! + icv[1]! + icv[5]!) + icv[4]! * 0.5;
  const sustainedDissonance = totalPairs === 0 ? 0 : Math.min(1, icDissonant / totalPairs);
  void all;
  return Object.freeze({
    cardinality: sorted.length,
    pitchClasses: Object.freeze(sorted),
    normalForm: pf.normalForm,
    primeForm: pf.primeForm,
    primeFormString: pf.string,
    intervalClassVector: icv,
    inversionallySymmetrical,
    transpositionallySymmetrical,
    symmetryOrder,
    sustainedDissonance: Math.round(sustainedDissonance * 1e6) / 1e6,
    forte: FORTE_BY_PRIME[pf.string] ?? null,
  });
}

/** Two sets are Z-related when distinct prime forms share an interval-class vector. */
export function areZRelated(a: readonly number[], b: readonly number[]): boolean {
  const pa = primeForm(a);
  const pb = primeForm(b);
  if (pa.string === pb.string) return false;
  const va = intervalClassVector(a);
  const vb = intervalClassVector(b);
  return va.length === vb.length && va.every((v, i) => v === vb[i]);
}

/** All subsets of a set of pitch classes up to cardinality maxCard (bounded). */
export function subsets(pcs: readonly number[], minCard = 1, maxCard = 4): readonly (readonly number[])[] {
  const sorted = normalizePitchClasses(pcs);
  if (sorted.length > 12) bad("SET_LIMIT", "subset enumeration limited to <= 12 pitch classes");
  const lo = Math.max(0, Math.floor(minCard));
  const hi = Math.min(sorted.length, Math.floor(maxCard));
  if (hi < lo) return Object.freeze([]);
  const out: number[][] = [];
  const maxTotal = 4096;
  const rec = (start: number, cur: number[]) => {
    if (out.length >= maxTotal) return;
    if (cur.length >= lo && cur.length <= hi) out.push([...cur]);
    if (cur.length === hi) return;
    for (let i = start; i < sorted.length; i++) {
      cur.push(sorted[i]!);
      rec(i + 1, cur);
      cur.pop();
      if (out.length >= maxTotal) return;
    }
  };
  rec(0, []);
  return Object.freeze(out.map((s) => Object.freeze(s)));
}

export function sameSetClass(a: readonly number[], b: readonly number[]): boolean {
  return primeForm(a).string === primeForm(b).string;
}
