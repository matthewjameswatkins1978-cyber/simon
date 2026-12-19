// SIMON-BABY-MATHS-002 batch 6: one-pole recursive (IIR) filters for sample
// streams and frozen control records.
//
// The moving-average convolve family (signal.ts) covers FIR smoothing; the
// missing piece is the classic one-pole exponential filter with an explicit
// cutoff in Hz:
//   alpha  = 1 - exp(-2*pi*fc/fs)
//   lowpass:  y[k] = y[k-1] + alpha * (x[k] - y[k-1])
//   highpass: y[k] = x[k] - lowpass-state[k]   (DC -> 0, closed form (1-alpha)^k)
// The state is primed from the first sample (zero-delay); every record
// states its exact difference equation and alpha.
//
// Honesty: filtering is approximate double arithmetic; the record keeps the
// ORIGINAL envelope unfiltered (only x is filtered) and says so. Values are
// never normalised back into the control domain — the lowpass preserves DC,
// the highpass output is bounded by the input range, but no guarantee is
// claimed beyond the stated equation.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no
// eval, no dynamic code generation.

import { DataBoundaryError } from "../../core/data.js";
import { type ControlPoint, type ControlSignalV1 } from "./control.js";

export type FilterKind = "lowpass" | "highpass";

export interface OnePoleSpec {
  readonly kind: FilterKind;
  /** Corner frequency in Hz: 0 < cutoffHz < sampleRateHz / 2. */
  readonly cutoffHz: number;
  /** Samples per second. filterControl derives it from the record grid when omitted. */
  readonly sampleRateHz?: number;
}

/** Point-count ceiling keeps output bounded (mirrors the signal FFT cap). */
export const FILTER_LIMITS = Object.freeze({
  maxPoints: 4096,
});

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Validate kind + cutoff against the sampling rate; returns the alpha. */
const onePoleAlphaFor = (spec: OnePoleSpec, sampleRateHz: number): number => {
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  if (spec.kind !== "lowpass" && spec.kind !== "highpass") {
    fail("BAD_INPUT", `spec.kind must be "lowpass" or "highpass"`);
  }
  if (!isFin(spec.cutoffHz) || spec.cutoffHz <= 0) fail("RANGE", "cutoffHz must be a finite number > 0");
  if (!isFin(sampleRateHz) || sampleRateHz <= 0) fail("RANGE", "sampleRateHz must be a finite number > 0");
  if (spec.cutoffHz >= sampleRateHz / 2) {
    fail("RANGE", `cutoffHz ${spec.cutoffHz} must stay below Nyquist (${sampleRateHz / 2} Hz)`);
  }
  const alpha = 1 - Math.exp((-2 * Math.PI * spec.cutoffHz) / sampleRateHz);
  if (!(alpha > 0)) {
    fail("RANGE", `cutoffHz ${spec.cutoffHz} is too small relative to sampleRateHz ${sampleRateHz}: alpha rounds to 0`);
  }
  return alpha;
};

/** Smoothing coefficient for a one-pole filter: alpha = 1 - exp(-2*pi*fc/fs). */
export function onePoleAlpha(cutoffHz: number, sampleRateHz: number): number {
  return onePoleAlphaFor({ kind: "lowpass", cutoffHz }, sampleRateHz);
}

/**
 * Design inverse of onePoleAlpha: the cutoff frequency whose one-pole alpha
 * equals the requested smoothing factor, so
 * onePoleAlpha(onePoleCutoffHz(alpha, fs), fs) === alpha up to rounding.
 * The one-pole recursion y[k] = y[k-1] + alpha * (x[k] - y[k-1]) is the same
 * update as signal.expSmooth, so this lets a control filter reproduce an
 * expSmooth coefficient on the control grid. Valid alpha values sit in
 * (0, 1 - exp(-pi)) (~0.956786, the Nyquist edge); alpha = 1 would mean an
 * infinite cutoff and refuses RANGE.
 */
export function onePoleCutoffHz(alpha: number, sampleRateHz: number): number {
  if (!isFin(sampleRateHz) || sampleRateHz <= 0) fail("RANGE", "sampleRateHz must be a finite number > 0");
  if (!isFin(alpha) || alpha <= 0) fail("RANGE", "alpha must be a finite number > 0");
  if (alpha >= 1) {
    fail("RANGE", `alpha ${alpha} corresponds to an infinite cutoff; alpha must stay below 1 - exp(-pi) ~ 0.956786`);
  }
  const fc = (-sampleRateHz * Math.log(1 - alpha)) / (2 * Math.PI);
  if (!isFin(fc) || !(fc > 0)) {
    fail("RANGE", `alpha ${alpha} is too small: 1 - alpha rounds to 1 and the cutoff underflows to 0`);
  }
  if (fc >= sampleRateHz / 2) {
    fail(
      "RANGE",
      `alpha ${alpha} gives cutoffHz ${fc}, at or above Nyquist (${sampleRateHz / 2} Hz); alpha must stay below 1 - exp(-pi) ~ 0.956786`,
    );
  }
  return fc;
}

/**
 * Analytic 10-90% rise time in SECONDS of the continuous exponential
 * y(t) = 1 - exp(-t/tau) whose exact sampled one-pole recursion is
 * y[k] = 1 - (1 - alpha)^k with alpha = 1 - exp(-2*pi*cutoffHz/fs):
 * tau = 1/(2*pi*cutoffHz), so rise = tau * ln(9) = ln(9)/(2*pi*cutoffHz).
 * Independent of sampleRateHz except that cutoffHz must be a representable
 * one-pole cutoff in (0, Nyquist) with alpha > 0 (validated through
 * onePoleAlpha; missing/non-finite/non-positive rate, cutoff outside
 * (0, Nyquist) or alpha underflow refuse RANGE). NOTE: stepResponseMetrics
 * interpolates linearly between samples, so its measured riseTimeSamples/fs
 * approximates this continuous rise within sampling interpolation error.
 */
export function onePoleRiseTimeSeconds(cutoffHz: number, sampleRateHz: number): number {
  onePoleAlpha(cutoffHz, sampleRateHz);
  const rise = Math.log(9) / (2 * Math.PI * cutoffHz);
  if (!isFin(rise) || !(rise > 0)) {
    fail("RANGE", `cutoffHz ${cutoffHz} gives a non-finite or zero rise time`);
  }
  return rise;
}

/**
 * Design inverse of onePoleRiseTimeSeconds: the one-pole cutoff whose
 * analytic 10-90% rise time is riseSeconds, so
 * onePoleRiseTimeSeconds(onePoleCutoffForRiseTime(r, fs), fs) === r up to
 * rounding. cutoffHz = ln(9)/(2*pi*riseSeconds); requires finite
 * riseSeconds > 0, finite sampleRateHz > 0 and the result below Nyquist with
 * representable alpha > 0 (RANGE otherwise). The cutoff is independent of
 * sampleRateHz; the rate only bounds how fast a rise the discrete recursion
 * can represent.
 */
export function onePoleCutoffForRiseTime(riseSeconds: number, sampleRateHz: number): number {
  if (!isFin(sampleRateHz) || sampleRateHz <= 0) fail("RANGE", "sampleRateHz must be a finite number > 0");
  if (!isFin(riseSeconds) || riseSeconds <= 0) {
    fail("RANGE", "riseSeconds must be a finite number > 0");
  }
  const fc = Math.log(9) / (2 * Math.PI * riseSeconds);
  if (!isFin(fc) || !(fc > 0)) {
    fail("RANGE", `riseSeconds ${riseSeconds} gives a cutoff underflowing to 0`);
  }
  if (fc >= sampleRateHz / 2) {
    fail(
      "RANGE",
      `riseSeconds ${riseSeconds} needs cutoffHz ${fc}, at or above Nyquist (${sampleRateHz / 2} Hz)`,
    );
  }
  onePoleAlpha(fc, sampleRateHz);
  return fc;
}

/**
 * Steady-state magnitude response |H| of the exact discrete recursion at
 * frequency freqHz (Hz). Independent linear-systems formula, exposed so
/**
 * Analytic 2% settling time in SECONDS of the continuous exponential
 * y(t) = 1 - exp(-t/tau) whose exact sampled one-pole recursion is
 * y[k] = 1 - (1 - alpha)^k with alpha = 1 - exp(-2*pi*cutoffHz/fs):
 * the remaining distance (1 - y) falls to 2% at t = tau * ln(50) =
 * ln(50)/(2*pi*cutoffHz). cutoffHz must be a representable one-pole cutoff
 * in (0, Nyquist) with alpha > 0 (validated through onePoleAlpha; RANGE
 * otherwise). NOTE: stepResponseMetrics reports settling as the integer
 * sample index k with (1 - alpha)^k <= 0.02, so its settlingSeconds is that
 * integer divided by fs: at least this analytic time and less than one
 * sample longer (ceil of the analytic time in samples, except at exact band
 * boundaries).
 */
export function onePoleSettlingTimeSeconds(cutoffHz: number, sampleRateHz: number): number {
  onePoleAlpha(cutoffHz, sampleRateHz);
  const t = Math.log(50) / (2 * Math.PI * cutoffHz);
  if (!isFin(t) || !(t > 0)) {
    fail("RANGE", `cutoffHz ${cutoffHz} gives a non-finite or zero settling time`);
  }
  return t;
}

