// SIMON-BABY-MATHS-002 batch 1 tests: control-signal.v1 generators.
// Oracles are independent where it matters: LFO points are recomputed from
// the analytic formulas, the jitter walk replays an independently
// reimplemented Mulberry32 stream (the public std algorithm), and the damped
// signal is checked against the closed-form underdamped solution (a different
// formula than the rotation cell uses). Refusals assert explicit codes.
import test from "node:test";
import assert from "node:assert/strict";

import {
  CONTROL_LIMITS,
  lfoControl,
  adsrControl,
  rampControl,
  jitterWalkControl,
  dampedControl,
  type ControlSignalV1,
} from "../src/baby/maths/control.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean => e instanceof DataBoundaryError && e.code === code;

const wireOk = (s: ControlSignalV1, expectedPoints: number): void => {
  assert.equal(s.kind, "baby.maths.control-signal.v1");
  assert.equal(s.precision, "approximate");
  assert.ok(Object.isFrozen(s));
  assert.ok(Object.isFrozen(s.control));
  assert.equal(s.control.length, expectedPoints);
  let prevT = -1;
  for (const p of s.control) {
    assert.ok(Object.isFrozen(p));
    assert.equal(typeof p.t, "number");
    assert.equal(typeof p.x, "number");
    assert.equal(typeof p.envelope, "number");
    assert.ok(p.t > prevT, "t must strictly increase");
    assert.ok(Number.isFinite(p.t) && Number.isFinite(p.x) && Number.isFinite(p.envelope));
    prevT = p.t;
  }
  assert.deepEqual(s, JSON.parse(JSON.stringify(s)), "JSON round trip");
};

// ---------------------------------------------------------------------------
// lfoControl
// ---------------------------------------------------------------------------

test("C1: sine LFO matches the analytic recomputation point for point", () => {
  const f = 1.5;
  const amp = 0.6;
  const dt = 1 / 64;
  const phase = 0.13;
  const offset = 0.25;
  const steps = 128;
  const s = lfoControl({ waveform: "sine", freqHz: f, amp, dt, steps, phaseTurns: phase, offset });
  wireOk(s, steps + 1);
  assert.equal(s.generator, "lfo");
  assert.equal(s.carrierHz, f);
  const twoPi = 2 * Math.PI;
  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    const expected = offset + amp * Math.sin(twoPi * f * t + twoPi * phase);
    assert.equal(s.control[i]!.x, expected, `sine point ${i}`);
    assert.equal(s.control[i]!.envelope, 1);
  }
});

test("C1: triangle and square LFOs match unified analytic oracles and stay in [-1, 1]", () => {
  const f = 0.8;
  const amp = 0.9;
  const dt = 1 / 32;
  const steps = 64;
  const tri = lfoControl({ waveform: "triangle", freqHz: f, amp, dt, steps });
  const sq = lfoControl({ waveform: "square", freqHz: f, amp, dt, steps });
  const twoPi = 2 * Math.PI;
  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    const theta = twoPi * f * t;
    const frac = theta / twoPi - Math.floor(theta / twoPi);
    const triOracle = frac < 0.5 ? 4 * frac - 1 : 3 - 4 * frac;
    const sqOracle = frac < 0.5 ? 1 : -1;
    assert.equal(tri.control[i]!.x, amp * triOracle, `triangle point ${i}`);
    assert.equal(sq.control[i]!.x, amp * sqOracle, `square point ${i}`);
    assert.ok(Math.abs(tri.control[i]!.x) <= 1 && Math.abs(sq.control[i]!.x) <= 1);
  }
});

