/*
 * lookahead-scheduler.test.js — SIMON-GRAPHICS-004 evidence for the bounded
 * lookahead scheduler: exact rational→audio-time scheduling, half-open window
 * cursor (schedule-exactly-once), pause/resume/seek resync, tempo changes,
 * cancellation leaves ZERO active engine nodes, and deterministic traces.
 * All oracles hand-derived; the audio clock is the deterministic fake.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLookaheadScheduler } from './lookahead-scheduler.js';
import { createTempoMap, spbFromBpm } from './tempo-map.js';
import { createFakeAudioContext } from '../testing/fake-audio-context.js';

const BEATS = Array.from({ length: 17 }, (_, i) => i); // quarter notes 0..16
const stream = (beats) => (from, to) => beats
  .map((b) => ({ beat: { n: b, d: 1 }, hz: 220, duration: { n: 1, d: 4 }, gain: 0.2 }))
  .filter((note) => note.beat.n >= pairNum(from) && note.beat.n < pairNum(to));
const pairNum = (r) => r.n / r.d;

const map120 = () => createTempoMap([{ beat: { n: 0, d: 1 }, secondsPerBeat: spbFromBpm(120).value }]).map;
const map120to60 = () => createTempoMap([
  { beat: { n: 0, d: 1 }, secondsPerBeat: spbFromBpm(120).value },
  { beat: { n: 4, d: 1 }, secondsPerBeat: spbFromBpm(60).value },
]).map;

function make(opts = {}) {
  const engine = createFakeAudioContext();
  const sched = createLookaheadScheduler({
    noteStream: opts.noteStream || stream(BEATS),
    tempoMap: opts.tempoMap || map120(),
    engine,
    lookaheadSec: opts.lookaheadSec === undefined ? 0.15 : opts.lookaheadSec,
    maxNotesPerTick: opts.maxNotesPerTick,
  });
  assert.equal(sched.ok, true, JSON.stringify(sched.error || {}));
  return { sched, engine };
}

test('scheduler: options validated fail-closed', () => {
  const engine = createFakeAudioContext();
  assert.equal(createLookaheadScheduler({}).error.code, 'SCHED_NO_STREAM');
  assert.equal(createLookaheadScheduler({ noteStream: () => [] }).error.code, 'SCHED_NO_ENGINE');
  assert.equal(createLookaheadScheduler({ noteStream: () => [], engine: { scheduleNote() {}, stopAll() {} }, lookaheadSec: 0.01 }).error.code, 'SCHED_LOOKAHEAD_RANGE');
  assert.equal(createLookaheadScheduler({ noteStream: () => [], engine: { scheduleNote() {}, stopAll() {} }, lookaheadSec: 2 }).error.code, 'SCHED_LOOKAHEAD_RANGE');
  assert.equal(createLookaheadScheduler({ noteStream: () => [], engine: { scheduleNote() {}, stopAll() {} }, maxNotesPerTick: 0 }).error.code, 'SCHED_PER_TICK_RANGE');
});

test('scheduler: half-open window — notes scheduled exactly once across overlapping ticks', () => {
  const { sched, engine } = make();
  assert.equal(sched.start(10).ok, true);
  // 120 bpm => 0.15 s lookahead = 0.3 beats: window [0, 0.3) => beat 0 only
  const t1 = sched.tick(10);
  assert.equal(t1.ok, true);
  assert.equal(t1.scheduled, 1);
  assert.deepEqual(t1.from, { n: 0, d: 1 });
  assert.deepEqual(t1.to, { n: 3, d: 10 });
  assert.equal(sched.tick(10).scheduled, 0, 'same instant: empty window, nothing re-scheduled');
  const t3 = sched.tick(11); // window [0.3, 2.3) => beats 1, 2
  assert.equal(t3.scheduled, 2);
  assert.deepEqual(engine.scheduled.map((n) => n.atBeat.n), [0, 1, 2], 'each note exactly once');
});

test('scheduler: exact rational→audio times (float error at the boundary is ~1e-9)', () => {
  const { sched, engine } = make();
  sched.start(10);
  sched.tick(10);
  sched.tick(13); // schedule everything up to beat 6.3
  const expected = [10, 10.5, 11, 11.5, 12, 12.5, 13]; // beats 0..6 at 0.5 s/beat from t=10
  for (let i = 0; i < expected.length; i++) {
    assert.ok(Math.abs(engine.scheduled[i].atSeconds - expected[i]) < 1e-9,
      'note ' + i + ': ' + engine.scheduled[i].atSeconds + ' vs ' + expected[i]);
  }
});

test('scheduler: pause freezes musical position; resume re-anchors on the audio clock', () => {
  const { sched, engine } = make();
  sched.start(10);
  sched.tick(10);
  const p = sched.pause(11); // 1 s elapsed = 2 beats at 120 bpm
  assert.equal(p.ok, true);
  assert.deepEqual(p.beat, { n: 2, d: 1 });
  assert.equal(engine.activeCount(), 0, 'pause cancels all scheduled-future sound');
  assert.equal(sched.tick(11).ok, false, 'no ticking while paused');
  assert.equal(sched.resume(20).ok, true); // 9 s of audio time do NOT advance the music
  const t = sched.tick(20);
  assert.equal(t.scheduled, 1, 'cursor is at beat 2; the beat-2 note resumes on the new anchor');
  assert.ok(Math.abs(engine.scheduled[engine.scheduled.length - 1].atSeconds - 20) < 1e-9);
  const t2 = sched.tick(20.6); // window [2.3, 3.5) => beat 3 at when 20 + 0.5
  assert.equal(t2.scheduled, 1);
  assert.ok(Math.abs(engine.scheduled[engine.scheduled.length - 1].atSeconds - 20.5) < 1e-9);
});

test('scheduler: seek cancels future sound and resyncs at the target beat', () => {
  const { sched, engine } = make();
  sched.start(10);
  sched.tick(13);
  const s = sched.seek({ n: 8, d: 1 }, 40);
  assert.equal(s.ok, true);
  assert.equal(engine.activeCount(), 0);
  const t = sched.tick(40); // window [8, 8.3) => beat 8 at when 40 exactly
  assert.equal(t.scheduled, 1);
  assert.ok(Math.abs(engine.scheduled[engine.scheduled.length - 1].atSeconds - 40) < 1e-9);
});

test('scheduler: tempo change is data — position preserved, future rescheduled on the new map', () => {
  const { sched, engine } = make();
  sched.start(10);
  sched.tick(10);
  // 2 s elapsed at 120 bpm => musical position beat 4 exactly
  const r = sched.setTempoMap(map120to60(), 12);
  assert.equal(r.ok, true);
  assert.deepEqual(r.beat, { n: 4, d: 1 });
  assert.equal(engine.activeCount(), 0, 'old scheduled-future sound cancelled');
  const t = sched.tick(12); // 60 bpm: 0.15 s = 0.15 beats => window [4, 4.15) => beat 4
  assert.equal(t.scheduled, 1);
  assert.ok(Math.abs(engine.scheduled[engine.scheduled.length - 1].atSeconds - 12) < 1e-9);
  sched.tick(12.6); // window [4.15, 4.75): none
  sched.tick(13); // window [4.75, 5.15) => beat 5 at when 12 + 1 = 13
  const last = engine.scheduled[engine.scheduled.length - 1];
  assert.equal(last.atBeat.n, 5);
  assert.ok(Math.abs(last.atSeconds - 13) < 1e-9, 'new tempo: 1 s/beat after the change');
});

test('scheduler: stop leaves ZERO active engine nodes and is restartable', () => {
  const { sched, engine } = make();
  sched.start(10);
  sched.tick(13);
  assert.ok(engine.activeCount() > 0);
  const s = sched.stop();
  assert.equal(s.state, 'stopped');
  assert.equal(engine.activeCount(), 0, 'zero leaked nodes after stop()');
  assert.equal(sched.tick(14).ok, false);
  assert.equal(sched.start(50).ok, true, 'new session may begin');
  const t = sched.tick(50);
  assert.equal(t.scheduled, 1);
  assert.equal(engine.scheduled[engine.scheduled.length - 1].atSeconds, 50);
});

test('scheduler: deterministic traces — identical inputs give identical schedule output', () => {
  const run = () => {
    const { sched, engine } = make();
    sched.start(10);
    for (const ms of [10, 10.1, 10.2, 11, 11.3, 12, 13]) sched.tick(ms);
    return engine.scheduled.map((n) => [n.atBeat.n, n.atSeconds, n.hz]);
  };
  assert.deepEqual(run(), run(), 'byte-identical schedule traces');
});

test('scheduler: dense window refused before scheduling (fail-closed, cursor unmoved)', () => {
  const dense = (from, to) => Array.from({ length: 5 }, (_, i) => ({
    beat: { n: Math.floor(pairNum(from)) + i, d: 1 }, hz: 220, duration: { n: 1, d: 4 },
  }));
  const { sched, engine } = make({ noteStream: dense, maxNotesPerTick: 3 });
  sched.start(10);
  const t = sched.tick(10);
  assert.equal(t.error.code, 'SCHED_WINDOW_TOO_DENSE');
  assert.equal(engine.scheduled.length, 0, 'nothing scheduled on refusal');
  assert.equal(sched.tick(10).error.code, 'SCHED_WINDOW_TOO_DENSE', 'cursor unmoved: same refusal, no duplicates');
});

test('scheduler: a bad note refuses the WHOLE window (no partial, no double-schedule)', () => {
  const bad = (from, to) => {
    const notes = stream(BEATS)(from, to);
    if (notes.length > 0) notes.push({ beat: { n: 3, d: 1 }, hz: -1, duration: { n: 1, d: 4 } });
    return notes;
  };
  const { sched, engine } = make({ noteStream: bad });
  sched.start(10);
  const t = sched.tick(13); // window would contain beats 0..3 + the bad note
  assert.equal(t.error.code, 'SCHED_NOTE_HZ');
  assert.equal(engine.scheduled.length, 0, 'fail-closed: not even the good notes were scheduled');
});

test('scheduler: stream failures and shape errors are structured refusals', () => {
  const throwing = make({ noteStream: () => { throw new Error('boom'); } });
  throwing.sched.start(10);
  assert.ok(throwing.sched.tick(10).error.code.indexOf('SCHED_STREAM_ERROR') === 0);
  const wrongShape = make({ noteStream: () => 'not-an-array' });
  wrongShape.sched.start(10);
  assert.equal(wrongShape.sched.tick(10).error.code, 'SCHED_STREAM_SHAPE');
  const badPair = make({ noteStream: () => [{ beat: { n: 1, d: 0 }, hz: 220, duration: { n: 1, d: 4 } }] });
  badPair.sched.start(10);
  assert.equal(badPair.sched.tick(10).error.code, 'SCHED_NOTE_TIME_SHAPE');
});

test('scheduler: state machine refuses invalid transitions and clocks', () => {
  const { sched } = make();
  assert.equal(sched.tick(10).error.code, 'SCHED_STATE_TICK');
  assert.equal(sched.pause(10).error.code, 'SCHED_STATE_PAUSE');
  assert.equal(sched.resume(10).error.code, 'SCHED_STATE_RESUME');
  assert.equal(sched.seek({ n: 1, d: 1 }, 10).error.code, 'SCHED_STATE_SEEK');
  assert.equal(sched.start(NaN).error.code, 'SCHED_CLOCK_INVALID');
  sched.start(10);
  assert.equal(sched.start(11).error.code, 'SCHED_ALREADY_ACTIVE');
  assert.equal(sched.tick(9).error.code, 'SCHED_CLOCK_INVALID', 'audio clock never runs backwards');
});
