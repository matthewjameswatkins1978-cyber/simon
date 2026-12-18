// SIMON-MUSIC-006 research prototype: efficient high-quality synthesis.
// Original MIT-compatible research code. Pure JS (no production imports,
// no interpreter/eval in the rendering loop).
//
// Core idea: arbitrary periodic phase waveforms (Casio CZ phase distortion,
// Chowning FM with integer ratio, sine) are generated through an antiderivative
// lookup table (ADAA-LUT, after Gabrielli & Squartini DAFx 2025 and the ADAA
// line of work), compared with naive sampling and 4x oversampling + FIR.

export class SynthError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "SynthError";
    this.code = code;
  }
}

export const SYNTH_LIMITS = Object.freeze({
  maxTableSize: 65536,
  minTableSize: 64,
  maxSeconds: 30,
  maxEvents: 2048,
  maxOversample: 8,
  maxTaps: 255,
});

const isInt = (x) => Number.isSafeInteger(x);
const mod = (a, n) => ((a % n) + n) % n;

function normalizeTuning(tuning) {
  if (typeof tuning === "string") {
    const map = { "12-edo": 12, "19-edo": 19, "31-edo": 31 };
    if (!(tuning in map)) throw new SynthError("INVALID_TUNING", `Unknown explicit tuning '${tuning}'`);
    return Object.freeze({ name: tuning, octaveSteps: map[tuning] });
  }
  if (
    tuning &&
    typeof tuning === "object" &&
    typeof tuning.name === "string" &&
    isInt(tuning.octaveSteps) &&
    tuning.octaveSteps > 0
  ) {
    return Object.freeze({ name: tuning.name, octaveSteps: tuning.octaveSteps });
  }
  throw new SynthError("INVALID_TUNING", "Explicit tuning is required");
}

export function stepToHz(step, tuning, refHz = 261.6255653005986) {
  const t = normalizeTuning(tuning);
  if (!isInt(step)) throw new SynthError("INVALID_INTEGER", `step must be safe integer, got ${step}`);
  if (!Number.isFinite(refHz) || refHz <= 0) {
    throw new SynthError("INVALID_ARGUMENT", "refHz must be finite positive");
  }
  return refHz * Math.pow(2, step / t.octaveSteps);
}

export function normalizeWave(wave) {
  if (!wave || typeof wave !== "object") {
    throw new SynthError("INVALID_WAVE", "Explicit wave spec object is required");
  }
  if (wave.kind === "sine") return Object.freeze({ kind: "sine" });
  if (wave.kind === "pd") {
    if (!Number.isFinite(wave.break) || wave.break <= 0 || wave.break >= 1) {
      throw new SynthError("INVALID_WAVE", "pd wave requires break in (0,1)");
    }
    return Object.freeze({ kind: "pd", break: wave.break });
  }
  if (wave.kind === "fm") {
    if (!Number.isFinite(wave.index) || wave.index < 0) {
      throw new SynthError("INVALID_WAVE", "fm wave requires finite non-negative index");
    }
    if (!isInt(wave.ratio) || wave.ratio < 1) {
      throw new SynthError("NON_PERIODIC_FM_RATIO", "fm wave requires integer ratio >= 1 for periodic LUT rendering");
    }
    return Object.freeze({ kind: "fm", index: wave.index, ratio: wave.ratio });
  }
  throw new SynthError("INVALID_WAVE", `Unsupported wave kind '${wave.kind}'`);
}

export function waveKey(wave) {
  const w = normalizeWave(wave);
  if (w.kind === "sine") return "sine";
  if (w.kind === "pd") return `pd:${w.break}`;
  return `fm:r${w.ratio}:i${w.index}`;
}

export function waveValue(wave, phase) {
  const w = normalizeWave(wave);
  const u = phase - Math.floor(phase);
  if (w.kind === "sine") return Math.sin(2 * Math.PI * u);
  if (w.kind === "pd") {
    const warped = u < w.break ? u / (2 * w.break) : 0.5 + (u - w.break) / (2 * (1 - w.break));
    // PD with break != 0.5 has a non-zero mean (2(4b-2)/(2*pi) = (4b-2)/pi);
    // remove it so the oscillator is DC-free and matches a periodic antiderivative.
    const mean = (4 * w.break - 2) / Math.PI;
    return Math.sin(2 * Math.PI * warped) - mean;
  }
  return Math.sin(2 * Math.PI * u + w.index * Math.sin(2 * Math.PI * w.ratio * u));
}