/**
 * Design inverse of onePoleSettlingTimeSeconds: the one-pole cutoff whose
 * analytic 2% settling time is settlingSeconds, so
 * onePoleSettlingTimeSeconds(onePoleCutoffForSettlingTime(t, fs), fs) === t
 * up to rounding. cutoffHz = ln(50)/(2*pi*settlingSeconds); requires finite
 * settlingSeconds > 0, finite sampleRateHz > 0 and the result below Nyquist
 * with representable alpha > 0 (RANGE otherwise). The cutoff is independent
 * of sampleRateHz; the rate only bounds how fast a settling the discrete
 * recursion can represent.
 */
export function onePoleCutoffForSettlingTime(settlingSeconds: number, sampleRateHz: number): number {
  if (!isFin(sampleRateHz) || sampleRateHz <= 0) fail("RANGE", "sampleRateHz must be a finite number > 0");
  if (!isFin(settlingSeconds) || settlingSeconds <= 0) {
    fail("RANGE", "settlingSeconds must be a finite number > 0");
  }
  const fc = Math.log(50) / (2 * Math.PI * settlingSeconds);
  if (!isFin(fc) || !(fc > 0)) {
    fail("RANGE", `settlingSeconds ${settlingSeconds} gives a cutoff underflowing to 0`);
  }
  if (fc >= sampleRateHz / 2) {
    fail(
      "RANGE",
      `settlingSeconds ${settlingSeconds} needs cutoffHz ${fc}, at or above Nyquist (${sampleRateHz / 2} Hz)`,
    );
  }
  onePoleAlpha(fc, sampleRateHz);
  return fc;
}

/** Frozen summary of the one-pole time-domain design quantities at one cutoff/rate. */
export interface OnePoleTimeDesign {
  readonly cutoffHz: number;
  readonly sampleRateHz: number;
  /** alpha = 1 - exp(-2*pi*cutoffHz/sampleRateHz). */
  readonly alpha: number;
  /** Continuous time constant tau = 1/(2*pi*cutoffHz), in seconds. */
  readonly tauSeconds: number;
  /** Analytic continuous 10-90% rise ln(9)/(2*pi*cutoffHz), in seconds. */
  readonly riseTimeSeconds: number;
  /** Analytic continuous 2% settling time ln(50)/(2*pi*cutoffHz), in seconds. */
  readonly settlingTimeSeconds: number;
  /** Nyquist frequency sampleRateHz/2, in Hz. */
  readonly nyquistHz: number;
  /** cutoffHz / nyquistHz, in (0, 1). */
  readonly cutoffFractionOfNyquist: number;
}

/**
 * Compact inspectable design record for one-pole smoothing at a cutoff:
 * alpha, continuous time constant tau = 1/(2*pi*cutoffHz), analytic 10-90%
 * rise ln(9)/(2*pi*cutoffHz), analytic 2% settling ln(50)/(2*pi*cutoffHz),
 * Nyquist frequency and how far the cutoff sits below Nyquist. Composes the
 * shipped helpers (onePoleAlpha and the two time design functions) with only
 * tau = 1/(2*pi*cutoffHz) and the Nyquist ratio added; every refusal
 * propagates as RANGE from those helpers (rate/cutoff non-positive or
 * non-finite, cutoff at/above Nyquist, alpha underflow). The record is frozen.
 */
export function onePoleTimeDesign(cutoffHz: number, sampleRateHz: number): OnePoleTimeDesign {
  const alpha = onePoleAlpha(cutoffHz, sampleRateHz);
  const riseTimeSeconds = onePoleRiseTimeSeconds(cutoffHz, sampleRateHz);
  const settlingTimeSeconds = onePoleSettlingTimeSeconds(cutoffHz, sampleRateHz);
  const tauSeconds = 1 / (2 * Math.PI * cutoffHz);
  const nyquistHz = sampleRateHz / 2;
  const cutoffFractionOfNyquist = cutoffHz / nyquistHz;
  if (!isFin(tauSeconds) || !(tauSeconds > 0)) {
    fail("RANGE", `cutoffHz ${cutoffHz} gives a non-finite or zero time constant`);
  }
  if (!isFin(cutoffFractionOfNyquist) || !(cutoffFractionOfNyquist > 0) || !(cutoffFractionOfNyquist < 1)) {
    fail("RANGE", `cutoffFractionOfNyquist ${String(cutoffFractionOfNyquist)} must lie in (0, 1)`);
  }
  return Object.freeze({
    cutoffHz,
    sampleRateHz,
    alpha,
    tauSeconds,
    riseTimeSeconds,
    settlingTimeSeconds,
    nyquistHz,
    cutoffFractionOfNyquist,
  });
}

/**
 * Steady-state magnitude response |H| of the exact discrete recursion at
 * frequency freqHz (Hz). Independent linear-systems formula, exposed so
 * renderers can reason about attenuation before they commit a cutoff.
 */
export function onePoleGain(freqHz: number, spec: OnePoleSpec): number {
  const fs = isFin(spec.sampleRateHz)
    ? (spec.sampleRateHz as number)
    : fail("BAD_INPUT", "onePoleGain requires an explicit sampleRateHz");
  const alpha = onePoleAlphaFor(spec, fs);
  if (!isFin(freqHz) || freqHz < 0) fail("RANGE", "freqHz must be a finite number >= 0");
  const w = (2 * Math.PI * freqHz) / fs;
  const beta = 1 - alpha;
  // H(e^jw) = alpha / (1 - beta e^{-jw}):
  //   Re = alpha*(1 - beta*cos w)/D, Im = -alpha*beta*sin(w)/D
  const d = (1 - beta * Math.cos(w)) ** 2 + (beta * Math.sin(w)) ** 2;
  const hRe = (alpha * (1 - beta * Math.cos(w))) / d;
  const hIm = (-alpha * beta * Math.sin(w)) / d;
  if (spec.kind === "lowpass") return Math.sqrt(hRe * hRe + hIm * hIm);
  const gRe = 1 - hRe;
  const gIm = -hIm;
  return Math.sqrt(gRe * gRe + gIm * gIm);
}

/** Discrete-time response at one frequency: magnitude, phase and group delay. */
export interface OnePoleResponse {
  readonly magnitude: number;
  /** Phase of H(e^jw) in radians, in (-pi, pi]. */
  readonly phaseRad: number;
  /** Group delay -d(phase)/dw in samples (positive means the output lags the input). */
  readonly groupDelaySamples: number;
  /** Group delay in seconds: groupDelaySamples / sampleRateHz. */
  readonly groupDelaySeconds: number;
}

/**
 * Steady-state response summary of the exact discrete recursion at frequency
 * freqHz (Hz): magnitude (matching onePoleGain), phase and analytic group
 * delay -d(phase)/dw in samples and seconds. Refuses RANGE when the highpass
 * numerator vanishes (DC and integer multiples of the sample rate), where
 * phase and group delay are undefined.
 */
export function onePoleResponse(freqHz: number, spec: OnePoleSpec): OnePoleResponse {
  const fs = isFin(spec.sampleRateHz)
    ? (spec.sampleRateHz as number)
    : fail("BAD_INPUT", "onePoleResponse requires an explicit sampleRateHz");
  const alpha = onePoleAlphaFor(spec, fs);
  if (!isFin(freqHz) || freqHz < 0) fail("RANGE", "freqHz must be a finite number >= 0");
  const w = (2 * Math.PI * freqHz) / fs;
  const beta = 1 - alpha;
  const cw = Math.cos(w);
  const sw = Math.sin(w);
  // D(w) = 1 - beta e^{-jw} = (1 - beta cos w) + j beta sin w
  const dRe = 1 - beta * cw;
  const dIm = beta * sw;
  const d2 = dRe * dRe + dIm * dIm;
  // Im(D'/D) = beta (cos w - beta) / |D|^2, which is the lowpass group delay
  const tauD = (beta * (cw - beta)) / d2;
  if (spec.kind === "lowpass") {
    // H = alpha / D: phase = -arg D, delay = tauD
    const gd = pos0(tauD);
    return Object.freeze({
      magnitude: alpha / Math.sqrt(d2),
      phaseRad: pos0(-Math.atan2(dIm, dRe)),
      groupDelaySamples: gd,
      groupDelaySeconds: gd / fs,
    }) as OnePoleResponse;
  }
  // highpass: H = beta (1 - e^{-jw}) / D; arg N = (pi - w)/2, so delay = 1/2 + tauD
  const nRe = beta * (1 - cw);
  const nIm = beta * sw;
  const numMag = Math.hypot(nRe, nIm);
  if (numMag <= 1e-12 * (2 * beta)) {
    return fail("RANGE", `phase and group delay undefined: highpass response vanishes at ${freqHz} Hz`);
  }
  const hRe = (nRe * dRe + nIm * dIm) / d2;
  const hIm = (nIm * dRe - nRe * dIm) / d2;
  const rawPhase = Math.atan2(hIm, hRe);
  const phase = rawPhase <= -Math.PI ? Math.PI : pos0(rawPhase);
  const gd = pos0(0.5 + tauD);
  return Object.freeze({
    magnitude: numMag / Math.sqrt(d2),
    phaseRad: phase,
    groupDelaySamples: gd,
    groupDelaySeconds: gd / fs,
  }) as OnePoleResponse;
}

