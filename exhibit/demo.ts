import EXHIBIT_SIMON_P from "../examples/exhibit_simon_p_motif.simon";
import EXHIBIT_POLYRHYTHM from "../examples/exhibit_polyrhythm_3_4.simon";
import EXHIBIT_CROSS_MEDIA from "../examples/exhibit_cross_media.simon";
import { check, plan } from "../src/core/index.js";
import { makeRat, RatValue } from "../src/core/rational.js";
import { Span } from "../src/core/types.js";
import { createExhibitHost } from "../src/host/exhibit-capabilities.js";
import { run } from "../src/host/runner.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";
import { createAudioGate } from "./lib/audio-gate.js";
import { createBoundedRunner, WorkerLike } from "./lib/bounded-runner.js";
import { createEditSession } from "./lib/edit-session.js";
import { createEmbed, EmbedContainerLike, EmbedDocumentLike, EmbedInstance } from "./lib/embed.js";
import { renderSceneDom, SvgSceneDescriptor, SvgSceneElement } from "./lib/safe-dom.js";
import { createSharedClock, SharedClock } from "./lib/shared-clock.js";
import { handleWorkerRequest, WorkerRequest, WorkerResponse } from "./worker.js";

const BEAT_SECONDS = 0.5;
const WORKER_TIMEOUT_MS = 500;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const PLAYGROUND_EXAMPLES: Readonly<Record<string, { readonly title: string; readonly source: string }>> = {
  simon_p_motif: { title: "Simon-P Euclidean Motif", source: EXHIBIT_SIMON_P },
  polyrhythm_3_4: { title: "3:4 Exact Rational Polyrhythm", source: EXHIBIT_POLYRHYTHM },
  cross_media_aplus: { title: "A+ Cross-Media Exhibit", source: EXHIBIT_CROSS_MEDIA },
};

export interface KeyframeState {
  readonly tN: number;
  readonly tD: number;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly rotationDeg: number;
  readonly color: string;
}

export interface EvaluatedCursor {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly rotationDeg: number;
  readonly color: string;
}

export interface ActionSpanBinding {
  readonly actionIndex: number;
  readonly capability: string;
  readonly span: Span;
  readonly startBeat: number;
  readonly endBeat: number;
}

export function buildActionSpanBindings(
  actions: readonly { readonly capability: string; readonly args: readonly unknown[] }[],
  actionSpans: readonly (Span | null)[] | undefined
): ActionSpanBinding[] {
  if (!actionSpans) return [];
  const out: ActionSpanBinding[] = [];
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i]!;
    const sp = actionSpans[i];
    if (!sp) continue;
    let startBeat = 0;
    let endBeat = 0;
    if (a.capability === "music.tone" && typeof a.args[1] === "number" && typeof a.args[2] === "number") {
      startBeat = a.args[1] / Math.max(1, a.args[2]);
      const dur = typeof a.args[3] === "number" && typeof a.args[4] === "number" ? a.args[3] / Math.max(1, a.args[4]) : 0.25;
      endBeat = startBeat + dur;
    } else if (a.capability === "anim.keyframe" && typeof a.args[0] === "number" && typeof a.args[1] === "number") {
      startBeat = a.args[0] / Math.max(1, a.args[1]);
      endBeat = startBeat + 0.25;
    }
    out.push({ actionIndex: i, capability: a.capability, span: sp, startBeat, endBeat });
  }
  return out;
}

