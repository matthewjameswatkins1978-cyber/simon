import { createBoundedRunner } from "../exhibit/lib/bounded-runner.js";
import { DomContainerLike, DomDocumentLike, renderSceneDom } from "../exhibit/lib/safe-dom.js";
import { PlanResult } from "../src/core/types.js";
import { AudioMasterClock, createAudioMasterClock, MusicalCue, sampleCueFrame, SpectralEnvelope } from "../src/greyhound/audio-clock.js";
import { admitExhibitDescriptor, GreyhoundControlSpec, GreyhoundExhibitDescriptor } from "../src/greyhound/descriptor.js";
import { decodeStrictUtf8 } from "../src/greyhound/fetch.js";
import { buildInitialControlPayload, validateControlUpdate } from "../src/greyhound/player-core.js";
import {
  createMessageRateLimiter,
  FramePortEvent,
  GREYHOUND_PROTOCOL_VERSION,
  GreyhoundPlayerState,
  GreyhoundWorkerRequest,
  GreyhoundWorkerResponse,
  HostInitMessage,
  validateHostCommand,
  validateWorkerResponse,
} from "../src/greyhound/protocol.js";
import { planToSafeSvgScene } from "../src/greyhound/renderer.js";

const params = new URLSearchParams(window.location.search);
const expectedParentOrigin = params.get("parentOrigin") || "";
const workerUrl = params.get("workerUrl") || "../greyhound-worker.js";

let port: MessagePort | null = null;
let incarnation = -1;
let descriptor: GreyhoundExhibitDescriptor | null = null;
let state: GreyhoundPlayerState = "loading";
let playheadSec = 0;
let rafId: number | null = null;
let lastRafMs = 0;
let lastRenderMs = 0;
let inFlightStep = false;
let activeStepPromise: Promise<void> | null = null;
let disposed = false;
let hidden = false;
let droppedFrames = 0;
let lastSeq = -1;
let workerBlobUrl: string | null = null;
let runner: import("../exhibit/lib/bounded-runner.js").BoundedRunner<GreyhoundWorkerRequest, GreyhoundWorkerResponse> | null = null;
const controlValues: Record<string, number | boolean | string> = {};
const rateLimiter = createMessageRateLimiter({ maxMessages: 120, windowMs: 1000 });
const reducedMotion = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

const sceneHost = document.getElementById("scene-host") as (HTMLElement & DomContainerLike) | null;
const statusEl = document.getElementById("status-text");
const controlsHost = document.getElementById("controls-host");
const btnPlay = document.getElementById("btn-play") as HTMLButtonElement | null;
const btnStop = document.getElementById("btn-stop") as HTMLButtonElement | null;
const btnReset = document.getElementById("btn-reset") as HTMLButtonElement | null;
const btnStep = document.getElementById("btn-step") as HTMLButtonElement | null;
const audioControlsEl = document.getElementById("audio-controls") as HTMLElement | null;
const btnMute = document.getElementById("btn-mute") as HTMLButtonElement | null;
const inputVolume = document.getElementById("input-volume") as HTMLInputElement | null;
const btnRetryAudio = document.getElementById("btn-retry-audio") as HTMLButtonElement | null;

let cues: MusicalCue[] = [];
let spectralEnvelope: SpectralEnvelope | null = null;
let rawAudioBuffer: ArrayBuffer | null = null;
let audioCtx: AudioContext | null = null;
let decodedAudio: AudioBuffer | null = null;
let gainNode: GainNode | null = null;
let activeSource: AudioBufferSourceNode | null = null;
let audioMuted = false;
let audioVolume = 0.85;
let audioClock: AudioMasterClock | null = null;
let lastClockSource = "host-monotonic";
let lastSkewMs = 0;
let audioOpToken = 0;
let audioBlocked = false;
let loopPlayback = false;

