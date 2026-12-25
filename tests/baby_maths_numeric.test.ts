// SIMON-TERRABAT-MATHS-NUMERIC tests: numeric edge-case regressions in the
// canonical maths engines, exercised through genuine SIMON check/plan.
// TerraBat reported two silent correctness failures:
//   N1: maths.poisson_disc_sample with w=h=1e-200, r=5e-201 accepted 100
//       points violating separation (min pairwise distance observed 3.84e-203)
//       because r2 = minDistance² underflows to 0 and the squared comparison
//       becomes a no-op — pairwise hypot regression below;
//   N2: maths.histogram over values [-1e308, 0, 8e307, 1e308] with lo/hi =
//       ±1e308 lost an observation (counts [2,0,0,1] = 3 of 4) because span
//       hi - lo overflows to Infinity and the bin index becomes NaN —
//       total-counts conservation regression below.
// Also asserts normal behavior and meter accounting are preserved.
import test from "node:test";
import assert from "node:assert/strict";

import { check } from "../src/core/checker.js";
import { plan } from "../src/core/eval.js";
import { REFERENCE_MANIFEST } from "../src/host/reference-capabilities.js";
import { BABY_MATHS_LIBRARY } from "../src/baby/maths/callables.js";
import { histogram } from "../src/baby/maths/stats.js";
import { samplePoissonDisc2D } from "../src/baby/maths/poisson.js";

const checkPlan = (source: string, payload: unknown) => {
  const checked = check(source, { manifest: REFERENCE_MANIFEST, libraries: [BABY_MATHS_LIBRARY] });
  assert.equal(checked.status, "valid", "numeric regression source must type-check");
  return plan(checked, "go", payload, null);
};

// (helper removed: tests exercise the SIMON surface via checkPlan only)

const POISSON_SOURCE = `on go(e: { w: num, r: num }) -> { state: { points: list<{ x: num, y: num }>, accepted: num, attempts: num, exhausted: bool }, actions: list<action> } {
  let out = maths.poisson_disc_sample(e.w, e.w, e.r, 1, 100, 5000, false)
  { state: { points: out.points, accepted: out.accepted, attempts: out.attempts, exhausted: out.exhausted }, actions: [] }
}`;

const HISTOGRAM_SOURCE = `on go(e: { values: list<num> }) -> { state: { counts: list<num>, under: num, over: num }, actions: list<action> } {
  let out = maths.stats_histogram(e.values, 4, -1e308, 1e308)
  { state: { counts: out.counts, under: out.under, over: out.over }, actions: [] }
}`;

interface PoissonState {
  points: { x: number; y: number }[];
  accepted: number;
  attempts: number;
  exhausted: boolean;
}

function assertSeparation(points: { x: number; y: number }[], minDistance: number, label: string): void {
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const d = Math.hypot(points[i]!.x - points[j]!.x, points[i]!.y - points[j]!.y);
      assert.ok(
        d >= minDistance * (1 - 1e-12),
        `${label}: pair (${i}, ${j}) distance ${d} < minDistance ${minDistance}`
      );
    }
  }
}

test("N1: poisson separation holds at underflow scale (pairwise hypot regression)", () => {
  const planned = checkPlan(POISSON_SOURCE, { w: 1e-200, r: 5e-201 });
  assert.equal(planned.ok, true, `plan must succeed: ${JSON.stringify((planned as { error?: unknown }).error ?? {})}`);
  const state = (planned as { state: PoissonState }).state;

  assert.ok(state.accepted >= 1, "the first point is always accepted");
  assert.ok(state.accepted < 100, `separation must bound the packing (pre-fix bug accepted 100, got ${state.accepted})`);
  assert.equal(state.accepted, state.points.length, "accepted count must match the point list");
  assertSeparation(state.points, 5e-201, "extreme scale");

  // The wrapper agrees exactly with the direct engine call.
  const direct = samplePoissonDisc2D({
    width: 1e-200,
    height: 1e-200,
    minDistance: 5e-201,
    seed: 1,
    maxPoints: 100,
    maxAttempts: 5000,
    toroidal: false,
  });
  assert.equal(state.accepted, direct.accepted, "plan and direct engine must agree");
});

