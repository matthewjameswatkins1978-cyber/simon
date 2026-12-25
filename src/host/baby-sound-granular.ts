/**
 * Simon Baby Sound — Clouds-inspired granular buffer/freeze processor
 * (SIMON-SOUND-REUSE-001).
 *
 * Grain scheduling, per-grain windowing, overlap-add, deterministic seed and
 * freeze-buffer semantics are inspired by Mutable Instruments Clouds (MIT,
 * Copyright 2014 Emilie Gillet): grain.h / granular_sample_player.h /
 * diffuser.h ideas adapted into SIMON's own bounded block processor. This is
 * not a port of Clouds, uses no Clouds resources or trademarks, and only
 * accepts user-authorised buffers or generated non-recording test signals.
 * See THIRD_PARTY_NOTICES.md.
 */

import { BabySoundError } from "../baby/sound/presets.js";

const bad = (code: string, msg: string): never => { throw new BabySoundError(code, msg); };
const isInt = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x);

export const GRANULAR_LIMITS = Object.freeze({
  minSampleRate: 8_000,
  maxSampleRate: 96_000,
  defaultSampleRate: 48_000,
  maxBlockFrames: 8192,
  maxBufferSeconds: 8,
  defaultBufferSeconds: 2,
  maxGrains: 64,
  defaultMaxGrains: 24,
  maxSourceSamples: 96_000 * 8,
  minSizeMs: 5,
  maxSizeMs: 500,
  minDensity: 0.5,
  maxDensity: 100,
});

export interface GranularConfig {
  readonly sampleRate: number;
  readonly maxBlockFrames: number;
  readonly bufferSeconds?: number;
  readonly maxGrains?: number;
  readonly seed?: number;
}

export interface GranularParameters {
  readonly position: number; // 0 oldest .. 1 newest within available buffer
  readonly sizeMs: number;
  readonly density: number; // grains per second
  readonly pitchSemitones: number;
  readonly window: number; // 0 triangle .. 1 Hann
  readonly positionSpread: number; // 0..1 fraction of available span
  readonly stereoSpread: number; // 0..1
  readonly mix: number; // 0..1 dry/wet
}

export interface GranularState {
  readonly sampleRate: number;
  readonly maxBlockFrames: number;
  readonly memoryBytes: number;
  readonly latencySamples: number;
  readonly tailSeconds: number;
  readonly frozen: boolean;
  readonly activeGrains: number;
  readonly maxGrains: number;
  readonly availableFrames: number;
  readonly bufferFrames: number;
  readonly seed: number;
  readonly params: Readonly<GranularParameters>;
}

export interface GranularProcessor {
  readonly config: GranularConfig;
  prepare(): void;
  reset(): void;
  loadSource(samples: ArrayLike<number>): number;
  setFrozen(frozen: boolean): void;
  setParameter<K extends keyof GranularParameters>(name: K, value: number): void;
  getParameter<K extends keyof GranularParameters>(name: K): number;
  process(left: Float32Array, right: Float32Array | null, frames: number): void;
  getState(): GranularState;
}

interface GrainSlot {
  active: boolean;
  readPos: number;
  increment: number;
  phase: number;
  phaseInc: number;
  gainL: number;
  gainR: number;
}

const PARAM_SPECS: Readonly<Record<keyof GranularParameters, { min: number; max: number; def: number }>> = Object.freeze({
  position: { min: 0, max: 1, def: 0.5 },
  sizeMs: { min: GRANULAR_LIMITS.minSizeMs, max: GRANULAR_LIMITS.maxSizeMs, def: 80 },
  density: { min: GRANULAR_LIMITS.minDensity, max: GRANULAR_LIMITS.maxDensity, def: 12 },
  pitchSemitones: { min: -24, max: 24, def: 0 },
  window: { min: 0, max: 1, def: 0.7 },
  positionSpread: { min: 0, max: 1, def: 0.1 },
  stereoSpread: { min: 0, max: 1, def: 0.5 },
  mix: { min: 0, max: 1, def: 1 },
});