function currentAudioState(): "idle" | "running" | "suspended" | "blocked" | "muted" {
  if (!rawAudioBuffer) return "idle";
  if (audioMuted) return "muted";
  if (audioBlocked) return "blocked";
  if (!audioCtx) return "idle";
  return audioCtx.state === "running" ? "running" : "suspended";
}

function updateDiagnostics(): void {
  (window as unknown as Record<string, unknown>).__greyhoundDiagnostics = {
    state,
    playheadSec,
    clockSource: lastClockSource,
    lastSkewMs,
    droppedFrames,
    audioState: currentAudioState(),
    decodedDurationSec: decodedAudio?.duration ?? null,
    origin: window.location.origin,
    workerMode: workerBlobUrl ? "blob" : "url",
    disposed,
  };
}

function emit(ev: FramePortEvent): void {
  if (!port || disposed) return;
  try {
    port.postMessage(ev);
  } catch {
    // ignore closed port
  }
}

function updateStatus(extra?: string): void {
  if (statusEl) {
    const rm = reducedMotion ? " · reduced motion" : "";
    statusEl.textContent = `${state} · t=${playheadSec.toFixed(2)}s${rm}${extra ? ` · ${extra}` : ""}`;
  }
  if (btnPlay) {
    btnPlay.textContent = state === "playing" ? "Pause" : "Play";
    btnPlay.setAttribute("aria-pressed", state === "playing" ? "true" : "false");
    btnPlay.disabled = state === "disposed" || state === "refused" || state === "failed";
  }
  if (btnStop) {
    btnStop.disabled = state === "stopped" || state === "disposed" || state === "refused" || state === "failed";
  }
  if (btnReset) {
    btnReset.disabled = state === "disposed" || state === "refused" || state === "failed";
  }
  if (btnStep) {
    btnStep.disabled = state === "disposed" || state === "refused" || state === "failed";
  }
  emit({
    protocolVersion: GREYHOUND_PROTOCOL_VERSION,
    incarnation,
    type: "state",
    state,
    playheadSec,
    reducedMotion,
    audioState: currentAudioState(),
    clockSource: lastClockSource,
  });
  updateDiagnostics();
}

function renderWorkerPlan(planObj: unknown): boolean {
  if (!sceneHost || !descriptor) return false;
  const spec = {
    viewBoxX: -120,
    viewBoxY: -120,
    width: descriptor.presentation.width,
    height: descriptor.presentation.height,
    background: "#111318",
  };
  const sceneRes = planToSafeSvgScene(planObj as PlanResult, undefined, spec);
  if (!sceneRes.ok) {
    state = "refused";
    updateStatus(`REFUSED: ${sceneRes.error.code}`);
    emit({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation, type: "refused", code: sceneRes.error.code, message: sceneRes.error.message });
    return false;
  }
  const domRes = renderSceneDom(sceneHost, sceneRes.scene, document as unknown as DomDocumentLike, {
    responsive: true,
    label: descriptor.title,
  });
  if (!domRes.ok) {
    state = "refused";
    updateStatus(`REFUSED: ${domRes.error.code}`);
    emit({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation, type: "refused", code: domRes.error.code, message: domRes.error.message });
    return false;
  }
  return true;
}

function buildPayload(phaseSec: number): Record<string, unknown> {
  if (cues.length > 0) {
    return {
      ...sampleCueFrame(cues, phaseSec, 98, spectralEnvelope),
      ...controlValues,
    };
  }
  return {
    ...controlValues,
    phase: phaseSec,
  };
}

