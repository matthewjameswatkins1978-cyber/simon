// SIMON-BABY-MATHS-001: rotation / spiral / oscillator mechanisms.
// Thin trajectory layer over the exact 2D rotation cells already integrated in
// std.math (math.osc_bake / math.osc_step, ported from Mathematics Round 7,
// commit f76cd73: closed-form damped rotation with per-step cost O(1) and no
// per-step trigonometry; measured drift 1.4e-11 after 1e6 steps).
//
// This module reuses those cells through their PureLibrary impls with a local
// bounded context: every step burns our fuel and allocates against our budget,
// so evaluation stays bounded by construction. It never re-implements the cell
// mathematics.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation. Outputs are frozen JSON-serialisable
// plain data.

import { DataBoundaryError } from "../../core/data.js";
import { DEFAULT_LIMITS, type Limits, type PureFnContract, type PureFnContext } from "../../core/types.js";
import { STD_MATH } from "../../stdlib/math.js";

export const MOTION_LIMITS = Object.freeze({
  maxSteps: 16_384,
});

/**
 * Closed-form damped oscillator specification, matching std.math.osc_bake:
 * x'' = -omega0^2 x - 2 gamma x',  0 <= gamma < omega0, dt > 0.
 */
export interface OscSpec {
  readonly omega0: number;
  readonly gamma: number;
  readonly dt: number;
  readonly x0: number;
  readonly v0: number;
}

/** Sampled trajectory of the baked rotation cell. Length of xs/ys is steps+1. */
export interface OscTrajectory {
  readonly kind: "baby.maths.osc-trajectory";
  readonly precision: "approximate";
  readonly method: "closed-form rotation cell (std.math.osc_bake/osc_step, Mathematics R7 f76cd73)";
  readonly omega0: number;
  readonly gamma: number;
  readonly dt: number;
  readonly steps: number;
  readonly xs: readonly number[];
  readonly ys: readonly number[];
  /** Measured final radius drift: |hypot(x_N, y_N) - r0 * exp(-gamma*N*dt)|. */
  readonly radiusDrift: number;
  /** Analytic final envelope r0 * exp(-gamma * steps * dt); equals r0 for pure rotation. */
  readonly envelopeFinal: number;
}

/** Normalised, rate-stamped control signal for baby.sound / baby.graphics. */
export interface ControlSignal {
  readonly kind: "baby.maths.control";
  readonly unit: "normalized";
  readonly gain: number;
  readonly dt: number;
  readonly samples: readonly number[];
}

const fn = (name: string): PureFnContract => {
  const hit = STD_MATH.functions.find((f) => f.name === name);
  if (hit === undefined) {
    throw new DataBoundaryError("MISSING_PRIMITIVE", `std.math does not expose ${name}`);
  }
  return hit;
};
const OSC_BAKE = fn("math.osc_bake");
const OSC_STEP = fn("math.osc_step");

type OscState = {
  readonly x: number;
  readonly y: number;
  readonly a: number;
  readonly b: number;
  readonly wd: number;
  readonly gamma: number;
  readonly r0: number;
};

/** Narrow a std cell result (SimonValue) into a validated oscillator state. */
const asOscState = (v: unknown, what: string): OscState => {
  if (typeof v !== "object" || v === null) fail("BAD_STATE", `${what} is not an oscillator state record`);
  const rec = v as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const key of ["x", "y", "a", "b", "wd", "gamma", "r0"] as const) {
    if (!isFin(rec[key])) fail("BAD_STATE", `${what}.${key} is not a finite number`);
    out[key] = rec[key] as number;
  }
  return out as unknown as OscState;
};

