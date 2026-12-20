/**
 * Offline anti-aliased audio synthesis & PCM16 WAV encoder (Music R6 port).
 *
 * Browser + Node pure (zero node:*, eval, or Function).
 * Excluded from embedded/runtime profiles and never runs inside the Simon interpreter.
 *
 * Cancellation & Execution Model:
 * - Synchronous offline synthesis only; NOT qualified for real-time audio callbacks.
 * - AbortSignal is polled between events and every 4,096 mixed samples; single-threaded
 *   JavaScript execution cannot be preempted mid-loop by asynchronous timers.
 */
import { sha256BytesHex } from "../core/hash.js";

export type SynthErrorCode =
  | "INVALID_CONFIG"
  | "INVALID_TUNING"
  | "INVALID_WAVE"
  | "NON_PERIODIC_FM_RATIO"
  | "INVALID_MODE"
  | "INVALID_SAMPLE_RATE"
  | "INVALID_DURATION"
  | "DURATION_LIMIT"
  | "INVALID_FREQUENCY"
  | "INVALID_TIMING"
  | "INVALID_EVENTS"
  | "EVENT_LIMIT"
  | "POLYPHONY_LIMIT"
  | "INVALID_TABLE_SIZE"
  | "INVALID_FILTER"
  | "INVALID_OVERSAMPLE"
  | "INVALID_LUT"
  | "INVALID_FFT_SIZE"
  | "LUT_INTEGRATION_ERROR"
  | "NON_FINITE_SAMPLE"
  | "WAV_SIZE_LIMIT"
  | "RENDER_MEMORY_LIMIT"
  | "CANCELLED";

export class SynthError extends Error {
  constructor(readonly code: SynthErrorCode, message: string) {
    super(message);
    this.name = "SynthError";
  }
}

export const AUDIO_SYNTH_LIMITS = Object.freeze({
  minSampleRate: 1000,
  maxSampleRate: 192_000,
  defaultSampleRate: 48_000,
  maxSeconds: 30,
  defaultMaxSeconds: 15,
  maxEvents: 2048,
  defaultMaxEvents: 512,
  maxPolyphony: 16,
  defaultMaxPolyphony: 4,
  minTableSize: 64,
  maxTableSize: 65_536,
  defaultTableSize: 4096,
  maxOversample: 8,
  maxTaps: 255,
  defaultMaxWavBytes: 8 * 1024 * 1024,
  defaultMaxWorkBytes: 32 * 1024 * 1024,
  minPdBreak: 0.01,
  maxPdBreak: 0.99,
  maxFmIndex: 32,
  maxFmRatio: 32,
});

export type AudioWaveSpec =
  | { readonly kind: "sine" }
  | { readonly kind: "pd"; readonly break: number }
  | { readonly kind: "fm"; readonly index: number; readonly ratio: number };

export type AudioTuningSpec =
  | "12-edo"
  | "19-edo"
  | "31-edo"
  | { readonly name: string; readonly octaveSteps: number };

export type AudioRenderMode = "adaa2-lut" | "oversample" | "naive";

export interface AudioSynthEventInput {
  readonly id?: string;
  readonly track: string;
  readonly wave: AudioWaveSpec;
  readonly step?: number;
  readonly freq?: number;
  readonly startFrame: number;
  readonly endFrame: number;
  readonly gain?: number;
  readonly attackFrames?: number;
  readonly releaseFrames?: number;
}

export interface AudioSynthConfig {
  readonly mode?: AudioRenderMode;
  readonly tuning: AudioTuningSpec;
  readonly sampleRate: number;
  readonly totalFrames: number;
  readonly tableSize?: number;
  readonly oversample?: number;
  readonly taps?: number;
  readonly cutoffRatio?: number;
  readonly maxPolyphony?: number;
  readonly attackFrames?: number;
  readonly releaseFrames?: number;
  readonly refHz?: number;
}

export interface AudioRenderOptions {
  readonly maxWavBytes?: number;
  readonly maxWorkBytes?: number;
  readonly maxSeconds?: number;
  readonly maxEvents?: number;
  readonly maxPolyphony?: number;
  readonly signal?: AbortSignal;
}

export interface Adaa2Lut {
  readonly wave: AudioWaveSpec;
  readonly key: string;
  readonly tableSize: number;
  readonly mean: number;
  readonly mean1: number;
  /** Zero-mean first antiderivative F1z used as Hermite tangent slopes. */
  readonly F1: Float64Array;
  /** Second antiderivative F2 used for cubic Hermite ADAA2 interpolation. */
  readonly F: Float64Array;
  readonly order: 2;
  readonly bytes: number;
}

export interface AudioRenderStats {
  readonly frames: number;
  readonly peak: number;
  readonly rms: number;
  readonly dc: number;
}

