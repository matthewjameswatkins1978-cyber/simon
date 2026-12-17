/*
 * audio-gate.test.js — SIMON-GRAPHICS-003 evidence for audio opt-in:
 * no engine before a trusted gesture, bounded scheduling, clean teardown.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAudioGate } from './audio-gate.js';
import { createSharedClock } from './shared-clock.js';

function makeSpy() {
  const engines = [];
  return {
    engines,
    createEngine() {
      const e = {
        notes: [],
        stopped: 0,
        disposed: 0,
        scheduleNote(n) { this.notes.push(n); },
        stopAll() { this.stopped += 1; },
        dispose() { this.disposed += 1; },
      };
      engines.push(e);
      return e;
    },
  };
}

const TRUSTED = { isTrusted: true };
const FAKE = { isTrusted: false };

test('audio: starts muted with NO engine in existence', () => {
  const spy = makeSpy();
  const gate = createAudioGate({ createEngine: spy.createEngine });
  assert.equal(gate.state(), 'muted');
  assert.equal(spy.engines.length, 0, 'factory never called before opt-in');
});

test('audio: synthetic/untrusted gestures are refused; still no engine', () => {
  const spy = makeSpy();
  const gate = createAudioGate({ createEngine: spy.createEngine });
  assert.equal(gate.enable(FAKE).error.code, 'AUDIO_GESTURE_NOT_TRUSTED');
  assert.equal(gate.enable(null).error.code, 'AUDIO_GESTURE_NOT_TRUSTED');
  assert.equal(gate.enable({}).error.code, 'AUDIO_GESTURE_NOT_TRUSTED');
  assert.equal(spy.engines.length, 0);
});

test('audio: trusted gesture enables exactly once; factory called exactly once', () => {
  const spy = makeSpy();
  const gate = createAudioGate({ createEngine: spy.createEngine });
  assert.equal(gate.enable(TRUSTED).ok, true);
  assert.equal(gate.enable(TRUSTED).alreadyEnabled, true);
  assert.equal(spy.engines.length, 1);
  assert.equal(gate.factoryCalls(), 1);
});

test('audio: malformed engine refused and gate stays muted (honest accounting)', () => {
  const spy = makeSpy();
  const gate = createAudioGate({ createEngine: () => ({ nope: true }) });
  assert.equal(gate.enable(TRUSTED).error.code, 'AUDIO_ENGINE_SHAPE');
  assert.equal(gate.state(), 'muted');
  assert.equal(gate.factoryCalls(), 1, 'the factory WAS called; the count does not lie');
});

test('audio: nothing is scheduled while muted, even with a clock running', () => {
  const spy = makeSpy();
  const gate = createAudioGate({ createEngine: spy.createEngine });
  const clock = createSharedClock({ total: { n: 1, d: 1 }, fps: 4 }).clock;
  const mapperCalls = { n: 0 };
  gate.attachClock(clock, () => { mapperCalls.n += 1; return [{ hz: 440, duration: { n: 1, d: 8 }, gain: 0.2 }]; });
  clock.play(0);
  clock.tick(100);
  clock.tick(200);
  assert.equal(spy.engines.length, 0);
  assert.equal(mapperCalls.n, 0, 'note mapper not consulted while muted');
});

test('audio: opted-in scheduling is bounded per tick and per session', () => {
  const spy = makeSpy();
  const gate = createAudioGate({ createEngine: spy.createEngine, maxNotes: 3, maxNotesPerTick: 2 });
  gate.enable(TRUSTED);
  const clock = createSharedClock({ total: { n: 1, d: 1 }, fps: 4 }).clock;
  gate.attachClock(clock, () => [
    { hz: 440, duration: { n: 1, d: 8 }, gain: 0.2 },
    { hz: 220, duration: { n: 1, d: 8 }, gain: 0.2 },
    { hz: 110, duration: { n: 1, d: 8 }, gain: 0.2 },
  ]);
  clock.play(0);
  clock.tick(100);
  assert.equal(spy.engines[0].notes.length, 2, 'per-tick cap');
  clock.tick(200);
  assert.equal(spy.engines[0].notes.length, 3, 'per-session budget');
  clock.tick(300);
  assert.equal(spy.engines[0].notes.length, 3, 'budget is a hard bound');
});

test('audio: invalid note data refused; mapper errors isolated', () => {
  const spy = makeSpy();
  const gate = createAudioGate({ createEngine: spy.createEngine });
  gate.enable(TRUSTED);
  const clock = createSharedClock({ total: { n: 1, d: 1 }, fps: 4 }).clock;
  let calls = 0;
  gate.attachClock(clock, () => {
    calls += 1;
    if (calls === 1) throw new Error('mapper boom');
    return [{ hz: -5, duration: { n: 1, d: 8 }, gain: 0.2 }, { hz: 440, duration: { n: 1, d: 8 }, gain: 0.2 }];
  });
  clock.play(0);
  clock.tick(100); // mapper throws: dropped, no crash
  clock.tick(200); // bad hz refused, good note scheduled
  assert.equal(spy.engines[0].notes.length, 1);
});

test('audio: clock cancellation stops all sound', () => {
  const spy = makeSpy();
  const gate = createAudioGate({ createEngine: spy.createEngine });
  gate.enable(TRUSTED);
  const clock = createSharedClock({ total: { n: 1, d: 1 }, fps: 4 }).clock;
  gate.attachClock(clock, () => [{ hz: 440, duration: { n: 1, d: 8 }, gain: 0.2 }]);
  clock.play(0);
  clock.tick(100);
  clock.stop();
  assert.ok(spy.engines[0].stopped >= 1, 'stopAll on cancel');
});

test('audio: disable disposes the engine and returns to muted; re-enable works', () => {
  const spy = makeSpy();
  const gate = createAudioGate({ createEngine: spy.createEngine });
  gate.enable(TRUSTED);
  assert.equal(gate.disable().ok, true);
  assert.equal(spy.engines[0].disposed, 1);
  assert.equal(gate.state(), 'muted');
  gate.enable(TRUSTED);
  assert.equal(spy.engines.length, 2);
});

test('audio: attach validation and dispose are clean', () => {
  const spy = makeSpy();
  const gate = createAudioGate({ createEngine: spy.createEngine });
  const clock = createSharedClock({ total: { n: 1, d: 1 }, fps: 4 }).clock;
  assert.equal(gate.attachClock(null, () => []).error.code, 'AUDIO_CLOCK_SHAPE');
  assert.equal(gate.attachClock(clock, null).error.code, 'AUDIO_MAPPER_SHAPE');
  gate.attachClock(clock, () => []);
  assert.equal(gate.attachClock(clock, () => []).error.code, 'AUDIO_ALREADY_ATTACHED');
  gate.enable(TRUSTED);
  assert.equal(gate.dispose().ok, true);
  assert.equal(gate.dispose().alreadyDisposed, true);
  assert.equal(gate.enable(TRUSTED).error.code, 'AUDIO_DISPOSED');
  assert.equal(clock.subscriberCount(), 0);
});

test('audio: createAudioGate validates options', () => {
  assert.equal(createAudioGate({}).error.code, 'AUDIO_NO_FACTORY');
  const spy = makeSpy();
  assert.equal(createAudioGate({ createEngine: spy.createEngine, maxNotes: 0 }).error.code, 'AUDIO_MAX_NOTES');
  assert.equal(createAudioGate({ createEngine: spy.createEngine, maxNotesPerTick: 0 }).error.code, 'AUDIO_MAX_PER_TICK');
});
