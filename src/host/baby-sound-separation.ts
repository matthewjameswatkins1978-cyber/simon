/**
 * Simon Baby Sound — in-house non-neural source separation (FRONTIER-001).
 *
 * Harmonic/percussive separation (HPSS) via median-filtered spectrogram
 * masking (Fitzgerald 2010), built on the existing radix-2 FFT. Zero runtime
 * deps, browser+Node pure, deterministic. Host-owned offline processing:
 * never runs inside the Simon interpreter or an audio callback.
 *
 * Method:
 *   1. STFT (Hann window, hop = fftSize/4, COLA-compliant overlap-add).
 *   2. Harmonic-enhanced magnitude: median filter along TIME (horizontal),
 *      smooths out percussive transients, keeps sustained partials.
 *   3. Percussive-enhanced magnitude: median filter along FREQUENCY (vertical),
 *      smooths out tonal peaks, keeps broadband transients.
 *   4. Soft (Wiener-like) masks from the squared enhanced magnitudes.
 *   5. ISTFT overlap-add for harmonic and percussive outputs; residual is
 *      computed in the time domain so H + P + R === input exactly.
 *
 * This is a bounded, inspectable decomposition — not a claim of "understanding"
 * of instruments. Per-frame masks stay available through the mask frames.
 */
import { fftRadix2 } from "./audio-synth.js";
import { BabySoundError } from "../baby/sound/presets.js";

const bad = (code: string, msg: string): never => { throw new BabySoundError(code, msg); };
const isInt = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x);

// ---------------------------------------------------------------------------
// Limits (explicit, bounded)
// ---------------------------------------------------------------------------

export const SEPARATION_LIMITS = Object.freeze({
  minFftSize: 256,
  maxFftSize: 16_384,
  minSamples: 2,               // need at least a few STFT frames
  maxSamples: 9_600_000,       // 200 s at 48 kHz
  maxFrames: 8_192,
  medianFilterMax: 129,        // odd, per-axis median width cap
});

// ---------------------------------------------------------------------------
// Options & result
// ---------------------------------------------------------------------------

export interface HpssOptions {
  /** FFT size, power of two. Default 2048. */
  readonly fftSize?: number;
  /** Hop size in samples; defaults to fftSize/4. Must satisfy COLA grid. */
  readonly hopSize?: number;
  /** Median filter width along time (odd). Default 17. */
  readonly harmonicFilter?: number;
  /** Median filter width along frequency (odd). Default 17. */
  readonly percussiveFilter?: number;
  /** "soft" (Wiener-like masks, default) or "binary" (winner-takes-all). */
  readonly masking?: "soft" | "binary";
}

export interface HpssResult {
  readonly harmonic: Float64Array;
  readonly percussive: Float64Array;
  readonly residual: Float64Array;
  readonly frames: number;
  readonly fftSize: number;
  readonly hopSize: number;
  readonly peak: number;
  readonly reconstructionError: number;
  /** Per-frame harmonic mask energy (diagnostic: mean harmonic share per frame). */
  readonly harmonicSharePerFrame: readonly number[];
  /** Per-frame signal magnitude energy (diagnostic: identifies active frames). */
  readonly frameEnergy: readonly number[];
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function validateOptions(input: ArrayLike<number>, options: HpssOptions): {
  fftSize: number; hopSize: number; hFilter: number; pFilter: number; masking: "soft" | "binary";
} {
  const n = input.length;
  if (!isInt(n) || n < SEPARATION_LIMITS.minSamples || n > SEPARATION_LIMITS.maxSamples) {
    bad("INVALID_SEPARATION_INPUT", `input length must be integer in [${SEPARATION_LIMITS.minSamples}, ${SEPARATION_LIMITS.maxSamples}], got ${n}`);
  }
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(input[i])) bad("INVALID_SEPARATION_INPUT", `input[${i}] is not finite`);
  }
  const fftSize = options.fftSize ?? 2048;
  if (!isInt(fftSize) || fftSize < SEPARATION_LIMITS.minFftSize || fftSize > SEPARATION_LIMITS.maxFftSize || (fftSize & (fftSize - 1)) !== 0) {
    bad("INVALID_FFT_SIZE", `fftSize must be a power of two in [${SEPARATION_LIMITS.minFftSize}, ${SEPARATION_LIMITS.maxFftSize}], got ${fftSize}`);
  }
  const hopSize = options.hopSize ?? fftSize / 4;
  if (!isInt(hopSize) || hopSize <= 0 || hopSize > fftSize) {
    bad("INVALID_HOP_SIZE", `hopSize must be integer in [1, ${fftSize}], got ${hopSize}`);
  }
  const hFilter = options.harmonicFilter ?? 17;
  const pFilter = options.percussiveFilter ?? 17;
  for (const [name, w] of [["harmonicFilter", hFilter], ["percussiveFilter", pFilter]] as const) {
    if (!isInt(w) || w < 1 || w > SEPARATION_LIMITS.medianFilterMax || w % 2 === 0) {
      bad("INVALID_MEDIAN_FILTER", `${name} must be odd integer in [1, ${SEPARATION_LIMITS.medianFilterMax}], got ${w}`);
    }
  }
  const masking = options.masking ?? "soft";
  if (masking !== "soft" && masking !== "binary") bad("INVALID_MASKING", `masking must be "soft" or "binary", got ${String(masking)}`);
  return { fftSize, hopSize, hFilter, pFilter, masking };
}

