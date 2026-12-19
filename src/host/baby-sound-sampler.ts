/**
 * Simon Baby Sound — host-owned 12-bit multivoice sampler.
 * Pure offline processing; raw sample arrays never cross the Simon interpreter.
 * Browser + Node pure (zero node:*, eval, Function).
 */
import { BabySoundError } from "../baby/sound/presets.js";

const bad = (code: string, msg: string): never => { throw new BabySoundError(code, msg); };
const isInt = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x);

export const SAMPLER_LIMITS = Object.freeze({
  maxVoices: 8,
  maxSlots: 32,
  maxFramesPerSlot: 48_000 * 30,
  maxTotalFrames: 48_000 * 60,
  minSampleRate: 8_000,
  maxSampleRate: 96_000,
  bits: 12,
  levels: 4096,
});

export interface SampleSlot {
  readonly id: string;
  readonly sampleRate: number;
  readonly channels: 1;
  readonly frames: number;
  readonly data: Float32Array; // host-owned, 12-bit quantized, dequantized to float
  readonly peak: number;
}

/** Quantize float samples to signed 12-bit levels (with optional dither off by default, deterministic). */
export function quantize12(input: ArrayLike<number>): Float32Array {
  const out = new Float32Array(input.length);
  const maxLevel = 2047;
  for (let i = 0; i < input.length; i++) {
    const v = input[i]!;
    if (!Number.isFinite(v)) bad("INVALID_SAMPLE", `sample ${i} must be finite, got ${String(v)}`);
    const clamped = Math.max(-1, Math.min(1, v));
    const q = Math.round(clamped * maxLevel) / maxLevel;
    out[i] = q;
  }
  return out;
}

export interface SamplerBank {
  readonly slots: ReadonlyMap<string, SampleSlot>;
  readonly totalFrames: number;
}

export function createSamplerBank(): { bank: SamplerBank; addSlot: (s: Omit<SampleSlot, "data" | "frames" | "peak"> & { readonly samples: ArrayLike<number> }) => SampleSlot } {
  const slots = new Map<string, SampleSlot>();
  let total = 0;
  return {
    bank: { slots, get totalFrames() { return total; } } as SamplerBank,
    addSlot(init) {
      if (!init.id) bad("INVALID_SAMPLE", "slot id required");
      if (slots.has(init.id)) bad("INVALID_SAMPLE", `duplicate slot '${init.id}'`);
      if (slots.size >= SAMPLER_LIMITS.maxSlots) bad("SAMPLER_LIMIT", "slot limit exceeded");
      if (!isInt(init.sampleRate) || init.sampleRate < SAMPLER_LIMITS.minSampleRate || init.sampleRate > SAMPLER_LIMITS.maxSampleRate) bad("INVALID_SAMPLE_RATE", `sampleRate must be integer in [8000, 96000]`);
      if (init.channels !== 1) bad("INVALID_SAMPLE", "only mono slots in Stage B");
      const len = init.samples.length;
      if (!isInt(len) || len < 1 || len > SAMPLER_LIMITS.maxFramesPerSlot) bad("SAMPLER_LIMIT", `slot frames must be in [1, ${SAMPLER_LIMITS.maxFramesPerSlot}]`);
      if (total + len > SAMPLER_LIMITS.maxTotalFrames) bad("SAMPLER_LIMIT", "total sampler memory bound exceeded");
      const data = quantize12(init.samples);
      let peak = 0; for (const v of data) peak = Math.max(peak, Math.abs(v));
      const slot: SampleSlot = Object.freeze({ id: init.id, sampleRate: init.sampleRate, channels: 1, frames: len, data, peak });
      slots.set(init.id, slot); total += len;
      return slot;
    },
  };
}

export interface SliceSpec { readonly start: number; readonly end: number }

export function sliceSlot(slot: SampleSlot, count: number): SliceSpec[] {
  if (!isInt(count) || count < 1 || count > 64) bad("INVALID_SLICE", "slice count must be integer in [1, 64]");
  const out: SliceSpec[] = [];
  const per = Math.floor(slot.frames / count);
  if (per < 1) bad("INVALID_SLICE", "slice count exceeds frames");
  for (let i = 0; i < count; i++) out.push(Object.freeze({ start: i * per, end: i === count - 1 ? slot.frames : (i + 1) * per }));
  return out;
}

export interface PlaybackSpec {
  readonly slotId: string;
  readonly startFrame: number; // output frame
  readonly rate: number; // playback rate multiplier (pitch), finite in [0.125, 8]
  readonly reverse?: boolean;
  readonly loop?: { readonly start: number; readonly end: number }; // sample indices
  readonly slice?: SliceSpec;
  readonly gain?: number; // [0, 2]
  readonly filterCoeff?: number; // one-pole lowpass coeff in [0,1]; 1 = bypass
  readonly interpolation?: "linear" | "hold"; // resampling character; hold = vintage zero-order-hold grit, default linear
  readonly attackFrames?: number;
  readonly releaseFrames?: number;
}

