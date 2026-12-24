// SIMON-MATHS-CREATIVE-SUPPORT-003: bounded control-transfer numerics
// requested by Baby Connect's parameter-mapping layer (issue #7).
//
// Pure, allocation-free scalar helpers; Connect owns mapping state, contracts,
// clock and integration. No new state or authority lives here.
//
//   - applyControlCurve(curve, x): total map for float64 x to [0, 1].
//     Out-of-range finite x clamps to [0, 1]; NaN falls back to 0; +Infinity
//     becomes 1 and -Infinity becomes 0. Every named curve has an inverse
//     variant. exp = x^2 and log = sqrt(x) match Connect's existing curve
//     names; scurve = 3x^2 - 2x^3.
//   - smoothOnePole(prev, target, dtMs, tauMs): exact one-pole update
//     prev + (target - prev) * (1 - exp(-dtMs / tauMs)), using expm1 for
//     small-step accuracy. Output is guaranteed to stay between prev and
//     target (and hence inside [0, 1]); invalid inputs refuse explicitly.
//   - softPickupGate(normalizedInput, currentValue, tolerance = 0.05): true
//     only when both values are finite in [0, 1] and within tolerance of each
//     other. Non-finite or out-of-range input fails closed (false).
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation.

import { DataBoundaryError } from "../../core/data.js";

export const CONTROL_TRANSFER_LIMITS = Object.freeze({
  /** Fallback returned for NaN input to the total curve family. */
  nanFallback: 0,
  /** Default proximity tolerance for soft pickup (matches Connect cv.ts). */
  defaultPickupTolerance: 0.05,
});

export const CONTROL_CURVES: readonly string[] = Object.freeze([
  "linear",
  "exp",
  "log",
  "scurve",
  "linear-inverse",
  "exp-inverse",
  "log-inverse",
  "scurve-inverse",
]);

export type ControlCurve =
  | "linear"
  | "exp"
  | "log"
  | "scurve"
  | "linear-inverse"
  | "exp-inverse"
  | "log-inverse"
  | "scurve-inverse";

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const pos0 = (v: number): number => (v === 0 ? 0 : v);

const clamp01 = (x: number): number => {
  if (typeof x !== "number" || Number.isNaN(x)) return CONTROL_TRANSFER_LIMITS.nanFallback;
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return x;
};

const smoothstep = (t: number): number => t * t * (3 - 2 * t);

// Monotone inverse of smoothstep on [0, 1] by fixed 60-step bisection.
function inverseSmoothstep(y: number): number {
  if (y <= 0) return 0;
  if (y >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (smoothstep(mid) < y) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Apply a named bounded transfer curve to x, returning a finite number in
 * [0, 1] for every float64 input (total function family). NaN falls back to
 * CONTROL_TRANSFER_LIMITS.nanFallback (0); finite out-of-range values clamp.
 */
export function applyControlCurve(curve: ControlCurve, x: number): number {
  if (!CONTROL_CURVES.includes(curve)) {
    fail("BAD_INPUT", `unknown control curve '${String(curve)}'; expected one of ${CONTROL_CURVES.join(", ")}`);
  }
  const t = clamp01(x);
  let out: number;
  switch (curve) {
    case "linear":
      out = t;
      break;
    case "exp":
      out = t * t;
      break;
    case "log":
      out = Math.sqrt(t);
      break;
    case "scurve":
      out = smoothstep(t);
      break;
    case "linear-inverse":
      out = t;
      break;
    case "exp-inverse":
      out = Math.sqrt(t);
      break;
    case "log-inverse":
      out = t * t;
      break;
    case "scurve-inverse":
      out = inverseSmoothstep(t);
      break;
  }
  if (!isFin(out)) fail("NON_FINITE", `control curve '${curve}' produced a non-finite value`);
  return pos0(clamp01(out));
}

/**
 * Exact one-pole smoothing step, bounded to stay between prev and target.
 * prev and target must be finite in [0, 1]; dtMs finite >= 0; tauMs finite > 0.
 * dtMs = 0 returns prev; as dtMs grows the result approaches target monotonically.
 */
export function smoothOnePole(prev: number, target: number, dtMs: number, tauMs: number): number {
  if (!isFin(prev) || !isFin(target)) fail("NON_FINITE", "prev and target must be finite numbers");
  if (!isFin(dtMs)) fail("NON_FINITE", "dtMs must be a finite number");
  if (!isFin(tauMs)) fail("NON_FINITE", "tauMs must be a finite number");
  if (prev < 0 || prev > 1) fail("RANGE", `prev must be in [0, 1], got ${prev}`);
  if (target < 0 || target > 1) fail("RANGE", `target must be in [0, 1], got ${target}`);
  if (dtMs < 0) fail("RANGE", `dtMs must be >= 0, got ${dtMs}`);
  if (!(tauMs > 0)) fail("RANGE", `tauMs must be > 0, got ${tauMs}`);
  if (dtMs === 0 || prev === target) return pos0(prev);
  const ratio = dtMs / tauMs;
  // expm1 keeps alpha accurate when dtMs << tauMs; -Infinity ratio gives alpha 1.
  const alpha = -Math.expm1(-ratio);
  if (!isFin(alpha)) fail("NON_FINITE", "one-pole alpha is not finite");
  const lo = Math.min(prev, target);
  const hi = Math.max(prev, target);
  let out = prev + (target - prev) * alpha;
  // Guard only rounding overshoot outside the convex hull [lo, hi].
  if (out < lo) out = lo;
  if (out > hi) out = hi;
  return pos0(out);
}

/**
 * Soft-pickup proximity gate (stateless): true only when normalizedInput and
 * currentValue are finite in [0, 1] and |normalizedInput - currentValue| <=
 * tolerance. Invalid arguments or non-finite values fail closed (false).
 * State (engaged/recalled) remains Connect's responsibility.
 */
export function softPickupGate(
  normalizedInput: number,
  currentValue: number,
  tolerance: number = CONTROL_TRANSFER_LIMITS.defaultPickupTolerance
): boolean {
  if (!isFin(normalizedInput) || !isFin(currentValue) || !isFin(tolerance)) return false;
  if (normalizedInput < 0 || normalizedInput > 1 || currentValue < 0 || currentValue > 1 || tolerance < 0) return false;
  const guard = Number.EPSILON * 8 * Math.max(1, Math.abs(normalizedInput), Math.abs(currentValue), Math.abs(tolerance));
  return Math.abs(normalizedInput - currentValue) <= tolerance + guard;
}
