// SIMON-BABY-MATHS-001 tests: descriptive statistics and seeded distributions.
// Oracles: hand-computed summaries, an INDEPENDENT re-implementation of the
// Mulberry32 stream in this file (bitwise bitwise comparison against the
// module's std.rand-backed stream), analytic quartiles, and moment checks for
// the normal sampler (mean/stdDev/fraction-within-sigma).
import test from "node:test";
import assert from "node:assert/strict";

import {
  STATS_LIMITS,
  summarize,
  sampleUniform,
  sampleNormal,
  histogram,
} from "../src/baby/maths/stats.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean => e instanceof DataBoundaryError && e.code === code;

test("B1: known small dataset summary (hand-computed oracle)", () => {
  const s = summarize([1, 2, 3, 4, 5]);
  assert.equal(s.kind, "baby.maths.summary");
  assert.equal(s.count, 5);
  assert.equal(s.min, 1);
  assert.equal(s.max, 5);
  assert.equal(s.mean, 3);
  assert.equal(s.median, 3);
  assert.equal(s.variance, 2.5);
  assert.equal(s.stdDev, Math.sqrt(2.5));
  assert.equal(s.q1, 2);
  assert.equal(s.q3, 4);
  assert.equal(s.method.includes("sum_compensated"), true);
  // unsorted input must not matter
  const s2 = summarize([5, 1, 4, 2, 3]);
  assert.deepEqual(s2, s);
});

test("B2: catastrophic cancellation is survived by the compensated mean", () => {
  // naive sequential summation loses the small addends to rounding at 1e16
  const vals = [1e16, 1, 1];
  const s = summarize(vals);
  const naiveMean = vals.reduce((a, b) => a + b, 0) / vals.length;
  // compensated: exact sum 1e16 + 2 is representable, mean = (1e16+2)/3
  assert.ok(Math.abs(s.mean * 3 - (1e16 + 2)) <= 3, `compensated mean: ${s.mean}`);
  assert.ok(Math.abs(naiveMean * 3 - (1e16 + 2)) >= 1, "naive mean genuinely fails (adversarial case bites)");
  // and the demo is honest: 1e16 - 1e16 + accumulating ones
  const mixed = summarize([1e16, 1, -1e16, 1, 1, 1]);
  // four surviving ones over six values -> mean = 2/3
  assert.ok(Math.abs(mixed.mean - 2 / 3) <= 1e-13, `mixed mean: ${mixed.mean}`);
});