export interface AudioRenderResult {
  readonly samples: Float64Array;
  readonly wav: Uint8Array;
  readonly wavBytes: number;
  readonly sha256: string;
  readonly clippedSamples: number;
  readonly stats: AudioRenderStats;
  readonly mode: AudioRenderMode;
  readonly tuning: { readonly name: string; readonly octaveSteps: number };
  readonly sampleRate: number;
  readonly totalFrames: number;
  readonly events: number;
  readonly polyphonyPeak: number;
  readonly lutCount: number;
  readonly lutBytes: number;
  readonly oversampleBufferBytes: number;
  /** Estimated typed-array and encoded-WAV working bytes (not JS engine heap telemetry). */
  readonly estimatedWorkBytes: number;
}

const isInt = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x);

function assertFinitePositive(name: string, value: unknown, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > max) {
    throw new SynthError("INVALID_CONFIG", `${name} must be finite in (0, ${max}], got ${String(value)}`);
  }
  return value;
}

function assertSafePositiveInt(name: string, value: unknown, min: number, max: number): number {
  if (!isInt(value) || value < min || value > max) {
    throw new SynthError("INVALID_CONFIG", `${name} must be safe integer in [${min}, ${max}], got ${String(value)}`);
  }
  return value;
}

export function normalizeTuning(tuning: AudioTuningSpec): { readonly name: string; readonly octaveSteps: number } {
  if (typeof tuning === "string") {
    const map: Record<string, number> = { "12-edo": 12, "19-edo": 19, "31-edo": 31 };
    const steps = map[tuning];
    if (!steps) throw new SynthError("INVALID_TUNING", `Unknown explicit tuning '${tuning}'`);
    return Object.freeze({ name: tuning, octaveSteps: steps });
  }
  if (tuning && typeof tuning === "object" && typeof tuning.name === "string" && isInt(tuning.octaveSteps) && tuning.octaveSteps > 0) {
    return Object.freeze({ name: tuning.name, octaveSteps: tuning.octaveSteps });
  }
  throw new SynthError("INVALID_TUNING", "Explicit tuning is required");
}

export function stepToHz(step: number, tuning: AudioTuningSpec, refHz = 261.6255653005986): number {
  const t = normalizeTuning(tuning);
  if (!isInt(step)) throw new SynthError("INVALID_FREQUENCY", `step must be a safe integer, got ${String(step)}`);
  if (!Number.isFinite(refHz) || refHz <= 0) {
    throw new SynthError("INVALID_FREQUENCY", "refHz must be finite positive");
  }
  return refHz * Math.pow(2, step / t.octaveSteps);
}

export function normalizeWave(wave: AudioWaveSpec): AudioWaveSpec {
  if (!wave || typeof wave !== "object") {
    throw new SynthError("INVALID_WAVE", "Explicit wave spec object is required");
  }
  if (wave.kind === "sine") return Object.freeze({ kind: "sine" });
  if (wave.kind === "pd") {
    if (
      typeof wave.break !== "number" ||
      !Number.isFinite(wave.break) ||
      wave.break < AUDIO_SYNTH_LIMITS.minPdBreak ||
      wave.break > AUDIO_SYNTH_LIMITS.maxPdBreak
    ) {
      throw new SynthError(
        "INVALID_WAVE",
        `pd wave requires break in [${AUDIO_SYNTH_LIMITS.minPdBreak}, ${AUDIO_SYNTH_LIMITS.maxPdBreak}], got ${String(wave.break)}`
      );
    }
    return Object.freeze({ kind: "pd", break: wave.break });
  }
  if (wave.kind === "fm") {
    if (
      typeof wave.index !== "number" ||
      !Number.isFinite(wave.index) ||
      wave.index < 0 ||
      wave.index > AUDIO_SYNTH_LIMITS.maxFmIndex
    ) {
      throw new SynthError(
        "INVALID_WAVE",
        `fm wave requires finite index in [0, ${AUDIO_SYNTH_LIMITS.maxFmIndex}], got ${String(wave.index)}`
      );
    }
    if (!isInt(wave.ratio) || wave.ratio < 1) {
      throw new SynthError("NON_PERIODIC_FM_RATIO", "fm wave requires integer ratio >= 1 for periodic LUT rendering");
    }
    if (wave.ratio > AUDIO_SYNTH_LIMITS.maxFmRatio) {
      throw new SynthError(
        "INVALID_WAVE",
        `fm wave ratio (${wave.ratio}) exceeds maxFmRatio (${AUDIO_SYNTH_LIMITS.maxFmRatio})`
      );
    }
    return Object.freeze({ kind: "fm", index: wave.index, ratio: wave.ratio });
  }
  throw new SynthError("INVALID_WAVE", `Unsupported wave kind '${String((wave as { kind?: unknown }).kind)}'`);
}

export function waveKey(wave: AudioWaveSpec): string {
  const w = normalizeWave(wave);
  if (w.kind === "sine") return "sine";
  if (w.kind === "pd") return `pd:${w.break}`;
  return `fm:r${w.ratio}:i${w.index}`;
}

export function waveMaxPhaseSlope(wave: AudioWaveSpec): number {
  if (wave.kind === "sine") return 1;
  if (wave.kind === "pd") return Math.max(1 / (2 * wave.break), 1 / (2 * (1 - wave.break)));
  return 1 + wave.ratio * wave.index;
}

