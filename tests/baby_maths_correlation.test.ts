// SIMON-MATHS-CREATIVE-SUPPORT-003 tests: bounded correlation and uncertainty.
// Oracles: a separate naive Pearson calculation in this file, hand-computed
// centred autocorrelations, and published Student-t critical values (including
// the exact Cauchy df=1 closed form). Also asserts refusals, bounds, freeze
// and JSON round trips.
import test from "node:test";
import assert from "node:assert/strict";

import {
  CORRELATION_LIMITS,
  pearsonCorrelation,
  autocorrelation,
  meanConfidenceInterval,
} from "../src/baby/maths/correlation.js";
import { sampleUniform } from "../src/baby/maths/stats.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean => e instanceof DataBoundaryError && e.code === code;
const close = (a: number, b: number, tol = 1e-12): boolean => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));

function naivePearson(x: readonly number[], y: readonly number[]): number {
  const n = x.length;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += x[i]!;
    my += y[i]!;
  }
  mx /= n;
  my /= n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const a = x[i]! - mx;
    const b = y[i]! - my;
    sxx += a * a;
    syy += b * b;
    sxy += a * b;
  }
  return sxy / Math.sqrt(sxx * syy);
}

test("CR1: Pearson matches an independent naive oracle and exact +/-1 cases", () => {
  assert.equal(pearsonCorrelation([1, 2, 3], [2, 4, 6]).r, 1);
  assert.equal(pearsonCorrelation([1, 2, 3], [3, 2, 1]).r, -1);
  assert.equal(pearsonCorrelation([1, 2, 3], [2, 4, 6]).rSquared, 1);

  const x = [1, 2, 3, 4, 5];
  const y = [2, 4, 5, 4, 5];
  const p = pearsonCorrelation(x, y);
  const want = naivePearson(x, y);
  assert.ok(close(p.r, want), `r ${p.r} vs ${want}`);
  assert.ok(close(p.rSquared, want * want), "rSquared");
  assert.equal(p.kind, "baby.maths.pearson-correlation");
  assert.equal(p.precision, "approximate");
  assert.equal(p.n, 5);
  assert.ok(p.method.includes("Pearson"));

  // Positive affine transforms preserve r; swapping components negates it.
  const scaled = pearsonCorrelation(x.map((v) => 3 * v + 10), y.map((v) => 0.5 * v - 7));
  assert.ok(close(scaled.r, p.r), "affine invariance");
  const swapped = pearsonCorrelation(y, x);
  assert.ok(close(swapped.r, p.r), "symmetry");

  // Deterministic seeded streams agree with the naive oracle.
  const a = sampleUniform(101, 128, -3, 5).values;
  const b = sampleUniform(202, 128, -1, 9).values;
  assert.ok(close(pearsonCorrelation(a, b).r, naivePearson(a, b), 1e-11));
});

test("CR2: Pearson refusals, bounds, freeze and JSON round trip", () => {
  assert.throws(() => pearsonCorrelation([1, 1, 1], [1, 2, 3]), throwsCode("RANGE"));
  assert.throws(() => pearsonCorrelation([1, 2, 3], [4, 4, 4]), throwsCode("RANGE"));
  assert.throws(() => pearsonCorrelation([1, 2], [1, 2, 3]), throwsCode("BAD_DIM"));
  assert.throws(() => pearsonCorrelation([1], [1]), throwsCode("BAD_INPUT"));
  assert.throws(() => pearsonCorrelation([1, Number.NaN], [1, 2]), throwsCode("NON_FINITE"));
  assert.throws(() => pearsonCorrelation([1, 2], [1, Number.POSITIVE_INFINITY]), throwsCode("NON_FINITE"));
  assert.throws(
    () => pearsonCorrelation(new Array(CORRELATION_LIMITS.maxSamples + 1).fill(0), new Array(CORRELATION_LIMITS.maxSamples + 1).fill(0)),
    throwsCode("SIZE_LIMIT")
  );
  const p = pearsonCorrelation([1, 2, 4], [2, 3, 5]);
  assert.ok(Object.isFrozen(p));
  assert.deepEqual(JSON.parse(JSON.stringify(p)), p);
});

test("CR3: autocorrelation hand-computed oracle and conventions", () => {
  // x = [1,2,3,4], mean 2.5, d = [-1.5,-0.5,0.5,1.5], energy = 5.
  // lag 1: (-1.5)(-0.5)+(-0.5)(0.5)+(0.5)(1.5) = 1.25 -> 0.25
  // lag 2: (-1.5)(0.5)+(-0.5)(1.5) = -1.5 -> -0.3
  // lag 3: (-1.5)(1.5) = -2.25 -> -0.45
  const a = autocorrelation([1, 2, 3, 4], 3);
  assert.equal(a.kind, "baby.maths.autocorrelation");
  assert.deepEqual(a.lags, [0, 1, 2, 3]);
  assert.equal(a.values[0], 1);
  assert.ok(close(a.values[1]!, 0.25));
  assert.ok(close(a.values[2]!, -0.3));
  assert.ok(close(a.values[3]!, -0.45));
  assert.equal(a.values.length, 4);
  assert.ok(a.method.includes("n-1-k"));
  assert.ok(a.note.includes("not a simultaneous test") || a.note.includes("not a simultaneous"));

  // Positive scaling/translation do not change rho.
  const scaled = autocorrelation([10, 12, 14, 16], 3);
  for (let k = 0; k <= 3; k++) assert.ok(close(scaled.values[k]!, a.values[k]!), `lag ${k}`);

  // Constant series has no defined autocorrelation.
  assert.throws(() => autocorrelation([2, 2, 2, 2], 1), throwsCode("RANGE"));
  // Bounds and validation.
  assert.throws(() => autocorrelation([1, 2, 3], 0), throwsCode("BAD_COUNT"));
  assert.throws(() => autocorrelation([1, 2, 3], 3), throwsCode("BAD_COUNT"));
  assert.throws(() => autocorrelation([1, 2, 3], 1.5), throwsCode("BAD_COUNT"));
  assert.throws(() => autocorrelation([1, Number.NaN, 3], 1), throwsCode("NON_FINITE"));
  assert.throws(
    () => autocorrelation(new Array(CORRELATION_LIMITS.maxSamples + 1).fill(1), 1),
    throwsCode("SIZE_LIMIT")
  );
  assert.throws(() => autocorrelation(new Array(2050).fill(0).map((_, i) => i), CORRELATION_LIMITS.maxLag + 1), throwsCode("BAD_COUNT"));

  // At the maximum sample/lag ceiling the sequence stays finite and rho[0]=1.
  const max = autocorrelation(sampleUniform(7, CORRELATION_LIMITS.maxSamples, -1, 1).values, CORRELATION_LIMITS.maxLag);
  assert.equal(max.values.length, CORRELATION_LIMITS.maxLag + 1);
  assert.equal(max.values[0], 1);
  for (const v of max.values) assert.ok(Number.isFinite(v) && v >= -1 && v <= 1);
  assert.ok(Object.isFrozen(max) && Object.isFrozen(max.values) && Object.isFrozen(max.lags));
  assert.deepEqual(JSON.parse(JSON.stringify(max)), max);
});