const pos0 = (v: number): number => (v === 0 ? 0 : v);

/** Core recursion over a validated finite x stream. */
const runOnePole = (x: readonly number[], kind: FilterKind, alpha: number): number[] => {
  const out = new Array<number>(x.length);
  if (kind === "lowpass") {
    let state = x[0]!; // zero-delay priming
    out[0] = state;
    for (let k = 1; k < x.length; k++) {
      state = state + alpha * (x[k]! - state);
      if (!isFin(state)) {
        fail("RANGE", `filter output overflowed to a non-finite value at sample ${k}: finite inputs are too large for this section`);
      }
      out[k] = state;
    }
  } else {
    let state = x[0]!; // shared lowpass state
    out[0] = 0;
    for (let k = 1; k < x.length; k++) {
      state = state + alpha * (x[k]! - state);
      const y = x[k]! - state;
      if (!isFin(state) || !isFin(y)) {
        fail("RANGE", `filter output overflowed to a non-finite value at sample ${k}: finite inputs are too large for this section`);
      }
      out[k] = y;
    }
  }
  return out;
};

/** Validate a raw sample stream for filtering. */
const validateSamples = (x: unknown): readonly number[] => {
  if (Array.isArray(x) && x.length >= 1) {
    if (x.length > FILTER_LIMITS.maxPoints) {
      fail("BAD_COUNT", `samples length ${x.length} exceeds the ${FILTER_LIMITS.maxPoints} point ceiling`);
    }
    for (let i = 0; i < x.length; i++) {
      if (!isFin(x[i])) fail("NON_FINITE", `samples[${i}] is not a finite number`);
    }
    return x as readonly number[];
  }
  return fail("EMPTY", "samples must be a non-empty array");
};

/**
 * Filter a bounded sample stream with the exact one-pole recursion.
 * Returns a frozen array; the state is primed from the first sample.
 */
export function filterSamples(x: readonly number[], spec: OnePoleSpec & { sampleRateHz: number }): readonly number[] {
  const samples = validateSamples(x);
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  const alpha = onePoleAlphaFor(spec, validateSpecRate(spec));
  return Object.freeze(runOnePole(samples, spec.kind, alpha)) as readonly number[];
};

const validateSpecRate = (spec: OnePoleSpec): number => {
  const rate = spec.sampleRateHz;
  if (isFin(rate)) return rate;
  return fail("BAD_INPUT", "filterSamples requires a finite explicit sampleRateHz");
};

/** Per-point validation: finite t, x, envelope, strictly increasing t. Throws. */
const controlGridOk = (control: readonly unknown[]): void => {
  let prevT = -Infinity;
  for (let i = 0; i < control.length; i++) {
    const p = control[i] as Record<string, unknown>;
    const t = p.t;
    const xv = p.x;
    const env = p.envelope;
    if (isFin(t) && isFin(xv) && isFin(env)) {
      if (t <= prevT) fail("BAD_INPUT", `signal.control[${i}].t must be strictly increasing`);
      prevT = t;
      continue;
    }
    if (typeof t !== "number") fail("BAD_INPUT", `signal.control[${i}].t must be numeric`);
    if (typeof xv !== "number") fail("BAD_INPUT", `signal.control[${i}].x must be numeric`);
    if (typeof env !== "number") fail("BAD_INPUT", `signal.control[${i}].envelope must be numeric`);
    return fail("NON_FINITE", `signal.control[${i}] carries a non-finite t, x or envelope`);
  }
};

/** Uniform-spacing check: one-pole filtering assumes a constant dt grid. Throws. */
const gridSpacing = (control: readonly unknown[]): number => {
  const t0 = control[0] as Record<string, unknown>;
  const t1 = control[1] as Record<string, unknown>;
  const dt = (t1.t as number) - (t0.t as number);
  if (!isFin(dt) || !(dt > 0)) fail("BAD_INPUT", "signal grid spacing must be finite and > 0");
  const tol = 1e-9 * (1 + dt);
  for (let i = 1; i < control.length; i++) {
    const prev = control[i - 1] as Record<string, unknown>;
    const cur = control[i] as Record<string, unknown>;
    if (Math.abs((cur.t as number) - (prev.t as number) - dt) > tol) {
      fail("BAD_INPUT", "signal grid must be uniformly spaced for one-pole filtering");
    }
  }
  return dt;
};

/** Validate a control record: kind, non-empty finite strictly-increasing grid. */
const validateControlRecord = (
  signal: unknown,
): { sig: ControlSignalV1; points: readonly ControlPoint[]; sampleRateHz: number } => {
  if (typeof signal !== "object" || signal === null) return fail("BAD_INPUT", "signal must be a control-signal.v1 record");
  const s = signal as Record<string, unknown>;
  if (s.kind !== "baby.maths.control-signal.v1") {
    return fail("BAD_INPUT", `signal.kind must be "baby.maths.control-signal.v1"`);
  }
  const control = s.control;
  if (!Array.isArray(control)) return fail("BAD_INPUT", "signal.control must be an array");
  if (control.length < 1) return fail("EMPTY", "signal.control must be a non-empty array");
  if (control.length > FILTER_LIMITS.maxPoints) {
    return fail("BAD_COUNT", `record length ${control.length} exceeds the ${FILTER_LIMITS.maxPoints} point ceiling`);
  }
  controlGridOk(control);
  let sampleRateHz = 1; // a single point carries no rate to derive
  if (control.length >= 2) sampleRateHz = 1 / gridSpacing(control);
  return { sig: signal as ControlSignalV1, points: control as unknown as readonly ControlPoint[], sampleRateHz };
};

/**
 * Filter the x channel of a frozen control-signal.v1 record. The envelope is
 * copied UNFILTERED (the modulation is the record owner's intent); only the
 * carrier is smoothed or high-passed. The output is a fresh frozen record on
 * the same t grid.
 */
export function filterControl(signal: ControlSignalV1, spec: OnePoleSpec): ControlSignalV1 {
  const { sig, points, sampleRateHz } = validateControlRecord(signal);
  const rate = isFin(spec.sampleRateHz) ? (spec.sampleRateHz as number) : sampleRateHz;
  const alpha = onePoleAlphaFor(spec, rate);
  const xs = points.map((p) => p.x);
  const out = runOnePole(xs, spec.kind, alpha);
  const control = points.map((p, i) =>
    Object.freeze({ t: p.t, x: pos0(out[i]!), envelope: pos0(p.envelope) }),
  );
  const method =
    `one-pole ${spec.kind}: y[k] = y[k-1] + alpha*(x[k] - y[k-1]), ` +
    `alpha = 1 - exp(-2*pi*${spec.cutoffHz}/${rate.toFixed(6)}) = ${alpha}; ` +
    `${spec.kind === "lowpass" ? "state primed from the first sample (zero-delay)" : "highpass output x[k] minus the shared lowpass state; DC decays as (1-alpha)^k"}; ` +
    `envelope copied unfiltered`;
  const rec: Record<string, unknown> = {
    kind: "baby.maths.control-signal.v1",
    generator: `${sig.generator} + onePole:${spec.kind}@${spec.cutoffHz}Hz`,
    precision: "approximate",
    sampleRateHz: isFin((sig as unknown as Record<string, unknown>).sampleRateHz)
      ? sampleRateHz
      : points.length >= 2
        ? 1 / (points[1]!.t - points[0]!.t)
        : 1,
    method,
    control,
  };
  return Object.freeze(rec) as unknown as ControlSignalV1;
}

/** Band-limit cascade spec: one-pole highpass at lowCutoffHz, then lowpass at highCutoffHz. */
export interface BandLimitSpec {
  lowCutoffHz: number;
  highCutoffHz: number;
  sampleRateHz?: number;
}

/** Validate both corners and their order against the rate; returns the two alphas. */
const bandLimitAlphas = (spec: BandLimitSpec, rate: number): { lowAlpha: number; highAlpha: number } => {
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  const lowAlpha = onePoleAlphaFor({ kind: "highpass", cutoffHz: spec.lowCutoffHz }, rate);
  const highAlpha = onePoleAlphaFor({ kind: "lowpass", cutoffHz: spec.highCutoffHz }, rate);
  if (!(spec.lowCutoffHz < spec.highCutoffHz)) {
    fail("RANGE", `lowCutoffHz ${spec.lowCutoffHz} must be below highCutoffHz ${spec.highCutoffHz}`);
  }
  return { lowAlpha, highAlpha };
};

/**
 * Design inverse of bandLimitCorners: the octave span log2(high/low) between
 * two band-limit corner cutoffs, so
 * bandLimitSpanOctaves(c.lowCutoffHz, c.highCutoffHz, fs) === c.spanOctaves up
 * to rounding. Both corners must be valid band-limit corners at sampleRateHz
 * (each in (0, Nyquist) with alpha > 0 and low < high; RANGE otherwise). The
 * span itself is independent of sampleRateHz; the rate only bounds which
 * corner pairs the cascade can represent.
 */
