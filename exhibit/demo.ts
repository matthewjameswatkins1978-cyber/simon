import EXHIBIT_SIMON_P from "../examples/exhibit_simon_p_motif.simon";
import EXHIBIT_POLYRHYTHM from "../examples/exhibit_polyrhythm_3_4.simon";
import EXHIBIT_CROSS_MEDIA from "../examples/exhibit_cross_media.simon";
import { check, plan } from "../src/core/index.js";
import { createExhibitHost } from "../src/host/exhibit-capabilities.js";
import { run } from "../src/host/runner.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";
import { handleWorkerRequest, WorkerRequest, WorkerResponse } from "./worker.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const BEAT_SECONDS = 0.5;
const WORKER_TIMEOUT_MS = 500;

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

function renderSafeSvgDom(svgContainer: HTMLElement, host: ReturnType<typeof createExhibitHost>): SVGGElement | null {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "-120 -120 240 240");
  svg.setAttribute("width", "360");
  svg.setAttribute("height", "360");

  const bg = document.createElementNS(SVG_NS, "rect");
  bg.setAttribute("x", "-120");
  bg.setAttribute("y", "-120");
  bg.setAttribute("width", "240");
  bg.setAttribute("height", "240");
  bg.setAttribute("fill", "#111318");
  svg.appendChild(bg);

  for (const s of host.segments) {
    if (!HEX_COLOR_RE.test(s.color)) continue;
    const line = document.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", s.x1.toFixed(2));
    line.setAttribute("y1", s.y1.toFixed(2));
    line.setAttribute("x2", s.x2.toFixed(2));
    line.setAttribute("y2", s.y2.toFixed(2));
    line.setAttribute("stroke", s.color);
    line.setAttribute("stroke-width", s.width.toFixed(2));
    line.setAttribute("stroke-linecap", "round");
    svg.appendChild(line);
  }

  for (const kf of host.keyframes) {
    if (!HEX_COLOR_RE.test(kf.color)) continue;
    const dot = document.createElementNS(SVG_NS, "circle");
    dot.setAttribute("cx", kf.x.toFixed(2));
    dot.setAttribute("cy", kf.y.toFixed(2));
    dot.setAttribute("r", (2.5 * kf.scale).toFixed(2));
    dot.setAttribute("fill", kf.color);
    dot.setAttribute("fill-opacity", "0.45");
    svg.appendChild(dot);
  }

  let cursorGroup: SVGGElement | null = null;
  const initial = evaluateKeyframeAtBeat(host.keyframes, 0);
  if (initial && HEX_COLOR_RE.test(initial.color)) {
    cursorGroup = document.createElementNS(SVG_NS, "g");
    cursorGroup.setAttribute("id", "anim-cursor");
    const marker = document.createElementNS(SVG_NS, "polygon");
    marker.setAttribute("points", "0,-8 6,6 -6,6");
    marker.setAttribute("fill", initial.color);
    marker.setAttribute("stroke", "#ffffff");
    marker.setAttribute("stroke-width", "1.2");
    cursorGroup.appendChild(marker);
    applyCursorTransform(cursorGroup, initial);
    svg.appendChild(cursorGroup);
  }

  svgContainer.replaceChildren(svg);
  return cursorGroup;
}

function applyCursorTransform(cursorGroup: SVGGElement, cur: EvaluatedCursor): void {
  cursorGroup.setAttribute(
    "transform",
    `translate(${cur.x.toFixed(2)}, ${cur.y.toFixed(2)}) rotate(${cur.rotationDeg.toFixed(1)}) scale(${cur.scale.toFixed(2)})`
  );
  const poly = cursorGroup.firstElementChild;
  if (poly && HEX_COLOR_RE.test(cur.color)) {
    poly.setAttribute("fill", cur.color);
  }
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
  const cursor = renderSafeSvgDom(svgContainer, host);
  statusEl.textContent = `status=${outcome.status} | segments=${host.segments.length} | tones=${host.tones.length} | keyframes=${host.keyframes.length} | fuel=${planned.metrics.fuelUsed}`;
  return { host, cursor };
}

