/*
 * bounded-runner.test.js — SIMON-GRAPHICS-003 evidence for bounded worker
 * execution: budget, cancellation, termination, payload bounds, protocol
 * fail-closed behaviour, and REAL bounded execution via node:worker_threads.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBoundedRunner, isBoundedPlainData } from './bounded-runner.js';
import { createNodeWorkerFactory } from '../testing/node-worker-adapter.js';

function makeFakeWorker() {
  return {
    posted: [],
    terminated: 0,
    postMessage(msg) { this.posted.push(msg); },
    terminate() { this.terminated += 1; },
    onmessage: null,
    onerror: null,
  };
}

function makeTimers() {
  const timers = new Map();
  let next = 1;
  return {
    setTimer(fn, ms) { const id = next++; timers.set(id, { fn, ms }); return id; },
    clearTimer(id) { timers.delete(id); },
    fire() { for (const [, t] of [...timers]) { timers.clear(); t.fn(); return; } },
  };
}

test('runner: payload policy is fail-closed bounded plain data', () => {
  assert.equal(isBoundedPlainData({ a: 1, b: [true, 'x', null] }), true);
  assert.equal(isBoundedPlainData(() => {}), false, 'functions refused');
  assert.equal(isBoundedPlainData({ f: () => {} }), false, 'nested functions refused');
  assert.equal(isBoundedPlainData(Infinity), false, 'non-finite numbers refused');
  class Sneaky { constructor() { this.x = 1; } }
  assert.equal(isBoundedPlainData(new Sneaky()), false, 'class instances refused');
  const cycle = {}; cycle.self = cycle;
  assert.equal(isBoundedPlainData(cycle), false, 'cycles refused');
  let deep = 1; for (let i = 0; i < 12; i++) deep = [deep];
  assert.equal(isBoundedPlainData(deep), false, 'depth cap enforced');
  assert.equal(isBoundedPlainData({ k: 'x'.repeat(20000) }), false, 'oversized strings refused');
});

test('runner: happy path resolves with the worker result', async () => {
  const fake = makeFakeWorker();
  const runner = createBoundedRunner({ createWorker: () => fake, timeoutMs: 1000, setTimer: () => 1, clearTimer: () => {} });
  const p = runner.run({ source: 'x' });
  assert.equal(fake.posted.length, 1);
  const sent = fake.posted[0];
  assert.equal(sent.type, 'run');
  fake.onmessage({ data: { type: 'result', id: sent.id, value: { done: true } } });
  const res = await p;
  assert.equal(res.ok, true);
  assert.deepEqual(res.value, { done: true });
  assert.equal(runner.state(), 'idle');
});

test('runner: single in-flight request — second run() is refused RUNNER_BUSY', async () => {
  const fake = makeFakeWorker();
  const runner = createBoundedRunner({ createWorker: () => fake, timeoutMs: 1000, setTimer: () => 1, clearTimer: () => {} });
  runner.run({ a: 1 });
  const second = await runner.run({ a: 2 });
  assert.equal(second.error.code, 'RUNNER_BUSY');
  assert.equal(fake.posted.length, 1, 'no second message posted');
});

test('runner: timeout terminates the worker and rejects WORKER_TIMEOUT', async () => {
  const fake = makeFakeWorker();
  const timers = makeTimers();
  const runner = createBoundedRunner({ createWorker: () => fake, timeoutMs: 50, setTimer: timers.setTimer, clearTimer: timers.clearTimer });
  const p = runner.run({ a: 1 });
  timers.fire(); // budget exceeded
  const res = await p;
  assert.equal(res.error.code, 'WORKER_TIMEOUT');
  assert.equal(fake.terminated, 1, 'runaway worker terminated');
  assert.equal(runner.terminatedWorkers(), 1);
});

test('runner: cancel() terminates and rejects WORKER_CANCELLED', async () => {
  const fake = makeFakeWorker();
  const runner = createBoundedRunner({ createWorker: () => fake, timeoutMs: 1000, setTimer: () => 1, clearTimer: () => {} });
  const p = runner.run({ a: 1 });
  assert.equal(runner.cancel().ok, true);
  const res = await p;
  assert.equal(res.error.code, 'WORKER_CANCELLED');
  assert.equal(fake.terminated, 1);
  assert.equal(runner.cancel().error.code, 'RUNNER_NOTHING_TO_CANCEL');
});

test('runner: worker crash rejects WORKER_CRASH', async () => {
  const fake = makeFakeWorker();
  const runner = createBoundedRunner({ createWorker: () => fake, timeoutMs: 1000, setTimer: () => 1, clearTimer: () => {} });
  const p = runner.run({ a: 1 });
  fake.onerror({ message: 'worker exploded' });
  const res = await p;
  assert.equal(res.error.code, 'WORKER_CRASH');
});

test('runner: malformed/unknown messages are ignored and counted (fail-closed)', async () => {
  const fake = makeFakeWorker();
  const runner = createBoundedRunner({ createWorker: () => fake, timeoutMs: 1000, setTimer: () => 1, clearTimer: () => {} });
  const p = runner.run({ a: 1 });
  const id = fake.posted[0].id;
  fake.onmessage({ data: { type: 'evil', id, value: 'nope' } });
  fake.onmessage({ data: { type: 'result', id: id + 99, value: 'stale' } });
  fake.onmessage({ data: 'garbage' });
  fake.onmessage({ data: { type: 'result', id, value: 42 } });
  const res = await p;
  assert.equal(res.ok, true);
  assert.equal(res.value, 42);
  assert.equal(runner.protocolViolations(), 3);
});

test('runner: unclonable and oversized payloads refused before any postMessage', async () => {
  const fake = makeFakeWorker();
  const runner = createBoundedRunner({ createWorker: () => fake, timeoutMs: 1000, setTimer: () => 1, clearTimer: () => {} });
  assert.equal((await runner.run({ f: () => {} })).error.code, 'RUNNER_PAYLOAD_UNCLONABLE');
  assert.equal((await runner.run({ s: 'x'.repeat(70000) })).error.code, 'RUNNER_PAYLOAD_UNCLONABLE');
  const big = { parts: Array.from({ length: 700 }, () => 'y'.repeat(100)) };
  assert.equal((await runner.run(big)).error.code, 'RUNNER_PAYLOAD_TOO_LARGE');
  assert.equal(fake.posted.length, 0);
});

test('runner: dispose terminates and refuses further work', async () => {
  const fake = makeFakeWorker();
  const runner = createBoundedRunner({ createWorker: () => fake, timeoutMs: 1000, setTimer: () => 1, clearTimer: () => {} });
  runner.run({ a: 1 });
  runner.dispose();
  assert.equal(fake.terminated, 1);
  assert.equal(runner.state(), 'disposed');
  assert.equal((await runner.run({ a: 2 })).error.code, 'RUNNER_DISPOSED');
});

test('runner: REAL bounded execution — quick task succeeds in a node worker', async () => {
  const runner = createBoundedRunner({
    createWorker: createNodeWorkerFactory(new URL('../testing/cpu-worker.mjs', import.meta.url)),
    timeoutMs: 5000,
  });
  const res = await runner.run({ busyMs: 0 });
  assert.equal(res.ok, true);
  assert.equal(res.value.done, true);
  runner.dispose();
});

test('runner: REAL bounded execution — CPU runaway is terminated at the budget', async () => {
  const runner = createBoundedRunner({
    createWorker: createNodeWorkerFactory(new URL('../testing/cpu-worker.mjs', import.meta.url)),
    timeoutMs: 150,
  });
  const t0 = Date.now();
  const res = await runner.run({ busyMs: 8000 }); // 8s busy-loop, 150ms budget
  const elapsed = Date.now() - t0;
  assert.equal(res.error.code, 'WORKER_TIMEOUT');
  assert.ok(elapsed < 3000, 'terminated at budget, not waited out (took ' + elapsed + 'ms)');
  assert.ok(runner.terminatedWorkers() >= 1);
  runner.dispose();
});
