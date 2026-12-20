// SIMON-BABY-MATHS-002 batch 1: one-call generators for the frozen
// baby.maths.control-signal.v1 wire shape that Connect's
// control_signal_to_control adapter already consumes (per-step {t, x},
// scaled by envelope, gain-parameterised and clamped by the host side).
//
// Every generator is a pure bounded function: identical inputs replay
// bit-for-bit, all values stay inside the normalised [-1, 1] domain by
// construction (never after silent clamping), and every output carries an
// honest method line. Randomness only enters through the std seeded engine
// (stats.sampleUniform over std.rand Mulberry32); oscillation reuses the
// rotation cell (motion.runOscillator). Nothing here re-implements cores.
//
// Precision honesty: every generated point passes through float arithmetic
// (phase multiplication, ratios, trigonometry), so all signals are stamped
// precision "approximate" — values are as exact as the rounded float grid
// allows, no more. Refusals carry explicit codes before any value is drawn.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no
// eval, no Function, no dynamic code generation. Outputs are frozen
// JSON-serialisable plain data.

import { DataBoundaryError } from "../../core/data.js";
import { runOscillator } from "./motion.js";
import { sampleUniform } from "./stats.js";

export const CONTROL_LIMITS = Object.freeze({
  /** Maximum step count per generated signal (points = steps + 1). */
  maxSteps: 4095,
});

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** One control point of the v1 wire shape: time, value, amplitude envelope. */
export interface ControlPoint {
  readonly t: number;
  readonly x: number;
  readonly envelope: number;
}

/** Frozen baby.maths.control-signal.v1 record (matches the Connect wire). */
export interface ControlSignalV1 {
  readonly kind: "baby.maths.control-signal.v1";
  /** Generator identity: "lfo" | "adsr" | "ramp" | "jitter-walk" | "damped-oscillation". */
  readonly generator: string;
  readonly precision: "approximate";
  readonly sampleRateHz: number;
  /** Dominant/cycle frequency when the generator has one; absent otherwise. */
  readonly carrierHz?: number;
  /** Seed recorded when the generator uses the seeded std engine. */
  readonly seed?: number;
  readonly method: string;
  readonly control: readonly ControlPoint[];
}

const freezeSignal = (parts: Omit<ControlSignalV1, "kind" | "precision" | "sampleRateHz">, dt: number): ControlSignalV1 => {
  const withKind: Record<string, unknown> = {
    kind: "baby.maths.control-signal.v1",
    precision: "approximate",
    sampleRateHz: 1 / dt,
    ...parts,
  };
  if (!isFin(withKind.sampleRateHz)) fail("NON_FINITE", "dt is so small that sampleRateHz is not finite");
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(withKind)) if (v !== undefined) out[k] = v;
  return Object.freeze(out) as unknown as ControlSignalV1;
};

/** Grid validation shared by every generator: finite dt > 0, steps in [1, maxSteps]. */
const grid = (dt: unknown, steps: unknown): { dt: number; steps: number } => {
  if (!isFin(dt) || dt <= 0) fail("BAD_DT", "dt must be a finite number > 0");
  if (!isFin(steps) || !Number.isInteger(steps) || steps < 1 || steps > CONTROL_LIMITS.maxSteps) {
    fail("BAD_COUNT", `steps must be an integer in [1, ${CONTROL_LIMITS.maxSteps}]`);
  }
  return { dt: dt as number, steps: steps as number };
};

const point = (t: number, x: number, envelope: number): ControlPoint =>
  Object.freeze({ t, x: x === 0 ? 0 : x, envelope: envelope === 0 ? 0 : envelope });

// ---------------------------------------------------------------------------
// 1. LFO — analytic low-frequency oscillator shapes on a fixed grid
// ---------------------------------------------------------------------------

export const LFO_WAVEFORMS: readonly string[] = Object.freeze(["sine", "triangle", "square"]);

export interface LfoSpec {
  readonly waveform: "sine" | "triangle" | "square";
  /** Cycles per second; must be > 0. Recorded as the carrier. */
  readonly freqHz: number;
  /** Peak amplitude in (0, 1]. */
  readonly amp: number;
  readonly dt: number;
  readonly steps: number;
  /** Phase offset in turns (0 = rising zero-crossing); default 0. */
  readonly phaseTurns?: number;
  /** Constant centre line; requires |offset| + amp <= 1. */
  readonly offset?: number;
}