// ---------------------------------------------------------------------------
// Median helpers (deterministic; boundary = edge replication)
// ---------------------------------------------------------------------------

function medianAt(arr: Float64Array, center: number, half: number, lo: number, hi: number, stride: number, scratch: Float64Array): number {
  let k = 0;
  for (let d = -half; d <= half; d++) {
    let idx = center + d * stride;
    if (idx < lo) idx = lo;
    if (idx > hi) idx = hi;
    scratch[k++] = arr[idx]!;
  }
  const used = scratch.subarray(0, k);
  return medianOf(used);
}

/** Odd-width sliding median at one position using a scratch buffer. */
function medianOf(values: Float64Array): number {
  const tmp = Float64Array.from(values);
  tmp.sort();
  const m = tmp.length >> 1;
  return tmp.length % 2 === 1 ? tmp[m]! : (tmp[m - 1]! + tmp[m]!) / 2;
}

// ---------------------------------------------------------------------------
// STFT / ISTFT (Hann window, weighted overlap-add)
// ---------------------------------------------------------------------------

function hann(n: number): Float64Array {
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
  return w;
}

interface Stft {
  readonly frames: number;
  readonly fftSize: number;
  readonly hopSize: number;
  readonly re: Float64Array[];   // frames[fi] = FFT real part (length fftSize)
  readonly im: Float64Array[];
  readonly win: Float64Array;
}

function stft(input: ArrayLike<number>, fftSize: number, hopSize: number, win: Float64Array): Stft {
  const n = input.length;
  if (n < fftSize) bad("INVALID_SEPARATION_INPUT", `input length ${n} shorter than fftSize ${fftSize}`);
  const frames = Math.floor((n - fftSize) / hopSize) + 1;
  if (frames < 1 || frames > SEPARATION_LIMITS.maxFrames) {
    bad("FRAME_LIMIT", `STFT frame count ${frames} outside [1, ${SEPARATION_LIMITS.maxFrames}]; reduce input length or increase hop`);
  }
  const re: Float64Array[] = [];
  const im: Float64Array[] = [];
  for (let f = 0; f < frames; f++) {
    const r = new Float64Array(fftSize);
    const m = new Float64Array(fftSize);
    const off = f * hopSize;
    for (let i = 0; i < fftSize; i++) r[i] = input[off + i]! * win[i]!;
    fftRadix2(r, m);
    re.push(r);
    im.push(m);
  }
  return { frames, fftSize, hopSize, re, im, win };
}

interface IftftResult {
  readonly out: Float64Array;
  /** Window-sum coverage; positions with wsum <= 1e-12 are structurally
   *  unrecoverable (Hann zero-crossings at the signal edges) and are left 0. */
  readonly wsum: Float64Array;
}

function istft(st: Stft, hopSize: number, outLength: number): IftftResult {
  const { frames, fftSize, win } = st;
  const out = new Float64Array(outLength);
  const wsum = new Float64Array(outLength);
  const tr = new Float64Array(fftSize);
  const ti = new Float64Array(fftSize);
  for (let f = 0; f < frames; f++) {
    tr.set(st.re[f]!);
    ti.set(st.im[f]!);
    ifftInPlace(tr, ti);
    const off = f * hopSize;
    for (let i = 0; i < fftSize; i++) {
      out[off + i]! += tr[i]! * win[i]!;
      wsum[off + i]! += win[i]! * win[i]!;
    }
  }
  // Healthy-coverage normalization. For identity frames (frame = win*x) the
  // division is exact at any coverage, but masked spectra have full-length
  // time support, so dividing by tiny single-frame coverage at the signal
  // edges amplifies them unboundedly. Positions whose window sum is below
  // half the best coverage are treated as unrecovered: stems are 0 there and
  // the time-domain residual absorbs the difference.
  let maxWsum = 0;
  for (let i = 0; i < outLength; i++) maxWsum = Math.max(maxWsum, wsum[i]!);
  const floorW = 0.5 * maxWsum;
  for (let i = 0; i < outLength; i++) {
    out[i] = wsum[i]! >= floorW && wsum[i]! > 1e-12 ? out[i]! / wsum[i]! : 0;
  }
  return { out, wsum };
}

/** In-place inverse FFT via conjugate trick + forward fftRadix2. */
function ifftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 0; i < n; i++) im[i] = -im[i]!;
  fftRadix2(re, im);
  for (let i = 0; i < n; i++) {
    re[i] = re[i]! / n;
    im[i] = -im[i]! / n;
  }
}

// ---------------------------------------------------------------------------
// HPSS core
// ---------------------------------------------------------------------------