// Build a periodic antiderivative lookup table F[k] = integral_0^{k/K} f du.
// The mean is removed first so F(1) = F(0) = 0 and the table is continuous
// across cycle wraps.
export function buildAdaaLut(wave, tableSize = 2048) {
  const w = normalizeWave(wave);
  if (!isInt(tableSize) || tableSize < SYNTH_LIMITS.minTableSize || tableSize > SYNTH_LIMITS.maxTableSize) {
    throw new SynthError(
      "INVALID_TABLE_SIZE",
      `tableSize must be an integer in [${SYNTH_LIMITS.minTableSize},${SYNTH_LIMITS.maxTableSize}]`,
    );
  }
  const samples = new Float64Array(tableSize);
  let mean = 0;
  for (let k = 0; k < tableSize; k++) {
    const val = waveValue(w, k / tableSize);
    samples[k] = val;
    mean += val;
  }
  mean /= tableSize;
  const F = new Float64Array(tableSize);
  F[0] = 0;
  for (let k = 1; k < tableSize; k++) {
    const prev = samples[k - 1] - mean;
    const cur = samples[k] - mean;
    F[k] = F[k - 1] + 0.5 * (prev + cur) / tableSize;
  }
  const closure = F[tableSize - 1] + 0.5 * ((samples[tableSize - 1] - mean) + (samples[0] - mean)) / tableSize;
  if (Math.abs(closure) > 1e-9) {
    throw new SynthError("LUT_INTEGRATION_ERROR", `Periodic antiderivative closure drift ${closure}`);
  }
  return Object.freeze({
    wave: w,
    key: waveKey(w),
    tableSize,
    mean,
    F,
    bytes: tableSize * 8,
  });
}

export function evalAdaaLut(lut, phase) {
  const K = lut.tableSize;
  const u = phase - Math.floor(phase);
  const pos = u * K;
  const i = Math.min(K - 1, Math.floor(pos));
  const frac = pos - i;
  const a = lut.F[i];
  const b = i + 1 === K ? 0 : lut.F[i + 1];
  return a + frac * (b - a);
}

// Second-order ADAA-LUT: integrate a mean-adjusted first antiderivative to a
// periodic second antiderivative F2, then apply the two-sample divided
// difference (ADAA2). One F2 lookup per sample; same table memory footprint.
export function buildAdaa2Lut(wave, tableSize = 2048) {
  const w = normalizeWave(wave);
  if (!isInt(tableSize) || tableSize < SYNTH_LIMITS.minTableSize || tableSize > SYNTH_LIMITS.maxTableSize) {
    throw new SynthError(
      "INVALID_TABLE_SIZE",
      `tableSize must be an integer in [${SYNTH_LIMITS.minTableSize},${SYNTH_LIMITS.maxTableSize}]`,
    );
  }
  const samples = new Float64Array(tableSize);
  let mean = 0;
  for (let k = 0; k < tableSize; k++) {
    const val = waveValue(w, k / tableSize);
    samples[k] = val;
    mean += val;
  }
  mean /= tableSize;
  const F1 = new Float64Array(tableSize);
  for (let k = 1; k < tableSize; k++) {
    const prev = samples[k - 1] - mean;
    const cur = samples[k] - mean;
    F1[k] = F1[k - 1] + 0.5 * (prev + cur) / tableSize;
  }
  const closure1 = F1[tableSize - 1] + 0.5 * ((samples[tableSize - 1] - mean) + (samples[0] - mean)) / tableSize;
  if (Math.abs(closure1) > 1e-9) {
    throw new SynthError("LUT_INTEGRATION_ERROR", `First antiderivative closure drift ${closure1}`);
  }
  let mean1 = 0;
  for (let k = 0; k < tableSize; k++) mean1 += F1[k];
  mean1 /= tableSize;
  const F2 = new Float64Array(tableSize);
  for (let k = 1; k < tableSize; k++) {
    const prev = F1[k - 1] - mean1;
    const cur = F1[k] - mean1;
    F2[k] = F2[k - 1] + 0.5 * (prev + cur) / tableSize;
  }
  const closure2 = F2[tableSize - 1] + 0.5 * ((F1[tableSize - 1] - mean1) + (F1[0] - mean1)) / tableSize;
  if (Math.abs(closure2) > 1e-9) {
    throw new SynthError("LUT_INTEGRATION_ERROR", `Second antiderivative closure drift ${closure2}`);
  }
  return Object.freeze({
    wave: w,
    key: waveKey(w),
    tableSize,
    mean,
    mean1,
    F: F2,
    order: 2,
    bytes: tableSize * 8,
  });
}

