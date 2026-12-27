/**
 * Simon Baby Sound — optional browser AudioWorklet host (SIMON-SOUND-REALTIME-003).
 * Creates AudioContext + AudioWorkletNode, loads the worklet bundle, exchanges
 * bounded messages/events and reports browser-estimated latency separately from
 * unmeasured physical latency. Never owns transport/beat timing (Connect does).
 */

import { BabySoundError } from "../baby/sound/presets.js";
import type { RealtimeEngineConfig, RealtimeEngineState, ControlDescriptor, ControlChangeResult } from "./baby-sound-realtime-engine.js";
import { REALTIME_EVENT_LIMITS, type RealtimeScheduledEventInput } from "./baby-sound-realtime-events.js";

const bad = (code: string, msg: string): never => { throw new BabySoundError(code, msg); };

export interface BrowserAudioContextOptions {
  readonly sampleRate?: number;
  readonly latencyHint?: "interactive" | "balanced" | "playback" | number;
}

export interface BrowserRealtimeHostOptions {
  /** URL (relative or absolute) of the bundled baby-sound-realtime-worklet.js module. */
  readonly workletUrl: string;
  readonly audioContextOptions?: BrowserAudioContextOptions;
  /** Engine config; sampleRate is overridden by the actual AudioContext/device rate. */
  readonly engineConfig?: Omit<RealtimeEngineConfig, "sampleRate"> & { readonly sampleRate?: number };
  readonly telemetryIntervalBlocks?: number;
  readonly warmupBlocks?: number;
  readonly requestTimeoutMs?: number;
}

export interface BrowserLatencyReport {
  readonly physicalMeasured: false;
  readonly physicalNote: string;
  readonly browserEstimated: {
    readonly sampleRate: number;
    readonly renderQuantumFrames: 128;
    readonly renderQuantumMs: number;
    readonly baseLatencyMs: number | null;
    readonly outputLatencyMs: number | null;
    readonly estimatedPipelineAndOutputMs: number | null;
    readonly apiSources: readonly string[];
    readonly note: string;
  };
}

export interface WorkletTelemetry {
  readonly block: number;
  readonly frame: number | null;
  readonly time: number | null;
  readonly meters: { peakLeft: number; peakRight: number; rmsLeft: number; rmsRight: number; clippedSamples: number };
  readonly activeVoices: number;
  readonly tailVoices: number;
  readonly suspended: boolean;
  readonly muted: boolean;
  readonly activePatchId: string;
  readonly queue: Record<string, unknown>;
  readonly lastProcessMs: number;
  readonly deadlineMisses: number;
}

export interface BrowserRealtimeHost {
  readonly workletUrl: string;
  readonly started: boolean;
  readonly sampleRate: number | null;
  readonly state: AudioContextState | "closed" | null;
  start(): Promise<void>;
  stop(): Promise<void>;
  enqueueEvent(event: RealtimeScheduledEventInput): void;
  enqueueEvents(events: readonly RealtimeScheduledEventInput[]): void;
  listControls(): Promise<readonly ControlDescriptor[]>;
  describeControl(path: string): Promise<ControlDescriptor>;
  getControl(path: string): Promise<number | boolean | string>;
  setControl(path: string, value: number | boolean | string): Promise<ControlChangeResult>;
  getState(): Promise<RealtimeEngineState>;
  getStats(): Promise<Record<string, unknown>>;
  resetStats(): Promise<void>;
  panic(): Promise<void>;
  setMuted(muted: boolean): Promise<void>;
  setPatch(patchId: string): Promise<void>;
  applyFxPatch(name: string): Promise<void>;
  suspend(): Promise<void>;
  resume(): Promise<void>;
  loadSampleAsset(id: string, samples: ArrayLike<number>, sampleRate: number, rootNote?: number): Promise<{ id: string; frames: number; sampleRate: number; rootNote: number }>;
  getLatencyReport(): BrowserLatencyReport;
  onTelemetry(callback: (t: WorkletTelemetry) => void): () => void;
  readonly lastTelemetry: WorkletTelemetry | null;
}