test("B3: even-length median and linear-interpolation quartiles", () => {
  const s = summarize([1, 2, 3, 10]);
  assert.equal(s.median, 2.5);
  const s9 = summarize([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(s9.median, 5);
  assert.equal(s9.q1, 3); // j = 0.25 * 8 = 2 exactly
  assert.equal(s9.q3, 7);
  const s4 = summarize([1, 2, 3, 4]);
  assert.ok(Math.abs(s4.q1 - 1.75) <= 1e-15, `q1: ${s4.q1}`); // j = 0.75 -> 1 + 0.75
  // single value: variance is defined as 0
  assert.deepEqual(summarize([42]), {
    kind: "baby.maths.summary",
    count: 1, min: 42, max: 42, mean: 42, median: 42,
    variance: 0, stdDev: 0, q1: 42, q3: 42,
    method: s4.method,
  });
});

test("B4: summarize refusals: empty, non-finite, oversized", () => {
  assert.throws(() => summarize([]), throwsCode("BAD_INPUT"));
  assert.throws(() => summarize([1, Number.NaN]), throwsCode("NON_FINITE"));
  assert.throws(() => summarize([1, Number.POSITIVE_INFINITY]), throwsCode("NON_FINITE"));
  assert.throws(() => summarize(new Array(STATS_LIMITS.maxValues + 1).fill(0)), throwsCode("SIZE_LIMIT"));
  // at exactly the cap the summary must succeed (boundary is inclusive)
  const cap = summarize(new Array(STATS_LIMITS.maxValues).fill(0));
  assert.equal(cap.count, STATS_LIMITS.maxValues);
  assert.equal(cap.mean, 0);
});

test("B5: sampleUniform determinism and independent bitwise oracle", () => {
  // oracle: recompute Mulberry32 from the published spec, first 8 values seed 42
  let s = 42;
  const oracle: number[] = [];
  for (let k = 0; k < 8; k++) {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    oracle.push(((t ^ (t >>> 14)) >>> 0) / 4294967296);
  }
  const u = sampleUniform(42, 8);
  assert.equal(u.kind, "baby.maths.sampled");
  assert.equal(u.distribution, "uniform");
  assert.equal(u.method.includes("rand.next"), true);
  assert.deepEqual(u.values, oracle); // bitwise identical
  // replay is bitwise identical
  assert.deepEqual(sampleUniform(42, 8), u);
  // different seeds differ
  assert.notDeepEqual(sampleUniform(43, 8), u);
  // scaled range mapping: [10, 20) -> lo + 10*u_k
  const scaled = sampleUniform(42, 8, 10, 20);
  for (let k = 0; k < 8; k++) {
    assert.ok(Math.abs(scaled.values[k]! - (10 + 10 * oracle[k]!)) <= 1e-12);
  }
  // shift-only range identical span behaviour; constant range allowed
  const c = sampleUniform(7, 4, 3.5, 3.5);
  assert.deepEqual(c.values, [3.5, 3.5, 3.5, 3.5]);
  // refusals
  assert.throws(() => sampleUniform(1.5, 4), throwsCode("BAD_SEED"));
  assert.throws(() => sampleUniform(-1 >>> 0, 0), throwsCode("BAD_COUNT"));
  assert.throws(() => sampleUniform(1, 0), throwsCode("BAD_COUNT"));
  assert.throws(() => sampleUniform(1, STATS_LIMITS.maxSamplePoints + 1), throwsCode("BAD_COUNT"));
  assert.throws(() => sampleUniform(1, 4, 5, 1), throwsCode("BAD_RANGE"));
});

test("B6: sampleNormal: determinism, moments, and refusals", () => {
  const n = 4096;
  const a = sampleNormal(123, n);
  const b = sampleNormal(123, n);
  assert.deepEqual(a, b); // deterministic replay
  assert.equal(a.distribution, "normal");
  assert.equal(a.values.length, n);
  const s = summarize(a.values);
  // deterministic moment windows (checked against measured stream; std err of mean ~ 1/64)
  assert.ok(Math.abs(s.mean) <= 0.05, `normal mean: ${s.mean}`);
  assert.ok(Math.abs(s.stdDev - 1) <= 0.07, `normal stdDev: ${s.stdDev}`);
  // 68-95-99.7 heuristic: fraction within 1 sigma must be near 0.6827 for healthy N(0,1)
  let within1 = 0;
  for (const v of a.values) if (Math.abs(v) <= 1) within1++;
  const frac = within1 / n;
  assert.ok(frac > 0.62 && frac < 0.74, `fraction within 1 sigma: ${frac}`);
  // scaled/shifted distribution maps through mu/sigma linearly
  const m = sampleNormal(123, n, 10, 2);
  const s2 = summarize(m.values);
  assert.ok(Math.abs(s2.mean - 10) <= 0.12, `mu shift: ${s2.mean}`);
  assert.ok(Math.abs(s2.stdDev - 2) <= 0.15, `sigma scale: ${s2.stdDev}`);
  // sigma = 0: constant stream at mu (Box-Muller never divides by sigma)
  const c = sampleNormal(5, 16, 7, 0);
  assert.deepEqual(c.values, new Array(16).fill(7));
  // refusals
  assert.throws(() => sampleNormal(123, n, 0, -0.1), throwsCode("BAD_SIGMA"));
  assert.throws(() => sampleNormal(Number.NaN, 8), throwsCode("BAD_SEED"));
  assert.throws(() => sampleNormal(123, 0), throwsCode("BAD_COUNT"));
  // odd n works (pair loop must not overshoot)
  const odd = sampleNormal(3, 101);
  assert.equal(odd.values.length, 101);
});

test("B7: histogram partition, out-of-range accounting, refusals", () => {
  const h = histogram([1, 2, 3, 4], 4, 1, 4);
  assert.equal(h.kind, "baby.maths.histogram");
  assert.deepEqual(h.counts, [1, 1, 1, 1]); // hi land in the last bin
  assert.equal(h.under, 0);
  assert.equal(h.over, 0);
  const h2 = histogram([-1, 0.5, 5, 2.5, 1.5], 2, 0, 3);
  assert.deepEqual(h2.counts, [1, 2]); // 0.5 -> bin 0; 2.5 -> bin 1 (1.67); 1.5 -> bin 1
  assert.equal(h2.under, 1);
  assert.equal(h2.over, 1);
  assert.throws(() => histogram([1], 0, 0, 1), throwsCode("BAD_BINS"));
  assert.throws(() => histogram([1], STATS_LIMITS.maxBins + 1, 0, 1), throwsCode("BAD_BINS"));
  assert.throws(() => histogram([1], 4, 1, 0), throwsCode("BAD_RANGE"));
  assert.throws(() => histogram([Number.NaN], 4, 0, 1), throwsCode("NON_FINITE"));
  // frozen + JSON round trip
  assert.ok(Object.isFrozen(h.counts));
  assert.deepEqual(JSON.parse(JSON.stringify(h)), h);
});
