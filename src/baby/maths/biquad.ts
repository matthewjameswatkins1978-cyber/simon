// SIMON-BABY-MATHS-002 batch 7: second-order resonant (biquad, RBJ cookbook)
// filters for sample streams and frozen control records.
//
// The one-pole family (filter.ts) covers pure exponential smoothing; the
// missing primitive is the standard two-pole section with an explicit
// resonance Q: the RBJ audio-EQ-cookbook bilinear-transform design.
//   w0 = 2*pi*fc/fs,  alpha = sin(w0)/(2*Q),  a0 = 1 + alpha
//   lowpass2:  b = [(1-cos w0)/2, 1-cos w0, (1-cos w0)/2] / a0
//   highpass2: b = [(1+cos w0)/2, -(1+cos w0), (1+cos w0)/2] / a0
//   bandpass (constant 0 dB peak gain): b = [alpha, 0, -alpha] / a0
//   notch:     b = [1, -2*cos w0, 1] / a0 (band-stop)
//   allpass:   b = [1-alpha, -2*cos w0, 1+alpha] / a0 (unit magnitude)
//   peaking:   A = 10^(gainDb/40); b = [1+alpha*A, -2*cos w0, 1-alpha*A] / a0,
//              a = [1+alpha/A, -2*cos w0, 1-alpha/A] / a0  (|H(fc)| = A^2)
//   lowshelf:  alpha = sin(w0)/(2*Q) (Q variant of the RBJ shelf); A = 10^(gainDb/40),
//              s = 2*sqrt(A)*alpha; b = A*[(A+1)-(A-1)c + s, 2((A-1)-(A+1)c), (A+1)-(A-1)c - s] / a0,
//              a = [(A+1)+(A-1)c + s, -2((A-1)+(A+1)c), (A+1)+(A-1)c - s] / a0
//              (DC gain A^2 = 10^(gainDb/20), Nyquist gain 1, |H(fc)| = A)
//   highshelf: same with c negated: b = A*[(A+1)+(A-1)c + s, -2((A-1)+(A+1)c), (A+1)+(A-1)c - s] / a0,
//              a = [(A+1)-(A-1)c + s, 2((A-1)-(A+1)c), (A+1)-(A-1)c - s] / a0
//              (Nyquist gain A^2, DC gain 1, |H(fc)| = A)
//   a = [1 + alpha, -2*cos w0, 1 - alpha] / a0
// The recursion is the exact difference equation
//   y[k] = b0*x[k] + b1*x[k-1] + b2*x[k-2] - a1*y[k-1] - a2*y[k-2]
// run in direct form II transposed with states primed so the output is at
// its exact steady-DC value from the first sample (zero-delay): the DC gain
// g0 = (b0+b1+b2)/(1+a1+a2) is applied analytically at k = 0.
//
// Honesty: the bilinear transform maps the analog prototype with frequency
// prewarping — no claim of exact analog equivalence except at fc. Stability
// is guaranteed by design for 0 < fc < Nyquist and Q > 0, and STILL checked
// numerically (z-plane pole test) before any sample is drawn. Resonance is
// capped at Q <= 32 to keep ringing bounded. Approximate double arithmetic
// throughout; the control envelope is copied unfiltered.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no
// eval, no dynamic code generation.

import { DataBoundaryError } from "../../core/data.js";
import { type ControlSignalV1 } from "./control.js";
import { stepResponseMetrics, stepWindow, type StepResponseMetrics } from "./filter.js";

export type BiquadKind = "lowpass2" | "highpass2" | "bandpass" | "notch" | "allpass" | "peaking" | "lowshelf" | "highshelf";

export interface BiquadSpec {
  readonly kind: BiquadKind;
  /** Corner frequency in Hz: 0 < cutoffHz < sampleRateHz / 2. */
  readonly cutoffHz: number;
  /** Resonance: finite, 0 < q <= 32 (pure Butterworth is q = 0.7071). */
  readonly q: number;
  /** Boost/cut in dB, only for kinds "peaking", "lowshelf" and "highshelf": finite, |gainDb| <= 36. */
  readonly gainDb?: number;
  /** Samples per second. biquadControl copies the source record's rate when present. */
  readonly sampleRateHz?: number;
}

