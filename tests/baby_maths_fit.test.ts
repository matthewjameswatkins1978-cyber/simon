// SIMON-BABY-MATHS-001 tests: field-fit/1 qualification (Mathematics R6 port).
// Oracles: analytic rotated-ellipse targets (R5 fit2.mjs ellipsePoint), R6 fixture
// expectations (status / rms ceiling / tolerance class / param tolerance), static
// cost-bound ceilings, and deterministic canonical fingerprints.
import test from "node:test";
import assert from "node:assert/strict";

import {
  FIT_LIMITS,
  fitField,
  staticCostBound,
  canonical,
  fingerprint,
  type FieldFitSpec,
  type FieldFitResult,
} from "../src/baby/maths/fit.js";
import type { FieldNode } from "../src/baby/maths/field.js";

const node = (op: string, ...args: unknown[]): FieldNode => ({ op, args });

// ---- R5/R6 fixture family: augmented ellipse field --------------------------
// params [cx, cy, a, b, theta] ride as coordinates 2..6; totalDim = 7 (allowed by
// the fit-class maxInputDim override, never as a render field).
const ellipseField = (): FieldNode => {
  const dx = node("sub", node("coord", 0), node("coord", 2));
  const dy = node("sub", node("coord", 1), node("coord", 3));
  const xr = node("add", node("mul", node("cos", node("coord", 6)), dx), node("mul", node("sin", node("coord", 6)), dy));
  const yr = node("add", node("mul", node("neg", node("sin", node("coord", 6))), dx), node("mul", node("cos", node("coord", 6)), dy));
  const u = node("div", xr, node("coord", 4));
  const v = node("div", yr, node("coord", 5));
  return node("sub", node("add", node("mul", u, u), node("mul", v, v)), node("const", 1));
};

const ellipsePoint = (t: readonly number[], ang: number): readonly number[] => [
  t[0]! + t[2]! * Math.cos(ang) * Math.cos(t[4]!) - t[3]! * Math.sin(ang) * Math.sin(t[4]!),
  t[1]! + t[2]! * Math.cos(ang) * Math.sin(t[4]!) + t[3]! * Math.sin(ang) * Math.cos(t[4]!),
];

const splitmix = (seed: number): (() => number) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
    return ((z ^ (z >>> 15)) >>> 0) / 4294967296;
  };
};

const ellipseTruth = [0.2, -0.1, 1.1, 0.6, 0.5];
const ring = (n: number): readonly (readonly number[])[] =>
  Array.from({ length: n }, (_, i) => ellipsePoint(ellipseTruth, (i / n) * Math.PI * 2));

const ellipseSpec = (targets: readonly (readonly number[])[], budget?: { maxIterations?: number; maxDualPasses?: number }): FieldFitSpec =>
  ({ field: ellipseField(), pointDim: 2, paramDim: 5, targets, init: [0, 0, 0.8, 0.8, 0], ...(budget ? { budget } : {}) });

const assertParamClose = (params: readonly number[], truth: readonly number[], tol: number): void => {
  for (let i = 0; i < truth.length; i++) {
    assert.ok(
      Math.abs(params[i]! - truth[i]!) <= tol,
      `param ${i} drifted: ${params[i]} vs truth ${truth[i]} (tol ${tol})`
    );
  }
};

test("F1: full-circle ellipse fit converges to the analytic truth (R6 fixture)", () => {
  const r = fitField(ellipseSpec(ring(24)));
  assert.equal(r.status, "CONVERGED");
  assert.equal(r.contract, "field-fit/1");
  assert.ok(r.rms !== null && r.rms <= 1e-9, `rms ceiling exceeded: ${r.rms}`);
  assert.equal(r.toleranceClass, "rounding-level");
  assertParamClose(r.params!, ellipseTruth, 1e-5);
  assert.ok(r.iterations >= 1 && r.iterations <= FIT_LIMITS.defaultMaxIterations);
  // static cost bound dominates the measured actuals
  assert.ok(r.dualPasses <= r.costBound!.dualPassesUpper);
  assert.ok(r.treeEvals <= r.costBound!.retryEvalsUpper + r.costBound!.dualPassesUpper);
  // deterministic replay: identical result object fingerprint
  const r2 = fitField(ellipseSpec(ring(24)));
  assert.equal(fingerprint(r), fingerprint(r2));
});

