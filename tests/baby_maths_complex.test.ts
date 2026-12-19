// SIMON-BABY-MATHS-001 tests: complex numbers.
// Oracles: exact cartesian identities (i^2 = -1), hand-computed arithmetic,
// an INDEPENDENT naive repeated-multiplication loop against
// exponentiation-by-squaring, and analytic roots of unity.
import test from "node:test";
import assert from "node:assert/strict";

import {
  COMPLEX_LIMITS,
  makeComplex,
  complexAdd,
  complexSub,
  complexMul,
  complexDiv,
  complexInv,
  complexConj,
  complexAbs,
  complexArg,
  complexFromPolar,
  complexPow,
  complexRootsOfUnity,
  type Complex,
} from "../src/baby/maths/complex.js";
import { DataBoundaryError } from "../src/core/data.js";

const i = makeComplex(0, 1);

test("C1: cartesian identities and hand-computed arithmetic", () => {
  assert.deepEqual(complexMul(i, i), { re: -1, im: 0 });
  assert.deepEqual(complexMul(complexMul(i, i), i), { re: 0, im: -1 });
  assert.deepEqual(complexAdd(makeComplex(1, 1), makeComplex(2, -3)), { re: 3, im: -2 });
  assert.deepEqual(complexSub(makeComplex(1, 1), makeComplex(2, -3)), { re: -1, im: 4 });
  assert.deepEqual(complexMul(makeComplex(1, 2), makeComplex(3, -5)), { re: 13, im: 1 });
  // (a+bi)(a-bi) = a^2+b^2 real
  const z = makeComplex(0.7, -2.4);
  const zz = complexMul(z, complexConj(z));
  assert.ok(Math.abs(zz.im) < 1e-15 && Math.abs(zz.re - (0.7 * 0.7 + 2.4 * 2.4)) < 1e-14);
});

test("C2: field properties over a deterministic adversarial grid", () => {
  const parts = [0, 1, -1, 0.5, -0.5, 3, -7, 1e-6, 1e6];
  let checked = 0;
  for (const re1 of parts) {
    for (const im1 of parts) {
      const z = makeComplex(re1, im1);
      for (const re2 of parts) {
        for (const im2 of parts) {
          const w = makeComplex(re2, im2);
          // commutativity
          assert.deepEqual(complexAdd(z, w), complexAdd(w, z));
          assert.deepEqual(complexMul(z, w), complexMul(w, z));
          // |zw| = |z||w|
          if (checked % 7 === 0) {
            const lhs = complexAbs(complexMul(z, w));
            const rhs = complexAbs(z) * complexAbs(w);
            assert.ok(Math.abs(lhs - rhs) <= 1e-9 * Math.max(1, rhs), `abs multiplicative: ${lhs} vs ${rhs}`);
          }
          checked++;
        }
      }
    }
  }
  assert.ok(checked > 6000, "grid actually exercised the properties");
});

test("C3: division and inverse refuse zero; NaN inputs refuse", () => {
  const z = makeComplex(3, 4);
  assert.throws(() => complexDiv(z, makeComplex(0, 0)), (e: unknown) => e instanceof DataBoundaryError && e.code === "DIV_BY_ZERO");
  assert.throws(() => complexInv(makeComplex(0, 0)), (e: unknown) => e instanceof DataBoundaryError && e.code === "DIV_BY_ZERO");
  assert.throws(() => makeComplex(Number.NaN, 0), (e: unknown) => e instanceof DataBoundaryError);
  assert.throws(() => complexAdd(makeComplex(1, Number.POSITIVE_INFINITY), i), (e: unknown) => e instanceof DataBoundaryError);
});

test("C4: division round-trips: (z/w)*w = z", () => {
  const z = makeComplex(1.25, -3.5);
  const w = makeComplex(-0.2, 0.75);
  const q = complexDiv(z, w);
  const back = complexMul(q, w);
  assert.ok(Math.abs(back.re - z.re) <= 1e-12 * Math.max(1, Math.abs(z.re)));
  assert.ok(Math.abs(back.im - z.im) <= 1e-12 * Math.max(1, Math.abs(z.im)));
  const inv = complexMul(complexInv(w), z);
  assert.ok(Math.abs(inv.re - q.re) <= 1e-12 * Math.max(1, Math.abs(q.re)));
  assert.ok(Math.abs(inv.im - q.im) <= 1e-12 * Math.max(1, Math.abs(q.im)));
});

