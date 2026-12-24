/**
 * SIMON-SOUND-REALTIME-003 performance qualification (Node host-side DSP).
 * Measures real per-block processing times at 48 kHz / 128-frame quantum
 * (deadline 2.6667 ms, half-deadline target 1.3333 ms), sustainable polyphony,
 * queue pressure, memory and optional concurrent worker (UI/graphics analog) load.
 *
 * Usage:
 *   node dist/benchmarks/realtime-qualification.js [--seconds=10] [--mode=quick|reference] [--scenario=all|complex4|simple8|scaling|queue|concurrent]
 *   Reference: node dist/benchmarks/realtime-qualification.js --mode=reference --seconds=900 --scenario=complex4
 *
 * High-resolution host timer: process.hrtime.bigint(). Audio-time workload is
 * processed as fast as possible; this is NOT a hardware/browser live run.
 */
import { Worker } from "node:worker_threads";
import {
  createRealtimeEngine,
  type RealtimeEngine,
  type RealtimeEngineConfig,
  type RealtimeEffectsConfig,
} from "../src/host/baby-sound-realtime-engine.js";

const args = new Map(process.argv.slice(2).map((a) => {
  const i = a.indexOf("=");
  return i >= 0 ? [a.slice(0, i).replace(/^--/, ""), a.slice(i + 1)] : [a.replace(/^--/, ""), "true"];
}));
const mode = String(args.get("mode") ?? "quick");
const scenario = String(args.get("scenario") ?? "all");
const seconds = Number(args.get("seconds") ?? (mode === "reference" ? 900 : 10));
const SAMPLE_RATE = 48_000;
const BLOCK = 128;
const DEADLINE_MS = (BLOCK / SAMPLE_RATE) * 1000;
const HALF_DEADLINE_MS = DEADLINE_MS / 2;
if (!Number.isFinite(seconds) || seconds <= 0) { console.error("--seconds must be positive"); process.exit(2); }

function nowMs(): number {
  // bigint nanoseconds -> ms float
  const t = process.hrtime.bigint();
  return Number(t / 1000n) / 1000; // microsecond precision adequate; better use full division
}

function hrMs(start: bigint, end: bigint): number {
  return Number(end - start) / 1e6;
}

function percentile(sorted: Float64Array, q: number): number {
  if (sorted.length === 0) return 0;
  const j = q * (sorted.length - 1);
  const lo = Math.floor(j);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo]! + (j - lo) * (sorted[hi]! - sorted[lo]!);
}

function summarize(times: Float64Array): Record<string, number | boolean> {
  const n = times.length;
  if (n === 0) return { count: 0 };
  const sorted = Float64Array.from(times).sort();
  let sum = 0; let sumSq = 0;
  for (let i = 0; i < n; i++) { sum += times[i]!; sumSq += times[i]! * times[i]!; }
  const mean = sum / n;
  const variance = n > 1 ? Math.max(0, (sumSq - (sum * sum) / n) / (n - 1)) : 0;
  let misses = 0; let halfMisses = 0;
  for (let i = 0; i < n; i++) { if (times[i]! > DEADLINE_MS) misses++; if (times[i]! > HALF_DEADLINE_MS) halfMisses++; }
  const r = (x: number): number => Math.round(x * 1e4) / 1e4;
  return {
    count: n,
    minMs: r(sorted[0]!),
    meanMs: r(mean),
    sdMs: r(Math.sqrt(variance)),
    p50Ms: r(percentile(sorted, 0.5)),
    p90Ms: r(percentile(sorted, 0.9)),
    p95Ms: r(percentile(sorted, 0.95)),
    p99Ms: r(percentile(sorted, 0.99)),
    maxMs: r(sorted[n - 1]!),
    deadlineMs: r(DEADLINE_MS),
    halfDeadlineMs: r(HALF_DEADLINE_MS),
    deadlineMisses: misses,
    overHalfDeadlineCount: halfMisses,
    p99BelowHalfDeadline: percentile(sorted, 0.99) < HALF_DEADLINE_MS,
    noDeadlineMisses: misses === 0,
  };
}