function validateRate(sampleRate, seconds, frames) {
  if (!isInt(sampleRate) || sampleRate < 1000 || sampleRate > 384000) {
    throw new SynthError("INVALID_SAMPLE_RATE", `sampleRate must be integer in [1000,384000], got ${sampleRate}`);
  }
  if (frames !== undefined) {
    if (!isInt(frames) || frames < 1) throw new SynthError("INVALID_FRAMES", `frames must be positive integer, got ${frames}`);
    if (frames > sampleRate * SYNTH_LIMITS.maxSeconds) {
      throw new SynthError("DURATION_LIMIT", `frames exceed ${SYNTH_LIMITS.maxSeconds}s bound`);
    }
    return frames;
  }
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > SYNTH_LIMITS.maxSeconds) {
    throw new SynthError("INVALID_DURATION", `seconds must be in (0,${SYNTH_LIMITS.maxSeconds}]`);
  }
  return Math.round(seconds * sampleRate);
}

function validateFreq(freq, sampleRate) {
  if (!Number.isFinite(freq) || freq <= 0 || freq >= sampleRate / 2) {
    throw new SynthError("INVALID_FREQUENCY", `frequency must be finite in (0, Nyquist=${sampleRate / 2}), got ${freq}`);
  }
}

export function renderNaiveOscillator(wave, freq, sampleRate, frames, startPhase = 0) {
  const w = normalizeWave(wave);
  const nFrames = validateRate(sampleRate, undefined, frames);
  validateFreq(freq, sampleRate);
  const out = new Float64Array(nFrames);
  const d = freq / sampleRate;
  for (let n = 0; n < nFrames; n++) out[n] = waveValue(w, startPhase + n * d);
  return out;
}

export function renderAdaa2LutOscillator(lut, freq, sampleRate, frames, startPhase = 0) {
  if (!lut || lut.order !== 2 || !(lut.F instanceof Float64Array)) {
    throw new SynthError("INVALID_LUT", "renderAdaa2LutOscillator requires an ADAA2-LUT");
  }
  const nFrames = validateRate(sampleRate, undefined, frames);
  validateFreq(freq, sampleRate);
  const out = new Float64Array(nFrames);
  const d = freq / sampleRate;
  if (Math.abs(d) < 1e-12) {
    for (let n = 0; n < nFrames; n++) out[n] = waveValue(lut.wave, startPhase + n * d - d);
    return out;
  }
  let xPrev2 = startPhase - 2 * d;
  let xPrev1 = startPhase - d;
  let f2Prev2 = evalAdaaLut(lut, xPrev2);
  let f2Prev1 = evalAdaaLut(lut, xPrev1);
  let d1Prev = (f2Prev1 - f2Prev2) / d;
  for (let n = 0; n < nFrames; n++) {
    const xCur = startPhase + n * d;
    const f2Cur = evalAdaaLut(lut, xCur);
    const d1Cur = (f2Cur - f2Prev1) / d;
    out[n] = (d1Cur - d1Prev) / d;
    d1Prev = d1Cur;
    f2Prev1 = f2Cur;
    f2Prev2 = f2Prev1;
    xPrev2 = xPrev1;
    xPrev1 = xCur;
  }
  return out;
}

export function renderAdaaLutOscillator(lut, freq, sampleRate, frames, startPhase = 0) {
  if (!lut || !(lut.F instanceof Float64Array)) {
    throw new SynthError("INVALID_LUT", "renderAdaaLutOscillator requires a built ADAA-LUT");
  }
  const nFrames = validateRate(sampleRate, undefined, frames);
  validateFreq(freq, sampleRate);
  const out = new Float64Array(nFrames);
  const d = freq / sampleRate;
  let prevPhase = startPhase - d;
  let prevF = evalAdaaLut(lut, prevPhase);
  for (let n = 0; n < nFrames; n++) {
    const phase = startPhase + n * d;
    const curF = evalAdaaLut(lut, phase);
    if (Math.abs(d) < 1e-12) {
      out[n] = waveValue(lut.wave, phase - d / 2);
    } else {
      out[n] = (curF - prevF) / d;
    }
    prevPhase = phase;
    prevF = curF;
  }
  return out;
}