const fail = (code: string, msg: string): never => {
  throw new DataBoundaryError(code, msg);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const assertSpec = (spec: OscSpec): void => {
  const keys: readonly (keyof OscSpec)[] = ["omega0", "gamma", "dt", "x0", "v0"];
  const rec = spec as unknown as Record<string, unknown>;
  for (const k of keys) {
    if (!isFin(rec[k])) fail("BAD_SPEC", `oscillator spec field '${k}' must be a finite number`);
  }
};

/**
 * Run the baked rotation cell for `steps` closed-form steps.
 * Refusals: BAD_SPEC (non-finite spec), SIZE_LIMIT (steps out of bounds),
 * plus whatever std.math raises: INVALID_ARGUMENT and ANGLE_OUT_OF_DOMAIN
 * from osc_bake, INVALID_ARGUMENT / NON_FINITE from osc_step.
 */
export function runOscillator(
  spec: OscSpec,
  steps: number,
  limits: { maxSteps?: number } = {}
): OscTrajectory {
  assertSpec(spec);
  const maxSteps = limits.maxSteps ?? MOTION_LIMITS.maxSteps;
  if (!Number.isInteger(steps) || steps < 0 || steps > maxSteps) {
    fail("SIZE_LIMIT", `steps must be an integer in [0, ${maxSteps}], got ${String(steps)}`);
  }

  // Bounded context: the std cells stay honest about their own per-step cost.
  const limits2: Limits = DEFAULT_LIMITS; // fixed policy; counters below are the live bound
  let fuelUsed = 0;
  const fuelMax = steps * 2 + 16; // bake burns 2; each step burns 1
  let allocUsed = 0;
  const allocMax = steps + 8;
  const ctx: PureFnContext = Object.freeze({
    burnFuel: (amount = 1) => {
      fuelUsed += amount;
      if (fuelUsed > fuelMax) fail("FUEL", `motion fuel ${fuelMax} exhausted`);
    },
    alloc: (count = 1) => {
      allocUsed += count;
      if (allocUsed > allocMax) fail("SIZE_LIMIT", `motion allocations ${allocMax} exhausted`);
    },
    limits: limits2,
  });

  // Bake the cell through the std primitive (revalidated by its own asserts).
  let st = asOscState(OSC_BAKE.impl([spec.omega0, spec.gamma, spec.dt, spec.x0, spec.v0], ctx), "osc_bake result");
  const xs: number[] = [st.x];
  const ys: number[] = [st.y];
  const r0 = st.r0;
  for (let i = 0; i < steps; i++) {
    st = asOscState(OSC_STEP.impl([st], ctx), `osc_step result at step ${i}`);
    xs.push(st.x);
    ys.push(st.y);
  }

  const envelopeFinal = r0 * Math.exp(-spec.gamma * steps * spec.dt);
  const radiusFinal = Math.hypot(xs[xs.length - 1]!, ys[ys.length - 1]!);
  const radiusDrift = Math.abs(radiusFinal - envelopeFinal);
  if (!Number.isFinite(radiusDrift)) fail("NON_FINITE", "radius drift is not finite");

  return Object.freeze({
    kind: "baby.maths.osc-trajectory",
    precision: "approximate",
    method: "closed-form rotation cell (std.math.osc_bake/osc_step, Mathematics R7 f76cd73)",
    omega0: spec.omega0,
    gamma: spec.gamma,
    dt: spec.dt,
    steps,
    xs: Object.freeze(xs),
    ys: Object.freeze(ys),
    radiusDrift,
    envelopeFinal,
  });
}

/**
 * Normalise a trajectory into a bounded control signal in [-1, 1].
 * Peak-scaling only when the trajectory exceeds unit amplitude; the applied
 * gain is recorded so nothing is silently rescaled.
 */
export function oscControlSignal(traj: OscTrajectory): ControlSignal {
  let peak = 0;
  for (const x of traj.xs) {
    const a = Math.abs(x);
    if (a > peak) peak = a;
  }
  if (!Number.isFinite(peak)) fail("NON_FINITE", "trajectory peak is not finite");
  const gain = peak > 1 ? 1 / peak : 1;
  const samples = traj.xs.map((x) => x * gain);
  return Object.freeze({
    kind: "baby.maths.control",
    unit: "normalized",
    gain,
    dt: traj.dt,
    samples: Object.freeze(samples),
  });
}

/**
 * Phase-plane points of a trajectory: the damped rotation cell traces a
 * logarithmic spiral (pure rotation traces a circle). Plottable pairs, frozen.
 */
export function phasePlanePoints(traj: OscTrajectory): readonly (readonly number[])[] {
  const pts: (readonly number[])[] = [];
  for (let i = 0; i < traj.xs.length; i++) {
    pts.push(Object.freeze([traj.xs[i]!, traj.ys[i]!]));
  }
  return Object.freeze(pts);
}
