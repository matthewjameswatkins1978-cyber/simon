/*
 * edit-session.js — SIMON-GRAPHICS-003 editable-source session
 * (research prototype, zero dependencies).
 *
 * The "live coding" contract made small and bounded (Bret Victor's immediate
 * connection, minus any unbounded work):
 *   - every setSource() schedules ONE debounced check; rapid typing coalesces
 *     (N edits -> 1 check) — the debounce is the bound on work;
 *   - results carry a monotonic sequence id; stale results (a newer edit
 *     arrived meanwhile) are dropped from callbacks and counted;
 *   - cancel() clears the pending timer and invalidates any in-flight result;
 *   - oversized sources are refused locally (SOURCE_TOO_LARGE) without ever
 *     invoking the checker;
 *   - checker crashes are isolated into a diagnostic record; the session
 *     survives and accepts the next edit.
 *
 * The checker is injected: in demos it is genuine Simon `check` (bundled at
 * a470c61) run inside a bounded worker; in tests it is a deterministic fake.
 * Timers are injected; no ambient time (asserted by source-scan test).
 */

const err = (code, message) => ({ ok: false, error: { code, message: message || code } });

export function createEditSession(options) {
  const o = options || {};
  if (typeof o.check !== 'function') return err('SESSION_NO_CHECKER');
  const debounceMs = o.debounceMs === undefined ? 250 : o.debounceMs;
  if (!Number.isFinite(debounceMs) || debounceMs < 0 || debounceMs > 10000) return err('SESSION_DEBOUNCE_RANGE');
  const maxSourceChars = o.maxSourceChars === undefined ? 20000 : o.maxSourceChars;
  if (!Number.isSafeInteger(maxSourceChars) || maxSourceChars < 1) return err('SESSION_MAX_SOURCE');
  const setTimer = o.setTimer || ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = o.clearTimer || ((t) => clearTimeout(t));

  let source = '';
  let seq = 0;
  let deliveredSeq = 0;
  let staleDropped = 0;
  let checksRun = 0;
  let timer = null;
  let cancelled = false;
  const listeners = new Set();

  function emit(record) {
    for (const fn of listeners) {
      try { fn(record); } catch (e) { /* listener errors are isolated */ }
    }
  }

  async function runCheck(id, text) {
    checksRun += 1;
    let record;
    try {
      const diagnostics = await o.check(text);
      record = { id, source: text, diagnostics: Array.isArray(diagnostics) ? diagnostics : [], stale: false };
    } catch (e) {
      record = {
        id,
        source: text,
        diagnostics: [{ severity: 'internal', message: 'CHECKER_ERROR: ' + String(e && e.message ? e.message : e) }],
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

  return {
    onDiagnostics(fn) {
      if (typeof fn === 'function') listeners.add(fn);
      return () => listeners.delete(fn);
    },

    source: () => source,
    stats: () => ({ checksRun, staleDropped, deliveredSeq, pending: timer !== null }),

    /* setSource(text): coalescing debounced entry point. */
    setSource(text) {
      if (typeof text !== 'string') return err('SESSION_SOURCE_TYPE');
      if (text.length > maxSourceChars) {
        if (timer !== null) {
          clearTimer(timer);
          timer = null;
        }
        seq += 1;
        emit({
          id: seq,
          source: text,
          diagnostics: [{ severity: 'refusal', code: 'SOURCE_TOO_LARGE', message: 'source exceeds ' + maxSourceChars + ' chars' }],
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
        runCheck(id, text);
      }, debounceMs);
      return { ok: true, id };
    },

    /* checkNow(text?): bypass the debounce (explicit user action). */
    checkNow(text) {
      const t = text === undefined ? source : text;
      if (typeof t !== 'string') return err('SESSION_SOURCE_TYPE');
      if (t.length > maxSourceChars) return err('SOURCE_TOO_LARGE');
      source = t;
      cancelled = false;
      seq += 1;
      const id = seq;
      if (timer !== null) {
        clearTimer(timer);
        timer = null;
      }
      runCheck(id, t);
      return { ok: true, id };
    },

    /* cancel(): drop the pending check and invalidate in-flight results. */
    cancel() {
      cancelled = true;
      if (timer !== null) {
        clearTimer(timer);
        timer = null;
      }
      return { ok: true };
    },

    dispose() {
      this.cancel();
      listeners.clear();
      return { ok: true };
    },
  };
}
