/**
 * Simon Baby Sound — offline host renderer + rendered-audio Artificial Ears.
 * Host-granted only; never runs inside the Simon interpreter or an audio callback.
 * Browser + Node pure (zero node:*, eval, Function). Synchronous bounded render.
 */
import { sha256BytesHex } from "../core/hash.js";
import type { HostGrants } from "./runner.js";
import {
  buildAdaa2Lut, encodeWavPcm16, fftRadix2, normalizeTuning, renderAdaa2LutOscillator,
  renderAnalyticSineOscillator, stepToHz, type Adaa2Lut, type AudioTuningSpec,
} from "./audio-synth.js";
import { beatsToSeconds, type BabyScore } from "../baby/sound/groovebox.js";
import { BabySoundError, getFactoryPreset, resolvePresetParams, BABY_SOUND_LIMITS, type BabyPresetParams } from "../baby/sound/presets.js";
import { renderSamplerVoices, type PlaybackSpec, type SamplerBank } from "./baby-sound-sampler.js";
import { detectTransients } from "./baby-sound-transients.js";
import type { AnalysisReport } from "../baby/shared/contracts.js";

const bad = (code: string, msg: string): never => { throw new BabySoundError(code, msg); };
const isInt = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x);
export const BABY_RENDER_CAPABILITY = "audio.render_wav";

export interface BabyRenderOptions {
  readonly sampleRate?: number;
  readonly maxSeconds?: number;
  readonly maxEvents?: number;
  readonly maxPolyphony?: number;
  readonly tableSize?: number;
  readonly samplerVoices?: readonly PlaybackSpec[];
  readonly samplerBank?: SamplerBank;
  readonly signal?: AbortSignal;
}

export interface BabyRenderResult {
  readonly samples: Float64Array;
  readonly wav: Uint8Array;
  readonly wavBytes: number;
  readonly sha256: string;
  readonly clippedSamples: number;
  readonly peak: number;
  readonly rms: number;
  readonly frames: number;
  readonly sampleRate: number;
  readonly eventsRendered: number;
  readonly polyphonyPeak: number;
  readonly lutBytes: number;
  readonly gainReductionDb: number;
}

function ratToFloat(r: { readonly n: number; readonly d: number }): number { return r.n / r.d; }

function biquadCoeffs(cutoffHz: number, resonance: number, sr: number) {
  const q = 0.5 + resonance * 6; // 0.5..~6.2
  const w = 2 * Math.PI * Math.min(0.45, Math.max(20 / sr, cutoffHz / sr));
  const alpha = Math.sin(w) / (2 * q);
  const cosw = Math.cos(w);
  const a0 = 1 + alpha;
  return { b0: ((1 - cosw) / 2) / a0, b1: (1 - cosw) / a0, b2: ((1 - cosw) / 2) / a0, a1: (-2 * cosw) / a0, a2: (1 - alpha) / a0 };
}

export interface BabyRenderableScore {
  readonly events: BabyScore["events"];
  readonly totalBeats: BabyScore["totalBeats"];
  readonly tempoBpm: BabyScore["tempoBpm"];
  readonly tuning: string;
  readonly pattern?: { readonly seed: number };
  readonly seed?: number;
}

