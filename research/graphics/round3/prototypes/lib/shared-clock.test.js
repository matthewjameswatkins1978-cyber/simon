/*
 * shared-clock.test.js — SIMON-GRAPHICS-003 evidence for finite shared clock.
 * Run: node --test research/graphics/round3/prototypes/lib/
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSharedClock } from './shared-clock.js';

const okClock = (opts) => {
  const res = createSharedClock(opts);
  assert.equal(res.ok, true, 'clock should construct: ' + JSON.stringify(res.error || {}));
  return res.clock;
};

test('clock: construction validates shape (total/fps/maxSubscribers/range)', () => {
  assert.equal(createSharedClock(null).ok, false);
  assert.equal(createSharedClock({ total: { n: 1, d: 0 } }).error.code, 'CLOCK_TOTAL_INVALID');
  assert.equal(createSharedClock({ total: { n: 1, d: 1 }, fps: 0 }).error.code, 'CLOCK_FPS_INVALID');
  assert.equal(createSharedClock({ total: { n: 1, d: 1 }, fps: 12, maxSubscribers: 0 }).error.code, 'CLOCK_MAX_SUBSCRIBERS');
  assert.equal(createSharedClock({ total: { n: 2000, d: 1 } }).error.code, 'CLOCK_TOTAL_RANGE');
});

test('clock: finite pre-synthesised frame plan at exact rational times', () => {
  const clock = okClock({ total: { n: 2, d: 1 }, fps: 12 });
  assert.equal(clock.frameCount, 25); // ceil(2*12)+1, capped by CAPS.maxFrames
  const res = clock.seek(7);
  assert.equal(res.ok, true);
  assert.deepEqual(res.frame.t, { n: 7, d: 12 }); // exact k/fps, gcd-normalised
});

test('clock: tick is host-driven, monotone and frame-aligned', () => {
  const clock = okClock({ total: { n: 2, d: 1 }, fps: 12 });
  assert.equal(clock.play(1000).ok, true);
  assert.equal(clock.state(), 'running');
  const frames = [];
  clock.attach({ id: 'v', onFrame: (f) => frames.push(f) });
  const t1 = clock.tick(1125); // 125 ms elapsed -> 1/8 s -> frame floor(0.125*12)=1
  assert.equal(t1.ok, true);
  assert.equal(t1.frame.frameIndex, 1);
  assert.deepEqual(t1.frame.t, { n: 1, d: 12 });
  const t2 = clock.tick(1300);
  assert.ok(t2.frame.frameIndex >= t1.frame.frameIndex, 'monotone frame index');
  assert.equal(frames.length, 2);
});

test('clock: finite — reaches total exactly, then terminal finish with no synthesis', () => {
  const clock = okClock({ total: { n: 2, d: 1 }, fps: 12 });
  clock.play(0);
  const end = clock.tick(2500); // past total
  assert.equal(end.finished, true);
  assert.deepEqual(end.frame.t, { n: 2, d: 1 });
  assert.equal(clock.state(), 'finished');
  const before = clock.lastFrame();
  const after = clock.tick(3000);
  assert.equal(after.ok, true);
  assert.equal(after.finished, true);
  assert.equal(after.frame, before, 'no new frames synthesised after finish');
  assert.equal(clock.play(3100).ok, false, 'finished is terminal for play');
});

test('clock: stop() is terminal cancellation; ticks refuse; state broadcast', () => {
  const clock = okClock({ total: { n: 2, d: 1 }, fps: 12 });
  const states = [];
  clock.attach({ id: 'v', onState: (s) => states.push(s) });
  clock.play(0);
  assert.equal(clock.stop().ok, true);
  assert.equal(clock.state(), 'cancelled');
  assert.deepEqual(states, ['running', 'cancelled']);
  assert.equal(clock.tick(100).error.code, 'CLOCK_CANCELLED');
});

test('clock: reset gives deterministic restart', () => {
  const clock = okClock({ total: { n: 1, d: 1 }, fps: 10 });
  clock.play(0);
  clock.tick(400);
  clock.stop();
  assert.equal(clock.reset().state, 'ready');
  clock.play(5000);
  const f = clock.tick(5250);
  assert.equal(f.frame.frameIndex, 2, 'restart replays from t=0 at the new host epoch');
  assert.deepEqual(f.frame.t, { n: 1, d: 5 });
});

test('clock: one clock fans the same frames out to many subscribers', () => {
  const clock = okClock({ total: { n: 1, d: 1 }, fps: 4 });
  const seen = [[], [], []];
  for (let i = 0; i < 3; i++) {
    const res = clock.attach({ id: 'v' + i, onFrame: (f) => seen[i].push(f.frameIndex) });
    assert.equal(res.ok, true);
  }
  clock.play(0);
  clock.tick(250);
  clock.tick(500);
  assert.deepEqual(seen[0], seen[1]);
  assert.deepEqual(seen[1], seen[2]);
  assert.ok(seen[0].length >= 2);
});

test('clock: one throwing subscriber is isolated; others keep receiving', () => {
  const clock = okClock({ total: { n: 1, d: 1 }, fps: 4 });
  const good = [];
  const bad = clock.attach({ id: 'bad', onFrame: () => { throw new Error('boom'); } });
  clock.attach({ id: 'good', onFrame: (f) => good.push(f.frameIndex) });
  clock.play(0);
  clock.tick(100);
  clock.tick(200);
  assert.ok(good.length >= 2, 'healthy subscriber keeps receiving');
  assert.equal(bad.handle.errors.length, 2, 'errors recorded per subscriber, never fatal');
});

test('clock: detach stops callbacks immediately', () => {
  const clock = okClock({ total: { n: 1, d: 1 }, fps: 4 });
  let count = 0;
  const h = clock.attach({ id: 'v', onFrame: () => { count += 1; } });
  clock.play(0);
  clock.tick(100);
  const seen = count;
  h.handle.detach();
  clock.tick(200);
  assert.equal(count, seen, 'no callbacks after detach');
  assert.equal(clock.subscriberCount(), 0);
});

test('clock: attach validates views, ids and capacity', () => {
  const clock = okClock({ total: { n: 1, d: 1 }, fps: 4, maxSubscribers: 1 });
  assert.equal(clock.attach(null).error.code, 'CLOCK_VIEW_SHAPE');
  assert.equal(clock.attach({ id: 'x' }).error.code, 'CLOCK_VIEW_NO_CALLBACKS');
  assert.equal(clock.attach({ id: 'dup', onFrame() {} }).ok, true);
  assert.equal(clock.attach({ id: 'dup', onFrame() {} }).error.code, 'CLOCK_SUBSCRIBER_ID_TAKEN');
  assert.equal(clock.attach({ id: 'over', onFrame() {} }).error.code, 'CLOCK_TOO_MANY_SUBSCRIBERS');
});

test('clock: seek is refused while running and out of range', () => {
  const clock = okClock({ total: { n: 1, d: 1 }, fps: 4 });
  clock.play(0);
  assert.equal(clock.seek(1).error.code, 'CLOCK_STATE_SEEK');
  clock.stop();
  assert.equal(clock.seek(99).error.code, 'CLOCK_SEEK_RANGE');
  assert.equal(clock.seek(1).ok, true);
  assert.equal(clock.play(500).error.code, 'CLOCK_STATE_PLAY', 'cancelled is terminal');
});

test('clock: host time must be finite (no ambient clock accepted)', () => {
  const clock = okClock({ total: { n: 1, d: 1 }, fps: 4 });
  assert.equal(clock.play(NaN).error.code, 'CLOCK_HOST_TIME_INVALID');
  clock.play(0);
  assert.equal(clock.tick(Infinity).error.code, 'CLOCK_HOST_TIME_INVALID');
});

test('clock: source scan — no ambient time/randomness/timers in shared-clock.js', () => {
  const src = readFileSync(new URL('./shared-clock.js', import.meta.url), 'utf8');
  for (const banned of ['Date.now', 'performance.now', 'Math.random', 'setInterval', 'setTimeout', 'new Date']) {
    assert.ok(src.indexOf(banned) === -1, 'banned ambient API found: ' + banned);
  }
});
