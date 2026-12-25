// SIMON-MATHS-CREATIVE-SUPPORT-003: bounded correlation and uncertainty
// primitives requested by Baby Sound's theory/analysis lane (issue #7).
//
// Three pure functions over bounded finite numeric arrays:
//   - pearsonCorrelation(x, y): two-pass mean-centred Pearson r and r^2.
//   - autocorrelation(x, maxLag): biased, mean-centred sample autocorrelation
//     rho[k] = sum_{i=0}^{n-1-k} d[i]*d[i+k] / sum_{i=0}^{n-1} d[i]^2.
//   - meanConfidenceInterval(x, confidence): two-sided Student-t interval for
//     the population mean, using the sample standard deviation (n - 1).
//
// Honesty: every result is stamped precision "approximate" and records its
// method. Constant (zero-variance) inputs refuse RANGE rather than producing
// NaN or a fabricated r/rho. Incomplete-beta evaluation is bounded to 200
// continued-fraction iterations and 100 bisection steps. Nothing here claims
// statistical independence from correlation alone: autocorrelation at
// different lags is itself correlated, and a confidence interval assumes an
// approximately normal sampling model for the mean.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation. Outputs are frozen plain data.

import { DataBoundaryError } from "../../core/data.js";
import { STATS_LIMITS, summarize } from "./stats.js";

export const CORRELATION_LIMITS = Object.freeze({
  /** Maximum series length for Pearson/autocorrelation (bounds memory/time). */
  maxSamples: 4096,
  /** Maximum requested lag (bounds the O(n * maxLag) direct evaluation). */
  maxLag: 1024,
  /** Smallest and largest two-sided confidence levels accepted. */
  minConfidence: 0.5,
  maxConfidence: 0.999999,
});

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const pos0 = (v: number): number => (v === 0 ? 0 : v);

const checkSeries = (raw: readonly number[], name: string): number[] => {
  if (!Array.isArray(raw)) fail("BAD_INPUT", `${name} must be an array of numbers`);
  if (raw.length < 2) fail("BAD_INPUT", `${name} needs at least 2 values`);
  if (raw.length > CORRELATION_LIMITS.maxSamples) {
    fail("SIZE_LIMIT", `${name} length ${raw.length} exceeds ${CORRELATION_LIMITS.maxSamples}`);
  }
  const out: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const v = raw[i]!;
    if (!isFin(v)) fail("NON_FINITE", `${name}[${i}] must be a finite number`);
    out.push(v);
  }
  return out;
};

const freezeNumberArray = (values: readonly number[]): readonly number[] =>
  Object.freeze(values.map(pos0));

// --- Pearson correlation ----------------------------------------------------

export interface PearsonCorrelation {
  readonly kind: "baby.maths.pearson-correlation";
  readonly n: number;
  /** Pearson product-moment correlation in [-1, 1]. */
  readonly r: number;
  /** r squared, the coefficient of determination in [0, 1]. */
  readonly rSquared: number;
  readonly precision: "approximate";
  readonly method: string;
  readonly note: string;
}

/**
 * Pearson product-moment correlation of two equal-length finite samples.
 * Both means come from summarize() (Neumaier-compensated); deviations are
 * scaled by their maximum magnitude before squaring so large finite inputs
 * cannot overflow the intermediate sums. Constant input refuses RANGE.
 */
export function pearsonCorrelation(xRaw: readonly number[], yRaw: readonly number[]): PearsonCorrelation {
  const x = checkSeries(xRaw, "x");
  const y = checkSeries(yRaw, "y");
  if (x.length !== y.length) fail("BAD_DIM", `x and y lengths differ: ${x.length} vs ${y.length}`);
  const n = x.length;
  const mx = summarize(x).mean;
  const my = summarize(y).mean;
  const dx = new Array<number>(n);
  const dy = new Array<number>(n);
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    const a = x[i]! - mx;
    const b = y[i]! - my;
    if (!isFin(a) || !isFin(b)) fail("NON_FINITE", "centred deviation is not finite");
    dx[i] = a;
    dy[i] = b;
    sx = Math.max(sx, Math.abs(a));
    sy = Math.max(sy, Math.abs(b));
  }
  if (sx === 0) fail("RANGE", "x has zero variance; Pearson correlation is undefined");
  if (sy === 0) fail("RANGE", "y has zero variance; Pearson correlation is undefined");

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const a = dx[i]! / sx;
    const b = dy[i]! / sy;
    sxx += a * a;
    syy += b * b;
    sxy += a * b;
  }
  const denom = Math.sqrt(sxx * syy);
  if (!(denom > 0) || !isFin(denom)) fail("NON_FINITE", "Pearson denominator is not finite and positive");
  let r = sxy / denom;
  if (!isFin(r)) fail("NON_FINITE", "Pearson r is not finite");
  // Cauchy-Schwarz bounds |r| <= 1; clamp only a rounding overshoot.
  if (r > 1) r = 1;
  if (r < -1) r = -1;
  return Object.freeze({
    kind: "baby.maths.pearson-correlation",
    n,
    r: pos0(r),
    rSquared: pos0(r * r),
    precision: "approximate",
    method:
      "two-pass mean-centred Pearson r = sum(a*b)/sqrt(sum(a^2)*sum(b^2)); means from summarize (Neumaier); deviations scaled by max magnitude before squaring",
    note:
      "correlation measures linear association only; r or r^2 alone does not establish causation, independence, or an appropriate model",
  });
}