export function renderBabyScore(score: BabyRenderableScore, grants: HostGrants, options: BabyRenderOptions = {}): BabyRenderResult {
  if (!grants || !(grants.allowedCapabilities instanceof Set) || !grants.allowedCapabilities.has(BABY_RENDER_CAPABILITY)) {
    bad("UNAUTHORIZED_CAPABILITY", `render requires grant '${BABY_RENDER_CAPABILITY}'`);
  }
  if (options.signal?.aborted) bad("CANCELLED", "render cancelled before start");
  const sampleRate = options.sampleRate ?? 48_000;
  if (!isInt(sampleRate) || sampleRate < BABY_SOUND_LIMITS.minSampleRate || sampleRate > BABY_SOUND_LIMITS.maxSampleRate) bad("INVALID_SAMPLE_RATE", "sampleRate must be integer in [8000, 96000]");
  const totalSecRat = beatsToSeconds(score.totalBeats, score.tempoBpm);
  const totalSec = ratToFloat(totalSecRat);
  const maxSeconds = options.maxSeconds ?? 30;
  if (totalSec > maxSeconds || totalSec > 30) bad("DURATION_LIMIT", `duration ${totalSec.toFixed(3)}s exceeds bound ${maxSeconds}s`);
  const totalFrames = Math.floor(totalSec * sampleRate);
  if (totalFrames < 1) bad("INVALID_TIMING", "score has no frames");
  if (score.events.length > (options.maxEvents ?? BABY_SOUND_LIMITS.maxEvents)) bad("EVENT_LIMIT", "event count exceeds bound");
  const tuning = normalizeTuning(score.tuning as AudioTuningSpec);

  // Polyphony check (sweep line, end-before-start at same frame)
  {
    const marks: { f: number; d: number }[] = [];
    for (const e of score.events) {
      const s = Math.floor(ratToFloat(beatsToSeconds(e.onset, score.tempoBpm)) * sampleRate);
      const en = Math.floor(ratToFloat(beatsToSeconds({ n: e.onset.n * e.duration.d + e.duration.n * e.onset.d, d: e.onset.d * e.duration.d }, score.tempoBpm)) * sampleRate);
      marks.push({ f: s, d: 1 }, { f: en, d: -1 });
    }
    marks.sort((a, b) => a.f - b.f || a.d - b.d);
    let cur = 0, peak = 0;
    for (const m of marks) { cur += m.d; peak = Math.max(peak, cur); }
    if (peak > (options.maxPolyphony ?? 16)) bad("POLYPHONY_LIMIT", `polyphony ${peak} exceeds bound`);
    var polyphonyPeak = peak;
  }

  const mix = new Float64Array(totalFrames);
  const lutCache = new Map<string, Adaa2Lut>();
  const tableSize = options.tableSize ?? 4096;
  let lutBytes = 0;
  const getLut = (p: BabyPresetParams) => {
    const key = JSON.stringify(p.wave);
    let lut = lutCache.get(key);
    if (!lut) { lut = buildAdaa2Lut(p.wave, tableSize); lutCache.set(key, lut); lutBytes += lut.bytes; }
    return lut;
  };

  let rendered = 0;
  for (let idx = 0; idx < score.events.length; idx++) {
    if (options.signal?.aborted) bad("CANCELLED", "render cancelled");
    const e = score.events[idx]!;
    const preset = getFactoryPreset(e.presetId);
    const params = resolvePresetParams(preset, e.sem ?? {}, {}, {});
    const startFrame = Math.floor(ratToFloat(beatsToSeconds(e.onset, score.tempoBpm)) * sampleRate);
    const gateSec = ratToFloat(beatsToSeconds(e.duration, score.tempoBpm));
    const gateFrames = Math.max(1, Math.floor(gateSec * sampleRate));
    const releaseFrames = Math.floor(params.releaseMs / 1000 * sampleRate);
    const voiceFrames = Math.min(totalFrames - startFrame, gateFrames + releaseFrames);
    if (voiceFrames <= 0 || startFrame >= totalFrames) continue;
    const freq = stepToHz(e.step, tuning);
    if (!(freq > 0) || freq >= sampleRate / 2) bad("INVALID_FREQUENCY", `event ${idx} frequency ${freq} out of range`);

    let osc: Float64Array;
    if (params.pitchDropSemis && params.pitchDropSemis > 0) {
      // pitch-envelope sine (kick): freq falls exponentially
      osc = new Float64Array(voiceFrames);
      let phase = 0;
      for (let n = 0; n < voiceFrames; n++) {
        const t = n / sampleRate;
        const semis = params.pitchDropSemis * Math.exp(-t * 18);
        const f = freq * Math.pow(2, semis / tuning.octaveSteps);
        phase += f / sampleRate;
        osc[n] = Math.sin(2 * Math.PI * phase);
      }
    } else {
      osc = renderAdaa2LutOscillator(getLut(params), freq, sampleRate, voiceFrames);
    }
    if (params.subOscGain > 0) {
      const sub = renderAnalyticSineOscillator(freq / 2, sampleRate, voiceFrames);
      for (let n = 0; n < voiceFrames; n++) osc[n] = osc[n]! + sub[n]! * params.subOscGain;
    }
    // deterministic noise (per-event LCG)
    let nseed = (0x9e3779b9 ^ (idx * 2654435761) ^ (((score.pattern?.seed ?? score.seed ?? 0) >>> 0))) >>> 0;
    const noiseAt = () => { nseed = (Math.imul(nseed, 1664525) + 1013904223) >>> 0; return (nseed / 2147483648) * 2 - 1; };

    const attackF = Math.max(1, Math.floor(params.attackMs / 1000 * sampleRate));
    const decayF = Math.max(1, Math.floor(params.decayMs / 1000 * sampleRate));
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let n = 0; n < voiceFrames; n++) {
      if (options.signal?.aborted) bad("CANCELLED", "render cancelled");
      if ((n & 4095) === 0 && options.signal?.aborted) bad("CANCELLED", "render cancelled");
      let s = osc[n]!;
      if (params.noiseGain > 0) s += noiseAt() * params.noiseGain;
      // LFO-modulated biquad lowpass (recomputed per sample, bounded)
      const lfo = params.lfoAmount > 0 ? Math.sin(2 * Math.PI * params.lfoRateHz * (n / sampleRate)) * params.lfoAmount * 0.5 : 0;
      const cutoff = Math.min(sampleRate * 0.45, Math.max(20, params.cutoffHz * (1 + lfo)));
      const c = biquadCoeffs(cutoff, params.resonance, sampleRate);
      const y = c.b0 * s + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
      x2 = x1; x1 = s; y2 = y1; y1 = y;
      s = y;
      // envelope: linear attack -> exp decay to sustain over gate -> linear release tail
      let env: number;
      if (n < attackF) env = n / attackF;
      else if (n < attackF + decayF) { const t = (n - attackF) / decayF; env = params.sustain + (1 - params.sustain) * Math.exp(-3 * t); }
      else env = params.sustain;
      if (n >= gateFrames && releaseFrames > 0) env *= Math.max(0, 1 - (n - gateFrames) / releaseFrames);
      // ratchet: flam repeats amplitude modulation slice
      if (e.ratchet > 1) { const sliceLen = Math.max(1, Math.floor(gateFrames / e.ratchet)); const posInSlice = n % Math.max(1, sliceLen * 2); if (posInSlice < sliceLen) env *= 1; else env *= 0.35; }
      const out = s * env * params.gain * e.velocity;
      if (!Number.isFinite(out)) bad("NON_FINITE_SAMPLE", `non-finite sample in event ${idx}`);
      mix[startFrame + n]! += out;
    }
    rendered++;
  }

  // Drums via sampler voices, if supplied
  if (options.samplerVoices && options.samplerBank) {
    const r = renderSamplerVoices(options.samplerBank, options.samplerVoices, totalFrames);
    for (let i = 0; i < totalFrames; i++) mix[i]! += r.samples[i]!;
  }

  // Space: bounded feedback delay (dotted-quarter-ish = 0.75 beats).
  // Send level is the max resolved spaceMix across distinct presets in the score (documented simplification).
  const spaceMix = score.events.length
    ? Math.max(...[...new Set(score.events.map((e) => e.presetId))].map((id) => resolvePresetParams(getFactoryPreset(id)).spaceMix))
    : 0;
  if (spaceMix > 0.01) {
    const tempo = ratToFloat(score.tempoBpm);
    const delayFrames = Math.max(1, Math.floor(sampleRate * (60 / tempo) * 0.75));
    const fb = 0.35;
    for (let i = delayFrames; i < totalFrames; i++) {
      mix[i]! += spaceMix * (mix[i - delayFrames]! * (1 - fb) + fb * (i - 2 * delayFrames >= 0 ? mix[i - 2 * delayFrames]! : 0));
    }
  }

  let peak = 0, sumSq = 0;
  for (let i = 0; i < totalFrames; i++) { const v = mix[i]!; peak = Math.max(peak, Math.abs(v)); sumSq += v * v; }
  // Deterministic headroom normalization: scale the whole mix so peak = 0.95
  // when it would clip. No per-sample clipping in the musical path.
  let gainReductionDb = 0;
  if (peak > 0.95) {
    const scale = 0.95 / peak;
    gainReductionDb = 20 * Math.log10(scale);
    for (let i = 0; i < totalFrames; i++) mix[i]! *= scale;
    sumSq = 0; for (let i = 0; i < totalFrames; i++) sumSq += mix[i]! * mix[i]!;
    peak = 0.95;
  }
  const rms = Math.sqrt(sumSq / totalFrames);
  const enc = encodeWavPcm16(mix, sampleRate);
  void sha256BytesHex;
  return Object.freeze({
    samples: mix, wav: enc.wav, wavBytes: enc.wavBytes, sha256: enc.sha256,
    clippedSamples: enc.clippedSamples, peak, rms, frames: totalFrames,
    sampleRate, eventsRendered: rendered, polyphonyPeak, lutBytes, gainReductionDb,
  });
}

