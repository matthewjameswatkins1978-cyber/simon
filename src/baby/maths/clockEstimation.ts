// SIMON-MATHS-CREATIVE-SUPPORT-003: bounded clock-drift and BPM smoothing
// estimators requested by Baby Connect's external clock follower (issue #7).
//
// Connect's SharedClock remains the single authoritative clock. These helpers
// are pure numerical estimators/advice: no state, timers, I/O, or authority.
//
//   - estimateClockDriftTheilSen(observations, maxSamples = 256): bounded
//     Theil-Sen drift estimator returning the same success/refusal field shape
//     as Connect's estimateClockDrift. Slopes are pairwise medianed and the
//     intercept is the median of y_i - slope*x_i; residuals are measured
//     against that fit.
//   - smoothBpmObservations(pairs, { convergenceWindowMs, maxSamples? }):
//     bounded recursive recency filter over (hostMs, bpm) pairs. Starting from
//     the first estimate, each later estimate is blended by
//     alpha = 1 - exp(-ln(20) * dtMs / convergenceWindowMs), so a step in BPM
//     moves monotonically and leaves at most 5% of the old error after one
//     explicit convergence window. Advisory output only.
//
// Both are deterministic, float64, and bounded (default 256 samples, hard cap
// 512; Theil-Sen pairwise work is at most 512*511/2 slopes). Refusals are
// returned as data, matching Connect's DriftRefusal convention.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation.

export const CLOCK_ESTIMATION_LIMITS = Object.freeze({
  defaultMaxSamples: 256,
  maxSamples: 512,
  /** Fraction of old error remaining after one convergence window. */
  residualErrorAfterWindow: 0.05,
});

export interface ClockObservation {
  readonly hostMs: number;
  /** Observed value in the compared domain (e.g. MIDI clock ms or audio sample). */
  readonly domainValue: number;
  /** Domain units per second (e.g. audio sampleRate, 24 MIDI clocks/s, 1000 for ms). */
  readonly domainUnitsPerSecond: number;
}

export type DriftRefusalCode =
  | "INSUFFICIENT_SAMPLES"
  | "NON_MONOTONIC"
  | "NON_FINITE"
  | "INVALID_WINDOW";

export interface DriftEstimate {
  readonly ok: true;
  readonly samples: number;
  /** Slave drift relative to master in parts per million (positive = slave faster). */
  readonly driftPpm: number;
  /** Observed residual RMS in master-equivalent domain units. */
  readonly rmsResidual: number;
  readonly maxResidual: number;
  readonly windowStart: number;
  readonly windowEnd: number;
}

export interface DriftRefusal {
  readonly ok: false;
  readonly code: DriftRefusalCode;
  readonly message: string;
}

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const pos0 = (v: number): number => (v === 0 ? 0 : v);

