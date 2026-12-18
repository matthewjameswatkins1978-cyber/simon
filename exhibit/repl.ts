import { SessionOperation, SessionRequest, SessionResponse } from "../src/repl/index.js";
import { BoundedRunner, createBoundedRunner, WorkerLike } from "./lib/bounded-runner.js";
import { handleReplWorkerRequest } from "./repl-worker.js";

const WORKER_TIMEOUT_MS = 1000;

interface ReplPanelState {
  sessionId: string | null;
  revision: string;
  reqSeq: number;
  runner: BoundedRunner<SessionRequest, SessionResponse> | null;
}

function makeRunner(): BoundedRunner<SessionRequest, SessionResponse> | null {
  const res = createBoundedRunner<SessionRequest, SessionResponse>({
    timeoutMs: WORKER_TIMEOUT_MS,
    createWorker: () => {
      if (typeof Worker === "undefined") {
        return {
          onmessage: null,
          onerror: null,
          postMessage(msg: unknown) {
            const m = msg as { readonly id: number; readonly payload: SessionRequest };
            const out = handleReplWorkerRequest(m.payload);
            queueMicrotask(() => this.onmessage?.({ data: { type: "result", id: m.id, value: out } }));
          },
          terminate() {},
        } satisfies WorkerLike;
      }
      return new Worker("./repl-worker.bundle.js", { type: "module" }) as unknown as WorkerLike;
    },
  });
  return res.ok ? res.runner : null;
}

function mountReplPanel(prefix: "a" | "b", label: string): void {
  const root = document.getElementById(`repl-${prefix}`)!;
  root.innerHTML = "";
  const heading = document.createElement("h2");
  heading.textContent = label;
  const revEl = document.createElement("div");
  revEl.id = `repl-${prefix}-rev`;
  revEl.className = "rev";
  revEl.textContent = "revision: (not open)";

  const input = document.createElement("textarea");
  input.id = `repl-${prefix}-input`;
  input.rows = 4;
  input.value = "21 * 2";
  input.setAttribute("aria-label", `${label} input`);

  const bar = document.createElement("div");
  bar.className = "toolbar";

  const outEl = document.createElement("pre");
  outEl.id = `repl-${prefix}-output`;
  outEl.className = "output";
  outEl.setAttribute("aria-live", "polite");

  const state: ReplPanelState = {
    sessionId: null,
    revision: "sha256:none",
    reqSeq: 1,
    runner: makeRunner(),
  };

  const renderResponse = (res: SessionResponse) => {
    state.revision = res.revision;
    revEl.textContent = `session=${res.sessionId} | rev=${res.revision.slice(0, 18)}... | status=${res.status}`;
    if (res.status !== "ok") {
      if (res.diagnostics && res.diagnostics.length > 0) {
        outEl.textContent = res.diagnostics.map((d) => `[${d.code}] L${d.span.line}:${d.span.col} ${d.message}`).join("\n");
      } else {
        outEl.textContent = `[${res.error?.code ?? res.status}] ${res.error?.message ?? res.status}`;
      }
      return;
    }
    if (res.exportedSource !== undefined) {
      outEl.textContent = res.exportedSource || "(empty session)";
    } else if (res.discovery) {
      outEl.textContent = res.discovery.compact;
    } else if (res.operation === "eval") {
      outEl.textContent = `${res.presentation?.textFallback ?? JSON.stringify(res.value)} : ${res.typeString ?? "unknown"}`;
    } else if (res.operation === "close") {
      state.sessionId = null;
      revEl.textContent = "session=(closed)";
      outEl.textContent = "Session closed.";
    } else {
      outEl.textContent = `${res.operation}: ok (defs=${res.definitions?.length ?? 0})`;
    }
  };

  const sendOp = async (operation: SessionOperation, args?: Record<string, unknown>) => {
    if (!state.runner) state.runner = makeRunner();
    if (!state.runner) return;
    if (!state.sessionId && operation !== "open") {
      state.reqSeq = 1;
      const openSeq = state.reqSeq++;
      const openOut = await state.runner.run({
        requestId: `${prefix}-${openSeq}`,
        requestSeq: openSeq,
        sessionId: `repl-${prefix}`,
        operation: "open",
        arguments: { profile: "reference", withStdlib: true },
      });
      if (openOut.ok) {
        state.sessionId = openOut.value.sessionId;
        state.revision = openOut.value.revision;
      }
    }
    if (operation === "open") state.reqSeq = 1;
    const seq = state.reqSeq++;
    const needsRev =
      operation === "define" ||
      operation === "replace" ||
      operation === "delete" ||
      operation === "undo" ||
      operation === "redo" ||
      operation === "reset" ||
      operation === "restore" ||
      (operation === "plan" && Boolean(args?.execute));
    const payload: SessionRequest = {
      requestId: `${prefix}-${seq}`,
      requestSeq: seq,
      operation,
      ...(operation === "open" ? { sessionId: `repl-${prefix}` } : state.sessionId ? { sessionId: state.sessionId } : {}),
      ...(needsRev ? { expectedRevision: state.revision } : {}),
      ...(args ? { arguments: args } : {}),
    };
    const r = await state.runner.run(payload);
    if (!r.ok) {
      outEl.textContent = `[${r.error.code}] ${r.error.message}`;
      return;
    }
    if (r.value.sessionId) state.sessionId = r.value.sessionId;
    renderResponse(r.value);
  };

  const mkBtn = (id: string, text: string, onClick: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.id = `repl-${prefix}-${id}`;
    b.textContent = text;
    b.addEventListener("click", onClick);
    bar.appendChild(b);
  };

  mkBtn("eval", "Eval", () => void sendOp("eval", { expr: input.value.trim() }));
  mkBtn("define", "Define", () => void sendOp("define", { source: input.value.trim() }));
  mkBtn("undo", "Undo", () => void sendOp("undo"));
  mkBtn("redo", "Redo", () => void sendOp("redo"));
  mkBtn("export", "Export", () => void sendOp("export"));
  mkBtn("reset", "Reset", () => void sendOp("reset"));
  mkBtn("cancel", "Cancel", () => {
    state.runner?.cancel();
    outEl.textContent = "[WORKER_CANCELLED] Cancelled in-flight request";
  });
  mkBtn("close", "Close", () => {
    void sendOp("close").then(() => {
      state.runner?.dispose();
      state.runner = null;
    });
  });

  root.appendChild(heading);
  root.appendChild(revEl);
  root.appendChild(input);
  root.appendChild(bar);
  root.appendChild(outEl);

  void sendOp("open", { profile: "reference", withStdlib: true });
}

if (typeof document !== "undefined") {
  mountReplPanel("a", "Session A");
  mountReplPanel("b", "Session B");
}
