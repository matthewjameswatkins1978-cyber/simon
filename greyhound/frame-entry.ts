import { createBoundedRunner } from "../exhibit/lib/bounded-runner.js";
import { DomContainerLike, DomDocumentLike, renderSceneDom } from "../exhibit/lib/safe-dom.js";
import { PlanResult } from "../src/core/types.js";
import { admitExhibitDescriptor, GreyhoundControlSpec, GreyhoundExhibitDescriptor } from "../src/greyhound/descriptor.js";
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
let disposed = false;
let hidden = false;
let droppedFrames = 0;
let lastSeq = -1;
const controlValues: Record<string, number | boolean | string> = {};
const rateLimiter = createMessageRateLimiter({ maxMessages: 120, windowMs: 1000 });
const reducedMotion = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

const runnerRes = createBoundedRunner<GreyhoundWorkerRequest, GreyhoundWorkerResponse>({
  createWorker: () => new Worker(workerUrl, { type: "module" }),
  timeoutMs: 2500,
  maxPayloadBytes: 327_680,
  maxStringBytes: 262_144,
  validateResponse: validateWorkerResponse,
});

const sceneHost = document.getElementById("scene-host") as (HTMLElement & DomContainerLike) | null;
const statusEl = document.getElementById("status-text");
const controlsHost = document.getElementById("controls-host");
const btnPlay = document.getElementById("btn-play") as HTMLButtonElement | null;
const btnStop = document.getElementById("btn-stop") as HTMLButtonElement | null;
const btnReset = document.getElementById("btn-reset") as HTMLButtonElement | null;
const btnStep = document.getElementById("btn-step") as HTMLButtonElement | null;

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
  });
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
  return {
    ...controlValues,
    phase: phaseSec,
  };
}

async function stepAt(phaseSec: number): Promise<void> {
  if (disposed || !descriptor || !runnerRes.ok || inFlightStep) return;
  inFlightStep = true;
  const t0 = performance.now();
  try {
    const res = await runnerRes.runner.run({
      kind: "step",
      incarnation,
      event: "render",
      payload: buildPayload(phaseSec),
    });
    if (disposed) return;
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
      fps: descriptor.presentation.maxFps,
      droppedFrames,
    });
  } finally {
    inFlightStep = false;
  }
}

function stopLoop(): void {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function tick(now: number): void {
  if (disposed || state !== "playing" || hidden || !descriptor) {
    stopLoop();
    return;
  }
  const minInterval = 1000 / descriptor.presentation.maxFps;
  if (now - lastRenderMs >= minInterval) {
    const dt = Math.min((now - lastRafMs) / 1000, 0.1); // cap delta to prevent catch-up storms
    lastRafMs = now;
    lastRenderMs = now;
    playheadSec += dt;
    if (playheadSec >= descriptor.presentation.maxDurationSec) {
      playheadSec = 0;
    }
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
    // Reduced motion: advance a single step rather than continuous auto-animation
    playheadSec += 0.25;
    void stepAt(playheadSec).then(() => updateStatus());
    return;
  }
  if (state === "playing") return;
  state = "playing";
  lastRafMs = performance.now();
  lastRenderMs = 0;
  updateStatus();
  if (!hidden) {
    rafId = requestAnimationFrame(tick);
  }
}

function pausePlay(): void {
  if (state !== "playing") return;
  stopLoop();
  state = "paused";
  updateStatus();
}

function stopPlay(): void {
  stopLoop();
  state = "stopped";
  updateStatus();
}

async function resetPlay(): Promise<void> {
  stopLoop();
  playheadSec = 0;
  if (!descriptor || !runnerRes.ok) return;
  const defaults = buildInitialControlPayload(descriptor.controls);
  Object.assign(controlValues, defaults);
  syncControlInputs();
  const res = await runnerRes.runner.run({
    kind: "reset",
    incarnation,
    entryEvent: "render",
    initialPayload: buildPayload(0),
  });
  if (disposed) return;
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
  disposed = true;
  stopLoop();
  state = "disposed";
  if (runnerRes.ok) {
    runnerRes.runner.dispose();
  }
  emit({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation, type: "disposed" });
  if (port) {
    port.close();
    port = null;
  }
}

btnPlay?.addEventListener("click", () => {
  if (state === "playing") pausePlay();
  else startPlay();
});
btnStop?.addEventListener("click", stopPlay);
btnReset?.addEventListener("click", () => void resetPlay());
btnStep?.addEventListener("click", () => {
  pausePlay();
  playheadSec += 0.25;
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
    void stepAt(playheadSec).then(() => updateStatus());
  } else if (ev.key === "ArrowLeft") {
    pausePlay();
    playheadSec = Math.max(0, playheadSec - 0.25);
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
      case "seek":
        playheadSec = Math.min(ev.data.tSec, descriptor?.presentation.maxDurationSec ?? ev.data.tSec);
        void stepAt(playheadSec).then(() => updateStatus());
        break;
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

  if (!runnerRes.ok) {
    state = "failed";
    updateStatus(runnerRes.error.code);
    emit({ protocolVersion: GREYHOUND_PROTOCOL_VERSION, incarnation, type: "error", code: runnerRes.error.code, message: runnerRes.error.message });
    return;
  }

  const loadRes = await runnerRes.runner.run({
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
  if (expectedParentOrigin && ev.origin !== expectedParentOrigin) return;
  const data = ev.data as HostInitMessage | null;
  if (!data || typeof data !== "object" || data.type !== "greyhound:init" || data.protocolVersion !== GREYHOUND_PROTOCOL_VERSION) {
    return;
  }
  const transferredPort = ev.ports?.[0];
  if (!transferredPort) return;
  void handleInit(data, transferredPort);
});
