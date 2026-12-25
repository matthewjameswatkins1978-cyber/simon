/**
 * Simon Baby Sound — audio intelligence (PART THREE).
 * Preserves FRONTIER-001 HPSS/WSOLA modules untouched; adds a host-owned,
 * optional integration registry for heavyweight third-party candidates and
 * small in-house bounded analyses (tempo/beat estimate, monophonic pitch
 * tracking) that need no external dependencies.
 *
 * All processing is offline and deterministic; no real-time claim is made.
 */
import { BabySoundError } from "../baby/sound/presets.js";
import { detectTransients, type TransientOptions } from "./baby-sound-transients.js";

const bad = (code: string, msg: string): never => { throw new BabySoundError(code, msg); };

export const AUDIO_INTEL_LIMITS = Object.freeze({
  maxSeconds: 30,
  minSampleRate: 8_000,
  maxSampleRate: 96_000,
  maxOnsets: 1024,
  maxPitchFrames: 4096,
  maxAdapters: 16,
});

export interface AudioIntelIntegration {
  readonly id: string;
  readonly label: string;
  readonly role: string;
  readonly license: string;
  readonly weightsLicense: string | null;
  readonly disposition: "adopted_in_house" | "optional_host_adapter" | "prototype_local_only" | "verify" | "rejected";
  readonly heavyweight: boolean;
  readonly hostOwned: boolean;
  readonly integrationPoint: string;
  readonly notes: string;
}

/** Status of the next useful integration opportunities after FRONTIER-001. */
export const AUDIO_INTEL_INTEGRATIONS: readonly AudioIntelIntegration[] = Object.freeze([
  {
    id: "signalsmith_stretch",
    label: "Signalsmith Stretch",
    role: "High-quality polyphonic time-stretch and pitch-shift beside preserved OLA texture mode and in-house WSOLA.",
    license: "MIT",
    weightsLicense: null,
    disposition: "optional_host_adapter",
    heavyweight: true,
    hostOwned: true,
    integrationPoint: "host audio adapter registered through createAudioIntelRegistry(); reads Float32Array channel buffers and returns stretch/pitch results; never imported by the interpreter.",
    notes: "Adopted on license evidence in FRONTIER-001 shortlist. WASM build is an external optional artifact; zero-dependency core keeps in-house WSOLA as the default. Adapter contract below is ready; no bundling in this slice.",
  },
  {
    id: "flucoma_core",
    label: "FluCoMa core",
    role: "Descriptor-driven corpus segmentation, NMF-adjacent decomposition and creative corpus navigation.",
    license: "BSD-3-Clause",
    weightsLicense: null,
    disposition: "optional_host_adapter",
    heavyweight: true,
    hostOwned: true,
    integrationPoint: "Offline batch worker adapter producing numeric descriptor frames consumed by Sound analysis helpers; no interpreter coupling.",
    notes: "Complementary to in-house HPSS and transient analysis; heavyweight batch processing stays optional and host-owned.",
  },
  {
    id: "beat_this",
    label: "Beat This!",
    role: "Neural beat/downbeat tracking; in-house tempo estimator is the zero-dependency fallback.",
    license: "MIT (code); check model weights before bundling",
    weightsLicense: "verify per checkpoint",
    disposition: "prototype_local_only",
    heavyweight: true,
    hostOwned: true,
    integrationPoint: "Optional offline beat-grid adapter returning beat/downbeat times; Sound maps them into rational beats.",
    notes: "Beat This! weights must be verified before bundling. In-house estimateTempoFromOnsets delivers a bounded deterministic baseline now.",
  },
  {
    id: "basic_pitch",
    label: "Basic Pitch",
    role: "Audio-to-notes transcription into Sound's expressive event representation.",
    license: "Apache-2.0 (including weights per shortlist)",
    weightsLicense: "Apache-2.0",
    disposition: "optional_host_adapter",
    heavyweight: true,
    hostOwned: true,
    integrationPoint: "Optional offline adapter emitting {onsetSeconds,durationSeconds,midi,confidence}[] converted to expressive events.",
    notes: "Monophonic autocorrelation tracker is implemented in-house as a dependency-free baseline; polyphonic transcription remains the Basic Pitch adapter path.",
  },
  {
    id: "source_separation_research",
    label: "Source-separation research (Demucs, StemgenRT, BS-RoFormer)",
    role: "Neural stem separation beyond in-house non-neural HPSS.",
    license: "Mixed: Demucs code MIT, StemgenRT MIT, BS-RoFormer code MIT",
    weightsLicense: "Demucs unclear/research; StemgenRT CC BY-NC-SA 4.0; BS-RoFormer unlicensed rehosts",
    disposition: "prototype_local_only",
    heavyweight: true,
    hostOwned: true,
    integrationPoint: "Local research adapter only; never bundled or redistributed.",
    notes: "Preserved in-house HPSS (baby-sound-separation.ts) stays the shipped separator. Neural weights are not licensed for distribution and stay out of the repo.",
  },
  {
    id: "in_house_hpss_wsola",
    label: "In-house HPSS + WSOLA (FRONTIER-001)",
    role: "Shipped deterministic non-neural separation and transient-preserving stretch.",
    license: "MIT (project)",
    weightsLicense: null,
    disposition: "adopted_in_house",
    heavyweight: false,
    hostOwned: true,
    integrationPoint: "src/host/baby-sound-separation.ts, src/host/baby-sound-stretch.ts (unchanged in this commission).",
    notes: "Preserved and regression-covered; no modification in THEORY-INSTRUMENTS-002.",
  },
]);

