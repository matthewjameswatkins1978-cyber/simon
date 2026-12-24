// SIMON-MATHS-CREATIVE-SUPPORT-003 tests: bounded critically-damped spring.
// Oracles: the closed-form critical-spring solution, matched-time agreement
// across different dt, maxSpeed projection invariants and explicit reports,
// settlement index, deterministic replay and refusal bounds.
import test from "node:test";
import assert from "node:assert/strict";

import {
  SPRING_LIMITS,
  springTrajectory,
  type SpringSpec,
  type SpringTrajectory,
} from "../src/baby/maths/spring.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean => e instanceof DataBoundaryError && e.code === code;
const close = (a: number, b: number, tol = 1e-12): boolean => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
const pos0 = (v: number): number => (v === 0 ? 0 : v);

function closedForm(spec: SpringSpec, t: number): { x: number; v: number } {
  const omega = (2 * (spec.response ?? 1)) / spec.smoothTime;
  const y0 = spec.from - spec.to;
  const c = spec.velocity0 + omega * y0;
  const e = Math.exp(-omega * t);
  return {
    x: spec.to + (y0 + c * t) * e,
    v: (spec.velocity0 - omega * c * t) * e,
  };
}

function assertTrajectoryShape(r: SpringTrajectory, spec: SpringSpec): void {
  assert.equal(r.steps, spec.steps);
  assert.equal(r.dt, spec.dt);
  assert.equal(r.xs.length, spec.steps + 1);
  assert.equal(r.vs.length, spec.steps + 1);
  for (let i = 0; i <= spec.steps; i++) {
    assert.ok(Number.isFinite(r.xs[i]!) && Number.isFinite(r.vs[i]!), `sample ${i} finite`);
  }
  assert.equal(r.clamped, r.clampedSteps.length > 0);
  assert.equal(r.clampedCount, r.clampedSteps.length);
  assert.equal(r.positionTolerance, SPRING_LIMITS.settlePositionTolerance);
  assert.equal(r.velocityTolerance, SPRING_LIMITS.settleVelocityTolerance);
  for (let i = 1; i < r.clampedSteps.length; i++) {
    assert.ok(r.clampedSteps[i]! > r.clampedSteps[i - 1]!, "clampedSteps sorted unique");
  }
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.xs) && Object.isFrozen(r.vs) && Object.isFrozen(r.clampedSteps));
  assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
}

test("SP1: closed-form critical spring oracle with default and explicit response", () => {
  const specs: SpringSpec[] = [
    { from: -2, to: 3, velocity0: 4, smoothTime: 0.7, dt: 0.03, steps: 25 },
    { from: 5, to: 1, velocity0: -2.5, smoothTime: 0.4, dt: 0.02, steps: 40, response: 1.5 },
    { from: 0, to: 1, velocity0: 0, smoothTime: 0.5, dt: 0.01, steps: 300 },
  ];
  for (const spec of specs) {
    const r = springTrajectory(spec);
    assertTrajectoryShape(r, spec);
    assert.equal(r.clamped, false);
    assert.deepEqual(r.clampedSteps, []);
    assert.equal(r.precision, "approximate");
    assert.ok(r.method.includes("critically damped"));
    assert.ok(close(r.xs[0]!, spec.from));
    assert.ok(close(r.vs[0]!, spec.velocity0));
    for (let i = 0; i <= spec.steps; i++) {
      const oracle = closedForm(spec, i * spec.dt);
      assert.ok(close(r.xs[i]!, oracle.x, 1e-11), `x[${i}] ${r.xs[i]} vs ${oracle.x}`);
      assert.ok(close(r.vs[i]!, oracle.v, 1e-11), `v[${i}] ${r.vs[i]} vs ${oracle.v}`);
    }
  }
});

test("SP2: matched-time frame-rate independence without binding maxSpeed", () => {
  const base = { from: 0, to: 1, velocity0: 0.75, smoothTime: 0.6 };
  const fine = springTrajectory({ ...base, dt: 0.005, steps: 200 }); // T = 1.0
  const mid = springTrajectory({ ...base, dt: 0.01, steps: 100 });
  const coarse = springTrajectory({ ...base, dt: 0.02, steps: 50 });
  assert.equal(fine.xs.length, 201);
  for (let i = 0; i <= 50; i++) {
    assert.ok(close(mid.xs[i]!, fine.xs[i * 2]!, 1e-11), `x at ${i * 0.02}`);
    assert.ok(close(mid.vs[i]!, fine.vs[i * 2]!, 1e-11), `v at ${i * 0.02}`);
    assert.ok(close(coarse.xs[i]!, fine.xs[i * 4]!, 1e-11), `coarse x at ${i * 0.02}`);
    assert.ok(close(coarse.vs[i]!, fine.vs[i * 4]!, 1e-11), `coarse v at ${i * 0.02}`);
  }
});

test("SP3: settlement index is the first sample inside both tolerances or null", () => {
  const spec: SpringSpec = { from: 0, to: 1, velocity0: 0, smoothTime: 0.5, dt: 0.01, steps: 400 };
  const r = springTrajectory(spec);
  let expected: number | null = null;
  for (let i = 0; i <= spec.steps; i++) {
    if (
      Math.abs(r.xs[i]! - spec.to) <= SPRING_LIMITS.settlePositionTolerance &&
      Math.abs(r.vs[i]!) <= SPRING_LIMITS.settleVelocityTolerance
    ) {
      expected = i;
      break;
    }
  }
  assert.equal(r.settledStep, expected);
  assert.ok(expected !== null && expected > 0, "unit spring settles within 4 s");

  // Not enough steps: settledStep stays null honestly.
  const short = springTrajectory({ from: 0, to: 1, velocity0: 0, smoothTime: 0.5, dt: 0.01, steps: 2 });
  assert.equal(short.settledStep, null);
  // Already at target at rest: settled at step 0.
  const atRest = springTrajectory({ from: 2, to: 2, velocity0: 0, smoothTime: 0.5, dt: 0.01, steps: 0 });
  assert.equal(atRest.xs.length, 1);
  assert.equal(atRest.settledStep, 0);
  assert.equal(atRest.clamped, false);
});