/** Normalised biquad section: y[k] = b0 x[k] + b1 x[k-1] + b2 x[k-2] - a1 y[k-1] - a2 y[k-2]. */
export interface BiquadCoefficients {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
}

/** Boundedness: point ceiling as the rest of the filter family, resonance cap. */
export const BIQUAD_LIMITS = Object.freeze({
  maxPoints: 4096,
  maxQ: 32,
  maxGainDb: 36,
});

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const pos0 = (v: number): number => (v === 0 ? 0 : v);

/** Validate spec against the sampling rate and return the RBJ coefficients. */
export function biquadCoefficients(spec: BiquadSpec, sampleRateHz: number): BiquadCoefficients {
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  const kind = spec.kind;
  if (
    kind !== "lowpass2" &&
    kind !== "highpass2" &&
    kind !== "bandpass" &&
    kind !== "notch" &&
    kind !== "allpass" &&
    kind !== "peaking" &&
    kind !== "lowshelf" &&
    kind !== "highshelf"
  ) {
    fail("BAD_INPUT", `spec.kind must be lowpass2, highpass2, bandpass, notch, allpass, peaking, lowshelf or highshelf`);
  }
  if (!isFin(spec.cutoffHz) || spec.cutoffHz <= 0) fail("RANGE", "cutoffHz must be a finite number > 0");
  if (!isFin(spec.q) || spec.q <= 0) fail("RANGE", "q must be a finite number > 0");
  if (spec.q > BIQUAD_LIMITS.maxQ) {
    fail("RANGE", `q ${spec.q} exceeds the resonance cap ${BIQUAD_LIMITS.maxQ}`);
  }
  if (kind === "peaking" || kind === "lowshelf" || kind === "highshelf") {
    const g = spec.gainDb;
    if (!isFin(g)) return fail("BAD_INPUT", `${kind} requires a finite gainDb`);
    if (g < -BIQUAD_LIMITS.maxGainDb || g > BIQUAD_LIMITS.maxGainDb) {
      return fail("RANGE", `gainDb ${g} exceeds the +/-${BIQUAD_LIMITS.maxGainDb} dB bound`);
    }
  } else if (spec.gainDb !== undefined) {
    fail("BAD_INPUT", `gainDb is only valid for kind peaking, lowshelf or highshelf`);
  }
  if (!isFin(sampleRateHz) || sampleRateHz <= 0) fail("RANGE", "sampleRateHz must be a finite number > 0");
  if (spec.cutoffHz >= sampleRateHz / 2) {
    fail("RANGE", `cutoffHz ${spec.cutoffHz} must stay below Nyquist (${sampleRateHz / 2} Hz)`);
  }
  const w0 = (2 * Math.PI * spec.cutoffHz) / sampleRateHz;
  // Half-angle identities keep (1 - cos w0) and (1 + cos w0) accurate when
  // w0 is tiny or close to pi, avoiding cancellation in the RBJ numerators.
  const sinHalfW0 = Math.sin(w0 / 2);
  const cosHalfW0 = Math.cos(w0 / 2);
  const oneMinusCosW0 = 2 * sinHalfW0 * sinHalfW0;
  const onePlusCosW0 = 2 * cosHalfW0 * cosHalfW0;
  const cosW0 = 1 - oneMinusCosW0;
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * spec.q);
  // The half-angle form keeps the central coefficient representable far below
  // the point where 1 - cos w0 cancels to 0 in double precision; the guard
  // still refuses if it ever underflows (zero numerator, poles at z = 1) or
  // if alpha underflows, so the steady-DC prime can never divide by 0.
  if (!(alpha > 0) || !(oneMinusCosW0 > 0)) {
    fail(
      "RANGE",
      `cutoffHz ${spec.cutoffHz} is too small relative to sampleRateHz ${sampleRateHz}: the half-angle numerator underflows to 0 (coefficients degenerate)`,
    );
  }
  let b0: number;
  let b1: number;
  let b2: number;
  let a0: number;
  let a1n: number;
  let a2n: number;
  if (kind === "lowpass2") {
    a0 = 1 + alpha;
    b0 = oneMinusCosW0 / 2;
    b1 = oneMinusCosW0;
    b2 = oneMinusCosW0 / 2;
    a1n = -2 * cosW0;
    a2n = 1 - alpha;
  } else if (kind === "highpass2") {
    a0 = 1 + alpha;
    b0 = onePlusCosW0 / 2;
    b1 = -onePlusCosW0;
    b2 = onePlusCosW0 / 2;
    a1n = -2 * cosW0;
    a2n = 1 - alpha;
  } else if (kind === "bandpass") {
    a0 = 1 + alpha;
    b0 = alpha; // constant 0 dB peak gain variant (|H(fc)| == 1)
    b1 = 0;
    b2 = -alpha;
    a1n = -2 * cosW0;
    a2n = 1 - alpha;
  } else if (kind === "notch") {
    a0 = 1 + alpha;
    b0 = 1;
    b1 = -2 * cosW0;
    b2 = 1;
    a1n = -2 * cosW0;
    a2n = 1 - alpha;
  } else if (kind === "allpass") {
    a0 = 1 + alpha;
    b0 = 1 - alpha;
    b1 = -2 * cosW0;
    b2 = 1 + alpha;
    a1n = -2 * cosW0;
    a2n = 1 - alpha;
  } else if (kind === "lowshelf") {
    const A = Math.pow(10, (spec.gainDb as number) / 40);
    const s = 2 * Math.sqrt(A) * alpha;
    const ap1 = A + 1;
    const am1 = A - 1;
    a0 = ap1 + am1 * cosW0 + s;
    b0 = A * (ap1 - am1 * cosW0 + s);
    b1 = 2 * A * (am1 - ap1 * cosW0);
    b2 = A * (ap1 - am1 * cosW0 - s);
    a1n = -2 * (am1 + ap1 * cosW0);
    a2n = ap1 + am1 * cosW0 - s;
  } else if (kind === "highshelf") {
    const A = Math.pow(10, (spec.gainDb as number) / 40);
    const s = 2 * Math.sqrt(A) * alpha;
    const ap1 = A + 1;
    const am1 = A - 1;
    a0 = ap1 - am1 * cosW0 + s;
    b0 = A * (ap1 + am1 * cosW0 + s);
    b1 = -2 * A * (am1 + ap1 * cosW0);
    b2 = A * (ap1 + am1 * cosW0 - s);
    a1n = 2 * (am1 - ap1 * cosW0);
    a2n = ap1 - am1 * cosW0 - s;
  } else {
    const A = Math.pow(10, (spec.gainDb as number) / 40);
    a0 = 1 + alpha / A;
    b0 = 1 + alpha * A;
    b1 = -2 * cosW0;
    b2 = 1 - alpha * A;
    a1n = -2 * cosW0;
    a2n = 1 - alpha / A;
  }

  const a1 = a1n / a0;
  const a2 = a2n / a0;
  // stability: both poles strictly inside the unit circle (z-plane test, not
  // the analog prototype); refuse rather than ring if this ever fails
  if (!isFin(a1 + a2) || Math.abs(a2) >= 1 || Math.abs(a1) >= 1 + a2) {
    fail("RANGE", `unstable section refused (a1=${a1}, a2=${a2})`);
  }
  return Object.freeze({
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1,
    a2,
  }) as BiquadCoefficients;
}