export function waveValue(wave: AudioWaveSpec, phase: number): number {
  const u = phase - Math.floor(phase);
  if (wave.kind === "sine") return Math.sin(2 * Math.PI * u);
  if (wave.kind === "pd") {
    const warped = u < wave.break ? u / (2 * wave.break) : 0.5 + (u - wave.break) / (2 * (1 - wave.break));
    const mean = (4 * wave.break - 2) / Math.PI;
    return Math.sin(2 * Math.PI * warped) - mean;
  }
  return Math.sin(2 * Math.PI * u + wave.index * Math.sin(2 * Math.PI * wave.ratio * u));
}

function evalHermiteF2(lut: Adaa2Lut, phase: number): number {
  const K = lut.tableSize;
  const h = 1 / K;
  const u = phase - Math.floor(phase);
  const pos = u * K;
  const i = Math.min(K - 1, Math.floor(pos));
  const t = pos - i;
  const iNext = i + 1 === K ? 0 : i + 1;
  const p0 = lut.F[i]!;
  const p1 = i + 1 === K ? 0 : lut.F[iNext]!;
  const m0 = h * lut.F1[i]!;
  const m1 = h * lut.F1[iNext]!;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * m1;
}

export function buildAdaa2Lut(wave: AudioWaveSpec, tableSize: number = AUDIO_SYNTH_LIMITS.defaultTableSize): Adaa2Lut {
  const w = normalizeWave(wave);
  if (!isInt(tableSize) || tableSize < AUDIO_SYNTH_LIMITS.minTableSize || tableSize > AUDIO_SYNTH_LIMITS.maxTableSize) {
    throw new SynthError(
      "INVALID_TABLE_SIZE",
      `tableSize must be integer in [${AUDIO_SYNTH_LIMITS.minTableSize}, ${AUDIO_SYNTH_LIMITS.maxTableSize}]`
    );
  }
  if (w.kind !== "sine") {
    const minRequired = Math.max(AUDIO_SYNTH_LIMITS.minTableSize, Math.ceil(3.5 * waveMaxPhaseSlope(w)));
    if (tableSize < minRequired) {
      throw new SynthError(
        "INVALID_TABLE_SIZE",
        `tableSize (${tableSize}) is insufficient to resolve wave '${waveKey(w)}' bandwidth (requires >= ${minRequired})`
      );
    }
  }
  const h = 1 / tableSize;
  const f = new Float64Array(tableSize);
  const fMid = new Float64Array(tableSize);
  let mean = 0;
  for (let k = 0; k < tableSize; k++) {
    const a = waveValue(w, k * h);
    const m = waveValue(w, (k + 0.5) * h);
    const b = waveValue(w, (k + 1) * h);
    f[k] = a;
    fMid[k] = m;
    mean += a + 4 * m + b;
  }
  mean /= 6 * tableSize;

  const F1 = new Float64Array(tableSize);
  for (let k = 0; k < tableSize - 1; k++) {
    F1[k + 1] = F1[k]! + (h / 6) * (f[k]! - mean + 4 * (fMid[k]! - mean) + (f[k + 1]! - mean));
  }
  const closure1 = F1[tableSize - 1]! + (h / 6) * (f[tableSize - 1]! - mean + 4 * (fMid[tableSize - 1]! - mean) + (f[0]! - mean));
  if (Math.abs(closure1) > 1e-9) {
    throw new SynthError("LUT_INTEGRATION_ERROR", `First antiderivative closure drift ${closure1}`);
  }

  let mean1 = 0;
  for (let k = 0; k < tableSize; k++) {
    const y0 = F1[k]!;
    const y1 = k + 1 === tableSize ? 0 : F1[k + 1]!;
    const d0 = f[k]! - mean;
    const d1 = (k + 1 === tableSize ? f[0]! : f[k + 1]!) - mean;
    mean1 += (h / 2) * (y0 + y1) + ((h * h) / 12) * (d0 - d1);
  }
  const F1z = new Float64Array(tableSize);
  for (let k = 0; k < tableSize; k++) F1z[k] = F1[k]! - mean1;

  const F2 = new Float64Array(tableSize);
  for (let k = 0; k < tableSize - 1; k++) {
    const y0 = F1z[k]!;
    const y1 = F1z[k + 1]!;
    const d0 = f[k]! - mean;
    const d1 = f[k + 1]! - mean;
    F2[k + 1] = F2[k]! + (h / 2) * (y0 + y1) + ((h * h) / 12) * (d0 - d1);
  }
  const closure2 =
    F2[tableSize - 1]! +
    (h / 2) * (F1z[tableSize - 1]! + F1z[0]!) +
    ((h * h) / 12) * ((f[tableSize - 1]! - mean) - (f[0]! - mean));
  if (Math.abs(closure2) > 1e-9) {
    throw new SynthError("LUT_INTEGRATION_ERROR", `Second antiderivative closure drift ${closure2}`);
  }

  return Object.freeze({
    wave: w,
    key: waveKey(w),
    tableSize,
    mean,
    mean1,
    F1: F1z,
    F: F2,
    order: 2 as const,
    bytes: tableSize * 8 * 2,
  });
}

