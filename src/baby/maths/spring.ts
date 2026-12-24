// SIMON-MATHS-CREATIVE-SUPPORT-003: bounded critically-damped spring /
// smooth-damp trajectory requested by Baby Graphics. Maths owns numerical
// trajectory only; Graphics owns named easing, pose/shape policy and scene
// transforms.
//
// Continuous critically damped spring relative to target:
//   y(t) = (y0 + (v0 + omega*y0)*t) * exp(-omega*t)
//   v(t) = (v0 - omega*(v0 + omega*y0)*t) * exp(-omega*t)
// with y0 = from - to and omega = 2*response/smoothTime. The default response
// multiplier 1 gives the familiar Unity SmoothDamp relation omega=2/smoothTime.
// Every sample is evaluated from the closed form (no per-frame trig); without
// a binding maxSpeed the trajectory at matched times is independent of dt
// (up to floating rounding).
//
// maxSpeed (optional, finite >= 0) caps both |velocity| and per-step
// displacement |x[i]-x[i-1]| <= maxSpeed*dt. When the unconstrained closed form
// would exceed that cap, the sample is projected back onto the cap and the
// remaining trajectory continues from the projected state using the exact
// semigroup step for this critically damped system. Every affected step index
// is reported in clampedSteps; clamped is true iff that list is non-empty.
// No cap is applied silently.
//
// settledStep is the first sample index where |x - to| <=
// SPRING_LIMITS.settlePositionTolerance and |v| <=
// SPRING_LIMITS.settleVelocityTolerance, or null if not reached within steps.
//
// Bounds: steps in [0, 16384], finite inputs, dt > 0, smoothTime > 0, response
// finite > 0, maxSpeed finite >= 0. Outputs frozen plain data.
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation.

import { DataBoundaryError } from "../../core/data.js";

export const SPRING_LIMITS = Object.freeze({
  maxSteps: 16_384,
  settlePositionTolerance: 1e-4,
  settleVelocityTolerance: 1e-4,
  /** exp(-z) underflows to 0 for z above this; avoids 0*Infinity overflow. */
  expUnderflowZ: 745,
});

export interface SpringSpec {
  readonly from: number;
  readonly to: number;
  readonly velocity0: number;
  /** Convergence time constant in the Unity SmoothDamp relation omega=2/smoothTime. Must be finite > 0. */
  readonly smoothTime: number;
  /** Optional velocity/displacement cap; finite >= 0. */
  readonly maxSpeed?: number;
  /** Fixed time step in seconds; finite > 0. */
  readonly dt: number;
  /** Number of steps in [0, 16384]; xs/vs have steps+1 samples. */
  readonly steps: number;
  /** Optional dimensionless natural-frequency multiplier (default 1): omega = 2*response/smoothTime. */
  readonly response?: number;
}

export interface SpringTrajectory {
  readonly xs: readonly number[];
  readonly vs: readonly number[];
  readonly dt: number;
  readonly steps: number;
  readonly settledStep: number | null;
  readonly precision: "approximate";
  readonly method: string;
  /** True iff maxSpeed projection changed at least one sample (including step 0 initial velocity). */
  readonly clamped: boolean;
  /** Number of sample indices where maxSpeed projection was applied. */
  readonly clampedCount: number;
  /** Sample indices where maxSpeed projection was applied. */
  readonly clampedSteps: readonly number[];
  /** Position settling tolerance used for settledStep. */
  readonly positionTolerance: number;
  /** Velocity settling tolerance used for settledStep. */
  readonly velocityTolerance: number;
}

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const pos0 = (v: number): number => (v === 0 ? 0 : v);

const clampMagnitude = (v: number, limit: number): number => (v > limit ? limit : v < -limit ? -limit : v);

/**
 * Fixed-dt critically-damped spring trajectory. See module header for the
 * exact closed form, response multiplier, maxSpeed projection and settlement
 * reporting.
 */
