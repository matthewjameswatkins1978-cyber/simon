// SIMON-BABY-MATHS-001 tests: 2D/3D vectors and small matrices.
// Oracles: exact known triples (ijk), rotation trigonometry, inverse * original
// = identity, determinant identities, and explicit singular/zero refusals.
import test from "node:test";
import assert from "node:assert/strict";

import {
  VECMAT_LIMITS,
  vecAdd,
  vecSub,
  vecScale,
  vecDot,
  vecNorm,
  vecDistance,
  cross2,
  cross3,
  vecNormalize,
  vecAngle,
  ident,
  matMul,
  matVec,
  matDet,
  matInv,
  rotation2,
  rotate2,
} from "../src/baby/maths/vecmat.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean => e instanceof DataBoundaryError && e.code === code;

const closeRel = (a: number, b: number, tol: number, what: string): void => {
  assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);
};

const vecClose = (a: readonly number[], b: readonly number[], tol: number, what: string): void => {
  assert.equal(a.length, b.length, `${what} length`);
  for (let k = 0; k < b.length; k++) {
    assert.ok(Math.abs(a[k]! - b[k]!) <= tol * Math.max(1, Math.abs(b[k]!)), `${what}[${k}]: ${a[k]} vs ${b[k]}`);
  }
};

test("V1: basic vector arithmetic with exact oracles", () => {
  assert.deepEqual(vecAdd([1, 2, 3], [4, 5, 6]), [5, 7, 9]);
  assert.deepEqual(vecSub([1, 2, 3], [4, 5, 6]), [-3, -3, -3]);
  assert.deepEqual(vecScale([1, -2], 3), [3, -6]);
  assert.equal(vecDot([1, 2, 3], [4, -5, 6]), 12);
  assert.equal(vecNorm([3, 4]), 5);
  closeRel(vecNorm([1, 2, 2]), 3, 1e-15, "norm");
  closeRel(vecDistance([0, 0], [3, 4]), 5, 1e-15, "distance");
  assert.deepEqual(cross3([1, 0, 0], [0, 1, 0]), [0, 0, 1]); // i x j = k
  assert.deepEqual(cross3([0, 1, 0], [1, 0, 0]), [0, 0, -1]);
  assert.equal(cross2([1, 0], [0, 1]), 1); // CCW positive
  assert.equal(cross2([0, 1], [1, 0]), -1);
  // anticommutativity on a generic pair
  const a = [0.6, 1.2, -0.9];
  const b = [-2.1, 0.3, 2.8];
  vecClose(cross3(a, b), vecScale(cross3(b, a), -1), 1e-15, "anticommutativity");
});

test("V2: normalize refuses zero and tiny norms; unit results", () => {
  assert.deepEqual(vecNormalize([3, 4]), [0.6, 0.8]);
  const u = vecNormalize([1, 2, 2]);
  closeRel(vecNorm(u), 1, 1e-15, "unit norm");
  assert.throws(() => vecNormalize([0, 0, 0]), throwsCode("ZERO_VECTOR"));
  assert.throws(() => vecNormalize([1e-301, 1e-305]), throwsCode("ZERO_VECTOR"));
  assert.throws(() => vecNormalize([Number.NaN, 1]), throwsCode("NON_FINITE"));
});

test("V3: angles: orthogonal pi/2, opposite pi, same-direction 0, zero refuses", () => {
  closeRel(vecAngle([1, 0], [0, 1]), Math.PI / 2, 1e-15, "angle pi/2");
  closeRel(vecAngle([1, 0], [-1, 0]), Math.PI, 1e-15, "angle pi");
  // acos is ill-conditioned near cos = 1: rounding amplifies to ~sqrt(2*eps) ~ 2.1e-8
  assert.ok(Math.abs(vecAngle([2, 2], [1, 1])) <= 2.2e-8, `angle near 0: ${vecAngle([2, 2], [1, 1])}`);
  assert.throws(() => vecAngle([0, 0], [1, 1]), throwsCode("ZERO_VECTOR"));
  assert.throws(() => vecAngle([1], [1, 2]), throwsCode("BAD_DIM"));
});