/** Render sampler voices into a mono mix buffer (bounded, deterministic). */
export function renderSamplerVoices(
  bank: SamplerBank,
  voices: readonly PlaybackSpec[],
  totalFrames: number,
  maxVoices = SAMPLER_LIMITS.maxVoices,
): { samples: Float64Array; clipped: number; peak: number } {
  if (!isInt(totalFrames) || totalFrames < 1 || totalFrames > 48_000 * 30) bad("INVALID_TIMING", "totalFrames out of bounds");
  if (!Array.isArray(voices)) bad("INVALID_TIMING", "voices must be an array");
  // Packet bound is simultaneous voices: sweep scheduled windows first so a
  // long resequenced arrangement (many sequential slices) is legal while a
  // genuinely over-polyphonic stack still refuses. Voice end is estimated
  // from slice length / rate (+8 interpolation margin); looped voices drone
  // to the window end, matching the render loop below.
  {
    const marks: { f: number; d: number }[] = [];
    for (const v of voices) {
      const slotGot = bank.slots.get(v.slotId);
      if (slotGot === undefined) throw new BabySoundError("UNKNOWN_SLOT", `unknown sampler slot '${v.slotId}'`);
      if (typeof v.rate !== "number" || !Number.isFinite(v.rate) || v.rate < 0.125 || v.rate > 8) bad("INVALID_RATE", "rate must be finite in [0.125, 8]");
      const slice = v.slice ?? { start: 0, end: slotGot.frames };
      if (slice.start < 0 || slice.end > slotGot.frames || slice.end <= slice.start) bad("INVALID_SLICE", "slice out of range");
      if (v.loop && (v.loop.start < slice.start || v.loop.end > slice.end || v.loop.end <= v.loop.start)) bad("INVALID_LOOP", "loop must lie within slice");
      if (!isInt(v.startFrame) || v.startFrame < 0 || v.startFrame >= totalFrames) bad("INVALID_TIMING", "startFrame out of range");
      const end = v.loop
        ? totalFrames
        : Math.min(totalFrames, v.startFrame + Math.ceil((slice.end - slice.start) / v.rate) + 8);
      marks.push({ f: v.startFrame, d: 1 }, { f: end, d: -1 });
    }
    marks.sort((x, y) => x.f - y.f || x.d - y.d);
    let cur = 0, peak = 0;
    for (const m of marks) { cur += m.d; peak = Math.max(peak, cur); }
    if (peak > maxVoices) bad("POLYPHONY_LIMIT", `sampler voices exceed max ${maxVoices} (scheduled simultaneous peak ${peak})`);
  }
  const mix = new Float64Array(totalFrames);
  for (const v of voices) {
    const slotGot = bank.slots.get(v.slotId);
    if (slotGot === undefined) throw new BabySoundError("UNKNOWN_SLOT", `unknown sampler slot '${v.slotId}'`);
    const slot: SampleSlot = slotGot;
    if (typeof v.rate !== "number" || !Number.isFinite(v.rate) || v.rate < 0.125 || v.rate > 8) bad("INVALID_RATE", "rate must be finite in [0.125, 8]");
    const gain = v.gain ?? 0.5;
    if (typeof gain !== "number" || !Number.isFinite(gain) || gain < 0 || gain > 2) bad("INVALID_PARAMETER", "gain must be finite in [0,2]");
    const coeff = v.filterCoeff ?? 1;
    if (typeof coeff !== "number" || !Number.isFinite(coeff) || coeff < 0 || coeff > 1) bad("INVALID_PARAMETER", "filterCoeff must be finite in [0,1]");
    if (v.interpolation !== undefined && v.interpolation !== "linear" && v.interpolation !== "hold") bad("INVALID_INTERPOLATION", `interpolation must be "linear" or "hold", got ${String(v.interpolation)}`);
    const slice = v.slice ?? { start: 0, end: slot.frames };
    if (slice.start < 0 || slice.end > slot.frames || slice.end <= slice.start) bad("INVALID_SLICE", "slice out of range");
    const loop = v.loop;
    if (loop && (loop.start < slice.start || loop.end > slice.end || loop.end <= loop.start)) bad("INVALID_LOOP", "loop must lie within slice");
    // sample count bounded by output window / rate without overflow
    let lp = 0;
    const attack = v.attackFrames ?? 0, release = v.releaseFrames ?? 0;
    if (!isInt(v.startFrame) || v.startFrame < 0 || v.startFrame >= totalFrames) bad("INVALID_TIMING", "startFrame out of range");
    const holdInterp = v.interpolation === "hold";
    let pos = v.reverse ? slice.end - 1 : slice.start;
    let dir = v.reverse ? -1 : 1;
    for (let f = v.startFrame; f < totalFrames; f++) {
      if (loop) {
        if (dir > 0 && pos >= loop.end) pos = loop.start + (pos - loop.end);
        else if (dir < 0 && pos < loop.start) pos = loop.end - 1 - (loop.start - 1 - pos);
      }
      if (pos < slice.start || pos >= slice.end) {
        if (loop) { pos = v.reverse ? loop.end - 1 : loop.start; }
        else break;
      }
      const i0 = Math.floor(pos);
      const frac = pos - i0;
      const a = slot.data[Math.max(0, Math.min(slot.frames - 1, i0))]!;
      const bIdx = v.reverse ? i0 - 1 : i0 + 1;
      const b = slot.data[Math.max(slice.start, Math.min(slice.end - 1, bIdx))]!;
      let s = (holdInterp ? a : a + (b - a) * frac) * gain;
      // one-pole lowpass
      lp += coeff * (s - lp);
      s = coeff === 1 ? s : lp;
      // envelope ramps (linear, bounded)
      const t = f - v.startFrame;
      let env = 1;
      if (attack > 0 && t < attack) env = t / attack;
      // release applied by caller via gain window: last releaseFrames of slot playback fade if loop absent
      if (!loop && release > 0) {
        const remaining = Math.floor((slice.end - slice.start) / v.rate) - t;
        if (remaining >= 0 && remaining < release) env *= Math.max(0, remaining / release);
      }
      mix[f]! += s * env;
      pos += dir * v.rate;
      if (!loop && (pos < slice.start || pos >= slice.end)) {
        // allow final interpolation sample then stop next iteration
        if (pos < slice.start - v.rate || pos > slice.end + v.rate) break;
      }
    }
  }
  let clipped = 0, peak = 0;
  for (let i = 0; i < mix.length; i++) {
    const v = mix[i]!;
    if (!Number.isFinite(v)) bad("NON_FINITE_SAMPLE", `non-finite sample at ${i}`);
    peak = Math.max(peak, Math.abs(v));
    if (v > 1) { mix[i] = 1; clipped++; } else if (v < -1) { mix[i] = -1; clipped++; }
  }
  return { samples: mix, clipped, peak };
}

