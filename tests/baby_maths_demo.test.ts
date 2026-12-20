// SIMON-BABY-MATHS-001 tests: the examples/baby/maths demo pipeline, replayed
// from src so the artifacts' claims are regression-checked. Deterministic:
// no golden fingerprint (refactors would break it); instead every claim is
// recomputed and re-verified independently.
import test from "node:test";
import assert from "node:assert/strict";

import {
  validateField,
  evalFieldTree,
  fieldGradient,
  runOscillator,
  sampleFieldLowDisc,
  sampleUniform,
  fitField,
  fftReal,
  summarize,
  explainFit,
  explainGradient,
  explainTrajectory,
  dampedControl,
  analyzeSpectrum,
  traceControl,
  fieldAlongPath,
  canonical,
  fingerprint,
  type FieldNode,
  type FieldFitSpec,
} from "../src/baby/maths/index.js";

// the demo's field: f(x, y) = 0.5*x^2 + sin(y)
const field: FieldNode = { op: "add", args: [
  { op: "mul", args: [{ op: "const", args: [0.5] }, { op: "mul", args: [{ op: "coord", args: [0] }, { op: "coord", args: [0] }] }] },
  { op: "sin", args: [{ op: "coord", args: [1] }] },
] };

test("D1: demo field value and gradient match analytic oracles", () => {
  validateField(field, 2);
  const value = evalFieldTree(field, [2, 1], 2);
  assert.ok(typeof value === "number");
  const oracle = 0.5 * 4 + Math.sin(1);
  assert.ok(Math.abs(value - oracle) <= 1e-15, `value ${value} vs ${oracle}`);
  assert.ok(Math.abs(value - 2.8414709848078967) <= 1e-12, "demo narration value");

  const grad = fieldGradient(field, [2, 1], 2);
  assert.ok(Math.abs(grad[0]! - 2) <= 1e-12, "d/dx 0.5x^2 = x = 2");
  assert.ok(Math.abs(grad[1]! - Math.cos(1)) <= 1e-12, "d/dy sin(y) = cos(1) = 0.540302...");
});

test("D2: demo oscillator and its honest drift report", () => {
  const dt = 1 / 128;
  const traj = runOscillator({ omega0: 2.5, gamma: 0.35, dt, x0: 1, v0: 0 }, 256);
  assert.equal(traj.xs.length, 257);
  assert.ok(Math.abs(traj.xs[0]! - 1) <= 1e-12, "starts at x0");
  // rotation cell: radius drift stays at rounding level for this run
  assert.ok(traj.radiusDrift <= 1e-9, `radius drift tiny: ${traj.radiusDrift}`);
  // analytic envelope: r0 * e^{-gamma*t}, r0 the phase-plane start radius
  const r0 = Math.hypot(traj.xs[0]!, traj.ys[0]!);
  assert.ok(Math.abs(traj.envelopeFinal - r0 * Math.exp(-0.35 * 2)) <= 1e-12, `envelope ${traj.envelopeFinal} vs ${r0 * Math.exp(-0.35 * 2)}`);
  const rep = explainTrajectory(traj);
  assert.ok(rep.caveats.some((s) => s.includes("rotation") || s.includes("drift")));
});

test("D3: demo coverage, jitter and the field-fit/1 recovery", () => {
  const lds = sampleFieldLowDisc(field, 2, { count: 64, domain: { lo: [0, 0], hi: [2, 2] } });
  assert.equal(lds.points.length, 64);

  const jitter = sampleUniform(42, 16, -1, 1);
  assert.equal(jitter.values.length, 16);
  assert.ok(jitter.values.every((v) => v >= -1 && v < 1));

  const fitExpr: FieldNode = { op: "sub", args: [
    { op: "add", args: [
      { op: "mul", args: [{ op: "coord", args: [2] }, { op: "coord", args: [0] }] },
      { op: "coord", args: [3] },
    ] },
    { op: "coord", args: [1] },
  ] };
  const targets = [-3, -2.25, -1.5, -0.75, 0, 0.75, 1.5, 2.25, 3].map((x) => [x, 2 * x + 1]);
  const spec: FieldFitSpec = { field: fitExpr, pointDim: 2, paramDim: 2, targets, init: [0, 0] };
  const fit = fitField(spec);
  assert.equal(fit.status, "CONVERGED");
  assert.ok(Math.abs(fit.params![0]! - 2) <= 1e-6, `slope ${fit.params![0]}`);
  assert.ok(Math.abs(fit.params![1]! - 1) <= 1e-6, `intercept ${fit.params![1]}`);
  const rep = explainFit(fit);
  assert.equal(rep.precision, "rounding-level", "converged fits are rounding-level");
  assert.ok(rep.caveats.some(() => true) && rep.caveats.length > 0);
});

