/**
 * SIMON-SOUND-REUSE-001 measurement: CPU, typed-array memory budgets and
 * browser ESM gzip/brotli bundle sizes for the new DSP modules.
 * Quantitative measurement only; no sound-quality or real-time claim.
 */
import { build } from "esbuild";
import { gzipSync, brotliCompressSync } from "node:zlib";

import {
  EFFECT_DESCRIPTORS,
  createEffect,
  createEffectsRack,
  type EffectType,
  type EffectProcessor,
} from "../src/host/baby-sound-effects.js";
import { createOscillatorBank } from "../src/host/baby-sound-oscillators.js";
import { createGranularProcessor } from "../src/host/baby-sound-granular.js";

const SAMPLE_RATE = 48_000;
const BLOCK = 256;
const SECONDS = 1;

async function bundleBudget(entry: string): Promise<{ rawBytes: number; minifiedBytes: number; gzipBytes: number; brotliBytes: number }> {
  const res = await build({
    entryPoints: [entry], bundle: true, minify: true, format: "esm", platform: "browser", write: false,
  });
  const code = res.outputFiles[0]!.contents;
  return {
    rawBytes: code.byteLength,
    minifiedBytes: code.byteLength,
    gzipBytes: gzipSync(code, { level: 9 }).byteLength,
    brotliBytes: brotliCompressSync(code).byteLength,
  };
}

function makeInput(frames: number): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    left[i] = Math.sin((2 * Math.PI * 220 * i) / SAMPLE_RATE) * 0.3 + Math.sin((2 * Math.PI * 1100 * i) / SAMPLE_RATE) * 0.15;
    right[i] = Math.sin((2 * Math.PI * 330 * i) / SAMPLE_RATE) * 0.3 + Math.sin((2 * Math.PI * 1320 * i) / SAMPLE_RATE) * 0.15;
  }
  return { left, right };
}

function measureEffect(type: EffectType): { cpuMsPerAudioSecond: number; memoryBytes: number; peak: number; finite: boolean } {
  const fx: EffectProcessor = createEffect({ type });
  fx.prepare(SAMPLE_RATE, BLOCK);
  const input = makeInput(SECONDS * SAMPLE_RATE);
  const left = Float32Array.from(input.left);
  const right = Float32Array.from(input.right);
  // warm-up pass (separate state reset afterwards)
  fx.reset();
  const warm = new Float32Array(BLOCK);
  for (let i = 0; i < BLOCK; i++) warm[i] = Math.sin(i * 0.1) * 0.2;
  for (let n = 0; n < 8; n++) fx.process(Float32Array.from(warm), Float32Array.from(warm), BLOCK);
  fx.reset();
  const t0 = performance.now();
  for (let pos = 0; pos + BLOCK <= left.length; pos += BLOCK) {
    fx.process(left.subarray(pos, pos + BLOCK), right.subarray(pos, pos + BLOCK), BLOCK);
  }
  const elapsed = performance.now() - t0;
  let peak = 0; let finite = true;
  for (let i = 0; i < left.length; i++) {
    if (!Number.isFinite(left[i]!) || !Number.isFinite(right[i]!)) finite = false;
    peak = Math.max(peak, Math.abs(left[i]!), Math.abs(right[i]!));
  }
  return {
    cpuMsPerAudioSecond: Math.round(elapsed * 1000) / 1000,
    memoryBytes: fx.getState().memoryBytes,
    peak: Math.round(peak * 10000) / 10000,
    finite,
  };
}

const effectResults: Record<string, unknown> = {};
for (const type of EFFECT_DESCRIPTORS.map((d) => d.type)) effectResults[type] = measureEffect(type);

// Rack benchmark
const rack = createEffectsRack({
  sampleRate: SAMPLE_RATE, maxBlockFrames: BLOCK,
  inserts: { synth: [{ type: "svf", params: { freqHz: 1800, resonance: 0.3 } }, { type: "chorus" }] },
  pre: [{ type: "tape" }],
  post: [{ type: "phaser" }],
  sends: { hall: { chain: [{ type: "reverb", params: { decay: 0.6 } }], returnMix: 0.4 } },
  parallel: { branches: [{ id: "dyn", chain: [{ type: "dynamics" }], gain: 0.5 }], dry: 1 },
  master: [{ type: "dynamics" }],
});
const rackInput = makeInput(SECONDS * SAMPLE_RATE);
const rackL = Float32Array.from(rackInput.left);
const rackR = Float32Array.from(rackInput.right);
const rackWetL = new Float32Array(SECONDS * SAMPLE_RATE);
const rackWetR = new Float32Array(SECONDS * SAMPLE_RATE);
const rackT0 = performance.now();
for (let pos = 0; pos + BLOCK <= rackL.length; pos += BLOCK) {
  const block = { left: rackL.subarray(pos, pos + BLOCK), right: rackR.subarray(pos, pos + BLOCK), frames: BLOCK };
  rack.processFull("synth", block);
  rack.processSend("hall", block, { left: rackWetL.subarray(pos, pos + BLOCK), right: rackWetR.subarray(pos, pos + BLOCK), frames: BLOCK });
}
const rackElapsed = performance.now() - rackT0;
let rackPeak = 0; let rackFinite = true;
for (let i = 0; i < rackL.length; i++) {
  if (!Number.isFinite(rackL[i]!) || !Number.isFinite(rackWetL[i]!)) rackFinite = false;
  rackPeak = Math.max(rackPeak, Math.abs(rackL[i]!), Math.abs(rackWetL[i]!));
}

