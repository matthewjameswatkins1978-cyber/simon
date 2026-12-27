import { BabySoundError } from "../baby/sound/presets.js";
import { REALTIME_EVENT_LIMITS } from "./baby-sound-realtime-events.js";
const bad = (code, msg)=>{
    throw new BabySoundError(code, msg);
};
export function createBrowserRealtimeHost(options) {
    if (!options || typeof options.workletUrl !== "string" || options.workletUrl.length === 0) bad("INVALID_CONFIG", "workletUrl is required");
    const timeoutMs = options.requestTimeoutMs ?? 5000;
    const AudioCtor = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    let context = null;
    let node = null;
    let started = false;
    let requestSeq = 1;
    const pending = new Map();
    const telemetryListeners = new Set();
    let lastTelemetry = null;
    let state = null;
    const sendRequest = (msg)=>{
        if (!node) return Promise.reject(new BabySoundError("NOT_STARTED", "browser realtime host not started"));
        const id = requestSeq++;
        return new Promise((resolve, reject)=>{
            const timer = setTimeout(()=>{
                pending.delete(id);
                reject(new BabySoundError("WORKLET_TIMEOUT", `worklet request '${String(msg.type)}' timed out`));
            }, timeoutMs);
            pending.set(id, {
                resolve: resolve,
                reject,
                timer
            });
            try {
                node.port.postMessage({
                    ...msg,
                    id
                });
            } catch (err) {
                clearTimeout(timer);
                pending.delete(id);
                reject(err);
            }
        });
    };
    const handleMessage = (ev)=>{
        const data = ev.data;
        if (!data || typeof data !== "object") return;
        if (data.type === "telemetry") {
            const t = data;
            lastTelemetry = t;
            for (const cb of telemetryListeners){
                try {
                    cb(t);
                } catch  {}
            }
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
    const host = {
        workletUrl: options.workletUrl,
        get started () {
            return started;
        },
        get sampleRate () {
            return context ? context.sampleRate : null;
        },
        get state () {
            return context ? context.state : state;
        },
        get lastTelemetry () {
            return lastTelemetry;
        },
        async start () {
            if (started) return;
            if (!AudioCtor) bad("UNSUPPORTED", "AudioContext is not available in this environment");
            const AC = AudioCtor;
            context = new AC(options.audioContextOptions ?? {
                latencyHint: "interactive"
            });
            context.onstatechange = ()=>{
                state = context ? context.state : null;
            };
            state = context.state;
            if (context.state === "suspended") {
                try {
                    await context.resume();
                } catch  {}
            }
            await context.audioWorklet.addModule(options.workletUrl);
            const cfg = {
                ...options.engineConfig ?? {},
                sampleRate: context.sampleRate
            };
            node = new AudioWorkletNode(context, "simon-realtime-engine", {
                numberOfInputs: 0,
                numberOfOutputs: 1,
                outputChannelCount: [
                    2
                ],
                processorOptions: {
                    config: cfg,
                    telemetryIntervalBlocks: options.telemetryIntervalBlocks ?? 0,
                    warmupBlocks: options.warmupBlocks ?? 0
                }
            });
            node.port.onmessage = handleMessage;
            node.onprocessorerror = ()=>{};
            node.connect(context.destination);
            started = true;
        },
        async stop () {
            for (const [id, entry] of pending){
                clearTimeout(entry.timer);
                entry.reject(new BabySoundError("STOPPED", "host stopped"));
                pending.delete(id);
            }
            if (node) {
                try {
                    node.disconnect();
                } catch  {}
                node.port.onmessage = null;
                node = null;
            }
            if (context) {
                try {
                    await context.close();
                } catch  {}
                context = null;
            }
            state = "closed";
            started = false;
        },
        enqueueEvent (event) {
            if (!node) bad("NOT_STARTED", "browser realtime host not started");
            node.port.postMessage({
                type: "event",
                event
            });
        },
        enqueueEvents (events) {
            if (!node) bad("NOT_STARTED", "browser realtime host not started");
            if (!Array.isArray(events)) bad("INVALID_ARGUMENT", "events must be an array");
            if (events.length > REALTIME_EVENT_LIMITS.maxBatchEvents) {
                bad("BATCH_LIMIT", `enqueueEvents accepts at most ${REALTIME_EVENT_LIMITS.maxBatchEvents} events per message (got ${events.length})`);
            }
            node.port.postMessage({
                type: "events",
                events
            });
        },
        listControls: ()=>sendRequest({
                type: "listControls"
            }),
        describeControl: (path)=>sendRequest({
                type: "describeControl",
                path
            }),
        getControl: (path)=>sendRequest({
                type: "getControl",
                path
            }),
        setControl: (path, value)=>sendRequest({
                type: "control",
                path,
                value
            }),
        getState: ()=>sendRequest({
                type: "state"
            }),
        getStats: ()=>sendRequest({
                type: "stats"
            }),
        resetStats: async ()=>{
            await sendRequest({
                type: "resetStats"
            });
        },
        panic: async ()=>{
            await sendRequest({
                type: "panic"
            });
        },
        setMuted: async (muted)=>{
            await sendRequest({
                type: "mute",
                muted
            });
        },
        setPatch: async (patchId)=>{
            await sendRequest({
                type: "patch",
                patchId
            });
        },
        applyFxPatch: async (name)=>{
            await sendRequest({
                type: "fxPatch",
                patchId: name
            });
        },
        suspend: async ()=>{
            await sendRequest({
                type: "suspend"
            });
        },
        resume: async ()=>{
            await sendRequest({
                type: "resume"
            });
        },
        loadSampleAsset: (id, samples, sampleRate, rootNote = 60)=>sendRequest({
                type: "loadSampleAsset",
                sampleId: id,
                samples,
                sampleRate,
                rootNote
            }),
        getLatencyReport () {
            if (!context) {
                return Object.freeze({
                    physicalMeasured: false,
                    physicalNote: "Physical end-to-end latency was not measured (no AudioContext started).",
                    browserEstimated: Object.freeze({
                        sampleRate: 0,
                        renderQuantumFrames: 128,
                        renderQuantumMs: 0,
                        baseLatencyMs: null,
                        outputLatencyMs: null,
                        estimatedPipelineAndOutputMs: null,
                        apiSources: Object.freeze([]),
                        note: "No browser audio pipeline active."
                    })
                });
            }
            const base = typeof context.baseLatency === "number" ? context.baseLatency : null;
            const output = typeof context.outputLatency === "number" ? context.outputLatency : null;
            const sources = [];
            if (base !== null) sources.push("AudioContext.baseLatency");
            if (output !== null) sources.push("AudioContext.outputLatency");
            const estimated = base !== null && output !== null ? (base + output) * 1000 : base !== null ? base * 1000 : output !== null ? output * 1000 : null;
            const quantumMs = 128 / context.sampleRate * 1000;
            return Object.freeze({
                physicalMeasured: false,
                physicalNote: "Physical latency (OS mixer, driver, DAC, amplifier, speaker/air/Bluetooth) was NOT measured; browser baseLatency/outputLatency are estimates, not physical guarantees.",
                browserEstimated: Object.freeze({
                    sampleRate: context.sampleRate,
                    renderQuantumFrames: 128,
                    renderQuantumMs: quantumMs,
                    baseLatencyMs: base === null ? null : base * 1000,
                    outputLatencyMs: output === null ? null : output * 1000,
                    estimatedPipelineAndOutputMs: estimated,
                    apiSources: Object.freeze(sources),
                    note: "Browser-estimated pipeline/output latency; definitions vary and outputLatency may be absent or zero. Worklet processing time is not added as serial latency for normal non-overrun blocks."
                })
            });
        },
        onTelemetry (callback) {
            telemetryListeners.add(callback);
            return ()=>{
                telemetryListeners.delete(callback);
            };
        }
    };
    return host;
}