export function bandLimitSpanOctaves(lowCutoffHz: number, highCutoffHz: number, sampleRateHz: number): number {
  if (!isFin(lowCutoffHz) || lowCutoffHz <= 0) fail("RANGE", "lowCutoffHz must be a finite number > 0");
  if (!isFin(highCutoffHz) || highCutoffHz <= 0) fail("RANGE", "highCutoffHz must be a finite number > 0");
  if (!isFin(sampleRateHz) || sampleRateHz <= 0) fail("RANGE", "sampleRateHz must be a finite number > 0");
  bandLimitAlphas({ lowCutoffHz, highCutoffHz }, sampleRateHz);
  const span = Math.log2(highCutoffHz / lowCutoffHz);
  if (!isFin(span) || !(span > 0)) {
    fail("RANGE", `corner pair ${lowCutoffHz}..${highCutoffHz} Hz gives a non-finite or zero octave span`);
  }
  return span;
}

/** Frozen geometric band-limit design record: centre, octave span and its two corners. */
export interface BandLimitCorners {
  readonly centerHz: number;
  readonly spanOctaves: number;
  readonly lowCutoffHz: number;
  readonly highCutoffHz: number;
  readonly sampleRateHz: number;
}

/**
 * Design band-limit cascade corners around a geometric centre: with
 * half = spanOctaves/2, lowCutoffHz = centerHz * 2^(-half) and
 * highCutoffHz = centerHz * 2^half, so sqrt(low*high) = centerHz and
 * log2(high/low) = spanOctaves up to rounding. Requires finite centerHz > 0,
 * spanOctaves > 0 and sampleRateHz > 0, representable corners, and both
 * corners valid band-limit cutoffs at sampleRateHz (in (0, Nyquist), ordered,
 * alpha > 0; RANGE otherwise). Values are rate-independent apart from that
 * representability check. The returned record is frozen and carries
 * lowCutoffHz/highCutoffHz/sampleRateHz, so it can be passed directly as a
 * BandLimitSpec. HONESTY NOTE: the geometric centre of the corner cutoffs is
 * a design parameter, not a guarantee of the peak frequency or unity-gain
 * centre of the cascaded one-pole response.
 */
export function bandLimitCorners(centerHz: number, spanOctaves: number, sampleRateHz: number): BandLimitCorners {
  if (!isFin(centerHz) || centerHz <= 0) fail("RANGE", "centerHz must be a finite number > 0");
  if (!isFin(spanOctaves) || spanOctaves <= 0) fail("RANGE", "spanOctaves must be a finite number > 0");
  if (!isFin(sampleRateHz) || sampleRateHz <= 0) fail("RANGE", "sampleRateHz must be a finite number > 0");
  const half = spanOctaves / 2;
  const lowCutoffHz = centerHz * 2 ** -half;
  const highCutoffHz = centerHz * 2 ** half;
  if (!isFin(lowCutoffHz) || !isFin(highCutoffHz) || !(lowCutoffHz > 0) || !(lowCutoffHz < highCutoffHz)) {
    fail("RANGE", `centerHz ${centerHz} with spanOctaves ${spanOctaves} gives unrepresentable corners`);
  }
  bandLimitAlphas({ lowCutoffHz, highCutoffHz }, sampleRateHz);
  return Object.freeze({ centerHz, spanOctaves, lowCutoffHz, highCutoffHz, sampleRateHz });
}
/** Frozen time-design summary for a band-limit cascade: span plus both corners. */
export interface BandLimitTimeDesign {
  readonly kind: "bandLimitTimeDesign";
  readonly lowCutoffHz: number;
  readonly highCutoffHz: number;
  readonly spanOctaves: number;
  readonly sampleRateHz: number;
  readonly lowCorner: OnePoleTimeDesign;
  readonly highCorner: OnePoleTimeDesign;
}

/**
 * Frozen time-design summary for the band-limit cascade (one-pole highpass
 * at lowCutoffHz, then lowpass at highCutoffHz), composing shipped helpers
 * with no filtering arithmetic of its own: spanOctaves from
 * bandLimitSpanOctaves (which validates both corners in (0, Nyquist),
 * low < high, and a finite positive rate) and one frozen OnePoleTimeDesign
 * per corner from onePoleTimeDesign. Refusals propagate unchanged as RANGE
 * from those helpers; record and nested corners are frozen; deterministic.
 * HONESTY NOTE: the two corners are designed independently — the cascade's
 * realised crossover is not asserted here (see bandLimitResponse for the
 * measured response).
 */
export function bandLimitTimeDesign(
  lowCutoffHz: number,
  highCutoffHz: number,
  sampleRateHz: number,
): BandLimitTimeDesign {
  const spanOctaves = bandLimitSpanOctaves(lowCutoffHz, highCutoffHz, sampleRateHz);
  const lowCorner = onePoleTimeDesign(lowCutoffHz, sampleRateHz);
  const highCorner = onePoleTimeDesign(highCutoffHz, sampleRateHz);
  return Object.freeze({
    kind: "bandLimitTimeDesign" as const,
    lowCutoffHz,
    highCutoffHz,
    spanOctaves,
    sampleRateHz,
    lowCorner,
    highCorner,
  }) as unknown as BandLimitTimeDesign;
}
/** Frozen anchor summary of the band-limit cascade response. */
export interface BandLimitResponseSummary {
  readonly kind: "bandLimitResponseSummary";
  readonly lowCutoffHz: number;
  readonly highCutoffHz: number;
  readonly sampleRateHz: number;
  readonly spanOctaves: number;
  readonly centerHz: number;
  readonly dcGain: number;
  readonly centerGain: number;
  readonly nyquistGain: number;
  readonly centerMagnitude: number;
  readonly centerPhaseRad: number;
  readonly centerGroupDelaySamples: number;
  readonly centerGroupDelaySeconds: number;
}

/**
 * Frozen anchor summary of the band-limit cascade response, composing
 * shipped helpers with no filtering arithmetic of its own: spanOctaves from
 * bandLimitSpanOctaves (validates both corners in (0, Nyquist), low < high,
 * finite positive rate), gains from bandLimitGain at DC, the geometric centre
 * sqrt(low*high) and Nyquist, and the centre triple from
 * bandLimitResponse (which refuses DC — phase and group delay are undefined
 * there — so DC is reported as gain only). centreGain and centerMagnitude
 * come from different shipped helpers and are equal within 1e-12, not
 * bit-identical. Refusals propagate unchanged as RANGE; record frozen;
 * deterministic. HONESTY NOTE: the geometric centre is a design parameter
 * (batch 28), not a claimed peak of the realised cascade response.
 */
export function bandLimitResponseSummary(
  lowCutoffHz: number,
  highCutoffHz: number,
  sampleRateHz: number,
): BandLimitResponseSummary {
  const spanOctaves = bandLimitSpanOctaves(lowCutoffHz, highCutoffHz, sampleRateHz);
  const centerHz = Math.sqrt(lowCutoffHz * highCutoffHz);
  if (!isFin(centerHz) || !(centerHz > 0)) {
    fail("RANGE", `corner pair ${lowCutoffHz}..${highCutoffHz} Hz gives a non-finite or zero geometric centre`);
  }
  const spec = { lowCutoffHz, highCutoffHz, sampleRateHz };
  const dcGain = bandLimitGain(0, spec);
  const centerGain = bandLimitGain(centerHz, spec);
  const nyquistGain = bandLimitGain(sampleRateHz / 2, spec);
  const center = bandLimitResponse(centerHz, spec);
  return Object.freeze({
    kind: "bandLimitResponseSummary" as const,
    lowCutoffHz,
    highCutoffHz,
    sampleRateHz,
    spanOctaves,
    centerHz,
    dcGain,
    centerGain,
    nyquistGain,
    centerMagnitude: center.magnitude,
    centerPhaseRad: center.phaseRad,
    centerGroupDelaySamples: center.groupDelaySamples,
    centerGroupDelaySeconds: center.groupDelaySeconds,
  }) as unknown as BandLimitResponseSummary;
}

/** Band-limit body: one-pole highpass at the low corner, then one-pole lowpass at the high corner. */
const runBandLimit = (x: readonly number[], lowAlpha: number, highAlpha: number): number[] =>
  runOnePole(runOnePole(x, "highpass", lowAlpha), "lowpass", highAlpha);

/**
 * Band-limit a bounded sample stream with a two-section one-pole cascade:
 * highpass at lowCutoffHz (removes DC and slow drift) followed by lowpass at
 * highCutoffHz (smooths fast motion). Both corners are validated in
 * (0, Nyquist) and must satisfy lowCutoffHz < highCutoffHz. Each section is
 * primed from its first input, so a constant stream comes out identically
 * zero; overflow to a non-finite value refuses RANGE.
 */
export function bandLimitSamples(
  x: readonly number[],
  spec: BandLimitSpec & { sampleRateHz: number },
): readonly number[] {
  const samples = validateSamples(x);
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  const rate = spec.sampleRateHz;
  if (!isFin(rate)) return fail("BAD_INPUT", "bandLimitSamples requires a finite explicit sampleRateHz");
  const { lowAlpha, highAlpha } = bandLimitAlphas(spec, rate);
  return Object.freeze(runBandLimit(samples, lowAlpha, highAlpha)) as readonly number[];
}

/**
 * Band-limit the x channel of a frozen control-signal.v1 record with the same
 * highpass(lowCutoffHz) then lowpass(highCutoffHz) one-pole cascade. The
 * envelope is copied UNFILTERED; the output is a fresh frozen record on the
 * same t grid. The grid supplies the sample rate unless spec.sampleRateHz is
 * given explicitly.
 */
