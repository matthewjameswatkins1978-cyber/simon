/// <reference path="./simon-text.d.ts" />
import demo01FirstMarks from "../examples/demo_01_first_marks.simon";
import demo02FirstSounds from "../examples/demo_02_first_sounds.simon";
import demo03FourVoices from "../examples/demo_03_four_voices.simon";
import demo04LivingGeometry from "../examples/demo_04_living_geometry.simon";
import demo05RhythmMadeVisible from "../examples/demo_05_rhythm_made_visible.simon";
import demo06MovingMachine from "../examples/demo_06_moving_machine.simon";
import { extractScore, extractSceneFromValueAndActions, createWebAudioEngine } from "./lib/repl-media.js";
import { SessionDefinition, SessionOperation, SessionRequest, SessionResponse, splitTopLevelDefinitions } from "../src/repl/index.js";
import { handleConsoleWorkerRequest } from "./console-worker.js";
import { createAudioGate } from "./lib/audio-gate.js";
import { BoundedRunner, createBoundedRunner, WorkerLike } from "./lib/bounded-runner.js";
import { ConsoleKeyboardEventLike, handleConsoleKeydown } from "./lib/console-keys.js";
import {
  createLookaheadScheduler,
  LookaheadScheduler,
  ScheduledNoteEvent,
} from "./lib/lookahead-scheduler.js";
import { DomContainerLike, renderSceneDom, SvgSceneElement } from "./lib/safe-dom.js";

export interface DemoSpec {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly source: string;
  readonly event: string;
  readonly payload: Record<string, unknown>;
  readonly initialState?: Record<string, unknown>;
}

export const CONSOLE_DEMOS: readonly DemoSpec[] = [
  {
    id: "demo_01",
    title: "01. First Marks",
    subtitle: "Basic drawing & scene composition",
    source: demo01FirstMarks,
    event: "render",
    payload: { cx: 160, cy: 110 },
  },
  {
    id: "demo_02",
    title: "02. First Sounds",
    subtitle: "Notes, chords & instrument waveforms",
    source: demo02FirstSounds,
    event: "render",
    payload: { tuning: "12-edo" },
  },
  {
    id: "demo_03",
    title: "03. Four Voices",
    subtitle: "Four-track musical arrangement & voice leading",
    source: demo03FourVoices,
    event: "render",
    payload: { tempo: 120, tuning: "12-edo" },
  },
  {
    id: "demo_04",
    title: "04. Living Geometry",
    subtitle: "Harmonic oscillator orbit & procedural marks",
    source: demo04LivingGeometry,
    event: "render",
    payload: { steps: 18 },
  },
  {
    id: "demo_05",
    title: "05. Rhythm Made Visible",
    subtitle: "Single Euclidean pattern driving graphics & music",
    source: demo05RhythmMadeVisible,
    event: "render",
    payload: { hits: 5, rotate_k: 0, reverse_pat: false, tuning: "12-edo" },
  },
  {
    id: "demo_06",
    title: "06. The Moving Machine",
    subtitle: "Stateful turtle stepper & console capabilities",
    source: demo06MovingMachine,
    event: "step",
    payload: { turn: 45, speed: 36 },
    initialState: { x: 160, y: 110, heading: 0, step_count: 0 },
  },
];

const WORKER_TIMEOUT_MS = 1800;

function makeWorkerRunner(): BoundedRunner<SessionRequest, SessionResponse> | null {
  const res = createBoundedRunner<SessionRequest, SessionResponse>({
    timeoutMs: WORKER_TIMEOUT_MS,
    createWorker: () => {
      if (typeof Worker === "undefined") {
        return {
          onmessage: null,
          onerror: null,
          postMessage(msg: unknown) {
            const m = msg as { readonly id: number; readonly payload: SessionRequest };
            const out = handleConsoleWorkerRequest(m.payload);
            queueMicrotask(() => this.onmessage?.({ data: { type: "result", id: m.id, value: out } }));
          },
          terminate() {},
        } satisfies WorkerLike;
      }
      return new Worker("./console-worker.bundle.js", { type: "module" }) as unknown as WorkerLike;
    },
  });
  return res.ok ? res.runner : null;
}