test("N2: histogram conserves every observation under span overflow", () => {
  const planned = checkPlan(HISTOGRAM_SOURCE, { values: [-1e308, 0, 8e307, 1e308] });
  assert.equal(planned.ok, true, `plan must succeed: ${JSON.stringify((planned as { error?: unknown }).error ?? {})}`);
  const state = (planned as { state: { counts: number[]; under: number; over: number } }).state;

  const total = state.counts.reduce((a, b) => a + b, 0) + state.under + state.over;
  assert.equal(total, 4, `total counts must conserve all 4 observations (got ${total})`);
  assert.deepEqual(state.counts, [1, 0, 1, 2], "scale-safe binning: -1e308->bin0, 0->bin2, 8e307->bin3, 1e308->bin3");
  assert.equal(state.under, 0, "all observations are inside [lo, hi]");
  assert.equal(state.over, 0, "all observations are inside [lo, hi]");
});

test("N3: meter accounting is preserved through the fixed paths", () => {
  // Poisson precharge at these inputs: 32 + 4*9 cells + 24*100 points + 2*5000 attempts.
  const p = checkPlan(POISSON_SOURCE, { w: 1e-200, r: 5e-201 }) as { ok: boolean; metrics: { fuelUsed: number } };
  assert.ok(p.metrics.fuelUsed >= 32 + 4 * 9 + 24 * 100 + 2 * 5000, `poisson metering floor missing: ${p.metrics.fuelUsed}`);

  // Histogram precharge: 16 + 4*4 values + 4*4 bins.
  const h = checkPlan(HISTOGRAM_SOURCE, { values: [-1e308, 0, 8e307, 1e308] }) as { ok: boolean; metrics: { fuelUsed: number } };
  assert.ok(h.metrics.fuelUsed >= 16 + 4 * 4 + 4 * 4, `histogram metering floor missing: ${h.metrics.fuelUsed}`);
});

test("N4: normal-scale behavior is preserved (plan + direct agreement, determinism)", () => {
  const source = `on go(e: { w: num, r: num }) -> { state: { points: list<{ x: num, y: num }>, accepted: num, attempts: num, exhausted: bool }, actions: list<action> } {
  let out = maths.poisson_disc_sample(e.w, e.w, e.r, 7, 64, 20000, false)
  { state: { points: out.points, accepted: out.accepted, attempts: out.attempts, exhausted: out.exhausted }, actions: [] }
}`;
  const payload = { w: 64, r: 8 };
  const a = checkPlan(source, payload) as { ok: boolean; state: PoissonState };
  const b = checkPlan(source, payload) as { ok: boolean; state: PoissonState };
  assert.equal(a.ok, true);
  assert.deepEqual(a.state, b.state, "same seed and inputs must replay bit-identically");
  assert.ok(a.state.accepted > 5, `normal packing must stay dense (got ${a.state.accepted})`);
  assertSeparation(a.state.points, 8, "normal scale");

  const direct = samplePoissonDisc2D({ width: 64, height: 64, minDistance: 8, seed: 7, maxPoints: 64, maxAttempts: 20000, toroidal: false });
  assert.equal(a.state.accepted, direct.accepted, "plan and direct engine must agree");

  // Normal histogram path unchanged: 1..4 into 2 bins over [1, 4].
  const h = histogram([1, 2, 3, 4], 2, 1, 4);
  assert.deepEqual(h.counts, [2, 2], "normal binning must be unchanged");
  assert.equal(h.counts.reduce((x, y) => x + y, 0) + h.under + h.over, 4);
});

test("N5: histogram conservation holds across mixed extreme and normal inputs", () => {
  // Direct engine oracle: every observation is accounted for exactly once.
  const cases: [number[], number, number, number][] = [
    [[-1e308, 0, 8e307, 1e308], 4, -1e308, 1e308],
    [[-1e308, -1e308, 1e308, 1e308, 0], 3, -1e308, 1e308],
    [[1, 2, 3, 4, 5], 5, 0, 6],
    [[Number.MAX_VALUE, -Number.MAX_VALUE, 0], 2, -Number.MAX_VALUE, Number.MAX_VALUE],
    [[1e-320, 2e-320, 3e-320], 2, 0, 4e-320],
  ];
  for (const [values, bins, lo, hi] of cases) {
    const h = histogram(values, bins, lo, hi);
    const total = h.counts.reduce((a, b) => a + b, 0) + h.under + h.over;
    assert.equal(total, values.length, `conservation failed for ${JSON.stringify(values.map(String))}: ${total}/${values.length}`);
    assert.ok(h.counts.every((c) => Number.isInteger(c) && c >= 0), "bin counts must be non-negative integers");
  }
});
