// SIMON-BABY-MATHS-001: bounded 1D signal primitives: FFT, circular
// correlation, FIR convolution, causal moving average and exponential
// smoothing. Thought for Baby Sound: oscillate here, meet the spectrum.
//
// Conventions (explicit, no silent surprises):
// - DFT: X[m] = sum_k x[k] exp(-2*pi*i*m*k/N); ifft carries 1/N.
// - correlate(a, b)[m] = sum_j a[j] * b[(j - m) mod N]  (circular).
// - convolve(x, taps)[n] = sum_k taps[k] * x[n - k] (full linear, length
//   N + taps - 1, out-of-range reads are 0).
// - movingAverage(x, w)[i] = mean of x[max(0, i - w + 1) .. i] (causal,
//   warm-up window truncated at the left edge and the divisor is the
//   ACTUAL window length, not the requested one).
// - expSmooth(x, alpha)[0] = x[0], then alpha*x[k] + (1-alpha)*prev.
//
// The FFT is the iterative radix-2 Cooley-Tukey algorithm with a bit-reversal
// permutation; only power-of-two sizes in [1, SIGNAL_LIMITS.maxPoints] are
// accepted. Reuse: exponents reuse complex.ts Complex records, sin/cos come
// from the JS builtin (same primitive the std rotation cell trusts).
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation. Outputs are frozen
// JSON-serialisable plain data (Infinity never escapes: it is refused).

import { DataBoundaryError } from "../../core/data.js";
import { makeComplex, type Complex } from "./complex.js";

export const SIGNAL_LIMITS = Object.freeze({
  maxPoints: 4096,
  maxTaps: 512,
});

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isPo2 = (n: number): boolean => n >= 1 && (n & (n - 1)) === 0;

const cleanRe = (v: number): number => (v === 0 ? 0 : v);

const asComplexArray = (input: readonly Complex[]): Complex[] => {
  if (!Array.isArray(input)) fail("BAD_INPUT", "expected an array of complex values");
  return input.map((z) => makeComplex(z.re, z.im));
};

/**
 * Complex FFT. x must have power-of-two length in [1, 4096]. Non-finite
 * components refuse NON_FINITE; other shapes refuse NOT_POWER_OF_TWO /
 * SIZE_LIMIT / BAD_INPUT. Result is a frozen array of frozen Complex records.
 */
export function fft(input: readonly Complex[]): readonly Complex[] {
  const x = asComplexArray(input);
  const n = x.length;
  if (n < 1) fail("BAD_INPUT", "fft needs at least one value");
  if (n > SIGNAL_LIMITS.maxPoints) fail("SIZE_LIMIT", `fft size ${n} > ${SIGNAL_LIMITS.maxPoints}`);
  if (!isPo2(n)) fail("NOT_POWER_OF_TWO", `fft size must be a power of two, got ${n}`);

  let re = new Float64Array(n);
  let im = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    re[k] = x[k]!.re;
    im[k] = x[k]!.im;
  }

  // bit-reversal permutation
  const bits = 31 - Math.clz32(n);
  for (let k = 0; k < n; k++) {
    let r = 0;
    let b = k;
    for (let bit = 0; bit < bits; bit++) {
      r = (r << 1) | (b & 1);
      b >>>= 1;
    }
    if (r > k) {
      const tr = re[k]!;
      re[k] = re[r]!;
      re[r] = tr;
      const ti = im[k]!;
      im[k] = im[r]!;
      im[r] = ti;
    }
  }

  // butterflies with a precomputed twiddle table w[k] = exp(-2*pi*i*k/(n/2))
  const half = n >> 1;
  const wr = new Float64Array(half);
  const wi = new Float64Array(half);
  for (let k = 0; k < half; k++) {
    const ang = (-2 * Math.PI * k) / n;
    wr[k] = Math.cos(ang);
    wi[k] = Math.sin(ang);
  }

  for (let size = 2; size <= n; size <<= 1) {
    const step = n / size;
    const halfS = size >> 1;
    for (let b = 0; b < n; b += size) {
      for (let j = 0; j < halfS; j++) {
        const iw = j * step;
        const cwr = wr[iw]!;
        const cwi = wi[iw]!;
        const even = b + j;
        const odd = even + halfS;
        const tr = cwr * re[odd]! - cwi * im[odd]!;
        const ti = cwi * re[odd]! + cwr * im[odd]!;
        re[odd] = re[even]! - tr;
        im[odd] = im[even]! - ti;
        re[even] = re[even]! + tr;
        im[even] = im[even]! + ti;
      }
    }
  }

  const out: Complex[] = [];
  for (let k = 0; k < n; k++) out.push(makeComplex(cleanRe(re[k]!), cleanRe(im[k]!)));
  return Object.freeze(out);
}

