/*
 * edit-session.test.js — SIMON-GRAPHICS-003 evidence for the editable-source
 * session: debounce coalescing, stale-result drop, cancellation, bounded
 * source, checker-crash isolation.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEditSession } from './edit-session.js';

function makeTimers() {
  const timers = new Map();
  let next = 1;
  return {
    setTimer(fn, ms) { const id = next++; timers.set(id, { fn, ms }); return id; },
    clearTimer(id) { timers.delete(id); },
    get pending() { return timers.size; },
    fireOldest() {
      const [id, t] = [...timers][0];
      timers.delete(id);
      t.fn();
    },
  };
}

const drain = () => new Promise((r) => setImmediate(r));

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test('edit-session: rapid typing coalesces — N edits, one check (the work bound)', async () => {
  const timers = makeTimers();
  const seen = [];
  const session = createEditSession({
    check: (text) => { seen.push(text); return []; },
    debounceMs: 100,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  session.setSource('a');
  session.setSource('ab');
  session.setSource('abc');
  assert.equal(timers.pending, 1, 'only one pending check');
  timers.fireOldest();
  await drain();
  assert.deepEqual(seen, ['abc'], 'one check with the latest source');
  assert.equal(session.stats().checksRun, 1);
});

test('edit-session: stale results are dropped, newest wins', async () => {
  const timers = makeTimers();
  const d1 = deferred(), d2 = deferred();
  const checks = [d1, d2];
  const session = createEditSession({
    check: () => checks.shift().promise,
    debounceMs: 10,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  const delivered = [];
  session.onDiagnostics((r) => delivered.push(r.id));
  session.setSource('one');
  timers.fireOldest();
  session.setSource('two');
  timers.fireOldest();
  d2.resolve([{ severity: 'ok' }]); // newer completes first
  await drain();
  assert.deepEqual(delivered, [2]);
  d1.resolve([{ severity: 'old' }]); // older completes late
  await drain();
  assert.deepEqual(delivered, [2], 'stale result never reaches listeners');
  assert.equal(session.stats().staleDropped, 1);
});

test('edit-session: cancel() clears pending work and invalidates in-flight results', async () => {
  const timers = makeTimers();
  const d = deferred();
  let checks = 0;
  const session = createEditSession({
    check: () => { checks += 1; return d.promise; },
    debounceMs: 10,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  const delivered = [];
  session.onDiagnostics((r) => delivered.push(r.id));
  session.setSource('x');
  session.cancel();
  assert.equal(timers.pending, 0, 'pending timer cleared');
  session.setSource('y');
  timers.fireOldest();
  session.cancel(); // cancels while in flight
  d.resolve([]);
  await drain();
  assert.deepEqual(delivered, [], 'cancelled results never reach listeners');
  assert.equal(checks, 1);
});

test('edit-session: oversized source refused locally, checker never invoked', async () => {
  const timers = makeTimers();
  let checks = 0;
  const session = createEditSession({
    check: () => { checks += 1; return []; },
    maxSourceChars: 10,
    debounceMs: 10,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  const delivered = [];
  session.onDiagnostics((r) => delivered.push(r));
  session.setSource('x'.repeat(11));
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].diagnostics[0].code, 'SOURCE_TOO_LARGE');
  assert.equal(checks, 0);
  assert.equal((await session.checkNow('x'.repeat(11))).error.code, 'SOURCE_TOO_LARGE');
});

test('edit-session: checker crash is isolated into a diagnostic; session survives', async () => {
  const timers = makeTimers();
  let mode = 'reject';
  const session = createEditSession({
    check: (text) => {
      if (mode === 'reject') return Promise.reject(new Error('checker exploded'));
      if (mode === 'throw') throw new Error('sync boom');
      return [{ severity: 'ok', message: text }];
    },
    debounceMs: 10,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  const delivered = [];
  session.onDiagnostics((r) => delivered.push(r));
  session.setSource('a');
  timers.fireOldest();
  await drain();
  assert.equal(delivered[0].diagnostics[0].severity, 'internal');
  assert.ok(delivered[0].diagnostics[0].message.indexOf('CHECKER_ERROR') !== -1);
  mode = 'throw';
  session.setSource('b');
  timers.fireOldest();
  await drain();
  assert.equal(delivered.length, 2, 'session alive after crash');
  mode = 'good';
  session.setSource('c');
  timers.fireOldest();
  await drain();
  assert.equal(delivered[2].diagnostics[0].message, 'c');
});

test('edit-session: checkNow bypasses the debounce', async () => {
  const timers = makeTimers();
  const seen = [];
  const session = createEditSession({
    check: (t) => { seen.push(t); return []; },
    debounceMs: 500,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  session.checkNow('now');
  await drain();
  assert.deepEqual(seen, ['now']);
  assert.equal(timers.pending, 0);
});

test('edit-session: unsubscribe stops delivery; listeners are error-isolated', async () => {
  const timers = makeTimers();
  const session = createEditSession({
    check: () => [],
    debounceMs: 10,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  let count = 0;
  const off = session.onDiagnostics(() => { count += 1; });
  session.onDiagnostics(() => { throw new Error('bad listener'); }); // isolated
  session.setSource('a');
  timers.fireOldest();
  await drain();
  assert.equal(count, 1);
  off();
  session.setSource('b');
  timers.fireOldest();
  await drain();
  assert.equal(count, 1, 'no delivery after unsubscribe');
});

test('edit-session: option validation', () => {
  assert.equal(createEditSession({}).error.code, 'SESSION_NO_CHECKER');
  assert.equal(createEditSession({ check: () => [], debounceMs: -1 }).error.code, 'SESSION_DEBOUNCE_RANGE');
  assert.equal(createEditSession({ check: () => [], maxSourceChars: 0 }).error.code, 'SESSION_MAX_SOURCE');
});

test('edit-session: source scan — no ambient timers/clock in edit-session.js', () => {
  const src = readFileSync(new URL('./edit-session.js', import.meta.url), 'utf8');
  for (const banned of ['Date.now', 'performance.now', 'Math.random', 'setInterval']) {
    assert.ok(src.indexOf(banned) === -1, 'banned ambient API found: ' + banned);
  }
});