function sinc(x) {
  if (Math.abs(x) < 1e-12) return 1;
  const px = Math.PI * x;
  return Math.sin(px) / px;
}

export function designLowpassFir({ taps = 63, oversample = 4, cutoffRatio = 0.95 } = {}) {
  if (!isInt(taps) || taps < 3 || taps % 2 === 0 || taps > SYNTH_LIMITS.maxTaps) {
    throw new SynthError("INVALID_FILTER", `taps must be odd integer in [3,${SYNTH_LIMITS.maxTaps}]`);
  }
  if (!isInt(oversample) || oversample < 1 || oversample > SYNTH_LIMITS.maxOversample) {
    throw new SynthError("INVALID_OVERSAMPLE", `oversample must be integer in [1,${SYNTH_LIMITS.maxOversample}]`);
  }
  if (!Number.isFinite(cutoffRatio) || cutoffRatio <= 0 || cutoffRatio > 1) {
    throw new SynthError("INVALID_FILTER", "cutoffRatio must be in (0,1]");
  }
  const fc = (cutoffRatio * 0.5) / oversample; // cycles per oversampled sample
  const h = new Float64Array(taps);
  const center = (taps - 1) / 2;
  let sum = 0;
  for (let n = 0; n < taps; n++) {
    const x = n - center;
    const window = 0.42 - 0.5 * Math.cos((2 * Math.PI * n) / (taps - 1)) + 0.08 * Math.cos((4 * Math.PI * n) / (taps - 1));
    h[n] = 2 * fc * sinc(2 * fc * x) * window;
    sum += h[n];
  }
  for (let n = 0; n < taps; n++) h[n] /= sum;
  return Object.freeze({ taps, oversample, cutoffRatio, h, bytes: taps * 8 });
}

export function renderOversampledOscillator(
  wave,
  freq,
  sampleRate,
  frames,
  { oversample = 4, taps = 63, cutoffRatio = 0.95 } = {},
) {
  const w = normalizeWave(wave);
  const nFrames = validateRate(sampleRate, undefined, frames);
  validateFreq(freq, sampleRate);
  const fir = designLowpassFir({ taps, oversample, cutoffRatio });
  const osN = nFrames * oversample + taps;
  const os = new Float64Array(osN);
  const d = freq / (sampleRate * oversample);
  for (let n = 0; n < osN; n++) os[n] = waveValue(w, n * d);
  const out = new Float64Array(nFrames);
  for (let m = 0; m < nFrames; m++) {
    let sum = 0;
    const base = m * oversample;
    for (let k = 0; k < taps; k++) sum += fir.h[k] * os[base + k];
    out[m] = sum;
  }
  return out;
}

export function renderOscillator(
  wave,
  freq,
  sampleRate,
  frames,
  { mode = "naive", tableSize = 2048, oversample = 4, taps = 63, cutoffRatio = 0.95, lut } = {},
) {
  if (mode === "naive") return renderNaiveOscillator(wave, freq, sampleRate, frames);
  if (mode === "adaa-lut") {
    const built = lut ?? buildAdaaLut(wave, tableSize);
    return renderAdaaLutOscillator(built, freq, sampleRate, frames);
  }
  if (mode === "adaa2-lut") {
    const built = lut ?? buildAdaa2Lut(wave, tableSize);
    return renderAdaa2LutOscillator(built, freq, sampleRate, frames);
  }
  if (mode === "oversample") {
    return renderOversampledOscillator(wave, freq, sampleRate, frames, { oversample, taps, cutoffRatio });
  }
  throw new SynthError("INVALID_MODE", `Unknown oscillator mode '${mode}'`);
}

// In-place iterative radix-2 FFT (power-of-two lengths only).
export function fft(re, im) {
  const N = re.length;
  if (N !== im.length || N < 2 || (N & (N - 1)) !== 0) {
    throw new SynthError("INVALID_FFT_SIZE", "FFT requires equal power-of-two arrays length >= 2");
  }
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const ang = -2 * Math.PI / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < N; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let k = 0; k < len / 2; k++) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + len / 2] * curRe - im[i + k + len / 2] * curIm;
        const vIm = re[i + k + len / 2] * curIm + im[i + k + len / 2] * curRe;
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
  return { re, im };
}

