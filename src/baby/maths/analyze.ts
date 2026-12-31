// SIMON-BABY-MATHS-002 batch 2: bounded offline spectral analysis for
// rendered audio-like sample arrays (Sound-facing, per the Stage C audit).
//
// The tool answers a practical question in one call: "which carriers
// dominate this rendered clip, and how does its envelope sit?" — a bounded
// window (<= 2048 points) hops across the samples, each frame is Hann (or
// boxcar) windowed and passed through the existing bounded radix-2 FFT
// (signal.fftReal), and the dominant non-DC / non-Nyquist bins are reported
// with parabolic sub-bin interpolation and per-frame RMS.
//
// Honesty rules, stated up front rather than silently applied:
//   - magnitudes are normalised so a bin-centred sinusoid of amplitude A
//     reads about A; between-bin attenuation is real and unclaimed;
//   - dominance is relative within one analysed frame only;
//   - behaviour outside the analysed windows is unclaimed;
//   - silent frames (all-zero magnitudes) report an empty dominant list
//     rather than a fabricated argmax.
//
// Everything is bounded: window <= 2048, frames <= 64, input depth capped;
// identical inputs replay bit-for-bit. Refusals carry explicit codes.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no
// eval, no Function, no dynamic code generation. Frozen JSON-serialisable
// outputs.

import { DataBoundaryError } from "../../core/data.js";
import { fftReal, isRealSamples, type RealSamples } from "./signal.js";

export const ANALYSIS_LIMITS = Object.freeze({
  /** Maximum analysable window (audit commitment for Sound-facing FFT). */
  maxWindow: 2048,
  /** Smallest analysable window (fewer bins would be meaningless). */
  minWindow: 8,
  /** Maximum frames per analysis (bounds compute + result size). */
  maxFrames: 64,
  /** Maximum dominant bins reported per frame. */
  maxTopK: 4,
  /** Maximum input samples accepted per call (bounds memory). */
  maxSamples: 1048576,
});

export const ANALYSIS_WINDOW_SHAPES: readonly string[] = Object.freeze(["hann", "boxcar"]);

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

/** One dominant spectral component of a frame. */
export interface DominantBin {
  /** Centre estimate in Hz (parabolic sub-bin interpolation applied). */
  readonly hz: number;
  /** Windowed single-sided magnitude, normalised to sinusoid amplitudes. */
  readonly magnitude: number;
  /** Integer FFT bin index the estimate was derived from. */
  readonly binIndex: number;
}

/** One analysed analysis-window of the stream. */
export interface FrameReport {
  /** Start time of the frame in seconds. */
  readonly tStart: number;
  /** RMS of the RAW (unwindowed) frame: identifies silence honestly. */
  readonly rms: number;
  /** Dominant bins, strongest first; empty when the frame is silent. */
  readonly dominant: readonly DominantBin[];
}

/** Frozen baby.maths.spectrum-analysis.v1 record. */
export interface SpectrumAnalysis {
  readonly kind: "baby.maths.spectrum-analysis.v1";
  readonly precision: "approximate";
  readonly sampleRateHz: number;
  readonly window: { readonly size: number; readonly shape: "hann" | "boxcar"; readonly hop: number };
  readonly frames: readonly FrameReport[];
  readonly method: string;
  readonly note: string;
}

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Periodic Hann window (window[0] = 0, sum = n/2). */
const hann = (n: number): number[] => {
  const out = new Array<number>(n);
  const twoPi = 2 * Math.PI;
  for (let i = 0; i < n; i++) out[i] = 0.5 * (1 - Math.cos((twoPi * i) / n));
  return out;
};

const boxcar = (n: number): number[] => new Array<number>(n).fill(1);

const largestPo2Fitting = (len: number): number => {
  let w = 1;
  while (w * 2 <= len && w * 2 <= 1024) w *= 2;
  return w;
};