test("SP4: maxSpeed caps velocity and per-step displacement with explicit clampedSteps", () => {
  const spec: SpringSpec = {
    from: 0,
    to: 1,
    velocity0: 10,
    smoothTime: 0.2,
    maxSpeed: 2,
    dt: 0.01,
    steps: 200,
  };
  const r = springTrajectory(spec);
  assertTrajectoryShape(r, spec);
  assert.equal(r.clamped, true);
  assert.deepEqual(r.clampedSteps, [...r.clampedSteps].sort((a, b) => a - b));
  assert.ok(r.clampedSteps.includes(0), "initial velocity above cap is reported at step 0");
  assert.ok(close(r.vs[0]!, 2), "initial velocity clamped to maxSpeed");
  for (let i = 0; i <= spec.steps; i++) {
    assert.ok(Math.abs(r.vs[i]!) <= spec.maxSpeed! + 1e-12, `|v[${i}]| ${Math.abs(r.vs[i]!)} <= maxSpeed`);
    if (i > 0) {
      const dx = Math.abs(r.xs[i]! - r.xs[i - 1]!);
      assert.ok(dx <= spec.maxSpeed! * spec.dt + 1e-12, `|dx[${i}]| ${dx} <= maxSpeed*dt`);
    }
  }
  // A cap that never binds is not reported and leaves the analytic trajectory.
  const looseSpec: SpringSpec = { from: 0, to: 1, velocity0: 0, smoothTime: 0.5, maxSpeed: 100, dt: 0.02, steps: 20 };
  const loose = springTrajectory(looseSpec);
  assert.equal(loose.clamped, false);
  assert.deepEqual(loose.clampedSteps, []);
  const analytic = closedForm(looseSpec, 0.2);
  assert.ok(close(loose.xs[10]!, analytic.x, 1e-11));
});

test("SP5: maxSpeed=0 freezes motion and reports every clamped step; replay is identical", () => {
  const spec: SpringSpec = { from: 0, to: 1, velocity0: 3, smoothTime: 0.5, maxSpeed: 0, dt: 0.05, steps: 12 };
  const r = springTrajectory(spec);
  assertTrajectoryShape(r, spec);
  assert.equal(r.clamped, true);
  assert.deepEqual(r.clampedSteps, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(r.clampedCount, 13);
  assert.ok(r.xs.every((x) => x === 0));
  assert.ok(r.vs.every((v) => v === 0));
  assert.equal(r.settledStep, null);
  assert.deepEqual(springTrajectory(spec), r);
  assert.equal(spec.from, 0);
});

test("SP6: spring input validation and bounds", () => {
  const base: SpringSpec = { from: 0, to: 1, velocity0: 0, smoothTime: 0.5, dt: 0.01, steps: 10 };
  assert.throws(() => springTrajectory(null as unknown as SpringSpec), throwsCode("BAD_INPUT"));
  assert.throws(() => springTrajectory({ ...base, from: Number.NaN }), throwsCode("NON_FINITE"));
  assert.throws(() => springTrajectory({ ...base, to: Number.POSITIVE_INFINITY }), throwsCode("NON_FINITE"));
  assert.throws(() => springTrajectory({ ...base, velocity0: Number.NaN }), throwsCode("NON_FINITE"));
  assert.throws(() => springTrajectory({ ...base, smoothTime: Number.NaN }), throwsCode("NON_FINITE"));
  assert.throws(() => springTrajectory({ ...base, dt: Number.NaN }), throwsCode("NON_FINITE"));
  assert.throws(() => springTrajectory({ ...base, smoothTime: 0 }), throwsCode("RANGE"));
  assert.throws(() => springTrajectory({ ...base, smoothTime: -1 }), throwsCode("RANGE"));
  assert.throws(() => springTrajectory({ ...base, dt: 0 }), throwsCode("RANGE"));
  assert.throws(() => springTrajectory({ ...base, dt: -0.1 }), throwsCode("RANGE"));
  assert.throws(() => springTrajectory({ ...base, steps: -1 }), throwsCode("BAD_COUNT"));
  assert.throws(() => springTrajectory({ ...base, steps: 1.5 }), throwsCode("BAD_COUNT"));
  assert.throws(() => springTrajectory({ ...base, steps: SPRING_LIMITS.maxSteps + 1 }), throwsCode("SIZE_LIMIT"));
  assert.throws(() => springTrajectory({ ...base, maxSpeed: -1 }), throwsCode("RANGE"));
  assert.throws(() => springTrajectory({ ...base, maxSpeed: Number.NaN }), throwsCode("NON_FINITE"));
  assert.throws(() => springTrajectory({ ...base, response: 0 }), throwsCode("RANGE"));
  assert.throws(() => springTrajectory({ ...base, response: -1 }), throwsCode("RANGE"));
  assert.throws(() => springTrajectory({ ...base, response: Number.NaN }), throwsCode("NON_FINITE"));
  // -0 normalization in output.
  const z = springTrajectory({ from: -0, to: 0, velocity0: -0, smoothTime: 1, dt: 0.1, steps: 1 });
  assert.equal(Object.is(z.xs[0], 0), true);
  assert.equal(Object.is(z.vs[0], 0), true);
  assert.ok(close(-0, pos0(-0)));
});