// Measure alias-to-signal ratio using a 4-term Blackman-Harris window and
// harmonic-bin masking. Positive frequencies up to Nyquist are classified as
// harmonic when within `marginBins` of k*freq; all other bins are alias energy.
export function measureAliasing(signal, sampleRate, freq, { marginBins = 4 } = {}) {
  const N = signal.length;
  if (!(signal instanceof Float64Array) || N < 256 || (N & (N - 1)) !== 0) {
    throw new SynthError("INVALID_FFT_SIZE", "measureAliasing requires Float64Array power-of-two length >= 256");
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
    re[n] = signal[n] * win;
  }
  fft(re, im);
  const half = N / 2;
  const df = sampleRate / N;
  const mask = new Uint8Array(half + 1);
  const maxHarmonic = Math.floor((sampleRate / 2) / freq);
  for (let k = 1; k <= maxHarmonic; k++) {
    const bin = Math.round((k * freq) / df);
    if (bin < 1 || bin > half) continue;
    const lo = Math.max(1, bin - marginBins);
    const hi = Math.min(half, bin + marginBins);
    for (let b = lo; b <= hi; b++) mask[b] = 1;
  }
  let totalPower = 0;
  let harmonicPower = 0;
  let aliasPower = 0;
  for (let k = 1; k <= half; k++) {
    const p = re[k] * re[k] + im[k] * im[k];
    totalPower += p;
    if (mask[k]) harmonicPower += p;
    else aliasPower += p;
  }
  const aliasDb = 10 * Math.log10(Math.max(aliasPower, 1e-30) / Math.max(harmonicPower, 1e-30));
  return {
    aliasDb,
    aliasPower,
    harmonicPower,
    totalPower,
    aliasFraction: totalPower > 0 ? aliasPower / totalPower : 0,
    harmonicBinsMasked: mask.reduce((a, b) => a + b, 0),
    n: N,
    sampleRate,
    freq,
    marginBins,
  };
}

export function signalStats(signal) {
  let peak = 0;
  let sumSq = 0;
  let sum = 0;
  for (let i = 0; i < signal.length; i++) {
    const v = signal[i];
    if (Math.abs(v) > peak) peak = Math.abs(v);
    sumSq += v * v;
    sum += v;
  }
  return {
    frames: signal.length,
    peak,
    rms: Math.sqrt(sumSq / Math.max(1, signal.length)),
    dc: sum / Math.max(1, signal.length),
  };
}