async function stepAt(phaseSec: number): Promise<void> {
  if (disposed || !descriptor || !runner || inFlightStep) return;
  inFlightStep = true;
  const stepToken = audioOpToken;
  const t0 = performance.now();
  const task = (async () => {
    const res = await runner!.run({
      kind: "step",
      incarnation,
      event: "render",
      payload: buildPayload(phaseSec),
    });
    if (disposed || stepToken !== audioOpToken) return;
    if (!res.ok) {
      state = "failed";
      updateStatus(res.error.code);
      emit({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation, type: "error", code: res.error.code, message: res.error.message });
      return;
    }
    const w = res.value;
    if (!w.ok || (w.kind !== "stepped" && w.kind !== "loaded" && w.kind !== "reset")) {
      state = "refused";
      const code = !w.ok ? w.code : "WORKER_BAD_KIND";
      const message = !w.ok ? w.message : "Unexpected worker response";
      updateStatus(code);
      emit({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation, type: "refused", code, message });
      return;
    }
    renderWorkerPlan(w.plan);
    const workMs = performance.now() - t0;
    emit({
      protocolVersion: GREYHOUND_PROTOCOL_VERSION,
      incarnation,
      type: "metrics",
      frameWorkMs: Number(workMs.toFixed(3)),
      fps: descriptor!.presentation.maxFps,
      droppedFrames,
      skewMs: lastSkewMs,
      clockSource: lastClockSource,
    });
  })();
  activeStepPromise = task;
  try {
    await task;
  } finally {
    if (activeStepPromise === task) activeStepPromise = null;
    inFlightStep = false;
  }
}

function stopLoop(): void {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function stopAudioNode(): void {
  if (activeSource && audioCtx && gainNode) {
    try {
      const now = audioCtx.currentTime;
      gainNode.gain.cancelScheduledValues(now);
      gainNode.gain.setValueAtTime(gainNode.gain.value, now);
      gainNode.gain.linearRampToValueAtTime(0, now + 0.015);
      activeSource.stop(now + 0.02);
    } catch {
      try {
        activeSource.stop();
      } catch {
        // ignore
      }
    }
    activeSource = null;
  }
}

async function ensureAudioPlaying(offsetSec: number): Promise<void> {
  if (!rawAudioBuffer || audioMuted) return;
  const token = ++audioOpToken;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      audioCtx = new Ctx();
      gainNode = audioCtx.createGain();
      gainNode.gain.value = audioMuted ? 0 : audioVolume;
      gainNode.connect(audioCtx.destination);
    }
    if (audioCtx.state === "suspended") {
      await audioCtx.resume();
    }
    if (token !== audioOpToken || disposed || state !== "playing") return;
    if (audioCtx.state !== "running") {
      audioBlocked = true;
      if (btnRetryAudio) btnRetryAudio.hidden = false;
      updateStatus("audio blocked — click Retry Audio");
      return;
    }
    audioBlocked = false;
    if (btnRetryAudio) btnRetryAudio.hidden = true;
    if (!decodedAudio && rawAudioBuffer) {
      const copy = rawAudioBuffer.slice(0);
      decodedAudio = await audioCtx.decodeAudioData(copy);
    }
    if (token !== audioOpToken || !decodedAudio || !gainNode || disposed || state !== "playing") return;
    stopAudioNode();
    const src = audioCtx.createBufferSource();
    src.buffer = decodedAudio;
    src.connect(gainNode);
    const now = audioCtx.currentTime;
    gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setValueAtTime(0.0001, now);
    gainNode.gain.linearRampToValueAtTime(audioMuted ? 0 : audioVolume, now + 0.015);
    const safeOffset = Math.min(Math.max(0, offsetSec), Math.max(0, decodedAudio.duration - 0.01));
    src.start(now, safeOffset);
    activeSource = src;
    audioClock?.start(safeOffset);
    updateStatus();
  } catch {
    if (token !== audioOpToken || disposed) return;
    audioBlocked = true;
    if (btnRetryAudio) btnRetryAudio.hidden = false;
    updateStatus("muted fallback");
  }
}

