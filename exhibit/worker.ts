import { check, format, inspect, plan } from "../src/core/index.js";
import { EXHIBIT_MANIFEST } from "../src/host/exhibit-capabilities.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";

export type WorkerRequest =
  | { readonly id: number; readonly kind: "check"; readonly source: string }
  | { readonly id: number; readonly kind: "format"; readonly source: string }
  | { readonly id: number; readonly kind: "plan"; readonly source: string; readonly event: string; readonly payload: unknown };

export type WorkerResponse = {
  readonly id: number;
  readonly ok: boolean;
  readonly status: "valid" | "incomplete" | "invalid" | "error";
  readonly diagnostics: readonly { readonly code: string; readonly message: string; readonly line?: number; readonly col?: number; readonly suggestions?: readonly string[] }[];
  readonly holes: readonly { readonly nodeId: number; readonly name: string; readonly expectedType: string }[];
  readonly formatted?: string;
  readonly summary?: unknown;
  readonly planResult?: ReturnType<typeof plan>;
};

export function handleWorkerRequest(req: WorkerRequest): WorkerResponse {
  try {
    const checked = check(req.source, {
      manifest: EXHIBIT_MANIFEST,
      libraries: ALL_STD_LIBRARIES,
    });
    const diagnostics = checked.diagnostics.map((d) => ({
      code: d.code,
      message: d.message,
      line: d.span.line,
      col: d.span.col,
      suggestions: d.suggestions,
    }));
    const holes = checked.holes.map((h) => ({
      nodeId: h.nodeId,
      name: h.name,
      expectedType: h.expectedType,
    }));

    if (req.kind === "format") {
      if (!checked.ast) {
        return { id: req.id, ok: false, status: checked.status, diagnostics, holes };
      }
      return {
        id: req.id,
        ok: true,
        status: checked.status,
        diagnostics,
        holes,
        formatted: format(checked.ast),
        summary: inspect(checked, { kind: "summary" }),
      };
    }

    if (req.kind === "check") {
      return {
        id: req.id,
        ok: checked.status === "valid",
        status: checked.status,
        diagnostics,
        holes,
        summary: inspect(checked, { kind: "summary" }),
      };
    }

    if (checked.status !== "valid") {
      return { id: req.id, ok: false, status: checked.status, diagnostics, holes };
    }
    const planResult = plan(checked, req.event, req.payload, null);
    return {
      id: req.id,
      ok: planResult.ok,
      status: planResult.ok ? "valid" : "error",
      diagnostics: planResult.ok
        ? diagnostics
        : [{ code: planResult.error.code, message: planResult.error.message, line: planResult.error.span?.line, col: planResult.error.span?.col }],
      holes,
      summary: inspect(checked, { kind: "summary" }),
      planResult,
    };
  } catch (e) {
    return {
      id: req.id,
      ok: false,
      status: "error",
      diagnostics: [{ code: "WORKER_ERROR", message: e instanceof Error ? e.message : String(e) }],
      holes: [],
    };
  }
}

if (typeof self !== "undefined" && typeof (self as { postMessage?: unknown }).postMessage === "function") {
  self.onmessage = (ev: MessageEvent<WorkerRequest | { readonly type: "run"; readonly id: number; readonly payload: Omit<WorkerRequest, "id"> }>) => {
    const data = ev.data;
    if (data && typeof data === "object" && "type" in data && data.type === "run") {
      const req = { ...data.payload, id: data.id } as WorkerRequest;
      const res = handleWorkerRequest(req);
      (self as unknown as { postMessage: (v: unknown) => void }).postMessage({ type: "result", id: data.id, value: res });
      return;
    }
    const res = handleWorkerRequest(data as WorkerRequest);
    (self as unknown as { postMessage: (v: WorkerResponse) => void }).postMessage(res);
  };
}