export type RealSamples = readonly number[] | Float32Array | Float64Array;
export function isRealSamples(input: unknown): input is RealSamples {
  return Array.isArray(input) || input instanceof Float32Array || input instanceof Float64Array;
}

/** FFT of a real signal; imaginary parts are exactly zero. */
export function fftReal(input: RealSamples): readonly Complex[] {
  if (!isRealSamples(input)) fail("BAD_INPUT", "fftReal needs an array of numbers");
  if(input.length>SIGNAL_LIMITS.maxPoints)fail("SIZE_LIMIT","fftReal input exceeds the FFT limit");
  const asC: Complex[] = Array.from(input, (v, i) => {
    if (typeof v !== "number" || !Number.isFinite(v)) fail("NON_FINITE", `values[${i}] is not finite`);
    return makeComplex(v, 0);
  });
  return fft(asC);
}

/**
 * Inverse FFT (with 1/N). Input must have power-of-two length in [1, 4096].
 */
export function ifft(input: readonly Complex[]): readonly Complex[] {
  const n = input.length; // fft re-validates size/finities
  const conjed = input.map((z) => makeComplex(z.re, -z.im));
  const fwd = fft(conjed);
  const out: Complex[] = [];
  for (let k = 0; k < n; k++) out.push(makeComplex(cleanRe(fwd[k]!.re / n), cleanRe(fwd[k]!.im / n)));
  return Object.freeze(out);
}

/**
 * Circular correlation with the documented convention
 * r[m] = sum_j a[j] * b[(j - m) mod N]. Both inputs must share the same
 * power-of-two length (the FFT path demands it). The convention is asserted by
 * tests against a naive O(N^2) oracle.
 */
export function correlate(a: RealSamples, b: RealSamples): readonly number[] {
  if (!isRealSamples(a) || !isRealSamples(b)) fail("BAD_INPUT", "correlate needs arrays of numbers");
  const n = a.length;
  if (b.length !== n) fail("BAD_DIM", `correlate needs equal lengths, got ${n} and ${b.length}`);
  const A = fftReal(a);
  const B = fftReal(b);
  const prod = A.map((z, k) => makeComplex(z.re * B[k]!.re + z.im * B[k]!.im, -(z.re * B[k]!.im - z.im * B[k]!.re)));
  // prod = A * conj(B)
  const r = ifft(prod);
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    const v = r[k]!.re;
    if (!Number.isFinite(v)) fail("NON_FINITE", "correlate produced a non-finite value");
    out.push(cleanRe(v));
  }
  return Object.freeze(out);
}

/**
 * Full linear convolution with an explicit FIR taps array (length 1..512).
 * Output length is x.length + taps.length - 1.
 */