export function bandLimitControl(signal: ControlSignalV1, spec: BandLimitSpec): ControlSignalV1 {
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  const { sig, points, sampleRateHz } = validateControlRecord(signal);
  const rate = isFin(spec.sampleRateHz) ? (spec.sampleRateHz as number) : sampleRateHz;
  const { lowAlpha, highAlpha } = bandLimitAlphas(spec, rate);
  const xs = points.map((p) => p.x);
  const out = runBandLimit(xs, lowAlpha, highAlpha);
  const control = points.map((p, i) =>
    Object.freeze({ t: p.t, x: pos0(out[i]!), envelope: pos0(p.envelope) }),
  );
  const method =
    `one-pole band-limit cascade: y1[k] = x[k] - lp1[k] with lp1[k] = lp1[k-1] + alphaLow*(x[k] - lp1[k-1]) ` +
    `(lp1 primed from x[0], so y1[0] = 0), then y2[k] = y2[k-1] + alphaHigh*(y1[k] - y2[k-1]) ` +
    `(y2 primed from y1[0]); alphaLow = 1 - exp(-2*pi*${spec.lowCutoffHz}/${rate.toFixed(6)}) = ${lowAlpha}; ` +
    `alphaHigh = 1 - exp(-2*pi*${spec.highCutoffHz}/${rate.toFixed(6)}) = ${highAlpha}; envelope copied unfiltered`;
  const rec: Record<string, unknown> = {
    kind: "baby.maths.control-signal.v1",
    generator: `${sig.generator} + bandLimit:${spec.lowCutoffHz}..${spec.highCutoffHz}Hz`,
    precision: "approximate",
    sampleRateHz: isFin((sig as unknown as Record<string, unknown>).sampleRateHz)
      ? sampleRateHz
      : points.length >= 2
        ? 1 / (points[1]!.t - points[0]!.t)
        : 1,
    method,
    control,
  };
  return Object.freeze(rec) as unknown as ControlSignalV1;
}

/** Band-limit cascade response at one frequency: magnitude, phase, group delay. */
export interface BandLimitResponse {
  readonly magnitude: number;
  /** Phase of H(e^jw) in radians, in (-pi, pi]. */
  readonly phaseRad: number;
  /** Group delay -d(phase)/dw in samples (positive means the output lags the input). */
  readonly groupDelaySamples: number;
  /** Group delay in seconds: groupDelaySamples / sampleRateHz. */
  readonly groupDelaySeconds: number;
}

/**
 * Steady-state magnitude |H| of the band-limit cascade at frequency freqHz
 * (Hz): the product of the one-pole highpass at lowCutoffHz and the one-pole
 * lowpass at highCutoffHz. Requires an explicit finite sampleRateHz (BAD_INPUT
 * when omitted, matching onePoleGain); corners and their order are validated
 * exactly as in bandLimitSamples.
 */
export function bandLimitGain(freqHz: number, spec: BandLimitSpec & { sampleRateHz: number }): number {
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  const rate = spec.sampleRateHz;
  if (!isFin(rate)) return fail("BAD_INPUT", "bandLimitGain requires an explicit sampleRateHz");
  bandLimitAlphas(spec, rate);
  return (
    onePoleGain(freqHz, { kind: "highpass", cutoffHz: spec.lowCutoffHz, sampleRateHz: rate }) *
    onePoleGain(freqHz, { kind: "lowpass", cutoffHz: spec.highCutoffHz, sampleRateHz: rate })
  );
}

/**
 * Steady-state response summary of the band-limit cascade at frequency freqHz
 * (Hz): magnitude, phase in (-pi, pi], and analytic group delay -d(phase)/dw
 * in samples and seconds. Since the cascade is the product of the two
 * one-pole transfer functions, the phase is the wrapped sum of the stage
 * phases and the group delay is the sum of the stage group delays. Refuses
 * RANGE where the highpass stage vanishes (DC and integer multiples of the
 * sample rate), where phase and group delay are undefined.
 */
export function bandLimitResponse(freqHz: number, spec: BandLimitSpec & { sampleRateHz: number }): BandLimitResponse {
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  const rate = spec.sampleRateHz;
  if (!isFin(rate)) return fail("BAD_INPUT", "bandLimitResponse requires an explicit sampleRateHz");
  bandLimitAlphas(spec, rate);
  const hp = onePoleResponse(freqHz, { kind: "highpass", cutoffHz: spec.lowCutoffHz, sampleRateHz: rate });
  const lp = onePoleResponse(freqHz, { kind: "lowpass", cutoffHz: spec.highCutoffHz, sampleRateHz: rate });
  let phase = hp.phaseRad + lp.phaseRad;
  if (phase > Math.PI) phase -= 2 * Math.PI;
  if (phase <= -Math.PI) phase += 2 * Math.PI;
  const gd = pos0(hp.groupDelaySamples + lp.groupDelaySamples);
  return Object.freeze({
    magnitude: hp.magnitude * lp.magnitude,
    phaseRad: pos0(phase),
    groupDelaySamples: gd,
    groupDelaySeconds: gd / rate,
  }) as BandLimitResponse;
}

/** Asymmetric one-pole smoothing spec: attack corner for rises, release corner for falls. */
export interface AsymSmoothSpec {
  /** Corner frequency in Hz used while the target is above the state (0 < attackCutoffHz < Nyquist). */
  attackCutoffHz: number;
  /** Corner frequency in Hz used while the target is at or below the state (0 < releaseCutoffHz < Nyquist). */
  releaseCutoffHz: number;
  sampleRateHz?: number;
}

/** Validate both corners against the rate; returns the two one-pole alphas. */
const asymSmoothAlphas = (spec: AsymSmoothSpec, rate: number): { attack: number; release: number } => {
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  const attack = onePoleAlphaFor({ kind: "lowpass", cutoffHz: spec.attackCutoffHz }, rate);
  const release = onePoleAlphaFor({ kind: "lowpass", cutoffHz: spec.releaseCutoffHz }, rate);
  return { attack, release };
};

/**
 * Asymmetric smoothing body: y[k] = y[k-1] + alpha * (x[k] - y[k-1]) where
 * alpha is the attack alpha when x[k] > y[k-1] and the release alpha
 * otherwise. The state is primed from x[0], so a constant stream passes
 * through unchanged and the output never overshoots the input range.
 */
const runAsymSmooth = (x: readonly number[], attack: number, release: number): number[] => {
  const out = new Array<number>(x.length);
  let state = x[0]!;
  out[0] = state;
  for (let k = 1; k < x.length; k++) {
    const target = x[k]!;
    const alpha = target > state ? attack : release;
    state = state + alpha * (target - state);
    if (!isFin(state)) {
      fail("RANGE", `filter output overflowed to a non-finite value at sample ${k}: finite inputs are too large for this section`);
    }
    out[k] = state;
  }
  return out;
};

/**
 * Smooth a bounded sample stream with an asymmetric one-pole recursion:
 * rising steps use the attack cutoff, falling steps use the release cutoff.
 * Both corners are validated in (0, Nyquist) and may be equal (then this is
 * exactly the one-pole lowpass at that cutoff). The state is primed from the
 * first sample (zero-delay), so a constant stream passes unchanged and the
 * output stays within the input range. Refuses RANGE before any non-finite
 * sample escapes.
 */
export function asymSmoothSamples(
  x: readonly number[],
  spec: AsymSmoothSpec & { sampleRateHz: number },
): readonly number[] {
  const samples = validateSamples(x);
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  const rate = spec.sampleRateHz;
  if (!isFin(rate)) return fail("BAD_INPUT", "asymSmoothSamples requires a finite explicit sampleRateHz");
  const { attack, release } = asymSmoothAlphas(spec, rate);
  return Object.freeze(runAsymSmooth(samples, attack, release)) as readonly number[];
}

/**
 * Smooth the x channel of a frozen control-signal.v1 record with the same
 * asymmetric one-pole recursion (attack cutoff on rises, release cutoff on
 * falls). The envelope is copied UNFILTERED; the output is a fresh frozen
 * record on the same t grid. The grid supplies the sample rate unless
 * spec.sampleRateHz is given explicitly.
 */
export function asymSmoothControl(signal: ControlSignalV1, spec: AsymSmoothSpec): ControlSignalV1 {
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  const { sig, points, sampleRateHz } = validateControlRecord(signal);
  const rate = isFin(spec.sampleRateHz) ? (spec.sampleRateHz as number) : sampleRateHz;
  const { attack, release } = asymSmoothAlphas(spec, rate);
  const xs = points.map((p) => p.x);
  const out = runAsymSmooth(xs, attack, release);
  const control = points.map((p, i) =>
    Object.freeze({ t: p.t, x: pos0(out[i]!), envelope: pos0(p.envelope) }),
  );
  const method =
    `asymmetric one-pole smoothing: y[k] = y[k-1] + alpha*(x[k] - y[k-1]) with alpha = attackAlpha when ` +
    `x[k] > y[k-1] else releaseAlpha (state primed from x[0], so y[0] = x[0]); ` +
    `attackAlpha = 1 - exp(-2*pi*${spec.attackCutoffHz}/${rate.toFixed(6)}) = ${attack}; ` +
    `releaseAlpha = 1 - exp(-2*pi*${spec.releaseCutoffHz}/${rate.toFixed(6)}) = ${release}; envelope copied unfiltered`;
  const rec: Record<string, unknown> = {
    kind: "baby.maths.control-signal.v1",
    generator: `${sig.generator} + asymSmooth:${spec.attackCutoffHz}/${spec.releaseCutoffHz}Hz`,
    precision: "approximate",
    sampleRateHz: isFin((sig as unknown as Record<string, unknown>).sampleRateHz)
      ? sampleRateHz
      : points.length >= 2
        ? 1 / (points[1]!.t - points[0]!.t)
        : 1,
    method,
    control,
  };
  return Object.freeze(rec) as unknown as ControlSignalV1;
}