export interface AudioIntelAdapter {
  readonly id: string;
  readonly integrationId: string;
  readonly run: (samples: Float32Array, sampleRate: number) => Float32Array | { readonly samples: Float32Array; readonly metadata?: Record<string, unknown> };
}

export interface AudioIntelRegistry {
  readonly adapters: readonly AudioIntelAdapter[];
  register(adapter: AudioIntelAdapter): void;
  invoke(id: string, samples: Float32Array, sampleRate: number): { readonly samples: Float32Array; readonly metadata: Record<string, unknown> };
  describe(): readonly { readonly integrationId: string; readonly disposition: string; readonly registered: boolean }[];
}

/** Optional host-owned adapter registry: external/heavyweight processors are injected, never imported by core. */
export function createAudioIntelRegistry(): AudioIntelRegistry {
  const list: AudioIntelAdapter[] = [];
  return {
    get adapters() { return Object.freeze([...list]); },
    register(adapter: AudioIntelAdapter) {
      if (!adapter || typeof adapter.id !== "string" || adapter.id.length === 0) bad("INVALID_ADAPTER", "adapter requires non-empty id");
      if (typeof adapter.run !== "function") bad("INVALID_ADAPTER", "adapter requires run function");
      if (!AUDIO_INTEL_INTEGRATIONS.some((i) => i.id === adapter.integrationId)) bad("UNKNOWN_INTEGRATION", `adapter integrationId '${adapter.integrationId}' is not in AUDIO_INTEL_INTEGRATIONS`);
      if (list.length >= AUDIO_INTEL_LIMITS.maxAdapters) bad("ADAPTER_LIMIT", "adapter registry limit reached");
      if (list.some((a) => a.id === adapter.id)) bad("DUPLICATE_ADAPTER", `adapter '${adapter.id}' already registered`);
      list.push(Object.freeze({ ...adapter }));
    },
    invoke(id: string, samples: Float32Array, sampleRate: number) {
      const adapter = list.find((a) => a.id === id);
      if (!adapter) bad("UNKNOWN_ADAPTER", `no adapter registered with id '${id}'`);
      if (!(samples instanceof Float32Array)) bad("INVALID_SAMPLE", "samples must be Float32Array");
      if (!Number.isFinite(sampleRate) || sampleRate < AUDIO_INTEL_LIMITS.minSampleRate || sampleRate > AUDIO_INTEL_LIMITS.maxSampleRate) bad("INVALID_SAMPLE_RATE", "sampleRate out of bounds");
      if (samples.length / sampleRate > AUDIO_INTEL_LIMITS.maxSeconds) bad("AUDIO_LIMIT", "audio input exceeds 30 s bound");
      const result = adapter!.run(samples, sampleRate);
      if (result instanceof Float32Array) return Object.freeze({ samples: result, metadata: Object.freeze({ adapter: id }) });
      return Object.freeze({ samples: result.samples, metadata: Object.freeze({ ...(result.metadata ?? {}), adapter: id }) });
    },
    describe() {
      return Object.freeze(AUDIO_INTEL_INTEGRATIONS.map((i) => Object.freeze({
        integrationId: i.id,
        disposition: i.disposition,
        registered: list.some((a) => a.integrationId === i.id),
      })));
    },
  };
}