// Oscillator bank benchmark (3 slots + aux path)
const bank = createOscillatorBank({
  sampleRate: SAMPLE_RATE, maxBlockFrames: BLOCK, seed: 7,
  slots: [
    { type: "analog", level: 0.4, path: "main" },
    { type: "fm", level: 0.3, path: "both", fmRatio: 2, fmIndex: 2 },
    { type: "wavetable", wavetable: "saw", level: 0.3, path: "aux", phaseOffset: 0.2 },
  ],
});
const oscL = new Float32Array(SECONDS * SAMPLE_RATE); const oscR = new Float32Array(SECONDS * SAMPLE_RATE);
const auxL = new Float32Array(SECONDS * SAMPLE_RATE); const auxR = new Float32Array(SECONDS * SAMPLE_RATE);
const oscT0 = performance.now();
bank.reset();
for (let pos = 0; pos + BLOCK <= oscL.length; pos += BLOCK) {
  bank.renderBlock(220, { left: oscL.subarray(pos, pos + BLOCK), right: oscR.subarray(pos, pos + BLOCK) }, BLOCK, { left: auxL.subarray(pos, pos + BLOCK), right: auxR.subarray(pos, pos + BLOCK) });
}
const oscElapsed = performance.now() - oscT0;
let oscPeak = 0; let oscFinite = true;
for (let i = 0; i < oscL.length; i++) {
  if (!Number.isFinite(oscL[i]!) || !Number.isFinite(auxL[i]!)) oscFinite = false;
  oscPeak = Math.max(oscPeak, Math.abs(oscL[i]!), Math.abs(auxL[i]!));
}

// Granular benchmark (frozen authorised generated source)
const granular = createGranularProcessor({ sampleRate: SAMPLE_RATE, maxBlockFrames: BLOCK, bufferSeconds: 1, maxGrains: 24, seed: 5 });
const source = new Float32Array(SAMPLE_RATE);
for (let i = 0; i < source.length; i++) source[i] = Math.sin((2 * Math.PI * 220 * i) / SAMPLE_RATE) * 0.5;
granular.loadSource(source);
granular.setFrozen(true);
granular.setParameter("density", 30);
granular.setParameter("sizeMs", 70);
const gL = new Float32Array(SECONDS * SAMPLE_RATE); const gR = new Float32Array(SECONDS * SAMPLE_RATE);
const gT0 = performance.now();
granular.reset();
granular.loadSource(source);
granular.setFrozen(true);
for (let pos = 0; pos + BLOCK <= gL.length; pos += BLOCK) granular.process(gL.subarray(pos, pos + BLOCK), gR.subarray(pos, pos + BLOCK), BLOCK);
const gElapsed = performance.now() - gT0;
let gPeak = 0; let gFinite = true;
for (let i = 0; i < gL.length; i++) {
  if (!Number.isFinite(gL[i]!) || !Number.isFinite(gR[i]!)) gFinite = false;
  gPeak = Math.max(gPeak, Math.abs(gL[i]!), Math.abs(gR[i]!));
}

const bundles = {
  effects: await bundleBudget("src/host/baby-sound-effects.ts"),
  oscillators: await bundleBudget("src/host/baby-sound-oscillators.ts"),
  granular: await bundleBudget("src/host/baby-sound-granular.ts"),
  combinedDsp: await bundleBudget("src/host/baby-sound-dsp.ts"),
};

const output = {
  contract: "simon.sound.reuse.dsp-budget.v1",
  environment: {
    node: process.version,
    platform: process.platform,
    sampleRate: SAMPLE_RATE,
    blockFrames: BLOCK,
    audioSeconds: SECONDS,
  },
  effects: effectResults,
  rack: {
    cpuMsPerAudioSecond: Math.round(rackElapsed * 1000) / 1000,
    effectCount: rack.getState().effectCount,
    memoryBytes: rack.getState().memoryBytes,
    peak: Math.round(rackPeak * 10000) / 10000,
    finite: rackFinite,
  },
  oscillatorBank: {
    cpuMsPerAudioSecond: Math.round(oscElapsed * 1000) / 1000,
    memoryBytes: bank.getState().memoryBytes,
    peak: Math.round(oscPeak * 10000) / 10000,
    finite: oscFinite,
  },
  granular: {
    cpuMsPerAudioSecond: Math.round(gElapsed * 1000) / 1000,
    memoryBytes: granular.getState().memoryBytes,
    peak: Math.round(gPeak * 10000) / 10000,
    finite: gFinite,
  },
  browserBundleBudgets: bundles,
  note: "CPU timings are single-run local measurements on this host; offline DSP, not a real-time qualification or sound-quality judgement.",
};

console.log(JSON.stringify(output, null, 2));