export function analyseSamples(samples: Float64Array, sampleRate: number, clippedSamples = 0): AnalysisReport {
  if (!(samples instanceof Float64Array) || samples.length < 1) bad("INVALID_SAMPLE", "Float64Array samples required");
  let peak = 0, sumSq = 0, zcr = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i]!;
    if (!Number.isFinite(v)) bad("NON_FINITE_SAMPLE", `non-finite sample at ${i}`);
    peak = Math.max(peak, Math.abs(v)); sumSq += v * v;
    if (i > 0 && Math.sign(v) !== Math.sign(samples[i - 1]!)) zcr++;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  const crestDb = rms > 0 ? 20 * Math.log10(peak / rms) : 0;
  const lufsApprox = rms > 0 ? -0.691 + 10 * Math.log10(sumSq / samples.length) : -Infinity;
  // transient density: count large sample-to-sample jumps relative to peak
  let transients = 0;
  const thresh = Math.max(0.05, peak * 0.25);
  for (let i = 1; i < samples.length; i++) if (Math.abs(samples[i]! - samples[i - 1]!) > thresh) transients++;
  // spectral centroid/rolloff/band balance on largest power-of-two window (<=8192) from start
  let centroid = 0, rolloff = 0;
  const bandNames = ["sub", "low", "mid", "high"] as const;
  const bandEnergy = [0, 0, 0, 0];
  const N = 8192;
  if (samples.length >= 1024) {
    const n = Math.min(N, 1 << Math.floor(Math.log2(samples.length)));
    const re = new Float64Array(n), im = new Float64Array(n);
    for (let i = 0; i < n; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)); re[i] = samples[i]! * w; }
    fftRadix2(re, im);
    let total = 0, weighted = 0; const powers: number[] = [];
    for (let k = 0; k < n / 2; k++) { const p = re[k]! * re[k]! + im[k]! * im[k]!; powers.push(p); total += p; weighted += p * (k * sampleRate / n); }
    centroid = total > 0 ? weighted / total : 0;
    let acc = 0; rolloff = sampleRate / 2;
    for (let k = 0; k < powers.length; k++) { acc += powers[k]!; if (total > 0 && acc >= 0.85 * total) { rolloff = k * sampleRate / n; break; } }
    // four-band balance: sub <120Hz, low 120-500Hz, mid 500Hz-4kHz, high >4kHz.
    // Averaged over up to 8 evenly-spread windows so sparse arrangements are
    // judged on the whole render, not just the opening hit.
    if (total > 0) {
      const wins = Math.max(1, Math.min(8, Math.floor(samples.length / n)));
      for (let w = 0; w < wins; w++) {
        const start = wins === 1 ? 0 : Math.floor((w * (samples.length - n)) / (wins - 1));
        const wr = new Float64Array(n), wi = new Float64Array(n);
        for (let i = 0; i < n; i++) { const han = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)); wr[i] = samples[start + i]! * han; }
        fftRadix2(wr, wi);
        for (let k = 1; k < n / 2; k++) {
          const f = k * sampleRate / n;
          const band = f < 120 ? 0 : f < 500 ? 1 : f <= 4000 ? 2 : 3;
          bandEnergy[band]! += wr[k]! * wr[k]! + wi[k]! * wi[k]!;
        }
      }
    }
  }
  const bandDb = bandEnergy.map((e) => {
    let sum = 0; for (const x of bandEnergy) sum += x;
    return sum > 0 && e > 0 ? 10 * Math.log10(e / sum) : -120;
  });
  const order = [0, 1, 2, 3].sort((x, y) => bandDb[y]! - bandDb[x]!);
  const top = order[0]!, second = order[1]!;
  const dominanceDb = bandDb[top]! - bandDb[second]!;
  const warnings: string[] = [];
  const descriptors: string[] = [`sampleRate:${sampleRate}`, "mono"];
  if (clippedSamples > 0) warnings.push(`${clippedSamples} clipped samples`);
  if (peak > 0.99) warnings.push("peak near full scale");
  if (rms === 0) warnings.push("silent render");
  if (bandDb[top]! > -120 && dominanceDb > 9) {
    warnings.push(`${bandNames[top]} band dominates by ${dominanceDb.toFixed(1)}dB: masking risk for parts living in other bands (numeric estimate; rebalance gains/arrangement to taste)`);
  } else if (bandDb[top]! > -120 && dominanceDb <= 3) {
    descriptors.push("band energies within 3dB: numerically balanced (not a mix judgement)");
  }
  return {
    subjectId: "baby-sound-render", framework: "sound", kind: "render",
    metrics: {
      peak: { value: peak, unit: "norm", precision: "exact" },
      rms: { value: rms, unit: "norm", precision: "exact" },
      crestFactorDb: { value: crestDb, unit: "db", precision: "approximate" },
      loudnessLufsApprox: { value: Number.isFinite(lufsApprox) ? lufsApprox : -120, unit: "db", precision: "estimated" },
      spectralCentroidHz: { value: centroid, unit: "hz", precision: "approximate" },
      spectralRolloff85Hz: { value: rolloff, unit: "hz", precision: "approximate" },
      bandSubDb: { value: bandDb[0]!, unit: "db", precision: "approximate" },
      bandLowDb: { value: bandDb[1]!, unit: "db", precision: "approximate" },
      bandMidDb: { value: bandDb[2]!, unit: "db", precision: "approximate" },
      bandHighDb: { value: bandDb[3]!, unit: "db", precision: "approximate" },
      dominantBand: { value: bandDb[top]! > -120 ? bandNames[top]! : "none", unit: "none", precision: "approximate" },
      bandDominanceDb: { value: bandDb[top]! > -120 ? dominanceDb : 0, unit: "db", precision: "approximate" },
      zeroCrossingRate: { value: zcr / Math.max(1, samples.length), unit: "ratio", precision: "approximate" },
      transientCount: { value: transients, unit: "count", precision: "approximate" },
      clippedSamples: { value: clippedSamples, unit: "count", precision: "exact" },
      channels: { value: 1, unit: "count", precision: "exact" },
      stereoCorrelation: { value: 1, unit: "norm", precision: "exact" },
    },
    descriptors,
    warnings,
    uncertainty: ["LUFS is an RMS-based estimate, not ITU-R BS.1770 gated loudness", "centroid/rolloff from first <=8192-sample window; bands averaged over up to 8 spread windows", "band dominance is a numeric masking-risk estimate, not a mix judgement", "numeric analysis is not hearing or artistic judgement"],
  };
}


