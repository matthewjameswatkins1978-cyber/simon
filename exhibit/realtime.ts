/**
 * Diagnostic browser host for SIMON-SOUND-REALTIME-003.
 * Minimal working test environment: audio activation, patch select, note input,
 * live parameter controls, metering, status/latency estimates, master volume,
 * mute, panic, sample-offset injection and a Connect bridge hook.
 */
import {
  createBrowserRealtimeHost,
  type BrowserRealtimeHost,
  type WorkletTelemetry,
} from "../src/host/baby-sound-realtime-browser.js";
import type { ControlDescriptor } from "../src/host/baby-sound-realtime-engine.js";
import type { RealtimeScheduledEventInput } from "../src/host/baby-sound-realtime-events.js";

const PATCHES: readonly [string, string][] = [
  ["house_synth", "Three-oscillator house synth"], ["analog_synth", "Analogue-style synth"], ["fm_synth", "FM/PM synth"],
  ["wavetable_synth", "Wavetable synth"], ["noise_synth", "Noise synth"], ["bass_synth", "Synthesised bass"],
  ["acoustic_piano", "Acoustic piano"], ["tine_ep", "Tine electric piano"], ["reed_ep", "Reed electric piano"],
  ["organ", "Drawbar organ"], ["digital_drums", "Digital drum kit"], ["sampled", "Sampled instrument"],
  ["granular_cloud", "Granular cloud"],
];

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing element #${id}`);
  return el as T;
};
const logEl = $("log");
const log = (msg: string): void => {
  const line = `[${new Date().toISOString().slice(11, 23)}] ${msg}\n`;
  logEl.textContent = (logEl.textContent ?? "") + line;
  logEl.scrollTop = logEl.scrollHeight;
};

let host: BrowserRealtimeHost | null = null;
let controls: readonly ControlDescriptor[] = [];
let seq = 1;
let mutedUi = false;
let lastTelemetry: WorkletTelemetry | null = null;
const sourceId = "diagnostic-ui";

const STATUS_KEYS: readonly [string, string][] = [
  ["context", "AudioContext"], ["sampleRate", "Sample rate"], ["quantum", "Render quantum"],
  ["patch", "Patch"], ["voices", "Voices"], ["suspended", "Suspended"], ["muted", "Muted"],
  ["queue", "Queue pending/max"], ["dropped", "Dropped events"], ["lastMs", "Last block ms"],
  ["misses", "Deadline misses"], ["blocks", "Blocks rendered"], ["latency", "Browser pipeline est."],
  ["physical", "Physical latency"],
];

function initPatchSelect(): void {
  const sel = $<HTMLSelectElement>("patchSelect");
  for (const [id, label] of PATCHES) {
    const opt = document.createElement("option");
    opt.value = id; opt.textContent = `${id} — ${label}`;
    sel.appendChild(opt);
  }
}

