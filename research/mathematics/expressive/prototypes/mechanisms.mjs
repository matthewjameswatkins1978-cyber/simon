// SIMON-EXPRESSIVE-MATHS-001 — three bounded expressive mechanisms.
//
// Composition over existing reference mathematics:
//   gesture  -> round7/osc.mjs exactDampedOscillator (exact per-segment spiral cell)
//   memory   -> visual-maths/prototypes/control.mjs feedbackStep (contractive affine memory)
//   drift    -> control.mjs boundedJitter + feedbackStep, harmonic.mjs lissajousPoint
//
// Every emitted channel uses the existing baby.maths control point shape
// {t, x, envelope}; no new media payload is introduced. All records are frozen
// plain JSON data, deterministic, zero-dependency ESM, and browser/Node pure.
import { exactDampedOscillator } from "../../round7/osc.mjs";
import { boundedJitter, feedbackStep, feedbackFixedPoint } from "../../visual-maths/prototypes/control.mjs";
import { lissajousPoint } from "../../visual-maths/prototypes/harmonic.mjs";

export const EXPRESSIVE_LIMITS = Object.freeze({
  maxSteps: 4095,
  maxPoints: 4096,
  maxEvents: 64,
  maxPhaseTurns: 512,
});

const TAU = 2 * Math.PI;
const isFin = (v) => typeof v === "number" && Number.isFinite(v);
const fail = (code, message) => { throw new RangeError(`${code}: ${message}`); };
const pos0 = (v) => (v === 0 ? 0 : v);

function needFinite(v, label) {
  if (!isFin(v)) fail("RANGE", `${label} must be a finite number`);
  return v;
}

function needRange(v, lo, hi, label) {
  needFinite(v, label);
  if (v < lo || v > hi) fail("RANGE", `${label} must be in [${lo}, ${hi}], got ${v}`);
  return v;
}

function needSteps(steps) {
  if (!Number.isInteger(steps) || steps < 1 || steps > EXPRESSIVE_LIMITS.maxSteps) {
    fail("RANGE", `steps must be an integer in [1, ${EXPRESSIVE_LIMITS.maxSteps}], got ${String(steps)}`);
  }
  return steps;
}

function needDt(dt) {
  if (!isFin(dt) || !(dt > 0)) fail("RANGE", "dt must be finite and > 0");
  return dt;
}

function frozenPoint(t, x, envelope) {
  if (!isFin(x) || x < -1 || x > 1) fail("RANGE", `control x left [-1, 1] at t=${t}: ${String(x)}`);
  if (!isFin(envelope) || envelope < 0 || envelope > 1) {
    fail("RANGE", `control envelope left [0, 1] at t=${t}: ${String(envelope)}`);
  }
  return Object.freeze({ t: pos0(t), x: pos0(x), envelope: pos0(envelope) });
}

function freezeSignal({ generator, seed, dt, steps, method, control, extra = {} }) {
  const out = {
    kind: "baby.maths.control-signal.v1",
    generator,
    precision: "approximate",
    sampleRateHz: 1 / dt,
    method,
    control: Object.freeze(control),
    ...extra,
  };
  if (seed !== undefined) out.seed = seed;
  return Object.freeze(out);
}

function sortedUniqueEvents(events, steps, fields) {
  if (!Array.isArray(events)) fail("BAD_INPUT", "events must be an array");
  if (events.length > EXPRESSIVE_LIMITS.maxEvents) {
    fail("RANGE", `events has ${events.length} entries; limit is ${EXPRESSIVE_LIMITS.maxEvents}`);
  }
  let last = -1;
  return events.map((e, i) => {
    if (typeof e !== "object" || e === null) fail("BAD_INPUT", `events[${i}] must be an object`);
    if (!Number.isInteger(e.step) || e.step < 1 || e.step > steps) {
      fail("RANGE", `events[${i}].step must be an integer in [1, ${steps}]`);
    }
    if (e.step <= last) fail("BAD_INPUT", "event steps must be strictly increasing");
    last = e.step;
    const out = { step: e.step };
    for (const field of fields) out[field] = needFinite(e[field], `events[${i}].${field}`);
    return Object.freeze(out);
  });
}

/**
 * Impulse-driven gestural response.
 *
 * Between impulses the displacement x obeys the exact underdamped spiral cell
 *   x'' + 2*gamma*x' + omega0^2*x = 0,  0 <= gamma < omega0.
 * At an impulse step, velocity jumps v <- v + dv (a decisive mark); at an
 * interruption, x and v reset to zero (a withheld or cancelled gesture).
 * The two emitted channels are displacement x and scaled velocity v/velocityScale.
 */
