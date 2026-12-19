import { BabySoundError } from "../baby/sound/presets.js";

const tbad = (code: string, msg: string): never => { throw new BabySoundError(code, msg); };
const tisInt = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x);

export interface TransientOptions {
  readonly windowFrames?: number; // RMS window, default 512
  readonly hopFrames?: number; // hop between windows, default 128
  readonly threshold?: number; // flux multiple of mean flux, default 1.5
  readonly minGapFrames?: number; // minimum spacing between onsets, default 2000
  readonly maxTransients?: number; // hard cap on returned onsets, default 256
}

/**
 * Deterministic time-domain transient detection: rectified RMS energy flux
 * plus greedy peak-picking. Returns interior onset sample positions, ascending.
 * Silence (zero flux) yields no onsets. Bounded work: one pass + sort.
 * Known limitation: a steady tone whose period does not align with the window
 * produces periodic window-energy beating and may report onsets; threshold and
 * minGap bound the damage. Frequency-domain confirmation is the Maths FFT lane.
 */
export function detectTransients(data: ArrayLike<number>, opts: TransientOptions = {}): number[] {
  const window = opts.windowFrames ?? 512;
  const hop = opts.hopFrames ?? 128;
  const k = opts.threshold ?? 1.5;
  const gap = opts.minGapFrames ?? 2000;
  const maxT = opts.maxTransients ?? 256;
  if (!tisInt(window) || window < 64 || window > 16384) tbad("INVALID_TRANSIENT", "windowFrames must be integer in [64, 16384]");
  if (!tisInt(hop) || hop < 16 || hop > 4096) tbad("INVALID_TRANSIENT", "hopFrames must be integer in [16, 4096]");
  if (typeof k !== "number" || !Number.isFinite(k) || k <= 0 || k > 100) tbad("INVALID_TRANSIENT", "threshold must be finite in (0, 100]");
  if (!tisInt(gap) || gap < 0 || gap > 48000) tbad("INVALID_TRANSIENT", "minGapFrames must be integer in [0, 48000]");
  if (!tisInt(maxT) || maxT < 1 || maxT > 1024) tbad("INVALID_TRANSIENT", "maxTransients must be integer in [1, 1024]");
  if (!data || typeof data.length !== "number" || data.length < window * 2) tbad("INVALID_TRANSIENT", "input must be at least two windows long");
  const frames: number[] = [];
  for (let s = 0; s + window <= data.length; s += hop) {
    let e = 0;
    for (let i = 0; i < window; i++) {
      const v = data[s + i]!;
      if (!Number.isFinite(v)) tbad("NON_FINITE_SAMPLE", "transient input must be finite");
      e += v * v;
    }
    frames.push(e / window);
  }
  const flux: number[] = frames.map((e, i) => (i === 0 ? 0 : Math.max(0, e - frames[i - 1]!)));
  let mean = 0;
  for (const f of flux) mean += f;
  mean /= Math.max(1, flux.length);
  if (!(mean > 0)) return [];
  // Absolute floor (-60dBFS mean-square): below one 12-bit LSB of energy the
  // flux is float rounding, not music. Sub -60dB program is ignored by design.
  const theta = Math.max(mean * k, 1e-6);
  const peaks: { pos: number; mag: number }[] = [];
  for (let i = 1; i + 1 < flux.length; i++) {
    const f = flux[i]!;
    if (f >= theta && f >= flux[i - 1]! && f > flux[i + 1]!) peaks.push({ pos: i * hop, mag: f });
  }
  peaks.sort((x, y) => y.mag - x.mag);
  const picked: { pos: number; mag: number }[] = [];
  for (const p of peaks) {
    if (picked.length >= maxT) break;
    if (picked.every((q) => Math.abs(q.pos - p.pos) >= gap)) picked.push(p);
  }
  return picked.map((p) => p.pos).sort((x, y) => x - y);
}

/**
 * Build slice boundaries from detected transients: [0, ...onsets, frames],
 * deduplicated and validated for renderSamplerVoices.
 */
export function transientSlices(frames: number, onsets: readonly number[]): { readonly start: number; readonly end: number }[] {
  if (!tisInt(frames) || frames < 1) tbad("INVALID_SLICE", "frames must be a positive safe integer");
  const bounds = [...new Set([0, ...onsets.map((o) => Math.floor(o)), frames])]
    .filter((b) => Number.isSafeInteger(b) && b >= 0 && b <= frames)
    .sort((x, y) => x - y);
  if (bounds.length < 2) tbad("INVALID_SLICE", "transientSlices needs at least two distinct boundaries");
  const out: { readonly start: number; readonly end: number }[] = [];
  for (let i = 0; i + 1 < bounds.length; i++) {
    if (bounds[i + 1]! > bounds[i]!) out.push(Object.freeze({ start: bounds[i]!, end: bounds[i + 1]! }));
  }
  return out;
}
