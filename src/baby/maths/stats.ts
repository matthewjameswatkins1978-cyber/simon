// SIMON-BABY-MATHS-001: descriptive statistics and seeded distributions.
// Reuses std primitives through their PureLibrary impls with a bounded context
// (the same pattern as motion.ts / sample.ts): the compensated sum is the
// std.math cell math.sum_compensated (Neumaier variant, Mathematics R7) and
// the seeded stream is the std.rand cell rand.next (Mulberry32) - the same
// deterministic engine std sampling uses. Nothing here re-implements those
// cores; this layer adds summaries, quantiles and distribution shapes.
//
// Honesty: summarize reports its compensation method, quantiles use the
// linear-interpolation convention p -> x_lo + (j - lo) * (x_hi - x_lo) with
// j = p * (n - 1), and the variance is the compensated two-pass sample
// variance (n - 1 denominator). Failures refuse with explicit codes.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation. Outputs are frozen JSON-serialisable
// plain data.

import { DataBoundaryError } from "../../core/data.js";
import { DEFAULT_LIMITS, type Limits, type PureFnContext } from "../../core/types.js";
import { STD_MATH } from "../../stdlib/math.js";
import { STD_RAND } from "../../stdlib/rand.js";

export const STATS_LIMITS = Object.freeze({
  maxValues: 65_536,
  maxSamplePoints: 65_536,
  maxBins: 1024,
  maxProbabilities: 256,
});

