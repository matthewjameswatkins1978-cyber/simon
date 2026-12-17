/*
 * session-engine.test.js — SIMON-GRAPHICS-005 evidence for the shared engine:
 * independent sessions, SCOPED cancellation, node budgets, clean disposal.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSessionEngine } from './session-engine.js';
import { createFakeAudioContext } from '../../../round4/prototypes/testing/fake-audio-context.js';

const note = (when, hz = 220) => ({ whenSeconds: when, hz, durationSeconds: 0.25, gain: 0.2 });

test('engine: construction validates ctx and bounds', () => {
  assert.equal(createSessionEngine({}).error.code, 'ENGINE_NO_CTX');
  assert.equal(createSessionEngine({ ctx: createFakeAudioContext(), maxNodes: 0 }).error.code, 'ENGINE_MAX_NODES');
});

test('engine: notes are tagged per session and generation', () => {
  const e = createSessionEngine({ ctx: createFakeAudioContext() });
  assert.equal(e.ok, true);
  e.engine.scheduleNote(note(1), { session: 'a', gen: 1 });
  e.engine.scheduleNote(note(2), { session: 'a', gen: 2 });
  e.engine.scheduleNote(note(3), { session: 'b', gen: 1 });
  assert.equal(e.engine.activeCount(), 3);
  assert.equal(e.engine.activeCount('a'), 2);
  assert.equal(e.engine.activeCount('b'), 1);
  const aNodes = e.engine.nodes('a');
  assert.deepEqual(aNodes.map((n) => n.gen), [1, 2]);
  assert.deepEqual(aNodes[0].atBeat, null, 'atBeat carried when provided (null here)');
});

test('engine: SCOPED cancelAfter — time window × session; other sessions and sounding notes untouched', () => {
  const e = createSessionEngine({ ctx: createFakeAudioContext() });
  e.engine.scheduleNote(note(1), { session: 'a', gen: 1 }); // sounding (when < 2)
  e.engine.scheduleNote(note(3), { session: 'a', gen: 1 }); // future
  e.engine.scheduleNote(note(3), { session: 'b', gen: 1 }); // other session, future
  const res = e.engine.cancelAfter(2, { session: 'a' });
  assert.equal(res.ok, true);
  assert.equal(res.cancelled, 1, 'only a:3 cancelled');
  assert.equal(e.engine.activeCount('a'), 1, 'sounding note kept');
  assert.equal(e.engine.activeCount('b'), 1, 'other session untouched');
});

test('engine: genBelow restricts cancellation to older generations', () => {
  const e = createSessionEngine({ ctx: createFakeAudioContext() });
  e.engine.scheduleNote(note(3), { session: 'a', gen: 1 });
  e.engine.scheduleNote(note(3), { session: 'a', gen: 2 });
  const res = e.engine.cancelAfter(2, { session: 'a', genBelow: 2 });
  assert.equal(res.cancelled, 1, 'only gen 1 cancelled');
  assert.equal(e.engine.nodes('a').find((n) => n.gen === 2).stopped, false);
});

test('engine: stopSession is scoped; stopAll is global; counts are honest', () => {
  const e = createSessionEngine({ ctx: createFakeAudioContext() });
  e.engine.scheduleNote(note(3), { session: 'a', gen: 1 });
  e.engine.scheduleNote(note(3), { session: 'b', gen: 1 });
  assert.equal(e.engine.stopSession('a').stopped, 1);
  assert.equal(e.engine.activeCount('b'), 1);
  assert.equal(e.engine.stopAll().stopped, 1);
  const s = e.engine.stats();
  assert.equal(s.scheduled, 2);
  assert.equal(s.stopped, 2);
  assert.equal(s.cancelled, 0);
  assert.equal(s.active, 0);
});

test('engine: node budget is a hard bound (refused, counted, never queued)', () => {
  const e = createSessionEngine({ ctx: createFakeAudioContext(), maxNodes: 3 });
  for (let i = 0; i < 3; i++) assert.equal(e.engine.scheduleNote(note(i + 1), { session: 'a' }).ok, true);
  const res = e.engine.scheduleNote(note(9), { session: 'a' });
  assert.equal(res.error.code, 'NODE_BUDGET');
  assert.equal(e.engine.stats().refused, 1);
  assert.equal(e.engine.stats().total, 3);
});

test('engine: dispose is idempotent, silence-complete, and refuses further work', () => {
  const ctx = createFakeAudioContext();
  let disposed = 0;
  ctx.dispose = () => { disposed += 1; };
  const e = createSessionEngine({ ctx });
  e.engine.scheduleNote(note(3), { session: 'a' });
  assert.equal(e.engine.dispose().ok, true);
  assert.equal(e.engine.dispose().alreadyDisposed, true);
  assert.equal(e.engine.activeCount(), 0);
  assert.equal(e.engine.scheduleNote(note(4), { session: 'a' }).error.code, 'ENGINE_DISPOSED');
  assert.equal(e.engine.cancelAfter(0, {}).error.code, 'ENGINE_DISPOSED');
  assert.equal(disposed, 1, 'ctx disposed exactly once');
});