/**
 * Design helper: RBJ cookbook quality factor for a requested -3 dB bandwidth
 * (in Hz) around cutoffHz. The band is centred geometrically on cutoffHz, so
 * its octave span is BW = (2 / ln2) * asinh(bandwidthHz / (2 * cutoffHz)) and
 * the cookbook relation q = 1 / (2 sinh((ln2 / 2) * BW * w0 / sin w0))
 * collapses to q = 1 / (2 sinh(asinh(bandwidthHz / (2 fc)) * w0 / sin w0)).
 * Exact as a design identity and the exact inverse of biquadBandwidthHz; the
 * realised digital section's -3 dB width matches the request to about 1%
 * while cutoff stays at or below fs/4, and warps wider as the cutoff
 * approaches Nyquist (the bilinear transform pins fc exactly and prewarps
 * only there). Refuses RANGE when the resulting q exceeds the resonance cap.
 */
export function biquadQForBandwidth(bandwidthHz: number, cutoffHz: number, sampleRateHz: number): number {
  if (!isFin(sampleRateHz) || sampleRateHz <= 0) fail("RANGE", "sampleRateHz must be a finite number > 0");
  if (!isFin(cutoffHz) || cutoffHz <= 0) fail("RANGE", "cutoffHz must be a finite number > 0");
  if (cutoffHz >= sampleRateHz / 2) {
    fail("RANGE", `cutoffHz ${cutoffHz} must stay below Nyquist (${sampleRateHz / 2} Hz)`);
  }
  if (!isFin(bandwidthHz) || bandwidthHz <= 0) fail("RANGE", "bandwidthHz must be a finite number > 0");
  const w0 = (2 * Math.PI * cutoffHz) / sampleRateHz;
  const u = Math.asinh(bandwidthHz / (2 * cutoffHz));
  const q = 1 / (2 * Math.sinh(u * (w0 / Math.sin(w0))));
  if (!isFin(q) || !(q > 0)) {
    fail("RANGE", `bandwidthHz ${bandwidthHz} is too wide for a finite positive q (q underflows to 0)`);
  }
  if (q > BIQUAD_LIMITS.maxQ) {
    fail(
      "RANGE",
      `bandwidthHz ${bandwidthHz} at ${cutoffHz} Hz needs q ${q}, above the resonance cap ${BIQUAD_LIMITS.maxQ}`,
    );
  }
  return q;
}