// ---------------------------------------------------------------------------
// In-house tempo / beat baseline (Beat This!-adjacent, dependency-free)
// ---------------------------------------------------------------------------

export interface TempoEstimate {
  readonly bpm: number;
  readonly confidence: number; // 0..1
  readonly method: string;
  readonly candidates: readonly { readonly bpm: number; readonly score: number }[];
  readonly beatPeriodSec: number;
  readonly assumptions: string;
}

/** Estimate tempo from onset sample positions using inter-onset interval histogram scoring. */
export function estimateTempoFromOnsets(onsetSamples: readonly number[], sampleRate: number, options: { readonly minBpm?: number; readonly maxBpm?: number } = {}): TempoEstimate {
  if (!Array.isArray(onsetSamples)) bad("INVALID_ONSET", "onsetSamples must be an array");
  if (onsetSamples.length > AUDIO_INTEL_LIMITS.maxOnsets) bad("ONSET_LIMIT", "too many onsets");
  if (!Number.isFinite(sampleRate) || sampleRate < AUDIO_INTEL_LIMITS.minSampleRate || sampleRate > AUDIO_INTEL_LIMITS.maxSampleRate) bad("INVALID_SAMPLE_RATE", "sampleRate out of bounds");
  const minBpm = options.minBpm ?? 40;
  const maxBpm = options.maxBpm ?? 240;
  if (!Number.isFinite(minBpm) || !Number.isFinite(maxBpm) || minBpm <= 0 || maxBpm <= minBpm) bad("INVALID_ARGUMENT", "invalid BPM range");
  const sorted = [...onsetSamples].filter((x) => Number.isFinite(x) && x >= 0).sort((a, b) => a - b);
  if (sorted.length < 2) {
    return Object.freeze({
      bpm: 0,
      confidence: 0,
      method: "IOI histogram scoring over onset sample positions",
      candidates: Object.freeze([]),
      beatPeriodSec: 0,
      assumptions: "At least two onsets are required; tempo is not estimated from a single onset.",
    });
  }
  const ioisSec: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const dt = (sorted[i]! - sorted[i - 1]!) / sampleRate;
    if (dt > 0.05 && dt < 5) ioisSec.push(dt);
  }
  if (ioisSec.length === 0) bad("INVALID_ONSET", "onsets do not yield usable inter-onset intervals");
  // Score candidate BPMs by fitting IOIs to integer multiples of the beat period.
  const bpmMin = Math.max(20, Math.floor(minBpm));
  const bpmMax = Math.min(400, Math.ceil(maxBpm));
  const scored: { bpm: number; score: number }[] = [];
  // Allowed pulse-related IOI ratios: whole-beat multiples (weight 1) and half-beat
  // subdivision (weight 0.6, reflecting tempo-octave ambiguity).
  const multiples: { k: number; w: number }[] = [{ k: 0.5, w: 0.45 }];
  for (let k = 1; k <= 8; k++) multiples.push({ k, w: 1 });
  for (let bpm = bpmMin; bpm <= bpmMax; bpm++) {
    const period = 60 / bpm;
    let score = 0;
    for (const ioi of ioisSec) {
      const ratio = ioi / period;
      let best = 0;
      for (const { k, w } of multiples) {
        const err = Math.abs(ratio - k);
        const s = w * Math.exp(-err * err * 500);
        if (s > best) best = s;
      }
      score += best;
    }
    if (score > 0) scored.push({ bpm, score: Math.round((score / ioisSec.length) * 1e6) / 1e6 });
  }
  scored.sort((a, b) => b.score - a.score || a.bpm - b.bpm);
  const top = scored[0]!;
  const alternatives = scored.slice(0, 5);
  // Normalize confidence by separation from the best distinct tempo (ignore neighbouring BPMs within 5%).
  const rival = scored.find((s) => Math.abs(s.bpm - top.bpm) > Math.max(4, top.bpm * 0.05));
  const rivalScore = rival?.score ?? 0;
  const strength = Math.min(1, top.score);
  const separation = top.score > 0 ? Math.max(0, Math.min(1, (top.score - rivalScore) / top.score)) : 0;
  const confidence = Math.round(strength * separation * 10000) / 10000;
  return Object.freeze({
    bpm: top.bpm,
    confidence,
    method: "Deterministic IOI-to-beat-multiple scoring over candidate BPMs (40–240 default); no neural model.",
    candidates: Object.freeze(alternatives),
    beatPeriodSec: Math.round((60 / top.bpm) * 1e6) / 1e6,
    assumptions: "Assumes a quasi-regular pulse with onsets near beat or subdivision boundaries; tempo octave ambiguity is common (candidates list alternatives).",
  });
}