test("C1: LFO determinism, boundary refusal codes, and the offset clamp rule", () => {
  const spec = { waveform: "sine" as const, freqHz: 0.25, amp: 0.5, dt: 0.1, steps: 16 };
  assert.deepEqual(lfoControl(spec), lfoControl(spec), "identical spec replays identically");
  assert.throws(() => lfoControl({ ...spec, waveform: "sawtooth" as never }), throwsCode("BAD_WAVEFORM"));
  assert.throws(() => lfoControl({ ...spec, amp: 1.2 }), throwsCode("RANGE"));
  assert.throws(() => lfoControl({ ...spec, amp: 0 }), throwsCode("RANGE"));
  assert.throws(() => lfoControl({ ...spec, freqHz: 0 }), throwsCode("RANGE"));
  assert.throws(() => lfoControl({ ...spec, offset: 0.6 }), throwsCode("RANGE")); // |0.6| + 0.5 > 1
  assert.throws(() => lfoControl({ ...spec, dt: 0 }), throwsCode("BAD_DT"));
  assert.throws(() => lfoControl({ ...spec, steps: 0 }), throwsCode("BAD_COUNT"));
  assert.throws(
    () => lfoControl({ ...spec, steps: CONTROL_LIMITS.maxSteps + 1 }),
    throwsCode("BAD_COUNT")
  );
});

// ---------------------------------------------------------------------------
// adsrControl
// ---------------------------------------------------------------------------

test("C2: ADSR envelope matches an independent piecewise evaluation on grid boundaries", () => {
  const dt = 0.25;
  const a = 0.5;
  const d = 0.5;
  const su = 1.0;
  const r = 1.0;
  const sustain = 0.5;
  const level = 0.8;
  const s = adsrControl({ attackT: a, decayT: d, sustainT: su, releaseT: r, sustain, dt, level });
  wireOk(s, s.control.length);
  const oracle = (t: number): number => {
    if (t < a) return (t / a) * 1;
    if (t < a + d) return 1 + ((t - a) / d) * (sustain - 1);
    if (t < a + d + su) return sustain;
    if (t < a + d + su + r) return sustain + ((t - (a + d + su)) / r) * (0 - sustain);
    return 0;
  };
  for (const p of s.control) {
    assert.ok(Math.abs(p.envelope - oracle(p.t)) < 1e-12, `envelope at t=${p.t}`);
    assert.equal(p.x, level, "carrier x stays at level");
    assert.ok(p.envelope >= 0 && p.envelope <= 1);
  }
  // Segments land exactly on-grid here: boundary values are honest.
  const at = (t: number) => s.control[Math.round(t / dt)]!.envelope;
  assert.ok(Math.abs(at(a) - 1) < 1e-12);
  assert.ok(Math.abs(at(a + d) - sustain) < 1e-12);
  assert.ok(Math.abs(at(a + d + su + r) - 0) < 1e-12);
});

test("C2: instantaneous attack (attackT = 0) starts at full envelope; overshoot holds 0", () => {
  const dt = 0.31;
  const su = 1;
  const s = adsrControl({ attackT: 0, decayT: 0.5, sustainT: su, releaseT: 0.5, sustain: 0.25, dt });
  assert.equal(s.control[0]!.envelope, 1, "attackT=0 means the envelope starts at the peak");
  const last = s.control[s.control.length - 1]!;
  const total = 0 + 0.5 + su + 0.5;
  assert.ok(last.t > total, "grid overshoots the total duration");
  assert.equal(last.envelope, 0, "overshoot honestly holds the released value 0");
});

test("C2: ADSR refusals are explicit", () => {
  const base = { attackT: 0.1, decayT: 0.1, sustainT: 0.1, releaseT: 0.1, sustain: 0.5, dt: 0.05 };
  assert.throws(() => adsrControl({ ...base, sustain: 1.5 }), throwsCode("RANGE"));
  assert.throws(() => adsrControl({ ...base, sustain: -0.1 }), throwsCode("RANGE"));
  assert.throws(() => adsrControl({ ...base, attackT: -1 }), throwsCode("RANGE"));
  assert.throws(() => adsrControl({ ...base, level: 2 }), throwsCode("RANGE"));
  assert.throws(
    () => adsrControl({ attackT: 0, decayT: 0, sustainT: 0, releaseT: 0, sustain: 0, dt: 0.1 }),
    throwsCode("RANGE")
  );
  assert.throws(
    () => adsrControl({ ...base, dt: 1e-9 }),
    throwsCode("SIZE_LIMIT")
  );
});