function renderStatus(): void {
  const grid = $("statusGrid");
  grid.innerHTML = "";
  const t = lastTelemetry;
  const latency = host?.getLatencyReport() ?? null;
  const values: Record<string, string> = {
    context: host ? `${host.state ?? "n/a"}${host.started ? "" : " (stopped)"}` : "not started",
    sampleRate: host?.sampleRate ? `${host.sampleRate} Hz` : "—",
    quantum: t ? `${(t as unknown as { renderQuantumFrames?: number }).renderQuantumFrames ?? 128} frames` : "128 frames",
    patch: t?.activePatchId ?? "—",
    voices: t ? `${t.activeVoices} active / ${t.tailVoices} tail` : "—",
    suspended: t ? String(t.suspended) : "—",
    muted: t ? String(t.muted) : mutedUi ? "true" : "false",
    queue: t?.queue ? `${String((t.queue as { pending?: number }).pending ?? 0)} / ${String((t.queue as { maxPending?: number }).maxPending ?? 0)} max` : "—",
    dropped: t ? String((t.queue as { overflowDropped?: number; droppedLate?: number; rejectedStale?: number; rejectedInvalid?: number } | undefined) ? Object.values({ a: (t.queue as Record<string, number>).overflowDropped ?? 0, b: (t.queue as Record<string, number>).droppedLate ?? 0, c: (t.queue as Record<string, number>).rejectedStale ?? 0, d: (t.queue as Record<string, number>).rejectedInvalid ?? 0 }).reduce((a, b) => a + Number(b), 0) : 0) : "—",
    lastMs: t ? `${t.lastProcessMs.toFixed(3)} ms` : "—",
    misses: t ? String(t.deadlineMisses) : "—",
    blocks: t ? String(t.block) : "—",
    latency: latency ? (latency.browserEstimated.estimatedPipelineAndOutputMs !== null ? `${latency.browserEstimated.estimatedPipelineAndOutputMs.toFixed(2)} ms (browser est.)` : "unavailable") : "—",
    physical: "not measured",
  };
  for (const [key, label] of STATUS_KEYS) {
    const row = document.createElement("div");
    const k = document.createElement("span"); k.textContent = label;
    const v = document.createElement("span"); v.textContent = values[key] ?? "—";
    row.appendChild(k); row.appendChild(v);
    grid.appendChild(row);
  }
  $("stateBadge").textContent = host ? (host.started ? `running · ${host.state ?? "active"}` : "stopped") : "not started";
  if (latency) {
    const b = latency.browserEstimated;
    $("latencyNote").textContent = `Latency separation: browser-estimated baseLatency=${b.baseLatencyMs !== null ? b.baseLatencyMs.toFixed(2) + " ms" : "n/a"}, outputLatency=${b.outputLatencyMs !== null ? b.outputLatencyMs.toFixed(2) + " ms" : "n/a"}, render quantum=${b.renderQuantumMs.toFixed(3)} ms. Physical end-to-end latency NOT measured.`;
  }
}

function setMeter(barId: string, valId: string, value: number): void {
  const pct = Math.max(0, Math.min(100, value * 100));
  const bar = $<HTMLElement>(barId);
  bar.style.width = `${pct}%`;
  $(valId).textContent = value.toFixed(3);
}

function onTelemetry(t: WorkletTelemetry): void {
  lastTelemetry = t;
  setMeter("meterL", "meterLVal", t.meters.peakLeft);
  setMeter("meterR", "meterRVal", t.meters.peakRight);
  setMeter("rmsL", "rmsLVal", t.meters.rmsLeft);
  setMeter("rmsR", "rmsRVal", t.meters.rmsRight);
  renderStatus();
}

function controlRow(c: ControlDescriptor): HTMLElement {
  const row = document.createElement("div");
  row.className = "ctrl";
  const label = document.createElement("label");
  label.textContent = `${c.path} — ${c.label} [${c.unit}]${c.readOnly ? " (read-only)" : ""}`;
  row.appendChild(label);
  const val = document.createElement("span");
  val.className = "val";
  val.textContent = String(c.value);
  if (c.readOnly) {
    row.appendChild(val);
    return row;
  }
  if (c.kind === "continuous" || c.kind === "integer") {
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(c.min ?? 0); input.max = String(c.max ?? 1);
    input.step = c.kind === "integer" ? "1" : String(Math.max(1e-4, ((c.max ?? 1) - (c.min ?? 0)) / 200));
    input.value = String(c.value);
    input.addEventListener("change", () => { void applyControl(c.path, Number(input.value), val); });
    input.addEventListener("input", () => { val.textContent = input.value; });
    row.appendChild(input); row.appendChild(val);
  } else if (c.kind === "boolean") {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = Boolean(c.value);
    input.addEventListener("change", () => { void applyControl(c.path, input.checked, val); });
    row.appendChild(input); row.appendChild(val);
  } else {
    const select = document.createElement("select");
    for (const opt of c.options ?? []) {
      const o = document.createElement("option");
      o.value = opt; o.textContent = opt; select.appendChild(o);
    }
    select.value = String(c.value);
    select.addEventListener("change", () => { void applyControl(c.path, select.value, val); });
    row.appendChild(select); row.appendChild(val);
  }
  return row;
}