/**
 * Inverse design helper: the -3 dB bandwidth (in Hz, centred geometrically on
 * cutoffHz) described by quality factor q under the same RBJ cookbook
 * convention as biquadQForBandwidth, so
 * biquadBandwidthHz(biquadQForBandwidth(bw, fc, fs), fc, fs) === bw up to
 * floating-point rounding. Same cap and domain refusals as the sections.
 */
export function biquadBandwidthHz(q: number, cutoffHz: number, sampleRateHz: number): number {
  if (!isFin(sampleRateHz) || sampleRateHz <= 0) fail("RANGE", "sampleRateHz must be a finite number > 0");
  if (!isFin(cutoffHz) || cutoffHz <= 0) fail("RANGE", "cutoffHz must be a finite number > 0");
  if (cutoffHz >= sampleRateHz / 2) {
    fail("RANGE", `cutoffHz ${cutoffHz} must stay below Nyquist (${sampleRateHz / 2} Hz)`);
  }
  if (!isFin(q) || q <= 0) fail("RANGE", "q must be a finite number > 0");
  if (q > BIQUAD_LIMITS.maxQ) fail("RANGE", `q ${q} exceeds the resonance cap ${BIQUAD_LIMITS.maxQ}`);
  const w0 = (2 * Math.PI * cutoffHz) / sampleRateHz;
  const u = Math.asinh(1 / (2 * q)) * (Math.sin(w0) / w0);
  const bw = 2 * cutoffHz * Math.sinh(u);
  if (!isFin(bw) || !(bw > 0)) fail("RANGE", "bandwidth underflows to 0 for this q and cutoffHz");
  return bw;
}

/**
 * Shelf design helper: the RBJ cookbook Q-variant resonance q at which the
 * low/high shelf (gainDb) has the same alpha as the cookbook S-variant shelf
 * with slope S = slope. The two cookbook shelf alpha expressions
 *   Q-variant: alpha = sin(w0) / (2Q)
 *   S-variant: alpha = (sin(w0) / 2) * sqrt((A + 1/A) * (1/S - 1) + 2)
 * equate exactly when Q = 1 / sqrt((A + 1/A) * (1/S - 1) + 2), with
 * A = 10^(gainDb/40). Slope 1 gives Q = 1/sqrt2 (Butterworth) for every gain.
 * Same gain bounds and q cap as the sections; refuses RANGE when the
 * radicand is non-positive, q underflows to 0, or q exceeds the cap 32.
 */