/** Pocket of drum-kind onsets vs detected render transients (ground-truth timing check). */
export interface PocketReport {
  /** Distinct drum-kind onset times in the score (co-timed stacks count once). */
  readonly expectedGroups: number;
  readonly hits: number;
  readonly hitRate: number;
  /** Mean detected-minus-expected offset; includes detector window-start bias (early). */
  readonly meanOffsetMs: number;
  /** Spread of offsets: the pocket itself (bias-free). */
  readonly sdOffsetMs: number;
  readonly maxAbsOffsetMs: number;
  readonly misses: number;
  readonly note: string;
}

/**
 * Rhythmic-pocket measurement with ground truth: distinct drum-kind score
 * onsets ("drums" and "sampler" tracks) are matched greedily to detected
 * render transients within toleranceSec (default 30ms). Co-timed stacks
 * (kick+hat+bass on one step) form a single pocket observation — one timing
 * event — rather than triple-counting one transient. Deterministic, bounded
 * by the detector. Drum-less scores report zeros with an explicit note.
 */
export function analysePocket(
  score: BabyScore,
  samples: Float64Array,
  sampleRate: number,
  opts: { readonly toleranceSec?: number; readonly kinds?: readonly ("drums" | "sampler")[] } = {},
): PocketReport {
  if (!(samples instanceof Float64Array) || samples.length < 1) bad("INVALID_SAMPLE", "Float64Array samples required");
  if (!isInt(sampleRate) || sampleRate < 1000 || sampleRate > 192000) bad("INVALID_SAMPLE_RATE", "sampleRate must be integer in [1000, 192000]");
  const tol = opts.toleranceSec ?? 0.03;
  if (typeof tol !== "number" || !Number.isFinite(tol) || tol <= 0 || tol > 1) {
    bad("INVALID_POCKET", "toleranceSec must be finite in (0, 1]");
  }
  const kinds: readonly string[] = opts.kinds ?? ["drums", "sampler"];
  const tolFrames = tol * sampleRate;
  const seen = new Map<string, number>();
  const frames: number[] = [];
  for (const e of score.events) {
    if (!kinds.includes(e.kind)) continue;
    const key = e.onset.n + "/" + e.onset.d;
    if (seen.has(key)) continue;
    seen.set(key, 1);
    frames.push(Math.floor(((e.onset.n / e.onset.d) * (60 / (score.tempoBpm.n / score.tempoBpm.d))) * sampleRate));
  }
  const detected = detectTransients(samples, {});
  const used = new Set<number>();
  const offsets: number[] = [];
  let hits = 0;
  for (const f of frames) {
    let best = -1;
    let bd = tolFrames + 1;
    for (let i = 0; i < detected.length; i++) {
      if (used.has(i)) continue;
      const d = Math.abs(detected[i]! - f);
      if (d < bd) { bd = d; best = i; }
    }
    if (best >= 0 && bd <= tolFrames) {
      used.add(best);
      hits++;
      offsets.push(((detected[best]! - f) / sampleRate) * 1000);
    }
  }
  const misses = frames.length - hits;
  if (frames.length === 0) {
    return {
      expectedGroups: 0, hits: 0, hitRate: 0, meanOffsetMs: 0, sdOffsetMs: 0,
      maxAbsOffsetMs: 0, misses: 0,
      note: "no drum-kind score events: pocket not applicable (sampler-voice-only pieces score here)",
    };
  }
  const mean = offsets.reduce((s, v) => s + v, 0) / Math.max(1, offsets.length);
  const sd = Math.sqrt(offsets.reduce((s, v) => s + (v - mean) * (v - mean), 0) / Math.max(1, offsets.length));
  const maxAbs = offsets.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return {
    expectedGroups: frames.length, hits, hitRate: hits / frames.length,
    meanOffsetMs: mean, sdOffsetMs: sd, maxAbsOffsetMs: maxAbs, misses,
    note: "matched " + hits + "/" + frames.length + " onset groups within tolerance; mean includes detector window-start bias (early), sd is the pocket",
  };
}