export function gestureControl({
  omega0 = 8,
  gamma = 1.6,
  dt = 1 / 240,
  steps = 2400,
  x0 = 0,
  v0 = 0,
  velocityScale = 8,
  events = [],
} = {}) {
  needFinite(omega0, "omega0");
  needFinite(gamma, "gamma");
  if (!(omega0 > 0)) fail("RANGE", "omega0 must be > 0");
  if (!(gamma >= 0 && gamma < omega0)) fail("RANGE", "gesture requires an underdamped cell: 0 <= gamma < omega0");
  needDt(dt);
  needSteps(steps);
  needRange(x0, -1, 1, "x0");
  needFinite(v0, "v0");
  if (!isFin(velocityScale) || !(velocityScale > 0)) fail("RANGE", "velocityScale must be finite and > 0");

  const evs = [];
  const raw = Array.isArray(events) ? events : fail("BAD_INPUT", "events must be an array");
  if (raw.length > EXPRESSIVE_LIMITS.maxEvents) fail("RANGE", "too many gesture events");
  let lastStep = -1;
  for (let i = 0; i < raw.length; i++) {
    const e = raw[i];
    if (typeof e !== "object" || e === null) fail("BAD_INPUT", `events[${i}] must be an object`);
    if (!Number.isInteger(e.step) || e.step < 0 || e.step > steps) {
      fail("RANGE", `events[${i}].step must be an integer in [0, ${steps}]`);
    }
    if (e.step <= lastStep) fail("BAD_INPUT", "gesture event steps must be strictly increasing");
    const interrupted = e.interrupt === true;
    if (interrupted && e.dv !== undefined) {
      fail("BAD_INPUT", "an interruption resets the gesture and cannot also carry dv");
    }
    const dv = interrupted ? 0 : needFinite(e.dv, `events[${i}].dv`);
    if (Math.abs(dv) > 32) fail("RANGE", `events[${i}].dv exceeds the bounded impulse range |dv| <= 32`);
    evs.push(Object.freeze({ step: e.step, dv, interrupt: interrupted }));
    lastStep = e.step;
  }

  let cell = exactDampedOscillator({ omega0, gamma, dt, x0, v0 });
  const xs = [];
  const vs = [];
  let eventIndex = 0;
  let lastGestureStep = 0;
  let peakAbsX = 0;
  let peakAbsV = 0;
  let signChanges = 0;
  let previousSign = 0;
  let interrupts = 0;

  for (let i = 0; i <= steps; i++) {
    let ev = null;
    if (eventIndex < evs.length && evs[eventIndex].step === i) {
      ev = evs[eventIndex++];
    }
    if (ev !== null) {
      if (ev.interrupt) {
        cell = exactDampedOscillator({ omega0, gamma, dt, x0: 0, v0: 0 });
        interrupts++;
      } else {
        cell = exactDampedOscillator({ omega0, gamma, dt, x0: cell.x, v0: cell.v + ev.dv });
      }
      lastGestureStep = i;
    }
    const x = cell.x;
    const v = cell.v;
    const envelope = Math.exp(-gamma * (i - lastGestureStep) * dt);
    xs.push(frozenPoint(i * dt, x, envelope));
    vs.push(frozenPoint(i * dt, v / velocityScale, envelope));
    peakAbsX = Math.max(peakAbsX, Math.abs(x));
    peakAbsV = Math.max(peakAbsV, Math.abs(v));
    const sign = x === 0 ? 0 : Math.sign(x);
    if (sign !== 0) {
      if (previousSign !== 0 && sign !== previousSign) signChanges++;
      previousSign = sign;
    }
    if (i < steps) cell.step();
  }

  const method =
    `piecewise exact underdamped spiral cell x'' + 2*${gamma}*x' + ${omega0}^2*x = 0; ` +
    `velocity impulses add dv at declared steps; interruption resets x=v=0; ` +
    `envelope = exp(-${gamma}*(t - lastImpulse)); velocity channel divided by ${velocityScale}`;
  return Object.freeze({
    kind: "simon.expressive.gesture.v1",
    precision: "approximate",
    sampleRateHz: 1 / dt,
    omega0,
    gamma,
    velocityScale,
    x: freezeSignal({
      generator: "expressive-gesture-x",
      dt,
      steps,
      method,
      control: xs,
    }),
    velocity: freezeSignal({
      generator: "expressive-gesture-v",
      dt,
      steps,
      method,
      control: vs,
    }),
    metrics: Object.freeze({
      peakAbsX,
      peakAbsV,
      signChanges,
      overshoot: signChanges > 0,
      interruptions: interrupts,
      impulses: evs.length - interrupts,
    }),
  });
}

