/**
 * Simon Baby Sound — Artificial Ears spectrum-summary seam (SOUND-002 P4).
 * Pure + browser-safe. Consumes the Sound-facing spectral shape Maths
 * publishes as `baby.maths.spectrum-analysis.v1` (bounded window ≤2048,
 * Hann/boxcar frames, dominant non-DC/non-Nyquist bins with sub-bin Hz,
 * per-frame raw RMS) via structural typing: any report with
 * frames[] { tStart, rms, dominant[] { hz, magnitude } } is accepted, so the
 * real Maths output wires straight in after integration with no Sound-side
 * change. Verified end-to-end 2026-12-19 against baby/maths-001@6d65ce5 analyzeSpectrum:
 * a 51-frame break analysis (window 2048/hop 2048) and all-silent input flow through
 * unchanged (median carrier, decaying envelope, honesty verdict, silent convention).
 * Integration note: callers must stay within the producer 64-frame bound.
 * Until then, tests exercise the seam with documented-shape fixtures.
 * All judgements are labelled estimates; hearing is never claimed.
 */
import { BabySoundError } from "./presets.js";

const bad = (code: string, msg: string): never => { throw new BabySoundError(code, msg); };

/** Minimal structural view of one analysed frame (Maths FrameReport subset). */
export interface SpectrumFrameView {
  readonly tStart: number;
  readonly rms: number;
  readonly dominant: readonly { readonly hz: number; readonly magnitude: number }[];
}

/** Minimal structural view of a spectrum analysis (Maths SpectrumAnalysis subset). */
export interface SpectrumView {
  readonly sampleRateHz: number;
  readonly frames: readonly SpectrumFrameView[];
}

export interface CarrierSummary {
  /** Median top-bin Hz across sounding frames, or 0 when no frame sounds. */
  readonly carrierHz: number;
  /** Median share of the top bin in its frame (0..1), or 0 when silent. */
  readonly carrierShare: number;
  readonly soundingFrames: number;
  readonly silentFrames: number;
  /** RMS trend across sounding frames. */
  readonly envelopeTrend: "decaying" | "swelling" | "steady" | "sparse" | "silent";
  /** |carrier - expected| / expected <= tolerance, when an expected carrier is given. */
  readonly carrierHonest: boolean | null;
}

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function median(xs: readonly number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 === 1 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/**
 * Summarise a spectrum analysis into carrier + envelope judgements.
 * expectedCarrierHz is the tuned fundamental the render was asked for (if
 * known); honesty tolerance defaults to 5%.
 */
export function summarizeSpectrum(
  spectrum: SpectrumView,
  opts: { readonly expectedCarrierHz?: number; readonly tolerance?: number } = {},
): CarrierSummary {
  if (!spectrum || typeof spectrum !== "object") bad("INVALID_SPECTRUM", "spectrum view object required");
  if (!isFin(spectrum.sampleRateHz) || spectrum.sampleRateHz <= 0) bad("INVALID_SPECTRUM", "sampleRateHz must be finite positive");
  if (!Array.isArray(spectrum.frames) || spectrum.frames.length === 0) bad("INVALID_SPECTRUM", "frames must be a non-empty array");
  if (spectrum.frames.length > 64) bad("INVALID_SPECTRUM", "frames exceed the 64-frame bound");
  const tol = opts.tolerance ?? 0.05;
  if (!isFin(tol) || tol <= 0 || tol > 1) bad("INVALID_SPECTRUM", "tolerance must be finite in (0, 1]");
  if (opts.expectedCarrierHz !== undefined && (!isFin(opts.expectedCarrierHz) || opts.expectedCarrierHz <= 0)) {
    bad("INVALID_SPECTRUM", "expectedCarrierHz must be finite positive");
  }
  const carriers: number[] = [];
  const shares: number[] = [];
  const rmsTrack: number[] = [];
  let silent = 0;
  for (const f of spectrum.frames) {
    if (!f || typeof f !== "object" || !isFin(f.rms) || f.rms < 0) bad("INVALID_SPECTRUM", "frame rms must be finite non-negative");
    if (!Array.isArray(f.dominant)) bad("INVALID_SPECTRUM", "frame dominant must be an array");
    if (f.dominant.length === 0 || f.rms === 0) { silent++; continue; }
    const top = f.dominant[0]!;
    if (!isFin(top.hz) || top.hz <= 0 || !isFin(top.magnitude) || top.magnitude < 0) {
      bad("INVALID_SPECTRUM", "dominant bin hz/magnitude must be finite (hz positive)");
    }
    let rest = 0;
    for (const d of f.dominant) {
      if (!isFin(d.magnitude) || d.magnitude < 0) bad("INVALID_SPECTRUM", "dominant magnitudes must be finite non-negative");
      rest += d.magnitude;
    }
    carriers.push(top.hz);
    shares.push(rest > 0 ? top.magnitude / rest : 0);
    rmsTrack.push(f.rms);
  }
  const sounding = spectrum.frames.length - silent;
  if (sounding === 0) {
    return { carrierHz: 0, carrierShare: 0, soundingFrames: 0, silentFrames: silent, envelopeTrend: "silent", carrierHonest: opts.expectedCarrierHz !== undefined ? false : null };
  }
  const carrierHz = median(carriers);
  // RMS trend over sounding frames in time order.
  const ordered = spectrum.frames.filter((f) => f.dominant.length > 0 && f.rms > 0);
  const n = ordered.length;
  let trend: CarrierSummary["envelopeTrend"] = "steady";
  if (n >= 3) {
    const xs = ordered.map((f) => f.tStart);
    const ys = ordered.map((f) => f.rms);
    const mx = ys.reduce((s, v, i) => s + (xs[i]! - xs[0]!), 0) / n;
    const my = ys.reduce((s, v) => s + v, 0) / n;
    let num = 0, den = 0;
    for (let i = 0; i < n; i++) { num += (xs[i]! - xs[0]! - mx) * (ys[i]! - my); den += (xs[i]! - xs[0]! - mx) ** 2; }
    const slopePerSec = den > 0 ? num / den : 0;
    const rel = my > 0 ? slopePerSec / my : 0;
    trend = rel < -0.05 ? "decaying" : rel > 0.05 ? "swelling" : sounding / spectrum.frames.length < 0.5 ? "sparse" : "steady";
    if (sounding / spectrum.frames.length < 0.5 && (trend === "steady")) trend = "sparse";
  } else if (sounding / spectrum.frames.length < 0.5) {
    trend = "sparse";
  }
  const carrierHonest = opts.expectedCarrierHz === undefined
    ? null
    : carrierHz > 0 && Math.abs(carrierHz - opts.expectedCarrierHz) / opts.expectedCarrierHz <= tol;
  return {
    carrierHz, carrierShare: median(shares), soundingFrames: sounding, silentFrames: silent,
    envelopeTrend: trend, carrierHonest,
  };
}