export function createGranularProcessor(config: GranularConfig): GranularProcessor {
  if (!config || typeof config !== "object") bad("INVALID_GRANULAR", "granular config must be an object");
  const sr = config.sampleRate;
  if (!Number.isFinite(sr) || sr < GRANULAR_LIMITS.minSampleRate || sr > GRANULAR_LIMITS.maxSampleRate) bad("INVALID_SAMPLE_RATE", "sampleRate out of bounds");
  if (!isInt(config.maxBlockFrames) || config.maxBlockFrames < 1 || config.maxBlockFrames > GRANULAR_LIMITS.maxBlockFrames) bad("INVALID_BLOCK_SIZE", "maxBlockFrames out of bounds");
  const bufferSeconds = config.bufferSeconds ?? GRANULAR_LIMITS.defaultBufferSeconds;
  if (!Number.isFinite(bufferSeconds) || bufferSeconds <= 0 || bufferSeconds > GRANULAR_LIMITS.maxBufferSeconds) bad("INVALID_GRANULAR", `bufferSeconds must be in (0, ${GRANULAR_LIMITS.maxBufferSeconds}]`);
  const maxGrainsCfg = config.maxGrains ?? GRANULAR_LIMITS.defaultMaxGrains;
  if (!isInt(maxGrainsCfg) || maxGrainsCfg < 1 || maxGrainsCfg > GRANULAR_LIMITS.maxGrains) bad("INVALID_GRANULAR", `maxGrains must be integer in [1, ${GRANULAR_LIMITS.maxGrains}]`);
  const seed = (config.seed ?? 1) >>> 0 || 1;
  const bufferFrames = Math.max(64, Math.round(bufferSeconds * sr));
  const buffer = new Float32Array(bufferFrames);
  const grains: GrainSlot[] = Array.from({ length: maxGrainsCfg }, () => ({
    active: false, readPos: 0, increment: 1, phase: 0, phaseInc: 0, gainL: 1, gainR: 1,
  }));
  const params: GranularParameters = {
    position: PARAM_SPECS.position.def,
    sizeMs: PARAM_SPECS.sizeMs.def,
    density: PARAM_SPECS.density.def,
    pitchSemitones: PARAM_SPECS.pitchSemitones.def,
    window: PARAM_SPECS.window.def,
    positionSpread: PARAM_SPECS.positionSpread.def,
    stereoSpread: PARAM_SPECS.stereoSpread.def,
    mix: PARAM_SPECS.mix.def,
  };
  let prepared = false;
  let frozen = false;
  let writePos = 0;
  let availableFrames = 0;
  let sampleCounter = 0;
  let nextGrainAt = 0;
  let rngState = seed;

  const nextRandom01 = (): number => {
    let x = rngState >>> 0;
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    rngState = x >>> 0 || 1;
    return rngState / 0xffffffff;
  };

  const spawnGrain = (): void => {
    if (availableFrames <= 0) return;
    let slot: GrainSlot | null = null;
    for (const g of grains) { if (!g.active) { slot = g; break; } }
    if (!slot) return;
    const grainFrames = Math.max(8, Math.min(bufferFrames, Math.round((params.sizeMs / 1000) * sr)));
    const usableSpan = Math.max(1, availableFrames - Math.min(availableFrames, grainFrames));
    const jitter = (nextRandom01() * 2 - 1) * params.positionSpread * usableSpan;
    const oldest = writePos - availableFrames;
    let start = oldest + params.position * usableSpan + jitter;
    // wrap into ring
    start = ((start % bufferFrames) + bufferFrames) % bufferFrames;
    const panRand = nextRandom01() * 2 - 1;
    const pan = panRand * params.stereoSpread;
    const angle = ((pan + 1) * Math.PI) / 4;
    slot.active = true;
    slot.readPos = start;
    slot.increment = Math.pow(2, params.pitchSemitones / 12);
    slot.phase = 0;
    slot.phaseInc = 1 / grainFrames;
    // Normalize gain for expected density overlap; bounded.
    const overlapScale = 1 / Math.sqrt(Math.max(1, params.density * (params.sizeMs / 1000)));
    slot.gainL = Math.cos(angle) * overlapScale;
    slot.gainR = Math.sin(angle) * overlapScale;
  };

  const processor: GranularProcessor = {
    config,
    prepare(): void {
      if (!prepared) {
        buffer.fill(0);
        availableFrames = 0; writePos = 0; sampleCounter = 0; nextGrainAt = 0; rngState = seed;
        for (const g of grains) g.active = false;
        prepared = true;
      }
    },
    reset(): void {
      buffer.fill(0);
      availableFrames = 0; writePos = 0; sampleCounter = 0; nextGrainAt = 0; rngState = seed;
      for (const g of grains) g.active = false;
    },
    loadSource(samples: ArrayLike<number>): number {
      if (!samples || typeof samples.length !== "number" || samples.length < 1) bad("INVALID_SOURCE", "source must contain at least one sample");
      if (samples.length > GRANULAR_LIMITS.maxSourceSamples) bad("SOURCE_LIMIT", `source exceeds ${GRANULAR_LIMITS.maxSourceSamples} samples`);
      const n = Math.min(samples.length, bufferFrames);
      // copy the most recent n frames (or all if shorter)
      const start = Math.max(0, samples.length - n);
      for (let i = 0; i < n; i++) {
        const v = samples[start + i]!;
        if (!Number.isFinite(v)) bad("INVALID_SOURCE", `source contains non-finite sample at ${start + i}`);
        buffer[i] = v;
      }
      for (let i = n; i < bufferFrames; i++) buffer[i] = 0;
      writePos = n % bufferFrames;
      availableFrames = n;
      return n;
    },
    setFrozen(f: boolean): void { frozen = !!f; },
    setParameter(name, value): void {
      const spec = PARAM_SPECS[name];
      if (!spec) bad("UNKNOWN_PARAMETER", `granular processor has no parameter '${String(name)}'`);
      if (typeof value !== "number" || !Number.isFinite(value)) bad("INVALID_PARAMETER", `${String(name)} must be finite`);
      params[name] = Math.max(spec!.min, Math.min(spec!.max, value)) as never;
    },
    getParameter(name) {
      if (!(name in PARAM_SPECS)) bad("UNKNOWN_PARAMETER", `granular processor has no parameter '${String(name)}'`);
      return params[name];
    },
    process(left: Float32Array, right: Float32Array | null, frames: number): void {
      if (!prepared) bad("NOT_PREPARED", "call prepare before processing");
      if (!isInt(frames) || frames < 0 || frames > config.maxBlockFrames) bad("INVALID_BLOCK_SIZE", "frames out of bounds");
      if (!(left instanceof Float32Array) || left.length < frames) bad("INVALID_BLOCK", "left buffer invalid");
      if (right !== null && (!(right instanceof Float32Array) || right.length < frames)) bad("INVALID_BLOCK", "right buffer invalid");
      const isMono = right === null;
      for (let i = 0; i < frames; i++) {
        const dryL = left[i]!;
        const dryR = isMono ? dryL : right![i]!;
        if (!frozen) {
          buffer[writePos] = isMono ? dryL : 0.5 * (dryL + dryR);
          writePos = (writePos + 1) % bufferFrames;
          if (availableFrames < bufferFrames) availableFrames++;
        }
        if (sampleCounter >= nextGrainAt) {
          spawnGrain();
          const spacing = sr / params.density;
          const jitter = 0.8 + 0.4 * nextRandom01();
          nextGrainAt = sampleCounter + spacing * jitter;
        }
        let wetL = 0; let wetR = 0;
        for (const g of grains) {
          if (!g.active) continue;
          const p = g.phase;
          const tri = 1 - Math.abs(2 * p - 1);
          const hann = 0.5 - 0.5 * Math.cos(2 * Math.PI * p);
          const w = tri * (1 - params.window) + hann * params.window;
          const idx0 = Math.floor(g.readPos) % bufferFrames;
          const idx1 = (idx0 + 1) % bufferFrames;
          const frac = g.readPos - Math.floor(g.readPos);
          const sample = buffer[idx0]! * (1 - frac) + buffer[idx1]! * frac;
          const s = sample * w;
          wetL += s * g.gainL;
          wetR += s * g.gainR;
          g.phase += g.phaseInc;
          g.readPos += g.increment;
          while (g.readPos >= bufferFrames) g.readPos -= bufferFrames;
          while (g.readPos < 0) g.readPos += bufferFrames;
          if (g.phase >= 1) g.active = false;
        }
        const mix = params.mix;
        left[i] = dryL * (1 - mix) + wetL * mix;
        if (!isMono) right![i] = dryR * (1 - mix) + wetR * mix;
        sampleCounter++;
      }
    },
    getState(): GranularState {
      return Object.freeze({
        sampleRate: sr, maxBlockFrames: config.maxBlockFrames,
        memoryBytes: buffer.byteLength + grains.length * 64,
        latencySamples: 0, tailSeconds: params.sizeMs / 1000,
        frozen, activeGrains: grains.filter((g) => g.active).length,
        maxGrains: maxGrainsCfg, availableFrames, bufferFrames, seed,
        params: Object.freeze({ ...params }),
      });
    },
  };
  processor.prepare();
  return processor;
}
