export interface EditDiagnostic {
  readonly severity?: string;
  readonly code?: string;
  readonly message: string;
  readonly line?: number;
  readonly col?: number;
  readonly suggestions?: readonly string[];
}

export interface EditRecord<TResult = unknown> {
  readonly id: number;
  readonly source: string;
  readonly diagnostics: readonly EditDiagnostic[];
  readonly result?: TResult;
  readonly stale: boolean;
}

export interface EditSession<TResult = unknown> {
  readonly onDiagnostics: (fn: (record: EditRecord<TResult>) => void) => () => void;
  readonly source: () => string;
  readonly stats: () => {
    readonly checksRun: number;
    readonly staleDropped: number;
    readonly deliveredSeq: number;
    readonly pending: boolean;
  };
  readonly setSource: (text: string) => { readonly ok: true; readonly id?: number; readonly refused?: boolean } | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } };
  readonly checkNow: (text?: string) => { readonly ok: true; readonly id: number } | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } };
  readonly cancel: () => { readonly ok: true };
  readonly dispose: () => { readonly ok: true };
}

function err(code: string, message?: string): { readonly ok: false; readonly error: { readonly code: string; readonly message: string } } {
  return { ok: false, error: { code, message: message ?? code } };
}

export function createEditSession<TResult = unknown>(options: {
  readonly check: (source: string) => Promise<{ readonly diagnostics: readonly EditDiagnostic[]; readonly result?: TResult } | readonly EditDiagnostic[]> | ({ readonly diagnostics: readonly EditDiagnostic[]; readonly result?: TResult } | readonly EditDiagnostic[]);
  readonly debounceMs?: number;
  readonly maxSourceChars?: number;
  readonly setTimer?: (fn: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
}):
  | { readonly ok: true; readonly session: EditSession<TResult> }
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } } {
  if (!options || typeof options.check !== "function") return err("SESSION_NO_CHECKER");
  const debounceMs = options.debounceMs === undefined ? 250 : options.debounceMs;
  if (!Number.isFinite(debounceMs) || debounceMs < 0 || debounceMs > 10000) return err("SESSION_DEBOUNCE_RANGE");
  const maxSourceChars = options.maxSourceChars === undefined ? 65536 : options.maxSourceChars;
  if (!Number.isSafeInteger(maxSourceChars) || maxSourceChars < 1) return err("SESSION_MAX_SOURCE");

  const setTimer = options.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>));

  let source = "";
  let seq = 0;
  let deliveredSeq = 0;
  let staleDropped = 0;
  let checksRun = 0;
  let timer: unknown = null;
  let cancelled = false;
  const listeners = new Set<(record: EditRecord<TResult>) => void>();

  function emit(record: EditRecord<TResult>): void {
    for (const fn of listeners) {
      try {
        fn(record);
      } catch {
        // isolate listener errors
      }
    }
  }

  async function runCheck(id: number, text: string): Promise<void> {
    checksRun += 1;
    let record: EditRecord<TResult>;
    try {
      const out = await options.check(text);
      if (Array.isArray(out)) {
        record = { id, source: text, diagnostics: out, stale: false };
      } else {
        const obj = out as { readonly diagnostics?: readonly EditDiagnostic[]; readonly result?: TResult };
        record = {
          id,
          source: text,
          diagnostics: Array.isArray(obj?.diagnostics) ? obj.diagnostics : [],
          result: obj?.result,
          stale: false,
        };
      }
    } catch (e) {
      record = {
        id,
        source: text,
        diagnostics: [{ severity: "internal", code: "CHECKER_ERROR", message: `CHECKER_ERROR: ${e instanceof Error ? e.message : String(e)}` }],
        stale: false,
      };
    }
    if (cancelled || id <= deliveredSeq) {
      staleDropped += 1;
      return;
    }
    deliveredSeq = id;
    emit(record);
  }

  const session: EditSession<TResult> = {
    onDiagnostics(fn) {
      if (typeof fn === "function") listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    source: () => source,
    stats: () => ({ checksRun, staleDropped, deliveredSeq, pending: timer !== null }),

    setSource(text: string) {
      if (typeof text !== "string") return err("SESSION_SOURCE_TYPE");
      if (text.length > maxSourceChars) {
        if (timer !== null) {
          clearTimer(timer);
          timer = null;
        }
        seq += 1;
        emit({
          id: seq,
          source: text,
          diagnostics: [{ severity: "refusal", code: "SOURCE_TOO_LARGE", message: `source exceeds ${maxSourceChars} chars` }],
          stale: false,
        });
        return { ok: true, refused: true };
      }
      source = text;
      cancelled = false;
      seq += 1;
      const id = seq;
      if (timer !== null) clearTimer(timer);
      timer = setTimer(() => {
        timer = null;
        void runCheck(id, text);
      }, debounceMs);
      return { ok: true, id };
    },

    checkNow(text?: string) {
      const t = text === undefined ? source : text;
      if (typeof t !== "string") return err("SESSION_SOURCE_TYPE");
      if (t.length > maxSourceChars) return err("SOURCE_TOO_LARGE");
      source = t;
      cancelled = false;
      seq += 1;
      const id = seq;
      if (timer !== null) {
        clearTimer(timer);
        timer = null;
      }
      void runCheck(id, t);
      return { ok: true, id };
    },

    cancel() {
      cancelled = true;
      if (timer !== null) {
        clearTimer(timer);
        timer = null;
      }
      return { ok: true as const };
    },

    dispose() {
      session.cancel();
      listeners.clear();
      return { ok: true as const };
    },
  };

  return { ok: true, session: Object.freeze(session) };
}