/** Frozen asymmetric-smoothing design record produced from analytic 10-90% rise/fall targets. */
export interface AsymSmoothRiseDesign {
  readonly attackCutoffHz: number;
  readonly releaseCutoffHz: number;
  readonly sampleRateHz: number;
  readonly attackAlpha: number;
  readonly releaseAlpha: number;
  /** The requested analytic continuous 10-90% attack rise time, in seconds. */
  readonly attackRiseSeconds: number;
  /** The requested analytic continuous 10-90% release fall time, in seconds. */
  readonly releaseRiseSeconds: number;
}

/**
 * Design helper for asymmetric one-pole smoothing from analytic continuous
 * 10-90% attack-rise and release-fall times: each target maps through the
 * shipped onePoleCutoffForRiseTime inverse to fc = ln(9)/(2*pi*seconds), and
 * the alphas come from the shipped onePoleAlpha. For a one-pole recursion the
 * 10-90% fall of a downward step has the same analytic time constant as the
 * 10-90% rise of an upward step, so one formula covers both. Requires finite
 * positive attackRiseSeconds, releaseRiseSeconds and sampleRateHz with both
 * resulting cutoffs representable below Nyquist and alpha > 0 (RANGE
 * otherwise). No ordering between attack and release is imposed. Returns a
 * frozen record whose attackCutoffHz/releaseCutoffHz/sampleRateHz fields make
 * it directly usable as an AsymSmoothSpec. HONESTY NOTE: targets are analytic
 * continuous times; measured step metrics interpolate linearly between
 * samples and approximate these times within interpolation error, and
 * asymSmoothStepResponse's upward step exercises only attackAlpha.
 */
export function asymSmoothRiseDesign(
  attackRiseSeconds: number,
  releaseRiseSeconds: number,
  sampleRateHz: number,
): AsymSmoothRiseDesign {
  const attackCutoffHz = onePoleCutoffForRiseTime(attackRiseSeconds, sampleRateHz);
  const releaseCutoffHz = onePoleCutoffForRiseTime(releaseRiseSeconds, sampleRateHz);
  const attackAlpha = onePoleAlpha(attackCutoffHz, sampleRateHz);
  const releaseAlpha = onePoleAlpha(releaseCutoffHz, sampleRateHz);
  return Object.freeze({
    attackCutoffHz,
    releaseCutoffHz,
    sampleRateHz,
    attackAlpha,
    releaseAlpha,
    attackRiseSeconds,
    releaseRiseSeconds,
  });
}

/**
 * Analytic 10-90% rise time in seconds of a slew-rate limiter: for a linear
 * ramp clamped at maxRatePerSecond the 10-90% span is 0.8 units, so the rise is
 * 0.8 / maxRatePerSecond. Rate-independent; requires finite positive rate.
 * Refuses RANGE when the rise is non-finite or rounds to 0.
 */
export function slewLimitRiseTimeSeconds(maxRatePerSecond: number): number {
  if (!isFin(maxRatePerSecond) || maxRatePerSecond <= 0) {
    fail("RANGE", "maxRatePerSecond must be a finite number > 0");
  }
  const rise = 0.8 / maxRatePerSecond;
  if (!isFin(rise) || !(rise > 0)) {
    fail("RANGE", `maxRatePerSecond ${maxRatePerSecond} gives a non-finite or zero rise time`);
  }
  return rise;
}

/** Frozen slew-limiter design record, directly usable as a SlewLimitSpec. */
export interface SlewLimitRiseDesign {
  readonly maxRatePerSecond: number;
  readonly sampleRateHz: number;
  readonly riseTimeSeconds: number;
  readonly maxStep: number;
}

/**
 * Design a slew-rate limiter from an analytic target 10-90% rise time:
 * maxRatePerSecond = 0.8 / riseSeconds (inverse of slewLimitRiseTimeSeconds),
 * then validated through the shipped slewStepFor per-sample limit. Returns
 * frozen { maxRatePerSecond, sampleRateHz, riseTimeSeconds, maxStep } whose
 * maxRatePerSecond/sampleRateHz make it directly usable as a SlewLimitSpec.
 * No new filtering arithmetic; values are rate-independent apart from the
 * representability check. All refusals are RANGE.
 */
export function slewLimitRateForRiseTime(
  riseSeconds: number,
  sampleRateHz: number,
): SlewLimitRiseDesign {
  if (!isFin(sampleRateHz) || sampleRateHz <= 0) fail("RANGE", "sampleRateHz must be a finite number > 0");
  if (!isFin(riseSeconds) || riseSeconds <= 0) fail("RANGE", "riseSeconds must be a finite number > 0");
  const maxRatePerSecond = 0.8 / riseSeconds;
  if (!isFin(maxRatePerSecond) || maxRatePerSecond <= 0) {
    fail("RANGE", `riseSeconds ${riseSeconds} gives a non-finite or zero maxRatePerSecond`);
  }
  const maxStep = slewStepFor({ maxRatePerSecond }, sampleRateHz);
  const riseTimeSeconds = slewLimitRiseTimeSeconds(maxRatePerSecond);
  return Object.freeze({ maxRatePerSecond, sampleRateHz, riseTimeSeconds, maxStep });
}

/** Slew-rate limiter spec: maximum rate of change in units per second. */
export interface SlewLimitSpec {
  /** Maximum rate of change in units per second: finite and > 0. */
  maxRatePerSecond: number;
  sampleRateHz?: number;
}

/** Validate the limit against the rate; returns the per-sample max step. */
const slewStepFor = (spec: SlewLimitSpec, rate: number): number => {
  if (!isFin(rate) || rate <= 0) fail("RANGE", "sampleRateHz must be a finite number > 0");
  if (!isFin(spec.maxRatePerSecond) || spec.maxRatePerSecond <= 0) {
    fail("RANGE", "maxRatePerSecond must be a finite number > 0");
  }
  const maxStep = spec.maxRatePerSecond / rate;
  if (!isFin(maxStep)) {
    fail("RANGE", `maxRatePerSecond ${spec.maxRatePerSecond} over sampleRateHz ${rate} overflows the per-sample step`);
  }
  if (!(maxStep > 0)) {
    fail("RANGE", `maxRatePerSecond ${spec.maxRatePerSecond} is too small relative to sampleRateHz ${rate}: max step rounds to 0`);
  }
  return maxStep;
};

/**
 * Slew-limit body: y[k] clamps x[k] to [y[k-1] - maxStep, y[k-1] + maxStep].
 * The state is primed from x[0], so y[0] = x[0]; the output is always finite
 * for finite inputs (clamping never leaves the interval around the previous
 * finite state) and never overshoots the input range.
 */
const runSlewLimit = (x: readonly number[], maxStep: number): number[] => {
  const out = new Array<number>(x.length);
  let state = x[0]!;
  out[0] = state;
  for (let k = 1; k < x.length; k++) {
    const target = x[k]!;
    const hi = state + maxStep;
    const lo = state - maxStep;
    state = target > hi ? hi : target < lo ? lo : target;
    out[k] = state;
  }
  return out;
};

/**
 * Slew-limit a bounded sample stream: consecutive output changes are capped at
 * maxRatePerSecond / sampleRateHz. The state is primed from the first sample
 * (zero-delay), so a constant stream passes unchanged, the output never leaves
 * the input range, and when the limit exceeds every input step the input
 * passes through identically. Missing or non-finite explicit rate on the
 * samples path refuses BAD_INPUT; a non-positive or non-finite limit, or a
 * limit whose per-sample step overflows or underflows to 0, refuses RANGE.
 */
export function slewLimitSamples(
  x: readonly number[],
  spec: SlewLimitSpec & { sampleRateHz: number },
): readonly number[] {
  const samples = validateSamples(x);
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  const rate = spec.sampleRateHz;
  if (!isFin(rate)) return fail("BAD_INPUT", "slewLimitSamples requires a finite explicit sampleRateHz");
  const maxStep = slewStepFor(spec, rate);
  return Object.freeze(runSlewLimit(samples, maxStep)) as readonly number[];
}

/**
 * Slew-limit the x channel of a frozen control-signal.v1 record with the same
 * per-sample clamp. The envelope is copied UNFILTERED; the output is a fresh
 * frozen record on the same t grid. The grid supplies the sample rate unless
 * spec.sampleRateHz is given explicitly.
 */