/** Deterministic original factory drum samples (synthesized, 12-bit character). */
export function factoryDrumSamples(sampleRate: number): ReadonlyMap<string, Float32Array> {
  const mk = (secs: number, fn: (t: number, i: number) => number) => {
    const n = Math.floor(secs * sampleRate);
    const arr = new Float32Array(n);
    for (let i = 0; i < n; i++) arr[i] = fn(i / sampleRate, i);
    return arr;
  };
  let seed = 1234567;
  const noise = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x3fffffff - 1; };
  const kick = mk(0.28, (t) => Math.sin(2 * Math.PI * (55 * Math.exp(-t * 9) + 38) * t) * Math.exp(-t * 11) * 0.95);
  const snare = mk(0.22, (t) => (noise() * 0.8 * Math.exp(-t * 22) + Math.sin(2 * Math.PI * 185 * t) * Math.exp(-t * 30) * 0.5));
  const hat = mk(0.09, (t) => { seed = (seed * 1664525 + 1013904223) >>> 0; const n = seed / 2147483648 - 1; return n * Math.exp(-t * 65) * 0.6; });
  const clap = mk(0.3, (t) => { const burst = (t < 0.012 || (t > 0.025 && t < 0.037) || (t > 0.05 && t < 0.062)) ? 1 : 0.25; return noise() * burst * Math.exp(-t * 14) * 0.75 + Math.sin(2 * Math.PI * 320 * t) * Math.exp(-t * 40) * 0.15; });
  return new Map([["factory_kick", quantize12(kick)], ["factory_snare", quantize12(snare)], ["factory_hat", quantize12(hat)], ["factory_clap", quantize12(clap)]]);
}

// ---------------------------------------------------------------------------
// Stage B continuation: time-stretch (OLA), granular cloud, stutter.
// Texture-grade processing with explicit bounds; not transient-perfect warp.
// ---------------------------------------------------------------------------

const hann = (n: number, i: number) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / Math.max(1, n - 1));

/**
 * Overlap-add time stretch. factor > 1 = longer/slower (pitch preserved,
 * texture-grade). Output length ≈ input * factor, bounded.
 */