/**
 * Contractive affine memory.
 *
 * For a two-component state p and sparse drives u:
 *   p[k] = decay * R(angle) * scale * p[k-1] + u[k],
 * with spectral radius rho = decay*scale < 1. The recurrence is the existing
 * feedbackStep composition; it is a fading accumulation, not a framebuffer claim.
 * Every state component remains in [-1, 1] or the whole record refuses RANGE.
 * `retention` is rho^(time since the most recent drive), and `threshold` is the
 * explicit fade/erosion cutoff a medium may apply; the trace records its own
 * eroded sample count rather than silently thresholding x or y.
 */
export function memoryControl({
  decay = 0.94,
  angle = 0.035,
  scale = 1,
  threshold = 0.15,
  dt = 1 / 240,
  steps = 2400,
  x0 = 0,
  y0 = 0,
  events = [],
} = {}) {
  needRange(decay, 0, 1, "decay");
  needFinite(angle, "angle");
  needFinite(scale, "scale");
  if (!(scale > 0)) fail("RANGE", "scale must be > 0");
  const rho = decay * scale;
  if (!(rho < 1)) fail("RANGE", `contractive memory requires decay*scale < 1, got ${rho}`);
  needRange(threshold, 0, 1, "threshold");
  needDt(dt);
  needSteps(steps);
  needRange(x0, -1, 1, "x0");
  needRange(y0, -1, 1, "y0");
  const evs = sortedUniqueEvents(events, steps, ["x", "y"]);
  for (let i = 0; i < evs.length; i++) {
    needRange(evs[i].x, -1, 1, `events[${i}].x`);
    needRange(evs[i].y, -1, 1, `events[${i}].y`);
  }

  let p = Object.freeze({ x: x0, y: y0 });
  const xs = [];
  const ys = [];
  const retention = [];
  let erodedSamples = 0;
  let eventIndex = 0;
  let lastDriveStep = 0;
  let maxRadius = Math.hypot(p.x, p.y);
  let fixedPointResidual = null;

  for (let i = 0; i <= steps; i++) {
    let ev = null;
    if (eventIndex < evs.length && evs[eventIndex].step === i) ev = evs[eventIndex++];
    // At step zero the initial state is already the sample; sparse drives are 1..steps.
    if (i > 0) {
      p = feedbackStep(p, {
        decay,
        angle,
        scale,
        input: ev === null ? { x: 0, y: 0 } : { x: ev.x, y: ev.y },
      });
      if (ev !== null) {
        lastDriveStep = i;
        const fp = feedbackFixedPoint({
          decay,
          angle,
          scale,
          input: { x: ev.x, y: ev.y },
        });
        const after = feedbackStep(fp, { decay, angle, scale, input: { x: ev.x, y: ev.y } });
        fixedPointResidual = Math.hypot(after.x - fp.x, after.y - fp.y);
      }
    }
    const retained = Math.pow(rho, i - lastDriveStep);
    if (retained < threshold) erodedSamples++;
    xs.push(frozenPoint(i * dt, p.x, retained));
    ys.push(frozenPoint(i * dt, p.y, retained));
    retention.push(frozenPoint(i * dt, retained, 1));
    maxRadius = Math.max(maxRadius, Math.hypot(p.x, p.y));
    if (i < steps) p = Object.freeze(p);
  }

  const method =
    `p[k] = ${decay} * R(${angle}) * ${scale} * p[k-1] + u[k]; ` +
    `spectral radius decay*scale = ${rho} < 1; sparse drive at declared steps; envelope/retention = rho^(t-lastDriveStep); ` +
    `erosion threshold = ${threshold} (reported, not applied to x or y)`;
  return Object.freeze({
    kind: "simon.expressive.memory.v1",
    precision: "approximate",
    sampleRateHz: 1 / dt,
    decay,
    angle,
    scale,
    threshold,
    spectralRadius: rho,
    x: freezeSignal({ generator: "expressive-memory-x", dt, steps, method, control: xs }),
    y: freezeSignal({ generator: "expressive-memory-y", dt, steps, method, control: ys }),
    retention: freezeSignal({ generator: "expressive-memory-retention", dt, steps, method, control: retention }),
    metrics: Object.freeze({
      maxRadius,
      finalRadius: Math.hypot(xs.at(-1).x, ys.at(-1).x),
      fixedPointResidual,
      drives: evs.length,
      threshold,
      erodedSamples,
    }),
  });
}