export function springTrajectory(spec: SpringSpec): SpringTrajectory {
  if (spec === null || typeof spec !== "object") fail("BAD_INPUT", "spec must be an object");
  const { from, to, velocity0, smoothTime, dt, steps } = spec;
  if (!isFin(from) || !isFin(to) || !isFin(velocity0)) {
    fail("NON_FINITE", "from, to and velocity0 must be finite numbers");
  }
  if (!isFin(smoothTime)) fail("NON_FINITE", "smoothTime must be a finite number");
  if (!isFin(dt)) fail("NON_FINITE", "dt must be a finite number");
  if (!isFin(steps) || !Number.isInteger(steps)) fail("BAD_COUNT", "steps must be a finite integer");
  if (!(smoothTime > 0)) fail("RANGE", "smoothTime must be > 0");
  if (!(dt > 0)) fail("RANGE", "dt must be > 0");
  if (steps < 0) fail("BAD_COUNT", "steps must be >= 0");
  if (steps > SPRING_LIMITS.maxSteps) {
    fail("SIZE_LIMIT", `steps ${steps} exceeds ${SPRING_LIMITS.maxSteps}`);
  }
  const response = spec.response ?? 1;
  if (!isFin(response)) fail("NON_FINITE", "response must be a finite number");
  if (!(response > 0)) fail("RANGE", "response must be > 0");
  const maxSpeed = spec.maxSpeed;
  if (maxSpeed !== undefined) {
    if (!isFin(maxSpeed)) fail("NON_FINITE", "maxSpeed must be a finite number");
    if (maxSpeed < 0) fail("RANGE", "maxSpeed must be >= 0");
  }
  const omega = (2 * response) / smoothTime;
  if (!isFin(omega) || !(omega > 0)) fail("RANGE", "natural frequency omega = 2*response/smoothTime is not finite and positive");

  const xs: number[] = [];
  const vs: number[] = [];
  const clampedSteps: number[] = [];
  const zLimit = SPRING_LIMITS.expUnderflowZ;

  let x = from;
  let v = velocity0;
  if (maxSpeed !== undefined && Math.abs(v) > maxSpeed) {
    v = v < 0 ? -maxSpeed : maxSpeed;
    clampedSteps.push(0);
  }
  xs.push(pos0(x));
  vs.push(pos0(v));

  // Once the cap has projected the state, subsequent unconstrained samples no
  // longer equal the original closed-form solution; continue with exact
  // constant-h semigroup steps from the projected state.
  let projected = clampedSteps.length > 0;

  for (let i = 1; i <= steps; i++) {
    let candidateX: number;
    let candidateV: number;
    if (!projected) {
      const t = i * dt;
      if (!isFin(t)) fail("NON_FINITE", "sample time i*dt is not finite");
      const z = omega * t;
      if (!isFin(z)) fail("NON_FINITE", "omega*t is not finite");
      if (z > zLimit) {
        candidateX = to;
        candidateV = 0;
      } else {
        const y0 = from - to;
        const c = velocity0 + omega * y0;
        if (!isFin(c)) fail("NON_FINITE", "closed-form coefficient is not finite");
        const e = Math.exp(-z);
        candidateX = to + (y0 + c * t) * e;
        candidateV = (velocity0 - omega * c * t) * e;
      }
    } else {
      const h = dt;
      const z = omega * h;
      if (!isFin(z)) fail("NON_FINITE", "omega*dt is not finite");
      if (z > zLimit) {
        candidateX = to;
        candidateV = 0;
      } else {
        const y = x - to;
        const c = v + omega * y;
        if (!isFin(c)) fail("NON_FINITE", "recurrence coefficient is not finite");
        const e = Math.exp(-z);
        candidateX = to + (y + c * h) * e;
        candidateV = (v - omega * c * h) * e;
      }
    }
    if (!isFin(candidateX) || !isFin(candidateV)) {
      fail("NON_FINITE", `spring trajectory became non-finite at step ${i}`);
    }

    if (maxSpeed !== undefined) {
      const nextXUnclamped = candidateX;
      const nextVUnclamped = candidateV;
      let nextX = nextXUnclamped;
      let nextV = nextVUnclamped;
      let hit = false;
      const dx = nextXUnclamped - x;
      const maxStep = maxSpeed * dt;
      if (isFin(maxStep) && Math.abs(dx) > maxStep) {
        nextX = x + (dx < 0 ? -maxStep : maxStep);
        hit = true;
      }
      if (Math.abs(nextVUnclamped) > maxSpeed) {
        nextV = clampMagnitude(nextVUnclamped, maxSpeed);
        hit = true;
      }
      if (hit) {
        projected = true;
        clampedSteps.push(i);
        candidateX = nextX;
        candidateV = nextV;
      }
    }

    if (!isFin(candidateX) || !isFin(candidateV)) {
      fail("NON_FINITE", `spring projection became non-finite at step ${i}`);
    }
    x = candidateX;
    v = candidateV;
    xs.push(pos0(x));
    vs.push(pos0(v));
  }

  let settledStep: number | null = null;
  for (let i = 0; i <= steps; i++) {
    if (
      Math.abs(xs[i]! - to) <= SPRING_LIMITS.settlePositionTolerance &&
      Math.abs(vs[i]!) <= SPRING_LIMITS.settleVelocityTolerance
    ) {
      settledStep = i;
      break;
    }
  }

  const method =
    `critically damped spring closed form y(t)=(y0+(v0+omega*y0)t)exp(-omega*t), ` +
    `v(t)=(v0-omega*(v0+omega*y0)t)exp(-omega*t); omega=2*response/smoothTime=` +
    `${omega}; response=${response}` +
    (maxSpeed === undefined
      ? "; no maxSpeed cap"
      : `; maxSpeed=${maxSpeed} projects |v| and |dx|<=maxSpeed*dt (explicit clampedSteps)`);

  return Object.freeze({
    xs: Object.freeze(xs),
    vs: Object.freeze(vs),
    dt,
    steps,
    settledStep,
    precision: "approximate" as const,
    method,
    clamped: clampedSteps.length > 0,
    clampedCount: clampedSteps.length,
    clampedSteps: Object.freeze(clampedSteps),
    positionTolerance: SPRING_LIMITS.settlePositionTolerance,
    velocityTolerance: SPRING_LIMITS.settleVelocityTolerance,
  });
}