function tick(now: number): void {
  if (disposed || state !== "playing" || hidden || !descriptor) {
    stopLoop();
    return;
  }
  const minInterval = 1000 / descriptor.presentation.maxFps;
  if (now - lastRenderMs >= minInterval) {
    const dt = Math.min((now - lastRafMs) / 1000, 0.1);
    lastRafMs = now;
    lastRenderMs = now;
    if (audioClock) {
      const s = audioClock.sample(playheadSec);
      playheadSec = s.playheadSec;
      lastClockSource = s.clockSource;
      lastSkewMs = s.signedSkewMs;
      if (s.finished) {
        stopAudioNode();
        audioClock.reset();
        playheadSec = 0;
        if (loopPlayback) {
          audioClock.start(0);
          void ensureAudioPlaying(0);
        } else {
          state = "ready";
          updateStatus("finished");
          stopLoop();
          return;
        }
      }
    } else {
      playheadSec += dt;
      if (playheadSec >= descriptor.presentation.maxDurationSec) {
        playheadSec = 0;
      }
    }
    updateDiagnostics();
    if (inFlightStep) {
      droppedFrames += 1;
    } else {
      void stepAt(playheadSec);
    }
  } else {
    lastRafMs = now;
  }
  rafId = requestAnimationFrame(tick);
}

function startPlay(): void {
  if (disposed || !descriptor || state === "refused" || state === "failed" || state === "disposed") return;
  if (reducedMotion) {
    playheadSec += 0.25;
    void stepAt(playheadSec).then(() => updateStatus());
    return;
  }
  if (state === "playing") return;
  state = "playing";
  lastRafMs = performance.now();
  lastRenderMs = 0;
  audioClock?.start(playheadSec);
  void ensureAudioPlaying(playheadSec);
  updateStatus();
  if (!hidden) {
    rafId = requestAnimationFrame(tick);
  }
}

function pausePlay(): void {
  if (state !== "playing") return;
  audioOpToken += 1;
  stopLoop();
  stopAudioNode();
  if (audioClock) {
    playheadSec = audioClock.pause();
  }
  state = "paused";
  updateStatus();
}

function stopPlay(): void {
  audioOpToken += 1;
  stopLoop();
  stopAudioNode();
  audioClock?.stop();
  state = "stopped";
  updateStatus();
}

async function resetPlay(): Promise<void> {
  const token = ++audioOpToken;
  stopLoop();
  stopAudioNode();
  audioClock?.reset();
  playheadSec = 0;
  state = "ready";
  if (!descriptor || !runner) {
    updateStatus();
    return;
  }
  const defaults = buildInitialControlPayload(descriptor.controls);
  Object.assign(controlValues, defaults);
  syncControlInputs();
  updateStatus();
  if (activeStepPromise) {
    await activeStepPromise;
  }
  if (disposed || token !== audioOpToken) return;
  const res = await runner.run({
    kind: "reset",
    incarnation,
    entryEvent: "render",
    initialPayload: buildPayload(0),
  });
  if (disposed || token !== audioOpToken) return;
  if (res.ok && res.value.ok && res.value.kind === "reset") {
    renderWorkerPlan(res.value.plan);
    state = "ready";
    updateStatus();
  }
}

const inputRefs = new Map<string, HTMLInputElement | HTMLSelectElement>();

function syncControlInputs(): void {
  if (!descriptor) return;
  for (const c of descriptor.controls) {
    const el = inputRefs.get(c.id);
    if (!el) continue;
    const val = controlValues[c.param];
    if (c.type === "boolean" && el instanceof HTMLInputElement) {
      el.checked = Boolean(val);
    } else {
      el.value = String(val);
    }
  }
}