function renderHighlightedCode(preEl: HTMLElement, source: string): void {
  const tokenRe = /(\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|\b(?:type|fn|on|let|if|else|true|false)\b|\?[a-zA-Z_][a-zA-Z0-9_]*|\b\d+\/\d+r\b|\b\d+(?:\.\d+)?\b|\|>|\.\.|@)/g;
  const frag = document.createDocumentFragment();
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

class PlaygroundWorkerClient {
  private worker: Worker | null = null;
  private reqId = 0;
  private pending = new Map<number, { resolve: (r: WorkerResponse) => void; timer: number }>();

  private ensureWorker(): Worker | null {
    if (typeof Worker === "undefined") return null;
    if (!this.worker) {
      this.worker = new Worker("./worker.bundle.js", { type: "module" });
      this.worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
        const res = ev.data;
        const entry = this.pending.get(res.id);
        if (entry) {
          clearTimeout(entry.timer);
          this.pending.delete(res.id);
          entry.resolve(res);
        }
      };
      this.worker.onerror = () => {
        this.resetWorker("WORKER_ERROR", "Worker execution failed");
      };
    }
    return this.worker;
  }

  private resetWorker(code: string, message: string): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    for (const [id, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.resolve({ id, ok: false, status: "error", diagnostics: [{ code, message }], holes: [] });
    }
    this.pending.clear();
  }

  async send(reqBody: Omit<WorkerRequest, "id">): Promise<WorkerResponse> {
    const id = ++this.reqId;
    const req = { ...reqBody, id } as WorkerRequest;
    const w = this.ensureWorker();
    if (!w) {
      return handleWorkerRequest(req);
    }
    return new Promise<WorkerResponse>((resolve) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(id);
        this.resetWorker("WORKER_TIMEOUT", `Worker exceeded ${WORKER_TIMEOUT_MS}ms budget and was terminated`);
        resolve({
          id,
          ok: false,
          status: "error",
          diagnostics: [{ code: "WORKER_TIMEOUT", message: `Worker exceeded ${WORKER_TIMEOUT_MS}ms budget and was terminated` }],
          holes: [],
        });
      }, WORKER_TIMEOUT_MS);
      this.pending.set(id, { resolve, timer });
      w.postMessage(req);
    });
  }
}