// ---------------------------------------------------------------------------
// rampControl
// ---------------------------------------------------------------------------

test("C3: linear ramp endpoints and per-point formula; exponential ramp is geometric", () => {
  const steps = 8;
  const lin = rampControl({ from: 0.1, to: 0.3, dt: 0.25, steps, shape: "linear" });
  wireOk(lin, steps + 1);
  assert.equal(lin.control[0]!.x, 0.1);
  assert.ok(Math.abs(lin.control[steps]!.x - 0.3) < 1e-15, "float interpolation reaches `to` to rounding");
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    assert.ok(Math.abs(lin.control[i]!.x - (0.1 + u * 0.2)) < 1e-15, `linear point ${i}`);
  }
  const exp = rampControl({ from: 1, to: 0.1, dt: 0.25, steps, shape: "exponential" });
  assert.equal(exp.generator, "ramp");
  for (let i = 0; i <= steps; i++) {
    const expected = 1 * Math.pow(0.1, i / steps);
    assert.equal(exp.control[i]!.x, expected, `geometric point ${i}`);
  }
  // decreasing exponential stays inside the endpoint hull
  for (const p of exp.control) assert.ok(p.x <= 1 + 1e-15 && p.x >= 0.1 - 1e-15);
});

test("C3: ramp refusals — outside normalised domain, bad shape, non-positive exponential", () => {
  const base = { from: 0.2, to: 0.8, dt: 0.1, steps: 4 };
  assert.throws(() => rampControl({ ...base, from: -1.5 }), throwsCode("RANGE"));
  assert.throws(() => rampControl({ ...base, to: 1.5 }), throwsCode("RANGE"));
  assert.throws(() => rampControl({ ...base, shape: "scurve" as never }), throwsCode("BAD_INPUT"));
  assert.throws(
    () => rampControl({ ...base, from: -0.5, to: 0.5, shape: "exponential" }),
    throwsCode("RANGE")
  );
});

// ---------------------------------------------------------------------------
// jitterWalkControl
// ---------------------------------------------------------------------------