const waveValue = (waveform: "sine" | "triangle" | "square", theta: number): number => {
  if (waveform === "sine") return Math.sin(theta);
  const turns = theta / (2 * Math.PI);
  const f = turns - Math.floor(turns); // [0, 1)
  if (waveform === "square") return f < 0.5 ? 1 : -1;
  return f < 0.5 ? 4 * f - 1 : 3 - 4 * f; // triangle, [-1, 1]
};

/** Deterministic LFO in the normalised domain: offset + amp * wave(2*pi*f*t + phase). */
export function lfoControl(spec: LfoSpec): ControlSignalV1 {
  const { dt, steps } = grid(spec.dt, spec.steps);
  if (!LFO_WAVEFORMS.includes(spec.waveform)) fail("BAD_WAVEFORM", `waveform must be one of ${LFO_WAVEFORMS.join(", ")}`);
  if (!isFin(spec.freqHz) || spec.freqHz <= 0) fail("RANGE", "freqHz must be a finite number > 0");
  const amp = isFin(spec.amp) ? spec.amp : NaN;
  if (!(amp > 0 && amp <= 1)) fail("RANGE", "amp must be in (0, 1] for the normalised control domain");
  const offset = spec.offset ?? 0;
  if (!isFin(offset) || Math.abs(offset) + amp > 1) {
    fail("RANGE", `needs |offset| + amp <= 1 to stay in [-1, 1] by construction (got |${offset}| + ${amp})`);
  }
  const phaseTurns = spec.phaseTurns ?? 0;
  if (!isFin(phaseTurns)) fail("RANGE", "phaseTurns must be finite");
  const twoPi = 2 * Math.PI;
  const out: ControlPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    const x = offset + amp * waveValue(spec.waveform, twoPi * spec.freqHz * t + twoPi * phaseTurns);
    out.push(point(t, x, 1));
  }
  return freezeSignal(
    {
      generator: "lfo",
      carrierHz: spec.freqHz,
      method: `analytic ${spec.waveform} LFO: x = offset + amp * ${spec.waveform}(2*PI*freq*t + 2*PI*phase) on a.dt grid`,
      control: Object.freeze(out),
    },
    dt
  );
}

// ---------------------------------------------------------------------------
// 2. ADSR — piecewise-linear envelope on a constant carrier
// ---------------------------------------------------------------------------

export interface AdsrSpec {
  /** Attack time (seconds); 0 means an instantaneous attack. */
  readonly attackT: number;
  /** Decay time from peak level to sustain. */
  readonly decayT: number;
  /** Time held at sustain. */
  readonly sustainT: number;
  /** Release time from sustain down to 0. */
  readonly releaseT: number;
  /** Sustain level in [0, 1]. */
  readonly sustain: number;
  readonly dt: number;
  /** Carrier amplitude carried in x; in [0, 1], default 1. */
  readonly level?: number;
}

/**
 * Piecewise-linear ADSR envelope on a constant carrier: the ADSR shape lives
 * in `envelope` (amplitude semantics, like the physics demo signal) and
 * `x = level` stays constant, so a consumer multiplying x * envelope gets
 * the shaped signal directly. The grid may overshoot the last segment; the
 * envelope then honestly reports the held end value (0 after release).
 */