// --- sample autocorrelation -------------------------------------------------

export interface AutocorrelationResult {
  readonly kind: "baby.maths.autocorrelation";
  readonly n: number;
  readonly maxLag: number;
  readonly lags: readonly number[];
  /** Mean-centred biased sample autocorrelation rho[k], k = 0..maxLag; rho[0] = 1. */
  readonly values: readonly number[];
  readonly precision: "approximate";
  readonly method: string;
  readonly note: string;
}

/**
 * Mean-centred sample autocorrelation for lags 0..maxLag.
 * rho[k] = sum_{i=0}^{n-1-k} d[i] d[i+k] / sum_{i=0}^{n-1} d[i]^2,
 * where d = x - mean(x). This is the biased (full-window energy denominator)
 * convention, which keeps rho[0] = 1 and the sequence positive-semidefinite;
 * it is not divided by (n - k). Constant input refuses RANGE.
 */
export function autocorrelation(
  xRaw: readonly number[],
  maxLag: number = Math.min(32, 4095)
): AutocorrelationResult {
  const x = checkSeries(xRaw, "x");
  const n = x.length;
  const cap = Math.min(n - 1, CORRELATION_LIMITS.maxLag);
  if (!Number.isInteger(maxLag) || maxLag < 1 || maxLag > cap) {
    fail("BAD_COUNT", `maxLag must be an integer in [1, ${cap}]`);
  }
  const mean = summarize(x).mean;
  const d = new Array<number>(n);
  let scale = 0;
  for (let i = 0; i < n; i++) {
    const v = x[i]! - mean;
    if (!isFin(v)) fail("NON_FINITE", "centred deviation is not finite");
    d[i] = v;
    scale = Math.max(scale, Math.abs(v));
  }
  if (scale === 0) fail("RANGE", "x has zero variance; autocorrelation is undefined");
  let energy = 0;
  for (let i = 0; i < n; i++) {
    const v = d[i]! / scale;
    energy += v * v;
  }
  if (!(energy > 0) || !isFin(energy)) fail("NON_FINITE", "autocorrelation energy is not finite and positive");

  const values = new Array<number>(maxLag + 1);
  values[0] = 1;
  for (let k = 1; k <= maxLag; k++) {
    let acc = 0;
    for (let i = 0; i < n - k; i++) acc += (d[i]! / scale) * (d[i + k]! / scale);
    let rho = acc / energy;
    if (!isFin(rho)) fail("NON_FINITE", `autocorrelation at lag ${k} is not finite`);
    if (rho > 1) rho = 1;
    if (rho < -1) rho = -1;
    values[k] = pos0(rho);
  }
  const lags = Array.from({ length: maxLag + 1 }, (_, k) => k);
  return Object.freeze({
    kind: "baby.maths.autocorrelation",
    n,
    maxLag,
    lags: freezeNumberArray(lags),
    values: freezeNumberArray(values),
    precision: "approximate",
    method:
      "mean-centred biased sample autocorrelation rho[k] = sum_{i=0}^{n-1-k} d[i]*d[i+k] / sum_{i=0}^{n-1} d[i]^2; mean from summarize (Neumaier); deviations scaled before products",
    note:
      "the shrinking pair count (n-k) is not renormalised, so large lags are attenuated toward zero; autocorrelations at different lags are themselves correlated, so a single +/-1.96/sqrt(n) band is only a rough white-noise reference, not a simultaneous test",
  });
}

// --- Student-t mean confidence interval ------------------------------------