function prepareEvents(synthConfig, events) {
  if (!synthConfig || typeof synthConfig !== "object") {
    throw new SynthError("INVALID_CONFIG", "synthConfig object required");
  }
  const tuning = normalizeTuning(synthConfig.tuning);
  const sampleRate = synthConfig.sampleRate;
  const mode = synthConfig.mode;
  if (!["naive", "adaa-lut", "adaa2-lut", "oversample"].includes(mode)) {
    throw new SynthError("INVALID_MODE", "synthConfig.mode must be naive|adaa-lut|adaa2-lut|oversample");
  }
  const tableSize = synthConfig.tableSize ?? 2048;
  if (mode === "adaa-lut") buildAdaaLut({ kind: "sine" }, tableSize); // validate size early
  const oversample = synthConfig.oversample ?? 4;
  const taps = synthConfig.taps ?? 63;
  const cutoffRatio = synthConfig.cutoffRatio ?? 0.95;
  if (mode === "oversample") designLowpassFir({ taps, oversample, cutoffRatio });
  if (!Array.isArray(events) || events.length === 0 || events.length > SYNTH_LIMITS.maxEvents) {
    throw new SynthError("INVALID_EVENTS", `events must be an array of 1..${SYNTH_LIMITS.maxEvents}`);
  }
  const maxPolyphony = synthConfig.maxPolyphony ?? 4;
  if (!isInt(maxPolyphony) || maxPolyphony < 1 || maxPolyphony > 16) {
    throw new SynthError("INVALID_CONFIG", "maxPolyphony must be integer in [1,16]");
  }
  const totalFrames = synthConfig.totalFrames;
  if (!isInt(totalFrames) || totalFrames < 1) {
    throw new SynthError("INVALID_CONFIG", "totalFrames positive integer required");
  }
  const defaultAttackFrames = synthConfig.attackFrames ?? 96;
  const defaultReleaseFrames = synthConfig.releaseFrames ?? 128;
  if (!isInt(defaultAttackFrames) || defaultAttackFrames < 0 || !isInt(defaultReleaseFrames) || defaultReleaseFrames < 0) {
    throw new SynthError("INVALID_CONFIG", "attackFrames/releaseFrames must be non-negative integers");
  }
  const normalized = events.map((ev, idx) => {
    if (!ev || typeof ev !== "object") throw new SynthError("INVALID_EVENTS", `event ${idx} must be object`);
    if (typeof ev.track !== "string" || ev.track.length === 0) {
      throw new SynthError("INVALID_EVENTS", `event ${idx} requires track string`);
    }
    const wave = normalizeWave(ev.wave);
    const startFrame = ev.startFrame;
    const endFrame = ev.endFrame;
    if (!isInt(startFrame) || !isInt(endFrame) || startFrame < 0 || endFrame <= startFrame || endFrame > totalFrames) {
      throw new SynthError("INVALID_TIMING", `event ${idx} requires 0 <= startFrame < endFrame <= totalFrames`);
    }
    let freq;
    if (ev.freq !== undefined) {
      freq = ev.freq;
    } else if (ev.step !== undefined) {
      freq = stepToHz(ev.step, tuning, synthConfig.refHz);
    } else {
      throw new SynthError("INVALID_EVENTS", `event ${idx} requires freq or step`);
    }
    validateFreq(freq, sampleRate);
    const gain = ev.gain ?? 0.15;
    if (!Number.isFinite(gain) || gain < 0) throw new SynthError("INVALID_EVENTS", `event ${idx} gain invalid`);
    const attackFrames = ev.attackFrames ?? defaultAttackFrames;
    const releaseFrames = ev.releaseFrames ?? defaultReleaseFrames;
    if (!isInt(attackFrames) || attackFrames < 0 || !isInt(releaseFrames) || releaseFrames < 0) {
      throw new SynthError("INVALID_EVENTS", `event ${idx} attack/release invalid`);
    }
    return Object.freeze({
      index: idx,
      id: typeof ev.id === "string" ? ev.id : `${ev.track}_${idx}`,
      track: ev.track,
      wave,
      waveKey: waveKey(wave),
      step: ev.step,
      freq,
      startFrame,
      endFrame,
      durationFrames: endFrame - startFrame,
      gain,
      attackFrames: Math.min(attackFrames, endFrame - startFrame),
      releaseFrames: Math.min(releaseFrames, endFrame - startFrame),
    });
  });
  // Sweep-line polyphony check; deterministic tie order: end before start at same frame.
  const points = [];
  normalized.forEach((ev, idx) => {
    points.push({ frame: ev.startFrame, delta: 1, idx });
    points.push({ frame: ev.endFrame, delta: -1, idx });
  });
  points.sort((a, b) => a.frame - b.frame || a.delta - b.delta || a.idx - b.idx);
  let active = 0;
  let peak = 0;
  for (const p of points) {
    active += p.delta;
    if (active > peak) peak = active;
    if (active < 0) throw new SynthError("INTERNAL_POLYPHONY", "negative active voice count");
  }
  if (peak > maxPolyphony) {
    throw new SynthError("POLYPHONY_LIMIT", `peak polyphony ${peak} exceeds maxPolyphony ${maxPolyphony}`);
  }
  return {
    tuning,
    sampleRate,
    mode,
    tableSize,
    oversample,
    taps,
    cutoffRatio,
    totalFrames,
    events: Object.freeze(normalized),
    polyphonyPeak: peak,
    maxPolyphony,
    defaultAttackFrames,
    defaultReleaseFrames,
  };
}

