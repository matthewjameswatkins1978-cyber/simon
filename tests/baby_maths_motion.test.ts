// SIMON-BABY-MATHS-001 tests: rotation / spiral / oscillator trajectory layer.
// Independent oracle: the exact closed-form rotation recurrence
//   x_k = m^k (x0 cos(k*th) + y0 sin(k*th)),  y_k = m^k (y0 cos(k*th) - x0 sin(k*th))
// with m = exp(-gamma*dt), th = wd*dt, y0 = (v0 + gamma*x0)/wd, wd = sqrt(omega0^2-gamma^2);
// plus the analytic envelope r0 * m^k.
import test from "node:test";
import assert from "node:assert/strict";

import { MOTION_LIMITS, runOscillator, oscControlSignal, phasePlanePoints } from "../src/baby/maths/motion.js";
import { DataBoundaryError } from "../src/core/data.js";

const expectBoundary = (code: string, fn: () => unknown): void => {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof DataBoundaryError, `expected DataBoundaryError ${code}, got ${String(e)}`);
    assert.equal((e as DataBoundaryError).code, code);
    return;
  }
  assert.fail(`expected DataBoundaryError with code ${code}, but no error was thrown`);
};

const SPEC = Object.freeze({ omega0: 2 * Math.PI, gamma: 0.01, dt: 1 / 64, x0: 1, v0: 0 });

const oracleSetup = (spec: { omega0: number; gamma: number; dt: number; x0: number; v0: number }) => {
  const wd = Math.sqrt(spec.omega0 * spec.omega0 - spec.gamma * spec.gamma);
  const y0 = (spec.v0 + spec.gamma * spec.x0) / wd;
  const m = Math.exp(-spec.gamma * spec.dt);
  const th = wd * spec.dt;
  const r0 = Math.hypot(spec.x0, y0);
  return Object.freeze({
    xAt: (k: number): number => Math.pow(m, k) * (spec.x0 * Math.cos(k * th) + y0 * Math.sin(k * th)),
    yAt: (k: number): number => Math.pow(m, k) * (y0 * Math.cos(k * th) - spec.x0 * Math.sin(k * th)),
    rAt: (k: number): number => r0 * Math.pow(m, k),
    r0,
  });
};

test("N1: trajectory matches the closed-form rotation oracle", () => {
  const traj = runOscillator(SPEC, 4096);
  const oracle = oracleSetup(SPEC);
  assert.equal(traj.steps, 4096);
  assert.equal(traj.xs.length, 4097);
  assert.equal(traj.ys.length, 4097);
  for (const k of [0, 1, 2, 7, 64, 1000, 2048, 4096]) {
    assert.ok(
      Math.abs(traj.xs[k]! - oracle.xAt(k)) <= 1e-9 * (1 + oracle.r0),
      `x mismatch at step ${k}: ${traj.xs[k]} vs ${oracle.xAt(k)}`
    );
    assert.ok(
      Math.abs(traj.ys[k]! - oracle.yAt(k)) <= 1e-9 * (1 + oracle.r0),
      `y mismatch at step ${k}`
    );
  }
});

test("N2: envelope decays as r0*exp(-gamma*k*dt) and drift stays tiny", () => {
  const traj = runOscillator(SPEC, MOTION_LIMITS.maxSteps);
  const oracle = oracleSetup(SPEC);
  let prevR = 0;
  for (const k of [0, 1, 100, 10_000, MOTION_LIMITS.maxSteps]) {
    const r = Math.hypot(traj.xs[k]!, traj.ys[k]!);
    assert.ok(Math.abs(r - oracle.rAt(k)) <= 1e-9 * (1 + oracle.r0), `envelope mismatch at step ${k}`);
    if (prevR !== 0) assert.ok(r < prevR, `radius must decay monotonically at step ${k}`);
    prevR = r;
  }
  assert.ok(traj.radiusDrift <= 1e-9 * (1 + oracle.r0));
  assert.ok(Math.abs(traj.envelopeFinal - oracle.rAt(traj.steps)) <= 1e-12);
});

test("N3: pure rotation is drift-free over the full step budget", () => {
  const spec = Object.freeze({ omega0: Math.PI, gamma: 0, dt: 1 / 512, x0: 0.6, v0: 0.8 * Math.PI }); // y0 = v0/omega0 = 0.8 so r0 = hypot(0.6, 0.8) = 1
  const traj = runOscillator(spec, MOTION_LIMITS.maxSteps);
  const oracle = oracleSetup(spec);
  assert.ok(oracle.r0 > 0.999 && oracle.r0 < 1.001);
  for (const k of [0, 500, 8000, MOTION_LIMITS.maxSteps]) {
    const r = Math.hypot(traj.xs[k]!, traj.ys[k]!);
    assert.ok(Math.abs(r - oracle.r0) <= 1e-10, `rotation radius drift at step ${k}: ${r}`);
  }
  assert.equal(traj.envelopeFinal, oracle.r0 * 1); // exp(0) is exactly 1
});