export interface MeanConfidenceInterval {
  readonly kind: "baby.maths.mean-confidence-interval";
  readonly n: number;
  readonly confidence: number;
  readonly mean: number;
  readonly stdDev: number;
  readonly standardError: number;
  readonly degreesOfFreedom: number;
  /** Two-sided critical value t_{(1+confidence)/2, df}. */
  readonly criticalT: number;
  readonly margin: number;
  readonly low: number;
  readonly high: number;
  readonly precision: "approximate";
  readonly method: string;
  readonly note: string;
}

// Lanczos approximation of ln(Gamma(x)) for x > 0 (double precision).
function lnGamma(x: number): number {
  const cof = [
    76.18009172947146,
    -86.50532032941677,
    24.01409824083091,
    -1.231739572450155,
    0.1208650973866179e-2,
    -0.5395239384953e-5,
  ];
  let y = x;
  const tmp0 = x + 5.5;
  const tmp = tmp0 - (x + 0.5) * Math.log(tmp0);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += cof[j]! / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

// Lentz continued fraction for the incomplete beta function (bounded 200 steps).
function betaContinuedFraction(a: number, b: number, x: number): number {
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 3e-14) break;
  }
  return h;
}

// Regularized incomplete beta I_x(a, b).
function regularizedBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) return (bt * betaContinuedFraction(a, b, x)) / a;
  return 1 - (bt * betaContinuedFraction(b, a, 1 - x)) / b;
}

// Two-sided Student-t critical value. If T ~ t_df, then
// P(|T| <= t) = 1 - I_x(df/2, 1/2) with x = df / (df + t^2), so solve
// I_x(df/2, 1/2) = 1 - confidence for x and invert.
function studentTCritical(df: number, confidence: number): number {
  const target = 1 - confidence;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (regularizedBeta(mid, df / 2, 0.5) < target) lo = mid;
    else hi = mid;
  }
  const x = (lo + hi) / 2;
  if (!(x > 0) || !(x < 1)) fail("NON_FINITE", "Student-t quantile solve left the open interval (0, 1)");
  const t = Math.sqrt((df * (1 - x)) / x);
  if (!isFin(t)) fail("NON_FINITE", "Student-t critical value is not finite");
  return t;
}

/**
 * Two-sided Student-t confidence interval for the mean:
 * mean +/- t_{(1+confidence)/2, n-1} * s / sqrt(n),
 * with the n - 1 sample standard deviation from summarize(). Requires n >= 2
 * and confidence in [0.5, 0.999999]. A zero sample variance gives a zero-width
 * interval and is reported honestly (s = 0), not refused.
 */
export function meanConfidenceInterval(
  valuesRaw: readonly number[],
  confidence: number = 0.95
): MeanConfidenceInterval {
  if (!isFin(confidence) || confidence < CORRELATION_LIMITS.minConfidence || confidence > CORRELATION_LIMITS.maxConfidence) {
    fail("RANGE", `confidence must be finite and in [${CORRELATION_LIMITS.minConfidence}, ${CORRELATION_LIMITS.maxConfidence}]`);
  }
  const s = summarize(valuesRaw);
  if (s.count > STATS_LIMITS.maxSamplePoints) fail("SIZE_LIMIT", "too many values for confidence interval");
  if (s.count < 2) fail("BAD_COUNT", "meanConfidenceInterval needs at least 2 values (n - 1 >= 1)");
  const df = s.count - 1;
  const standardError = s.stdDev / Math.sqrt(s.count);
  const criticalT = studentTCritical(df, confidence);
  const margin = criticalT * standardError;
  const low = s.mean - margin;
  const high = s.mean + margin;
  if (![standardError, criticalT, margin, low, high].every(isFin)) {
    fail("NON_FINITE", "confidence interval produced a non-finite value");
  }
  return Object.freeze({
    kind: "baby.maths.mean-confidence-interval",
    n: s.count,
    confidence,
    mean: pos0(s.mean),
    stdDev: pos0(s.stdDev),
    standardError: pos0(standardError),
    degreesOfFreedom: df,
    criticalT: pos0(criticalT),
    margin: pos0(margin),
    low: pos0(low),
    high: pos0(high),
    precision: "approximate",
    method:
      "two-sided Student-t interval mean +/- t_{(1+confidence)/2, n-1} * s/sqrt(n); s from summarize (n-1 denominator); critical t by regularized incomplete beta (Lentz continued fraction) plus bisection",
    note:
      "approximate interval assuming independent observations from an approximately normal population (or a roughly normal sampling mean); it does not correct for autocorrelation, multiple comparisons, or non-random sampling",
  });
}