export function shelfQForSlope(gainDb: number, slope: number): number {
  if (!isFin(gainDb) || Math.abs(gainDb) > BIQUAD_LIMITS.maxGainDb) {
    fail(
      "RANGE",
      `gainDb must be a finite number within +/-${BIQUAD_LIMITS.maxGainDb} dB`,
    );
  }
  if (!isFin(slope) || slope <= 0) fail("RANGE", "slope must be a finite number > 0");
  const A = Math.pow(10, gainDb / 40);
  const aPlusInv = A + 1 / A;
  const radicand = aPlusInv * (1 / slope - 1) + 2;
  if (!isFin(radicand) || radicand <= 0) {
    fail(
      "RANGE",
      `slope ${slope} at ${gainDb} dB yields a non-positive shelf radicand (${radicand})`,
    );
  }
  const q = 1 / Math.sqrt(radicand);
  if (!isFin(q) || !(q > 0)) {
    fail("RANGE", `slope ${slope} at ${gainDb} dB makes q underflow to 0`);
  }
  if (q > BIQUAD_LIMITS.maxQ) {
    fail(
      "RANGE",
      `slope ${slope} at ${gainDb} dB needs q ${q}, above the resonance cap ${BIQUAD_LIMITS.maxQ}`,
    );
  }
  return q;
}

/**
 * Inverse shelf design helper: the RBJ cookbook S-variant slope described by
 * a Q-variant resonance q at gainDb, so
 * shelfQForSlope(gainDb, shelfSlopeForQ(gainDb, q)) === q up to rounding
 * wherever the forward helper admits the slope. Derived from the same
 * radicand identity: S = 1 / ((1/q^2 - 2) / (A + 1/A) + 1).
 * Refuses RANGE outside |gainDb| <= 36, q in (0, 32], or if the slope
 * underflows to 0.
 */
export function shelfSlopeForQ(gainDb: number, q: number): number {
  if (!isFin(gainDb) || Math.abs(gainDb) > BIQUAD_LIMITS.maxGainDb) {
    fail(
      "RANGE",
      `gainDb must be a finite number within +/-${BIQUAD_LIMITS.maxGainDb} dB`,
    );
  }
  if (!isFin(q) || q <= 0) fail("RANGE", "q must be a finite number > 0");
  if (q > BIQUAD_LIMITS.maxQ) fail("RANGE", `q ${q} exceeds the resonance cap ${BIQUAD_LIMITS.maxQ}`);
  const A = Math.pow(10, gainDb / 40);
  const aPlusInv = A + 1 / A;
  const denominator = (1 / (q * q) - 2) / aPlusInv + 1;
  const slope = 1 / denominator;
  if (!isFin(slope) || !(slope > 0)) {
    fail("RANGE", `q ${q} at ${gainDb} dB makes the slope underflow to 0`);
  }
  return slope;
}

/** Explicit-rate helper: refuses before any work when no finite rate is given. */
const specRate = (spec: BiquadSpec, fn: string): number => {
  const rate = spec.sampleRateHz;
  if (isFin(rate)) return rate;
  return fail("BAD_INPUT", `${fn} requires a finite explicit sampleRateHz`);
};

/** Steady-state magnitude |H(e^jw)| of the exact discrete recursion at freqHz. */
export function biquadGain(freqHz: number, spec: BiquadSpec): number {
  const fs = specRate(spec, "biquadGain");
  const c = biquadCoefficients(spec, fs);
  if (!isFin(freqHz) || freqHz < 0) fail("RANGE", "freqHz must be a finite number >= 0");
  const w = (2 * Math.PI * freqHz) / fs;
  const cw = Math.cos(w);
  const sw = Math.sin(w);
  const c2w = Math.cos(2 * w);
  const s2w = Math.sin(2 * w);
  // hand complex arithmetic: |b0 + b1 e^{-jw} + b2 e^{-2jw}| over
  // |1 + a1 e^{-jw} + a2 e^{-2jw}|
  const numRe = c.b0 + c.b1 * cw + c.b2 * c2w;
  const numIm = -(c.b1 * sw) - c.b2 * s2w;
  const denRe = 1 + c.a1 * cw + c.a2 * c2w;
  const denIm = -(c.a1 * sw) - c.a2 * s2w;
  return Math.hypot(numRe, numIm) / Math.hypot(denRe, denIm);
}

/** Discrete-time response at one frequency: magnitude, phase and group delay. */
export interface BiquadResponse {
  readonly magnitude: number;
  /** Phase of H(e^jw) in radians, in (-pi, pi]. */
  readonly phaseRad: number;
  /** Group delay -d(phase)/dw in samples (positive means output lags input). */
  readonly groupDelaySamples: number;
  /** Group delay in seconds: groupDelaySamples / sampleRateHz. */
  readonly groupDelaySeconds: number;
}