export interface BeatAnalysis {
  readonly onsetsSamples: readonly number[];
  readonly tempo: TempoEstimate;
  readonly beatGridSamples: readonly number[];
  readonly downbeatCandidate: number | null;
  readonly facts: readonly string[];
  readonly interpretation: string;
}

/** Detect onsets and estimate a bounded beat grid (host-owned, offline). */
export function analyseBeats(samples: ArrayLike<number>, sampleRate: number, options: { readonly transient?: TransientOptions; readonly minBpm?: number; readonly maxBpm?: number } = {}): BeatAnalysis {
  const len = samples.length;
  if (len < 1024) bad("INVALID_AUDIO", "audio must be at least 1024 samples");
  if (!Number.isFinite(sampleRate) || sampleRate < AUDIO_INTEL_LIMITS.minSampleRate || sampleRate > AUDIO_INTEL_LIMITS.maxSampleRate) bad("INVALID_SAMPLE_RATE", "sampleRate out of bounds");
  if (len / sampleRate > AUDIO_INTEL_LIMITS.maxSeconds) bad("AUDIO_LIMIT", "audio input exceeds 30 s bound");
  const onsets = detectTransients(samples, options.transient);
  const tempo = estimateTempoFromOnsets(onsets, sampleRate, { minBpm: options.minBpm, maxBpm: options.maxBpm });
  const beatGrid: number[] = [];
  if (tempo.bpm > 0) {
    const period = tempo.beatPeriodSec * sampleRate;
    const first = onsets.length > 0 ? onsets[0]! : 0;
    const maxBeats = Math.min(512, Math.ceil((len - first) / period));
    for (let i = 0; i < maxBeats; i++) beatGrid.push(Math.round(first + i * period));
  }
  // Downbeat candidate: first onset position (no meter evidence in this baseline)
  const downbeat = onsets.length > 0 ? onsets[0]! : null;
  return Object.freeze({
    onsetsSamples: Object.freeze(onsets),
    tempo,
    beatGridSamples: Object.freeze(beatGrid),
    downbeatCandidate: downbeat,
    facts: Object.freeze([
      `${onsets.length} transient(s) detected`,
      tempo.bpm > 0 ? `tempo estimate ${tempo.bpm} BPM (confidence ${tempo.confidence})` : "tempo unavailable",
      `${beatGrid.length} beat grid position(s)`,
    ]),
    interpretation: tempo.bpm > 0
      ? `Beat grid anchored at the first detected onset at ${tempo.bpm} BPM. Downbeat/meter is not inferred; interpret with context or a neural beat/downbeat adapter.`
      : "No regular tempo pulse could be estimated; inspect transient threshold or use optional neural beat adapter.",
  });
}