// std cell impls (resolved once; the PureLibrary tables are frozen at import)
const SUM_COMP = STD_MATH.functions.find((f) => f.name === "math.sum_compensated")!;
const RAND_NEXT = STD_RAND.functions.find((f) => f.name === "rand.next")!;

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const ctxOf = (fuelMax: number, allocMax: number): PureFnContext => {
  let fuelUsed = 0;
  let allocUsed = 0;
  return Object.freeze({
    burnFuel: (amount = 1) => {
      fuelUsed += amount;
      if (fuelUsed > fuelMax) fail("FUEL", `stats fuel ${fuelMax} exhausted`);
    },
    alloc: (count = 1) => {
      allocUsed += count;
      if (allocUsed > allocMax) fail("SIZE_LIMIT", `stats allocations ${allocMax} exhausted`);
    },
    limits: DEFAULT_LIMITS as Limits,
  });
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const asNum = (v: unknown, what: string): number => (isFin(v) ? v : fail("NON_FINITE", `${what} is not a finite number`));

/** Frozen descriptive summary of a numeric sample. */
export interface Summary {
  readonly kind: "baby.maths.summary";
  readonly count: number;
  readonly min: number;
  readonly max: number;
  readonly mean: number;
  /** Linear-interpolation median (convention j = p * (n - 1)). */
  readonly median: number;
  /** Sample variance (compensated two-pass, n - 1 denominator); 0 when n = 1. */
  readonly variance: number;
  readonly stdDev: number;
  readonly q1: number;
  readonly q3: number;
  readonly method: "math.sum_compensated (std.math, Neumaier) + two-pass deviations";
}

/** Linear-interpolation quantile on an ascending-sorted array. */
function quantileSorted(sorted: readonly number[], p: number): number {
  const j = p * (sorted.length - 1);
  const lo = Math.floor(j);
  const hi = Math.min(lo + 1, sorted.length - 1);
  const frac = j - lo;
  return sorted[lo]! + frac * (sorted[hi]! - sorted[lo]!);
}

/** Compensated sum through the std.math cell. */
function sumComp(values: readonly number[], ctx: PureFnContext): number {
  const r = SUM_COMP.impl([Object.freeze([...values])], ctx);
  return asNum(r, "sum_compensated");
}

/**
 * Descriptive summary of a numeric array. Non-finite values and wrong sizes
 * refuse with codes (BAD_INPUT, NON_FINITE, SIZE_LIMIT); the mean survives
 * catastrophic-cancellation datasets by using the std compensated-sum cell.
 */
export function summarize(valuesRaw: readonly number[]): Summary {
  if (!Array.isArray(valuesRaw)) fail("BAD_INPUT", "summarize needs an array of numbers");
  if (valuesRaw.length < 1) fail("BAD_INPUT", "summarize needs at least one value");
  const n = valuesRaw.length;
  if (n > STATS_LIMITS.maxValues) fail("SIZE_LIMIT", `too many values: ${n} > ${STATS_LIMITS.maxValues}`);
  const values: number[] = [];
  for (let i = 0; i < n; i++) values.push(asNum(valuesRaw[i]!, `values[${i}]`));

  const ctx = ctxOf(4 * n + 16, 2 * n + 16);
  const sum = sumComp(values, ctx);
  const mean = sum / n;

  const devs2 = values.map((v) => (v - mean) * (v - mean));
  const devSum = sumComp(devs2, ctx);
  const variance = n === 1 ? 0 : devSum / (n - 1);
  const stdDev = Math.sqrt(variance);

  const sorted = [...values].sort((a, b) => a - b);
  if (!isFiniteSafe(mean) || !isFiniteSafe(stdDev)) fail("NON_FINITE", "summary produced a non-finite value");

  return Object.freeze({
    kind: "baby.maths.summary",
    count: n,
    min: sorted[0]!,
    max: sorted[n - 1]!,
    mean,
    median: quantileSorted(sorted, 0.5),
    variance,
    stdDev,
    q1: quantileSorted(sorted, 0.25),
    q3: quantileSorted(sorted, 0.75),
    method: "math.sum_compensated (std.math, Neumaier) + two-pass deviations",
  });
}

const isFiniteSafe = (v: number): boolean => Number.isFinite(v);

/** Default probability grid for percentiles(): median, P90, P95, P99. */
export const DEFAULT_PERCENTILES: readonly number[] = Object.freeze([0.5, 0.9, 0.95, 0.99]);

function sortedFiniteValues(valuesRaw: readonly number[], what: string): number[] {
  if (!Array.isArray(valuesRaw)) fail("BAD_INPUT", `${what} needs an array of numbers`);
  const n = valuesRaw.length;
  if (n < 1) fail("BAD_INPUT", `${what} needs at least one value`);
  if (n > STATS_LIMITS.maxValues) fail("SIZE_LIMIT", `too many values: ${n} > ${STATS_LIMITS.maxValues}`);
  const values: number[] = [];
  for (let i = 0; i < n; i++) values.push(asNum(valuesRaw[i]!, `${what}[${i}]`));
  values.sort((a, b) => a - b);
  return values;
}

/**
 * Linear-interpolation quantile for q in [0, 1] on ascending order:
 * j = q*(n-1), x[j_lo] + (j-j_lo)*(x[j_hi]-x[j_lo]). This matches the
 * median/Q1/Q3 convention of summarize() and is the common type-7 quantile.
 * Refuses non-finite values, empty/oversized arrays and q outside [0,1].
 */
export function quantile(valuesRaw: readonly number[], q: number): number {
  if (!isFin(q)) fail("NON_FINITE", "q must be a finite number");
  if (q < 0 || q > 1) fail("RANGE", `q must be in [0, 1], got ${q}`);
  const sorted = sortedFiniteValues(valuesRaw, "quantile values");
  const out = quantileSorted(sorted, q);
  if (!isFiniteSafe(out)) fail("NON_FINITE", "quantile produced a non-finite value");
  return out === 0 ? 0 : out;
}

export interface PercentilesResult {
  readonly kind: "baby.maths.percentiles";
  readonly count: number;
  readonly probabilities: readonly number[];
  readonly values: readonly number[];
  readonly method: "linear interpolation on ascending order (type 7, j = p*(n-1)); matches summarize median and quartiles";
}

/**
 * Bounded simultaneous quantiles for probabilities in [0,1] (up to 256,
 * input order preserved; sorted once). Linear-interpolation convention matches
 * summarize()'s median/Q1/Q3: type 7, j=p*(n-1). The default probability grid
 * is [0.5, 0.9, 0.95, 0.99].
 */
export function percentiles(
  valuesRaw: readonly number[],
  probabilities: readonly number[] = DEFAULT_PERCENTILES
): PercentilesResult {
  if (!Array.isArray(probabilities) || probabilities.length < 1) {
    fail("BAD_INPUT", "probabilities must be a non-empty array");
  }
  if (probabilities.length > STATS_LIMITS.maxProbabilities) {
    fail("SIZE_LIMIT", `probabilities ${probabilities.length} exceeds ${STATS_LIMITS.maxProbabilities}`);
  }
  const probs: number[] = [];
  for (let i = 0; i < probabilities.length; i++) {
    const p = probabilities[i]!;
    if (!isFin(p)) fail("NON_FINITE", `probabilities[${i}] must be a finite number`);
    if (p < 0 || p > 1) fail("RANGE", `probabilities[${i}] must be in [0, 1], got ${p}`);
    probs.push(p);
  }
  const sorted = sortedFiniteValues(valuesRaw, "percentiles values");
  const out: number[] = [];
  for (const p of probs) {
    const v = quantileSorted(sorted, p);
    if (!isFiniteSafe(v)) fail("NON_FINITE", "percentiles produced a non-finite value");
    out.push(v === 0 ? 0 : v);
  }
  return Object.freeze({
    kind: "baby.maths.percentiles",
    count: sorted.length,
    probabilities: Object.freeze(probs),
    values: Object.freeze(out),
    method: "linear interpolation on ascending order (type 7, j = p*(n-1)); matches summarize median and quartiles",
  });
}

/** Deterministic sample record: the seed plus the frozen drawn values. */
export interface SeededSample {
  readonly kind: "baby.maths.sampled";
  readonly distribution: "uniform" | "normal";
  readonly seed: number;
  readonly values: readonly number[];
  readonly method: "rand.next (std.rand, Mulberry32)" | "rand.next pairs, Box-Muller transform";
}

/** One Mulberry32 step through the std.rand cell; returns [valueIn0_1, nextSeed]. */
function mulberryStep(seed: number, ctx: PureFnContext): readonly [number, number] {
  const r = RAND_NEXT.impl([seed], ctx) as Record<string, unknown>;
  const value = isFin(r.value) ? r.value : fail("BAD_STATE", "rand.next returned a non-finite value");
  const nextSeed =
    typeof r.seed === "number" && Number.isInteger(r.seed) ? r.seed : fail("BAD_STATE", "rand.next returned a malformed seed");
  return [value, nextSeed];
}

/**
 * n uniform samples in [lo, hi], deterministically drawn from the std seeded
 * engine. lo == hi is allowed (a constant stream). Replays the exact same
 * values for the same (seed, n, lo, hi).
 */
export function sampleUniform(seed: number, n: number, lo = 0, hi = 1): SeededSample {
  validateSampleArgs(seed, n, lo, hi, true);
  const ctx = ctxOf(4 * n + 16, n + 16);
  const out: number[] = [];
  let s = seed >>> 0;
  const span = hi - lo;
  for (let i = 0; i < n; i++) {
    const [u, next] = mulberryStep(s, ctx);
    s = next;
    out.push(asNum(lo + span * u, "sampleUniform value"));
  }
  return Object.freeze({
    kind: "baby.maths.sampled",
    distribution: "uniform",
    seed: seed >>> 0,
    values: Object.freeze(out),
    method: "rand.next (std.rand, Mulberry32)",
  });
}

/**
 * n normal samples N(mu, sigma^2) by the Box-Muller transform over std seeded
 * uniform pairs (u1 = 0 is replaced by 1 - u1 to protect the log). sigma = 0
 * yields the constant stream mu; sigma < 0 refuses.
 */
export function sampleNormal(seed: number, n: number, mu = 0, sigma = 1): SeededSample {
  validateSampleArgs(seed, n, mu, sigma, false);
  const ctx = ctxOf(4 * n + 16, n + 16);
  const out: number[] = [];
  let s = seed >>> 0;
  const pairs = Math.ceil(n / 2);
  const twoPi = 2 * Math.PI;
  for (let k = 0; k < pairs && out.length < n; k++) {
    const [u1r, s1] = mulberryStep(s, ctx);
    const [u2, s2] = mulberryStep(s1, ctx);
    s = s2;
    const u1 = 1 - u1r; // in (0, 1]
    const r = Math.sqrt(-2 * Math.log(u1));
    const z0 = r * Math.cos(twoPi * u2);
    if (out.length < n) out.push(asNum(mu + sigma * z0, "sampleNormal value"));
    if (out.length < n) {
      const z1 = r * Math.sin(twoPi * u2);
      out.push(asNum(mu + sigma * z1, "sampleNormal value"));
    }
  }
  return Object.freeze({
    kind: "baby.maths.sampled",
    distribution: "normal",
    seed: seed >>> 0,
    values: Object.freeze(out),
    method: "rand.next pairs, Box-Muller transform",
  });
}

function validateSampleArgs(seed: number, n: number, a: number, b: number, range: boolean): void {
  if (!Number.isSafeInteger(seed)) fail("BAD_SEED", "seed must be a safe integer (uint32 range is used)");
  if (!Number.isInteger(n) || n < 1 || n > STATS_LIMITS.maxSamplePoints) {
    fail("BAD_COUNT", `n must be an integer in [1, ${STATS_LIMITS.maxSamplePoints}]`);
  }
  if (!Number.isFinite(a) || !Number.isFinite(b)) fail("NON_FINITE", "range parameters must be finite");
  if (range && a > b) fail("BAD_RANGE", "uniform range needs lo <= hi");
  if (!range && b < 0) fail("BAD_SIGMA", "sigma must be >= 0");
}

/** Frozen histogram of values over [lo, hi]: counters per bin, edges excluded. */
export interface Histogram {
  readonly kind: "baby.maths.histogram";
  readonly bins: number;
  readonly lo: number;
  readonly hi: number;
  readonly counts: readonly number[];
  readonly under: number;
  readonly over: number;
}

/** Histogram with explicit out-of-range accounting; values outside [lo, hi] are counted, not dropped silently. */
export function histogram(valuesRaw: readonly number[], bins: number, lo: number, hi: number): Histogram {
  if (!Array.isArray(valuesRaw)) fail("BAD_INPUT", "histogram needs an array of numbers");
  if (!Number.isInteger(bins) || bins < 1 || bins > STATS_LIMITS.maxBins) {
    fail("BAD_BINS", `bins must be an integer in [1, ${STATS_LIMITS.maxBins}]`);
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo > hi) fail("BAD_RANGE", "histogram needs finite lo <= hi");
  if (valuesRaw.length > STATS_LIMITS.maxValues) fail("SIZE_LIMIT", "too many values for histogram");
  const counts = new Array<number>(bins).fill(0);
  let under = 0;
  let over = 0;
  const span = hi - lo;
  // Scale-safe binning (SIMON-TERRABAT-MATHS-NUMERIC): when lo and hi carry
  // opposite signs near the double ceiling, span = hi - lo overflows to
  // Infinity and (v - lo) can overflow too, so the naive ratio becomes
  // Inf/Inf = NaN and the observation is silently dropped, violating the
  // counted-not-dropped contract below. In that case bin through a normalised
  // form that cannot overflow: t = (v/s - lo/s) / (hi/s - lo/s) with
  // s = max(|lo|, |hi|). Normal inputs keep the original expression
  // bit-identically.
  const s = Math.max(Math.abs(lo), Math.abs(hi));
  for (const vRaw of valuesRaw) {
    const v = asNum(vRaw, "histogram value");
    if (v < lo) {
      under++;
      continue;
    }
    if (v > hi) {
      over++;
      continue;
    }
    let b: number;
    if (span === 0 || v === hi) {
      b = bins - 1;
    } else {
      const d = v - lo;
      const ratio =
        Number.isFinite(d) && Number.isFinite(span)
          ? (d / span) * bins
          : ((v / s - lo / s) / (hi / s - lo / s)) * bins;
      b = Math.floor(ratio);
    }
    // Conservation: every in-range value lands in exactly one bin even if a
    // pathological ratio produced a non-finite index.
    counts[Number.isFinite(b) ? Math.min(bins - 1, Math.max(0, b)) : bins - 1]!++;
  }
  return Object.freeze({
    kind: "baby.maths.histogram",
    bins,
    lo,
    hi,
    counts: Object.freeze(counts),
    under,
    over,
  });
}
