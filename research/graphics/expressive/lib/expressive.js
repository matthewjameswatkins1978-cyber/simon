// SIMON-EXPRESSIVE-GRAPHICS-001 — The Living Canvas: expressive mechanism library.
//
// Zero runtime dependencies; browser + Node pure ESM. No node:* imports, no
// eval/Function, no ambient randomness, no wall clock. Every output is frozen
// plain JSON data or a deterministic SVG/string.
//
// This research library composes mechanisms already established in Baby
// Graphics and Baby Maths (see REUSE.md):
//   - deterministic hash2 / valueNoise2 / mulberry32 (Baby Graphics noise.ts)
//   - natural line-weight profile, correlated jitter, printing misregistration
//     (Baby Graphics imperfection.ts)
//   - ink / press / pigment texture principles (Baby Graphics ink.ts, press.ts)
//   - control-point shape {t,x,envelope} and rational musical time
//     (baby.maths.control-signal.v1, std.time)
// The expressive processes below are the graphics-side reading of the joint
// expressivity vocabulary: gesture (damped impulse), memory (contractive
// fading), controlled imperfection (bounded correlated drift) and independent
// temporal structure (non-beat phase, exact rational cycles).

export const LIMITS = Object.freeze({
  maxSteps: 4095,
  maxPoints: 4096,
  maxEvents: 128,
  maxSceneElements: 2600,
  maxLayers: 24,
  maxSvgChars: 1_500_000,
});

const TAU = 2 * Math.PI;
const isFin = (v) => typeof v === "number" && Number.isFinite(v);
const pos0 = (v) => (v === 0 ? 0 : v);
const fail = (code, message) => {
  const err = new Error(`${code}: ${message}`);
  err.code = code;
  throw err;
};

export const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
export const clamp01 = (x) => clamp(x, 0, 1);
export const lerp = (a, b, u) => a + (b - a) * u;
export const smoothstep = (edge0, edge1, x) => {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const u = clamp01((x - edge0) / (edge1 - edge0));
  return u * u * (3 - 2 * u);
};
export const fract = (x) => x - Math.floor(x);

function needFinite(v, label) {
  if (!isFin(v)) fail("RANGE", `${label} must be a finite number`);
  return v;
}
function needRange(v, lo, hi, label) {
  needFinite(v, label);
  if (v < lo || v > hi) fail("RANGE", `${label} must be in [${lo}, ${hi}], got ${v}`);
  return v;
}
function needSeed(v, label = "seed") {
  if (!Number.isSafeInteger(v) || v < 0) fail("BAD_SEED", `${label} must be a non-negative safe integer`);
  return v;
}
function needSteps(steps, max = LIMITS.maxSteps) {
  if (!Number.isInteger(steps) || steps < 1 || steps > max) {
    fail("RANGE", `steps must be an integer in [1, ${max}], got ${String(steps)}`);
  }
  return steps;
}
function needDt(dt) {
  if (!isFin(dt) || !(dt > 0)) fail("RANGE", "dt must be finite and > 0");
  return dt;
}

// ---------------------------------------------------------------------------
// Deterministic primitives (same formulas as Baby Graphics noise.ts, adapted
// from research/graphics R1 prototypes; clean-room MIT lane).
// ---------------------------------------------------------------------------

