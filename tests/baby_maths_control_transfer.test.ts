// SIMON-MATHS-CREATIVE-SUPPORT-003 tests: Connect control-transfer helpers.
// Oracles: exact curve formulas, forward/inverse round trips, the analytic
// one-pole step formula, convex-hull bounds, and soft-pickup proximity edges.
import test from "node:test";
import assert from "node:assert/strict";

import {
  CONTROL_CURVES,
  CONTROL_TRANSFER_LIMITS,
  applyControlCurve,
  smoothOnePole,
  softPickupGate,
  type ControlCurve,
} from "../src/baby/maths/controlTransfer.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean => e instanceof DataBoundaryError && e.code === code;
const close = (a: number, b: number, tol = 1e-12): boolean => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));

test("CT1: named curves match analytic formulas and endpoints", () => {
  assert.equal(CONTROL_CURVES.length, 8);
  for (const curve of CONTROL_CURVES) {
    assert.equal(applyControlCurve(curve as ControlCurve, 0), 0, `${curve} at 0`);
    assert.equal(applyControlCurve(curve as ControlCurve, 1), 1, `${curve} at 1`);
  }
  assert.equal(applyControlCurve("linear", 0.37), 0.37);
  assert.equal(applyControlCurve("exp", 0.3), 0.09);
  assert.equal(applyControlCurve("log", 0.09), 0.3);
  assert.equal(applyControlCurve("scurve", 0.25), 0.15625);
  assert.equal(applyControlCurve("scurve", 0.5), 0.5);
  assert.equal(applyControlCurve("scurve", 0.75), 0.84375);
  assert.equal(applyControlCurve("linear-inverse", 0.37), 0.37);
  assert.equal(applyControlCurve("exp-inverse", 0.09), 0.3);
  assert.equal(applyControlCurve("log-inverse", 0.3), 0.09);
});

test("CT2: inverse variants invert their forward curves and stay in [0,1]", () => {
  const pairs: readonly (readonly [ControlCurve, ControlCurve])[] = [
    ["linear", "linear-inverse"],
    ["exp", "exp-inverse"],
    ["log", "log-inverse"],
    ["scurve", "scurve-inverse"],
  ];
  for (const [fwd, inv] of pairs) {
    for (const x of [0, 0.01, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99, 1]) {
      const y = applyControlCurve(fwd, x);
      const back = applyControlCurve(inv, y);
      assert.ok(close(back, x, 1e-11), `${fwd}(${x}) -> ${y} -> ${back}`);
      assert.ok(y >= 0 && y <= 1, `${fwd} in range`);
      assert.ok(back >= 0 && back <= 1, `${inv} in range`);
    }
  }
});

test("CT3: curve family is total over float64 with documented clamps and NaN fallback", () => {
  for (const curve of CONTROL_CURVES) {
    const c = curve as ControlCurve;
    assert.equal(applyControlCurve(c, -5), 0, `${curve} below range`);
    assert.equal(applyControlCurve(c, 5), 1, `${curve} above range`);
    assert.equal(applyControlCurve(c, Number.NEGATIVE_INFINITY), 0, `${curve} -Inf`);
    assert.equal(applyControlCurve(c, Number.POSITIVE_INFINITY), 1, `${curve} +Inf`);
    assert.equal(applyControlCurve(c, Number.NaN), CONTROL_TRANSFER_LIMITS.nanFallback, `${curve} NaN`);
    assert.equal(applyControlCurve(c, Number.NaN), 0);
    for (const x of [-1e300, -1, 0, 0.123, 0.5, 1, 1e300]) {
      const y = applyControlCurve(c, x);
      assert.ok(Number.isFinite(y) && y >= 0 && y <= 1, `${curve}(${x}) = ${y}`);
    }
  }
  assert.throws(() => applyControlCurve("bogus" as ControlCurve, 0.5), throwsCode("BAD_INPUT"));
});