export function convolve(x: RealSamples, taps: RealSamples): readonly number[] {
  if (!isRealSamples(x) || !isRealSamples(taps)) fail("BAD_INPUT", "convolve needs arrays of numbers");
  const n = x.length;
  const m = taps.length;
  if (n < 1 || m < 1) fail("BAD_INPUT", "convolve needs non-empty inputs");
  if (x.length > SIGNAL_LIMITS.maxPoints) fail("SIZE_LIMIT", `signal length ${n} > ${SIGNAL_LIMITS.maxPoints}`);
  if (taps.length > SIGNAL_LIMITS.maxTaps) fail("SIZE_LIMIT", `taps ${m} > ${SIGNAL_LIMITS.maxTaps}`);
  const xs: number[] = [];
  for (let i = 0; i < n; i++) {
    if (typeof x[i] !== "number" || !Number.isFinite(x[i]!)) fail("NON_FINITE", `x[${i}] is not finite`);
    xs.push(x[i]!);
  }
  const ts: number[] = [];
  for (let i = 0; i < m; i++) {
    if (typeof taps[i] !== "number" || !Number.isFinite(taps[i]!)) fail("NON_FINITE", `taps[${i}] is not finite`);
    ts.push(taps[i]!);
  }
  const out: number[] = [];
  for (let i = 0; i < n + m - 1; i++) {
    let acc = 0;
    const lo = Math.max(0, i - m + 1);
    const hi = Math.min(n - 1, i);
    for (let j = lo; j <= hi; j++) acc += ts[i - j]! * xs[j]!;
    if (!Number.isFinite(acc)) fail("NON_FINITE", "convolve produced a non-finite value");
    out.push(cleanRe(acc));
  }
  return Object.freeze(out);
}

/**
 * Causal moving average with an honest warm-up edge: the divisor is the
 * actual window length min(i + 1, w), so early outputs are true means.
 */
export function movingAverage(x: RealSamples, window: number): readonly number[] {
  if (!isRealSamples(x)) fail("BAD_INPUT", "movingAverage needs an array of numbers");
  if (!Number.isInteger(window) || window < 2 || window > x.length) fail("BAD_WINDOW", `window must be an integer in [2, n], got ${window}`);
  const n = x.length;
  if (n < 2) fail("BAD_INPUT", "movingAverage needs at least 2 values");
  if (n > SIGNAL_LIMITS.maxPoints) fail("SIZE_LIMIT", `signal length ${n} > ${SIGNAL_LIMITS.maxPoints}`);
  const xs: number[] = [];
  for (let i = 0; i < n; i++) {
    if (typeof x[i] !== "number" || !Number.isFinite(x[i]!)) fail("NON_FINITE", `x[${i}] is not finite`);
    xs.push(x[i]!);
  }
  const out: number[] = [];
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += xs[i]!;
    if (i >= window) acc -= xs[i - window]!;
    out.push(cleanRe(acc / Math.min(i + 1, window)));
  }
  if (out.some((v) => !Number.isFinite(v))) fail("NON_FINITE", "movingAverage produced a non-finite value");
  return Object.freeze(out);
}

/**
 * One-pole exponential smoothing; alpha = 1 returns x unchanged.
 */
export function expSmooth(x: RealSamples, alpha: number): readonly number[] {
  if (!isRealSamples(x)) fail("BAD_INPUT", "expSmooth needs an array of numbers");
  if (typeof alpha !== "number" || !(alpha > 0) || alpha > 1 || !Number.isFinite(alpha)) {
    fail("BAD_ALPHA", `alpha must be in (0, 1], got ${alpha}`);
  }
  if (x.length < 1) fail("BAD_INPUT", "expSmooth needs at least one value");
  if (x.length > SIGNAL_LIMITS.maxPoints) fail("SIZE_LIMIT", `signal length ${x.length} > ${SIGNAL_LIMITS.maxPoints}`);
  const out: number[] = [];
  let prev: number | null = null;
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!;
    if (typeof v !== "number" || !Number.isFinite(v)) fail("NON_FINITE", `x[${i}] is not finite`);
    prev = prev === null ? v : alpha * v + (1 - alpha) * prev;
    out.push(cleanRe(prev));
    if (!Number.isFinite(prev)) fail("NON_FINITE", "expSmooth produced a non-finite value");
  }
  return Object.freeze(out);
}