export function slewLimitControl(signal: ControlSignalV1, spec: SlewLimitSpec): ControlSignalV1 {
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  const { sig, points, sampleRateHz } = validateControlRecord(signal);
  const rate = isFin(spec.sampleRateHz) ? (spec.sampleRateHz as number) : sampleRateHz;
  const maxStep = slewStepFor(spec, rate);
  const xs = points.map((p) => p.x);
  const out = runSlewLimit(xs, maxStep);
  const control = points.map((p, i) =>
    Object.freeze({ t: p.t, x: pos0(out[i]!), envelope: pos0(p.envelope) }),
  );
  const method =
    `slew-rate limiter: y[k] = x[k] clamped to [y[k-1] - maxStep, y[k-1] + maxStep] ` +
    `(state primed from x[0], so y[0] = x[0]); maxStep = ${spec.maxRatePerSecond}/${rate.toFixed(6)} = ${maxStep} per sample; ` +
    `envelope copied unfiltered`;
  const rec: Record<string, unknown> = {
    kind: "baby.maths.control-signal.v1",
    generator: `${sig.generator} + slewLimit:${spec.maxRatePerSecond}/s`,
    precision: "approximate",
    sampleRateHz: isFin((sig as unknown as Record<string, unknown>).sampleRateHz)
      ? sampleRateHz
      : points.length >= 2
        ? 1 / (points[1]!.t - points[0]!.t)
        : 1,
    method,
    control,
  };
  return Object.freeze(rec) as unknown as ControlSignalV1;
}
/** Characterisation of a unit-step response trace toward its final value. */
export interface StepResponseMetrics {
  /** Steady-state value the trace is settling to (the filter DC gain for a unit step). */
  readonly finalValue: number;
  /** Number of samples in the analysed window. */
  readonly windowSamples: number;
  /** 10% -> 90% rise time across the span 0 -> finalValue, in fractional samples (linear interpolation). */
  readonly riseTimeSamples: number;
  readonly riseTimeSeconds: number;
  /** Earliest sample index reaching the extremum in the direction of finalValue. */
  readonly peakSample: number;
  readonly peakValue: number;
  /** Excess of the peak beyond finalValue, relative to |finalValue|; 0 when the trace never overshoots. */
  readonly overshootFraction: number;
  /** First sample index from which |y - finalValue| stays within 2% of |finalValue| (integer). */
  readonly settlingSamples: number;
  readonly settlingSeconds: number;
  /** True when every sample moves toward finalValue (within 1e-12 of |finalValue|). */
  readonly monotone: boolean;
}

/** Shared (internal) validation for a step-response window size. */
export const stepWindow = (maxSamples: number): number => {
  if (!isFin(maxSamples) || !Number.isInteger(maxSamples)) {
    fail("BAD_INPUT", `maxSamples must be an integer, got ${String(maxSamples)}`);
  }
  if (maxSamples < 2) fail("RANGE", `maxSamples ${maxSamples} must be at least 2`);
  if (maxSamples > FILTER_LIMITS.maxPoints) {
    fail("RANGE", `maxSamples ${maxSamples} exceeds the ${FILTER_LIMITS.maxPoints} point ceiling`);
  }
  return maxSamples;
};

/**
 * Characterise a step response: 10-90% rise (linear interpolation between
 * samples), peak overshoot relative to finalValue, 2% settling sample and
 * monotonicity. Refuses RANGE when the trace neither reaches 90% nor ends
 * inside the 2% settling band within the supplied window, and when
 * finalValue is 0 (a zero-DC-gain section decays back to zero instead of
 * settling to a plateau). Thresholds are plain conventions, stated here.
 */
export function stepResponseMetrics(
  responseRaw: readonly number[],
  finalValue: number,
  sampleRateHz: number,
): StepResponseMetrics {
  const y = validateSamples(responseRaw);
  if (!isFin(finalValue)) fail("BAD_INPUT", "finalValue must be a finite number");
  if (finalValue === 0) fail("RANGE", "finalValue 0 has no step span to measure against");
  if (!isFin(sampleRateHz) || sampleRateHz <= 0) fail("RANGE", "sampleRateHz must be a finite number > 0");
  const n = y.length;
  const span = Math.abs(finalValue);
  const dir = finalValue > 0 ? 1 : -1;
  const crossTime = (frac: number): number => {
    const level = frac * finalValue;
    for (let k = 0; k < n; k++) {
      if (dir * (y[k]! - level) >= 0) {
        if (k === 0) return 0;
        const y0 = y[k - 1]!;
        const y1 = y[k]!;
        const denom = y1 - y0;
        if (denom === 0) return k;
        const t = (level - y0) / denom;
        return k - 1 + Math.min(1, Math.max(0, t));
      }
    }
    return fail("RANGE", `step response did not reach ${frac * 100}% of finalValue ${finalValue} within ${n} samples`);
  };
  const t10 = crossTime(0.1);
  const t90 = crossTime(0.9);
  const riseTimeSamples = t90 - t10;
  let peakSample = 0;
  let peakValue = y[0]!;
  for (let k = 1; k < n; k++) {
    if (dir * y[k]! > dir * peakValue) {
      peakValue = y[k]!;
      peakSample = k;
    }
  }
  const overshootFraction = Math.max(0, (dir * (peakValue - finalValue)) / span);
  const band = 0.02 * span;
  let lastOutside = -1;
  let monotone = true;
  for (let k = 0; k < n; k++) {
    if (Math.abs(y[k]! - finalValue) > band) lastOutside = k;
    if (k > 0 && dir * (y[k]! - y[k - 1]!) < -1e-12 * span) monotone = false;
  }
  if (lastOutside === n - 1) {
    fail("RANGE", `step response did not settle within 2% of finalValue ${finalValue} within ${n} samples`);
  }
  const settlingSamples = lastOutside + 1;
  return Object.freeze({
    finalValue: pos0(finalValue),
    windowSamples: n,
    riseTimeSamples: pos0(riseTimeSamples),
    riseTimeSeconds: pos0(riseTimeSamples / sampleRateHz),
    peakSample,
    peakValue: pos0(peakValue),
    overshootFraction: pos0(overshootFraction),
    settlingSamples,
    settlingSeconds: pos0(settlingSamples / sampleRateHz),
    monotone,
  });
}

export interface OnePoleStepResponse extends StepResponseMetrics {
  readonly kind: "lowpass";
  readonly cutoffHz: number;
  readonly sampleRateHz: number;
  readonly alpha: number;
}

/**
 * Unit-step response characterisation of a one-pole lowpass. The step is
 * applied at sample 1 ([0, 1, 1, ...]) because zero-delay priming holds a
 * step at sample 0 at its steady state. Only lowpass is characterised: a
 * highpass has DC gain 0 and decays back to zero rather than settling to a
 * plateau, so it refuses RANGE.
 */
export function onePoleStepResponse(spec: OnePoleSpec, maxSamples = 512): OnePoleStepResponse {
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  if (spec.kind !== "lowpass") {
    if (spec.kind === "highpass") {
      fail("RANGE", "step response is defined only for nonzero DC gain; highpass decays back to zero");
    }
    fail("BAD_INPUT", `spec.kind must be "lowpass" or "highpass"`);
  }
  const rate = validateSpecRate(spec);
  const window = stepWindow(maxSamples);
  const alpha = onePoleAlphaFor(spec, rate);
  const x = new Array<number>(window).fill(1);
  x[0] = 0;
  const y = filterSamples(x, { kind: "lowpass", cutoffHz: spec.cutoffHz, sampleRateHz: rate });
  const m = stepResponseMetrics(y, 1, rate);
  return Object.freeze({ kind: "lowpass" as const, cutoffHz: spec.cutoffHz, sampleRateHz: rate, alpha, ...m });
}

/** Step-response metrics for the asymmetric one-pole smoother (upward step). */
export interface AsymSmoothStepResponse extends StepResponseMetrics {
  readonly kind: "asymSmooth";
  readonly attackCutoffHz: number;
  readonly releaseCutoffHz: number;
  readonly sampleRateHz: number;
  readonly attackAlpha: number;
  readonly releaseAlpha: number;
}

/**
 * Unit-step response characterisation of the asymmetric smoother on an
 * upward step [0, 1, 1, ...] applied at sample 1 (zero-delay priming holds a
 * sample-0 step at its steady state). Because the target rises above the
 * state at every sample, the trace is exactly a one-pole lowpass with
 * attackAlpha and final value 1; releaseAlpha is recorded for completeness
 * but a step up never exercises it. Both cutoffs are still validated in
 * (0, Nyquist) before any sample is drawn. maxSamples default 512, allowed
 * [2, 4096]; refusals mirror batch 19: missing/non-finite explicit
 * sampleRateHz or non-integer maxSamples BAD_INPUT, window refusing
 * range/unrisen/unsettled RANGE, cutoff refusals propagated unchanged.
 */
export function asymSmoothStepResponse(spec: AsymSmoothSpec, maxSamples = 512): AsymSmoothStepResponse {
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  const rate = spec.sampleRateHz;
  if (!isFin(rate)) {
    fail("BAD_INPUT", "asymSmoothStepResponse requires a finite explicit sampleRateHz");
  }
  const window = stepWindow(maxSamples);
  const { attack, release } = asymSmoothAlphas(spec, rate as number);
  const x = new Array<number>(window).fill(1);
  x[0] = 0;
  const y = asymSmoothSamples(x, {
    attackCutoffHz: spec.attackCutoffHz,
    releaseCutoffHz: spec.releaseCutoffHz,
    sampleRateHz: rate as number,
  });
  const m = stepResponseMetrics(y, 1, rate as number);
  return Object.freeze({
    kind: "asymSmooth" as const,
    attackCutoffHz: spec.attackCutoffHz,
    releaseCutoffHz: spec.releaseCutoffHz,
    sampleRateHz: rate as number,
    attackAlpha: attack,
    releaseAlpha: release,
    ...m,
  });
}