test("F2: partial-arc fit is honestly degenerate, not silently converged (R6 fixture)", () => {
  const arc = Array.from({ length: 16 }, (_, i) => ellipsePoint(ellipseTruth, (i / 16) * Math.PI * 0.35));
  const r = fitField(ellipseSpec(arc));
  assert.ok(r.status === "DEGENERATE" || r.status === "MAX_ITER", `unexpected status: ${r.status}`);
  // an arc under-determines 5 ellipse parameters: huge or unbounded condition
  assert.ok(r.condition === null || r.condition >= 1e6, `condition too small for an arc: ${r.condition}`);
});

test("F3: noisy ellipse fit converges as approximate, not rounding-level (R6 fixture)", () => {
  const rnd = splitmix(3);
  const noisy = Array.from({ length: 32 }, (_, i) =>
    ellipsePoint(ellipseTruth, (i / 32) * Math.PI * 2).map((v) => v + (rnd() - 0.5) * 0.01)
  );
  const r = fitField(ellipseSpec(noisy));
  assert.equal(r.status, "CONVERGED");
  assert.ok(r.rms !== null && r.rms > 1e-9 && r.rms <= 0.02, `noisy rms out of band: ${r.rms}`);
  assert.equal(r.toleranceClass, "approximate");
  assertParamClose(r.params!, ellipseTruth, 0.05);
});

test("F4: dual-pass budget gate refuses before spending (R6 fixture)", () => {
  const r = fitField(ellipseSpec(ring(24), { maxIterations: 60, maxDualPasses: 100 }));
  assert.equal(r.status, "BUDGET_EXCEEDED");
  assert.equal(r.iterations, 0);
  assert.ok(r.dualPasses <= 100);
  assert.ok(r.costBound !== null);
  assert.ok(r.costBound.dualPassesUpper > 100, "static bound must exceed the tiny runtime budget");
  // rms is still the honest initial residual
  assert.ok(r.rms !== null && r.rms >= r.rmsHistory![0]!);
});

test("F5: INVALID battery - data failures are values, never exceptions", () => {
  const dims = (mut: Partial<FieldFitSpec>): FieldFitResult =>
    fitField({ ...{ field: ellipseField(), pointDim: 2, paramDim: 5, targets: ring(4), init: [0, 0, 0.8, 0.8, 0] }, ...mut } as FieldFitSpec);

  const bad = (mut: Partial<FieldFitSpec>, code: string): void => {
    const r = dims(mut);
    assert.equal(r.status, "INVALID", `expected INVALID (${code}) for ${JSON.stringify(Object.keys(mut))}`);
    assert.equal(r.code, code);
    assert.equal(r.params, null);
    assert.equal(r.rmsHistory, null);
  };
  bad({ pointDim: 0, targets: [[1, 1], [2, 2]] }, "BAD_DIMS");
  bad({ paramDim: 0 }, "BAD_DIMS");
  bad({ pointDim: 12, paramDim: 1, targets: [[1]], init: [0] }, "BAD_DIMS"); // totalDim 13 > 12
  bad({ targets: [] }, "BAD_TARGETS");
  bad({ targets: [[0, 0], [1, Number.NaN]] }, "BAD_TARGETS");
  bad({ targets: [[0, 0, 0]] }, "BAD_TARGETS");
  bad({ init: [0, 0, 0.8] }, "BAD_INIT");
  bad({ init: [0, 0, 0.8, 0.8, Number.POSITIVE_INFINITY] }, "BAD_INIT");
  bad({ field: node("vec", node("coord", 0), node("coord", 1)), paramDim: 2, init: [0, 0], targets: [[0, 0]] }, "BAD_SORT");
  bad({ field: node("coord", 9) as unknown as FieldNode }, "BAD_COORD");
  bad({ field: node("quux", 1) as unknown as FieldNode }, "UNKNOWN_OP");
  bad({ budget: { maxIterations: 0 } }, "BAD_BUDGET");
  bad({ budget: { maxIterations: 1.5 } }, "BAD_BUDGET");
  bad({ budget: { maxDualPasses: -5 } }, "BAD_BUDGET");
  bad({ tol: -1 }, "BAD_TOL");
  bad({ bounds: [[0, 1]] }, "BAD_BOUNDS");
  bad({ bounds: [[1, 0], [-1, 1], [-1, 1], [0.1, 2], [-1, 1]] }, "BAD_BOUNDS");
  bad({ bounds: [[-1, 1], [-1, 1], [-1, 1], [-1, 1], [1, 2]] }, "INIT_OUT_OF_BOUNDS");
});

