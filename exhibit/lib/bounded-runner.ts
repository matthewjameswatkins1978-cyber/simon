export interface WorkerLike {
  postMessage(msg: unknown): void;
  terminate(): void;
  onmessage: ((ev: { readonly data?: unknown } | unknown) => void) | null;
  onerror: ((ev: { readonly message?: string } | unknown) => void) | null;
}

export type RunnerResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } };

export interface BoundedRunner<TReq, TRes> {
  readonly run: (payload: TReq) => Promise<RunnerResult<TRes>>;
  readonly cancel: () => { readonly ok: true } | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } };
  readonly state: () => "idle" | "running" | "disposed";
  readonly protocolViolations: () => number;
  readonly terminatedWorkers: () => number;
  readonly dispose: () => { readonly ok: true };
}

const MAX_PAYLOAD_BYTES = 65536;
const MAX_DEPTH = 8;

function err(code: string, message?: string): { readonly ok: false; readonly error: { readonly code: string; readonly message: string } } {
  return { ok: false, error: { code, message: message ?? code } };
}

export function isBoundedPlainData(v: unknown, depth = 0, seen = new Set<object>()): boolean {
  if (depth > MAX_DEPTH) return false;
  if (v === null) return true;
  const t = typeof v;
  if (t === "boolean") return true;
  if (t === "number") return Number.isFinite(v);
  if (t === "string") return (v as string).length <= 16384;
  if (t !== "object") return false;
  const obj = v as object;
  if (seen.has(obj)) return false;
  seen.add(obj);
  let ok = false;
  if (Array.isArray(obj)) {
    ok = obj.every((item) => isBoundedPlainData(item, depth + 1, seen));
  } else {
    const proto = Object.getPrototypeOf(obj);
    if (proto !== Object.prototype && proto !== null) {
      seen.delete(obj);
      return false;
    }
    const rec = obj as Record<string, unknown>;
    ok = Object.keys(rec).every((k) => k.length <= 64 && isBoundedPlainData(rec[k], depth + 1, seen));
  }
  seen.delete(obj);
  return ok;
}

export function createBoundedRunner<TReq, TRes>(options: {
  readonly createWorker: () => WorkerLike;
  readonly timeoutMs?: number;
  readonly setTimer?: (fn: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
}):
  | { readonly ok: true; readonly runner: BoundedRunner<TReq, TRes> }
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } } {
  if (!options || typeof options.createWorker !== "function") return err("RUNNER_NO_FACTORY");
  const timeoutMs = options.timeoutMs === undefined ? 2000 : options.timeoutMs;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return err("RUNNER_TIMEOUT_INVALID");

  const setTimer = options.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>));

  let worker: WorkerLike | null = null;
  let pending: { id: number; resolve: (res: RunnerResult<TRes>) => void; timer: unknown } | null = null;
  let nextId = 1;
  let protocolViolations = 0;
  let terminatedWorkers = 0;
  let disposed = false;

  function settle(result: RunnerResult<TRes>): void {
    if (!pending) return;
    const p = pending;
    pending = null;
    clearTimer(p.timer);
    p.resolve(result);
  }

  function terminate(reasonCode: string, message: string): void {
    if (!pending) return;
    const p = pending;
    pending = null;
    clearTimer(p.timer);
    if (worker) {
      try {
        worker.terminate();
      } catch {
        // ignore termination failure
      }
      terminatedWorkers += 1;
      worker = null;
    }
    p.resolve(err(reasonCode, message));
  }

  function ensureWorker(): WorkerLike {
    if (worker) return worker;
    const w = options.createWorker();
    if (!w || typeof w.postMessage !== "function" || typeof w.terminate !== "function") {
      throw new Error("RUNNER_WORKER_SHAPE");
    }
    w.onmessage = (ev: { readonly data?: unknown } | unknown) => {
      const msg = (ev && typeof ev === "object" && "data" in ev ? (ev as { data: unknown }).data : ev) as Record<string, unknown> | null;
      if (!pending) return;
      if (!msg || typeof msg !== "object" || msg.id !== pending.id) {
        protocolViolations += 1;
        return;
      }
      if (msg.type === "result") {
        settle({ ok: true, value: msg.value as TRes });
      } else if (msg.type === "error") {
        settle(err(`WORKER_ERROR:${String(msg.code ?? "UNKNOWN")}`, String(msg.message ?? "")));
      } else {
        protocolViolations += 1;
      }
    };
    w.onerror = (e: { readonly message?: string } | unknown) => {
      if (!pending) return;
      const msg = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : "worker error";
      settle(err("WORKER_CRASH", msg));
    };
    worker = w;
    return w;
  }

  const runner: BoundedRunner<TReq, TRes> = {
    run(payload: TReq): Promise<RunnerResult<TRes>> {
      if (disposed) return Promise.resolve(err("RUNNER_DISPOSED"));
      if (pending) return Promise.resolve(err("RUNNER_BUSY"));
      if (!isBoundedPlainData(payload)) return Promise.resolve(err("RUNNER_PAYLOAD_UNCLONABLE"));
      let size = 0;
      try {
        size = JSON.stringify(payload).length;
      } catch {
        return Promise.resolve(err("RUNNER_PAYLOAD_UNCLONABLE"));
      }
      if (size > MAX_PAYLOAD_BYTES) return Promise.resolve(err("RUNNER_PAYLOAD_TOO_LARGE"));

      const id = nextId;
      nextId += 1;
      return new Promise<RunnerResult<TRes>>((resolve) => {
        const timer = setTimer(() => {
          terminate("WORKER_TIMEOUT", `budget ${timeoutMs}ms exceeded`);
        }, timeoutMs);
        pending = { id, resolve, timer };
        try {
          ensureWorker().postMessage({ type: "run", id, payload });
        } catch (e) {
          terminate("WORKER_LAUNCH_FAILED", e instanceof Error ? e.message : String(e));
        }
      });
    },

    cancel() {
      if (!pending) return err("RUNNER_NOTHING_TO_CANCEL");
      terminate("WORKER_CANCELLED", "cancelled by host");
      return { ok: true as const };
    },

    state: () => (disposed ? "disposed" : pending ? "running" : "idle"),
    protocolViolations: () => protocolViolations,
    terminatedWorkers: () => terminatedWorkers,

    dispose() {
      if (disposed) return { ok: true as const };
      disposed = true;
      terminate("RUNNER_DISPOSED", "runner disposed");
      if (worker) {
        try {
          worker.terminate();
        } catch {
          // ignore
        }
        terminatedWorkers += 1;
        worker = null;
      }
      return { ok: true as const };
    },
  };

  return { ok: true, runner: Object.freeze(runner) };
}