/** Steady-state phase and group delay of the exact recursion at freqHz. */
export function biquadResponse(freqHz: number, spec: BiquadSpec): BiquadResponse {
  const fs = specRate(spec, "biquadResponse");
  const c = biquadCoefficients(spec, fs);
  if (!isFin(freqHz) || freqHz < 0) return fail("RANGE", "freqHz must be a finite number >= 0");
  const w = (2 * Math.PI * freqHz) / fs;
  const cw = Math.cos(w);
  const sw = Math.sin(w);
  const c2w = Math.cos(2 * w);
  const s2w = Math.sin(2 * w);
  // X(w) = c0 + c1 e^{-jw} + c2 e^{-2jw}; dX/dw = -j c1 e^{-jw} - 2j c2 e^{-2jw}
  const poly = (c0: number, c1: number, c2: number) => {
    const xRe = c0 + c1 * cw + c2 * c2w;
    const xIm = -(c1 * sw) - c2 * s2w;
    const dxRe = -c1 * sw - 2 * c2 * s2w;
    const dxIm = -c1 * cw - 2 * c2 * c2w;
    return { xRe, xIm, dxRe, dxIm };
  };
  const num = poly(c.b0, c.b1, c.b2);
  const den = poly(1, c.a1, c.a2);
  const denMag = Math.hypot(den.xRe, den.xIm);
  if (!(denMag > 0)) return fail("RANGE", "denominator vanished at freqHz");
  const nMag = Math.hypot(num.xRe, num.xIm);
  const scale = Math.abs(c.b0) + Math.abs(c.b1) + Math.abs(c.b2);
  if (nMag <= 1e-12 * scale) {
    return fail("RANGE", `phase and group delay undefined: the numerator vanishes at ${freqHz} Hz`);
  }
  // H = N / D; phase = arg(H) normalised to (-pi, pi]
  const hRe = (num.xRe * den.xRe + num.xIm * den.xIm) / (denMag * denMag);
  const hIm = (num.xIm * den.xRe - num.xRe * den.xIm) / (denMag * denMag);
  const rawPhase = Math.atan2(hIm, hRe);
  const phaseRad = rawPhase <= -Math.PI ? Math.PI : rawPhase;
  // d/dw arg H = Im(N'/N - D'/D); group delay = -d(phase)/dw
  const n2 = nMag * nMag;
  const dIm = (num.dxIm * num.xRe - num.dxRe * num.xIm) / n2;
  const d2 = denMag * denMag;
  const eIm = (den.dxIm * den.xRe - den.dxRe * den.xIm) / d2;
  const groupDelaySamples = pos0(-(dIm - eIm));
  return Object.freeze({
    magnitude: nMag / denMag,
    phaseRad,
    groupDelaySamples,
    groupDelaySeconds: groupDelaySamples / fs,
  }) as BiquadResponse;
}

/** Core DF-II-transposed recursion with steady-DC priming (zero-delay). */
const runBiquad = (x: readonly number[], c: BiquadCoefficients): number[] => {
  const { b0, b1, b2, a1, a2 } = c;
  const g0 = (b0 + b1 + b2) / (1 + a1 + a2); // exact DC gain
  const x0 = x[0]!;
  const out = new Array<number>(x.length);
  // steady DC state: y = g0*x0 constant output, s1/s2 the DF2T residue
  let s1 = (g0 - b0) * x0;
  let s2 = (b2 - a2 * g0) * x0;
  for (let k = 0; k < x.length; k++) {
    const xv = x[k]!;
    const y = b0 * xv + s1;
    s1 = b1 * xv - a1 * y + s2;
    s2 = b2 * xv - a2 * y;
    if (!isFin(y) || !isFin(s1) || !isFin(s2)) {
      fail("RANGE", `biquad output overflowed to a non-finite value at sample ${k}: finite inputs are too large for this section`);
    }
    out[k] = pos0(y);
  }
  return out;
};