test("D4: demo spectrum and the control-signal carrier", () => {
  const traj = runOscillator({ omega0: 2.5, gamma: 0.35, dt: 1 / 128, x0: 1, v0: 0 }, 256);
  const spectrum = fftReal(traj.xs.slice(0, 256));
  assert.equal(spectrum.length, 256);

  // independent oracle: the DC bin is the plain sum of the (real) window
  const sum = traj.xs.slice(0, 256).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(spectrum[0]!.re - sum) <= 1e-9, `DC ${spectrum[0]!.re} vs sum ${sum}`);

  // dominant non-DC bin -> carrier frequency (independently recomputed)
  let domBin = 1;
  let domMag = -1;
  for (let k = 1; k < 256; k++) {
    const z = spectrum[k]!;
    const mag = Math.hypot(z.re, z.im);
    if (mag > domMag) { domMag = mag; domBin = k; }
  }
  const carrierHz = (domBin * 128) / 256;
  assert.ok(Math.abs(carrierHz - 0.5) < 1e-12, `demo carrier 0.5 Hz, recomputed ${carrierHz}`);
  assert.ok(domMag > 128 * 0.02, "dominant bin carries a real share of the window energy");
});

test("D5: demo evidence bundle is canonical, fingerprinted and replayable", () => {
  // exactly the bundle the demo writes; recomputed from scratch
  const traj = runOscillator({ omega0: 2.5, gamma: 0.35, dt: 1 / 128, x0: 1, v0: 0 }, 256);
  const evidence = {
    kind: "baby.maths.lab-run.v1",
    trajectory: { gamma: traj.gamma, steps: traj.steps, radiusDrift: traj.radiusDrift },
    gradient: fieldGradient(field, [2, 1], 2),
  };
  const json = canonical(evidence);
  // deterministic replay: two runs produce identical canonical bytes
  const traj2 = runOscillator({ omega0: 2.5, gamma: 0.35, dt: 1 / 128, x0: 1, v0: 0 }, 256);
  assert.deepEqual(
    canonical({ kind: "baby.maths.lab-run.v1", trajectory: { gamma: traj2.gamma, steps: traj2.steps, radiusDrift: traj2.radiusDrift }, gradient: fieldGradient(field, [2, 1], 2) }),
    json,
    "canonical replay byte-equal"
  );
  // fingerprint stability: same bytes, same fingerprint
  assert.equal(fingerprint(evidence), fingerprint(JSON.parse(json)));
  // the explain() surface used by the narration is frozen
  const rep = explainGradient(field, [2, 1], fieldGradient(field, [2, 1], 2), 2);
  assert.ok(Object.isFrozen(rep));
  assert.deepEqual(JSON.parse(JSON.stringify(rep)), rep);
});

test("D6: demo summary numbers stay honest", () => {
  const traj = runOscillator({ omega0: 2.5, gamma: 0.35, dt: 1 / 128, x0: 1, v0: 0 }, 256);
  const s = summarize(traj.xs);
  assert.equal(s.count, 257);
  // damped cos starts at 1 and stays <= 1 in magnitude; mean must be within the range
  assert.ok(s.min <= s.mean && s.mean <= s.max, "mean inside [min, max]");
  assert.ok(s.max <= 1 + 1e-12, "no amplitude invention");
});