const EFFECTS: RealtimeEffectsConfig = {
  inserts: [
    { type: "svf", params: { freqHz: 2200, resonance: 0.25, drive: 0.1 } },
    { type: "chorus", mix: 0.35, params: { rateHz: 0.3, depth: 0.8, feedback: 0.2 } },
  ],
  sends: {
    hall: { chain: [{ type: "reverb", params: { decay: 0.55, damping: 0.9, output: 0.6 } }], returnMix: 0.28 },
  },
  master: [
    { type: "tape", params: { drive: 0.45, soften: 0.5, tone: 0.6, output: 0.5 } },
    { type: "dynamics", params: { threshold: 0.7, ratio: 0.4, output: 0.1, limiter: 1 } },
  ],
};

function makeEngine(patchId: string, maxVoices: number): RealtimeEngine {
  const cfg: RealtimeEngineConfig = {
    sampleRate: SAMPLE_RATE, maxBlockFrames: BLOCK, maxVoices, seed: 11, patchId,
    effects: EFFECTS,
    granular: { enabled: false, bufferSeconds: 1, seed: 5 },
  };
  return createRealtimeEngine(cfg);
}

function setupScenario(name: string, maxVoices: number): RealtimeEngine {
  const engine = makeEngine(name === "complex4" ? "house_synth" : "bass_synth", maxVoices);
  let keys: number[];
  if (name === "complex4") {
    keys = [60, 64, 67, 72];
  } else {
    // simpler voices: bass_synth with only the analogue slot enabled
    engine.setControl("synth.slot1.enabled", false);
    keys = [36, 38, 40, 41, 43, 45, 47, 48];
  }
  keys.forEach((key, i) => {
    engine.enqueueEvent({ kind: "noteOn", seq: i + 1, channel: 0, key, value: 105, onsetSample: 0, sourceId: "bench" });
  });
  return engine;
}

function measureScenario(engine: RealtimeEngine, blocks: number, warmupBlocks: number, mutateEveryBlocks = 0): Record<string, unknown> {
  const l = new Float32Array(BLOCK);
  const r = new Float32Array(BLOCK);
  // warm-up (declared, excluded)
  for (let b = 0; b < warmupBlocks; b++) engine.process(l, r, BLOCK);
  const times = new Float64Array(blocks);
  let seq = 1000;
  const startMem = process.memoryUsage();
  for (let b = 0; b < blocks; b++) {
    if (mutateEveryBlocks > 0 && b % mutateEveryBlocks === 0) {
      // harmless live parameter event / modulation change during measurement
      engine.enqueueEvent({ kind: "parameter", seq: seq++, target: "engine.modulation", value: 0.2 + 0.2 * Math.sin(b / 50), sourceId: "bench" });
      if (b % (mutateEveryBlocks * 4) === 0) engine.setControl("fx.insert.0.svf.freqHz", 1200 + (b % 3000));
    }
    const t0 = process.hrtime.bigint();
    engine.process(l, r, BLOCK);
    const t1 = process.hrtime.bigint();
    times[b] = hrMs(t0, t1);
  }
  const endMem = process.memoryUsage();
  const st = engine.getState();
  let peak = 0;
  for (let i = 0; i < BLOCK; i++) peak = Math.max(peak, Math.abs(l[i]!), Math.abs(r[i]!));
  return {
    timing: summarize(times),
    audioSeconds: Math.round((blocks * BLOCK / SAMPLE_RATE) * 1000) / 1000,
    activeVoices: st.activeVoices,
    peak: Math.round(peak * 1e4) / 1e4,
    finite: l.every((x) => Number.isFinite(x)) && r.every((x) => Number.isFinite(x)),
    engineMemoryBytes: st.memoryBytes,
    nodeMemoryDeltaBytes: { heapUsed: endMem.heapUsed - startMem.heapUsed, external: endMem.external - startMem.external, rss: endMem.rss - startMem.rss },
    counts: st.counts,
    queue: st.queue,
  };
}

const blocks = Math.max(1, Math.round((seconds * SAMPLE_RATE) / BLOCK));
const warmup = 64;
const out: Record<string, unknown> = {
  contract: "simon.sound.realtime.node-qualification.v1",
  environment: { node: process.version, platform: process.platform, sampleRate: SAMPLE_RATE, blockFrames: BLOCK, deadlineMs: DEADLINE_MS, halfDeadlineMs: HALF_DEADLINE_MS, timer: "process.hrtime.bigint", note: "Host-side Node DSP measurement on audio-time workload processed as fast as possible; not a live hardware/browser qualification." },
  mode, requestedAudioSeconds: seconds, warmupBlocks: warmup,
};