function validateSampleRate(sampleRate: number): void {
  if (!isInt(sampleRate) || sampleRate < AUDIO_SYNTH_LIMITS.minSampleRate || sampleRate > AUDIO_SYNTH_LIMITS.maxSampleRate) {
    throw new SynthError(
      "INVALID_SAMPLE_RATE",
      `sampleRate must be integer in [${AUDIO_SYNTH_LIMITS.minSampleRate}, ${AUDIO_SYNTH_LIMITS.maxSampleRate}], got ${String(sampleRate)}`
    );
  }
}

function validateFrames(totalFrames: number, sampleRate: number, maxSeconds: number): void {
  if (!isInt(totalFrames) || totalFrames < 1) {
    throw new SynthError("INVALID_DURATION", `totalFrames must be positive integer, got ${String(totalFrames)}`);
  }
  if (totalFrames > sampleRate * maxSeconds) {
    throw new SynthError("DURATION_LIMIT", `totalFrames (${totalFrames}) exceeds maxSeconds (${maxSeconds}s @ ${sampleRate}Hz)`);
  }
}

function validateFreq(freq: number, sampleRate: number): void {
  if (typeof freq !== "number" || !Number.isFinite(freq) || freq <= 0 || freq >= sampleRate / 2) {
    throw new SynthError("INVALID_FREQUENCY", `frequency must be finite in (0, Nyquist=${sampleRate / 2}), got ${String(freq)}`);
  }
}

export function renderNaiveOscillator(
  wave: AudioWaveSpec,
  freq: number,
  sampleRate: number,
  frames: number,
  startPhase = 0
): Float64Array {
  const w = normalizeWave(wave);
  validateSampleRate(sampleRate);
  validateFrames(frames, sampleRate, AUDIO_SYNTH_LIMITS.maxSeconds);
  validateFreq(freq, sampleRate);
  if (typeof startPhase !== "number" || !Number.isFinite(startPhase)) {
    throw new SynthError("INVALID_CONFIG", `startPhase must be finite, got ${String(startPhase)}`);
  }
  const out = new Float64Array(frames);
  const d = freq / sampleRate;
  for (let n = 0; n < frames; n++) out[n] = waveValue(w, startPhase + n * d);
  return out;
}

export function renderAnalyticSineOscillator(
  freq: number,
  sampleRate: number,
  frames: number,
  startPhase = 0
): Float64Array {
  validateSampleRate(sampleRate);
  validateFrames(frames, sampleRate, AUDIO_SYNTH_LIMITS.maxSeconds);
  validateFreq(freq, sampleRate);
  if (typeof startPhase !== "number" || !Number.isFinite(startPhase)) {
    throw new SynthError("INVALID_CONFIG", `startPhase must be finite, got ${String(startPhase)}`);
  }
  const out = new Float64Array(frames);
  const d = freq / sampleRate;
  const twoPi = 2 * Math.PI;
  for (let n = 0; n < frames; n++) {
    out[n] = Math.sin(twoPi * (startPhase + (n - 1) * d));
  }
  return out;
}

export function renderAdaa2LutOscillator(
  lut: Adaa2Lut,
  freq: number,
  sampleRate: number,
  frames: number,
  startPhase = 0
): Float64Array {
  if (!lut || lut.order !== 2 || !(lut.F instanceof Float64Array) || !(lut.F1 instanceof Float64Array)) {
    throw new SynthError("INVALID_LUT", "renderAdaa2LutOscillator requires a cubic-Hermite ADAA2-LUT");
  }
  if (lut.wave.kind === "sine") {
    return renderAnalyticSineOscillator(freq, sampleRate, frames, startPhase);
  }
  validateSampleRate(sampleRate);
  validateFrames(frames, sampleRate, AUDIO_SYNTH_LIMITS.maxSeconds);
  validateFreq(freq, sampleRate);
  if (typeof startPhase !== "number" || !Number.isFinite(startPhase)) {
    throw new SynthError("INVALID_CONFIG", `startPhase must be finite, got ${String(startPhase)}`);
  }

  const out = new Float64Array(frames);
  const d = freq / sampleRate;

  // At small phase increments relative to a table cell (d < 2/K), use waveform-aware
  // composite midpoint quadrature over the normalized triangular ADAA2 kernel.
  if (d < 2 / lut.tableSize) {
    const slope = waveMaxPhaseSlope(lut.wave);
    const halfSteps = Math.min(32, Math.max(2, Math.ceil(16 * slope * d)));
    const totalSteps = 2 * halfSteps;
    for (let n = 0; n < frames; n++) {
      let sum = 0;
      const center = startPhase + (n - 1) * d;
      for (let k = 0; k < totalSteps; k++) {
        const u = (k + 0.5) / halfSteps - 1;
        sum += (1 - Math.abs(u)) * waveValue(lut.wave, center + u * d);
      }
      out[n] = sum / halfSteps;
    }
    return out;
  }

  const f2Prev2 = evalHermiteF2(lut, startPhase - 2 * d);
  let f2Prev1 = evalHermiteF2(lut, startPhase - d);
  let d1Prev = (f2Prev1 - f2Prev2) / d;
  for (let n = 0; n < frames; n++) {
    const f2Cur = evalHermiteF2(lut, startPhase + n * d);
    const d1Cur = (f2Cur - f2Prev1) / d;
    out[n] = (d1Cur - d1Prev) / d;
    d1Prev = d1Cur;
    f2Prev1 = f2Cur;
  }
  return out;
}