/** Integer lattice hash -> [0,1). */
export function hash2(x, y, seed) {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

/** Smooth value noise on a unit lattice -> [0,1]. */
export function valueNoise2(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
  const n00 = hash2(xi, yi, seed), n10 = hash2(xi + 1, yi, seed);
  const n01 = hash2(xi, yi + 1, seed), n11 = hash2(xi + 1, yi + 1, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/** mulberry32 seeded stream. */
export function mulberry32(seed) {
  let a = needSeed(seed) >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Exact rational helpers (std.time-style, bounded integer arithmetic).
// ---------------------------------------------------------------------------

const gcd = (a, b) => {
  a = Math.abs(a); b = Math.abs(b);
  while (b !== 0) { const t = a % b; a = b; b = t; }
  return a === 0 ? 1 : a;
};

export function rat(n, d = 1) {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d)) fail("BAD_RATIONAL", "rational fields must be safe integers");
  if (d === 0) fail("DIVISION_BY_ZERO", "rational denominator must not be 0");
  const sign = d < 0 ? -1 : 1;
  const g = gcd(n, d);
  return Object.freeze({ n: (n / g) * sign, d: Math.abs(d) / g });
}
export const ratToNumber = (r) => r.n / r.d;
export function ratAdd(a, b) {
  return rat(a.n * b.d + b.n * a.d, a.d * b.d);
}
export function ratSub(a, b) {
  return rat(a.n * b.d - b.n * a.d, a.d * b.d);
}
export function ratMul(a, b) {
  return rat(a.n * b.n, a.d * b.d);
}
export function ratDiv(a, b) {
  if (b.n === 0) fail("DIVISION_BY_ZERO", "cannot divide by a zero rational");
  return rat(a.n * b.d, a.d * b.n);
}
/** Exact beat position -> seconds at rational tempo (beats per minute). */
export function beatToSeconds(beat, tempoBpm) {
  return ratMul(ratDiv(beat, tempoBpm), rat(60, 1));
}
/** Exact cycle phase: frac(beat / cycleTurns), returned as an exact rational turn count in [0,1). */
export function cyclePhaseExact(beat, cycleTurns) {
  if (!cycleTurns || cycleTurns.n <= 0) fail("RANGE", "cycleTurns must be a positive rational");
  const num = beat.n * cycleTurns.d;
  const den = beat.d * cycleTurns.n;
  let rem = num % den;
  if (rem < 0) rem += den;
  return rat(rem, den);
}
/** Sine of an exact rational turn count in [0,1). */
export const phaseTurnToSin = (turns) => Math.sin(TAU * ratToNumber(turns));

// ---------------------------------------------------------------------------
// Gesture — impulse-driven underdamped response.
//
// Continuous between impulses:  x'' + 2*gamma*x' + omega0^2*x = 0,
// underdamped (0 <= gamma < omega0). Over one step the exact solution is the
// 2x2 state-transition matrix
//   e^{-gamma dt} * [ [cos + gamma/wd sin,            (1/wd) sin],
//                     [-(omega0^2/wd) sin,   cos - gamma/wd sin] ]
// with wd = sqrt(omega0^2 - gamma^2). Impulses add dv to velocity; an
// interruption resets x = v = 0. Deterministic replay: identical spec ->
// identical points. Envelope = exp(-gamma * (t - last impulse)).
// ---------------------------------------------------------------------------
export function gestureControl({
  omega0 = 8,
  gamma = 1.6,
  dt = 1 / 240,
  steps = 2400,
  x0 = 0,
  v0 = 0,
  events = [],
  velocityScale = 8,
  xScale = 1,
} = {}) {
  needFinite(omega0, "omega0");
  needFinite(gamma, "gamma");
  if (!(omega0 > 0)) fail("RANGE", "omega0 must be > 0");
  if (!(gamma >= 0 && gamma < omega0)) fail("RANGE", "gesture requires an underdamped cell: 0 <= gamma < omega0");
  needDt(dt); needSteps(steps);
  needRange(x0, -1, 1, "x0");
  needFinite(v0, "v0");
  if (!(velocityScale > 0)) fail("RANGE", "velocityScale must be finite and > 0");
  needRange(xScale, 0, 1, "xScale");
  if (!Array.isArray(events)) fail("BAD_INPUT", "events must be an array");
  if (events.length > LIMITS.maxEvents) fail("RANGE", "too many gesture events");
  let lastStep = -1;
  const evs = events.map((e, i) => {
    if (!e || typeof e !== "object") fail("BAD_INPUT", `events[${i}] must be an object`);
    if (!Number.isInteger(e.step) || e.step < 0 || e.step > steps) fail("RANGE", `events[${i}].step must be an integer in [0, ${steps}]`);
    if (e.step <= lastStep) fail("BAD_INPUT", "gesture event steps must be strictly increasing");
    lastStep = e.step;
    if (e.interrupt === true) {
      if (e.dv !== undefined) fail("BAD_INPUT", "an interruption resets the gesture and cannot also carry dv");
      return Object.freeze({ step: e.step, interrupt: true, dv: 0 });
    }
    const dv = needFinite(e.dv, `events[${i}].dv`);
    if (Math.abs(dv) > 32) fail("RANGE", `events[${i}].dv exceeds the bounded impulse range |dv| <= 32`);
    return Object.freeze({ step: e.step, interrupt: false, dv });
  });

  const wd = Math.sqrt(omega0 * omega0 - gamma * gamma);
  const decay = Math.exp(-gamma * dt);
  const c = Math.cos(wd * dt);
  const s = Math.sin(wd * dt);
  const m00 = decay * (c + (gamma / wd) * s);
  const m01 = decay * (s / wd);
  const m10 = decay * (-(omega0 * omega0 / wd) * s);
  const m11 = decay * (c - (gamma / wd) * s);

  let x = x0, v = v0;
  let eventIndex = 0;
  let lastImpulseStep = 0;
  const rawX = new Array(steps + 1);
  const rawV = new Array(steps + 1);
  const envelopes = new Array(steps + 1);
  let peakX = 0, peakV = 0, interruptions = 0, signChanges = 0, previousSign = 0;

  for (let i = 0; i <= steps; i++) {
    let interrupted = false;
    if (eventIndex < evs.length && evs[eventIndex].step === i) {
      const ev = evs[eventIndex++];
      if (ev.interrupt) {
        x = 0; v = 0; interrupted = true; interruptions++;
      } else {
        v += ev.dv;
      }
      lastImpulseStep = i;
    }
    rawX[i] = x; rawV[i] = v;
    envelopes[i] = Math.exp(-gamma * (i - lastImpulseStep) * dt);
    peakX = Math.max(peakX, Math.abs(x));
    peakV = Math.max(peakV, Math.abs(v));
    const sign = x === 0 ? 0 : Math.sign(x);
    if (sign !== 0) {
      if (previousSign !== 0 && sign !== previousSign) signChanges++;
      previousSign = sign;
    }
    if (i < steps) {
      const nx = m00 * x + m01 * v;
      const nv = m10 * x + m11 * v;
      x = nx; v = nv;
    }
    void interrupted;
  }

  const normX = Math.max(1, peakX);
  const normV = Math.max(velocityScale, peakV);
  const control = new Array(steps + 1);
  const velocityControl = new Array(steps + 1);
  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    const px = clamp(rawX[i] / normX, -1, 1) * xScale;
    const pv = clamp(rawV[i] / normV, -1, 1);
    const env = clamp01(envelopes[i]);
    control[i] = Object.freeze({ t: pos0(t), x: pos0(px), envelope: env });
    velocityControl[i] = Object.freeze({ t: pos0(t), x: pos0(pv), envelope: env });
  }

  const signal = freezeSignal({
    generator: "expressive-gesture",
    dt, steps,
    method: `exact underdamped transition matrix x'' + 2*${gamma}*x' + ${omega0}^2*x = 0; ` +
      `velocity impulses add dv; interruption resets x=v=0; x normalised by ${normX} * ${xScale}, ` +
      `velocity normalised by ${normV}; envelope = exp(-${gamma}*(t-lastImpulse))`,
    control,
  });
  const velocity = freezeSignal({
    generator: "expressive-gesture-velocity",
    dt, steps,
    method: `velocity channel of the same underdamped cell, normalised by ${normV}`,
    control: velocityControl,
  });
  return Object.freeze({
    kind: "simon.expressive.gesture.v1",
    omega0, gamma, xScale, velocityScale, dt, steps,
    x: signal,
    velocity,
    metrics: Object.freeze({
      peakAbsX: peakX, peakAbsV: peakV, normX, normV,
      signChanges, interruptions, impulses: evs.length - interruptions,
      underdampedWd: wd, decayFactor: decay, matrix: Object.freeze({ m00, m01, m10, m11 }),
    }),
  });
}

// ---------------------------------------------------------------------------
// Memory — contractive fading accumulation.
//
//   m_i = rho * m_{i-1} + u_i,   0 <= rho < 1, sparse drives u_i at events.
// Closed form (independent test oracle):
//   m_i = rho^i * m_0 + sum_{k <= i} u_k * rho^(i-k)
// The recurrence is causal O(n); peak-normalised into [-1,1] explicitly when
// a drive would exceed the control domain (normalisation factor reported).
// Envelope = rho^(i - lastDriveStep) (or rho^i before any drive).
// ---------------------------------------------------------------------------
export function memoryControl({
  rho = 0.94,
  dt = 1 / 240,
  steps = 2400,
  initial = 0,
  events = [],
} = {}) {
  needRange(rho, 0, 1 - 1e-12, "rho");
  needDt(dt); needSteps(steps);
  needRange(initial, -1, 1, "initial");
  if (!Array.isArray(events)) fail("BAD_INPUT", "events must be an array");
  if (events.length > LIMITS.maxEvents) fail("RANGE", "too many memory events");
  let last = -1;
  const evs = events.map((e, i) => {
    if (!e || typeof e !== "object") fail("BAD_INPUT", `events[${i}] must be an object`);
    if (!Number.isInteger(e.step) || e.step < 1 || e.step > steps) fail("RANGE", `events[${i}].step must be an integer in [1, ${steps}]`);
    if (e.step <= last) fail("BAD_INPUT", "memory event steps must be strictly increasing");
    last = e.step;
    const amount = needFinite(e.amount, `events[${i}].amount`);
    if (Math.abs(amount) > 1) fail("RANGE", `events[${i}].amount must be in [-1,1]`);
    return Object.freeze({ step: e.step, amount });
  });

  const raw = new Array(steps + 1);
  const envRaw = new Array(steps + 1);
  let m = initial;
  let eventIndex = 0;
  let lastDriveStep = 0;
  let maxAbs = Math.abs(m);
  for (let i = 0; i <= steps; i++) {
    if (i > 0) {
      let drive = 0;
      if (eventIndex < evs.length && evs[eventIndex].step === i) {
        drive = evs[eventIndex++].amount;
        lastDriveStep = i;
      }
      m = rho * m + drive;
      maxAbs = Math.max(maxAbs, Math.abs(m));
    } else if (eventIndex < evs.length && evs[eventIndex].step === 0) {
      // events are 1..steps; step 0 drive is deliberately refused above.
    }
    raw[i] = m;
    envRaw[i] = Math.pow(rho, i - lastDriveStep);
  }
  const norm = Math.max(1, maxAbs);
  const control = raw.map((v, i) => Object.freeze({
    t: pos0(i * dt),
    x: pos0(clamp(v / norm, -1, 1)),
    envelope: clamp01(envRaw[i]),
  }));

  const signal = freezeSignal({
    generator: "expressive-memory",
    dt, steps,
    method: `m_i = ${rho}*m_{i-1} + u_i (sparse drives); closed form m_i = rho^i*m0 + sum u_k*rho^(i-k); ` +
      `step-causal contractive recurrence with spectral radius rho=${rho}<1; values divided by ${norm}; ` +
      `envelope = rho^(i-lastDriveStep)`,
    control,
  });
  const halfLifeSteps = rho > 0 && rho < 1 ? Math.log(0.5) / Math.log(rho) : rho === 0 ? 0 : Infinity;
  return Object.freeze({
    kind: "simon.expressive.memory.v1",
    rho, dt, steps, initial,
    x: signal,
    metrics: Object.freeze({
      maxAbsRaw: maxAbs, normalisation: norm, finalRaw: raw[steps], finalX: control[steps].x,
      halfLifeSteps, halfLifeSec: halfLifeSteps * dt, drives: evs.length,
    }),
  });
}

/** Independent closed-form oracle for the memory recurrence (tests/verification). */
export function memoryClosedForm({ rho, initial = 0, events = [] }, step) {
  if (!Number.isInteger(step) || step < 0) fail("RANGE", "step must be a non-negative integer");
  let acc = Math.pow(rho, step) * initial;
  for (const e of events) {
    if (e.step <= step) acc += e.amount * Math.pow(rho, step - e.step);
  }
  return acc;
}

// ---------------------------------------------------------------------------
// Controlled imperfection — bounded correlated drift.
//
//   d_i = clamp(phi * d_{i-1} + sigma * z_i, -bound, bound),  d_0 = 0
// with deterministic seeded innovation z_i in [-1,1] from hash2. phi in
// [0,1) is the one-step persistence (correlated disorder), sigma >= 0 the
// innovation scale, bound > 0 the hard guard rail. The emitted x is d/bound
// in [-1,1]; the consumer scales to pixels/degrees. Failure conditions:
// phi outside [0,1), negative sigma, non-positive bound, bad seed.
// ---------------------------------------------------------------------------
export function driftControl({
  seed = 2026,
  phi = 0.94,
  sigma = 0.03,
  bound = 0.5,
  dt = 1 / 240,
  steps = 2400,
  yIndex = 17,
} = {}) {
  needSeed(seed);
  needRange(phi, 0, 0.999999, "phi");
  needRange(sigma, 0, 1, "sigma");
  if (!(bound > 0)) fail("RANGE", "bound must be > 0");
  needDt(dt); needSteps(steps);
  const raw = new Array(steps + 1);
  const control = new Array(steps + 1);
  let d = 0;
  let previous = null;
  let sum = 0, sumSq = 0, lagSum = 0, saturations = 0;
  for (let i = 0; i <= steps; i++) {
    if (i > 0) {
      const z = hash2(i, yIndex, seed) * 2 - 1;
      d = phi * d + sigma * z;
      if (d > bound || d < -bound) {
        d = clamp(d, -bound, bound);
        saturations++;
      }
    }
    raw[i] = d;
    const xn = clamp(d / bound, -1, 1);
    control[i] = Object.freeze({ t: pos0(i * dt), x: pos0(xn), envelope: clamp01(1 - Math.abs(xn)) });
    sum += d; sumSq += d * d;
    if (previous !== null) lagSum += d * previous;
    previous = d;
  }
  const mean = sum / (steps + 1);
  const variance = sumSq / (steps + 1) - mean * mean;
  const lag1 = variance > 0 ? lagSum / (steps * Math.max(variance, 1e-18)) : 0;
  const signal = freezeSignal({
    generator: "expressive-correlated-drift",
    seed, dt, steps,
    method: `d_i = clamp(${phi}*d_{i-1} + ${sigma}*z_i, +-${bound}) with z_i = 2*hash2(i,${yIndex},${seed})-1; ` +
      `x = d/bound; envelope = 1-|x|; bounded correlated AR(1) approximation, not an Ornstein-Uhlenbeck claim`,
    control,
  });
  return Object.freeze({
    kind: "simon.expressive.drift.v1",
    seed, phi, sigma, bound, dt, steps,
    x: signal,
    metrics: Object.freeze({ rms: Math.sqrt(sumSq / (steps + 1)), mean, lag1, boundarySaturations: saturations }),
  });
}

/** Replay the drift recurrence from emitted control points (independent verifier). */
export function driftRecurrenceCheck(signal, { phi, sigma, bound, seed, yIndex = 17 }) {
  let d = 0, maxErr = 0;
  for (let i = 1; i < signal.control.length; i++) {
    const z = hash2(i, yIndex, seed) * 2 - 1;
    d = clamp(phi * d + sigma * z, -bound, bound);
    maxErr = Math.max(maxErr, Math.abs(d / bound - signal.control[i].x));
  }
  return maxErr;
}

// ---------------------------------------------------------------------------
// Independent temporal structure — phase in seconds, independent of beats.
// ---------------------------------------------------------------------------
export function phaseControl({
  dt = 1 / 240,
  steps = 2400,
  phaseHz = 0.137,
  offsetTurns = 0.11,
  ratio = 1.5,
} = {}) {
  needDt(dt); needSteps(steps);
  if (!(phaseHz > 0)) fail("RANGE", "phaseHz must be > 0");
  needFinite(offsetTurns, "offsetTurns");
  if (!(ratio > 0)) fail("RANGE", "ratio must be > 0");
  const control = new Array(steps + 1);
  const yControl = new Array(steps + 1);
  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    const a = TAU * phaseHz * t;
    const x = Math.sin(a + TAU * offsetTurns);
    const y = Math.sin(TAU * ratio * phaseHz * t + TAU * (offsetTurns * 0.5));
    control[i] = Object.freeze({ t: pos0(t), x: pos0(x), envelope: 1 });
    yControl[i] = Object.freeze({ t: pos0(t), x: pos0(y), envelope: 1 });
  }
  return Object.freeze({
    kind: "simon.expressive.phase.v1",
    phaseHz, ratio, offsetTurns, dt, steps,
    x: freezeSignal({
      generator: "expressive-independent-phase",
      dt, steps,
      method: `x = sin(2*pi*${phaseHz}*t + 2*pi*${offsetTurns}); sines in seconds, not beats; ` +
        `orthogonal channel cycles at ${ratio}x frequency`,
      control,
    }),
    y: freezeSignal({
      generator: "expressive-independent-phase-y",
      dt, steps,
      method: `orthogonal Lissajous component at ${ratio}x the base phase frequency`,
      control: yControl,
    }),
  });
}

