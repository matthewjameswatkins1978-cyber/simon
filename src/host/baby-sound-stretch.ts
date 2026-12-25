/**
 * Simon Baby Sound — WSOLA time stretch (FRONTIER-001).
 *
 * Waveform-Similarity Overlap-Add: the existing OLA stretch
 * (`timeStretchSamples` in baby-sound-sampler.ts) stays as the explicit
 * texture/fast mode. WSOLA adds transient-aware alignment: for each output
 * frame it searches a small tolerance window for the input offset whose
 * overlap region best matches the natural continuation of the previous
 * output frame (cross-correlation argmax, stable tie-break to the smallest
 * offset). This reduces transient smearing and phasey doubling that plain
 * fixed-hop OLA produces on percussive material.
 *
 * Deterministic, bounded, zero deps, browser+Node pure. Host-owned offline
 * processing: never runs inside the Simon interpreter or an audio callback.
 */
import { BabySoundError } from "../baby/sound/presets.js";

const bad = (code: string, msg: string): never => { throw new BabySoundError(code, msg); };
const isInt = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x);

export const WSOLA_LIMITS = Object.freeze({
  minFactor: 0.25,
  maxFactor: 4,
  minWindow: 128,
  maxWindow: 8192,
  maxInputSamples: 9_600_000, // 200 s at 48 kHz
  maxOutputSamples: 38_400_000,
});

export interface WsolaOptions {
  /** Frame size in samples, power of two recommended. Default 2048. */
  readonly window?: number;
  /** Search tolerance in samples (max offset from the ideal grid). Default window/8. */
  readonly tolerance?: number;
}

export interface WsolaResult {
  readonly samples: Float64Array;
  readonly window: number;
  readonly tolerance: number;
  /** Mean absolute alignment offset chosen by the search (diagnostic). */
  readonly meanAlignmentOffset: number;
}

function hann(n: number): Float64Array {
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
  return w;
}

/**
 * WSOLA stretch. factor > 1 = longer/slower (pitch preserved); factor < 1 =
 * shorter/faster. Deterministic.
 */