function renderControls(controls: readonly GreyhoundControlSpec[]): void {
  if (!controlsHost) return;
  controlsHost.replaceChildren();
  inputRefs.clear();
  for (const c of controls) {
    const wrap = document.createElement("label");
    wrap.className = "gh-control";
    const span = document.createElement("span");
    span.textContent = c.label;
    wrap.appendChild(span);

    if (c.type === "number") {
      const input = document.createElement("input");
      input.type = "range";
      input.min = String(c.min);
      input.max = String(c.max);
      input.step = String(c.step);
      input.value = String(c.initial);
      input.setAttribute("aria-label", c.label);
      input.addEventListener("input", () => {
        const num = Number(input.value);
        applyControl(c.id, num);
      });
      wrap.appendChild(input);
      inputRefs.set(c.id, input);
    } else if (c.type === "boolean") {
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = c.initial;
      input.setAttribute("aria-label", c.label);
      input.addEventListener("change", () => {
        applyControl(c.id, input.checked);
      });
      wrap.appendChild(input);
      inputRefs.set(c.id, input);
    } else {
      const select = document.createElement("select");
      select.setAttribute("aria-label", c.label);
      for (const opt of c.options) {
        const o = document.createElement("option");
        o.value = opt;
        o.textContent = opt;
        if (opt === c.initial) o.selected = true;
        select.appendChild(o);
      }
      select.addEventListener("change", () => {
        applyControl(c.id, select.value);
      });
      wrap.appendChild(select);
      inputRefs.set(c.id, select);
    }
    controlsHost.appendChild(wrap);
  }
}

function applyControl(id: string, value: number | boolean | string): void {
  if (!descriptor || disposed) return;
  const check = validateControlUpdate(descriptor.controls, id, value);
  if (!check.ok) {
    emit({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation, type: "refused", code: check.code, message: check.message });
    return;
  }
  controlValues[check.spec.param] = check.value;
  syncControlInputs();
  if (state !== "playing") {
    void stepAt(playheadSec);
  }
}

function disposeFrame(): void {
  if (disposed) return;
  audioOpToken += 1;
  disposed = true;
  stopLoop();
  stopAudioNode();
  if (audioCtx) {
    void audioCtx.close().catch(() => undefined);
    audioCtx = null;
  }
  decodedAudio = null;
  rawAudioBuffer = null;
  cues = [];
  spectralEnvelope = null;
  state = "disposed";
  if (runner) {
    runner.dispose();
    runner = null;
  }
  if (workerBlobUrl) {
    URL.revokeObjectURL(workerBlobUrl);
    workerBlobUrl = null;
  }
  updateDiagnostics();
  emit({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation, type: "disposed" });
  if (port) {
    port.close();
    port = null;
  }
}

btnMute?.addEventListener("click", () => {
  audioMuted = !audioMuted;
  btnMute.setAttribute("aria-pressed", audioMuted ? "true" : "false");
  btnMute.textContent = audioMuted ? "Unmute" : "Mute";
  if (gainNode && audioCtx) {
    gainNode.gain.setValueAtTime(audioMuted ? 0 : audioVolume, audioCtx.currentTime);
  }
});

inputVolume?.addEventListener("input", () => {
  const v = Number(inputVolume.value);
  if (Number.isFinite(v)) {
    audioVolume = Math.min(Math.max(0, v), 1);
    if (gainNode && audioCtx && !audioMuted) {
      gainNode.gain.setValueAtTime(audioVolume, audioCtx.currentTime);
    }
  }
});

btnRetryAudio?.addEventListener("click", () => {
  void ensureAudioPlaying(playheadSec);
});

btnPlay?.addEventListener("click", () => {
  if (state === "playing") pausePlay();
  else startPlay();
});
btnStop?.addEventListener("click", stopPlay);
btnReset?.addEventListener("click", () => void resetPlay());
btnStep?.addEventListener("click", () => {
  pausePlay();
  playheadSec += 0.25;
  audioClock?.seek(playheadSec);
  void stepAt(playheadSec).then(() => updateStatus());
});