function medianSorted(sorted: readonly number[]): number {
  const n = sorted.length;
  const mid = n >> 1;
  return n % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Bounded Theil-Sen clock drift estimator. Uses the last maxSamples
 * observations, requires strictly increasing finite hostMs and finite positive
 * domainUnitsPerSecond, and returns the same field shape as
 * Connect's estimateClockDrift.
 */
export function estimateClockDriftTheilSen(
  observations: readonly ClockObservation[],
  maxSamples: number = CLOCK_ESTIMATION_LIMITS.defaultMaxSamples
): DriftEstimate | DriftRefusal {
  if (!Array.isArray(observations) || observations.length < 2) {
    return { ok: false, code: "INSUFFICIENT_SAMPLES", message: "at least two observations are required" };
  }
  if (
    !Number.isInteger(maxSamples) ||
    maxSamples < 2 ||
    maxSamples > CLOCK_ESTIMATION_LIMITS.maxSamples
  ) {
    return {
      ok: false,
      code: "INVALID_WINDOW",
      message: `maxSamples must be an integer in [2, ${CLOCK_ESTIMATION_LIMITS.maxSamples}]`,
    };
  }
  const slice = observations.length > maxSamples ? observations.slice(observations.length - maxSamples) : observations;
  const n = slice.length;
  const xs = new Array<number>(n);
  const ys = new Array<number>(n);
  let prevX = -Infinity;
  let windowStart = 0;
  for (let i = 0; i < n; i++) {
    const o = slice[i];
    if (o === null || typeof o !== "object") {
      return { ok: false, code: "NON_FINITE", message: "observation must be an object" };
    }
    if (!isFin(o.hostMs) || !isFin(o.domainValue) || !isFin(o.domainUnitsPerSecond) || o.domainUnitsPerSecond <= 0) {
      return { ok: false, code: "NON_FINITE", message: "observation contains a non-finite or non-positive value" };
    }
    if (o.hostMs <= prevX) {
      return { ok: false, code: "NON_MONOTONIC", message: "hostMs must be strictly increasing" };
    }
    const y = o.domainValue / (o.domainUnitsPerSecond / 1000);
    if (!isFin(y)) {
      return { ok: false, code: "NON_FINITE", message: "master-equivalent observation value is not finite" };
    }
    if (i === 0) windowStart = o.hostMs;
    prevX = o.hostMs;
    xs[i] = o.hostMs;
    ys[i] = y;
  }

  // All pairwise slopes (bounded by maxSamples cap); hostMs is strictly increasing.
  const pairCount = (n * (n - 1)) / 2;
  const slopes = new Array<number>(pairCount);
  let p = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = xs[j]! - xs[i]!;
      const dy = ys[j]! - ys[i]!;
      const s = dy / dx;
      if (!isFin(s)) {
        return { ok: false, code: "NON_FINITE", message: `pairwise slope (${i},${j}) is not finite` };
      }
      slopes[p++] = s;
    }
  }
  slopes.sort((a, b) => a - b);
  const slope = medianSorted(slopes);
  if (!isFin(slope)) {
    return { ok: false, code: "NON_FINITE", message: "median slope is not finite" };
  }

  // Theil-Sen intercept: median of y_i - slope*x_i.
  const intercepts = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const b = ys[i]! - slope * xs[i]!;
    if (!isFin(b)) {
      return { ok: false, code: "NON_FINITE", message: "Theil-Sen intercept candidate is not finite" };
    }
    intercepts[i] = b;
  }
  intercepts.sort((a, b) => a - b);
  const intercept = medianSorted(intercepts);
  if (!isFin(intercept)) {
    return { ok: false, code: "NON_FINITE", message: "median intercept is not finite" };
  }

  // Residuals against the fitted line; scale before squaring to avoid overflow.
  const residuals = new Array<number>(n);
  let maxResidual = 0;
  for (let i = 0; i < n; i++) {
    const fitted = slope * xs[i]! + intercept;
    if (!isFin(fitted)) {
      return { ok: false, code: "NON_FINITE", message: "fitted value is not finite" };
    }
    const residual = Math.abs(fitted - ys[i]!);
    if (!isFin(residual)) {
      return { ok: false, code: "NON_FINITE", message: "residual is not finite" };
    }
    residuals[i] = residual;
    if (residual > maxResidual) maxResidual = residual;
  }
  let sumSqScaled = 0;
  if (maxResidual > 0) {
    for (let i = 0; i < n; i++) {
      const r = residuals[i]! / maxResidual;
      sumSqScaled += r * r;
    }
  }
  const rmsResidual = maxResidual === 0 ? 0 : maxResidual * Math.sqrt(sumSqScaled / n);
  if (!isFin(rmsResidual)) {
    return { ok: false, code: "NON_FINITE", message: "residual RMS is not finite" };
  }
  const driftRaw = (slope - 1) * 1e6;
  if (!isFin(driftRaw)) {
    return { ok: false, code: "NON_FINITE", message: "drift in ppm is not finite" };
  }
  return {
    ok: true,
    samples: n,
    driftPpm: Math.round(driftRaw),
    rmsResidual: pos0(rmsResidual),
    maxResidual: pos0(maxResidual),
    windowStart,
    windowEnd: xs[n - 1]!,
  };
}

// --- bounded BPM smoothing for external clock followers ---------------------

export interface BpmObservation {
  readonly hostMs: number;
  readonly bpm: number;
}

export interface BpmSmoothingOptions {
  /** Explicit convergence window in ms; after this elapsed time <=5% old error remains. Must be finite > 0. */
  readonly convergenceWindowMs: number;
  /** Optional window length cap; default 256, hard cap 512. */
  readonly maxSamples?: number;
}

export interface BpmSmoothingEstimate {
  readonly ok: true;
  readonly samples: number;
  /** Advisory smoothed BPM; Connect's SharedClock stays authoritative. */
  readonly smoothedBpm: number;
  readonly convergenceWindowMs: number;
  readonly windowStart: number;
  readonly windowEnd: number;
}