test("F6: unobservable parameter is reported DEGENERATE, never silently converged", () => {
  // f(x, y, p0, p1) = x - p0: p1 is unobservable; JtJ has a zero eigenvalue.
  const spec: FieldFitSpec = {
    field: node("sub", node("coord", 0), node("coord", 2)),
    pointDim: 2,
    paramDim: 2,
    targets: [[3, 0], [3, 1], [3, -1]],
    init: [0, 0],
  };
  const r = fitField(spec);
  // The zero eigenvalue makes the damped solve pivot at singularity threshold or
  // the condition number unbounded: both are honest non-identifiability verdicts.
  assert.ok(r.status === "DEGENERATE" || r.status === "SINGULAR", `unexpected status: ${r.status}`);
  assert.ok(r.condition === null || r.condition > 1e10, "unobservable direction implies a huge or unbounded condition");
  // Observed dynamics (deterministic): the observable parameter fits first
  // (2.9970029970029968, pivot exactly at the 1e-15 threshold), then the shrunken
  // damping makes the unobservable pivot fall under the threshold and iteration 2
  // refuses the whole solve. Partial honest progress + explicit refusal - the
  // unobservable direction is never silently "fitted".
  assert.ok(Math.abs(r.params![0]! - 3) <= 0.01, `observable parameter roughly fits: ${r.params![0]}`);
  assert.equal(r.params![1], 0, "unobservable parameter must stay untouched");
  assert.ok(r.rms! < r.rmsHistory![0]!, "progress made before the refusal is preserved");
  assert.ok(r.iterations >= 1 && r.iterations <= FIT_LIMITS.defaultMaxIterations);
});

test("F7: one-parameter sanity fit x - a = 0 on constant targets", () => {
  const spec: FieldFitSpec = {
    field: node("sub", node("coord", 0), node("coord", 1)),
    pointDim: 1,
    paramDim: 1,
    targets: [[5], [5], [5]],
    init: [0],
  };
  const r = fitField(spec);
  assert.equal(r.status, "CONVERGED");
  assert.ok(Math.abs(r.params![0]! - 5) <= 1e-9);
  assert.equal(r.toleranceClass, "rounding-level");
  assert.ok(r.rmsHistory !== null && r.rmsHistory[0]! >= r.rms!, "rms history starts at the initial residual");
  for (let i = 1; i < r.rmsHistory!.length; i++) {
    assert.ok(r.rmsHistory![i]! <= r.rmsHistory![i - 1]!, "rms must be non-increasing");
  }
});

test("F8: canonical serialisation and fingerprint are order-stable", () => {
  assert.equal(canonical([1, { b: 2, a: 3 }]), `[1,{"a":3,"b":2}]`);
  assert.equal(fingerprint({ x: 1, y: 2 }), fingerprint({ y: 2, x: 1 }));
  assert.notEqual(fingerprint({ x: 1, y: 2 }), fingerprint({ x: 1, y: 3 }));
  assert.equal(typeof fingerprint(null), "string");
});

test("F9: results are frozen and JSON-serialisable (Infinity never leaks)", () => {
  const r = fitField(ellipseSpec(ring(12)));
  assert.ok(Object.isFrozen(r));
  assert.ok(Object.isFrozen(r.params));
  assert.ok(Object.isFrozen(r.rmsHistory));
  const revived = JSON.parse(JSON.stringify(r));
  assert.deepEqual(revived, JSON.parse(JSON.stringify(r)));
  assert.ok(revived.condition === null || Number.isFinite(revived.condition));
  assert.equal(revived.contract, "field-fit/1");
  // aug field uses coordinates past the render cap: the render default must refuse it
  assert.ok(FIT_LIMITS.maxTotalDim === 12);
});
