// SIMON-MATH-006 contract qualification tests. Run: node --test research/mathematics/round6/contract.test.mjs
// The fixture runner here is the conformance harness a production implementation
// would be qualified with; oracle checks share no code with the SUT.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fitFieldContract, canonical, fingerprint, staticCostBound, CONTRACT_VERSION } from "./contract.mjs";
import { FIXTURES, fixturesFingerprint } from "./fixtures.mjs";
import * as OR from "./oracle.mjs";
import { evalTree, gradient } from "../round3/field.mjs";
import { validateAugmented } from "./validate_aug.mjs";

const paramCloseModSymmetry = (params, truth, tol) => {
  const direct = Math.max(...params.map((v, i) => Math.abs(v - truth[i])));
  if (params.length === 5) { // ellipse symmetry: (a,b,th) ~ (b,a,th+pi/2), th mod pi
    const swapped = [truth[0], truth[1], truth[3], truth[2], truth[4]];
    const d2 = Math.max(...params.map((v, i) => Math.abs(v - swapped[i])));
    return Math.min(direct, d2) <= tol;
  }
  if (params.length === 6) { // composite symmetry: swap the two circles
    const swapped = [truth[3], truth[4], truth[5], truth[0], truth[1], truth[2]];
    const d2 = Math.max(...params.map((v, i) => Math.abs(v - swapped[i])));
    return Math.min(direct, d2) <= tol;
  }
  return direct <= tol;
};

test("conformance fixtures: every fixture reproduces its expected contract behaviour", () => {
  assert.equal(fitFieldContract(FIXTURES[0]).contract, CONTRACT_VERSION);
  console.log(`fixtures fingerprint: ${fixturesFingerprint()}`);
  for (const fx of FIXTURES) {
    const r = fitFieldContract(fx);
    const exp = fx.expect;
    if (exp.status) assert.equal(r.status, exp.status, `${fx.id}: ${JSON.stringify({ status: r.status, rms: r.rms })}`);
    if (exp.statusIn) assert.ok(exp.statusIn.includes(r.status), `${fx.id}: status ${r.status}`);
    if (exp.rmsMax !== undefined) assert.ok(r.rms <= exp.rmsMax, `${fx.id}: rms ${r.rms} > ${exp.rmsMax}`);
    if (exp.toleranceClass) assert.equal(r.toleranceClass, exp.toleranceClass, fx.id);
    if (exp.conditionMin) assert.ok(Number(r.condition) >= exp.conditionMin, `${fx.id}: cond ${r.condition}`);
    if (exp.truth) assert.ok(paramCloseModSymmetry(r.params, exp.truth, exp.paramTol), `${fx.id}: params ${r.params} vs ${exp.truth}`);
    // cost honesty: measured work never exceeds the pre-computed static bound (INVALID results carry no cost bound)
    if (r.costBound) {
      assert.ok(r.dualPasses <= r.costBound.dualPassesUpper, `${fx.id}: dualPasses ${r.dualPasses} > bound`);
      assert.ok(r.treeEvals <= r.costBound.retryEvalsUpper + fx.targets.length * (r.iterations + 1), `${fx.id}: eval accounting`);
    }
  }
});

test("independent oracle: fitted parameters satisfy ANALYTIC residuals (no field-tree code)", () => {
  const e = FIXTURES[0], rE = fitFieldContract(e);
  assert.ok(OR.ellipseRmsOracle(rE.params, e.targets) < 1e-9, `oracle ellipse rms ${OR.ellipseRmsOracle(rE.params, e.targets)}`);
  const c = FIXTURES[1], rC = fitFieldContract(c);
  assert.ok(OR.compositeRmsOracle(rC.params, 0.2, c.targets) < 1e-7, `oracle composite rms ${OR.compositeRmsOracle(rC.params, 0.2, c.targets)}`);
});

test("independent oracle: Kasa algebraic circle fit agrees with contract fit on a circle case", () => {
  // circle as ellipse with a=b and th=0; targets analytic; both algorithms must agree
  const truth = [0.3, -0.2, 0.8, 0.8, 0];
  const targets = Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * Math.PI * 2; return [0.3 + 0.8 * Math.cos(a), -0.2 + 0.8 * Math.sin(a)]; });
  const fx = { ...FIXTURES[0], targets, init: [0, 0, 0.6, 0.6, 0] };
  const r = fitFieldContract(fx); // note: status may be DEGENERATE here — theta is genuinely unidentifiable when a=b; params are still compared
  const kasa = OR.kasaCircleFit(targets);
  assert.ok(Math.abs(r.params[0] - kasa[0]) < 1e-6 && Math.abs(r.params[1] - kasa[1]) < 1e-6 && Math.abs((r.params[2] + r.params[3]) / 2 - kasa[2]) < 1e-6,
    `contract [${r.params}] vs Kasa [${kasa}]`);
});

test("dual Jacobian agrees with independent FD Jacobian on the augmented ellipse field", () => {
  const field = FIXTURES[0].field, at = [0.7, -0.4, 0, 0, 0.8, 0.8, 0];
  const dual = gradient(field, at).slice(2);
  const fd = OR.fdJacobian((pt, prm) => evalTree(field, [...pt, ...prm]), [0.7, -0.4], [0, 0, 0.8, 0.8, 0]);
  dual.forEach((v, i) => assert.ok(Math.abs(v - fd[i]) < 1e-5, `jac[${i}] dual ${v} fd ${fd[i]}`));
});

test("reproducibility: identical inputs give byte-identical canonical results", () => {
  const a = fitFieldContract(FIXTURES[1]), b = fitFieldContract(FIXTURES[1]);
  assert.equal(canonical(a), canonical(b));
  assert.equal(fingerprint(a), fingerprint(b));
  assert.notEqual(canonical(a), canonical(fitFieldContract(FIXTURES[0])));
});

test("bounds: parameters stay inside declared bounds; out-of-bounds init is INVALID", () => {
  const fx = { ...FIXTURES[0], bounds: [[-1, 1], [-1, 1], [0.7, 1.3], [0.4, 0.9], [-1, 1]] }; // bounds must contain the init [0,0,0.8,0.8,0]
  const r = fitFieldContract(fx);
  assert.equal(r.status, "CONVERGED");
  r.params.forEach((v, i) => assert.ok(v >= fx.bounds[i][0] && v <= fx.bounds[i][1], `param ${i} ${v}`));
  assert.equal(fitFieldContract({ ...FIXTURES[0], bounds: [[2, 3], [-1, 1], [0.9, 1.3], [0.4, 0.9], [-1, 1]] }).status, "INVALID");
});

test("static cost bound is defensible: bound/actual ratio bounded and reported (not guessed)", () => {
  const fx = FIXTURES[1], info = validateAugmented(fx.field, fx.pointDim + fx.paramDim);
  const bound = staticCostBound(info, fx.targets.length, fx.paramDim, fx.pointDim, 60);
  const r = fitFieldContract(fx);
  assert.ok(r.dualPasses > 0 && bound.dualPassesUpper >= r.dualPasses);
  const ratio = bound.dualPassesUpper / r.dualPasses;
  assert.ok(ratio < 20, `bound loose by ${ratio}x — must stay a conservative envelope, not fiction`);
  console.log(`composite cost: actual dualPasses=${r.dualPasses}, static upper=${bound.dualPassesUpper} (ratio ${ratio.toFixed(1)}x), nodes=${info.nodes}`);
});
