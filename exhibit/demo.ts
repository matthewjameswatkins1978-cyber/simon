import EXHIBIT_SOURCE from "../examples/exhibit_cross_media.simon";
import { check, plan } from "../src/core/index.js";
import { createExhibitHost } from "../src/host/exhibit-capabilities.js";
import { run } from "../src/host/runner.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const BEAT_SECONDS = 0.5;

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
  config: { hits: number; steps: number; rotate_k: number; reverse_pat: boolean; invert_pitch: boolean; tuning: string; seed: number }
) {
  const host = createExhibitHost();
  const checked = check(EXHIBIT_SOURCE, { manifest: host.manifest, libraries: ALL_STD_LIBRARIES });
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

if (typeof document !== "undefined") {
  const svgEl = document.getElementById("svg-stage")!;
  const statusEl = document.getElementById("status")!;
  const hitsEl = document.getElementById("hits") as HTMLInputElement;
  const rotEl = document.getElementById("rotate_k") as HTMLInputElement;
  const revEl = document.getElementById("reverse_pat") as HTMLInputElement;
  const invEl = document.getElementById("invert_pitch") as HTMLInputElement;
  const tuningEl = document.getElementById("tuning") as HTMLSelectElement;
  const seedEl = document.getElementById("seed") as HTMLInputElement;
  const playBtn = document.getElementById("play-btn") as HTMLButtonElement;
  const stopBtn = document.getElementById("stop-btn") as HTMLButtonElement;

  let latest: ReturnType<typeof runExhibitRender> = null;
  let activeSession: { cancel: () => void } | null = null;
  let activeSessionCount = 0;

  const updatePlaybackAttrs = (state: "idle" | "playing" | "stopped" | "completed", frames: number, beat: number) => {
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
    if (latest?.cursor) {
      const init = evaluateKeyframeAtBeat(latest.host.keyframes, 0);
      if (init) applyCursorTransform(latest.cursor, init);
    }
    updatePlaybackAttrs(nextState, Number(svgEl.getAttribute("data-anim-frames") ?? "0"), 0);
  };

  const refresh = () => {
    stopPlayback("idle");
    latest = runExhibitRender(svgEl, statusEl, {
      hits: Number(hitsEl.value),
      steps: 8,
      rotate_k: Number(rotEl.value),
      reverse_pat: revEl.checked,
      invert_pitch: invEl.checked,
      tuning: tuningEl.value,
      seed: Number(seedEl.value),
    });
    updatePlaybackAttrs("idle", 0, 0);
  };

  for (const el of [hitsEl, rotEl, revEl, invEl, tuningEl, seedEl]) {
    el.addEventListener("change", refresh);
  }

  stopBtn.addEventListener("click", () => stopPlayback("stopped"));

  playBtn.addEventListener("click", () => {
    if (!latest) return;
    stopPlayback("stopped");

    const { host, cursor } = latest;
    const maxBeat = host.keyframes.reduce((acc, k) => Math.max(acc, k.tN / k.tD), 0) + 0.5;
    const totalDurSec = Math.max(0.25, maxBeat * BEAT_SECONDS);

    let cancelled = false;
    let rafId = 0;
    let frameCount = 0;
    const oscillators: OscillatorNode[] = [];

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const ac = AudioCtx && host.tones.length > 0 ? new AudioCtx() : null;
    const audioStart = ac ? ac.currentTime + 0.04 : 0;
    const perfStart = performance.now() + 40;

    if (ac) {
      for (const t of host.tones) {
        const startSec = (t.startN / t.startD) * BEAT_SECONDS;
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
    updatePlaybackAttrs("playing", 0, 0);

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
      const elapsedSec = ac ? Math.max(0, ac.currentTime - audioStart) : Math.max(0, (performance.now() - perfStart) / 1000);
      const beatPos = elapsedSec / BEAT_SECONDS;
      frameCount++;
      if (cursor) {
        const cur = evaluateKeyframeAtBeat(host.keyframes, beatPos);
        if (cur) applyCursorTransform(cursor, cur);
      }
      if (elapsedSec >= totalDurSec) {
        cleanup();
        activeSession = null;
        updatePlaybackAttrs("completed", frameCount, maxBeat);
        return;
      }
      updatePlaybackAttrs("playing", frameCount, beatPos);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });

  refresh();
}