function sinc(x: number): number {
  if (Math.abs(x) < 1e-12) return 1;
  const px = Math.PI * x;
  return Math.sin(px) / px;
}

export function designLowpassFir(
  { taps = 63, oversample = 4, cutoffRatio = 0.95 } = {}
): { readonly taps: number; readonly oversample: number; readonly cutoffRatio: number; readonly h: Float64Array; readonly bytes: number } {
  if (!isInt(taps) || taps < 3 || taps % 2 === 0 || taps > AUDIO_SYNTH_LIMITS.maxTaps) {
    throw new SynthError("INVALID_FILTER", `taps must be odd integer in [3, ${AUDIO_SYNTH_LIMITS.maxTaps}]`);
  }
  if (!isInt(oversample) || oversample < 1 || oversample > AUDIO_SYNTH_LIMITS.maxOversample) {
    throw new SynthError("INVALID_OVERSAMPLE", `oversample must be integer in [1, ${AUDIO_SYNTH_LIMITS.maxOversample}]`);
  }
  if (typeof cutoffRatio !== "number" || !Number.isFinite(cutoffRatio) || cutoffRatio <= 0 || cutoffRatio > 1) {
    throw new SynthError("INVALID_FILTER", "cutoffRatio must be finite in (0, 1]");
  }
  const fc = (cutoffRatio * 0.5) / oversample;
  const h = new Float64Array(taps);
  const center = (taps - 1) / 2;
  let sum = 0;
  for (let n = 0; n < taps; n++) {
    const x = n - center;
    const window = 0.42 - 0.5 * Math.cos((2 * Math.PI * n) / (taps - 1)) + 0.08 * Math.cos((4 * Math.PI * n) / (taps - 1));
    h[n] = 2 * fc * sinc(2 * fc * x) * window;
    sum += h[n]!;
  }
  for (let n = 0; n < taps; n++) h[n] = h[n]! / sum;
  return Object.freeze({ taps, oversample, cutoffRatio, h, bytes: taps * 8 });
}

export function renderOversampledOscillator(
  wave: AudioWaveSpec,
  freq: number,
  sampleRate: number,
  frames: number,
  { oversample = 4, taps = 63, cutoffRatio = 0.95 } = {}
): Float64Array {
  const w = normalizeWave(wave);
  validateSampleRate(sampleRate);
  validateFrames(frames, sampleRate, AUDIO_SYNTH_LIMITS.maxSeconds);
  validateFreq(freq, sampleRate);
  const fir = designLowpassFir({ taps, oversample, cutoffRatio });
  const osN = frames * oversample + taps;
  const os = new Float64Array(osN);
  const d = freq / (sampleRate * oversample);
  for (let n = 0; n < osN; n++) os[n] = waveValue(w, n * d);
  const out = new Float64Array(frames);
  for (let m = 0; m < frames; m++) {
    let sum = 0;
    const base = m * oversample;
    for (let k = 0; k < taps; k++) sum += fir.h[k]! * os[base + k]!;
    out[m] = sum;
  }
  return out;
}

export function encodeWavPcm16(
  samples: Float64Array,
  sampleRate: number
): { readonly wav: Uint8Array; readonly wavBytes: number; readonly clippedSamples: number; readonly sha256: string } {
  if (!(samples instanceof Float64Array)) {
    throw new SynthError("INVALID_CONFIG", "encodeWavPcm16 requires a Float64Array");
  }
  validateSampleRate(sampleRate);

  const dataBytes = samples.length * 2;
  const wavBytes = 44 + dataBytes;
  const buf = new ArrayBuffer(wavBytes);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) bytes[offset + i] = str.charCodeAt(i);
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);

  let clippedSamples = 0;
  for (let i = 0; i < samples.length; i++) {
    let s = samples[i]!;
    if (!Number.isFinite(s)) {
      throw new SynthError("NON_FINITE_SAMPLE", `Sample at index ${i} is non-finite (${String(s)})`);
    }
    if (s > 1) {
      s = 1;
      clippedSamples++;
    } else if (s < -1) {
      s = -1;
      clippedSamples++;
    }
    const q = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
    view.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, q)), true);
  }

  const sha256 = sha256BytesHex(bytes);
  return { wav: bytes, wavBytes, clippedSamples, sha256 };
}