export function mountCreativeConsole(root: HTMLElement): { readonly dispose: () => void } {
  let runner = makeWorkerRunner();
  let sessionId: string | null = null;
  let revision = "rev:0:none";
  let reqSeq = 1;
  let incarnationSeq = 1;
  let lastCommittedDefs: SessionDefinition[] = [];
  let activeDemo: DemoSpec = CONSOLE_DEMOS[0]!;
  let activeState: unknown = activeDemo.initialState ?? null;
  let accumulatedScene: SvgSceneElement[] = [];
  let activeScore: { readonly bpm: number; readonly totalBeats: number; readonly notes: ScheduledNoteEvent[] } = {
    bpm: 120,
    totalBeats: 4,
    notes: [],
  };

  let audioCtx: AudioContext | null = null;
  let audioEnabled = false;
  let rafId = 0;
  let disposed = false;

  const reducedMotion =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;

  const engine = createWebAudioEngine(() => (audioEnabled ? audioCtx : null));
  const scheduler: LookaheadScheduler = createLookaheadScheduler({
    bpm: 120,
    totalBeats: 4,
    notes: [],
    lookaheadSec: 0.12,
    engine,
  });

  const gateRes = createAudioGate({
    createEngine: () => ({
      scheduleNote() {},
      stopAll: () => engine.stopAll(),
      dispose() {
        engine.stopAll();
      },
    }),
  });
  const audioGate = gateRes.ok ? gateRes.gate : null;

  const getAudioNowSec = (): number => {
    if (audioEnabled && audioCtx) return audioCtx.currentTime;
    return performance.now() / 1000;
  };

  // DOM references
  const demoSelect = root.querySelector("#cc-demo-select") as HTMLSelectElement;
  const revBadge = root.querySelector("#cc-revision") as HTMLElement;
  const statusEl = root.querySelector("#cc-status") as HTMLElement;
  const editorEl = root.querySelector("#cc-editor") as HTMLTextAreaElement;
  const cmdInput = root.querySelector("#cc-cmd-input") as HTMLInputElement;
  const runBtn = root.querySelector("#cc-run-btn") as HTMLButtonElement;
  const cmdBtn = root.querySelector("#cc-cmd-btn") as HTMLButtonElement;
  const cancelBtn = root.querySelector("#cc-cancel-btn") as HTMLButtonElement;
  const undoBtn = root.querySelector("#cc-undo-btn") as HTMLButtonElement;
  const redoBtn = root.querySelector("#cc-redo-btn") as HTMLButtonElement;
  const exportBtn = root.querySelector("#cc-export-btn") as HTMLButtonElement;
  const helpBtn = root.querySelector("#cc-help-btn") as HTMLButtonElement;
  const playBtn = root.querySelector("#cc-play-btn") as HTMLButtonElement;
  const pauseBtn = root.querySelector("#cc-pause-btn") as HTMLButtonElement;
  const stopBtn = root.querySelector("#cc-stop-btn") as HTMLButtonElement;
  const resetBtn = root.querySelector("#cc-reset-btn") as HTMLButtonElement;
  const audioBtn = root.querySelector("#cc-audio-btn") as HTMLButtonElement;
  const canvasBox = root.querySelector("#cc-canvas") as HTMLElement;
  const timelineEl = root.querySelector("#cc-timeline") as HTMLElement;
  const beatEl = root.querySelector("#cc-beat-readout") as HTMLElement;
  const diagEl = root.querySelector("#cc-diagnostics") as HTMLElement;
  const outEl = root.querySelector("#cc-output") as HTMLElement;
  const motionBadge = root.querySelector("#cc-motion-badge") as HTMLElement;

  if (motionBadge) {
    motionBadge.textContent = reducedMotion ? "Reduced motion: ON" : "Motion: standard";
  }

  for (const d of CONSOLE_DEMOS) {
    const opt = document.createElement("option");
    opt.value = d.id;
    opt.textContent = `${d.title} — ${d.subtitle}`;
    demoSelect.appendChild(opt);
  }

  async function sendReq(
    operation: SessionOperation,
    args?: Record<string, unknown>,
    expectedRevision?: string
  ): Promise<SessionResponse> {
    if (!runner) runner = makeWorkerRunner();
    if (!runner) {
      return {
        requestId: `err-${reqSeq++}`,
        sessionId: sessionId ?? "",
        operation,
        status: "resource_exhausted",
        revision,
        committed: false,
        canUndo: false,
        canRedo: false,
        error: { code: "NO_RUNNER", message: "Worker runner unavailable" },
      };
    }

    if (operation === "open") {
      incarnationSeq = 1;
    }
    const seq = incarnationSeq++;
    const req: SessionRequest = {
      requestId: `cc-${reqSeq++}`,
      requestSeq: seq,
      operation,
      ...(sessionId ? { sessionId } : {}),
      ...(expectedRevision !== undefined ? { expectedRevision } : {}),
      ...(args ? { arguments: args } : {}),
    };

    const rr = await runner.run(req);
    if (!rr.ok) {
      // Worker terminated or timed out: recreate runner and restore committed session
      runner.dispose();
      runner = makeWorkerRunner();
      if (runner && lastCommittedDefs.length > 0 && operation !== "open") {
        incarnationSeq = 1;
        const reopen = await runner.run({
          requestId: `cc-${reqSeq++}`,
          requestSeq: incarnationSeq++,
          operation: "open",
          arguments: { profile: "console", withStdlib: true },
        });
        if (reopen.ok && reopen.value.status === "ok") {
          sessionId = reopen.value.sessionId;
          const restored = await runner.run({
            requestId: `cc-${reqSeq++}`,
            requestSeq: incarnationSeq++,
            sessionId,
            expectedRevision: reopen.value.revision,
            operation: "restore",
            arguments: { definitions: lastCommittedDefs },
          });
          if (restored.ok && restored.value.status === "ok") {
            revision = restored.value.revision;
            revBadge.textContent = revision;
          }
        }
      }
      return {
        requestId: req.requestId,
        sessionId: sessionId ?? "",
        operation,
        status: rr.error.code === "CANCELLED" ? "cancelled" : "resource_exhausted",
        revision,
        committed: false,
        canUndo: false,
        canRedo: false,
        error: rr.error,
      };
    }

    const res = rr.value;
    if (res.committed) {
      sessionId = res.sessionId;
      revision = res.revision;
      if (res.definitions) lastCommittedDefs = [...res.definitions];
      revBadge.textContent = revision;
      undoBtn.disabled = !res.canUndo;
      redoBtn.disabled = !res.canRedo;
    }
    return res;
  }

  function renderTimeline(): void {
    timelineEl.textContent = "";
    const curBeat = scheduler.currentBeat();
    beatEl.textContent = `State: ${scheduler.state()} | Beat: ${curBeat.toFixed(2)} / ${activeScore.totalBeats} | Tempo: ${scheduler.bpm()} BPM | Notes: ${activeScore.notes.length}`;
    if (activeScore.notes.length === 0) {
      const empty = document.createElement("div");
      empty.className = "cc-muted";
      empty.textContent = "No musical score in current output.";
      timelineEl.appendChild(empty);
      return;
    }
    const maxPreview = activeScore.notes.slice(0, 24);
    for (const n of maxPreview) {
      const start = n.onsetBeat.n / n.onsetBeat.d;
      const dur = n.durBeat.n / n.durBeat.d;
      const bar = document.createElement("div");
      bar.className = "cc-note-row";
      const active = scheduler.state() === "playing" && curBeat >= start && curBeat < start + dur;
      if (active) bar.classList.add("active");
      bar.textContent = `${n.waveform.padEnd(8, " ")} | ${n.hz.toFixed(1)} Hz | beat ${start.toFixed(2)} (+${dur.toFixed(2)})`;
      timelineEl.appendChild(bar);
    }
  }

  function showDiag(res: SessionResponse): void {
    if (res.status === "ok") {
      diagEl.textContent = "OK — valid revision committed.";
      diagEl.className = "cc-diag ok";
      return;
    }
    const lines: string[] = [];
    if (res.error) lines.push(`[${res.error.code}] ${res.error.message}`);
    if (res.diagnostics) {
      for (const d of res.diagnostics) {
        lines.push(`Line ${d.span.line}:${d.span.col} [${d.code}] ${d.message}`);
      }
    }
    if (res.guidance && res.guidance.length > 0) {
      const g = res.guidance[0]!;
      lines.push(`Why: ${g.why}`);
      if (g.suggestedNextSteps.length > 0) lines.push(`Next: ${g.suggestedNextSteps[0]}`);
    }
    diagEl.textContent = lines.join("\n") || `Status: ${res.status}`;
    diagEl.className = "cc-diag err";
  }

  function applyVisualAndMusic(res: SessionResponse): void {
    const sceneInfo = extractSceneFromValueAndActions(res.value, res.actions, accumulatedScene);
    if (sceneInfo) {
      accumulatedScene = sceneInfo.elements;
      const domRes = renderSceneDom(
        canvasBox as unknown as DomContainerLike,
        {
          width: sceneInfo.width,
          height: sceneInfo.height,
          background: sceneInfo.background,
          viewBoxX: 0,
          viewBoxY: 0,
          viewBoxWidth: sceneInfo.width,
          viewBoxHeight: sceneInfo.height,
          elements: sceneInfo.elements,
        },
        document
      );
      if (!domRes.ok) {
        diagEl.textContent = `Scene render rejected: ${domRes.error.code} ${domRes.error.message}`;
        diagEl.className = "cc-diag err";
      }
    }
    const score = extractScore(res.value);
    if (score) {
      activeScore = score;
      if (scheduler.state() === "playing") {
        scheduler.setTempo(score.bpm, getAudioNowSec());
        scheduler.queueReplacement(score.notes, score.totalBeats, 4);
      } else {
        scheduler.setNotes(score.notes, score.totalBeats);
        scheduler.setTempo(score.bpm, getAudioNowSec());
      }
    }
    renderTimeline();
  }

  async function applySourceAndRun(source: string, spec: DemoSpec): Promise<void> {
    statusEl.textContent = "Checking & running...";
    const defs = splitTopLevelDefinitions(source);
    if (defs.length === 0) {
      diagEl.textContent = "No top-level Simon definitions (type/let/fn/on) found in source editor.";
      diagEl.className = "cc-diag err";
      statusEl.textContent = "Validation error";
      return;
    }

    const resRestore = await sendReq("restore", { definitions: defs }, revision);
    showDiag(resRestore);
    if (resRestore.status !== "ok") {
      statusEl.textContent = "Invalid edit (kept previous valid output)";
      return;
    }

    const payload = spec.payload;
    const stateArg = spec.id === "demo_06" ? activeState : null;
    const resPlan = await sendReq("plan", { event: spec.event, payload, state: stateArg, execute: false });
    showDiag(resPlan);
    if (resPlan.status !== "ok") {
      statusEl.textContent = "Plan error";
      return;
    }
    if (spec.id === "demo_06" && resPlan.value !== undefined) {
      activeState = resPlan.value;
    }
    applyVisualAndMusic(resPlan);
    outEl.textContent = JSON.stringify(
      {
        revision: resPlan.revision,
        actions: resPlan.actions?.length ?? 0,
        metrics: resPlan.metrics,
        value: resPlan.value,
      },
      null,
      2
    );
    statusEl.textContent = `Ready (${resPlan.revision})`;
  }

  async function runConsoleCommand(raw: string): Promise<void> {
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (trimmed === ":undo") {
      const r = await sendReq("undo", undefined, revision);
      showDiag(r);
      outEl.textContent = JSON.stringify(r, null, 2);
      return;
    }
    if (trimmed === ":redo") {
      const r = await sendReq("redo", undefined, revision);
      showDiag(r);
      outEl.textContent = JSON.stringify(r, null, 2);
      return;
    }
    if (trimmed === ":export") {
      const r = await sendReq("export");
      showDiag(r);
      outEl.textContent = r.exportedSource ?? "";
      return;
    }
    if (trimmed === ":reset") {
      accumulatedScene = [];
      const r = await sendReq("reset", undefined, revision);
      showDiag(r);
      canvasBox.textContent = "";
      outEl.textContent = "Session reset.";
      return;
    }
    if (trimmed.startsWith(":find ")) {
      const q = trimmed.slice(6).trim();
      const r = await sendReq("describe", { query: q, compact: true });
      showDiag(r);
      outEl.textContent = r.discovery?.compact ?? JSON.stringify(r.discovery, null, 2);
      return;
    }
    if (trimmed.startsWith(":help")) {
      const sym = trimmed.slice(5).trim() || "scene.circle";
      const r = await sendReq("describe", { symbolId: sym, compact: true });
      showDiag(r);
      outEl.textContent = r.discovery?.compact ?? JSON.stringify(r.discovery, null, 2);
      return;
    }
    if (/^(let|fn|type|on)\s+/.test(trimmed)) {
      const r = await sendReq("define", { source: trimmed }, revision);
      showDiag(r);
      outEl.textContent = JSON.stringify(r, null, 2);
      return;
    }
    const r = await sendReq("eval", { expr: trimmed });
    showDiag(r);
    if (r.status === "ok") {
      applyVisualAndMusic(r);
    }
    outEl.textContent = JSON.stringify({ status: r.status, value: r.value, typeString: r.typeString, presentation: r.presentation, error: r.error }, null, 2);
  }

  // Event listeners
  demoSelect.onchange = () => {
    const found = CONSOLE_DEMOS.find((d) => d.id === demoSelect.value) ?? CONSOLE_DEMOS[0]!;
    activeDemo = found;
    activeState = found.initialState ?? null;
    accumulatedScene = [];
    canvasBox.textContent = "";
    editorEl.value = found.source;
    demoSelect.blur();
    root.focus?.({ preventScroll: true });
    void applySourceAndRun(found.source, found);
  };

  runBtn.onclick = () => {
    void applySourceAndRun(editorEl.value, activeDemo);
  };

  cmdBtn.onclick = () => {
    void runConsoleCommand(cmdInput.value);
  };

  cmdInput.onkeydown = (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      void runConsoleCommand(cmdInput.value);
    }
  };

  cancelBtn.onclick = () => {
    const savedDefs = [...lastCommittedDefs];
    if (runner) {
      runner.cancel();
      runner.dispose();
      runner = makeWorkerRunner();
    }
    statusEl.textContent = "Worker cancelled; restoring committed session...";
    void (async () => {
      const openRes = await sendReq("open", { profile: "console", withStdlib: true });
      if (openRes.status === "ok" && savedDefs.length > 0) {
        const rest = await sendReq("restore", { definitions: savedDefs }, openRes.revision);
        showDiag(rest);
        statusEl.textContent = `Recovered (${rest.revision})`;
      } else if (openRes.status === "ok") {
        statusEl.textContent = `Recovered (${openRes.revision})`;
      }
    })();
  };

  undoBtn.onclick = () => void runConsoleCommand(":undo");
  redoBtn.onclick = () => void runConsoleCommand(":redo");
  exportBtn.onclick = () => void runConsoleCommand(":export");
  helpBtn.onclick = () => void runConsoleCommand(":find draw");

  playBtn.onclick = () => {
    scheduler.play(getAudioNowSec());
    renderTimeline();
  };
  pauseBtn.onclick = () => {
    scheduler.pause(getAudioNowSec());
    renderTimeline();
  };
  stopBtn.onclick = () => {
    scheduler.stop();
    renderTimeline();
  };
  resetBtn.onclick = () => {
    scheduler.reset();
    renderTimeline();
  };

  audioBtn.onclick = (ev) => {
    if (!audioEnabled) {
      if (audioGate) {
        const res = audioGate.enable(ev);
        if (!res.ok) {
          diagEl.textContent = `Audio enable blocked: ${res.error.code}`;
          diagEl.className = "cc-diag err";
          return;
        }
      }
      if (!audioCtx && typeof AudioContext !== "undefined") {
        audioCtx = new AudioContext();
      }
      if (audioCtx && audioCtx.state === "suspended") {
        void audioCtx.resume();
      }
      audioEnabled = true;
      audioBtn.textContent = "Audio: ON (Mute)";
      audioBtn.setAttribute("aria-pressed", "true");
    } else {
      audioEnabled = false;
      engine.stopAll();
      audioGate?.disable();
      audioBtn.textContent = "Audio: OFF (Enable)";
      audioBtn.setAttribute("aria-pressed", "false");
    }
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    handleConsoleKeydown(ev as unknown as ConsoleKeyboardEventLike, {
      isPlaying: () => scheduler.state() === "playing",
      onPlay: () => {
        scheduler.play(getAudioNowSec());
        renderTimeline();
      },
      onPause: () => {
        scheduler.pause(getAudioNowSec());
        renderTimeline();
      },
      onStop: () => {
        scheduler.stop();
        renderTimeline();
      },
      onReset: () => {
        scheduler.reset();
        renderTimeline();
      },
    });
  };
  if (typeof window !== "undefined") {
    window.addEventListener("keydown", onKeyDown, true);
  }

  const loop = (): void => {
    if (disposed) return;
    if (scheduler.state() === "playing") {
      scheduler.tick(getAudioNowSec());
      renderTimeline();
    }
    if (typeof requestAnimationFrame === "function") {
      rafId = requestAnimationFrame(loop);
    }
  };
  if (typeof requestAnimationFrame === "function") {
    rafId = requestAnimationFrame(loop);
  }

  // Initialize session and load first demo
  void (async () => {
    const openRes = await sendReq("open", { profile: "console", withStdlib: true });
    if (openRes.status === "ok") {
      editorEl.value = activeDemo.source;
      await applySourceAndRun(activeDemo.source, activeDemo);
    } else {
      showDiag(openRes);
    }
  })();

  return {
    dispose() {
      disposed = true;
      if (rafId && typeof cancelAnimationFrame === "function") cancelAnimationFrame(rafId);
      if (typeof window !== "undefined") window.removeEventListener("keydown", onKeyDown, true);
      scheduler.stop();
      engine.stopAll();
      audioGate?.dispose();
      if (audioCtx) {
        void audioCtx.close();
        audioCtx = null;
      }
      runner?.dispose();
    },
  };
}

if (typeof document !== "undefined") {
  const mount = document.getElementById("creative-console-root");
  if (mount) {
    mountCreativeConsole(mount);
  }
}