test("N4: deterministic replay and frozen JSON-serialisable output", () => {
  const a = runOscillator(SPEC, 128);
  const b = runOscillator(SPEC, 128);
  assert.deepEqual(a, b);
  assert.ok(Object.isFrozen(a));
  assert.ok(Object.isFrozen(a.xs));
  const revived = JSON.parse(JSON.stringify(a));
  assert.deepEqual(revived, a);
  assert.deepEqual(phasePlanePoints(a), phasePlanePoints(b));
});

test("N5: step budget and refusal behaviour", () => {
  expectBoundary("SIZE_LIMIT", () => runOscillator(SPEC, MOTION_LIMITS.maxSteps + 1));
  expectBoundary("SIZE_LIMIT", () => runOscillator(SPEC, -1));
  expectBoundary("SIZE_LIMIT", () => runOscillator(SPEC, 3.5));
  expectBoundary("BAD_SPEC", () => runOscillator({ ...SPEC, omega0: Number.NaN }, 8));
  expectBoundary("BAD_SPEC", () => runOscillator({ ...SPEC, x0: Number.POSITIVE_INFINITY }, 8));
  // std cell refusals pass through unchanged
  expectBoundary("INVALID_ARGUMENT", () => runOscillator({ ...SPEC, omega0: 0 }, 8));
  expectBoundary("INVALID_ARGUMENT", () => runOscillator({ ...SPEC, gamma: -0.1 }, 8));
  expectBoundary("INVALID_ARGUMENT", () => runOscillator({ ...SPEC, dt: 0 }, 8));
  expectBoundary("ANGLE_OUT_OF_DOMAIN", () => runOscillator({ ...SPEC, dt: 1e9 }, 8));
  // zero steps: baked initial state only
  const z = runOscillator(SPEC, 0);
  assert.equal(z.xs.length, 1);
  assert.equal(z.xs[0], SPEC.x0);
});

test("N6: control signal is honestly normalised", () => {
  const traj = runOscillator(SPEC, 512);
  const gainSpec = oscControlSignal(traj);
  // SPEC keeps |x| <= ~1 so gain stays 1 and nothing is rescaled
  assert.equal(gainSpec.gain, 1);
  assert.deepEqual(gainSpec.samples, traj.xs);

  const bigSpec = Object.freeze({ omega0: 2 * Math.PI, gamma: 0.05, dt: 1 / 32, x0: 5, v0: 3 });
  const big = runOscillator(bigSpec, 512);
  const sig = oscControlSignal(big);
  assert.ok(sig.gain > 0 && sig.gain < 1);
  let peak = 0;
  for (const s of sig.samples) {
    assert.ok(s >= -1 && s <= 1, "control signal must be bounded in [-1, 1]");
    peak = Math.max(peak, Math.abs(s));
  }
  assert.ok(peak > 0.99 && peak <= 1, "normalised peak must reach ~1");
  // scaling is recorded: samples[i] === xs[i] * gain exactly
  for (let i = 0; i < sig.samples.length; i += 64) {
    assert.equal(sig.samples[i], big.xs[i]! * sig.gain);
  }
  assert.equal(sig.dt, big.dt);
  assert.ok(Object.isFrozen(sig.samples));
});

test("N7: phase-plane points trace the spiral/circle", () => {
  const traj = runOscillator(SPEC, 256);
  const pts = phasePlanePoints(traj);
  assert.equal(pts.length, 257);
  assert.deepEqual(pts[0], [traj.xs[0], traj.ys[0]]);
  assert.deepEqual(pts[256], [traj.xs[256], traj.ys[256]]);
  assert.ok(Object.isFrozen(pts));
  assert.ok(Object.isFrozen(pts[0]));
  // radius monotonically shrinks (damped case traces a spiral inward)
  for (let k = 1; k < pts.length; k += 32) {
    const rPrev = Math.hypot(pts[k - 1]![0]!, pts[k - 1]![1]!);
    const rNow = Math.hypot(pts[k]![0]!, pts[k]![1]!);
    assert.ok(rNow < rPrev, "phase-plane radius must shrink");
  }
});

test("N8: limits and precision tagging are explicit", () => {
  assert.equal(MOTION_LIMITS.maxSteps, 16_384);
  const t = runOscillator(SPEC, 10);
  assert.equal(t.kind, "baby.maths.osc-trajectory");
  assert.equal(t.precision, "approximate");
  assert.ok(t.method.includes("closed-form rotation cell"));
  assert.ok(t.method.includes("R7 f76cd73"));
});