export function wsolaStretch(input: ArrayLike<number>, factor: number, options: WsolaOptions = {}): WsolaResult {
  const n = input.length;
  if (!isInt(n) || n < 1 || n > WSOLA_LIMITS.maxInputSamples) {
    bad("INVALID_WSOLA_INPUT", `input length must be integer in [1, ${WSOLA_LIMITS.maxInputSamples}], got ${n}`);
  }
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(input[i])) bad("INVALID_WSOLA_INPUT", `input[${i}] is not finite`);
  }
  if (typeof factor !== "number" || !Number.isFinite(factor) || factor < WSOLA_LIMITS.minFactor || factor > WSOLA_LIMITS.maxFactor) {
    bad("INVALID_STRETCH", `factor must be finite in [${WSOLA_LIMITS.minFactor}, ${WSOLA_LIMITS.maxFactor}], got ${factor}`);
  }
  const win = options.window ?? 2048;
  if (!isInt(win) || win < WSOLA_LIMITS.minWindow || win > WSOLA_LIMITS.maxWindow || (win & (win - 1)) !== 0) {
    bad("INVALID_WSOLA_WINDOW", `window must be a power of two in [${WSOLA_LIMITS.minWindow}, ${WSOLA_LIMITS.maxWindow}], got ${win}`);
  }
  const tolerance = options.tolerance ?? Math.floor(win / 8);
  if (!isInt(tolerance) || tolerance < 0 || tolerance >= win / 4) {
    bad("INVALID_WSOLA_TOLERANCE", `tolerance must be integer in [0, ${win / 4 - 1}], got ${tolerance}`);
  }

  // Analysis hop fixed at win/4; synthesis hop scales with the factor.
  const analysisHop = win / 4;
  const synthesisHop = Math.max(1, Math.round(analysisHop * factor));
  const outLen = Math.max(1, Math.ceil(n * (synthesisHop / analysisHop)));
  if (outLen > WSOLA_LIMITS.maxOutputSamples) {
    bad("WSOLA_OUTPUT_LIMIT", `output ${outLen} samples exceeds limit ${WSOLA_LIMITS.maxOutputSamples}`);
  }
  const w = hann(win);
  const overlap = win - synthesisHop; // samples of each frame that overlap the previous one
  const out = new Float64Array(outLen + win);
  const norm = new Float64Array(outLen + win);

  let inputPos = 0;    // nominal analysis position on the input grid
  let outPos = 0;      // synthesis position in the output
  let alignmentSum = 0;
  let alignmentCount = 0;

  // First frame: no previous context, place directly (partial window if the
  // input is shorter than one window).
  {
    const start = Math.min(inputPos, Math.max(0, n - 1));
    const avail = Math.min(win, n - start);
    for (let i = 0; i < avail; i++) {
      const s = input[start + i] ?? 0;
      out[outPos + i] = out[outPos + i]! + s * w[i]!;
      norm[outPos + i] = norm[outPos + i]! + w[i]!;
    }
    outPos += synthesisHop;
    inputPos += analysisHop;
  }

  while (inputPos < n && outPos < outLen) {
    // Natural continuation: the tail of the previously placed output frame
    // that overlaps this one (output[outPos .. outPos + overlap - 1] holds
    // the wrapped tail of the previous frame only where it was written).
    // WSOLA similarity: find offset d in [-tolerance, tolerance] maximizing
    // cross-correlation between input[inputPos + d .. +overlap) and the
    // previous frame's source tail input[prevStart + synthesisHop .. +overlap).
    let bestOffset = 0;
    // At factor 1 there is no time-scale change to negotiate: skip the search
    // so the output is the exact weighted-OLA identity. Otherwise the search
    // requires the full overlap to be available in the input; near the end of
    // the signal, if too little context remains, place on the ideal grid
    // (offset 0) instead of comparing a truncated, bias-prone window.
    const tailStart = inputPos - analysisHop + synthesisHop;
    const fullOverlapAvailable = n - Math.max(inputPos, tailStart) >= overlap;
    if (factor !== 1 && overlap > 0 && tolerance > 0 && fullOverlapAvailable) {
      const compareLen = overlap;
      {
        let bestCorr = -Infinity;
        const corrAt = (d: number): number => {
          const cand = inputPos + d;
          if (cand < 0 || cand + compareLen > n) return -Infinity;
          let corr = 0;
          for (let i = 0; i < compareLen; i++) {
            corr += (input[tailStart + i] ?? 0) * (input[cand + i] ?? 0);
          }
          return corr;
        };
        // Scan by increasing |d| (0, +1, -1, +2, -2, ...) with strict
        // improvement only: ties resolve to the smallest |offset|, which keeps
        // periodic signals (where correlation ties at period multiples) on the
        // ideal grid instead of drifting by whole periods.
        bestCorr = corrAt(0);
        for (let t = 1; t <= tolerance; t++) {
          const cp = corrAt(t);
          if (cp > bestCorr) { bestCorr = cp; bestOffset = t; }
          const cm = corrAt(-t);
          if (cm > bestCorr) { bestCorr = cm; bestOffset = -t; }
        }
      }
    }

    // Partial windows at the input tail: read only what exists instead of
    // clamping back and duplicating the final window.
    let start = inputPos + bestOffset;
    if (start < 0) start = 0;
    if (start > n - 1) start = n - 1;
    const avail = Math.min(win, n - start);
    for (let i = 0; i < avail; i++) {
      const s = input[start + i] ?? 0;
      out[outPos + i] = out[outPos + i]! + s * w[i]!;
      norm[outPos + i] = norm[outPos + i]! + w[i]!;
    }
    alignmentSum += Math.abs(bestOffset);
    alignmentCount++;
    outPos += synthesisHop;
    inputPos += analysisHop;
  }

  const samples = new Float64Array(outLen);
  for (let i = 0; i < outLen; i++) {
    samples[i] = norm[i]! > 1e-12 ? out[i]! / norm[i]! : 0;
  }
  return {
    samples,
    window: win,
    tolerance,
    meanAlignmentOffset: alignmentCount > 0 ? alignmentSum / alignmentCount : 0,
  };
}