test("V4: matrix algebra: inverse*original = I, det identities, matVec", () => {
  const I2 = ident(2);
  assert.deepEqual(I2, [1, 0, 0, 1]);
  for (const m of [
    [2, 1, 1, 1],
    [0.5, -3, 1.75, 0.25],
    [10, 0, 0, 0.1],
    [1, 2, 3, -4],
  ]) {
    const inv = matInv(m, 2);
    const prod = matMul(inv, m, 2);
    vecClose(prod, I2, 1e-12, "inv*m = I");
    const det = matDet(m, 2);
    closeRel(matDet(inv, 2), 1 / det, 1e-12, "det(inv) = 1/det");
    assert.ok(Number.isFinite(det));
  }
  // det(A)det(B) = det(AB) for 2x2
  const A = [1.2, -0.4, 0.9, 2.3];
  const B = [-0.7, 3.1, 0.2, 0.05];
  closeRel(matDet(A, 2) * matDet(B, 2), matDet(matMul(A, B, 2), 2), 1e-12, "det multiplicativity");
  // matVec by identity and rotation by 90 degrees of (1, 0)
  assert.deepEqual(matVec(I2, [7, -8], 2), [7, -8]);
  const r90 = rotation2(Math.PI / 2);
  vecClose(matVec(r90, [1, 0], 2), [0, 1], 1e-15, "rotate (1,0) by 90deg");
});

test("V5: 3x3 determinant, inverse, and rotation composition", () => {
  const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const M = [2, 1, 0.5, 1, 3, -1, 0.5, -1, 4];
  closeRel(matDet(M, 3), 22 - 4.5 - 1.25, 1e-15, "det 3x3"); // 2*(12-1) - 1*(4+0.5) + 0.5*(-1-1.5) = 16.25
  vecClose(matMul(matInv(M, 3), M, 3), I3, 1e-12, "inv3*m3 = I");
  // rotation2(theta)^k = rotation2(k*theta) for small k
  const th = 0.371;
  let rK = rotation2(th);
  for (let k = 2; k <= 6; k++) {
    rK = matMul(rK, rotation2(th), 2);
  }
  vecClose(rK, rotation2(6 * th), 1e-12, "rot^6 = rot(6t)");
  // rotate2 matches rotation2 matVec
  const v = [1.3, -2.7];
  vecClose(rotate2(v, th), matVec(rotation2(th), v, 2), 1e-15, "rotate2 vs matVec");
  // rotate2 preserves norms
  closeRel(vecNorm(rotate2(v, th)), vecNorm(v), 1e-15, "rotation preserves norm");
});

test("V6: singular and near-singular matrices refuse explicitly", () => {
  assert.throws(() => matInv([1, 2, 2, 4], 2), throwsCode("SINGULAR"));
  assert.throws(() => matInv([0, 0, 0, 0], 2), throwsCode("SINGULAR"));
  // RELATIVE refusal: [1e-10, 0; 0, 1e-10] is tiny but well-conditioned -> must invert
  const inv = matInv([1e-10, 0, 0, 1e-10], 2);
  vecClose(inv, [1e10, 0, 0, 1e10], 1e-6, "small-scale inverse");
  assert.throws(() => matInv([1, 1, 1, 1, 1, 1, 1, 1, 1], 3), throwsCode("SINGULAR"));
  assert.throws(() => matInv([1, 2, 3, 4], 3), throwsCode("BAD_DIM"));
  assert.throws(() => matInv([1, 2, 3, 4], 4), throwsCode("BAD_DIM"));
});

test("V7: input validation: lengths, non-finite, wrong dims", () => {
  assert.throws(() => vecAdd([1, 2], [1, 2, 3]), throwsCode("BAD_DIM"));
  assert.throws(() => vecDot([1, Number.NaN], [2, 1]), throwsCode("NON_FINITE"));
  assert.throws(() => matVec([1, 0, 0, 1], [1, 2, 3], 2), throwsCode("BAD_DIM"));
  assert.throws(() => ident(4), throwsCode("BAD_DIM"));
  assert.throws(() => matVec([1, Number.POSITIVE_INFINITY, 0, 1], [1, 1], 2), throwsCode("NON_FINITE"));
  assert.ok(VECMAT_LIMITS.detRefusalRel > 0);
});

test("V8: outputs are frozen and JSON-serialisable", () => {
  const v = vecNormalize([3, 4]);
  assert.ok(Object.isFrozen(v));
  const m = matInv([2, 1, 1, 1], 2);
  assert.ok(Object.isFrozen(m));
  assert.deepEqual(JSON.parse(JSON.stringify(m)), m);
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
});