export function renderEvents(synthConfig, events) {
  const prep = prepareEvents(synthConfig, events);
  const { tuning, sampleRate, mode, totalFrames } = prep;
  validateRate(sampleRate, undefined, totalFrames);
  const mix = new Float64Array(totalFrames);
  const luts = new Map();
  if (mode === "adaa-lut" || mode === "adaa2-lut") {
    for (const ev of prep.events) {
      const key = `${ev.waveKey}@${prep.tableSize}`;
      if (!luts.has(key)) luts.set(key, mode === "adaa-lut" ? buildAdaaLut(ev.wave, prep.tableSize) : buildAdaa2Lut(ev.wave, prep.tableSize));
    }
  }
  const fir = mode === "oversample"
    ? designLowpassFir({ taps: prep.taps, oversample: prep.oversample, cutoffRatio: prep.cutoffRatio })
    : null;
  let opsEstimate = 0;
  for (const ev of prep.events) {
    const frames = ev.durationFrames;
    let osc;
    if (mode === "naive") {
      osc = renderNaiveOscillator(ev.wave, ev.freq, sampleRate, frames);
      opsEstimate += frames * 2;
    } else if (mode === "adaa-lut") {
      const lut = luts.get(`${ev.waveKey}@${prep.tableSize}`);
      osc = renderAdaaLutOscillator(lut, ev.freq, sampleRate, frames);
      opsEstimate += frames * 6;
    } else if (mode === "adaa2-lut") {
      const lut = luts.get(`${ev.waveKey}@${prep.tableSize}`);
      osc = renderAdaa2LutOscillator(lut, ev.freq, sampleRate, frames);
      opsEstimate += frames * 8;
    } else {
      osc = renderOversampledOscillator(ev.wave, ev.freq, sampleRate, frames, {
        oversample: prep.oversample,
        taps: prep.taps,
        cutoffRatio: prep.cutoffRatio,
      });
      opsEstimate += frames * (prep.oversample * 2 + prep.taps);
    }
    const end = ev.startFrame + frames;
    for (let n = 0; n < frames; n++) {
      let env = 1;
      if (ev.attackFrames > 0 && n < ev.attackFrames) env *= n / ev.attackFrames;
      const rem = frames - 1 - n;
      if (ev.releaseFrames > 0 && rem < ev.releaseFrames) env *= rem / ev.releaseFrames;
      mix[ev.startFrame + n] += osc[n] * ev.gain * env;
    }
  }
  const stats = signalStats(mix);
  const lutBytes = mode === "adaa-lut" || mode === "adaa2-lut" ? [...luts.values()].reduce((s, l) => s + l.bytes, 0) : 0;
  const firBytes = fir ? fir.bytes : 0;
  const oversampleBufferBytes = mode === "oversample" ? prep.events.reduce((s, ev) => s + ev.durationFrames * prep.oversample + prep.taps, 0) * 8 : 0;
  return Object.freeze({
    samples: mix,
    stats,
    render: Object.freeze({
      mode,
      tuning,
      sampleRate,
      totalFrames,
      events: prep.events.length,
      tracks: [...new Set(prep.events.map((e) => e.track))].sort(),
      polyphonyPeak: prep.polyphonyPeak,
      maxPolyphony: prep.maxPolyphony,
      tableSize: mode === "adaa-lut" || mode === "adaa2-lut" ? prep.tableSize : undefined,
      oversample: mode === "oversample" ? prep.oversample : undefined,
      taps: mode === "oversample" ? prep.taps : undefined,
      lutCount: luts.size,
      lutBytes,
      firBytes,
      oversampleBufferBytes,
      opsEstimate,
      eventTrace: prep.events.map((e) => ({
        id: e.id,
        track: e.track,
        wave: e.waveKey,
        step: e.step,
        freq: e.freq,
        startFrame: e.startFrame,
        endFrame: e.endFrame,
        durationFrames: e.durationFrames,
        gain: e.gain,
      })),
    }),
  });
}