function freezeSignal({ generator, dt, steps, method, control, seed }) {
  if (!Array.isArray(control) || control.length !== steps + 1) fail("BAD_INPUT", "control grid mismatch");
  const out = {
    kind: "baby.maths.control-signal.v1",
    generator,
    precision: "approximate",
    sampleRateHz: 1 / dt,
    method,
    control: Object.freeze(control),
  };
  if (seed !== undefined) out.seed = seed;
  return Object.freeze(out);
}

// ---------------------------------------------------------------------------
// Shared expressive control bundle — supports the joint contract
// `simon.expressive.control-bundle.v1`. Channels remain baby.maths
// control-signal.v1 (or expressive records exposing .x/.y signals); graphics
// resamples freely and owns all mappings.
// ---------------------------------------------------------------------------
export const BUNDLE_SCHEMA = "simon.expressive.control-bundle.v1";

export function validateControlBundle(bundle) {
  const errors = [];
  if (!bundle || typeof bundle !== "object") return { ok: false, errors: ["bundle must be an object"] };
  if (bundle.schema !== BUNDLE_SCHEMA) errors.push(`schema must be ${BUNDLE_SCHEMA}`);
  if (!Number.isSafeInteger(bundle.seed) || bundle.seed < 0) errors.push("seed must be a non-negative safe integer");
  if (!isFin(bundle.durationSec) || !(bundle.durationSec > 0) || bundle.durationSec > 120) errors.push("durationSec must be in (0,120]");
  if (!isFin(bundle.sampleRateHz) || !(bundle.sampleRateHz > 0)) errors.push("sampleRateHz must be > 0");
  const tb = bundle.tempoBpm;
  if (!tb || !Number.isInteger(tb.n) || !Number.isInteger(tb.d) || tb.n <= 0 || tb.d <= 0) errors.push("tempoBpm must be a positive rational {n,d}");
  if (!bundle.channels || typeof bundle.channels !== "object") errors.push("channels must be an object");
  else {
    const required = ["gesture", "memory", "drift", "phase"];
    for (const key of required) if (!(key in bundle.channels)) errors.push(`channels.${key} is required`);
    for (const [key, ch] of Object.entries(bundle.channels)) {
      // A channel is either a leaf signal or a group of named leaf signals
      // (gesture.x/.velocity, memory.x/.y/.retention, phase.x/.y, drift leaf).
      const leaves = [];
      if (ch && typeof ch === "object") {
        if (Array.isArray(ch.control)) leaves.push([key, ch]);
        else {
          for (const [leafKey, leaf] of Object.entries(ch)) {
            if (leaf && typeof leaf === "object" && Array.isArray(leaf.control)) leaves.push([`${key}.${leafKey}`, leaf]);
          }
        }
      }
      if (leaves.length === 0) { errors.push(`channels.${key} does not expose a control signal`); continue; }
      for (const [label, sig] of leaves) {
        if (sig.control.length < 2) { errors.push(`channels.${label}.control must have >= 2 points`); continue; }
        let lastT = -Infinity;
        for (let i = 0; i < sig.control.length; i++) {
          const p = sig.control[i];
          if (!p || !isFin(p.t) || !isFin(p.x) || !isFin(p.envelope)) { errors.push(`channels.${label}.control[${i}] malformed`); break; }
          if (p.t <= lastT) { errors.push(`channels.${label}.control times must strictly increase`); break; }
          if (p.x < -1 || p.x > 1) { errors.push(`channels.${label}.control[${i}].x outside [-1,1]`); break; }
          if (p.envelope < 0 || p.envelope > 1) { errors.push(`channels.${label}.control[${i}].envelope outside [0,1]`); break; }
          lastT = p.t;
        }
      }
    }
  }
  if (bundle.events !== undefined) {
    if (!Array.isArray(bundle.events)) errors.push("events must be an array when present");
    else {
      let last = -Infinity;
      for (let i = 0; i < bundle.events.length; i++) {
        const e = bundle.events[i];
        const b = e && e.beat;
        if (!b || !Number.isInteger(b.n) || !Number.isInteger(b.d) || b.d <= 0) { errors.push(`events[${i}].beat must be rational {n,d>0}`); continue; }
        const val = b.n / b.d;
        if (val < last) { errors.push("events must be ordered by beat"); break; }
        if (typeof e.kind !== "string" || e.kind === "") errors.push(`events[${i}].kind must be a non-empty string`);
        last = val;
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

/** Extract a sampleable signal from a channel (baby.maths signal or expressive record). */
export function channelSignal(ch) {
  if (!ch || typeof ch !== "object") return null;
  if (Array.isArray(ch.control)) return ch;
  if (ch.x && Array.isArray(ch.x.control)) return ch.x;
  return null;
}

/** Linear sample of a control signal at time t (clamped at ends). */
export function sampleSignal(signal, t) {
  const sig = Array.isArray(signal?.control) ? signal : channelSignal(signal);
  if (!sig) fail("BAD_SIGNAL", "sampleSignal needs a signal with control points");
  const pts = sig.control;
  if (t <= pts[0].t) return { ...pts[0] };
  const last = pts[pts.length - 1];
  if (t >= last.t) return { ...last };
  // Binary search for the bracketing pair.
  let lo = 0, hi = pts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].t <= t) lo = mid; else hi = mid;
  }
  const a = pts[lo], b = pts[hi];
  const u = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t);
  return { t, x: lerp(a.x, b.x, u), envelope: lerp(a.envelope, b.envelope, u) };
}