export function evaluateKeyframeAtBeat(keyframes: readonly KeyframeState[], beatPos: number): EvaluatedCursor | null {
  if (keyframes.length === 0) return null;
  const sorted = [...keyframes].sort((a, b) => a.tN / a.tD - b.tN / b.tD);
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  const firstT = first.tN / first.tD;
  const lastT = last.tN / last.tD;
  if (beatPos <= firstT) {
    return { x: first.x, y: first.y, scale: first.scale, rotationDeg: first.rotationDeg, color: first.color };
  }
  if (beatPos >= lastT) {
    return { x: last.x, y: last.y, scale: last.scale, rotationDeg: last.rotationDeg, color: last.color };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!;
    const b = sorted[i + 1]!;
    const ta = a.tN / a.tD;
    const tb = b.tN / b.tD;
    if (beatPos >= ta && beatPos <= tb) {
      const span = tb - ta;
      const u = span > 0 ? (beatPos - ta) / span : 0;
      return {
        x: a.x + (b.x - a.x) * u,
        y: a.y + (b.y - a.y) * u,
        scale: a.scale + (b.scale - a.scale) * u,
        rotationDeg: a.rotationDeg + (b.rotationDeg - a.rotationDeg) * u,
        color: u < 0.5 ? a.color : b.color,
      };
    }
  }
  return { x: last.x, y: last.y, scale: last.scale, rotationDeg: last.rotationDeg, color: last.color };
}

function buildMotifScene(
  host: ReturnType<typeof createExhibitHost>,
  actions: readonly { readonly capability: string }[],
  beatPos: number,
  activeIndices: ReadonlySet<number>
): SvgSceneDescriptor {
  const elements: SvgSceneElement[] = [];
  let segActionIdx = 0;
  const segActionIndices: number[] = [];
  const kfActionIndices: number[] = [];
  for (let i = 0; i < actions.length; i++) {
    if (actions[i]!.capability === "gfx.segment") segActionIndices.push(i);
    if (actions[i]!.capability === "anim.keyframe") kfActionIndices.push(i);
  }

  for (const s of host.segments) {
    const aIdx = segActionIndices[segActionIdx] ?? 0;
    segActionIdx++;
    if (!HEX_COLOR_RE.test(s.color)) continue;
    elements.push({
      type: "line",
      x1: s.x1,
      y1: s.y1,
      x2: s.x2,
      y2: s.y2,
      stroke: s.color,
      "stroke-width": s.width,
      "stroke-linecap": "round",
      className: activeIndices.has(aIdx) ? "out-active" : undefined,
      actionIndex: aIdx,
    });
  }

  for (let i = 0; i < host.keyframes.length; i++) {
    const kf = host.keyframes[i]!;
    const aIdx = kfActionIndices[i] ?? 0;
    if (!HEX_COLOR_RE.test(kf.color)) continue;
    elements.push({
      type: "circle",
      cx: kf.x,
      cy: kf.y,
      r: 2.5 * kf.scale,
      fill: kf.color,
      "fill-opacity": 0.45,
      className: activeIndices.has(aIdx) ? "out-active" : undefined,
      actionIndex: aIdx,
    });
  }

  const cur = evaluateKeyframeAtBeat(host.keyframes, beatPos);
  if (cur && HEX_COLOR_RE.test(cur.color)) {
    elements.push({
      type: "polygon",
      points: [
        { x: 0, y: -8 },
        { x: 6, y: 6 },
        { x: -6, y: 6 },
      ],
      fill: cur.color,
      stroke: "#ffffff",
      "stroke-width": 1.2,
      transform: `translate(${cur.x.toFixed(2)}, ${cur.y.toFixed(2)}) rotate(${cur.rotationDeg.toFixed(1)}) scale(${cur.scale.toFixed(2)})`,
    });
  }

  return {
    viewBoxX: -120,
    viewBoxY: -120,
    width: 240,
    height: 240,
    background: "#111318",
    elements,
  };
}