export function createGlass78Pattern({ sampleRate = 48000, tempoBpm = 120 } = {}) {
  if (!isInt(sampleRate) || sampleRate < 1000) throw new SynthError("INVALID_SAMPLE_RATE", "valid sampleRate required");
  if (!Number.isFinite(tempoBpm) || tempoBpm <= 0) throw new SynthError("INVALID_TEMPO", "positive tempoBpm required");
  const beatFrames = Math.round((sampleRate * 60) / tempoBpm);
  if (beatFrames <= 0) throw new SynthError("INVALID_TEMPO", "tempo too fast for sampleRate");
  const eighth = beatFrames / 2;
  const totalBeats = 8;
  const totalFrames = beatFrames * totalBeats;
  const events = [];
  const tracks = [
    { id: "glass_pulse_pd", wave: { kind: "pd", break: 0.25 }, gain: 0.16, voice: "pd_break_0.25" },
    { id: "glass_arp_fm", wave: { kind: "fm", index: 1.6, ratio: 3 }, gain: 0.12, voice: "fm_ratio_3_index_1.6" },
    { id: "glass_bass_pd", wave: { kind: "pd", break: 0.4 }, gain: 0.2, voice: "pd_break_0.4" },
    { id: "glass_bells_fm", wave: { kind: "fm", index: 1.2, ratio: 2 }, gain: 0.1, voice: "fm_ratio_2_index_1.2" },
  ];
  const add = (trackIdx, step, startFrame, endFrame, idx) => {
    const t = tracks[trackIdx];
    events.push({
      id: `${t.id}_${idx}`,
      track: t.id,
      wave: t.wave,
      step,
      startFrame,
      endFrame,
      gain: t.gain,
    });
  };
  const pulseSteps = [0, 4, 7, 12, 7, 4, 0, 7];
  pulseSteps.forEach((step, k) => add(0, step, k * beatFrames, k * beatFrames + beatFrames - 1500, k));
  const arpSteps = [12, 7, 4, 7, 16, 12, 7, 12, 12, 7, 4, 0, 4, 7, 12, 7];
  arpSteps.forEach((step, k) => add(1, step, k * eighth, k * eighth + eighth - 1500, k));
  const bassSteps = [-12, -17, -19, -17];
  bassSteps.forEach((step, k) => add(2, step, k * 2 * beatFrames, k * 2 * beatFrames + 2 * beatFrames - 2500, k));
  const bellSteps = [24, 19, 24, 22, 19, 14, 19, 17, 24, 19, 22, 19, 14, 19, 17, 12];
  bellSteps.forEach((step, k) => add(3, step, 1500 + k * eighth, 1500 + k * eighth + eighth - 2500, k));
  return Object.freeze({
    id: "glass78_four_track_round6",
    description: "Four-track Glass '78 style additive-pattern study using explicit 12-EDO and phase-distortion/FM phase waveforms",
    tuning: Object.freeze({ name: "12-edo", octaveSteps: 12 }),
    tempoBpm,
    sampleRate,
    beatFrames,
    totalBeats,
    totalFrames,
    tracks: Object.freeze(tracks.map((t) => Object.freeze({ ...t }))),
    events: Object.freeze(events.map((e) => Object.freeze({ ...e }))),
  });
}

export function writeWav(samples, sampleRate) {
  if (!(samples instanceof Float64Array) || samples.length === 0) {
    throw new SynthError("INVALID_SAMPLES", "writeWav requires non-empty Float64Array");
  }
  if (!isInt(sampleRate) || sampleRate < 1000) throw new SynthError("INVALID_SAMPLE_RATE", "invalid sampleRate");
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint32(36, 16, true);
  writeStr(40, "data");
  view.setUint32(40, dataBytes, true);
  let clipped = 0;
  for (let i = 0; i < samples.length; i++) {
    let v = samples[i];
    if (v > 1) { v = 1; clipped++; }
    if (v < -1) { v = -1; clipped++; }
    const s = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
    view.setInt16(44 + i * 2, s, true);
  }
  return { bytes: new Uint8Array(buffer), byteLength: byteLengthOf(buffer), clipped };
}

function byteLengthOf(buffer) { return buffer.byteLength; }

export function createSynthApi(synthConfig) {
  if (!synthConfig || typeof synthConfig !== "object") {
    throw new SynthError("INVALID_CONFIG", "synthConfig required");
  }
  const normalizedConfig = Object.freeze({
    tuning: normalizeTuning(synthConfig.tuning),
    sampleRate: synthConfig.sampleRate,
    mode: synthConfig.mode,
    tableSize: synthConfig.tableSize ?? 2048,
    oversample: synthConfig.oversample ?? 4,
    taps: synthConfig.taps ?? 63,
    cutoffRatio: synthConfig.cutoffRatio ?? 0.95,
    maxPolyphony: synthConfig.maxPolyphony ?? 4,
    attackFrames: synthConfig.attackFrames ?? 96,
    releaseFrames: synthConfig.releaseFrames ?? 128,
  });
  return Object.freeze({
    config: normalizedConfig,
    render(trace) {
      return renderEvents({ ...normalizedConfig, totalFrames: trace.totalFrames }, trace.events);
    },
    oscillatorAtHz(wave, freq, frames) {
      return renderOscillator(wave, freq, normalizedConfig.sampleRate, frames, {
        mode: normalizedConfig.mode,
        tableSize: normalizedConfig.tableSize,
        oversample: normalizedConfig.oversample,
        taps: normalizedConfig.taps,
        cutoffRatio: normalizedConfig.cutoffRatio,
      });
    },
    oscillatorAtStep(wave, step, frames) {
      return renderOscillator(wave, stepToHz(step, normalizedConfig.tuning), normalizedConfig.sampleRate, frames, {
        mode: normalizedConfig.mode,
        tableSize: normalizedConfig.tableSize,
        oversample: normalizedConfig.oversample,
        taps: normalizedConfig.taps,
        cutoffRatio: normalizedConfig.cutoffRatio,
      });
    },
  });
}