/** Sample a bundle channel at a beat position (exact rational -> seconds -> linear sample). */
export function sampleChannelAtBeat(bundle, channelKey, beat, component = "x") {
  const ch = bundle.channels[channelKey];
  if (!ch) fail("BAD_CHANNEL", `bundle has no channel '${channelKey}'`);
  const sig = component === "y" && ch.y ? ch.y : channelSignal(ch);
  const sec = ratToNumber(beatToSeconds(beat, bundle.tempoBpm));
  return sampleSignal(sig, sec);
}

/** Build a conforming control bundle from previously generated channels. */
export function makeControlBundle({
  seed = 2026,
  durationSec = 20,
  sampleRateHz = 60,
  tempoBpm = rat(96, 1),
  channels = {},
  events = [],
} = {}) {
  needSeed(seed);
  if (!isFin(durationSec) || !(durationSec > 0) || durationSec > 120) fail("RANGE", "durationSec must be in (0,120]");
  if (!isFin(sampleRateHz) || !(sampleRateHz > 0)) fail("RANGE", "sampleRateHz must be > 0");
  const out = {
    schema: BUNDLE_SCHEMA,
    seed,
    durationSec,
    sampleRateHz,
    tempoBpm: rat(tempoBpm.n, tempoBpm.d),
    channels,
    events,
  };
  const check = validateControlBundle(out);
  if (!check.ok) fail("BAD_BUNDLE", check.errors.join("; "));
  return Object.freeze(out);
}

