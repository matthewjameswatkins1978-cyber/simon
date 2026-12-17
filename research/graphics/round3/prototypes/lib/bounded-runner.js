/*
 * bounded-runner.js — SIMON-GRAPHICS-003 bounded worker execution
 * (research prototype, zero dependencies).
 *
 * Wraps one worker (browser Web Worker or a Node adapter) behind a strict
 * budgeted request/response protocol:
 *   main -> worker : { type:'run', id, payload }
 *   worker -> main : { type:'result', id, value } | { type:'error', id, code, message }
 *
 * Guarantees (asserted by tests):
 *   - single in-flight request; a second run() is refused RUNNER_BUSY (no
 *     silent queueing behind a runaway job);
 *   - timeout -> terminate() + WORKER_TIMEOUT; cancel() -> terminate() +
 *     WORKER_CANCELLED; crash -> WORKER_CRASH. In every terminal path the
 *     worker is terminated and never left running;
 *   - payloads must be bounded structured-clonable data (plain JSON values,
 *     finite numbers, bounded depth/size). Functions, class instances, cycles
 *     and oversized payloads are refused before any message is posted;
 *   - unknown/malformed worker messages are ignored and counted as protocol
 *     violations (fail-closed: they can never resolve or reject a request).
 *
 * Timers are injected (setTimer/clearTimer) so tests are deterministic; no
 * ambient time in the policy core.
 */

const err = (code, message) => ({ ok: false, error: { code, message: message || code } });

const MAX_PAYLOAD_BYTES = 65536;
const MAX_DEPTH = 8;

/* isBoundedPlainData(v): fail-closed structured-clone policy. */
export function isBoundedPlainData(v, depth, seen) {
  const d = depth === undefined ? 0 : depth;
  const s = seen === undefined ? new Set() : seen;
  if (d > MAX_DEPTH) return false;
  if (v === null) return true;
  const t = typeof v;
  if (t === 'boolean') return true;
  if (t === 'number') return Number.isFinite(v);
  if (t === 'string') return v.length <= 16384;
  if (t !== 'object') return false; // functions, symbols, bigint: refused
  if (s.has(v)) return false; // cycles: refused
  s.add(v);
  let ok = false;
  if (Array.isArray(v)) {
    ok = v.every((x) => isBoundedPlainData(x, d + 1, s));
  } else {
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return false;
    ok = Object.keys(v).every((k) => k.length <= 64 && isBoundedPlainData(v[k], d + 1, s));
  }
  s.delete(v);
  return ok;
}

export function createBoundedRunner(options) {
  const o = options || {};
  if (typeof o.createWorker !== 'function') return err('RUNNER_NO_FACTORY');
  const timeoutMs = o.timeoutMs === undefined ? 2000 : o.timeoutMs;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return err('RUNNER_TIMEOUT_INVALID');
  const setTimer = o.setTimer || ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = o.clearTimer || ((t) => clearTimeout(t));

  let worker = null;
  let pending = null; // { id, resolve, reject, timer }
  let nextId = 1;
  let protocolViolations = 0;
  let terminatedWorkers = 0;
  let disposed = false;

  function ensureWorker() {
    if (worker) return worker;
    worker = o.createWorker();
    if (!worker || typeof worker.postMessage !== 'function' || typeof worker.terminate !== 'function') {
      worker = null;
      throw new Error('RUNNER_WORKER_SHAPE');
    }
    worker.onmessage = (ev) => {
      const msg = ev && ev.data !== undefined ? ev.data : ev;
      if (!pending) return;
      if (!msg || typeof msg !== 'object' || msg.id !== pending.id) {
        protocolViolations += 1;
        return;
      }
      if (msg.type === 'result') {
        settle({ ok: true, value: msg.value });
      } else if (msg.type === 'error') {
        settle({ ok: false, error: { code: 'WORKER_ERROR:' + String(msg.code || 'UNKNOWN'), message: String(msg.message || '') } });
      } else {
        protocolViolations += 1;
      }
    };
    worker.onerror = (e) => {
      if (!pending) return;
      settle({ ok: false, error: { code: 'WORKER_CRASH', message: String(e && e.message ? e.message : 'worker error') } });
    };
    return worker;
  }

  function settle(result) {
    if (!pending) return;
    const p = pending;
    pending = null;
    clearTimer(p.timer);
    p.resolve(result);
  }

  function terminate(reasonCode, message) {
    if (!pending) return;
    const p = pending;
    pending = null;
    clearTimer(p.timer);
    if (worker) {
      try { worker.terminate(); } catch (e) { /* terminate must not throw */ }
      terminatedWorkers += 1;
      worker = null;
    }
    p.resolve({ ok: false, error: { code: reasonCode, message } });
  }

  return {
    /* run(payload) -> Promise<{ ok:true, value } | { ok:false, error }> */
    run(payload) {
      if (disposed) return Promise.resolve(err('RUNNER_DISPOSED'));
      if (pending) return Promise.resolve(err('RUNNER_BUSY'));
      if (!isBoundedPlainData(payload)) return Promise.resolve(err('RUNNER_PAYLOAD_UNCLONABLE'));
      let size;
      try {
        size = JSON.stringify(payload).length;
      } catch (e) {
        return Promise.resolve(err('RUNNER_PAYLOAD_UNCLONABLE'));
      }
      if (size > MAX_PAYLOAD_BYTES) return Promise.resolve(err('RUNNER_PAYLOAD_TOO_LARGE'));

      const id = nextId;
      nextId += 1;
      return new Promise((resolve) => {
        const timer = setTimer(() => {
          terminate('WORKER_TIMEOUT', 'budget ' + timeoutMs + 'ms exceeded');
        }, timeoutMs);
        pending = { id, resolve, timer };
        try {
          ensureWorker().postMessage({ type: 'run', id, payload });
        } catch (e) {
          terminate('WORKER_LAUNCH_FAILED', String(e && e.message ? e.message : e));
        }
      });
    },

    /* cancel(): terminate the in-flight request, if any. */
    cancel() {
      if (!pending) return err('RUNNER_NOTHING_TO_CANCEL');
      terminate('WORKER_CANCELLED', 'cancelled by host');
      return { ok: true };
    },

    state: () => (disposed ? 'disposed' : pending ? 'running' : 'idle'),
    protocolViolations: () => protocolViolations,
    terminatedWorkers: () => terminatedWorkers,

    dispose() {
      if (disposed) return { ok: true };
      disposed = true;
      terminate('RUNNER_DISPOSED', 'runner disposed');
      if (worker) {
        try { worker.terminate(); } catch (e) { /* ignore */ }
        terminatedWorkers += 1;
        worker = null;
      }
      return { ok: true };
    },
  };
}