export function createBrowserRealtimeHost(options: BrowserRealtimeHostOptions): BrowserRealtimeHost {
  if (!options || typeof options.workletUrl !== "string" || options.workletUrl.length === 0) bad("INVALID_CONFIG", "workletUrl is required");
  const timeoutMs = options.requestTimeoutMs ?? 5000;
  const AudioCtor = (globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  let context: AudioContext | null = null;
  let node: AudioWorkletNode | null = null;
  let started = false;
  let requestSeq = 1;
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (err: unknown) => void; timer: ReturnType<typeof setTimeout> }>();
  const telemetryListeners = new Set<(t: WorkletTelemetry) => void>();
  let lastTelemetry: WorkletTelemetry | null = null;
  let state: AudioContextState | "closed" | null = null;

  const sendRequest = <T>(msg: Record<string, unknown>): Promise<T> => {
    if (!node) return Promise.reject(new BabySoundError("NOT_STARTED", "browser realtime host not started"));
    const id = requestSeq++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new BabySoundError("WORKLET_TIMEOUT", `worklet request '${String(msg.type)}' timed out`));
      }, timeoutMs);
      pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
      try { node!.port.postMessage({ ...msg, id }); } catch (err) {
        clearTimeout(timer); pending.delete(id); reject(err);
      }
    });
  };

  const handleMessage = (ev: MessageEvent): void => {
    const data = ev.data as Record<string, unknown> | null;
    if (!data || typeof data !== "object") return;
    if (data.type === "telemetry") {
      const t = data as unknown as WorkletTelemetry;
      lastTelemetry = t;
      for (const cb of telemetryListeners) { try { cb(t); } catch { /* listener errors do not affect audio */ } }
      return;
    }
    if (data.type === "response") {
      const id = Number(data.id);
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      clearTimeout(entry.timer);
      if (data.ok === true) entry.resolve(data.result);
      else entry.reject(new BabySoundError("WORKLET_ERROR", String(data.error ?? "worklet request failed")));
    }
  };

  const host: BrowserRealtimeHost = {
    workletUrl: options.workletUrl,
    get started() { return started; },
    get sampleRate() { return context ? context.sampleRate : null; },
    get state() { return context ? context.state : state; },
    get lastTelemetry() { return lastTelemetry; },
    async start(): Promise<void> {
      if (started) return;
      if (!AudioCtor) bad("UNSUPPORTED", "AudioContext is not available in this environment");
      const AC = AudioCtor!;
      context = new AC(options.audioContextOptions ?? { latencyHint: "interactive" });
      context.onstatechange = () => { state = context ? context.state : null; };
      state = context.state;
      if (context.state === "suspended") {
        try { await context.resume(); } catch { /* host UI must call start from a user gesture; still attempt worklet setup */ }
      }
      await context.audioWorklet.addModule(options.workletUrl);
      const cfg: RealtimeEngineConfig = {
        ...(options.engineConfig ?? {}),
        sampleRate: context.sampleRate,
      };
      node = new AudioWorkletNode(context, "simon-realtime-engine", {
        numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
        processorOptions: {
          config: cfg,
          telemetryIntervalBlocks: options.telemetryIntervalBlocks ?? 0,
          warmupBlocks: options.warmupBlocks ?? 0,
        },
      });
      node.port.onmessage = handleMessage;
      node.onprocessorerror = () => { /* surfaced by state/timeouts */ };
      node.connect(context.destination);
      started = true;
    },
    async stop(): Promise<void> {
      for (const [id, entry] of pending) { clearTimeout(entry.timer); entry.reject(new BabySoundError("STOPPED", "host stopped")); pending.delete(id); }
      if (node) { try { node.disconnect(); } catch { /* ignore */ } node.port.onmessage = null; node = null; }
      if (context) { try { await context.close(); } catch { /* ignore */ } context = null; }
      state = "closed";
      started = false;
    },
    enqueueEvent(event: RealtimeScheduledEventInput): void {
      if (!node) bad("NOT_STARTED", "browser realtime host not started");
      node!.port.postMessage({ type: "event", event });
    },
    enqueueEvents(events: readonly RealtimeScheduledEventInput[]): void {
      if (!node) bad("NOT_STARTED", "browser realtime host not started");
      if (!Array.isArray(events)) bad("INVALID_ARGUMENT", "events must be an array");
      if (events.length > REALTIME_EVENT_LIMITS.maxBatchEvents) {
        bad("BATCH_LIMIT", `enqueueEvents accepts at most ${REALTIME_EVENT_LIMITS.maxBatchEvents} events per message (got ${events.length})`);
      }
      node!.port.postMessage({ type: "events", events });
    },
    listControls: () => sendRequest<readonly ControlDescriptor[]>({ type: "listControls" }),
    describeControl: (path: string) => sendRequest<ControlDescriptor>({ type: "describeControl", path }),
    getControl: (path: string) => sendRequest<number | boolean | string>({ type: "getControl", path }),
    setControl: (path: string, value: number | boolean | string) => sendRequest<ControlChangeResult>({ type: "control", path, value }),
    getState: () => sendRequest<RealtimeEngineState>({ type: "state" }),
    getStats: () => sendRequest<Record<string, unknown>>({ type: "stats" }),
    resetStats: async () => { await sendRequest({ type: "resetStats" }); },
    panic: async () => { await sendRequest({ type: "panic" }); },
    setMuted: async (muted: boolean) => { await sendRequest({ type: "mute", muted }); },
    setPatch: async (patchId: string) => { await sendRequest({ type: "patch", patchId }); },
    applyFxPatch: async (name: string) => { await sendRequest({ type: "fxPatch", patchId: name }); },
    suspend: async () => { await sendRequest({ type: "suspend" }); },
    resume: async () => { await sendRequest({ type: "resume" }); },
    loadSampleAsset: (id: string, samples: ArrayLike<number>, sampleRate: number, rootNote = 60) =>
      sendRequest<{ id: string; frames: number; sampleRate: number; rootNote: number }>({ type: "loadSampleAsset", sampleId: id, samples, sampleRate, rootNote }),
    getLatencyReport(): BrowserLatencyReport {
      if (!context) {
        return Object.freeze({
          physicalMeasured: false as const,
          physicalNote: "Physical end-to-end latency was not measured (no AudioContext started).",
          browserEstimated: Object.freeze({
            sampleRate: 0, renderQuantumFrames: 128 as const, renderQuantumMs: 0,
            baseLatencyMs: null, outputLatencyMs: null, estimatedPipelineAndOutputMs: null,
            apiSources: Object.freeze([]), note: "No browser audio pipeline active.",
          }),
        });
      }
      const base = typeof context.baseLatency === "number" ? context.baseLatency : null;
      const output = typeof context.outputLatency === "number" ? context.outputLatency : null;
      const sources: string[] = [];
      if (base !== null) sources.push("AudioContext.baseLatency");
      if (output !== null) sources.push("AudioContext.outputLatency");
      const estimated = base !== null && output !== null ? (base + output) * 1000 : base !== null ? base * 1000 : output !== null ? output * 1000 : null;
      const quantumMs = (128 / context.sampleRate) * 1000;
      return Object.freeze({
        physicalMeasured: false as const,
        physicalNote: "Physical latency (OS mixer, driver, DAC, amplifier, speaker/air/Bluetooth) was NOT measured; browser baseLatency/outputLatency are estimates, not physical guarantees.",
        browserEstimated: Object.freeze({
          sampleRate: context.sampleRate,
          renderQuantumFrames: 128 as const,
          renderQuantumMs: quantumMs,
          baseLatencyMs: base === null ? null : base * 1000,
          outputLatencyMs: output === null ? null : output * 1000,
          estimatedPipelineAndOutputMs: estimated,
          apiSources: Object.freeze(sources),
          note: "Browser-estimated pipeline/output latency; definitions vary and outputLatency may be absent or zero. Worklet processing time is not added as serial latency for normal non-overrun blocks.",
        }),
      });
    },
    onTelemetry(callback: (t: WorkletTelemetry) => void): () => void {
      telemetryListeners.add(callback);
      return () => { telemetryListeners.delete(callback); };
    },
  };
  return host;
}