// ---------------------------------------------------------------------------
// Graphics-side primitives mirroring Baby Graphics mechanisms.
// ---------------------------------------------------------------------------

/** gfx.line_weight_profile analogue: n correlated stroke widths. */
export function lineWeightProfile(n, base, variation, seed) {
  if (!Number.isInteger(n) || n < 0 || n > 4096) fail("RANGE", "n must be an integer in [0,4096]");
  needFinite(base, "base"); needFinite(variation, "variation"); needSeed(seed);
  if (base <= 0) fail("RANGE", "base must be > 0");
  if (variation < 0 || variation > base) fail("RANGE", "variation must be in [0,base]");
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const smooth = valueNoise2(i * 0.25, 0.5, seed) - 0.5;
    const grain = hash2(i, 17, seed) - 0.5;
    out[i] = Math.max(0.01, base + smooth * 2 * variation * 0.8 + grain * variation * 0.4);
  }
  return Object.freeze(out);
}

/** gfx.misregister_offsets analogue: per-plate {dx,dy,rot}; plate 0 anchored. */
export function misregisterOffsets(plates, spread, seed) {
  if (!Number.isInteger(plates) || plates < 1 || plates > 32) fail("RANGE", "plates must be an integer in [1,32]");
  needFinite(spread, "spread"); needSeed(seed);
  if (spread < 0 || spread > 100) fail("RANGE", "spread must be in [0,100]");
  const out = [];
  for (let i = 0; i < plates; i++) {
    if (i === 0) out.push(Object.freeze({ dx: 0, dy: 0, rot: 0 }));
    else out.push(Object.freeze({
      dx: (hash2(i, 1, seed) - 0.5) * 2 * spread,
      dy: (hash2(i, 2, seed) - 0.5) * 2 * spread,
      rot: (hash2(i, 3, seed) - 0.5) * 2 * (spread / 100),
    }));
  }
  return Object.freeze(out);
}

/** gfx.jitter_pts analogue: correlated displacement of points. */
export function jitterPoints(points, amp, seed) {
  if (!Array.isArray(points)) fail("BAD_INPUT", "points must be an array");
  needFinite(amp, "amp"); needSeed(seed);
  if (amp < 0 || amp > 1000) fail("RANGE", "amp must be in [0,1000]");
  return Object.freeze(points.map((p, i) => Object.freeze({
    x: p.x + (valueNoise2(i * 0.7, 3.1, seed) - 0.5) * 2 * amp,
    y: p.y + (valueNoise2(i * 0.7, 9.7, seed + 1) - 0.5) * 2 * amp,
  })));
}

// ---------------------------------------------------------------------------
// SVG scene construction — layered, editable, deterministic.
// ---------------------------------------------------------------------------