const validateSamples = (x: unknown): readonly number[] => {
  if (Array.isArray(x) && x.length >= 1) {
    if (x.length > BIQUAD_LIMITS.maxPoints) {
      fail("BAD_COUNT", `samples length ${x.length} exceeds the ${BIQUAD_LIMITS.maxPoints} point ceiling`);
    }
    for (let i = 0; i < x.length; i++) {
      if (!isFin(x[i])) fail("NON_FINITE", `samples[${i}] is not a finite number`);
    }
    return x as readonly number[];
  }
  return fail("EMPTY", "samples must be a non-empty array");
};

/** Filter a bounded finite stream with a resonant two-pole section. */
export function biquadSamples(
  x: readonly number[],
  spec: BiquadSpec & { sampleRateHz: number },
): readonly number[] {
  const samples = validateSamples(x);
  const c = biquadCoefficients(spec, specRate(spec, "biquadSamples"));
  return Object.freeze(runBiquad(samples, c)) as readonly number[];
}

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

/** Uniform-spacing check: the recursion assumes a constant dt grid. Throws. */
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
      fail("BAD_INPUT", "signal grid must be uniformly spaced for biquad filtering");
    }
  }
  return dt;
};

/** Filter only the x channel of a frozen control-signal.v1 record. */
export function biquadControl(signal: ControlSignalV1, spec: BiquadSpec): ControlSignalV1 {
  if (typeof signal !== "object" || signal === null) return fail("BAD_INPUT", "signal must be a control-signal.v1 record");
  const s = signal as unknown as Record<string, unknown>;
  if (s.kind !== "baby.maths.control-signal.v1") {
    return fail("BAD_INPUT", `signal.kind must be "baby.maths.control-signal.v1"`);
  }
  const control = s.control;
  if (!Array.isArray(control)) return fail("BAD_INPUT", "signal.control must be an array");
  if (control.length < 1) return fail("EMPTY", "signal.control must be a non-empty array");
  if (control.length > BIQUAD_LIMITS.maxPoints) {
    return fail("BAD_COUNT", `record length ${control.length} exceeds the ${BIQUAD_LIMITS.maxPoints} point ceiling`);
  }
  controlGridOk(control);
  let gridRate = 1; // a single point carries no rate to derive
  if (control.length >= 2) gridRate = 1 / gridSpacing(control);
  // coefficients follow the actual grid period unless the caller pins an
  // explicit rate (recorded honestly in the method string); a declared
  // wire rate is only carried through to the output header.
  const explicit = spec.sampleRateHz;
  const coeffRate = isFin(explicit) ? (explicit as number) : gridRate;
  const c = biquadCoefficients(spec, coeffRate);
  const declared = s.sampleRateHz;
  const sampleRateHz = isFin(declared) ? (declared as number) : gridRate;
  const g0 = (c.b0 + c.b1 + c.b2) / (1 + c.a1 + c.a2);
  const xs = (control as unknown as readonly { x: number }[]).map((p) => p.x);
  const ys = runBiquad(xs, c);
  const method =
    `biquad ${spec.kind} via RBJ cookbook bilinear transform: w0 = 2*pi*${spec.cutoffHz}/fs, ` +
    `alpha = sin(w0)/(2*Q), y[k] = b0*x[k] + b1*x[k-1] + b2*x[k-2] - a1*y[k-1] - a2*y[k-2] ` +
    `with b0=${c.b0.toPrecision(17)}, b1=${c.b1.toPrecision(17)}, b2=${c.b2.toPrecision(17)}, ` +
    `a1=${c.a1.toPrecision(17)}, a2=${c.a2.toPrecision(17)}; steady-DC priming (zero-delay, ` +
    `DC gain ${g0.toPrecision(17)}); x only filtered, envelope copied unfiltered; approximate double arithmetic`;
  const gainTag = spec.kind === "peaking" || spec.kind === "lowshelf" || spec.kind === "highshelf" ? ` dB${spec.gainDb}` : "";
  const generator = `${(s.generator as string | undefined) ?? "control-signal.v1"} + biquad:${spec.kind}@${spec.cutoffHz}Hz Q${spec.q}${gainTag}`;
  return Object.freeze({
    kind: "baby.maths.control-signal.v1",
    precision: "approximate",
    sampleRateHz,
    generator,
    method,
    control: Object.freeze(
      (control as unknown as readonly { t: number; envelope: number }[]).map((p, i) => ({
        t: p.t,
        x: ys[i]!,
        envelope: p.envelope,
      })),
    ),
  }) as ControlSignalV1;
}
export interface BiquadStepResponse extends StepResponseMetrics {
  readonly kind: BiquadKind;
  readonly cutoffHz: number;
  readonly q: number;
  readonly sampleRateHz: number;
  readonly gainDb?: number;
}