test("D7: demo control signal is the one-call generator record, closed-form checked", () => {
  const dt = 1 / 128;
  const steps = 256;
  const signal = dampedControl({ omega0: 2.5, gamma: 0.35, dt, steps, x0: 1, v0: 0 });
  assert.equal(signal.kind, "baby.maths.control-signal.v1");
  assert.ok(Object.isFrozen(signal));
  // independent oracle: closed-form underdamped solution for x(t)/r0.
  // The rotation cell bakes the quadrature state y0 = (v0 + gamma*x0)/wd, so
  // x(t) = e^(-gamma*t) * (x0*cos(wd*t) + y0*sin(wd*t)) and r0 = hypot(x0, y0).
  const gamma = 0.35;
  const omega0 = 2.5;
  const wd = Math.sqrt(omega0 * omega0 - gamma * gamma);
  const y0 = (0 + gamma * 1) / wd;
  const r0 = Math.hypot(1, y0);
  assert.equal(signal.control.length, steps + 1);
  for (let i = 0; i <= 8; i++) {
    const t = i * dt;
    const closed = (Math.exp(-gamma * t) * (Math.cos(wd * t) + y0 * Math.sin(wd * t))) / r0;
    const p = signal.control[i]!;
    assert.ok(Math.abs(p.x - closed) < 1e-9, `x[${i}] ${p.x} vs closed form ${closed}`);
    assert.ok(Math.abs(p.envelope - Math.exp(-gamma * t)) < 1e-12, "analytic envelope");
  }
  // carrier honesty: analytic underdamped frequency, not an FFT bin guess
  assert.ok(signal.carrierHz !== undefined, "dampedControl always carries a carrier");
  assert.ok(Math.abs(signal.carrierHz! - wd / (2 * Math.PI)) < 1e-12);
});

test("D8: demo analysis section — the bounded analyzer agrees with the demo carrier", () => {
  const dt = 1 / 128;
  const traj = runOscillator({ omega0: 2.5, gamma: 0.35, dt, x0: 1, v0: 0 }, 256);
  const window = traj.xs.slice(0, 256);
  const analysis = analyzeSpectrum(window, { sampleRateHz: 128, windowSize: 256, topK: 2 });
  assert.equal(analysis.kind, "baby.maths.spectrum-analysis.v1");
  assert.equal(analysis.frames.length, 1, "hop 128 stays inside one FULL window: no partial-tail claims");
  const first = analysis.frames[0]!;
  assert.ok(Math.abs(first.tStart) < 1e-12);
  assert.ok(first.rms > 0.2, "decaying cosine carries real energy");
  const dom0 = first.dominant[0]!;
  const analyticHz = Math.sqrt(2.5 * 2.5 - 0.35 * 0.35) / (2 * Math.PI);
  const binHz = 128 / 256;
  // the estimate must land between the FFT argmax bin and the analytic carrier:
  // within one bin width of the analytic value on either side
  assert.ok(Math.abs(dom0.hz - analyticHz) <= binHz, `estimate ${dom0.hz} vs analytic ${analyticHz}, bin ${binHz}`);
  assert.ok(dom0.magnitude > 0.5 && dom0.magnitude < 1.05, `r0-normalised magnitude ${dom0.magnitude}`);
  assert.ok(first.dominant[1] === undefined || first.dominant.length <= 2, "topK caps, not pads");
});

test("D9: demo traces — circle record and path samples match hand oracles", () => {
  const dt = 1 / 128;
  const trace = traceControl({ path: "circle", radius: 0.6, freqHz: 1, dt, steps: 64 });
  assert.equal(trace.kind, "baby.maths.trace.v1");
  assert.equal(trace.x.carrierHz, 1);
  assert.equal(trace.x.control.length, 65);
  for (let i = 0; i <= 16; i += 4) {
    const th = 2 * Math.PI * (i * dt); // hand oracle: direct cos/sin, no trace code
    assert.ok(Math.abs(trace.x.control[i]!.x - 0.6 * Math.cos(th)) < 1e-12, `x[${i}]`);
    assert.ok(Math.abs(trace.y.control[i]!.x - 0.6 * Math.sin(th)) < 1e-12, `y[${i}]`);
  }
  const along = fieldAlongPath(field, { path: "circle", radius: 0.6, freqHz: 1, dt, steps: 64 });
  assert.equal(along.kind, "baby.maths.path-samples.v1");
  assert.equal(along.samples.length, 65);
  assert.equal(along.field.sort, "S");
  for (let i = 0; i <= 64; i += 16) {
    const th = 2 * Math.PI * (i * dt);
    const x = 0.6 * Math.cos(th);
    const y = 0.6 * Math.sin(th);
    const want = 0.5 * x * x + Math.sin(y); // f(x, y) = 0.5x^2 + sin(y), by hand
    const got = along.samples[i]!.value as number;
    assert.ok(Math.abs(got - want) < 1e-12, `sample ${i}: ${got} vs ${want}`);
  }
  // the same dt grid as the oscillator section: coupling is instant-by-order
  assert.ok(Math.abs(trace.x.control[32]!.t - 0.25) < 1e-12, "t grid shared with the lab");
});