const SHAPES = new Set(["line", "polyline", "polygon", "rect", "circle", "text", "path"]);

export function E(fields) {
  return {
    shape: "circle",
    x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0,
    width: 0, height: 0, strokeWidth: 1, size: 14, opacity: 1,
    fill: "none", stroke: "none", content: "", transform: "", points: [],
    ...fields,
  };
}

export function fmt(n, digits = 3) {
  if (!Number.isFinite(n)) fail("NON_FINITE", "cannot format a non-finite number");
  const scale = 10 ** digits;
  const rounded = Math.round(n * scale) / scale;
  const s = (Object.is(rounded, -0) ? 0 : rounded).toFixed(digits);
  return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function pointsAttr(points) {
  return points.map((p) => `${fmt(p.x)},${fmt(p.y)}`).join(" ");
}

function translatePoints(points, dx, dy) {
  return points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}
function rotatePoint(p, cx, cy, rot) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const x = p.x - cx, y = p.y - cy;
  return { x: cx + x * c - y * s, y: cy + x * s + y * c };
}

/** Apply a plate transform {dx,dy,rot} about the plate anchor (cx,cy). */
export function transformElement(el, { dx = 0, dy = 0, rot = 0 } = {}, cx = 0, cy = 0) {
  const out = { ...el };
  if (out.shape === "line") {
    let a = rotatePoint({ x: out.x1, y: out.y1 }, cx, cy, rot);
    let b = rotatePoint({ x: out.x2, y: out.y2 }, cx, cy, rot);
    out.x1 = a.x + dx; out.y1 = a.y + dy; out.x2 = b.x + dx; out.y2 = b.y + dy;
  } else if (out.shape === "polyline" || out.shape === "polygon") {
    out.points = out.points.map((p) => {
      const q = rotatePoint(p, cx, cy, rot);
      return { x: q.x + dx, y: q.y + dy };
    });
  } else if (out.shape === "circle") {
    const q = rotatePoint({ x: out.cx, y: out.cy }, cx, cy, rot);
    out.cx = q.x + dx; out.cy = q.y + dy;
  } else if (out.shape === "rect") {
    const q = rotatePoint({ x: out.x, y: out.y }, cx, cy, rot);
    out.x = q.x + dx; out.y = q.y + dy;
  } else if (out.shape === "text") {
    const q = rotatePoint({ x: out.x, y: out.y }, cx, cy, rot);
    out.x = q.x + dx; out.y = q.y + dy;
  } else if (out.shape === "path") {
    // Paths are pre-baked by the producer; translation only.
    out.transform = `translate(${fmt(dx)} ${fmt(dy)})`;
  }
  return out;
}

function elementSvg(el) {
  if (!el || typeof el !== "object" || !SHAPES.has(el.shape)) fail("BAD_ELEMENT", `unsupported element shape '${el?.shape}'`);
  const op = el.opacity !== undefined && el.opacity !== 1 ? ` opacity="${fmt(clamp(el.opacity, 0, 1), 3)}"` : "";
  const fill = el.fill ?? "none";
  const stroke = el.stroke ?? "none";
  const sw = el.strokeWidth !== undefined ? ` stroke-width="${fmt(el.strokeWidth)}"` : "";
  const f = fill !== "none" ? ` fill="${esc(fill)}"` : ` fill="none"`;
  const st = stroke !== "none" ? ` stroke="${esc(stroke)}"` : ` stroke="none"`;
  switch (el.shape) {
    case "line":
      if (stroke === "none") fail("BAD_ELEMENT", "line requires a stroke colour");
      return `<line x1="${fmt(el.x1)}" y1="${fmt(el.y1)}" x2="${fmt(el.x2)}" y2="${fmt(el.y2)}"${st}${sw}${op}/>`;
    case "polyline":
      if (stroke === "none") fail("BAD_ELEMENT", "polyline requires a stroke colour");
      return `<polyline points="${pointsAttr(el.points)}"${f}${st}${sw}${op} stroke-linecap="round" stroke-linejoin="round"/>`;
    case "polygon":
      return `<polygon points="${pointsAttr(el.points)}"${f}${st}${sw}${op} stroke-linejoin="round"/>`;
    case "rect":
      return `<rect x="${fmt(el.x)}" y="${fmt(el.y)}" width="${fmt(el.width)}" height="${fmt(el.height)}"${f}${st}${sw}${op}/>`;
    case "circle":
      return `<circle cx="${fmt(el.cx)}" cy="${fmt(el.cy)}" r="${fmt(el.r)}"${f}${st}${sw}${op}/>`;
    case "text": {
      const size = el.size ?? 14;
      const family = el.fontFamily ?? "Georgia, 'Times New Roman', serif";
      const weight = el.fontWeight ?? "normal";
      const spacing = el.letterSpacing !== undefined ? ` letter-spacing="${fmt(el.letterSpacing)}"` : "";
      const anchor = el.textAnchor ? ` text-anchor="${esc(el.textAnchor)}"` : "";
      return `<text x="${fmt(el.x)}" y="${fmt(el.y)}" font-family="${esc(family)}" font-size="${fmt(size)}" font-weight="${esc(weight)}" fill="${esc(fill)}"${spacing}${anchor}${op}>${esc(el.content)}</text>`;
    }
    case "path":
      if (stroke === "none" && fill === "none") fail("BAD_ELEMENT", "path needs a fill or stroke");
      return `<path d="${esc(el.d)}"${f}${st}${sw}${op} stroke-linecap="round" stroke-linejoin="round"${el.transform ? ` transform="${esc(el.transform)}"` : ""}/>`;
    default:
      fail("BAD_ELEMENT", `unsupported element shape '${el.shape}'`);
  }
}