test("CT4: smoothOnePole matches the analytic update, is bounded and monotone", () => {
  assert.equal(smoothOnePole(0.3, 0.9, 0, 100), 0.3);
  assert.equal(smoothOnePole(0.3, 0.3, 100, 100), 0.3);
  assert.equal(smoothOnePole(0, 1, 100, 100), 1 - Math.exp(-1));
  assert.equal(smoothOnePole(1, 0, 100, 100), Math.exp(-1));
  assert.ok(close(smoothOnePole(0.2, 0.8, 50, 250), 0.2 + 0.6 * (1 - Math.exp(-0.2))));

  // Small dt: expm1 preserves the tiny but positive step (no cancellation to 0).
  const tiny = smoothOnePole(0, 1, 1e-12, 1000);
  assert.ok(tiny > 0 && Math.abs(tiny - 1e-15) <= 1e-24, `tiny step ${tiny}`);

  let prev = 0.1;
  for (let i = 0; i < 40; i++) {
    const next = smoothOnePole(prev, 0.9, 10, 100);
    assert.ok(next >= prev && next <= 0.9, `monotone bounded step ${i}: ${next}`);
    prev = next;
  }
  assert.ok(prev > 0.1 && prev < 0.9);

  // Huge dt approaches the target without overshoot.
  assert.equal(smoothOnePole(0.2, 0.8, 1e308, 1), 0.8);
  assert.ok(close(smoothOnePole(0.2, 0.8, 1000, 100), 0.2 + 0.6 * (1 - Math.exp(-10))));

  // Refusals.
  assert.throws(() => smoothOnePole(Number.NaN, 0.5, 1, 1), throwsCode("NON_FINITE"));
  assert.throws(() => smoothOnePole(0, Number.POSITIVE_INFINITY, 1, 1), throwsCode("NON_FINITE"));
  assert.throws(() => smoothOnePole(0, 0.5, Number.NaN, 1), throwsCode("NON_FINITE"));
  assert.throws(() => smoothOnePole(0, 0.5, 1, Number.NaN), throwsCode("NON_FINITE"));
  assert.throws(() => smoothOnePole(-0.1, 0.5, 1, 1), throwsCode("RANGE"));
  assert.throws(() => smoothOnePole(0.2, 1.1, 1, 1), throwsCode("RANGE"));
  assert.throws(() => smoothOnePole(0.2, 0.5, -1, 1), throwsCode("RANGE"));
  assert.throws(() => smoothOnePole(0.2, 0.5, 1, 0), throwsCode("RANGE"));
  assert.throws(() => smoothOnePole(0.2, 0.5, 1, -5), throwsCode("RANGE"));
});

test("CT5: softPickupGate proximity boundary and closed failure behaviour", () => {
  assert.equal(CONTROL_TRANSFER_LIMITS.defaultPickupTolerance, 0.05);
  assert.equal(softPickupGate(0.5, 0.5), true);
  assert.equal(softPickupGate(0.55, 0.5), true); // inclusive edge
  assert.equal(softPickupGate(0.45, 0.5), true);
  assert.equal(softPickupGate(0.5500001, 0.5), false);
  assert.equal(softPickupGate(0.4499999, 0.5), false);
  assert.equal(softPickupGate(0.5, 0.5, 0), true);
  assert.equal(softPickupGate(0.5001, 0.5, 0), false);
  assert.equal(softPickupGate(0, 0), true);
  assert.equal(softPickupGate(1, 1), true);
  // Non-finite or out-of-range inputs/tolerance fail closed.
  assert.equal(softPickupGate(Number.NaN, 0.5), false);
  assert.equal(softPickupGate(0.5, Number.NaN), false);
  assert.equal(softPickupGate(Number.POSITIVE_INFINITY, 0.5), false);
  assert.equal(softPickupGate(0.5, 0.5, Number.NaN), false);
  assert.equal(softPickupGate(0.5, 0.5, -0.01), false);
  assert.equal(softPickupGate(-0.01, 0, 0.05), false);
  assert.equal(softPickupGate(1.01, 1, 0.05), false);
});