if (scenario === "all" || scenario === "complex4") {
  const engine = setupScenario("complex4", 12);
  out.complex4 = measureScenario(engine, blocks, warmup, 128);
  engine.panic();
}
if (scenario === "all" || scenario === "simple8") {
  const engine = setupScenario("simple8", 16);
  out.simple8 = measureScenario(engine, blocks, warmup, 128);
  engine.panic();
}
if (scenario === "all" || scenario === "scaling") {
  const scalingSeconds = mode === "reference" ? Math.min(seconds, 20) : Math.min(seconds, 5);
  const sBlocks = Math.max(1, Math.round((scalingSeconds * SAMPLE_RATE) / BLOCK));
  const scaling: Record<string, unknown> = {};
  for (const voices of [4, 8, 12, 16, 24, 32]) {
    const engine = makeEngine("house_synth", 40);
    // trigger exactly `voices` complex house_synth voices
    for (let i = 0; i < voices; i++) engine.enqueueEvent({ kind: "noteOn", seq: 500 + i, channel: 0, key: 36 + i, value: 100, onsetSample: 0, sourceId: "bench" });
    const result = measureScenario(engine, sBlocks, warmup);
    const timing = result.timing as Record<string, unknown>;
    scaling[`complex_${voices}`] = {
      voices: engine.getState().activeVoices, p99Ms: timing.p99Ms, meanMs: timing.meanMs, maxMs: timing.maxMs,
      deadlineMisses: timing.deadlineMisses, p99BelowHalfDeadline: timing.p99BelowHalfDeadline, noDeadlineMisses: timing.noDeadlineMisses,
      audioSeconds: result.audioSeconds, memoryBytes: result.engineMemoryBytes,
    };
    engine.panic();
  }
  out.scalingComplex = scaling;
}
if (scenario === "all" || scenario === "queue") {
  const engine = makeEngine("house_synth", 8);
  // bounded queue pressure: capacity 512, overflow dropNew, dispatch burst at sample offsets
  const events = 900;
  let accepted = 0; let rejected = 0;
  for (let i = 0; i < events; i++) {
    const r = engine.enqueueEvent({ kind: "noteOn", seq: i + 1, channel: 0, key: 48 + (i % 24), value: 90, onsetSample: i % 512, sourceId: "burst" });
    if (r.accepted) accepted++; else rejected++;
  }
  const qBefore = engine.getState().queue;
  const l = new Float32Array(BLOCK), r = new Float32Array(BLOCK);
  for (let b = 0; b < 8; b++) engine.process(l, r, BLOCK);
  const qAfter = engine.getState().queue;
  out.queuePressure = {
    eventsSubmitted: events, accepted, rejected, capacity: qBefore.capacity, maxPending: Math.max(qBefore.maxPending, qAfter.maxPending),
    processed: qAfter.processed, overflowDropped: qAfter.overflowDropped, pendingAfter: qAfter.pending,
    bounded: qAfter.maxPending <= qBefore.capacity, outputFinite: l.every((x) => Number.isFinite(x)),
  };
  engine.panic();
}
if (scenario === "all" || scenario === "concurrent") {
  // Concurrent worker thread approximates browser main-thread interface/graphics activity competing for CPU.
  const loadWorker = new Worker(`
    const { parentPort } = require('node:worker_threads');
    const end = Date.now() + 4000;
    let x = 0, acc = 0;
    while (Date.now() < end) { for (let i = 0; i < 50000; i++) { x = (x * 1664525 + 1013904223) >>> 0; acc += x & 255; } }
    parentPort.postMessage({ acc });
  `, { eval: true });
  const workerDone = new Promise<void>((resolve) => { loadWorker.once("message", () => resolve()); });
  const engine = setupScenario("complex4", 12);
  const concurrentSeconds = mode === "reference" ? Math.min(seconds, 8) : Math.min(seconds, 4);
  const cBlocks = Math.max(1, Math.round((concurrentSeconds * SAMPLE_RATE) / BLOCK));
  const result = measureScenario(engine, cBlocks, warmup, 128);
  await workerDone;
  await loadWorker.terminate();
  out.concurrentWorkerLoad = { description: "4 complex stereo voices + live effects while a separate worker thread performs CPU-heavy UI/graphics-analog activity", ...result };
  engine.panic();
}

out.generatedAt = new Date().toISOString();
console.log(JSON.stringify(out, null, 2));