export function renderAudioEvents(
  config: AudioSynthConfig,
  events: readonly AudioSynthEventInput[],
  options: AudioRenderOptions = {}
): AudioRenderResult {
  if (options.signal?.aborted) {
    throw new SynthError("CANCELLED", "Audio render cancelled before start");
  }
  if (!config || typeof config !== "object") {
    throw new SynthError("INVALID_CONFIG", "AudioSynthConfig object required");
  }
  if (!options || typeof options !== "object") {
    throw new SynthError("INVALID_CONFIG", "AudioRenderOptions must be an object");
  }

  const maxSeconds = assertFinitePositive(
    "maxSeconds",
    options.maxSeconds !== undefined ? options.maxSeconds : AUDIO_SYNTH_LIMITS.defaultMaxSeconds,
    AUDIO_SYNTH_LIMITS.maxSeconds
  );
  const maxEvents = assertSafePositiveInt(
    "maxEvents",
    options.maxEvents !== undefined ? options.maxEvents : AUDIO_SYNTH_LIMITS.defaultMaxEvents,
    1,
    AUDIO_SYNTH_LIMITS.maxEvents
  );
  const maxWavBytes = assertSafePositiveInt(
    "maxWavBytes",
    options.maxWavBytes !== undefined ? options.maxWavBytes : AUDIO_SYNTH_LIMITS.defaultMaxWavBytes,
    46,
    Number.MAX_SAFE_INTEGER
  );
  const maxWorkBytes = assertSafePositiveInt(
    "maxWorkBytes",
    options.maxWorkBytes !== undefined ? options.maxWorkBytes : AUDIO_SYNTH_LIMITS.defaultMaxWorkBytes,
    1024,
    Number.MAX_SAFE_INTEGER
  );
  const maxPolyLimit = assertSafePositiveInt(
    "maxPolyphony",
    options.maxPolyphony !== undefined
      ? options.maxPolyphony
      : config.maxPolyphony !== undefined
        ? config.maxPolyphony
        : AUDIO_SYNTH_LIMITS.defaultMaxPolyphony,
    1,
    AUDIO_SYNTH_LIMITS.maxPolyphony
  );

  const tuning = normalizeTuning(config.tuning);
  const sampleRate = config.sampleRate;
  validateSampleRate(sampleRate);
  validateFrames(config.totalFrames, sampleRate, maxSeconds);

  const mode: AudioRenderMode = config.mode ?? "adaa2-lut";
  if (mode !== "adaa2-lut" && mode !== "oversample" && mode !== "naive") {
    throw new SynthError("INVALID_MODE", `Unsupported audio render mode '${String(mode)}'`);
  }

  const tableSize = config.tableSize !== undefined ? config.tableSize : AUDIO_SYNTH_LIMITS.defaultTableSize;
  const oversample = config.oversample !== undefined ? config.oversample : 4;
  const taps = config.taps !== undefined ? config.taps : 63;
  const cutoffRatio = config.cutoffRatio !== undefined ? config.cutoffRatio : 0.95;

  if (mode === "adaa2-lut") {
    if (!isInt(tableSize) || tableSize < AUDIO_SYNTH_LIMITS.minTableSize || tableSize > AUDIO_SYNTH_LIMITS.maxTableSize) {
      throw new SynthError("INVALID_TABLE_SIZE", `tableSize must be integer in [${AUDIO_SYNTH_LIMITS.minTableSize}, ${AUDIO_SYNTH_LIMITS.maxTableSize}]`);
    }
  }
  const fir = mode === "oversample" ? designLowpassFir({ taps, oversample, cutoffRatio }) : null;

  if (!Array.isArray(events) || events.length === 0) {
    throw new SynthError("INVALID_EVENTS", "events must be a non-empty array");
  }
  if (events.length > maxEvents) {
    throw new SynthError("EVENT_LIMIT", `events count (${events.length}) exceeds maxEvents (${maxEvents})`);
  }

  const defaultAttack = config.attackFrames !== undefined ? config.attackFrames : 96;
  const defaultRelease = config.releaseFrames !== undefined ? config.releaseFrames : 128;
  if (!isInt(defaultAttack) || defaultAttack < 0 || defaultAttack > config.totalFrames) {
    throw new SynthError("INVALID_CONFIG", `attackFrames must be integer in [0, ${config.totalFrames}]`);
  }
  if (!isInt(defaultRelease) || defaultRelease < 0 || defaultRelease > config.totalFrames) {
    throw new SynthError("INVALID_CONFIG", `releaseFrames must be integer in [0, ${config.totalFrames}]`);
  }
  if (config.refHz !== undefined && (typeof config.refHz !== "number" || !Number.isFinite(config.refHz) || config.refHz <= 0)) {
    throw new SynthError("INVALID_CONFIG", `refHz must be finite positive, got ${String(config.refHz)}`);
  }

  const normalized = events.map((ev, idx) => {
    if (!ev || typeof ev !== "object" || typeof ev.track !== "string" || ev.track.length === 0) {
      throw new SynthError("INVALID_EVENTS", `event ${idx} must specify a non-empty track`);
    }
    const wave = normalizeWave(ev.wave);
    if (!isInt(ev.startFrame) || !isInt(ev.endFrame) || ev.startFrame < 0 || ev.endFrame <= ev.startFrame || ev.endFrame > config.totalFrames) {
      throw new SynthError("INVALID_TIMING", `event ${idx} requires 0 <= startFrame < endFrame <= ${config.totalFrames}`);
    }
    const freq = ev.freq !== undefined ? ev.freq : ev.step !== undefined ? stepToHz(ev.step, tuning, config.refHz) : Number.NaN;
    validateFreq(freq, sampleRate);
    const gain = ev.gain !== undefined ? ev.gain : 0.15;
    if (typeof gain !== "number" || !Number.isFinite(gain) || gain < 0 || gain > 2) {
      throw new SynthError("INVALID_EVENTS", `event ${idx} gain must be finite in [0, 2]`);
    }
    if (ev.attackFrames !== undefined && (!isInt(ev.attackFrames) || ev.attackFrames < 0 || ev.attackFrames > config.totalFrames)) {
      throw new SynthError("INVALID_TIMING", `event ${idx} attackFrames must be safe integer in [0, ${config.totalFrames}]`);
    }
    if (ev.releaseFrames !== undefined && (!isInt(ev.releaseFrames) || ev.releaseFrames < 0 || ev.releaseFrames > config.totalFrames)) {
      throw new SynthError("INVALID_TIMING", `event ${idx} releaseFrames must be safe integer in [0, ${config.totalFrames}]`);
    }
    const dur = ev.endFrame - ev.startFrame;
    const attack = Math.min(ev.attackFrames ?? defaultAttack, dur);
    const release = Math.min(ev.releaseFrames ?? defaultRelease, dur);
    return {
      index: idx,
      wave,
      waveKey: waveKey(wave),
      freq,
      startFrame: ev.startFrame,
      endFrame: ev.endFrame,
      durationFrames: dur,
      gain,
      attackFrames: attack,
      releaseFrames: release,
    };
  });

  // Exact sweep-line polyphony check (end before start at same frame)
  const points: Array<{ frame: number; delta: number; idx: number }> = [];
  for (const ev of normalized) {
    points.push({ frame: ev.startFrame, delta: 1, idx: ev.index });
    points.push({ frame: ev.endFrame, delta: -1, idx: ev.index });
  }
  points.sort((a, b) => a.frame - b.frame || a.delta - b.delta || a.idx - b.idx);
  let active = 0;
  let polyphonyPeak = 0;
  for (const p of points) {
    active += p.delta;
    if (active > polyphonyPeak) polyphonyPeak = active;
  }
  if (polyphonyPeak > maxPolyLimit) {
    throw new SynthError("POLYPHONY_LIMIT", `peak polyphony ${polyphonyPeak} exceeds maxPolyphony ${maxPolyLimit}`);
  }

  // Honest typed-array & encoded-payload preflight before buffer allocation
  const wavBytesEst = 44 + config.totalFrames * 2;
  if (wavBytesEst > maxWavBytes) {
    throw new SynthError("WAV_SIZE_LIMIT", `WAV output size (${wavBytesEst} B) exceeds maxWavBytes (${maxWavBytes} B)`);
  }
  const nonSineWaves = new Set(normalized.filter((e) => e.wave.kind !== "sine").map((e) => e.waveKey));
  // buildAdaa2Lut builds f, fMid, F1, F1z, F2 (peak 5 * K * 8 B) and retains F1z + F2 (2 * K * 8 B)
  const lutBuildBytesEst = mode === "adaa2-lut" && nonSineWaves.size > 0
    ? nonSineWaves.size * tableSize * 8 * 2 + tableSize * 8 * 3
    : 0;
  const firBytesEst = fir ? fir.bytes : 0;
  const maxDurFrames = normalized.reduce((m, e) => Math.max(m, e.durationFrames), 0);
  const oscScratchBytesEst = mode === "oversample" ? (maxDurFrames * oversample + taps) * 8 + maxDurFrames * 8 : maxDurFrames * 8;
  const hashScratchBytes = 352;
  const estimatedWorkBytes =
    config.totalFrames * 8 + wavBytesEst + firBytesEst + lutBuildBytesEst + oscScratchBytesEst + hashScratchBytes;
  if (estimatedWorkBytes > maxWorkBytes) {
    throw new SynthError(
      "RENDER_MEMORY_LIMIT",
      `Estimated working render bytes (${estimatedWorkBytes} B) exceeds maxWorkBytes (${maxWorkBytes} B)`
    );
  }

  // Allocate & render (analytic sine skips LUT construction entirely)
  const mix = new Float64Array(config.totalFrames);
  const luts = new Map<string, Adaa2Lut>();
  if (mode === "adaa2-lut") {
    for (const ev of normalized) {
      if (ev.wave.kind !== "sine" && !luts.has(ev.waveKey)) {
        luts.set(ev.waveKey, buildAdaa2Lut(ev.wave, tableSize));
      }
    }
  }

  let oversampleBufferBytes = 0;
  for (const ev of normalized) {
    if (options.signal?.aborted) {
      throw new SynthError("CANCELLED", "Audio render cancelled during synthesis");
    }
    const frames = ev.durationFrames;
    let osc: Float64Array;
    if (mode === "adaa2-lut") {
      osc =
        ev.wave.kind === "sine"
          ? renderAnalyticSineOscillator(ev.freq, sampleRate, frames)
          : renderAdaa2LutOscillator(luts.get(ev.waveKey)!, ev.freq, sampleRate, frames);
    } else if (mode === "oversample") {
      oversampleBufferBytes += (frames * oversample + taps) * 8;
      osc = renderOversampledOscillator(ev.wave, ev.freq, sampleRate, frames, { oversample, taps, cutoffRatio });
    } else {
      osc = renderNaiveOscillator(ev.wave, ev.freq, sampleRate, frames);
    }
    for (let n = 0; n < frames; n++) {
      if ((n & 4095) === 0 && options.signal?.aborted) {
        throw new SynthError("CANCELLED", "Audio render cancelled during mixing");
      }
      let env = 1;
      if (ev.attackFrames > 0 && n < ev.attackFrames) env *= n / ev.attackFrames;
      const rem = frames - 1 - n;
      if (ev.releaseFrames > 0 && rem < ev.releaseFrames) env *= rem / ev.releaseFrames;
      mix[ev.startFrame + n] = mix[ev.startFrame + n]! + osc[n]! * ev.gain * env;
    }
  }

  let peak = 0;
  let sumSq = 0;
  let sum = 0;
  for (let i = 0; i < mix.length; i++) {
    const v = mix[i]!;
    if (Math.abs(v) > peak) peak = Math.abs(v);
    sumSq += v * v;
    sum += v;
  }

  const encoded = encodeWavPcm16(mix, sampleRate);
  const lutBytes = [...luts.values()].reduce((s, l) => s + l.bytes, 0);
  void fir;

  return Object.freeze({
    samples: mix,
    wav: encoded.wav,
    wavBytes: encoded.wavBytes,
    sha256: encoded.sha256,
    clippedSamples: encoded.clippedSamples,
    stats: Object.freeze({
      frames: mix.length,
      peak,
      rms: Math.sqrt(sumSq / Math.max(1, mix.length)),
      dc: sum / Math.max(1, mix.length),
    }),
    mode,
    tuning,
    sampleRate,
    totalFrames: config.totalFrames,
    events: normalized.length,
    polyphonyPeak,
    lutCount: luts.size,
    lutBytes,
    oversampleBufferBytes,
    estimatedWorkBytes,
  });
}