document.addEventListener("keydown", (ev) => {
  const target = ev.target as HTMLElement | null;
  if (target && (target.tagName === "INPUT" || target.tagName === "SELECT")) return;
  if (ev.key === " " || ev.key === "k" || ev.key === "K") {
    ev.preventDefault();
    if (state === "playing") pausePlay();
    else startPlay();
  } else if (ev.key === "r" || ev.key === "R") {
    void resetPlay();
  } else if (ev.key === "s" || ev.key === "S") {
    stopPlay();
  } else if (ev.key === "ArrowRight") {
    pausePlay();
    playheadSec += 0.25;
    audioClock?.seek(playheadSec);
    void stepAt(playheadSec).then(() => updateStatus());
  } else if (ev.key === "ArrowLeft") {
    pausePlay();
    playheadSec = Math.max(0, playheadSec - 0.25);
    audioClock?.seek(playheadSec);
    void stepAt(playheadSec).then(() => updateStatus());
  }
});

document.addEventListener("visibilitychange", () => {
  hidden = document.visibilityState === "hidden";
  if (hidden && state === "playing") {
    pausePlay();
  }
});

async function handleInit(msg: HostInitMessage, transferredPort: MessagePort): Promise<void> {
  const t0 = performance.now();
  port = transferredPort;
  incarnation = msg.incarnation;

  const admitted = admitExhibitDescriptor(msg.descriptor);
  if (!admitted.ok) {
    state = "refused";
    updateStatus(admitted.code);
    emit({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation, type: "refused", code: admitted.code, message: admitted.message });
    return;
  }
  descriptor = admitted.admitted.descriptor;
  Object.assign(controlValues, buildInitialControlPayload(descriptor.controls));
  renderControls(descriptor.controls);

  if (msg.preparedMedia && msg.preparedMedia.length > 0) {
    for (const m of msg.preparedMedia) {
      if (m.kind === "data") {
        const textRes = decodeStrictUtf8(new Uint8Array(m.buffer));
        if (textRes.ok) {
          try {
            const parsed = JSON.parse(textRes.text);
            if (Array.isArray(parsed)) {
              cues = parsed as MusicalCue[];
              spectralEnvelope = null;
            } else if (parsed && typeof parsed === "object" && Array.isArray(parsed.cues)) {
              cues = parsed.cues as MusicalCue[];
              if (
                parsed.spectral &&
                typeof parsed.spectral === "object" &&
                typeof parsed.spectral.dtSec === "number" &&
                Array.isArray(parsed.spectral.rms) &&
                Array.isArray(parsed.spectral.brightness)
              ) {
                spectralEnvelope = parsed.spectral as SpectralEnvelope;
              }
            }
          } catch {
            // handled by refusal if invalid
          }
        }
      } else if (m.kind === "audio") {
        rawAudioBuffer = m.buffer;
        if (audioControlsEl) audioControlsEl.hidden = false;
      }
    }
    const audioEntry = descriptor.preparedMedia?.find((e) => e.kind === "audio");
    const dur = audioEntry?.durationSec ?? descriptor.presentation.maxDurationSec;
    audioClock = createAudioMasterClock({
      durationSec: dur,
      getAudioTime: () => audioCtx?.currentTime ?? null,
      getOutputTimestamp: () => (audioCtx && typeof audioCtx.getOutputTimestamp === "function" ? audioCtx.getOutputTimestamp() : null),
      getHostTimeMs: () => performance.now(),
    });
  }

  port.onmessage = (ev: MessageEvent) => {
    if (disposed) return;
    if (!rateLimiter.allow(performance.now())) {
      emit({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation, type: "refused", code: "RATE_LIMIT_EXCEEDED", message: "Message rate limit exceeded" });
      return;
    }
    if (!validateHostCommand(ev.data, incarnation)) {
      emit({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation, type: "refused", code: "FORGED_OR_INVALID_COMMAND", message: "Invalid host command" });
      return;
    }
    if (ev.data.seq <= lastSeq) {
      emit({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation, type: "refused", code: "STALE_SEQ", message: "Out-of-order command sequence" });
      return;
    }
    lastSeq = ev.data.seq;
    switch (ev.data.type) {
      case "play":
        startPlay();
        break;
      case "pause":
        pausePlay();
        break;
      case "stop":
        stopPlay();
        break;
      case "reset":
        void resetPlay();
        break;
      case "seek": {
        const audioDur = descriptor.preparedMedia?.find((e) => e.kind === "audio")?.durationSec;
        const maxDur = audioDur ?? descriptor.presentation.maxDurationSec;
        const targetSec = Math.min(Math.max(0, ev.data.tSec), maxDur);
        audioOpToken += 1;
        stopAudioNode();
        playheadSec = targetSec;
        audioClock?.seek(targetSec);
        if (state === "playing") {
          void ensureAudioPlaying(targetSec);
        }
        void stepAt(targetSec).then(() => updateStatus());
        break;
      }
      case "control":
        applyControl(ev.data.id, ev.data.value);
        break;
      case "visibility":
        hidden = ev.data.hidden;
        if (hidden && state === "playing") pausePlay();
        break;
      case "dispose":
        disposeFrame();
        break;
    }
  };
  port.start();

  const runnerRes = createBoundedRunner<GreyhoundWorkerRequest, GreyhoundWorkerResponse>({
    createWorker: () => {
      if (msg.workerSource) {
        workerBlobUrl = URL.createObjectURL(new Blob([msg.workerSource], { type: "application/javascript" }));
        return new Worker(workerBlobUrl);
      }
      return new Worker(workerUrl, { type: "module" });
    },
    timeoutMs: 2500,
    maxPayloadBytes: 327_680,
    maxStringBytes: 262_144,
    validateResponse: validateWorkerResponse,
  });

  if (!runnerRes.ok) {
    state = "failed";
    updateStatus(runnerRes.error.code);
    emit({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation, type: "error", code: runnerRes.error.code, message: runnerRes.error.message });
    return;
  }
  runner = runnerRes.runner;

  const loadRes = await runner.run({
    kind: "load",
    incarnation,
    cartridgeJson: msg.cartridgeJson,
    expectedCanonicalDigest: descriptor.cartridge.canonicalDigest,
    entryEvent: "render",
    initialPayload: buildPayload(0),
  });
  if (disposed) return;

  if (!loadRes.ok) {
    state = "failed";
    updateStatus(loadRes.error.code);
    emit({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation, type: "error", code: loadRes.error.code, message: loadRes.error.message });
    return;
  }

  if (!loadRes.value.ok || loadRes.value.kind !== "loaded") {
    state = "refused";
    const code = !loadRes.value.ok ? loadRes.value.code : "LOAD_FAILED";
    const message = !loadRes.value.ok ? loadRes.value.message : "Failed to load cartridge";
    updateStatus(code);
    emit({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation, type: "refused", code, message });
    return;
  }

  if (renderWorkerPlan(loadRes.value.plan)) {
    state = "ready";
    const loadMs = Number((performance.now() - t0).toFixed(2));
    updateStatus();
    emit({
      protocolVersion: GREYHOUND_PROTOCOL_VERSION,
      incarnation,
      type: "metrics",
      frameWorkMs: loadMs,
      fps: descriptor.presentation.maxFps,
      droppedFrames: 0,
      loadMs,
    });
  }
}

window.addEventListener("message", (ev: MessageEvent) => {
  if (port !== null) return; // already initialized
  if (ev.source !== window.parent) return;
  const isOpaque = window.location.origin === "null";
  if (!isOpaque && expectedParentOrigin && ev.origin !== expectedParentOrigin) return;
  const data = ev.data as HostInitMessage | null;
  if (!data || typeof data !== "object" || data.type !== "greyhound:init" || data.protocolVersion !== GREYHOUND_PROTOCOL_VERSION) {
    return;
  }
  const transferredPort = ev.ports?.[0];
  if (!transferredPort) return;
  void handleInit(data, transferredPort);
});