export function adsrControl(spec: AdsrSpec): ControlSignalV1 {
  const { dt } = grid(spec.dt, 1); // steps derived from total duration
  for (const [k, v] of [
    ["attackT", spec.attackT],
    ["decayT", spec.decayT],
    ["sustainT", spec.sustainT],
    ["releaseT", spec.releaseT],
  ] as const) {
    if (!isFin(v) || v < 0) fail("RANGE", `${k} must be a finite number >= 0`);
  }
  if (!isFin(spec.sustain) || spec.sustain < 0 || spec.sustain > 1) fail("RANGE", "sustain must be in [0, 1]");
  const level = spec.level ?? 1;
  if (!isFin(level) || level < 0 || level > 1) fail("RANGE", "level must be in [0, 1]");
  const total = spec.attackT + spec.decayT + spec.sustainT + spec.releaseT;
  if (total <= 0) fail("RANGE", "the four segment times must sum to more than 0");
  const steps = Math.ceil(total / dt);
  if (steps > CONTROL_LIMITS.maxSteps) {
    fail("SIZE_LIMIT", `grid needs ${steps + 1} points; ceiling is ${CONTROL_LIMITS.maxSteps + 1}`);
  }
  const envelopeAt = (t: number): number => {
    const seg = (start: number, dur: number, lo: number, hi: number): number | undefined => {
      if (t < start + dur) {
        const u = dur <= 0 ? 1 : Math.min(1, (t - start) / dur);
        return lo + u * (hi - lo);
      }
      return undefined;
    };
    return (
      seg(0, spec.attackT, 0, 1) ??
      seg(spec.attackT, spec.decayT, 1, spec.sustain) ??
      seg(spec.attackT + spec.decayT, spec.sustainT, spec.sustain, spec.sustain) ??
      seg(spec.attackT + spec.decayT + spec.sustainT, spec.releaseT, spec.sustain, 0) ??
      0
    );
  };
  const out: ControlPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    out.push(point(t, level, envelopeAt(t)));
  }
  return freezeSignal(
    {
      generator: "adsr",
      method:
        "piecewise-linear ADSR in `envelope` over a constant carrier x = level; grid overshoot holds the released value 0",
      control: Object.freeze(out),
    },
    dt
  );
}

// ---------------------------------------------------------------------------
// 3. Ramps — linear and exponential approach between two values
// ---------------------------------------------------------------------------

export const RAMP_SHAPES: readonly string[] = Object.freeze(["linear", "exponential"]);

export interface RampSpec {
  /** Start value in [-1, 1]. Exponential ramps require from > 0. */
  readonly from: number;
  /** End value in [-1, 1]. Exponential ramps require to > 0. */
  readonly to: number;
  readonly dt: number;
  readonly steps: number;
  readonly shape?: "linear" | "exponential";
}

/**
 * Approach curve from `from` to `to` across the grid. Linear shape is direct
 * interpolation; exponential shape moves geometrically (constant per-step
 * ratio) and refuses non-positive endpoints because log-domain movement is
 * only defined for positive signals.
 */
export function rampControl(spec: RampSpec): ControlSignalV1 {
  const { dt, steps } = grid(spec.dt, spec.steps);
  const shape = spec.shape ?? "linear";
  if (!RAMP_SHAPES.includes(shape)) fail("BAD_INPUT", `shape must be one of ${RAMP_SHAPES.join(", ")}`);
  if (!isFin(spec.from) || spec.from < -1 || spec.from > 1) fail("RANGE", "from must be in [-1, 1]");
  if (!isFin(spec.to) || spec.to < -1 || spec.to > 1) fail("RANGE", "to must be in [-1, 1]");
  if (shape === "exponential" && (spec.from <= 0 || spec.to <= 0)) {
    fail("RANGE", "exponential ramps move in log space and need positive endpoints");
  }
  const out: ControlPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    const u = i / steps;
    const x = shape === "linear" ? spec.from + u * (spec.to - spec.from) : spec.from * Math.pow(spec.to / spec.from, u);
    out.push(point(t, x, 1));
  }
  return freezeSignal(
    {
      generator: "ramp",
      method:
        shape === "linear"
          ? "linear interpolation x = from + u * (to - from), u = i / steps"
          : "geometric approach x = from * (to/from)^(i/steps); constant per-step ratio",
      control: Object.freeze(out),
    },
    dt
  );
}

// ---------------------------------------------------------------------------
// 4. Seeded jitter walk — bounded stochastic modulation
// ---------------------------------------------------------------------------

export const WALK_MODES: readonly string[] = Object.freeze(["reflect", "clamp"]);

export interface JitterWalkSpec {
  readonly seed: number;
  /** Maximum step size in (0, 1]. */
  readonly step: number;
  readonly dt: number;
  readonly steps: number;
  /** Start value in [-1, 1], default 0. */
  readonly start?: number;
  /** Boundary policy: reflect (default) folds back, clamp sticks. */
  readonly mode?: "reflect" | "clamp";
}

