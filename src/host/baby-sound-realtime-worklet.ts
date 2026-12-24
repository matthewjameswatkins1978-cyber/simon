/**
 * Simon Baby Sound — AudioWorkletProcessor entry for SIMON-SOUND-REALTIME-003.
 * Bundled by scripts/build-realtime-host.mjs and loaded with
 * audioContext.audioWorklet.addModule(). Browser-only; not imported by SIMON core.
 * Connect owns transport/scheduling; this processor only consumes timestamped
 * events and exposes bounded control/telemetry messages.
 */

import { createRealtimeEngine, type RealtimeEngine, type RealtimeEngineConfig } from "./baby-sound-realtime-engine.js";
import { REALTIME_EVENT_LIMITS, type RealtimeScheduledEventInput } from "./baby-sound-realtime-events.js";

declare const sampleRate: number;
declare const currentFrame: number;
declare const currentTime: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor(options?: unknown);
}
declare function registerProcessor(name: string, ctor: unknown): void;

interface WorkletOptions {
  processorOptions?: {
    config?: Partial<RealtimeEngineConfig>;
    telemetryIntervalBlocks?: number;
    warmupBlocks?: number;
    exposeDebug?: boolean;
  };
}

interface WorkletMessage {
  // (see RealtimeScheduledEventInput for the Connect ScheduledAudioEvent shape)
  type: string;
  id?: number | string;
  event?: RealtimeScheduledEventInput;
  events?: readonly RealtimeScheduledEventInput[];
  path?: string;
  value?: number | boolean | string;
  patchId?: string;
  muted?: boolean;
  sampleId?: string;
  samples?: ArrayLike<number>;
  sampleRate?: number;
  rootNote?: number;
}

const nowMs = (): number => {
  const g = globalThis as unknown as { performance?: { now?: () => number } };
  if (g.performance && typeof g.performance.now === "function") return g.performance.now();
  return Date.now();
};

class SimonRealtimeProcessor extends AudioWorkletProcessor {
  private readonly engine: RealtimeEngine;
  private readonly telemetryIntervalBlocks: number;
  private blockCount = 0;
  private telemetryCounter = 0;
  // timing distribution ring (preallocated, no allocation in process)
  private readonly timeRing: Float64Array;
  private timeWrite = 0;
  private timeCount = 0;
  private timeSum = 0;
  private timeSumSq = 0;
  private timeMax = 0;
  private deadlineMisses = 0;
  private totalBlocks = 0;
  private seenBlocks = 0;
  private warmupBlocks = 0;
  private warmupMaxMs = 0;
  private warmupSumMs = 0;
  private warmupDeadlineMisses = 0;
  private lastDeadlineMs = 0;
  private readonly clockName: string;