/** Scene element count and simple geometry metrics. */
export function sceneStats(elements) {
  const counts = {};
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const el of elements) {
    counts[el.shape] = (counts[el.shape] ?? 0) + 1;
    const pts = [];
    if (el.shape === "line") pts.push({ x: el.x1, y: el.y1 }, { x: el.x2, y: el.y2 });
    else if (el.shape === "polyline" || el.shape === "polygon") pts.push(...el.points);
    else if (el.shape === "circle") pts.push({ x: el.cx - el.r, y: el.cy - el.r }, { x: el.cx + el.r, y: el.cy + el.r });
    else if (el.shape === "rect") pts.push({ x: el.x, y: el.y }, { x: el.x + el.width, y: el.y + el.height });
    else if (el.shape === "text") pts.push({ x: el.x, y: el.y });
    for (const p of pts) {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    }
  }
  const elementsCount = elements.length;
  return Object.freeze({
    elements: elementsCount,
    byShape: Object.freeze(counts),
    bbox: elementsCount ? Object.freeze({ minX, minY, maxX, maxY }) : null,
  });
}

/** Deterministic layered SVG art exporter (named <g> layers, stable ordering). */
export function artSvg({ width, height, background, layers, title }) {
  if (!isFin(width) || !isFin(height) || width <= 0 || height <= 0) fail("RANGE", "width/height must be > 0");
  if (!Array.isArray(layers) || layers.length === 0) fail("BAD_INPUT", "layers must be a non-empty array");
  if (layers.length > LIMITS.maxLayers) fail("RANGE", "too many layers");
  let total = 0;
  const parts = [];
  for (let li = 0; li < layers.length; li++) {
    const layer = layers[li];
    if (!layer || !Array.isArray(layer.elements)) fail("BAD_INPUT", `layers[${li}] must have an elements array`);
    if (layer.elements.length > LIMITS.maxSceneElements) fail("RANGE", `layer ${layer.name ?? li} exceeds element cap`);
    total += layer.elements.length;
    if (total > LIMITS.maxSceneElements) fail("RANGE", `scene exceeds element cap ${LIMITS.maxSceneElements}`);
    const id = layer.name ? ` id="${esc(layer.name)}"` : "";
    parts.push(`<g${id} data-layer="${esc(layer.name ?? `layer-${li}`)}">`);
    for (const el of layer.elements) parts.push(elementSvg(el));
    parts.push("</g>");
  }
  const t = title ? `<title>${esc(title)}</title>` : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(width, 0)}" height="${fmt(height, 0)}" viewBox="0 0 ${fmt(width, 0)} ${fmt(height, 0)}">${t}` +
    `<rect x="0" y="0" width="${fmt(width, 0)}" height="${fmt(height, 0)}" fill="${esc(background)}"/>` +
    parts.join("") + "</svg>\n";
  if (svg.length > LIMITS.maxSvgChars) fail("SIZE_LIMIT", `SVG ${svg.length} chars exceeds ${LIMITS.maxSvgChars}`);
  return svg;
}

/** Single-scene SVG export. */
export function sceneSvg(scene, width, height, title) {
  return artSvg({ width, height, background: scene.background ?? "#ffffff", layers: [{ name: "scene", elements: scene.elements }], title });
}

/** Catmull-Rom resampling of control points -> smooth polyline of n points. */
export function smoothPolyline(controlPoints, n) {
  if (!Array.isArray(controlPoints) || controlPoints.length < 2) fail("BAD_INPUT", "smoothPolyline needs >= 2 points");
  if (!Number.isInteger(n) || n < 2) fail("RANGE", "n must be an integer >= 2");
  const pts = controlPoints;
  const out = new Array(n);
  const segs = pts.length - 1;
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1)) * segs;
    const k = Math.min(segs - 1, Math.floor(u));
    const f = u - k;
    const p0 = pts[Math.max(0, k - 1)], p1 = pts[k], p2 = pts[k + 1], p3 = pts[Math.min(pts.length - 1, k + 2)];
    const f2 = f * f, f3 = f2 * f;
    const x = 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * f + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * f2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * f3);
    const y = 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * f + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * f2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * f3);
    out[i] = { x, y };
  }
  return out;
}

/** Signed normals for a polyline. */
function normalsOf(points) {
  const n = points.length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, ty = b.y - a.y;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len; ty /= len;
    out[i] = { x: -ty, y: tx };
  }
  return out;
}

/**
 * Expressive brush stroke: a variable-width ink ribbon plus dry-brush bristle
 * striations and deliberate gaps where pressure falls below threshold.
 *
 * points: centreline [{x,y}], widths: half-width per point (px), pressure:
 * [0,1] per point, seed, bristles, color, opacity, dryThreshold, gapChance.
 * Mirrors Baby Graphics ink/pigment brush principles in vector form; capped
 * element budget keeps scenes editable.
 */