export type BpmRefusalCode =
  | "INSUFFICIENT_SAMPLES"
  | "NON_FINITE"
  | "NON_MONOTONIC"
  | "NON_POSITIVE_BPM"
  | "INVALID_WINDOW";

export interface BpmSmoothingRefusal {
  readonly ok: false;
  readonly code: BpmRefusalCode;
  readonly message: string;
}

/**
 * Bounded BPM recency filter over observation pairs. Each step uses
 * alpha = 1 - exp(-ln(20) * dtMs / convergenceWindowMs), equivalent to a
 * one-pole time constant tau = convergenceWindowMs / ln(20), so a tempo cut
 * such as 120 -> 60 moves monotonically toward the new estimate and leaves at
 * most 5% of the old error after convergenceWindowMs. The first pair
 * initialises the estimate; no state is kept between calls.
 */
export function smoothBpmObservations(
  observations: readonly BpmObservation[],
  options: BpmSmoothingOptions
): BpmSmoothingEstimate | BpmSmoothingRefusal {
  if (!Array.isArray(observations) || observations.length < 1) {
    return { ok: false, code: "INSUFFICIENT_SAMPLES", message: "at least one (hostMs, bpm) observation is required" };
  }
  if (options === null || typeof options !== "object") {
    return { ok: false, code: "INVALID_WINDOW", message: "options with convergenceWindowMs are required" };
  }
  const windowMs = options.convergenceWindowMs;
  if (!isFin(windowMs) || !(windowMs > 0)) {
    return { ok: false, code: "INVALID_WINDOW", message: "convergenceWindowMs must be finite and > 0" };
  }
  const maxSamples = options.maxSamples ?? CLOCK_ESTIMATION_LIMITS.defaultMaxSamples;
  if (!Number.isInteger(maxSamples) || maxSamples < 1 || maxSamples > CLOCK_ESTIMATION_LIMITS.maxSamples) {
    return {
      ok: false,
      code: "INVALID_WINDOW",
      message: `maxSamples must be an integer in [1, ${CLOCK_ESTIMATION_LIMITS.maxSamples}]`,
    };
  }
  const slice = observations.length > maxSamples ? observations.slice(observations.length - maxSamples) : observations;
  const n = slice.length;
  const tauMs = windowMs / Math.log(1 / CLOCK_ESTIMATION_LIMITS.residualErrorAfterWindow);
  let prevX = -Infinity;
  let smoothed = 0;
  let windowStart = 0;
  for (let i = 0; i < n; i++) {
    const o = slice[i];
    if (o === null || typeof o !== "object") {
      return { ok: false, code: "NON_FINITE", message: "observation must be an object" };
    }
    if (!isFin(o.hostMs) || !isFin(o.bpm)) {
      return { ok: false, code: "NON_FINITE", message: "observation hostMs and bpm must be finite" };
    }
    if (!(o.bpm > 0)) {
      return { ok: false, code: "NON_POSITIVE_BPM", message: "bpm must be > 0" };
    }
    if (o.hostMs <= prevX) {
      return { ok: false, code: "NON_MONOTONIC", message: "hostMs must be strictly increasing (positive dt)" };
    }
    if (i === 0) {
      windowStart = o.hostMs;
      smoothed = o.bpm;
    } else {
      const dtMs = o.hostMs - prevX;
      const ratio = dtMs / tauMs;
      const alpha = -Math.expm1(-ratio);
      if (!isFin(alpha)) {
        return { ok: false, code: "NON_FINITE", message: "smoothing alpha is not finite" };
      }
      const a = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
      const next = smoothed + (o.bpm - smoothed) * a;
      if (!isFin(next)) {
        return { ok: false, code: "NON_FINITE", message: "smoothed BPM is not finite" };
      }
      // Convex combination must stay between the previous and new estimate.
      const lo = Math.min(smoothed, o.bpm);
      const hi = Math.max(smoothed, o.bpm);
      smoothed = next < lo ? lo : next > hi ? hi : next;
    }
    prevX = o.hostMs;
  }
  if (!isFin(smoothed)) {
    return { ok: false, code: "NON_FINITE", message: "smoothed BPM is not finite" };
  }
  return {
    ok: true,
    samples: n,
    smoothedBpm: pos0(smoothed),
    convergenceWindowMs: windowMs,
    windowStart,
    windowEnd: slice[n - 1]!.hostMs,
  };
}