export function timeStretchSamples(data: ArrayLike<number>, factor: number, window = 1024): Float32Array {
  if (typeof factor !== "number" || !Number.isFinite(factor) || factor < 0.25 || factor > 4) bad("INVALID_STRETCH", "factor must be finite in [0.25, 4]");
  if (!isInt(window) || window < 64 || window > 16384) bad("INVALID_STRETCH", "window must be integer in [64, 16384]");
  if (data.length < window) bad("INVALID_STRETCH", "input shorter than window");
  const outLen = Math.min(SAMPLER_LIMITS.maxFramesPerSlot, Math.floor(data.length * factor));
  const out = new Float32Array(outLen);
  const wsum = new Float64Array(outLen);
  const hop = Math.floor(window / 4);
  for (let g = 0; g * hop < outLen; g++) {
    const outPos = g * hop;
    const inPos = Math.floor(outPos / factor);
    for (let i = 0; i < window && outPos + i < outLen; i++) {
      const src = inPos + i;
      if (src < 0 || src >= data.length) continue;
      const w = hann(window, i);
      out[outPos + i]! += data[src]! * w;
      wsum[outPos + i]! += w;
    }
  }
  for (let i = 0; i < outLen; i++) if (wsum[i]! > 1e-6) out[i] = out[i]! / wsum[i]!;
  return out;
}

/** Tempo warp: pitch-preserving time-stretch of a loop/buffer from one tempo to another.
 * factor = fromBpm / toBpm through bounded OLA; refuses warps outside the 0.25..4
 * stretch range or outside the 20..300 BPM musical range. Deterministic.
 */
export function warpToTempo(data: ArrayLike<number>, fromBpm: number, toBpm: number, window = 1024): Float32Array {
  for (const [label, bpm] of [["fromBpm", fromBpm], ["toBpm", toBpm]] as const) {
    if (typeof bpm !== "number" || !Number.isFinite(bpm) || bpm < 20 || bpm > 300) {
      bad("INVALID_TEMPO", `${label} must be finite in [20, 300], got ${String(bpm)}`);
    }
  }
  const factor = (fromBpm as number) / (toBpm as number);
  if (factor < 0.25 || factor > 4) {
    bad("TEMPO_RANGE", `tempo warp ${fromBpm}->${toBpm} needs factor ${factor.toFixed(3)}, outside [0.25, 4]`);
  }
  return timeStretchSamples(data, factor, window);
}

export interface GranularSpec {
  readonly outFrames: number;
  readonly grainFrames?: number; // default 2048
  readonly seed: number; // explicit safe integer
  readonly rate?: number; // grain playback rate [0.25, 4]
}

/** Granular cloud: seeded grains drawn across the whole buffer, Hann-windowed OLA. */
export function renderGranularCloud(data: ArrayLike<number>, spec: GranularSpec): Float32Array {
  if (!isInt(spec.outFrames) || spec.outFrames < 1 || spec.outFrames > SAMPLER_LIMITS.maxFramesPerSlot) bad("INVALID_GRANULAR", "outFrames out of bounds");
  if (!isInt(spec.seed)) bad("INVALID_GRANULAR", "granular seed must be explicit safe integer");
  const grain = spec.grainFrames ?? 2048;
  if (!isInt(grain) || grain < 64 || grain > 16384) bad("INVALID_GRANULAR", "grainFrames must be integer in [64, 16384]");
  const rate = spec.rate ?? 1;
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0.25 || rate > 4) bad("INVALID_GRANULAR", "rate must be finite in [0.25, 4]");
  if (data.length < 64) bad("INVALID_GRANULAR", "input too short for granular");
  let a = spec.seed >>> 0;
  const rnd = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
  const out = new Float32Array(spec.outFrames);
  const hop = Math.max(64, Math.floor(grain / 4));
  for (let pos = 0; pos < spec.outFrames; pos += hop) {
    const srcPos = Math.floor(rnd() * Math.max(1, data.length - grain));
    const srcRate = rate * (0.94 + rnd() * 0.12); // slight detune cloud
    for (let i = 0; i < grain && pos + i < spec.outFrames; i++) {
      const src = srcPos + Math.floor(i * srcRate);
      if (src >= data.length) break;
      out[pos + i]! += data[src]! * hann(grain, i) * 0.7;
    }
  }
  return out;
}

/** Stutter: repeat a slice `repeats` times (hard edits are the point). */
export function renderStutter(data: ArrayLike<number>, slice: SliceSpec, repeats: number): Float32Array {
  if (!isInt(repeats) || repeats < 1 || repeats > 64) bad("INVALID_STUTTER", "repeats must be integer in [1, 64]");
  if (slice.start < 0 || slice.end > data.length || slice.end <= slice.start) bad("INVALID_STUTTER", "slice out of range");
  const len = slice.end - slice.start;
  if (len * repeats > SAMPLER_LIMITS.maxFramesPerSlot) bad("SAMPLER_LIMIT", "stutter output exceeds bound");
  const out = new Float32Array(len * repeats);
  for (let r = 0; r < repeats; r++) for (let i = 0; i < len; i++) out[r * len + i] = data[slice.start + i]!;
  return out;
}