export interface AnalyzeSpectrumOptions {
  /** Samples per second of the rendered stream; must be > 0. */
  readonly sampleRateHz: number;
  /** Power-of-two window size in [8, 2048]; default: largest fit, capped at 1024. */
  readonly windowSize?: number;
  /** "hann" (default) or "boxcar". */
  readonly windowShape?: "hann" | "boxcar";
  /** Frame hop in samples, in [1, windowSize]; default windowSize / 2. */
  readonly hop?: number;
  /** Dominant bins per frame, in [1, 4]; default 2. */
  readonly topK?: number;
}

/**
 * Bounded offline spectral analysis of a rendered sample array. The window
 * hops across `samples` starting at index 0; each frame is windowed, run
 * through `fftReal`, and reduced to RMS plus the top-K non-DC/non-Nyquist
 * bins (strongest first, sub-bin interpolation, zero-magnitude bins never
 * claimed). Claims are bounded to the analysed windows — nothing outside
 * them, and no between-bin behaviour, is implied.
 */
export function analyzeSpectrum(samples: RealSamples, opts: AnalyzeSpectrumOptions): SpectrumAnalysis {
  if (!isRealSamples(samples)) fail("BAD_INPUT", "Expected number[], Float32Array or Float64Array");
  const nRaw = samples.length;
  if (nRaw < 2) fail("BAD_INPUT", "samples must contain at least 2 values");
  if (nRaw > ANALYSIS_LIMITS.maxSamples) {
    fail("SIZE_LIMIT", `samples length ${nRaw} > ${ANALYSIS_LIMITS.maxSamples}; analyse a shorter render`);
  }
  for (let i = 0; i < nRaw; i++) {
    if (!isFin(samples[i])) fail("NON_FINITE", `samples[${i}] is not finite`);
  }
  const sr = opts.sampleRateHz;
  if (!isFin(sr) || sr <= 0) fail("RANGE", "sampleRateHz must be a finite number > 0");

  const shape = opts.windowShape ?? "hann";
  if (!ANALYSIS_WINDOW_SHAPES.includes(shape)) {
    fail("BAD_WINDOW", `windowShape must be one of ${ANALYSIS_WINDOW_SHAPES.join(", ")}`);
  }
  const windowSize = opts.windowSize ?? largestPo2Fitting(nRaw);
  if (!isFin(windowSize) || !Number.isInteger(windowSize)) fail("RANGE", "windowSize must be an integer");
  if (windowSize < ANALYSIS_LIMITS.minWindow || windowSize > ANALYSIS_LIMITS.maxWindow) {
    fail("RANGE", `windowSize must be in [${ANALYSIS_LIMITS.minWindow}, ${ANALYSIS_LIMITS.maxWindow}]`);
  }
  if ((windowSize & (windowSize - 1)) !== 0) {
    fail("NOT_POWER_OF_TWO", `windowSize must be a power of two, got ${windowSize}`);
  }
  if (nRaw < windowSize) {
    fail("BAD_COUNT", `samples length ${nRaw} is shorter than the ${windowSize}-point window`);
  }
  const hop = opts.hop ?? windowSize / 2;
  if (!isFin(hop) || !Number.isInteger(hop) || hop < 1 || hop > windowSize) {
    fail("RANGE", `hop must be an integer in [1, ${windowSize}]`);
  }
  const topK = opts.topK ?? 2;
  if (!isFin(topK) || !Number.isInteger(topK) || topK < 1 || topK > ANALYSIS_LIMITS.maxTopK) {
    fail("RANGE", `topK must be an integer in [1, ${ANALYSIS_LIMITS.maxTopK}]`);
  }
  const frameCount = Math.floor((nRaw - windowSize) / hop) + 1;
  if (frameCount > ANALYSIS_LIMITS.maxFrames) {
    fail(
      "SIZE_LIMIT",
      `needs ${frameCount} frames > ${ANALYSIS_LIMITS.maxFrames}; increase hop, shrink the window, or analyse a shorter render`
    );
  }

  const weights = shape === "hann" ? hann(windowSize) : boxcar(windowSize);
  const sumW = weights.reduce((a, v) => a + v, 0);
  const halfN = windowSize / 2;
  const binHz = sr / windowSize;

  const frames: FrameReport[] = [];
  const windowed = new Array<number>(windowSize);
  for (let f = 0; f < frameCount; f++) {
    const start = f * hop;
    let acc = 0;
    for (let i = 0; i < windowSize; i++) {
      const v = samples[start + i] as number;
      acc += v * v;
      windowed[i] = v * weights[i]!;
    }
    const rms = Math.sqrt(acc / windowSize);
    const bins = fftReal(windowed);
    // Single-sided magnitudes for k = 0..n/2 inclusive; m = 2*|X_k|/sum(w)
    // reads a bin-centred sinusoid of amplitude A as A. Dominance claims are
    // LOCAL MAXIMA among the interior bins 1..n/2-1 only: Hann windowing
    // spreads every true component onto its two neighbouring bins at half
    // and quarter amplitude, and reporting those windowing shoulders as
    // "dominant carriers" would be dishonest. DC and the Nyquist bin are
    // never claimed themselves; windowed DC leaking into bin 1 is real
    // signal content and is reported as such.
    const mags = new Array<number>(halfN + 1);
    for (let k = 0; k <= halfN; k++) {
      mags[k] = (2 * Math.hypot(bins[k]!.re, bins[k]!.im)) / sumW;
    }
    const aboveFloor = (m: number): boolean => m > 1e-12; // ~4 orders above FFT roundoff
    const isLocalMax = (k: number): boolean =>
      mags[k]! >= mags[k - 1]! && mags[k]! >= mags[k + 1]!;
    const candidates: DominantBin[] = [];
    for (let k = 1; k < halfN; k++) {
      if (aboveFloor(mags[k]!) && isLocalMax(k)) {
        candidates.push(Object.freeze({ hz: k * binHz, magnitude: mags[k]!, binIndex: k }));
      }
    }
    let dominant: readonly DominantBin[];
    if (candidates.length === 0) {
      dominant = Object.freeze([]); // silent frame: no fabricated argmax
    } else {
      candidates.sort((a, b) => (a.magnitude !== b.magnitude ? b.magnitude - a.magnitude : a.hz - b.hz));
      dominant = Object.freeze(candidates.slice(0, topK).map(intoHzEstimate(mags, binHz, halfN)));
    }
    frames.push(Object.freeze({ tStart: start / sr, rms, dominant }));
  }

  return Object.freeze({
    kind: "baby.maths.spectrum-analysis.v1",
    precision: "approximate",
    sampleRateHz: sr,
    window: Object.freeze({ size: windowSize, shape, hop }),
    frames: Object.freeze(frames),
    method:
      `${windowSize}-point ${shape} windows hopping ${hop} samples through fftReal; magnitudes normalised 2*|X_k|/sum(w) so a bin-centred sinusoid of amplitude A reads about A; dominant = top-${topK} non-DC non-Nyquist local magnitude maxima, strongest first, parabolic sub-bin interpolation (windowing shoulders are not claimed as carriers); rms is the raw unwindowed frame RMS; magnitudes at or below 1e-12 are treated as numerical noise and never claimed as dominant`,
    note:
      "honesty: dominance is relative within one analysed frame; between-bin attenuation and behaviour outside the analysed windows are unclaimed; silent frames report no dominant bins",
  });
}

/** Parabolic sub-bin refinement around a peak bin, using neighbour magnitudes. */
const intoHzEstimate = (
  mags: readonly number[],
  binHz: number,
  halfN: number
): (b: DominantBin) => DominantBin => {
  const mag = (k: number): number => mags[k]!;
  return (b: DominantBin): DominantBin => {
    let hz = b.hz;
    const k = b.binIndex;
    if (k > 1 && k < halfN - 1) {
      const lm = mag(k - 1);
      const cm = mag(k);
      const rm = mag(k + 1);
      const denom = lm - 2 * cm + rm;
      if (Number.isFinite(denom) && denom !== 0) {
        const delta = 0.5 * (lm - rm) / denom;
        if (Number.isFinite(delta) && Math.abs(delta) <= 0.5) hz = (k + delta) * binHz;
      }
    }
    return Object.freeze({ hz, magnitude: b.magnitude, binIndex: k });
  };
};