/** Independent Mulberry32 (public std.rand algorithm) for the walk oracle. */
function oracleStream(seed: number, n: number): number[] {
  const out: number[] = [];
  let s = seed >>> 0;
  for (let i = 0; i < n; i++) {
    const nextSeed = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(nextSeed ^ (nextSeed >>> 15), 1 | nextSeed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const u = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    s = nextSeed;
    out.push(-1 + 2 * u); // stats.sampleUniform(seed, n, -1, 1) convention
  }
  return out;
}

test("C4: seeded jitter walk replays an independent Mulberry32 stream exactly", () => {
  const seed = 42;
  const step = 0.3;
  const dt = 0.01;
  const steps = 64;
  const s = jitterWalkControl({ seed, step, dt, steps, mode: "reflect" });
  wireOk(s, steps + 1);
  assert.equal(s.generator, "jitter-walk");
  assert.equal(s.seed, seed);
  let x = 0;
  const expected = [0];
  const draws = oracleStream(seed, steps);
  for (const d of draws) {
    let y = x + step * d;
    if (y > 1) y = 2 - y;
    if (y < -1) y = -2 - y;
    x = y;
    expected.push(x);
  }
  assert.deepEqual(
    s.control.map((p) => p.x),
    expected,
    "walk reproduces the independent stream + fold oracle"
  );
  for (const p of s.control) assert.ok(Math.abs(p.x) <= 1);
  assert.deepEqual(jitterWalkControl({ seed, step, dt, steps }), s, "reflect mode is the default");
});

test("C4: clamp mode sticks at the boundary; determinism holds per seed", () => {
  const seed = 7;
  const spec = { seed, step: 1, dt: 0.05, steps: 32, mode: "clamp" as const, start: 0.95 };
  const a = jitterWalkControl(spec);
  const b = jitterWalkControl(spec);
  assert.deepEqual(a, b);
  let stuck = false;
  for (const p of a.control) {
    assert.ok(Math.abs(p.x) <= 1);
    if (Math.abs(p.x) === 1) stuck = true;
  }
  assert.ok(stuck, "step=1 with clamp must reach and hold a boundary at least once");
  assert.notDeepEqual(
    jitterWalkControl({ ...spec, seed: 43 }).control.map((p) => p.x),
    a.control.map((p) => p.x),
    "different seeds walk differently"
  );
});

test("C4: jitter walk refusals", () => {
  const base = { seed: 1, step: 0.5, dt: 0.1, steps: 8 };
  assert.throws(() => jitterWalkControl({ ...base, step: 1.5 }), throwsCode("RANGE"));
  assert.throws(() => jitterWalkControl({ ...base, step: 0 }), throwsCode("RANGE"));
  assert.throws(() => jitterWalkControl({ ...base, start: 1.5 }), throwsCode("RANGE"));
  assert.throws(() => jitterWalkControl({ ...base, mode: "wrap" as never }), throwsCode("BAD_MODE"));
  assert.throws(() => jitterWalkControl({ ...base, seed: 1.5 }), throwsCode("BAD_SEED"));
  assert.throws(() => jitterWalkControl({ ...base, steps: 0 }), throwsCode("BAD_COUNT"));
});

// ---------------------------------------------------------------------------
// dampedControl
// ---------------------------------------------------------------------------

test("C5: damped signal matches the closed-form underdamped solution, normalised", () => {
  const omega0 = 2.5;
  const gamma = 0.35;
  const dt = 1 / 128;
  const steps = 64;
  const x0 = 1;
  const v0 = 0;
  const s = dampedControl({ omega0, gamma, dt, steps, x0, v0 });
  wireOk(s, steps + 1);
  const wd = Math.sqrt(omega0 * omega0 - gamma * gamma);
  const y0 = (v0 + gamma * x0) / wd;
  const r0 = Math.hypot(x0, y0);
  const carrier = wd / (2 * Math.PI);
  assert.ok(Math.abs((s.carrierHz ?? 0) - carrier) < 1e-12, "analytic underdamped carrier");
  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    // Closed-form solution: a different formula than the rotation cell uses.
    const analytic = Math.exp(-gamma * t) * (x0 * Math.cos(wd * t) + y0 * Math.sin(wd * t));
    assert.ok(Math.abs(s.control[i]!.x - analytic / r0) < 1e-9, `x at step ${i}`);
    assert.ok(Math.abs(s.control[i]!.envelope - Math.exp(-gamma * t)) < 1e-12, `envelope at step ${i}`);
    assert.ok(Math.abs(s.control[i]!.x) <= 1 + 1e-12);
  }
  assert.ok(s.method.includes("radius drift"), "the trajectory drift measurement rides along");
});

test("C5: damped refusals — overdamped cell and zero radius refuse honestly", () => {
  assert.throws(
    () => dampedControl({ omega0: 1, gamma: 2, dt: 0.01, steps: 8, x0: 1, v0: 0 }),
    throwsCode("RANGE")
  );
  assert.throws(
    () => dampedControl({ omega0: 2.5, gamma: 0.35, dt: 0.01, steps: 8, x0: 0, v0: 0 }),
    throwsCode("RANGE")
  );
  assert.throws(
    () => dampedControl({ omega0: Number.NaN, gamma: 0.1, dt: 0.01, steps: 8, x0: 1, v0: 0 }),
    throwsCode("RANGE")
  );
});

