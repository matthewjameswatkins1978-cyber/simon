/*
 * simon-worker.js — SIMON-GRAPHICS-003 module worker: GENUINE Simon
 * check -> plan -> run inside a bounded, terminable worker.
 *
 * Protocol (matches prototypes/lib/bounded-runner.js):
 *   in : { type:'run', id, payload:{ source, config } }
 *   out: { type:'result', id, value:{ status, diagnostics, segments,
 *         keyframes, planError? } } | { type:'error', id, code, message }
 *
 * The host re-validates everything (SIMON-005 host-owned authority): this
 * worker only computes; the page never executes worker output as code.
 * Untrusted planning/execution is isolated here so a runaway evaluation is
 * terminated by the runner's budget, not by the page freezing.
 */
import {
  check,
  plan,
  run,
  createExhibitHost,
  ALL_STD_LIBRARIES,
} from '../vendor/simon-bundle.js';

self.onmessage = (ev) => {
  const msg = ev.data;
  if (!msg || msg.type !== 'run') return;
  const { id, payload } = msg;
  try {
    const host = createExhibitHost();
    const checked = check(payload.source, { manifest: host.manifest, libraries: ALL_STD_LIBRARIES });
    if (checked.status !== 'valid') {
      self.postMessage({
        type: 'result',
        id,
        value: { status: 'check-refused', diagnostics: checked.diagnostics || [], segments: [], keyframes: [] },
      });
      return;
    }
    const planned = plan(checked, 'compose', payload.config, null);
    if (!planned.ok) {
      self.postMessage({
        type: 'result',
        id,
        value: {
          status: 'plan-refused',
          diagnostics: [],
          segments: [],
          keyframes: [],
          planError: { code: planned.error.code, message: planned.error.message },
        },
      });
      return;
    }
    const outcome = run(planned, host.manifest, host.grants, host.executors);
    self.postMessage({
      type: 'result',
      id,
      value: {
        status: outcome.status === 'ok' ? 'ok' : 'run-' + outcome.status,
        diagnostics: [],
        segments: host.segments,
        keyframes: host.keyframes,
      },
    });
  } catch (e) {
    self.postMessage({
      type: 'error',
      id,
      code: 'SIMON_WORKER',
      message: String(e && e.message ? e.message : e),
    });
  }
};