// ---------------------------------------------------------------------------
// In-house monophonic pitch tracking (Basic Pitch-adjacent baseline)
// ---------------------------------------------------------------------------

export interface PitchFrame {
  readonly frame: number;
  readonly timeSec: number;
  readonly hz: number | null;
  readonly midi: number | null;
  readonly confidence: number;
}

export interface MonophonicPitchTrack {
  readonly frames: readonly PitchFrame[];
  readonly notes: readonly { readonly startSec: number; readonly endSec: number; readonly midi: number; readonly hz: number; readonly confidence: number }[];
  readonly method: string;
  readonly limitations: string;
}

/** Autocorrelation monophonic pitch tracker (no external model; polyphonic input is not resolved). */
export function trackMonophonicPitch(samples: ArrayLike<number>, sampleRate: number, options: { readonly windowFrames?: number; readonly hopFrames?: number; readonly minHz?: number; readonly maxHz?: number; readonly threshold?: number; readonly maxFrames?: number } = {}): MonophonicPitchTrack {
  const len = samples.length;
  if (len < 512) bad("INVALID_AUDIO", "audio must be at least 512 samples");
  if (!Number.isFinite(sampleRate) || sampleRate < AUDIO_INTEL_LIMITS.minSampleRate || sampleRate > AUDIO_INTEL_LIMITS.maxSampleRate) bad("INVALID_SAMPLE_RATE", "sampleRate out of bounds");
  if (len / sampleRate > AUDIO_INTEL_LIMITS.maxSeconds) bad("AUDIO_LIMIT", "audio input exceeds 30 s bound");
  const window = Math.max(256, Math.min(4096, Math.floor(options.windowFrames ?? 1024)));
  const hop = Math.max(64, Math.min(2048, Math.floor(options.hopFrames ?? 512)));
  const minHz = Math.max(40, options.minHz ?? 55);
  const maxHz = Math.min(sampleRate / 3, options.maxHz ?? 1600);
  if (!(maxHz > minHz)) bad("INVALID_ARGUMENT", "maxHz must exceed minHz");
  const threshold = Math.max(0.3, Math.min(0.99, options.threshold ?? 0.62));
  const maxFrames = Math.max(1, Math.min(AUDIO_INTEL_LIMITS.maxPitchFrames, Math.floor(options.maxFrames ?? 2048)));
  const lagMin = Math.max(2, Math.floor(sampleRate / maxHz));
  const lagMax = Math.min(window - 2, Math.ceil(sampleRate / minHz));
  const frameCount = Math.min(maxFrames, Math.max(1, Math.floor((len - window) / hop) + 1));
  const frames: PitchFrame[] = [];
  for (let f = 0; f < frameCount; f++) {
    const start = f * hop;
    // windowed autocorrelation with Hann window and RMS gate
    const w = new Float64Array(window);
    let rms = 0;
    for (let i = 0; i < window; i++) {
      const x = samples[start + i]!;
      if (!Number.isFinite(x)) bad("NON_FINITE_SAMPLE", "audio contains non-finite samples");
      const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (window - 1));
      w[i] = x * hann;
      rms += x * x;
    }
    rms = Math.sqrt(rms / window);
    if (rms < 1e-4) {
      frames.push(Object.freeze({ frame: f, timeSec: Math.round((start / sampleRate) * 1e6) / 1e6, hz: null, midi: null, confidence: 0 }));
      continue;
    }
    let bestLag = -1; let bestCorr = 0;
    // Normalized autocorrelation using first half vs shifted half for speed
    const maxLag = Math.min(lagMax, Math.floor(window / 2));
    for (let lag = lagMin; lag <= maxLag; lag++) {
      let num = 0; let d1 = 0; let d2 = 0;
      const n = window - lag;
      for (let i = 0; i < n; i++) {
        const a = w[i]!; const b = w[i + lag]!;
        num += a * b; d1 += a * a; d2 += b * b;
      }
      const corr = d1 > 0 && d2 > 0 ? num / Math.sqrt(d1 * d2) : 0;
      if (corr > bestCorr) { bestCorr = corr; bestLag = lag; }
    }
    if (bestLag < 0 || bestCorr < threshold) {
      frames.push(Object.freeze({ frame: f, timeSec: Math.round((start / sampleRate) * 1e6) / 1e6, hz: null, midi: null, confidence: Math.round(Math.max(0, bestCorr) * 10000) / 10000 }));
      continue;
    }
    // Parabolic interpolation around the best lag
    let refinedLag = bestLag;
    if (bestLag > lagMin && bestLag < maxLag) {
      const corrAt = (lag: number) => {
        let num = 0; let d1 = 0; let d2 = 0; const n = window - lag;
        for (let i = 0; i < n; i++) { const a = w[i]!; const b = w[i + lag]!; num += a * b; d1 += a * a; d2 += b * b; }
        return d1 > 0 && d2 > 0 ? num / Math.sqrt(d1 * d2) : 0;
      };
      const y0 = corrAt(bestLag - 1); const y1 = bestCorr; const y2 = corrAt(bestLag + 1);
      const denom = (y0 - 2 * y1 + y2);
      if (Math.abs(denom) > 1e-9) refinedLag = bestLag + (0.5 * (y0 - y2)) / denom;
    }
    const hz = sampleRate / refinedLag;
    const midi = 69 + 12 * Math.log2(hz / 440);
    frames.push(Object.freeze({
      frame: f,
      timeSec: Math.round((start / sampleRate) * 1e6) / 1e6,
      hz: Math.round(hz * 1000) / 1000,
      midi: Math.round(midi * 1000) / 1000,
      confidence: Math.round(bestCorr * 10000) / 10000,
    }));
  }
  // Segment contiguous frames of the same rounded semitone into notes.
  const notes: { startSec: number; endSec: number; midi: number; hz: number; confidence: number }[] = [];
  let cur: { startFrame: number; lastFrame: number; midi: number; hzSum: number; count: number; confSum: number } | null = null;
  const flush = () => {
    if (!cur) return;
    notes.push({
      startSec: Math.round(frames[cur.startFrame]!.timeSec * 1000) / 1000,
      endSec: Math.round((frames[cur.lastFrame]!.timeSec + hop / sampleRate) * 1000) / 1000,
      midi: cur.midi,
      hz: Math.round((cur.hzSum / cur.count) * 1000) / 1000,
      confidence: Math.round((cur.confSum / cur.count) * 10000) / 10000,
    });
    cur = null;
  };
  for (const fr of frames) {
    if (fr.midi === null) { flush(); continue; }
    const rounded = Math.round(fr.midi);
    if (cur && cur.midi === rounded && fr.frame === cur.lastFrame + 1) {
      cur.lastFrame = fr.frame; cur.hzSum += fr.hz!; cur.count++; cur.confSum += fr.confidence;
    } else {
      flush();
      cur = { startFrame: fr.frame, lastFrame: fr.frame, midi: rounded, hzSum: fr.hz!, count: 1, confSum: fr.confidence };
    }
  }
  flush();
  return Object.freeze({
    frames: Object.freeze(frames),
    notes: Object.freeze(notes.map((n) => Object.freeze(n))),
    method: "Normalized autocorrelation per Hann-windowed frame with parabolic lag interpolation and RMS gate.",
    limitations: "Monophonic only; chords/noise yield unreliable or absent pitch. Not a replacement for the optional Basic Pitch polyphonic adapter; no neural model or weights are bundled.",
  });
}