test("CR4: Student-t mean confidence interval against published critical values", () => {
  // [1,2,3,4,5]: mean 3, sample variance 2.5 (sd sqrt(2.5)), n 5, df 4.
  const r = meanConfidenceInterval([1, 2, 3, 4, 5], 0.95);
  const t4 = 2.7764451051977987; // two-sided 95%, df=4
  assert.equal(r.kind, "baby.maths.mean-confidence-interval");
  assert.equal(r.n, 5);
  assert.equal(r.degreesOfFreedom, 4);
  assert.equal(r.mean, 3);
  assert.ok(close(r.stdDev, Math.sqrt(2.5)));
  assert.ok(close(r.standardError, Math.sqrt(2.5) / Math.sqrt(5)));
  assert.ok(Math.abs(r.criticalT - t4) <= 1e-9, `t_4 ${r.criticalT} vs ${t4}`);
  const margin = t4 * Math.sqrt(2.5 / 5);
  assert.ok(Math.abs(r.margin - margin) <= 1e-9);
  assert.ok(Math.abs(r.low - (3 - margin)) <= 1e-9);
  assert.ok(Math.abs(r.high - (3 + margin)) <= 1e-9);

  // Published two-sided 95% critical values across df.
  const cases: readonly (readonly [number, number])[] = [
    [1, 12.706204736174698],
    [2, 4.302652729911275],
    [10, 2.2281388519649385],
    [30, 2.0422724563012373],
    [100, 1.9839715185235514],
  ];
  for (const [df, want] of cases) {
    const data = Array.from({ length: df + 1 }, (_, i) => i + 1);
    const got = meanConfidenceInterval(data, 0.95).criticalT;
    assert.ok(Math.abs(got - want) <= 2e-9, `df ${df}: ${got} vs ${want}`);
  }

  // df=1 is Cauchy: exact two-sided quantile tan(pi*confidence/2).
  const cauchy = Math.tan((Math.PI * 0.95) / 2);
  const two = meanConfidenceInterval([1, 3], 0.95);
  assert.ok(Math.abs(two.criticalT - cauchy) <= 1e-9, `Cauchy ${two.criticalT} vs ${cauchy}`);
  assert.equal(two.mean, 2);
  assert.ok(close(two.standardError, 1));
  assert.ok(Math.abs(two.margin - cauchy) <= 1e-9);
  assert.ok(Math.abs(two.low - (2 - cauchy)) <= 1e-9);
  assert.ok(Math.abs(two.high - (2 + cauchy)) <= 1e-9);

  // Higher confidence strictly widens the interval.
  const r90 = meanConfidenceInterval([1, 2, 3, 4, 5], 0.9);
  const r99 = meanConfidenceInterval([1, 2, 3, 4, 5], 0.99);
  assert.ok(r90.margin < r.margin && r.margin < r99.margin);
  assert.ok(r90.criticalT < r.criticalT && r.criticalT < r99.criticalT);

  // Zero sample variance is a degenerate but honest zero-width interval.
  const flat = meanConfidenceInterval([5, 5, 5], 0.95);
  assert.equal(flat.stdDev, 0);
  assert.equal(flat.margin, 0);
  assert.equal(flat.low, 5);
  assert.equal(flat.high, 5);

  assert.ok(Object.isFrozen(r));
  assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
});

test("CR5: confidence interval refusals", () => {
  assert.throws(() => meanConfidenceInterval([1], 0.95), throwsCode("BAD_COUNT"));
  assert.throws(() => meanConfidenceInterval([], 0.95), throwsCode("BAD_INPUT"));
  assert.throws(() => meanConfidenceInterval([1, Number.NaN], 0.95), throwsCode("NON_FINITE"));
  assert.throws(() => meanConfidenceInterval([1, 2, 3], 0.49), throwsCode("RANGE"));
  assert.throws(() => meanConfidenceInterval([1, 2, 3], 1), throwsCode("RANGE"));
  assert.throws(() => meanConfidenceInterval([1, 2, 3], 0.9999995), throwsCode("RANGE"));
  assert.throws(() => meanConfidenceInterval([1, 2, 3], Number.NaN), throwsCode("RANGE"));
  assert.throws(() => meanConfidenceInterval([1, 2, 3], Number.POSITIVE_INFINITY), throwsCode("RANGE"));
});