/**
 * Controllable correlated drift + independent phase.
 *
 * d[k] = clamp(persistence*d[k-1] + innovation*z[k], -bound, bound), where
 * z[k] is boundedJitter in [-innovation, innovation] from the existing seeded
 * hash. This is a bounded AR(1)/leaky-integrator approximation of correlated
 * disorder, not an Ornstein-Uhlenbeck claim. The second channel is a Lissajous
 * projection of a frequency declared in seconds, deliberately not in beats.
 */
export function driftPhaseControl({
  seed = 2026,
  persistence = 0.92,
  innovation = 0.06,
  bound = 0.5,
  dt = 1 / 240,
  steps = 2400,
  phaseHz = 0.137,
  phaseOffsetTurns = 0.11,
  phaseCoupling = 0.35,
} = {}) {
  if (!Number.isSafeInteger(seed)) fail("BAD_SEED", "seed must be a safe integer");
  needRange(persistence, 0, 0.999, "persistence");
  needRange(innovation, 0, 1, "innovation");
  needRange(bound, 1e-12, 1, "bound");
  needDt(dt);
  needSteps(steps);
  if (!(phaseHz > 0)) fail("RANGE", "phaseHz must be > 0");
  needFinite(phaseOffsetTurns, "phaseOffsetTurns");
  needFinite(phaseCoupling, "phaseCoupling");

  let d = 0;
  let saturated = 0;
  let lag1 = 0;
  let previous = null;
  const ds = [];
  const px = [];
  const py = [];

  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    if (i > 0) {
      const z = boundedJitter({ seed, index: i, iy: 101, amount: innovation });
      d = feedbackStep(
        { x: d, y: 0 },
        { decay: persistence, angle: 0, scale: 1, input: { x: z, y: 0 } },
      ).x;
      if (d > bound || d < -bound) {
        d = Math.max(-bound, Math.min(bound, d));
        saturated++;
      }
    }
    if (previous !== null) lag1 += d * previous;
    previous = d;
    ds.push(frozenPoint(t, d, 1 - Math.abs(d) / bound));
    // Independent temporal structure: frequencies are in seconds, not beats.
    // lissajousPoint(a=2π f, b=3π f) closes only after two phase cycles.
    const hz2 = phaseHz * 1.5;
    const point = lissajousPoint({
      a: TAU * phaseHz,
      b: TAU * hz2,
      phi: TAU * phaseOffsetTurns,
      psi: TAU * (phaseOffsetTurns / 2 + phaseCoupling * d),
      t,
    });
    px.push(frozenPoint(t, point.x, 1));
    py.push(frozenPoint(t, point.y, 1));
  }
  let sumSq = 0;
  for (let i = 0; i <= steps; i++) sumSq += ds[i].x * ds[i].x;
  const rms = Math.sqrt(sumSq / (steps + 1));

  const method =
    `d[k] = clamp(${persistence}*d[k-1] + boundedJitter(seed=${seed},innov=${innovation}), ±${bound}); ` +
    `phase p(t) = (sin(2*pi*${phaseHz}*t + ${TAU * phaseOffsetTurns}), sin(3*pi*${phaseHz}*t + ${TAU * (phaseOffsetTurns / 2 + phaseCoupling * d)})); ` +
    "phase frequencies are in seconds, not beats";
  return Object.freeze({
    kind: "simon.expressive.drift-phase.v1",
    precision: "approximate",
    sampleRateHz: 1 / dt,
    seed,
    persistence,
    innovation,
    bound,
    phaseHz,
    drift: freezeSignal({ generator: "expressive-correlated-drift", seed, dt, steps, method, control: ds }),
    phaseX: freezeSignal({ generator: "expressive-independent-phase-x", seed, dt, steps, method, control: px }),
    phaseY: freezeSignal({ generator: "expressive-independent-phase-y", seed, dt, steps, method, control: py }),
    metrics: Object.freeze({
      rms,
      lag1Energy: lag1,
      boundarySaturations: saturated,
      independentPeriodSec: 2 / phaseHz,
    }),
  });
}