/** Fall-response metrics for the asymmetric smoother (downward unit step). */
export interface AsymSmoothFallResponse {
  readonly kind: "asymSmoothFall";
  readonly attackCutoffHz: number;
  readonly releaseCutoffHz: number;
  readonly sampleRateHz: number;
  readonly attackAlpha: number;
  readonly releaseAlpha: number;
  readonly finalValue: 0;
  readonly fallTimeSamples: number;
  readonly fallTimeSeconds: number;
  readonly settlingSamples: number;
  readonly settlingTimeSeconds: number;
  readonly monotone: boolean;
}

/**
 * Fall-response characterisation of the asymmetric smoother on a downward
 * step [1, 0, 0, ...] applied at sample 1 (zero-delay priming holds a sample-0
 * step at steady state). Because the target falls below the state at every
 * sample, the trace is exactly the decaying one-pole y[k] = (1-releaseAlpha)^k
 * to final value 0, so releaseAlpha is exercised and attackAlpha is recorded
 * but not exercised. Metrics are measured through the shipped
 * stepResponseMetrics on the complement 1 - y (which rises from 0 to 1), so
 * fallTime is the 90%-to-10% drop time of y and settling is the 2% band
 * around 0. Both cutoffs are still validated in (0, Nyquist) before any
 * sample is drawn. maxSamples default 512, allowed [2, 4096]; refusals mirror
 * asymSmoothStepResponse: missing/non-finite explicit sampleRateHz or
 * non-integer maxSamples BAD_INPUT, window refusing range/unrisen/unsettled
 * RANGE, cutoff refusals propagated unchanged.
 */
export function asymSmoothFallResponse(spec: AsymSmoothSpec, maxSamples = 512): AsymSmoothFallResponse {
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  const rate = spec.sampleRateHz;
  if (!isFin(rate)) {
    fail("BAD_INPUT", "asymSmoothFallResponse requires a finite explicit sampleRateHz");
  }
  const window = stepWindow(maxSamples);
  const { attack, release } = asymSmoothAlphas(spec, rate as number);
  const x = new Array<number>(window).fill(0);
  x[0] = 1;
  const y = asymSmoothSamples(x, {
    attackCutoffHz: spec.attackCutoffHz,
    releaseCutoffHz: spec.releaseCutoffHz,
    sampleRateHz: rate as number,
  });
  const complement = y.map((v) => 1 - v);
  const m = stepResponseMetrics(complement, 1, rate as number);
  return Object.freeze({
    kind: "asymSmoothFall" as const,
    attackCutoffHz: spec.attackCutoffHz,
    releaseCutoffHz: spec.releaseCutoffHz,
    sampleRateHz: rate as number,
    attackAlpha: attack,
    releaseAlpha: release,
    finalValue: 0 as const,
    fallTimeSamples: m.riseTimeSamples,
    fallTimeSeconds: m.riseTimeSeconds,
    settlingSamples: m.settlingSamples,
    settlingTimeSeconds: m.settlingSeconds,
    monotone: m.monotone,
  });
}

/** Frozen one-call time-design summary for the asymmetric smoother. */
export interface AsymSmoothTimeDesign {
  readonly kind: "asymSmoothTimeDesign";
  readonly attackRiseSeconds: number;
  readonly releaseRiseSeconds: number;
  readonly attackCutoffHz: number;
  readonly releaseCutoffHz: number;
  readonly sampleRateHz: number;
  readonly attackAlpha: number;
  readonly releaseAlpha: number;
  readonly tauAttackSeconds: number;
  readonly tauReleaseSeconds: number;
  readonly nyquistHz: number;
  readonly attackCutoffFractionOfNyquist: number;
  readonly releaseCutoffFractionOfNyquist: number;
  readonly upwardStep: AsymSmoothStepResponse;
  readonly downwardStep: AsymSmoothFallResponse;
}

/**
 * Frozen one-call time-design summary for the asymmetric smoother, composed
 * from shipped helpers with no new filtering arithmetic: targets ->
 * asymSmoothRiseDesign (cutoffs and alphas), then upwardStep =
 * asymSmoothStepResponse and downwardStep = asymSmoothFallResponse on the
 * designed corners and the same maxSamples window. Adds only the analytic
 * time constants tau = 1/(2*pi*fc), nyquistHz = sampleRateHz/2 and each
 * cutoff's fraction of Nyquist (validated in (0, 1)). All refusals propagate:
 * bad targets/rate RANGE from asymSmoothRiseDesign; non-integer maxSamples
 * BAD_INPUT and out-of-range/unrisen/unsettled windows RANGE from the step
 * helpers. Deterministic; nested step records are frozen.
 */
export function asymSmoothTimeDesign(
  attackRiseSeconds: number,
  releaseRiseSeconds: number,
  sampleRateHz: number,
  maxSamples = 512,
): AsymSmoothTimeDesign {
  const design = asymSmoothRiseDesign(attackRiseSeconds, releaseRiseSeconds, sampleRateHz);
  const upwardStep = asymSmoothStepResponse(design, maxSamples);
  const downwardStep = asymSmoothFallResponse(design, maxSamples);
  const tauAttackSeconds = 1 / (2 * Math.PI * design.attackCutoffHz);
  const tauReleaseSeconds = 1 / (2 * Math.PI * design.releaseCutoffHz);
  if (!isFin(tauAttackSeconds) || !(tauAttackSeconds > 0)) {
    fail("RANGE", `attackCutoffHz ${design.attackCutoffHz} gives a non-finite or zero time constant`);
  }
  if (!isFin(tauReleaseSeconds) || !(tauReleaseSeconds > 0)) {
    fail("RANGE", `releaseCutoffHz ${design.releaseCutoffHz} gives a non-finite or zero time constant`);
  }
  const nyquistHz = design.sampleRateHz / 2;
  const attackCutoffFractionOfNyquist = design.attackCutoffHz / nyquistHz;
  const releaseCutoffFractionOfNyquist = design.releaseCutoffHz / nyquistHz;
  if (!(attackCutoffFractionOfNyquist > 0) || !(attackCutoffFractionOfNyquist < 1)) {
    fail("RANGE", `attackCutoffFractionOfNyquist ${String(attackCutoffFractionOfNyquist)} must lie in (0, 1)`);
  }
  if (!(releaseCutoffFractionOfNyquist > 0) || !(releaseCutoffFractionOfNyquist < 1)) {
    fail("RANGE", `releaseCutoffFractionOfNyquist ${String(releaseCutoffFractionOfNyquist)} must lie in (0, 1)`);
  }
  return Object.freeze({
    kind: "asymSmoothTimeDesign" as const,
    attackRiseSeconds: design.attackRiseSeconds,
    releaseRiseSeconds: design.releaseRiseSeconds,
    attackCutoffHz: design.attackCutoffHz,
    releaseCutoffHz: design.releaseCutoffHz,
    sampleRateHz: design.sampleRateHz,
    attackAlpha: design.attackAlpha,
    releaseAlpha: design.releaseAlpha,
    tauAttackSeconds,
    tauReleaseSeconds,
    nyquistHz,
    attackCutoffFractionOfNyquist,
    releaseCutoffFractionOfNyquist,
    upwardStep,
    downwardStep,
  });
}

/** Step-response metrics for the slew-rate limiter. */
export interface SlewLimitStepResponse extends StepResponseMetrics {
  readonly kind: "slewLimit";
  readonly maxRatePerSecond: number;
  readonly sampleRateHz: number;
  readonly maxStep: number;
}

/**
 * Unit-step response characterisation of the slew-rate limiter on an upward
 * step [0, 1, 1, ...] applied at sample 1. The trace is the exact linear ramp
 * y[k] = min(k * maxStep, 1) with maxStep = maxRatePerSecond / sampleRateHz,
 * so a step larger than maxStep rises in a straight line at the declared
 * rate, reaches final value 1 (zero overshoot), and settles as soon as the
 * remaining distance is within the 2% stepResponseMetrics band. Refuses
 * missing/non-finite explicit sampleRateHz or non-integer maxSamples
 * BAD_INPUT, invalid maxRatePerSecond / cutoffs RANGE, and a window too short
 * to reach 90% or settle RANGE. maxSamples default 512, allowed [2, 4096].
 */
export function slewLimitStepResponse(spec: SlewLimitSpec, maxSamples = 512): SlewLimitStepResponse {
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  const rate = spec.sampleRateHz;
  if (!isFin(rate)) {
    fail("BAD_INPUT", "slewLimitStepResponse requires a finite explicit sampleRateHz");
  }
  const window = stepWindow(maxSamples);
  const maxStep = slewStepFor(spec, rate as number);
  const x = new Array<number>(window).fill(1);
  x[0] = 0;
  const y = slewLimitSamples(x, { maxRatePerSecond: spec.maxRatePerSecond, sampleRateHz: rate as number });
  const m = stepResponseMetrics(y, 1, rate as number);
  return Object.freeze({
    kind: "slewLimit" as const,
    maxRatePerSecond: spec.maxRatePerSecond,
    sampleRateHz: rate as number,
    maxStep,
    ...m,
  });
}