if (typeof document !== "undefined") {
  const svgEl = document.getElementById("svg-stage")!;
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
  const playBtn = document.getElementById("play-btn") as HTMLButtonElement;
  const pauseBtn = document.getElementById("pause-btn") as HTMLButtonElement;
  const stopBtn = document.getElementById("stop-btn") as HTMLButtonElement;
  const resetBtn = document.getElementById("reset-btn") as HTMLButtonElement;

  const client = new PlaygroundWorkerClient();
  let latest: { host: ReturnType<typeof createExhibitHost>; cursor: SVGGElement | null } | null = null;
  let activeSession: { cancel: () => void } | null = null;
  let activeSessionCount = 0;
  let pausedBeat = 0;
  let isPaused = false;
  let debounceTimer = 0;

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
    svgEl.setAttribute("data-active-sessions", String(activeSessionCount));
    svgEl.setAttribute("data-anim-frames", String(frames));
    svgEl.setAttribute("data-anim-beat", beat.toFixed(3));
  };

  const stopPlayback = (nextState: "idle" | "stopped" | "completed" = "stopped") => {
    if (activeSession) {
      activeSession.cancel();
      activeSession = null;
    }
    pausedBeat = 0;
    isPaused = false;
    if (latest?.cursor) {
      const init = evaluateKeyframeAtBeat(latest.host.keyframes, 0);
      if (init) applyCursorTransform(latest.cursor, init);
    }
    updatePlaybackAttrs(nextState, Number(svgEl.getAttribute("data-anim-frames") ?? "0"), 0);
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

  const runProgram = async () => {
    stopPlayback("idle");
    const source = editorEl.value;
    const res = await client.send({ kind: "plan", source, event: "compose", payload: currentConfig() });
    renderDiagnostics(res);
    if (!res.ok || !res.planResult || !res.planResult.ok) {
      statusEl.textContent = `status=${res.status} | worker blocked execution`;
      return;
    }
    const host = createExhibitHost();
    const outcome = run(res.planResult, host.manifest, host.grants, host.executors);
    const cursor = renderSafeSvgDom(svgEl, host);
    latest = { host, cursor };
    statusEl.textContent = `status=${outcome.status} | segments=${host.segments.length} | tones=${host.tones.length} | keyframes=${host.keyframes.length} | fuel=${res.planResult.metrics.fuelUsed}`;
    updatePlaybackAttrs("idle", 0, 0);
  };

  const checkOnly = async () => {
    const res = await client.send({ kind: "check", source: editorEl.value });
    renderDiagnostics(res);
  };

  const loadExample = (key: string) => {
    const ex = PLAYGROUND_EXAMPLES[key] ?? PLAYGROUND_EXAMPLES.simon_p_motif!;
    editorEl.value = ex.source;
    renderHighlightedCode(highlightEl, editorEl.value);
    void runProgram();
  };

  editorEl.addEventListener("input", () => {
    renderHighlightedCode(highlightEl, editorEl.value);
    clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      void checkOnly();
    }, 180);
  });

  editorEl.addEventListener("scroll", () => {
    highlightEl.scrollTop = editorEl.scrollTop;
    highlightEl.scrollLeft = editorEl.scrollLeft;
  });

  exampleEl.addEventListener("change", () => loadExample(exampleEl.value));
  for (const el of [hitsEl, rotEl, revEl, invEl, tuningEl, seedEl]) {
    el.addEventListener("change", () => void runProgram());
  }

  checkBtn.addEventListener("click", () => void checkOnly());
  runBtn.addEventListener("click", () => void runProgram());
  formatBtn.addEventListener("click", async () => {
    const res = await client.send({ kind: "format", source: editorEl.value });
    renderDiagnostics(res);
    if (res.ok && res.formatted) {
      editorEl.value = res.formatted;
      renderHighlightedCode(highlightEl, editorEl.value);
    }
  });

  stopBtn.addEventListener("click", () => stopPlayback("stopped"));
  resetBtn.addEventListener("click", () => {
    stopPlayback("idle");
    loadExample(exampleEl.value);
  });

  pauseBtn.addEventListener("click", () => {
    if (!activeSession) return;
    const curBeat = Number(svgEl.getAttribute("data-anim-beat") ?? "0");
    activeSession.cancel();
    activeSession = null;
    pausedBeat = curBeat;
    isPaused = true;
    updatePlaybackAttrs("paused", Number(svgEl.getAttribute("data-anim-frames") ?? "0"), pausedBeat);
  });

  playBtn.addEventListener("click", () => {
    if (!latest) return;
    const startBeat = isPaused ? pausedBeat : 0;
    if (activeSession) {
      activeSession.cancel();
      activeSession = null;
    }
    isPaused = false;

    const { host, cursor } = latest;
    const maxBeat = host.keyframes.reduce((acc, k) => Math.max(acc, k.tN / k.tD), 0) + 0.5;
    const totalDurSec = Math.max(0.25, maxBeat * BEAT_SECONDS);
    const startOffsetSec = startBeat * BEAT_SECONDS;

    let cancelled = false;
    let rafId = 0;
    let frameCount = Number(svgEl.getAttribute("data-anim-frames") ?? "0");
    const oscillators: OscillatorNode[] = [];

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const ac = audioOptInEl.checked && AudioCtx && host.tones.length > 0 ? new AudioCtx() : null;
    const audioStart = ac ? ac.currentTime + 0.04 : 0;
    const perfStart = performance.now() + 40;

    if (ac) {
      for (const t of host.tones) {
        const startSec = (t.startN / t.startD) * BEAT_SECONDS - startOffsetSec;
        if (startSec < 0) continue;
        const durSec = (t.durN / t.durD) * BEAT_SECONDS * 0.9;
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(t.hz, audioStart + startSec);
        gain.gain.setValueAtTime(0.001, audioStart + startSec);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.002, t.velocity * 0.18), audioStart + startSec + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, audioStart + startSec + durSec);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(audioStart + startSec);
        osc.stop(audioStart + startSec + durSec + 0.02);
        oscillators.push(osc);
      }
    }

    activeSessionCount = 1;
    updatePlaybackAttrs("playing", frameCount, startBeat);

    const cleanup = () => {
      if (cancelled) return;
      cancelled = true;
      cancelAnimationFrame(rafId);
      for (const osc of oscillators) {
        try { osc.stop(); } catch { /* already stopped */ }
        try { osc.disconnect(); } catch { /* already disconnected */ }
      }
      if (ac && ac.state !== "closed") {
        void ac.close().catch(() => {});
      }
      activeSessionCount = 0;
    };

    activeSession = { cancel: cleanup };

    const tick = () => {
      if (cancelled) return;
      const elapsedSec = startOffsetSec + (ac ? Math.max(0, ac.currentTime - audioStart) : Math.max(0, (performance.now() - perfStart) / 1000));
      const beatPos = elapsedSec / BEAT_SECONDS;
      frameCount++;
      if (cursor) {
        const cur = evaluateKeyframeAtBeat(host.keyframes, beatPos);
        if (cur) applyCursorTransform(cursor, cur);
      }
      if (elapsedSec >= totalDurSec) {
        cleanup();
        activeSession = null;
        pausedBeat = 0;
        updatePlaybackAttrs("completed", frameCount, maxBeat);
        return;
      }
      updatePlaybackAttrs("playing", frameCount, beatPos);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });

  loadExample(exampleEl.value || "simon_p_motif");
}