/**
 * Deterministic random walk in [-1, 1]: each delta is a uniform draw in
 * [-step, step] from the std seeded engine (stats.sampleUniform over std.rand
 * Mulberry32). ^reflect^ folds the walk back at the boundaries (|delta| <= 1
 * makes one fold sufficient); ^clamp^ sticks at the boundary instead and says
 * so in the method line. Same seed replays identically.
 */
export function jitterWalkControl(spec: JitterWalkSpec): ControlSignalV1 {
  const { dt, steps } = grid(spec.dt, spec.steps);
  const start = spec.start ?? 0;
  if (!isFin(spec.step) || !(spec.step > 0 && spec.step <= 1)) fail("RANGE", "step must be in (0, 1]");
  if (!isFin(start) || start < -1 || start > 1) fail("RANGE", "start must be in [-1, 1]");
  const mode = spec.mode ?? "reflect";
  if (!WALK_MODES.includes(mode)) fail("BAD_MODE", `mode must be one of ${WALK_MODES.join(", ")}`);
  const draws = sampleUniform(spec.seed, steps, -1, 1); // raises BAD_SEED/BAD_COUNT honestly
  const out: ControlPoint[] = [point(0, start, 1)];
  let x = start;
  for (let i = 0; i < steps; i++) {
    let y = x + spec.step * draws.values[i]!;
    if (y > 1) y = mode === "reflect" ? 2 - y : 1;
    if (y < -1) y = mode === "reflect" ? -2 - y : -1;
    x = y;
    out.push(point((i + 1) * dt, x, 1));
  }
  return freezeSignal(
    {
      generator: "jitter-walk",
      seed: draws.seed,
      method:
        mode === "reflect"
          ? "seeded walk x += step * uniform[-1,1), folded back into [-1,1] at the boundaries (one fold always suffices for step <= 1)"
          : "seeded walk x += step * uniform[-1,1), clamped at the boundaries (clamped walks stick there)",
      control: Object.freeze(out),
    },
    dt
  );
}

// ---------------------------------------------------------------------------
// 5. Damped oscillation — the physics signal from the lab demo, one call
// ---------------------------------------------------------------------------

export interface DampedSpec {
  /** Undamped natural frequency (rad/s); must be > gamma. */
  readonly omega0: number;
  /** Damping coefficient (1/s). */
  readonly gamma: number;
  readonly dt: number;
  readonly steps: number;
  /** Initial displacement. */
  readonly x0: number;
  /** Initial velocity. */
  readonly v0: number;
}

/**
 * The lab demo's control signal as a single call: the damped trajectory from
 * the rotation cell (motion.runOscillator), normalised by the initial
 * phase-plane radius, with the analytic exp(-gamma*t) amplitude envelope and
 * the analytic underdamped carrier sqrt(omega0^2 - gamma^2) / (2*pi). The
 * trajectory's own radius drift measurement rides along in `method`.
 */
export function dampedControl(spec: DampedSpec): ControlSignalV1 {
  const { dt, steps } = grid(spec.dt, spec.steps);
  if (!isFin(spec.omega0) || !isFin(spec.gamma)) fail("RANGE", "omega0 and gamma must be finite");
  const wd2 = spec.omega0 * spec.omega0 - spec.gamma * spec.gamma;
  if (!(wd2 > 0)) fail("RANGE", "dampedControl needs an underdamped cell: omega0^2 must exceed gamma^2");
  // runOscillator then re-validates its spec fields and the step bound.
  const traj = runOscillator({ omega0: spec.omega0, gamma: spec.gamma, dt, x0: spec.x0, v0: spec.v0 }, steps, {
    maxSteps: CONTROL_LIMITS.maxSteps,
  });
  const r0 = Math.hypot(traj.xs[0]!, traj.ys[0]!);
  if (!(r0 > 0)) fail("RANGE", "initial phase-plane radius is 0: the signal would be constant zero");
  const out: ControlPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    out.push(point(t, traj.xs[i]! / r0, Math.exp(-spec.gamma * t)));
  }
  return freezeSignal(
    {
      generator: "damped-oscillation",
      carrierHz: Math.sqrt(wd2) / (2 * Math.PI),
      method: `rotation-cell trajectory (runOscillator) normalised by r0=${r0}, analytic envelope exp(-gamma*t); measured radius drift ${traj.radiusDrift}`,
      control: Object.freeze(out),
    },
    dt
  );
}
