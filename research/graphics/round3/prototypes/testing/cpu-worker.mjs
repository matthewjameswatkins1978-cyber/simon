/*
 * cpu-worker.mjs — TEST SUPPORT: a deliberately CPU-bound worker task used to
 * prove bounded execution really terminates runaway work (worker-side time is
 * the task's own, not the policy core's).
 */
import { parentPort } from 'node:worker_threads';

parentPort.on('message', (msg) => {
  if (!msg || msg.type !== 'run') return;
  const { id, payload } = msg;
  const busyMs = payload && payload.busyMs ? payload.busyMs : 0;
  const end = Date.now() + busyMs;
  while (Date.now() < end) {
    /* deliberate busy loop — this is the runaway being bounded */
  }
  parentPort.postMessage({ type: 'result', id, value: { done: true, busyMs } });
});