  constructor(options?: WorkletOptions) {
    super();
    const cfg = (options?.processorOptions?.config ?? {}) as RealtimeEngineConfig;
    // Actual device sample rate comes from AudioWorkletGlobalScope; never trust host hint.
    const engineConfig: RealtimeEngineConfig = { ...cfg, sampleRate };
    this.engine = createRealtimeEngine(engineConfig);
    this.telemetryIntervalBlocks = Math.max(0, Math.floor(options?.processorOptions?.telemetryIntervalBlocks ?? 0));
    this.warmupBlocks = Math.max(0, Math.floor(options?.processorOptions?.warmupBlocks ?? 0));
    this.timeRing = new Float64Array(4096);
    const g = globalThis as unknown as { performance?: { now?: () => number } };
    this.clockName = g.performance && typeof g.performance.now === "function" ? "performance.now" : "Date.now";
    this.port.onmessage = (ev: MessageEvent) => {
      try { this.handleMessage(ev.data as WorkletMessage); }
      catch (err) {
        const msg = ev.data as WorkletMessage | undefined;
        if (msg && msg.id !== undefined) {
          this.port.postMessage({ type: "response", id: msg.id, ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      }
    };
  }

  private handleMessage(msg: WorkletMessage): void {
    if (!msg || typeof msg !== "object") return;
    switch (msg.type) {
      case "event": {
        const res = msg.event ? this.engine.enqueueEvent(msg.event) : null;
        if (msg.id !== undefined) {
          this.port.postMessage({ type: "response", id: msg.id, ok: !!(res && res.accepted), ...(res && !res.accepted ? { error: res.detail ?? res.reason ?? "event rejected" } : { result: res }) });
        }
        break;
      }
      case "events": {
        const res = this.engine.enqueueBatch(Array.isArray(msg.events) ? msg.events : []);
        if (msg.id !== undefined) {
          if (res.batchLimited) this.port.postMessage({ type: "response", id: msg.id, ok: false, error: `batch exceeds ${REALTIME_EVENT_LIMITS.maxBatchEvents} events` });
          else this.port.postMessage({ type: "response", id: msg.id, ok: true, result: res });
        }
        break;
      }
      case "control": {
        const res = this.engine.setControl(msg.path!, msg.value!);
        if (msg.id !== undefined) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: res });
        break;
      }
      case "getControl": {
        const value = this.engine.getControl(msg.path!);
        if (msg.id !== undefined) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: value });
        break;
      }
      case "listControls":
        if (msg.id !== undefined) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: this.engine.listControls() });
        break;
      case "describeControl":
        if (msg.id !== undefined) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: this.engine.describeControl(msg.path!) });
        break;
      case "state":
        if (msg.id !== undefined) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: this.engine.getState() });
        break;
      case "stats":
        if (msg.id !== undefined) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: this.buildStats() });
        break;
      case "resetStats":
        this.resetTiming();
        if (msg.id !== undefined) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { ok: true } });
        break;
      case "panic":
        this.engine.panic();
        if (msg.id !== undefined) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { ok: true } });
        break;
      case "mute":
        this.engine.setMuted(!!msg.muted);
        if (msg.id !== undefined) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { ok: true, muted: !!msg.muted } });
        break;
      case "patch":
        this.engine.applyPatch(String(msg.patchId));
        if (msg.id !== undefined) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { ok: true, patchId: msg.patchId } });
        break;
      case "fxPatch":
        this.engine.applyFxPatch(String(msg.patchId));
        if (msg.id !== undefined) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { ok: true } });
        break;
      case "suspend":
        this.engine.suspend();
        if (msg.id !== undefined) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { ok: true } });
        break;
      case "resume":
        this.engine.resume();
        if (msg.id !== undefined) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { ok: true } });
        break;
      case "loadSampleAsset": {
        const asset = this.engine.loadSampleAsset(String(msg.sampleId), msg.samples!, msg.sampleRate ?? sampleRate, msg.rootNote ?? 60);
        if (msg.id !== undefined) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { ok: true, id: asset.id, frames: asset.samples.length, sampleRate: asset.sampleRate, rootNote: asset.rootNote } });
        break;
      }
      case "ping":
        if (msg.id !== undefined) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { pong: true, sampleRate, currentFrame } });
        break;
      default:
        if (msg.id !== undefined) this.port.postMessage({ type: "response", id: msg.id, ok: false, error: `unknown message type ${msg.type}` });
    }
  }

  private resetTiming(): void {
    this.timeWrite = 0; this.timeCount = 0; this.timeSum = 0; this.timeSumSq = 0; this.timeMax = 0;
    this.deadlineMisses = 0; this.totalBlocks = 0; this.seenBlocks = 0; this.warmupBlocks = 0;
    this.warmupMaxMs = 0; this.warmupSumMs = 0; this.warmupDeadlineMisses = 0;
    this.timeRing.fill(0);
  }

  private buildStats(): Record<string, unknown> {
    const n = this.timeCount;
    const values: number[] = [];
    for (let i = 0; i < Math.min(n, this.timeRing.length); i++) values.push(this.timeRing[i]!);
    // Distribution moments are computed over the retained ring window (retainedSamples),
    // matching the percentiles; cumulative max/deadline misses remain over all blocks.
    let ringSum = 0; let ringSumSq = 0;
    for (let i = 0; i < values.length; i++) { const v = values[i]!; ringSum += v; ringSumSq += v * v; }
    values.sort((a, b) => a - b);
    const at = (q: number): number => {
      if (values.length === 0) return 0;
      const j = q * (values.length - 1);
      const lo = Math.floor(j); const hi = Math.min(values.length - 1, lo + 1);
      return values[lo]! + (j - lo) * (values[hi]! - values[lo]!);
    };
    const retained = values.length;
    const mean = retained > 0 ? ringSum / retained : 0;
    const variance = retained > 1 ? Math.max(0, (ringSumSq - (ringSum * ringSum) / retained) / (retained - 1)) : 0;
    return {
      contract: "simon.sound.realtime.worklet-stats.v1",
      clock: this.clockName,
      sampleRate,
      renderQuantumFrames: this.lastBlockFrames,
      deadlineMs: this.lastDeadlineMs,
      totalBlocks: this.seenBlocks,
      warmupBlocks: this.warmupBlocks,
      warmupSumMs: this.warmupSumMs,
      warmupMaxMs: this.warmupMaxMs,
      warmupDeadlineMisses: this.warmupDeadlineMisses,
      retainedSamples: this.timeCount,
      sumMs: ringSum,
      meanMs: mean,
      stdDevMs: Math.sqrt(variance),
      minMs: values.length ? values[0] : 0,
      p50Ms: at(0.5), p90Ms: at(0.9), p95Ms: at(0.95), p99Ms: at(0.99), maxMs: this.timeMax,
      deadlineMisses: this.deadlineMisses,
      engine: this.engine.getState(),
      queue: this.engine.queue.stats(),
    };
  }

  private lastBlockFrames = 128;

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const outL = output[0];
    if (!outL) return true;
    const outR = output.length > 1 ? output[1] : null;
    const frames = outL.length;
    this.lastBlockFrames = frames;
    const deadline = (frames / sampleRate) * 1000;
    this.lastDeadlineMs = deadline;
    const t0 = nowMs();
    this.engine.process(outL, outR ?? null, frames, typeof currentFrame === "number" ? currentFrame : undefined);
    const elapsed = Math.max(0, nowMs() - t0);
    // timing ring & aggregates (allocation-free); declared warmup excluded from distribution
    this.seenBlocks++;
    if (this.seenBlocks <= this.warmupBlocks) {
      this.warmupSumMs += elapsed;
      if (elapsed > this.warmupMaxMs) this.warmupMaxMs = elapsed;
      if (elapsed > deadline) this.warmupDeadlineMisses++;
    } else {
      this.timeRing[this.timeWrite] = elapsed;
      this.timeWrite = (this.timeWrite + 1) % this.timeRing.length;
      if (this.timeCount < this.timeRing.length) this.timeCount++;
      this.timeSum += elapsed;
      this.timeSumSq += elapsed * elapsed;
      if (elapsed > this.timeMax) this.timeMax = elapsed;
      if (elapsed > deadline) this.deadlineMisses++;
      this.totalBlocks++;
    }
    this.blockCount++;
    // optional throttled telemetry (disabled by default for pure DSP timing)
    if (this.telemetryIntervalBlocks > 0 && (++this.telemetryCounter >= this.telemetryIntervalBlocks)) {
      this.telemetryCounter = 0;
      const st = this.engine.getState();
      this.port.postMessage({
        type: "telemetry",
        block: this.blockCount,
        frame: st.currentFrame,
        time: typeof currentTime === "number" ? currentTime : null,
        meters: st.meters,
        activeVoices: st.activeVoices,
        tailVoices: st.tailVoices,
        suspended: st.suspended,
        muted: st.muted,
        activePatchId: st.activePatchId,
        queue: st.queue,
        lastProcessMs: elapsed,
        deadlineMisses: this.deadlineMisses,
      });
    }
    return true;
  }

}

registerProcessor("simon-realtime-engine", SimonRealtimeProcessor);