test("C6: every generator records an honest sample rate and method line", () => {
  const dt = 0.1;
  const signals: ControlSignalV1[] = [
    lfoControl({ waveform: "sine", freqHz: 2, amp: 0.5, dt, steps: 4 }),
    adsrControl({ attackT: 0.1, decayT: 0.1, sustainT: 0.1, releaseT: 0.1, sustain: 0.5, dt }),
    rampControl({ from: -0.5, to: 0.5, dt, steps: 4 }),
    jitterWalkControl({ seed: 3, step: 0.2, dt, steps: 4 }),
    dampedControl({ omega0: 2.5, gamma: 0.35, dt, steps: 4, x0: 1, v0: 0 }),
  ];
  for (const s of signals) {
    assert.ok(Math.abs(s.sampleRateHz - 1 / dt) < 1e-12, `${s.generator} sample rate`);
    assert.ok(s.method.length > 20, `${s.generator} must document its method`);
    assert.equal(s.control[0]!.t, 0);
  }
  const kinds = new Set(signals.map((s) => s.generator));
  assert.equal(kinds.size, 5, "five distinct generators");
});


test("C7: edge-grid numerical quality — minimal and maximal grids stay finite and honest", () => {
  // minimal grid: steps 1 -> 2 points, wire intact, JSON round trip
  const min = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / 128, steps: 1 });
  wireOk(min, 2);
  assert.equal(min.sampleRateHz, 128);
  // maximal grid: steps CONTROL_LIMITS.maxSteps -> maxSteps + 1 points
  const max = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / 128, steps: CONTROL_LIMITS.maxSteps });
  wireOk(max, CONTROL_LIMITS.maxSteps + 1);
  // extreme-but-finite dt: sampleRateHz records honestly at 1e308
  const tiny = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1e-308, steps: 4 });
  wireOk(tiny, 5);
  assert.equal(tiny.sampleRateHz, 1e308);
  // dt below the representable rate refuses NON_FINITE before any record exists
  assert.throws(
    () => lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1e-310, steps: 4 }),
    throwsCode("NON_FINITE"),
  );
  // extreme carrier frequency with a normalised amplitude stays finite
  const fast = lfoControl({ waveform: "sine", freqHz: 1e300, amp: 1, dt: 1 / 128, steps: 16 });
  wireOk(fast, 17);
  // seeded jitter walk is deterministic at both grid edges
  const jMinA = jitterWalkControl({ seed: 42, step: 0.2, dt: 1 / 128, steps: 1 });
  const jMinB = jitterWalkControl({ seed: 42, step: 0.2, dt: 1 / 128, steps: 1 });
  wireOk(jMinA, 2);
  assert.deepEqual(jMinA, jMinB);
  const jMaxA = jitterWalkControl({ seed: 42, step: 0.2, dt: 1 / 128, steps: CONTROL_LIMITS.maxSteps });
  const jMaxB = jitterWalkControl({ seed: 42, step: 0.2, dt: 1 / 128, steps: CONTROL_LIMITS.maxSteps });
  wireOk(jMaxA, CONTROL_LIMITS.maxSteps + 1);
  assert.deepEqual(jMaxA, jMaxB);
  // ramp endpoints hold at both grid edges inside the normalised domain
  const rMin = rampControl({ from: 0, to: 1, dt: 1 / 128, steps: 1 });
  wireOk(rMin, 2);
  assert.equal(rMin.control[rMin.control.length - 1]!.x, 1);
  const rMax = rampControl({ from: 0, to: 1, dt: 1 / 128, steps: CONTROL_LIMITS.maxSteps });
  wireOk(rMax, CONTROL_LIMITS.maxSteps + 1);
  assert.equal(rMax.control[rMax.control.length - 1]!.x, 1);
  // grid refusals still hold at the edges
  assert.throws(
    () => lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / 128, steps: CONTROL_LIMITS.maxSteps + 1 }),
    throwsCode("BAD_COUNT"),
  );
  assert.throws(() => lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 0, steps: 4 }), throwsCode("BAD_DT"));
});