function buildRibbonScene(
  host: ReturnType<typeof createExhibitHost>,
  actions: readonly { readonly capability: string }[],
  beatPos: number,
  maxBeat: number,
  activeIndices: ReadonlySet<number>
): SvgSceneDescriptor {
  const w = 360;
  const h = 56;
  const span = Math.max(0.25, maxBeat);
  const elements: SvgSceneElement[] = [];
  const toneActionIndices: number[] = [];
  for (let i = 0; i < actions.length; i++) {
    if (actions[i]!.capability === "music.tone") toneActionIndices.push(i);
  }

  for (let i = 0; i < host.tones.length; i++) {
    const t = host.tones[i]!;
    const aIdx = toneActionIndices[i] ?? 0;
    const s = t.startN / t.startD;
    const d = t.durN / t.durD;
    const x = 8 + (s / span) * (w - 16);
    const rw = Math.max(3, (d / span) * (w - 16) - 2);
    const isActive = beatPos >= s && beatPos < s + d;
    elements.push({
      type: "rect",
      x,
      y: 14,
      width: rw,
      height: 26,
      fill: isActive || activeIndices.has(aIdx) ? "#f4b942" : "#3b82f6",
      "fill-opacity": isActive ? 0.95 : 0.7,
      stroke: "#eef1f7",
      "stroke-width": activeIndices.has(aIdx) ? 1.5 : 0.6,
      actionIndex: aIdx,
    });
  }

  const playX = 8 + Math.min(1, Math.max(0, beatPos / span)) * (w - 16);
  elements.push({
    type: "line",
    x1: playX,
    y1: 6,
    x2: playX,
    y2: h - 6,
    stroke: "#f87171",
    "stroke-width": 2,
  });

  return {
    width: w,
    height: h,
    background: "#0d1016",
    elements,
  };
}

export function runExhibitRender(
  svgContainer: HTMLElement,
  statusEl: HTMLElement,
  config: { hits: number; steps: number; rotate_k: number; reverse_pat: boolean; invert_pitch: boolean; tuning: string; seed: number },
  source: string = EXHIBIT_CROSS_MEDIA
) {
  const host = createExhibitHost();
  const checked = check(source, { manifest: host.manifest, libraries: ALL_STD_LIBRARIES });
  if (checked.status !== "valid") {
    statusEl.textContent = `Check failed: ${JSON.stringify(checked.diagnostics)}`;
    return null;
  }
  const planned = plan(checked, "compose", config, null);
  if (!planned.ok) {
    statusEl.textContent = `Plan failed: ${planned.error.code} ${planned.error.message}`;
    return null;
  }
  const outcome = run(planned, host.manifest, host.grants, host.executors);
  const scene = buildMotifScene(host, planned.actions, 0, new Set());
  renderSceneDom(svgContainer, scene, document, { responsive: false, label: "Simon motif" });
  statusEl.textContent = `status=${outcome.status} | segments=${host.segments.length} | tones=${host.tones.length} | keyframes=${host.keyframes.length} | fuel=${planned.metrics.fuelUsed}`;
  const cursor = svgContainer.querySelector("polygon") as SVGGElement | null;
  return { host, cursor };
}

function renderHighlightedCode(
  preEl: HTMLElement,
  source: string,
  activeSpans: readonly Span[] = []
): void {
  const tokenRe = /(\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|\b(?:type|fn|on|let|if|else|true|false)\b|\?[a-zA-Z_][a-zA-Z0-9_]*|\b\d+\/\d+r\b|\b\d+(?:\.\d+)?\b|\|>|\.\.|@)/g;
  const frag = document.createDocumentFragment();
  const isOffsetActive = (start: number, end: number) =>
    activeSpans.some((sp) => start < sp.end && end > sp.start);

  let lastIdx = 0;
  for (const m of source.matchAll(tokenRe)) {
    const idx = m.index ?? 0;
    if (idx > lastIdx) {
      frag.appendChild(document.createTextNode(source.slice(lastIdx, idx)));
    }
    const tok = m[0]!;
    const span = document.createElement("span");
    if (tok.startsWith("//")) span.className = "tok-cmt";
    else if (tok.startsWith('"')) span.className = "tok-str";
    else if (tok.startsWith("?")) span.className = "tok-hole";
    else if (/^(type|fn|on|let|if|else)$/.test(tok)) span.className = "tok-kw";
    else if (/^(true|false)$/.test(tok)) span.className = "tok-bool";
    else if (tok.endsWith("r") && tok.includes("/")) span.className = "tok-rat";
    else if (/^\d/.test(tok)) span.className = "tok-num";
    else span.className = "tok-op";
    if (isOffsetActive(idx, idx + tok.length)) {
      span.className += " tok-active-span";
    }
    span.textContent = tok;
    frag.appendChild(span);
    lastIdx = idx + tok.length;
  }
  if (lastIdx < source.length) {
    frag.appendChild(document.createTextNode(source.slice(lastIdx)));
  }
  if (source.endsWith("\n")) frag.appendChild(document.createTextNode(" "));
  preEl.replaceChildren(frag);
}

