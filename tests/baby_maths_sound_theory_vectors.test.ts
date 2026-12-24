// SIMON-MATHS-CREATIVE-SUPPORT-003: checks the Sound theory oracle artifact.
// The artifact is consumed by Baby Sound's own theory tests; this test binds it
// to the agreed conventions and independently checks tuning, matrix, voice-
// leading and set-equivalence/ICV invariants without shipping a theory system.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const fixture = JSON.parse(
  readFileSync(new URL("../../examples/baby/maths/sound-theory-vectors.v1.json", import.meta.url), "utf8")
) as {
  kind: string;
  tuning: {
    ratioToCents: { ratio: number; cents: number }[];
    centsToRatio: { cents: number; ratio: number }[];
  };
  pitchClassSets: { input: number[]; primeForm: number[]; intervalClassVector: number[] }[];
  twelveTone: {
    normalisedRowP0: number[];
    I0: number[];
    P5: number[];
    I5: number[];
    R0: number[];
    RI0: number[];
    matrix: number[][];
  };
  voiceLeading: { from: number[]; to: number[]; l1PitchClass: number; hamming: number }[];
};

const mod12 = (x: number): number => ((x % 12) + 12) % 12;
const close = (a: number, b: number, tol: number): boolean => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
const uniqueSorted = (a: readonly number[]): number[] => [...new Set(a.map(mod12))].sort((x, y) => x - y);

function icv(pcs: readonly number[]): number[] {
  const s = uniqueSorted(pcs);
  const v = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < s.length; i++) {
    for (let j = i + 1; j < s.length; j++) {
      const d = Math.abs(s[i]! - s[j]!);
      const ic = Math.min(mod12(d), 12 - mod12(d));
      v[ic - 1]!++;
    }
  }
  return v;
}

function tOrIEquivalent(input: readonly number[], target: readonly number[]): boolean {
  const want = uniqueSorted(target);
  const src = uniqueSorted(input);
  for (let t = 0; t < 12; t++) {
    const transposed = uniqueSorted(src.map((x) => x + t));
    const inverted = uniqueSorted(src.map((x) => -x + t));
    if (JSON.stringify(transposed) === JSON.stringify(want)) return true;
    if (JSON.stringify(inverted) === JSON.stringify(want)) return true;
  }
  return false;
}

function permutations(a: readonly number[]): number[][] {
  if (a.length <= 1) return [[...a]];
  const out: number[][] = [];
  for (let i = 0; i < a.length; i++) {
    for (const rest of permutations([...a.slice(0, i), ...a.slice(i + 1)])) out.push([a[i]!, ...rest]);
  }
  return out;
}

test("TV1: tuning vectors obey the ratio/cents definition", () => {
  assert.equal(fixture.kind, "baby.maths.sound-theory-vectors.v1");
  for (const row of fixture.tuning.ratioToCents) {
    const got = 1200 * Math.log2(row.ratio);
    assert.ok(Math.abs(got - row.cents) <= 1e-9, `ratio ${row.ratio}: ${got} vs ${row.cents}`);
    assert.ok(close(2 ** (row.cents / 1200), row.ratio, 1e-12));
  }
  for (const row of fixture.tuning.centsToRatio) {
    const got = 2 ** (row.cents / 1200);
    assert.ok(close(got, row.ratio, 1e-12), `cents ${row.cents}: ${got} vs ${row.ratio}`);
    assert.ok(Math.abs(1200 * Math.log2(row.ratio) - row.cents) <= 1e-9);
  }
});

test("TV2: pitch-class fixtures are T/I-equivalent to their prime form with the declared ICV", () => {
  for (const row of fixture.pitchClassSets) {
    assert.ok(tOrIEquivalent(row.input, row.primeForm), `input ${row.input} not T/I-equivalent to ${row.primeForm}`);
    assert.deepEqual(uniqueSorted(row.primeForm), row.primeForm, "prime form sorted and unique");
    assert.equal(row.primeForm[0], 0, "prime form starts at 0");
    assert.equal(new Set(row.input.map(mod12)).size, row.input.length, "unordered set has no duplicates");
    const got = icv(row.input);
    assert.deepEqual(got, row.intervalClassVector, `ICV ${row.input}`);
    assert.equal(got.reduce((a, b) => a + b, 0), (row.input.length * (row.input.length - 1)) / 2);
    assert.deepEqual(icv(row.primeForm), row.intervalClassVector, "ICV is T/I invariant");
  }
});

test("TV3: twelve-tone fixture matrix follows M[r][c]=(P0[c]-P0[r]) mod 12", () => {
  const tt = fixture.twelveTone;
  const p0 = tt.normalisedRowP0;
  assert.equal(p0.length, 12);
  assert.equal(new Set(p0).size, 12);
  assert.equal(p0[0], 0);
  assert.deepEqual(tt.I0, p0.map((x) => mod12(-x)));
  assert.deepEqual(tt.P5, p0.map((x) => mod12(x + 5)));
  assert.deepEqual(tt.I5, p0.map((x) => mod12(5 - x)));
  assert.deepEqual(tt.R0, [...p0].reverse());
  assert.deepEqual(tt.RI0, p0.map((x) => mod12(-x)).reverse());
  assert.equal(tt.matrix.length, 12);
  for (let r = 0; r < 12; r++) {
    assert.equal(tt.matrix[r]!.length, 12);
    for (let c = 0; c < 12; c++) {
      assert.equal(tt.matrix[r]![c], mod12(p0[c]! - p0[r]!), `M[${r}][${c}]`);
    }
  }
  assert.deepEqual(tt.matrix[0], p0, "top row = P0");
  assert.deepEqual(tt.matrix.map((row) => row[0]), tt.I0, "left column = I0");
  assert.equal(tt.matrix[2]![5], 7);
  assert.equal(tt.matrix[5]![2], 5);
  assert.equal(tt.matrix[11]![11], 0);
  // Every row and column is a permutation of 0..11 and starts with its label.
  for (let r = 0; r < 12; r++) {
    assert.equal(new Set(tt.matrix[r]).size, 12);
    assert.deepEqual(tt.matrix[r]!, p0.map((x) => mod12(x + tt.matrix[r]![0]!)));
    const col = tt.matrix.map((row) => row[r]!);
    assert.equal(new Set(col).size, 12);
    assert.deepEqual(col, p0.map((x) => mod12(tt.matrix[0]![r]! - x)));
  }
});

test("TV4: voice-leading fixture costs match brute-force assignments", () => {
  const circ = (a: number, b: number): number => {
    const d = Math.abs(a - b);
    return Math.min(d, 12 - d);
  };
  for (const row of fixture.voiceLeading) {
    assert.equal(row.from.length, row.to.length);
    let minL1 = Infinity;
    let minHam = Infinity;
    for (const perm of permutations(row.to)) {
      let l1 = 0;
      let ham = 0;
      for (let i = 0; i < row.from.length; i++) {
        l1 += circ(row.from[i]!, perm[i]!);
        ham += row.from[i] === perm[i] ? 0 : 1;
      }
      minL1 = Math.min(minL1, l1);
      minHam = Math.min(minHam, ham);
    }
    assert.equal(row.l1PitchClass, minL1, `L1 ${row.from}->${row.to}`);
    assert.equal(row.hamming, minHam, `Hamming ${row.from}->${row.to}`);
  }
});