export function brushStroke({
  points,
  widths,
  pressure = null,
  seed = 1,
  bristles = 12,
  color = "#151412",
  opacity = 0.95,
  dryThreshold = 0.35,
  gapChance = 0.18,
  maxElements = 900,
  accentColor = null,
  dryColor = null,
  dryStrength = 0.55,
} = {}) {
  if (!Array.isArray(points) || points.length < 2) fail("BAD_INPUT", "brushStroke needs >= 2 points");
  if (!Array.isArray(widths) || widths.length !== points.length) fail("BAD_INPUT", "widths must match points");
  needSeed(seed);
  const n = points.length;
  const normals = normalsOf(points);
  const press = Array.isArray(pressure) && pressure.length === n
    ? pressure
    : widths.map((w) => clamp01(w / Math.max(1e-6, Math.max(...widths))));
  const out = [];

  // Contiguous ink runs (gaps appear where width/pressure collapse).
  const present = new Array(n);
  for (let i = 0; i < n; i++) {
    const w = widths[i];
    const noise = valueNoise2(i * 0.19, 2.3, seed) * 0.75 + hash2(i, 7, seed) * 0.25;
    const isGap = pressure[i] < dryThreshold && noise < gapChance + (1 - pressure[i]);
    present[i] = w > 0.25 && !isGap;
  }
  let runStart = -1;
  const emitPolygonRun = (a, b) => {
    if (b - a < 1) return;
    const left = [], right = [];
    for (let i = a; i <= b; i++) {
      const w = widths[i] * (0.86 + 0.28 * hash2(i, 31, seed));
      left.push({ x: points[i].x + normals[i].x * w, y: points[i].y + normals[i].y * w });
      right.push({ x: points[i].x - normals[i].x * w, y: points[i].y - normals[i].y * w });
    }
    out.push(E({ shape: "polygon", points: [...left, ...right.reverse()], fill: color, stroke: "none", opacity }));
  };
  for (let i = 0; i < n; i++) {
    if (present[i] && runStart < 0) runStart = i;
    if ((!present[i] || i === n - 1) && runStart >= 0) {
      const end = present[i] ? i : i - 1;
      emitPolygonRun(runStart, end);
      runStart = -1;
      if (out.length > maxElements) break;
    }
  }

  // Dry-brush bristles: parallel broken strands inside the ribbon.
  const count = Math.max(0, Math.min(48, bristles));
  const strands = Math.max(1, Math.ceil(count / 2));
  for (let k = 0; k < count && out.length < maxElements; k++) {
    const f = count === 1 ? 0 : ((k / (count - 1)) * 2 - 1); // -1..1 across width
    // Bristles run in parallel pairs at same lateral offset with a small phase shift.
    const side = k % 2 === 0 ? 1 : -1;
    const lateral = f * 0.92 * side;
    const phase = (k * 0.37 + (k % 3) * 0.19) % 1;
    let current = [];
    const flush = () => {
      if (current.length >= 2) {
        out.push(E({
          shape: "polyline", points: current.slice(),
          stroke: accentColor && hash2(k, 53, seed) > 0.78 ? accentColor : color,
          strokeWidth: Math.max(0.35, Math.min(2.4, 0.45 + 0.55 * hash2(k, 41, seed) * Math.max(0.3, widths[Math.floor(n / 2)] / 18))),
          opacity: clamp01(opacity * (0.25 + 0.55 * hash2(k, 43, seed))),
          fill: "none",
        }));
      }
      current = [];
    };
    for (let i = 0; i < n; i++) {
      const w = widths[i];
      const outside = Math.abs(lateral) > 0.98;
      const inkHole = hash2(i * 3 + 1, k + 11, seed) < 0.12 + (1 - press[i]) * 0.42 + phase * 0.08;
      const visible = present[i] && !outside && !inkHole && w * Math.abs(lateral) < w * 0.9 + 0.5;
      if (visible) {
        const wobble = (valueNoise2(i * 0.55 + k * 3.1, 1.7, seed) - 0.5) * Math.min(2.2, Math.max(0.3, w * 0.07));
        const off = w * lateral + wobble;
        current.push({ x: points[i].x + normals[i].x * off, y: points[i].y + normals[i].y * off });
      } else if (current.length > 0) {
        flush();
        if (out.length >= maxElements) break;
      }
    }
    flush();
  }
  // Dry-brush paper streaks: paper-coloured strands drawn over the ribbon,
  // strongest where pressure is low (the dry tail), so ink reads as broken
  // material rather than a flat vector fill.
  if (dryColor) {
    const streakCount = Math.min(22, Math.max(2, Math.round(count * 0.85)));
    for (let k = 0; k < streakCount && out.length < maxElements; k++) {
      const f = streakCount === 1 ? 0 : ((k / (streakCount - 1)) * 2 - 1) * 0.86;
      const phase = (k * 0.41 + 0.17) % 1;
      let current = [];
      const flushDry = () => {
        if (current.length >= 2) {
          out.push(E({
            shape: "polyline", points: current.slice(), stroke: dryColor,
            strokeWidth: Math.max(0.35, Math.min(2.8, 0.4 + 0.5 * hash2(k, 67, seed) * Math.max(0.4, widths[Math.floor(n / 2)] / 22))),
            opacity: clamp01(dryStrength * (0.35 + 0.5 * hash2(k, 71, seed))),
            fill: "none",
          }));
        }
        current = [];
      };
      for (let i = 0; i < n; i++) {
        const dryZone = 1 - smoothstep(0.1, 0.92, press[i]);
        const gap = hash2(i * 5 + k * 7 + 3, k + 151, seed) < 0.28 + 0.45 * dryZone + phase * 0.06;
        const wobble = (valueNoise2(i * 0.42 + k * 2.7, 5.1, seed) - 0.5) * Math.min(1.8, Math.max(0.25, widths[i] * 0.05));
        const off = widths[i] * f + wobble;
        if (present[i] && !gap) {
          current.push({ x: points[i].x + normals[i].x * off, y: points[i].y + normals[i].y * off });
        } else if (current.length > 0) {
          flushDry();
          if (out.length >= maxElements) break;
        }
      }
      flushDry();
    }
  }
  void strands;
  return Object.freeze(out.slice(0, maxElements));
}

/** Paper fibre / speckle overlay (Baby Graphics press_paper principle). */
export function paperFibres({ width, height, fibres = 140, speckles = 70, seed = 1, opacity = 1 } = {}) {
  needSeed(seed);
  const rng = mulberry32(seed);
  const out = [];
  for (let i = 0; i < fibres; i++) {
    const x = rng() * width, y = rng() * height;
    const ang = rng() * Math.PI;
    const len = 3 + rng() * 14;
    out.push(E({
      shape: "line", x1: x, y1: y, x2: x + Math.cos(ang) * len, y2: y + Math.sin(ang) * len,
      strokeWidth: 0.3 + rng() * 0.55, stroke: "#8a7d68", opacity: clamp01((0.08 + rng() * 0.16) * opacity),
    }));
  }
  for (let i = 0; i < speckles; i++) {
    out.push(E({
      shape: "circle", cx: rng() * width, cy: rng() * height,
      r: 0.4 + rng() * 1.1, fill: "#6b5d4d", stroke: "none", opacity: clamp01((0.08 + rng() * 0.16) * opacity),
    }));
  }
  return Object.freeze(out);
}

// Re-export convenience object for callers that prefer namespacing.
export const expressive = Object.freeze({
  LIMITS, BUNDLE_SCHEMA,
  hash2, valueNoise2, mulberry32,
  rat, ratToNumber, ratAdd, ratSub, ratMul, ratDiv, beatToSeconds, cyclePhaseExact, phaseTurnToSin,
  gestureControl, memoryControl, memoryClosedForm, driftControl, driftRecurrenceCheck, phaseControl,
  makeControlBundle, validateControlBundle, channelSignal, sampleSignal, sampleChannelAtBeat,
  lineWeightProfile, misregisterOffsets, jitterPoints,
  E, fmt, artSvg, sceneSvg, sceneStats, smoothPolyline, brushStroke, paperFibres, transformElement,
});