if (typeof document !== "undefined") {
  const svgEl = document.getElementById("svg-stage")!;
  const ribbonEl = document.getElementById("timeline-ribbon")!;
  const statusEl = document.getElementById("status")!;
  const diagEl = document.getElementById("diagnostics")!;
  const editorEl = document.getElementById("source-editor") as HTMLTextAreaElement;
  const highlightEl = document.getElementById("source-highlight")!;
  const exampleEl = document.getElementById("example-select") as HTMLSelectElement;
  const hitsEl = document.getElementById("hits") as HTMLInputElement;
  const rotEl = document.getElementById("rotate_k") as HTMLInputElement;
  const revEl = document.getElementById("reverse_pat") as HTMLInputElement;
  const invEl = document.getElementById("invert_pitch") as HTMLInputElement;
  const tuningEl = document.getElementById("tuning") as HTMLSelectElement;
  const seedEl = document.getElementById("seed") as HTMLInputElement;
  const audioOptInEl = document.getElementById("audio-opt-in") as HTMLInputElement;
  const checkBtn = document.getElementById("check-btn") as HTMLButtonElement;
  const runBtn = document.getElementById("run-btn") as HTMLButtonElement;
  const formatBtn = document.getElementById("format-btn") as HTMLButtonElement;
  const cancelBtn = document.getElementById("cancel-btn") as HTMLButtonElement;
  const playBtn = document.getElementById("play-btn") as HTMLButtonElement;
  const pauseBtn = document.getElementById("pause-btn") as HTMLButtonElement;
  const stopBtn = document.getElementById("stop-btn") as HTMLButtonElement;
  const resetBtn = document.getElementById("reset-btn") as HTMLButtonElement;

  const runnerRes = createBoundedRunner<Omit<WorkerRequest, "id">, WorkerResponse>({
    timeoutMs: WORKER_TIMEOUT_MS,
    createWorker: () => {
      if (typeof Worker === "undefined") {
        return {
          onmessage: null,
          onerror: null,
          postMessage(msg: unknown) {
            const m = msg as { readonly id: number; readonly payload: Omit<WorkerRequest, "id"> };
            const res = handleWorkerRequest({ ...m.payload, id: m.id } as WorkerRequest);
            queueMicrotask(() => this.onmessage?.({ data: { type: "result", id: m.id, value: res } }));
          },
          terminate() {},
        } satisfies WorkerLike;
      }
      return new Worker("./worker.bundle.js", { type: "module" }) as unknown as WorkerLike;
    },
  });
  const workerRunner = runnerRes.ok ? runnerRes.runner : null;

  const audioGateRes = createAudioGate({
    maxNotes: 256,
    maxNotesPerTick: 16,
    createEngine: () => {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      const ac = AudioCtx ? new AudioCtx() : null;
      const oscs: OscillatorNode[] = [];
      return {
        scheduleNote(n) {
          if (!ac) return;
          const now = ac.currentTime;
          const durSec = Math.max(0.05, (n.duration.n / n.duration.d) * BEAT_SECONDS * 0.9);
          const osc = ac.createOscillator();
          const gain = ac.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(n.hz, now);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.exponentialRampToValueAtTime(Math.max(0.002, n.gain * 0.18), now + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, now + durSec);
          osc.connect(gain);
          gain.connect(ac.destination);
          osc.start(now);
          osc.stop(now + durSec + 0.02);
          oscs.push(osc);
        },
        stopAll() {
          for (const o of oscs.splice(0)) {
            try { o.stop(); } catch { /* ignore */ }
            try { o.disconnect(); } catch { /* ignore */ }
          }
        },
        dispose() {
          this.stopAll?.();
          if (ac && ac.state !== "closed") void ac.close().catch(() => {});
        },
      };
    },
  });
  const audioGate = audioGateRes.ok ? audioGateRes.gate : null;

  let latest: {
    source: string;
    revision: string;
    host: ReturnType<typeof createExhibitHost>;
    actions: readonly { readonly capability: string; readonly args: readonly unknown[] }[];
    spanBindings: ActionSpanBinding[];
    maxBeat: number;
    clock: SharedClock;
    rafId: number;
  } | null = null;
  let hoveredActionIndices = new Set<number>();
  let embedA: { embed: EmbedInstance; clock: SharedClock; rafId: number } | null = null;
  let embedB: { embed: EmbedInstance; clock: SharedClock; rafId: number } | null = null;

  const currentConfig = () => ({
    hits: Number(hitsEl.value),
    steps: 8,
    rotate_k: Number(rotEl.value),
    reverse_pat: revEl.checked,
    invert_pitch: invEl.checked,
    tuning: tuningEl.value,
    seed: Number(seedEl.value),
  });

  const updatePlaybackAttrs = (state: "idle" | "playing" | "paused" | "stopped" | "completed", frames: number, beat: number) => {
    svgEl.setAttribute("data-playback-state", state);
    svgEl.setAttribute("data-active-sessions", state === "playing" ? "1" : "0");
    svgEl.setAttribute("data-anim-frames", String(frames));
    svgEl.setAttribute("data-anim-beat", beat.toFixed(3));
    if (latest) svgEl.setAttribute("data-revision", latest.revision);
    if (audioGate) svgEl.setAttribute("data-audio-state", audioGate.state());
    if (editSession) svgEl.setAttribute("data-stale-dropped", String(editSession.stats().staleDropped));
    if (workerRunner) svgEl.setAttribute("data-worker-terminations", String(workerRunner.terminatedWorkers()));
  };

  const activeSpansAtBeat = (beatPos: number): { indices: Set<number>; spans: Span[] } => {
    const indices = new Set<number>(hoveredActionIndices);
    const spans: Span[] = [];
    if (!latest || editorEl.value !== latest.source) return { indices, spans };
    const cursorPos = editorEl.selectionStart ?? -1;
    for (const b of latest.spanBindings) {
      const atPlayhead = beatPos >= b.startBeat && beatPos < b.endBeat;
      const atCursor = cursorPos >= b.span.start && cursorPos <= b.span.end;
      if (atPlayhead || atCursor || hoveredActionIndices.has(b.actionIndex)) {
        indices.add(b.actionIndex);
        spans.push(b.span);
      }
    }
    return { indices, spans };
  };

  const renderViewsAtBeat = (beatPos: number) => {
    if (!latest) return;
    const { indices, spans } = activeSpansAtBeat(beatPos);
    renderSceneDom(svgEl, buildMotifScene(latest.host, latest.actions, beatPos, indices), document, {
      responsive: false,
      label: "Simon motif",
    });
    renderSceneDom(ribbonEl, buildRibbonScene(latest.host, latest.actions, beatPos, latest.maxBeat, indices), document, {
      responsive: false,
      label: "Timeline ribbon",
    });
    renderHighlightedCode(highlightEl, editorEl.value, spans);
  };

  const renderDiagnostics = (res: WorkerResponse) => {
    if (res.diagnostics.length === 0 && res.holes.length === 0) {
      diagEl.textContent = "OK: 0 diagnostics";
      diagEl.className = "diag-ok";
      return;
    }
    const lines = res.diagnostics.map(
      (d) => `[${d.code}]${d.line ? ` L${d.line}:${d.col}` : ""} ${d.message}${d.suggestions?.length ? ` (Fix: ${d.suggestions.join("; ")})` : ""}`
    );
    for (const h of res.holes) {
      lines.push(`[HOLE ?${h.name}] expected ${h.expectedType}`);
    }
    diagEl.textContent = lines.join("\n");
    diagEl.className = res.diagnostics.length > 0 ? "diag-err" : "diag-warn";
  };

  const editSessionRes = createEditSession<WorkerResponse>({
    debounceMs: 180,
    check: async (src) => {
      if (!workerRunner) return { diagnostics: [] };
      const r = await workerRunner.run({ kind: "check", source: src });
      if (!r.ok) {
        return { diagnostics: [{ code: r.error.code, message: r.error.message }] };
      }
      return { diagnostics: r.value.diagnostics, result: r.value };
    },
  });
  const editSession = editSessionRes.ok ? editSessionRes.session : null;
  editSession?.onDiagnostics((rec) => {
    if (rec.result) {
      renderDiagnostics(rec.result);
    } else if (rec.diagnostics.length > 0) {
      diagEl.textContent = rec.diagnostics.map((d) => `[${d.code ?? "ERROR"}] ${d.message}`).join("\n");
      diagEl.className = "diag-err";
    }
  });

  const stopPlayback = (nextState: "idle" | "stopped" | "completed" = "stopped") => {
    if (latest) {
      cancelAnimationFrame(latest.rafId);
      latest.clock.stop();
      renderViewsAtBeat(0);
    }
    updatePlaybackAttrs(nextState, Number(svgEl.getAttribute("data-anim-frames") ?? "0"), 0);
  };

  const runProgram = async () => {
    stopPlayback("idle");
    if (!workerRunner) return;
    const source = editorEl.value;
    const r = await workerRunner.run({ kind: "plan", source, event: "compose", payload: currentConfig() });
    if (!r.ok) {
      diagEl.textContent = `[${r.error.code}] ${r.error.message}`;
      diagEl.className = "diag-err";
      statusEl.textContent = `status=error | ${r.error.code}`;
      return;
    }
    const res = r.value;
    renderDiagnostics(res);
    if (!res.ok || !res.planResult || !res.planResult.ok) {
      statusEl.textContent = `status=${res.status} | worker blocked execution`;
      return;
    }
    const host = createExhibitHost();
    const outcome = run(res.planResult, host.manifest, host.grants, host.executors);
    const maxBeat = Math.max(0.5, host.keyframes.reduce((acc, k) => Math.max(acc, k.tN / k.tD), 0) + 0.5);
    const totalSecRat = makeRat(Math.max(1, Math.round(maxBeat * BEAT_SECONDS * 12)), 12);
    const clockRes = createSharedClock({ total: totalSecRat, fps: 24 });
    if (!clockRes.ok) return;
    const clock = clockRes.clock;
    const spanBindings = buildActionSpanBindings(res.planResult.actions, res.planResult.actionSpans);

    const scheduledToneIdx = new Set<number>();
    audioGate?.detachClock();
    audioGate?.attachClock(clock, (frame) => {
      const beat = (frame.t.n / frame.t.d) / BEAT_SECONDS;
      const out: { hz: number; duration: RatValue; gain: number }[] = [];
      for (let i = 0; i < host.tones.length; i++) {
        if (scheduledToneIdx.has(i)) continue;
        const t = host.tones[i]!;
        if (beat >= t.startN / t.startD) {
          scheduledToneIdx.add(i);
          out.push({ hz: t.hz, duration: makeRat(t.durN, t.durD), gain: t.velocity });
        }
      }
      return out;
    });

    clock.attach({
      id: "exhibit-views",
      onFrame(frame) {
        const beat = (frame.t.n / frame.t.d) / BEAT_SECONDS;
        renderViewsAtBeat(beat);
        const curFrames = Number(svgEl.getAttribute("data-anim-frames") ?? "0") + 1;
        updatePlaybackAttrs(frame.finished ? "completed" : "playing", curFrames, beat);
      },
      onState(st) {
        if (st === "cancelled") {
          scheduledToneIdx.clear();
        }
      },
    });

    latest = { source, revision: res.planResult.revision, host, actions: res.planResult.actions, spanBindings, maxBeat, clock, rafId: 0 };
    renderViewsAtBeat(0);
    statusEl.textContent = `status=${outcome.status} | segments=${host.segments.length} | tones=${host.tones.length} | keyframes=${host.keyframes.length} | fuel=${res.planResult.metrics.fuelUsed}`;
    updatePlaybackAttrs("idle", 0, 0);

    // Mount or refresh two independent accessible embeds
    const embedMotifEl = document.getElementById("embed-motif");
    const embedRibbonEl = document.getElementById("embed-ribbon");
    if (embedMotifEl && embedRibbonEl) {
      if (embedA) {
        cancelAnimationFrame(embedA.rafId);
        embedA.clock.stop();
        embedA.embed.dispose();
        embedA = null;
      }
      if (embedB) {
        cancelAnimationFrame(embedB.rafId);
        embedB.clock.stop();
        embedB.embed.dispose();
        embedB = null;
      }
      const clkARes = createSharedClock({ total: totalSecRat, fps: 12 });
      const clkBRes = createSharedClock({ total: totalSecRat, fps: 12 });
      if (clkARes.ok) {
        const resA = createEmbed({
          id: "motif",
          container: embedMotifEl as unknown as EmbedContainerLike,
          doc: document as unknown as EmbedDocumentLike,
          clock: clkARes.clock,
          hostTime: () => performance.now(),
          label: "Embed A: Motif Stage",
          matchMedia: (q) => window.matchMedia(q),
          sceneAt: (t) => buildMotifScene(host, res.planResult!.ok ? res.planResult!.actions : [], t ? (t.n / t.d) / BEAT_SECONDS : 0, new Set()),
        });
        if (resA.ok) {
          resA.embed.mount();
          const instA = { embed: resA.embed, clock: clkARes.clock, rafId: 0 };
          clkARes.clock.attach({
            id: "raf-driver-a",
            onState(st) {
              if (st === "running") {
                const tickA = () => {
                  if (clkARes.clock.state() !== "running") return;
                  const tr = clkARes.clock.tick(performance.now());
                  if (tr.ok && !tr.finished) instA.rafId = requestAnimationFrame(tickA);
                };
                instA.rafId = requestAnimationFrame(tickA);
              } else {
                cancelAnimationFrame(instA.rafId);
              }
            },
          });
          embedA = instA;
        }
      }
      if (clkBRes.ok) {
        const resB = createEmbed({
          id: "ribbon",
          container: embedRibbonEl as unknown as EmbedContainerLike,
          doc: document as unknown as EmbedDocumentLike,
          clock: clkBRes.clock,
          hostTime: () => performance.now(),
          label: "Embed B: Timeline Ribbon",
          matchMedia: (q) => window.matchMedia(q),
          sceneAt: (t) => buildRibbonScene(host, res.planResult!.ok ? res.planResult!.actions : [], t ? (t.n / t.d) / BEAT_SECONDS : 0, maxBeat, new Set()),
        });
        if (resB.ok) {
          resB.embed.mount();
          const instB = { embed: resB.embed, clock: clkBRes.clock, rafId: 0 };
          clkBRes.clock.attach({
            id: "raf-driver-b",
            onState(st) {
              if (st === "running") {
                const tickB = () => {
                  if (clkBRes.clock.state() !== "running") return;
                  const tr = clkBRes.clock.tick(performance.now());
                  if (tr.ok && !tr.finished) instB.rafId = requestAnimationFrame(tickB);
                };
                instB.rafId = requestAnimationFrame(tickB);
              } else {
                cancelAnimationFrame(instB.rafId);
              }
            },
          });
          embedB = instB;
        }
      }
    }
  };

  const loadExample = (key: string) => {
    const ex = PLAYGROUND_EXAMPLES[key] ?? PLAYGROUND_EXAMPLES.simon_p_motif!;
    editorEl.value = ex.source;
    renderHighlightedCode(highlightEl, editorEl.value);
    void runProgram();
  };

  editorEl.addEventListener("input", () => {
    renderHighlightedCode(highlightEl, editorEl.value);
    editSession?.setSource(editorEl.value);
  });

  editorEl.addEventListener("click", () => renderViewsAtBeat(Number(svgEl.getAttribute("data-anim-beat") ?? "0")));
  editorEl.addEventListener("keyup", () => renderViewsAtBeat(Number(svgEl.getAttribute("data-anim-beat") ?? "0")));

  editorEl.addEventListener("scroll", () => {
    highlightEl.scrollTop = editorEl.scrollTop;
    highlightEl.scrollLeft = editorEl.scrollLeft;
  });

  const attachHoverHighlight = (el: HTMLElement) => {
    el.addEventListener("mousemove", (ev) => {
      const target = ev.target as HTMLElement | null;
      const attr = target?.getAttribute("data-action-index");
      const next = new Set<number>();
      if (attr !== null && attr !== undefined) next.add(Number(attr));
      hoveredActionIndices = next;
      renderViewsAtBeat(Number(svgEl.getAttribute("data-anim-beat") ?? "0"));
    });
    el.addEventListener("mouseleave", () => {
      hoveredActionIndices = new Set();
      renderViewsAtBeat(Number(svgEl.getAttribute("data-anim-beat") ?? "0"));
    });
  };
  attachHoverHighlight(svgEl);
  attachHoverHighlight(ribbonEl);

  exampleEl.addEventListener("change", () => loadExample(exampleEl.value));
  for (const el of [hitsEl, rotEl, revEl, invEl, tuningEl, seedEl]) {
    el.addEventListener("change", () => void runProgram());
  }

  audioOptInEl.addEventListener("change", (ev) => {
    if (!audioGate) return;
    if (audioOptInEl.checked) {
      const res = audioGate.enable(ev);
      if (!res.ok) audioOptInEl.checked = false;
    } else {
      audioGate.disable();
    }
    svgEl.setAttribute("data-audio-state", audioGate.state());
  });

  document.getElementById("dispose-embed-a")?.addEventListener("click", () => {
    if (!embedA) return;
    cancelAnimationFrame(embedA.rafId);
    embedA.clock.stop();
    embedA.embed.dispose();
    embedA = null;
  });
  document.getElementById("dispose-embed-b")?.addEventListener("click", () => {
    if (!embedB) return;
    cancelAnimationFrame(embedB.rafId);
    embedB.clock.stop();
    embedB.embed.dispose();
    embedB = null;
  });

  checkBtn.addEventListener("click", () => editSession?.checkNow(editorEl.value));
  runBtn.addEventListener("click", () => void runProgram());
  cancelBtn.addEventListener("click", () => {
    editSession?.cancel();
    workerRunner?.cancel();
    statusEl.textContent = "status=cancelled";
  });

  formatBtn.addEventListener("click", async () => {
    if (!workerRunner) return;
    const r = await workerRunner.run({ kind: "format", source: editorEl.value });
    if (!r.ok) return;
    renderDiagnostics(r.value);
    if (r.value.ok && r.value.formatted) {
      editorEl.value = r.value.formatted;
      renderHighlightedCode(highlightEl, editorEl.value);
    }
  });

  stopBtn.addEventListener("click", () => stopPlayback("stopped"));
  resetBtn.addEventListener("click", () => {
    stopPlayback("idle");
    loadExample(exampleEl.value);
  });

  pauseBtn.addEventListener("click", () => {
    if (!latest || latest.clock.state() !== "running") return;
    cancelAnimationFrame(latest.rafId);
    latest.clock.pause();
    const curBeat = Number(svgEl.getAttribute("data-anim-beat") ?? "0");
    updatePlaybackAttrs("paused", Number(svgEl.getAttribute("data-anim-frames") ?? "0"), curBeat);
  });

  playBtn.addEventListener("click", () => {
    if (!latest) return;
    if (latest.clock.state() === "finished" || latest.clock.state() === "cancelled") {
      latest.clock.reset();
    }
    const playRes = latest.clock.play(performance.now());
    if (!playRes.ok) return;
    const loop = () => {
      if (!latest || latest.clock.state() !== "running") return;
      const tRes = latest.clock.tick(performance.now());
      if (tRes.ok && !tRes.finished) {
        latest.rafId = requestAnimationFrame(loop);
      }
    };
    latest.rafId = requestAnimationFrame(loop);
  });

  loadExample(exampleEl.value || "simon_p_motif");
}
