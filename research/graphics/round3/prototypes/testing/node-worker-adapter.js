/*
 * node-worker-adapter.js — TEST SUPPORT (not a prototype mechanism).
 *
 * Adapts node:worker_threads to the minimal worker shape bounded-runner.js
 * expects ({ postMessage, terminate, onmessage, onerror }), so the same
 * bounded-execution policy is tested against a REAL worker in Node while the
 * browser demos use the native Web Worker with the identical protocol.
 */
import { Worker } from 'node:worker_threads';

export function createNodeWorkerFactory(workerPath) {
  return function createWorker() {
    const w = new Worker(workerPath);
    const shim = {
      postMessage: (m) => w.postMessage(m),
      terminate: () => w.terminate(),
    };
    Object.defineProperty(shim, 'onmessage', {
      set(fn) { w.on('message', (data) => fn({ data })); },
    });
    Object.defineProperty(shim, 'onerror', {
      set(fn) { w.on('error', (e) => fn(e)); },
    });
    return shim;
  };
}