test("C5: polar round-trip abs and arg", () => {
  for (let k = 0; k < 17; k++) {
    const theta = (k / 16) * Math.PI - Math.PI / 2;
    const r = 1 + k * 0.25;
    const p = complexFromPolar(r, theta);
    assert.ok(Math.abs(complexAbs(p) - r) <= 1e-12 * Math.max(1, r), "polar abs round-trip");
    let d = complexArg(p) - theta;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    assert.ok(Math.abs(d) <= 1e-12, "polar arg round-trip");
  }
  assert.throws(() => complexFromPolar(-1, 0), (e: unknown) => e instanceof DataBoundaryError);
});

test("C6: complexPow matches an independent naive multiplication loop", () => {
  const z = makeComplex(0.6, -1.1);
  for (const n of [2, 3, 7, 10, 61, 200]) {
    // independent oracle: n-1 repeated multiplications
    let acc = z;
    for (let k = 1; k < n; k++) acc = complexMul(acc, z);
    const fast = complexPow(z, n);
    assert.ok(Math.abs(fast.re - acc.re) <= 1e-9 * Math.max(1, Math.abs(acc.re)), `pow(${n}) re`);
    assert.ok(Math.abs(fast.im - acc.im) <= 1e-9 * Math.max(1, Math.abs(acc.im)), `pow(${n}) im`);
  }
  assert.deepEqual(complexPow(z, 0), { re: 1, im: 0 });
  assert.deepEqual(complexPow(z, 1), z);
  // negative exponent: z^-1 = inv
  const neg = complexPow(z, -1);
  const invz = complexInv(z);
  assert.ok(Math.abs(neg.re - invz.re) <= 1e-12 && Math.abs(neg.im - invz.im) <= 1e-12);
  assert.throws(() => complexPow(z, COMPLEX_LIMITS.maxExponent + 1), (e: unknown) => e instanceof DataBoundaryError);
  assert.throws(() => complexPow(z, 1.5), (e: unknown) => e instanceof DataBoundaryError);
});

test("C7: roots of unity are analytic and sum to (approximately) zero", () => {
  for (const n of [1, 2, 3, 4, 8, 12]) {
    const roots = complexRootsOfUnity(n);
    assert.equal(roots.length, n);
    let sr = 0;
    let si = 0;
    for (const rk of roots) {
      // analytic oracle: |root| = 1
      assert.ok(Math.abs(complexAbs(rk) - 1) <= 1e-12, "unit modulus");
      // r^n = 1 within pow tolerance
      const p = complexPow(rk, n);
      assert.ok(Math.abs(p.re - 1) <= 1e-9 * n && Math.abs(p.im) <= 1e-9 * n, `root^n = 1 for n=${n}`);
      sr += rk.re;
      si += rk.im;
    }
    // geometric series: exact sum is 0 for n > 1; for n = 1 the single root IS 1
    if (n === 1) {
      assert.ok(Math.abs(sr - 1) <= 1e-12 && si === 0, `n=1 sum: (${sr}, ${si})`);
    } else {
      assert.ok(Math.abs(sr) <= 1e-9 && Math.abs(si) <= 1e-9, `roots sum for n=${n}: (${sr}, ${si})`);
    }
  }
  assert.deepEqual(complexRootsOfUnity(4)[1]!, { re: 6.123233995736766e-17, im: 1 }, "4th roots contain (0, 1) within fp");
  assert.throws(() => complexRootsOfUnity(0), (e: unknown) => e instanceof DataBoundaryError);
  assert.throws(() => complexRootsOfUnity(COMPLEX_LIMITS.maxExponent + 1), (e: unknown) => e instanceof DataBoundaryError);
});

test("C8: outputs are frozen and JSON-serialisable", () => {
  const z = complexPow(makeComplex(1, 2), 3);
  assert.ok(Object.isFrozen(z));
  const roots = complexRootsOfUnity(4);
  assert.ok(Object.isFrozen(roots));
  assert.ok(roots.every(Object.isFrozen));
  const revived = JSON.parse(JSON.stringify(roots));
  assert.deepEqual(revived, roots);
});