/**
 * Unit-step response characterisation of a biquad section with nonzero DC
 * gain (lowpass2, notch, allpass, peaking, lowshelf, highshelf). The step is
 * applied at sample 1 ([0, 1, 1, ...]) because zero-delay priming holds a
 * step at sample 0 at its steady state. highpass2 and bandpass have DC gain
 * 0 — their unit-step response decays back to zero rather than settling to a
 * plateau — so they refuse RANGE. Final value is the section DC gain
 * biquadGain(0, spec) (1 for lowpass2/notch/allpass/peaking/highshelf, A^2
 * for lowshelf); rise, overshoot and 2% settling follow stepResponseMetrics.
 */
export function biquadStepResponse(
  spec: BiquadSpec & { sampleRateHz: number },
  maxSamples = 512,
): BiquadStepResponse {
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  if (!isFin(spec.sampleRateHz)) fail("BAD_INPUT", "biquadStepResponse requires a finite explicit sampleRateHz");
  biquadCoefficients(spec, spec.sampleRateHz);
  if (spec.kind === "highpass2" || spec.kind === "bandpass") {
    fail("RANGE", `step response is defined only for nonzero DC gain; ${spec.kind} decays back to zero`);
  }
  const window = stepWindow(maxSamples);
  const x = new Array<number>(window).fill(1);
  x[0] = 0;
  const y = biquadSamples(x, spec);
  const dc = biquadGain(0, spec);
  const m = stepResponseMetrics(y, dc, spec.sampleRateHz);
  const rec: Record<string, unknown> = {
    kind: spec.kind,
    cutoffHz: spec.cutoffHz,
    q: spec.q,
    sampleRateHz: spec.sampleRateHz,
    ...m,
  };
  if (spec.gainDb !== undefined) rec.gainDb = spec.gainDb;
  return Object.freeze(rec) as unknown as BiquadStepResponse;
}

/** Frozen one-call time-design summary of a biquad section with nonzero DC gain. */
export interface BiquadTimeDesign {
  readonly kind: BiquadKind;
  readonly cutoffHz: number;
  readonly q: number;
  readonly sampleRateHz: number;
  readonly coefficients: BiquadCoefficients;
  readonly dcGain: number;
  readonly stepResponse: BiquadStepResponse;
  readonly gainDb?: number;
}

/**
 * Frozen time-design summary for a biquad section with nonzero DC gain,
 * composed from shipped helpers with no new filtering arithmetic: the exact
 * normalised coefficients from biquadCoefficients, the DC gain from
 * biquadGain(0, spec) and the unit-step metrics from biquadStepResponse (same
 * explicit finite sampleRateHz requirement, maxSamples window and refusals,
 * including RANGE for zero-DC kinds highpass2 and bandpass). The stepResponse
 * field is itself frozen and its finalValue equals dcGain. Useful as one
 * inspectable record for renderers and lab evidence; deterministic.
 */
export function biquadTimeDesign(
  spec: BiquadSpec & { sampleRateHz: number },
  maxSamples = 512,
): BiquadTimeDesign {
  if (typeof spec !== "object" || spec === null) fail("BAD_INPUT", "spec must be an object");
  if (!isFin(spec.sampleRateHz)) fail("BAD_INPUT", "biquadTimeDesign requires a finite explicit sampleRateHz");
  const stepResponse = biquadStepResponse(spec, maxSamples);
  const coefficients = biquadCoefficients(spec, spec.sampleRateHz);
  const dcGain = biquadGain(0, spec);
  const rec: Record<string, unknown> = {
    kind: spec.kind,
    cutoffHz: spec.cutoffHz,
    q: spec.q,
    sampleRateHz: spec.sampleRateHz,
    coefficients,
    dcGain,
    stepResponse,
  };
  if (spec.gainDb !== undefined) rec.gainDb = spec.gainDb;
  return Object.freeze(rec) as unknown as BiquadTimeDesign;
}
