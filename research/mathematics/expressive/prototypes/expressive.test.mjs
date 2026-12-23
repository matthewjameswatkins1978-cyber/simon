// SIMON-EXPRESSIVE-MATHS-001 — independent mathematical tests and failure conditions.
// Run: node --test research/mathematics/expressive/prototypes/expressive.test.mjs
import assert from "node:assert/strict";
import test from "node:test";

import {
  EXPRESSIVE_LIMITS,
  driftPhaseControl,
  gestureControl,
  memoryControl,
} from "./mechanisms.mjs";

const close = (a, b, tolerance = 1e-12) => {
  assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b} within ${tolerance}`);
};

test("gesture matches the independent analytic underdamped solution after an impulse", () => {
  const omega0 = 8;
  const gamma = 1.6;
  const wd = Math.sqrt(omega0 * omega0 - gamma * gamma);
  const dt = 1 / 120;
  const velocityScale = 8;
  const dv = 6;
  const start = 24;
  const g = gestureControl({
    omega0,
    gamma,
    dt,
    steps: 360,
    velocityScale,
    events: [{ step: start, dv }, { step: 168, interrupt: true }, { step: 216, dv: 4 }],
  });
  assert.equal(g.x.control.length, 361);
  assert.equal(g.velocity.control.length, 361);
  assert.ok(Object.isFrozen(g));
  assert.ok(Object.isFrozen(g.x));
  assert.ok(Object.isFrozen(g.x.control));
  assert.ok(Object.isFrozen(g.x.control[start]));

  for (let i = start; i < 168; i++) {
    const tau = (i - start) * dt;
    const decay = Math.exp(-gamma * tau);
    const expectedX = (dv / wd) * decay * Math.sin(wd * tau);
    const expectedV = dv * decay * (Math.cos(wd * tau) - (gamma / wd) * Math.sin(wd * tau));
    close(g.x.control[i].x, expectedX, 1e-11);
    close(g.velocity.control[i].x, expectedV / velocityScale, 1e-11);
    close(g.x.control[i].envelope, Math.exp(-gamma * tau), 1e-12);
  }

  for (let i = 168; i < 216; i++) {
    assert.equal(g.x.control[i].x, 0);
    assert.equal(g.velocity.control[i].x, 0);
    close(g.x.control[i].envelope, Math.exp(-gamma * (i - 168) * dt), 1e-12);
  }
  assert.equal(g.metrics.interruptions, 1);
  assert.equal(g.metrics.impulses, 2);
  assert.ok(g.metrics.peakAbsX <= 1);
  assert.ok(g.metrics.signChanges >= 2);
  assert.equal(g.metrics.overshoot, true);
});

test("gesture is deterministic, exact at the first kick sample and refuses invalid domains", () => {
  const spec = {
    omega0: 7.2,
    gamma: 1.35,
    dt: 1 / 60,
    steps: 480,
    velocityScale: 8,
    events: [{ step: 30, dv: 6 }, { step: 240, dv: -3 }],
  };
  const a = gestureControl(spec);
  const b = gestureControl(spec);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.x.control[30].x, 0);
  close(a.velocity.control[30].x, 6 / 8, 0);
  assert.throws(() => gestureControl({ ...spec, gamma: 7.2 }), /RANGE/);
  assert.throws(() => gestureControl({ ...spec, gamma: -0.01 }), /RANGE/);
  assert.throws(() => gestureControl({ ...spec, dt: 0 }), /RANGE/);
  assert.throws(() => gestureControl({ ...spec, steps: 0 }), /RANGE/);
  assert.throws(() => gestureControl({ ...spec, steps: EXPRESSIVE_LIMITS.maxSteps + 1 }), /RANGE/);
  assert.throws(() => gestureControl({ ...spec, events: [{ step: 2, dv: 1 }, { step: 2, dv: 2 }] }), /BAD_INPUT/);
  assert.throws(() => gestureControl({ ...spec, events: [{ step: 999, dv: 1 }] }), /RANGE/);
  assert.throws(() => gestureControl({ ...spec, events: [{ step: 3, interrupt: true, dv: 1 }] }), /BAD_INPUT/);
  // A deliberately too-small velocity scale refuses rather than silently clamping.
  assert.throws(() => gestureControl({ ...spec, velocityScale: 0.1 }), /RANGE/);
});

test("memory impulse response matches the closed-form geometric retention oracle", () => {
  const decay = 0.9;
  const rho = decay;
  const threshold = 0.2;
  const dt = 0.1;
  const start = 5;
  const drive = 0.5;
  const m = memoryControl({
    decay,
    angle: 0,
    scale: 1,
    threshold,
    dt,
    steps: 30,
    events: [{ step: start, x: drive, y: 0 }],
  });
  assert.equal(m.x.control.length, 31);
  assert.ok(Object.isFrozen(m.retention.control[10]));
  for (let i = 0; i < start; i++) {
    assert.equal(m.x.control[i].x, 0);
    assert.equal(m.y.control[i].x, 0);
  }
  let eroded = 0;
  for (let i = start; i <= 30; i++) {
    const retained = Math.pow(rho, i - start);
    const expected = drive * retained;
    close(m.x.control[i].x, expected, 1e-14);
    assert.equal(m.y.control[i].x, 0);
    close(m.retention.control[i].x, retained, 1e-14);
    close(m.x.control[i].envelope, retained, 1e-14);
    if (retained < threshold) eroded++;
  }
  assert.equal(m.metrics.erodedSamples, eroded);
  assert.equal(m.metrics.threshold, threshold);
  assert.ok(m.metrics.erodedSamples > 0);
  assert.ok(Math.abs(m.metrics.fixedPointResidual) < 1e-15);
});

test("memory rotation composes exact quarter turns with contraction and refuses non-contractive maps", () => {
  const decay = 0.8;
  const m = memoryControl({
    decay,
    angle: Math.PI / 2,
    scale: 1,
    dt: 0.25,
    steps: 4,
    x0: 1,
    y0: 0,
  });
  close(m.x.control[1].x, 0, 1e-15);
  close(m.y.control[1].x, decay, 1e-15);
  close(m.x.control[2].x, -decay * decay, 1e-15);
  close(m.y.control[2].x, 0, 1e-15);
  close(m.x.control[4].x, decay ** 4, 1e-15);
  assert.equal(m.metrics.drives, 0);
  close(m.metrics.finalRadius, decay ** 4, 1e-15);
  assert.throws(() => memoryControl({ decay: 1, scale: 1 }), /contractive memory/);
  assert.throws(() => memoryControl({ decay: 0.99, scale: 1.02 }), /contractive memory/);
  assert.throws(() => memoryControl({ threshold: 1.1 }), /RANGE/);
  assert.throws(() => memoryControl({ events: [{ step: 0, x: 1, y: 0 }] }), /RANGE/);
  assert.throws(() => memoryControl({ events: [{ step: 2, x: 1.5, y: 0 }] }), /RANGE/);
  // A drive that would push a component outside [-1,1] refuses the whole record.
  assert.throws(() => memoryControl({ decay: 0.99, angle: 0, steps: 3, events: [{ step: 1, x: 1, y: 1 }], x0: 1, y0: 1 }), /RANGE/);
});

test("drift is bounded, correlated, seeded and reproduces its independent phase formula", () => {
  const spec = {
    seed: 2026,
    persistence: 0.92,
    innovation: 0.06,
    bound: 0.5,
    dt: 1 / 120,
    steps: 2400,
    phaseHz: 0.137,
    phaseOffsetTurns: 0.11,
    phaseCoupling: 0.35,
  };
  const a = driftPhaseControl(spec);
  const b = driftPhaseControl(spec);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.drift.control.length, spec.steps + 1);
  let sumSq = 0;
  let lag = 0;
  let previous = null;
  for (let i = 0; i <= spec.steps; i++) {
    const d = a.drift.control[i].x;
    assert.ok(Math.abs(d) <= spec.bound + 1e-15);
    assert.ok(Math.abs(d) <= 1);
    assert.ok(a.drift.control[i].envelope >= 0 && a.drift.control[i].envelope <= 1);
    sumSq += d * d;
    if (previous !== null) lag += d * previous;
    previous = d;
    const t = i * spec.dt;
    const expectedX = Math.sin(2 * Math.PI * spec.phaseHz * t + 2 * Math.PI * spec.phaseOffsetTurns);
    const expectedY = Math.sin(
      3 * Math.PI * spec.phaseHz * t +
        2 * Math.PI * (spec.phaseOffsetTurns / 2 + spec.phaseCoupling * d),
    );
    close(a.phaseX.control[i].x, expectedX, 1e-14);
    close(a.phaseY.control[i].x, expectedY, 1e-14);
    assert.equal(a.phaseX.control[i].envelope, 1);
  }
  const correlation = lag / sumSq;
  assert.ok(correlation > 0.75, `expected strong lag-1 correlation, got ${correlation}`);
  const beatSeconds = 60 / 84;
  const ratio = a.metrics.independentPeriodSec / beatSeconds;
  assert.ok(Math.abs(ratio - Math.round(ratio)) > 0.1, "visual phase period must not be an integer beat multiple");
  assert.throws(() => driftPhaseControl({ ...spec, persistence: 1 }), /RANGE/);
  assert.throws(() => driftPhaseControl({ ...spec, bound: 1.01 }), /RANGE/);
  assert.throws(() => driftPhaseControl({ ...spec, bound: 0 }), /RANGE/);
  assert.throws(() => driftPhaseControl({ ...spec, phaseHz: 0 }), /RANGE/);
  assert.throws(() => driftPhaseControl({ ...spec, seed: 1.5 }), /BAD_SEED/);
  assert.throws(() => driftPhaseControl({ ...spec, steps: EXPRESSIVE_LIMITS.maxSteps + 1 }), /RANGE/);
});

test("all three mechanisms respect the shared 4096-point cost ceiling", () => {
  const max = EXPRESSIVE_LIMITS.maxSteps;
  const g = gestureControl({ velocityScale: 32, steps: max, events: [{ step: 100, dv: 2 }] });
  const m = memoryControl({ x0: 0.2, y0: 0.1, decay: 0.9, steps: max });
  const d = driftPhaseControl({ steps: max, bound: 0.5 });
  assert.equal(g.x.control.length, 4096);
  assert.equal(g.velocity.control.length, 4096);
  assert.equal(m.x.control.length, 4096);
  assert.equal(m.y.control.length, 4096);
  assert.equal(m.retention.control.length, 4096);
  assert.equal(d.drift.control.length, 4096);
  assert.equal(d.phaseX.control.length, 4096);
  assert.equal(d.phaseY.control.length, 4096);
  assert.equal(EXPRESSIVE_LIMITS.maxPoints, 4096);
});