async function applyControl(path: string, value: number | boolean | string, valEl: HTMLElement): Promise<void> {
  if (!host) return;
  try {
    const res = await host.setControl(path, value);
    valEl.textContent = String(res.after);
    log(`set ${path} = ${String(res.after)}${res.clamped ? " (clamped)" : ""}`);
  } catch (err) {
    log(`set ${path} failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function renderControls(filterText = ""): void {
  const hostEl = $("controlsHost");
  hostEl.innerHTML = "";
  const q = filterText.trim().toLowerCase();
  const filtered = q ? controls.filter((c) => c.path.toLowerCase().includes(q) || c.label.toLowerCase().includes(q)) : controls;
  const groups = new Map<string, ControlDescriptor[]>();
  for (const c of filtered) {
    const g = c.group === "status" ? "status (read-only)" : c.group;
    const list = groups.get(g) ?? [];
    list.push(c); groups.set(g, list);
  }
  for (const [group, list] of groups) {
    const details = document.createElement("details");
    if (["master", "engine", "instrument", "effects", "instrument.synth", "granular"].includes(group)) details.open = group === "master" || group === "instrument";
    const summary = document.createElement("summary");
    summary.textContent = `${group} (${list.length})`;
    details.appendChild(summary);
    const grid = document.createElement("div"); grid.className = "controls";
    for (const c of list) grid.appendChild(controlRow(c));
    details.appendChild(grid);
    hostEl.appendChild(details);
  }
}

async function activate(): Promise<void> {
  if (host?.started) return;
  $<HTMLButtonElement>("activate").disabled = true;
  try {
    host = createBrowserRealtimeHost({
      workletUrl: new URL("./realtime-worklet.bundle.js", location.href).href,
      audioContextOptions: { latencyHint: "interactive" },
      engineConfig: {
        maxVoices: 16, maxBlockFrames: 512, patchId: "house_synth",
        effects: {
          inserts: [{ type: "svf", params: { freqHz: 2200, resonance: 0.25 } }, { type: "chorus", mix: 0.35 }],
          sends: { hall: { chain: [{ type: "reverb", params: { decay: 0.55 } }], returnMix: 0.28 } },
          master: [{ type: "tape", params: { drive: 0.45, soften: 0.5, tone: 0.6, output: 0.5 } }, { type: "dynamics", params: { threshold: 0.7, ratio: 0.4, output: 0.1, limiter: 1 } }],
        },
        granular: { enabled: false, bufferSeconds: 0.5, seed: 5 },
      },
      telemetryIntervalBlocks: 16,
      warmupBlocks: 32,
    });
    host.onTelemetry(onTelemetry);
    await host.start();
    controls = await host.listControls();
    renderControls("");
    const st = await host.getState();
    lastTelemetry = {
      block: 0, frame: st.currentFrame, time: null, meters: st.meters, activeVoices: st.activeVoices, tailVoices: st.tailVoices,
      suspended: st.suspended, muted: st.muted, activePatchId: st.activePatchId, queue: st.queue as unknown as Record<string, unknown>,
      lastProcessMs: 0, deadlineMisses: 0,
    };
    renderStatus();
    $("connectBadge").textContent = "Connect bridge ready: window.__simonRealtimeBridge.enqueueEvent(ScheduledAudioEvent) · sample-offset + deterministic ordering · Connect owns transport";
    (window as unknown as { __simonRealtimeBridge?: unknown }).__simonRealtimeBridge = {
      contract: "simon.connect.live-envelope.v1-pending",
      host,
      enqueueEvent: (event: RealtimeScheduledEventInput) => host?.enqueueEvent(event),
      enqueueEvents: (events: readonly RealtimeScheduledEventInput[]) => host?.enqueueEvents(events),
      listControls: () => host?.listControls(),
      setControl: (path: string, value: number | boolean | string) => host?.setControl(path, value),
      getControl: (path: string) => host?.getControl(path),
      panic: () => host?.panic(),
      setMuted: (m: boolean) => host?.setMuted(m),
      getLatencyReport: () => host?.getLatencyReport(),
    };
    log(`Audio activated: sample rate ${host.sampleRate} Hz, ${controls.length} controls discovered`);
  } catch (err) {
    log(`Activation failed: ${err instanceof Error ? err.message : String(err)}`);
    $<HTMLButtonElement>("activate").disabled = false;
  }
}

function sendNote(kind: "noteOn" | "noteOff", offset?: number): void {
  if (!host) { log("Activate audio first"); return; }
  const note = Number($<HTMLInputElement>("noteInput").value);
  const vel = Number($<HTMLInputElement>("velInput").value);
  const event: RealtimeScheduledEventInput = {
    kind, seq: seq++, channel: 0, key: note, value: kind === "noteOn" ? vel : 0, sourceId,
    ...(offset !== undefined ? { offsetInBlock: offset } : {}),
  };
  host.enqueueEvent(event);
  log(`${kind} note=${note} vel=${vel}${offset !== undefined ? ` offset=${offset}` : ""}`);
}

function wireUi(): void {
  initPatchSelect();
  renderStatus();
  $("activate").addEventListener("click", () => { void activate(); });
  $("noteOnBtn").addEventListener("click", () => sendNote("noteOn"));
  $("noteOffBtn").addEventListener("click", () => sendNote("noteOff"));
  $("offsetNoteBtn").addEventListener("click", () => {
    const off = Math.max(0, Math.min(511, Math.round(Number($<HTMLInputElement>("offsetInput").value))));
    sendNote("noteOn", off);
    window.setTimeout(() => sendNote("noteOff"), 250);
  });
  $("panicBtn").addEventListener("click", () => { if (host) { void host.panic(); log("panic"); } });
  $("muteBtn").addEventListener("click", () => {
    mutedUi = !mutedUi;
    $("muteBtn").textContent = mutedUi ? "Unmute" : "Mute";
    if (host) { void host.setMuted(mutedUi); log(`mute=${mutedUi}`); }
  });
  $("stopBtn").addEventListener("click", async () => {
    if (!host) return;
    await host.stop(); log("stopped"); renderStatus();
    $<HTMLButtonElement>("activate").disabled = false;
  });
  $("patchSelect").addEventListener("change", () => {
    const id = $<HTMLSelectElement>("patchSelect").value;
    if (host) { void host.setPatch(id).then(() => log(`patch=${id}`)).catch((e) => log(`patch failed: ${String(e)}`)); }
  });
  $("fxPatchSelect").addEventListener("change", () => {
    const id = $<HTMLSelectElement>("fxPatchSelect").value;
    if (host) { void host.applyFxPatch(id).then(() => log(`fxPatch=${id}`)).catch((e) => log(`fxPatch failed: ${String(e)}`)); }
  });
  const gain = $<HTMLInputElement>("masterGain");
  gain.addEventListener("input", () => {
    $("masterGainVal").textContent = Number(gain.value).toFixed(2);
    if (host) void host.setControl("master.gain", Number(gain.value)).catch(() => { /* ignore */ });
  });
  $("filterInput").addEventListener("input", () => renderControls($<HTMLInputElement>("filterInput").value));
}

wireUi();
(window as unknown as { __realtimeDiagnostic?: unknown }).__realtimeDiagnostic = {
  getHost: () => host,
  activate,
  sendNote,
  getControls: () => controls,
  getLastTelemetry: () => lastTelemetry,
  isReady: () => Boolean(host?.started),
};