// --- Spectral Aliasing Oracle (Music R6) ---

export function fftRadix2(re: Float64Array, im: Float64Array): void {
  const N = re.length;
  if (N !== im.length || N < 2 || (N & (N - 1)) !== 0) {
    throw new SynthError("INVALID_FFT_SIZE", "FFT requires equal power-of-two arrays length >= 2");
  }
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]!;
      re[i] = re[j]!;
      re[j] = tr;
      const ti = im[i]!;
      im[i] = im[j]!;
      im[j] = ti;
    }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < N; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let k = 0; k < len / 2; k++) {
        const uRe = re[i + k]!;
        const uIm = im[i + k]!;
        const vRe = re[i + k + len / 2]! * curRe - im[i + k + len / 2]! * curIm;
        const vIm = re[i + k + len / 2]! * curIm + im[i + k + len / 2]! * curRe;
        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + len / 2] = uRe - vRe;
        im[i + k + len / 2] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

export function measureAliasingDft(
  signal: Float64Array,
  sampleRate: number,
  freq: number,
  marginBins = 4
): { readonly aliasDb: number; readonly harmonicPower: number; readonly aliasPower: number } {
  const N = signal.length;
  if (!(signal instanceof Float64Array) || N < 256 || (N & (N - 1)) !== 0) {
    throw new SynthError("INVALID_FFT_SIZE", "measureAliasingDft requires Float64Array power-of-two length >= 256");
  }
  validateFreq(freq, sampleRate);
  const a0 = 0.35875;
  const a1 = 0.48829;
  const a2 = 0.14128;
  const a3 = 0.01168;
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let n = 0; n < N; n++) {
    const t = (2 * Math.PI * n) / (N - 1);
    const win = a0 - a1 * Math.cos(t) + a2 * Math.cos(2 * t) - a3 * Math.cos(3 * t);
    re[n] = signal[n]! * win;
  }
  fftRadix2(re, im);

  const half = N / 2;
  const df = sampleRate / N;
  const mask = new Uint8Array(half + 1);
  const maxHarmonic = Math.floor(sampleRate / 2 / freq);
  for (let k = 1; k <= maxHarmonic; k++) {
    const bin = Math.round((k * freq) / df);
    if (bin < 1 || bin > half) continue;
    for (let b = Math.max(1, bin - marginBins); b <= Math.min(half, bin + marginBins); b++) {
      mask[b] = 1;
    }
  }
  let harmonicPower = 0;
  let aliasPower = 0;
  for (let k = 1; k <= half; k++) {
    const p = re[k]! * re[k]! + im[k]! * im[k]!;
    if (mask[k]) harmonicPower += p;
    else aliasPower += p;
  }
  const aliasDb = 10 * Math.log10(Math.max(aliasPower, 1e-30) / Math.max(harmonicPower, 1e-30));
  return { aliasDb, harmonicPower, aliasPower };
}