export function separateHpss(input: ArrayLike<number>, options: HpssOptions = {}): HpssResult {
  const { fftSize, hopSize, hFilter, pFilter, masking } = validateOptions(input, options);
  const win = hann(fftSize);
  const st = stft(input, fftSize, hopSize, win);
  const { frames } = st;
  const bins = fftSize / 2 + 1;

  // Magnitude spectrogram.
  const mag = new Float64Array(frames * bins);
  for (let f = 0; f < frames; f++) {
    for (let b = 0; b < bins; b++) {
      mag[f * bins + b] = Math.hypot(st.re[f]![b]!, st.im[f]![b]!);
    }
  }

  // Median-filtered enhancements.
  const hEnh = new Float64Array(frames * bins); // along time
  const pEnh = new Float64Array(frames * bins); // along frequency
  const scratch = new Float64Array(Math.max(hFilter, pFilter));
  const hHalf = hFilter >> 1;
  const pHalf = pFilter >> 1;
  for (let b = 0; b < bins; b++) {
    for (let f = 0; f < frames; f++) {
      hEnh[f * bins + b] = medianAt(mag, f * bins + b, hHalf, b, (frames - 1) * bins + b, bins, scratch);
    }
  }
  for (let f = 0; f < frames; f++) {
    const lo = f * bins;
    const hi = f * bins + bins - 1;
    for (let b = 0; b < bins; b++) {
      pEnh[f * bins + b] = medianAt(mag, f * bins + b, pHalf, lo, hi, 1, scratch);
    }
  }

  // Masks.
  const hMask = new Float64Array(frames * bins);
  const pMask = new Float64Array(frames * bins);
  for (let i = 0; i < hMask.length; i++) {
    const h2 = hEnh[i]! * hEnh[i]!;
    const p2 = pEnh[i]! * pEnh[i]!;
    const sum = h2 + p2;
    if (sum <= 1e-20) {
      hMask[i] = 0.5;
      pMask[i] = 0.5;
    } else if (masking === "soft") {
      hMask[i] = h2 / sum;
      pMask[i] = p2 / sum;
    } else {
      hMask[i] = h2 >= p2 ? 1 : 0;
      pMask[i] = h2 >= p2 ? 0 : 1;
    }
  }

  // Masked spectra -> time domain.
  const harmonicSt: Stft = { ...st, re: st.re.map((r) => Float64Array.from(r)), im: st.im.map((m) => Float64Array.from(m)) };
  const percussiveSt: Stft = { ...st, re: st.re.map((r) => Float64Array.from(r)), im: st.im.map((m) => Float64Array.from(m)) };
  for (let f = 0; f < frames; f++) {
    for (let b = 0; b < fftSize; b++) {
      // Conjugate-symmetric masking: mirror bins use the mask of fftSize-b so
      // masked spectra stay conjugate-symmetric (real time-domain output).
      const idx = b < bins ? f * bins + b : f * bins + (fftSize - b);
      harmonicSt.re[f]![b] = st.re[f]![b]! * hMask[idx]!;
      harmonicSt.im[f]![b] = st.im[f]![b]! * hMask[idx]!;
      percussiveSt.re[f]![b] = st.re[f]![b]! * pMask[idx]!;
      percussiveSt.im[f]![b] = st.im[f]![b]! * pMask[idx]!;
    }
  }

  const n = input.length;
  const harmonicI = istft(harmonicSt, hopSize, n);
  const percussiveI = istft(percussiveSt, hopSize, n);
  const harmonic = harmonicI.out;
  const percussive = percussiveI.out;
  const residual = new Float64Array(n);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    residual[i] = input[i]! - harmonic[i]! - percussive[i]!;
    const a = Math.abs(input[i]!);
    if (a > peak) peak = a;
  }

  // Reconstruction accuracy over healthy-coverage positions only (edge
  // positions with degraded window sum are unrecovered and absorbed by the
  // residual, matching the istft zeroing rule).
  let maxWsumRec = 0;
  for (let i = 0; i < n; i++) maxWsumRec = Math.max(maxWsumRec, harmonicI.wsum[i]!);
  let recErr = 0;
  for (let i = 0; i < n; i++) {
    if (harmonicI.wsum[i]! < 0.5 * maxWsumRec) continue;
    const e = Math.abs(harmonic[i]! + percussive[i]! - input[i]!);
    if (e > recErr) recErr = e;
  }

  const harmonicSharePerFrame: number[] = [];
  const frameEnergy: number[] = [];
  for (let f = 0; f < frames; f++) {
    let hm = 0;
    let pm = 0;
    let fe = 0;
    for (let b = 0; b < bins; b++) {
      hm += hMask[f * bins + b]!;
      pm += pMask[f * bins + b]!;
      const m = mag[f * bins + b]!;
      fe += m * m;
    }
    harmonicSharePerFrame.push(hm / (hm + pm));
    frameEnergy.push(fe);
  }

  return {
    harmonic,
    percussive,
    residual,
    frames,
    fftSize,
    hopSize,
    peak,
    reconstructionError: recErr,
    harmonicSharePerFrame,
    frameEnergy,
  };
}
