// SIMON-MATHS-CREATIVE-SUPPORT-003 tests: bounded linear quantiles/percentiles.
// Oracles: hand-computed type-7 interpolation, agreement with summarize()'s
// median/Q1/Q3, single-value endpoints, probability-order preservation and
// explicit refusal bounds.
import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_PERCENTILES,
  STATS_LIMITS,
  percentiles,
  quantile,
  summarize,
} from "../src/baby/maths/stats.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean => e instanceof DataBoundaryError && e.code === code;

test("Q1: quantile matches type-7 interpolation and summarize quartiles", () => {
  const values = [5, 1, 4, 2, 3];
  assert.equal(quantile(values, 0), 1);
  assert.equal(quantile(values, 0.25), 2);
  assert.equal(quantile(values, 0.5), 3);
  assert.equal(quantile(values, 0.75), 4);
  assert.equal(quantile(values, 1), 5);
  assert.ok(Math.abs(quantile(values, 0.99) - 4.96) <= 1e-12);

  const s = summarize(values);
  assert.equal(quantile(values, 0.25), s.q1);
  assert.equal(quantile(values, 0.5), s.median);
  assert.equal(quantile(values, 0.75), s.q3);

  // Even length and interpolated quartile match summarize.
  const even = [10, 2, 3, 1];
  assert.equal(quantile(even, 0.25), summarize(even).q1);
  assert.equal(quantile(even, 0.5), summarize(even).median);
  assert.equal(quantile(even, 0.75), summarize(even).q3);
  assert.equal(quantile([7], 0.99), 7);
});

test("Q2: percentiles computes simultaneous ordered probabilities with defaults", () => {
  const r = percentiles([5, 1, 4, 2, 3]);
  assert.equal(r.kind, "baby.maths.percentiles");
  assert.equal(r.count, 5);
  assert.deepEqual(r.probabilities, [...DEFAULT_PERCENTILES]);
  assert.deepEqual(r.probabilities, [0.5, 0.9, 0.95, 0.99]);
  assert.ok(Math.abs(r.values[0]! - 3) <= 1e-12);
  assert.ok(Math.abs(r.values[1]! - 4.6) <= 1e-12);
  assert.ok(Math.abs(r.values[2]! - 4.8) <= 1e-12);
  assert.ok(Math.abs(r.values[3]! - 4.96) <= 1e-12);
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.probabilities) && Object.isFrozen(r.values));
  assert.deepEqual(JSON.parse(JSON.stringify(r)), r);

  // Requested order and duplicate probabilities are preserved.
  const custom = percentiles([5, 1, 4, 2, 3], [0.99, 0, 0.5, 1, 0.5]);
  assert.deepEqual(custom.probabilities, [0.99, 0, 0.5, 1, 0.5]);
  assert.ok(Math.abs(custom.values[0]! - 4.96) <= 1e-12);
  assert.equal(custom.values[1], 1);
  assert.equal(custom.values[2], 3);
  assert.equal(custom.values[3], 5);
  assert.equal(custom.values[4], 3);

  // A realistic timing distribution: P99 on 1000 samples is the 99th linear position.
  const timings = Array.from({ length: 1000 }, (_, i) => ((i * 37) % 1000) / 100);
  const sorted = [...timings].sort((a, b) => a - b);
  const j = 0.99 * 999;
  const lo = Math.floor(j);
  const hi = Math.min(lo + 1, 999);
  const wantP99 = sorted[lo]! + (j - lo) * (sorted[hi]! - sorted[lo]!);
  assert.ok(Math.abs(quantile(timings, 0.99) - wantP99) <= 1e-12);
  assert.ok(Math.abs(percentiles(timings, [0.99]).values[0]! - wantP99) <= 1e-12);
});

test("Q3: quantile and percentiles refusals and bounds", () => {
  assert.throws(() => quantile([], 0.5), throwsCode("BAD_INPUT"));
  assert.throws(() => quantile([1, Number.NaN], 0.5), throwsCode("NON_FINITE"));
  assert.throws(() => quantile([1, 2], Number.NaN), throwsCode("NON_FINITE"));
  assert.throws(() => quantile([1, 2], -0.01), throwsCode("RANGE"));
  assert.throws(() => quantile([1, 2], 1.01), throwsCode("RANGE"));
  assert.throws(() => quantile(new Array(STATS_LIMITS.maxValues + 1).fill(0), 0.5), throwsCode("SIZE_LIMIT"));
  assert.equal(quantile(new Array(STATS_LIMITS.maxValues).fill(1), 0.5), 1);

  assert.throws(() => percentiles([1, 2], []), throwsCode("BAD_INPUT"));
  assert.throws(() => percentiles([1, 2], [0.5, Number.NaN]), throwsCode("NON_FINITE"));
  assert.throws(() => percentiles([1, 2], [-0.01]), throwsCode("RANGE"));
  assert.throws(() => percentiles([1, 2], [1.01]), throwsCode("RANGE"));
  assert.throws(
    () => percentiles([1, 2], new Array(STATS_LIMITS.maxProbabilities + 1).fill(0.5)),
    throwsCode("SIZE_LIMIT")
  );
  assert.throws(() => percentiles([], [0.5]), throwsCode("BAD_INPUT"));
  assert.throws(() => percentiles([1, Number.POSITIVE_INFINITY], [0.5]), throwsCode("NON_FINITE"));
});
