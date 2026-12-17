/*
 * av-sync.test.js — SIMON-GRAPHICS-004 evidence for the audio-master visual
 * bridge and the clock-drift estimator. Oracles hand-derived.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAvSync, estimateDrift } from './av-sync.js';
import { createTempoMap, spbFromBpm } from './tempo-map.js';

const map120to60 = () => createTempoMap([
  { beat: { n: 0, d: 1 }, secondsPerBeat: spbFromBpm(120).value },
  { beat: { n: 4, d: 1 }, secondsPerBeat: spbFromBpm(60).value },
]).map;

function okAv() {
  const res = createAvSync({ tempoMap: map120to60(), fps: 12, totalBeats: { n: 9, d: 4 } });
  assert.equal(res.ok, true, JSON.stringify(res.error || {}));
  return res;
}

test('av-sync: construction validates map/fps/total', () => {
  assert.equal(createAvSync({}).error.code, 'AV_NO_TEMPO_MAP');
  assert.equal(createAvSync({ tempoMap: map120to60(), fps: 0 }).error.code, 'AV_FPS_INVALID');
  assert.equal(createAvSync({ tempoMap: map120to60(), totalBeats: { n: 0, d: 1 } }).error.code, 'AV_TOTAL_RANGE');
});

test('av-sync: finite frame plan matches the shared-clock convention', () => {
  const av = okAv();
  assert.equal(av.frameCount, 28, 'ceil(9/4 * 12) + 1 — identical arithmetic to shared-clock.js');
});

test('av-sync: audio clock -> beat oracle across a tempo change (hand-derived)', () => {
  const av = okAv();
  assert.equal(av.setAnchor({ n: 0, d: 1 }, 50).ok, true);
  // 120 bpm until beat 4 (=map 2 s), then 60 bpm
  assert.deepEqual(av.beatAtAudio(52).value, { n: 4, d: 1 });
  assert.deepEqual(av.beatAtAudio(53).value, { n: 5, d: 1 });
  assert.deepEqual(av.beatAtAudio(56).value, { n: 8, d: 1 });
  assert.deepEqual(av.beatAtAudio(50.25).value, { n: 1, d: 2 }, 'half a beat at 120 bpm');
});

test('av-sync: frames from the audio master are finite and shared-clock shaped', () => {
  const av = okAv();
  av.setAnchor({ n: 0, d: 1 }, 50);
  const f1 = av.frameAtAudio(51); // beat 2 => frame 24? no: beat 2 at fps 12 => index 24
  assert.equal(f1.ok, true);
  assert.equal(f1.frame.frameIndex, 24);
  assert.deepEqual(f1.frame.t, { n: 2, d: 1 });
  const end = av.frameAtAudio(200);
  assert.equal(end.finished, true);
  assert.deepEqual(end.frame.t, { n: 9, d: 4 }, 'terminal frame is the exact total');
});

test('av-sync: independent subscribers over one master, isolated errors, detach', () => {
  const av = okAv();
  av.setAnchor({ n: 0, d: 1 }, 50);
  const seenA = [], seenB = [];
  const a = av.attach({ id: 'a', onFrame: (f) => seenA.push(f.frameIndex) });
  const b = av.attach({ id: 'b', onFrame: (f) => seenB.push(f.frameIndex) });
  const bad = av.attach({ id: 'bad', onFrame: () => { throw new Error('view boom'); } });
  assert.equal(av.attach({ id: 'a', onFrame() {} }).error.code, 'AV_VIEW_ID_TAKEN');
  av.frameAtAudio(51);
  av.frameAtAudio(51.5);
  assert.deepEqual(seenA, seenB, 'both views see identical frames');
  assert.equal(bad.handle.errors.length, 2, 'view errors isolated and recorded');
  b.handle.detach();
  av.frameAtAudio(52);
  assert.equal(seenA.length, 3);
  assert.equal(seenB.length, 2, 'detached view gets nothing');
  a.handle.detach();
  bad.handle.detach();
  assert.equal(av.subscriberCount(), 0);
});

test('drift: zero-drift samples recover ~0 ppm and the true offset', () => {
  const samples = Array.from({ length: 11 }, (_, i) => ({ hostMs: i * 100, audioSec: 0.25 + i * 0.1 }));
  const res = estimateDrift(samples);
  assert.equal(res.ok, true);
  assert.ok(Math.abs(res.drift.ppm) < 1e-6, 'ppm ~ 0 (got ' + res.drift.ppm + ')');
  assert.ok(Math.abs(res.drift.offsetMs + 250) < 1e-6, 'offset -250 ms (got ' + res.drift.offsetMs + ')');
  assert.ok(res.drift.maxResidualMs < 1e-9);
});

test('drift: +100 ppm synthetic audio-clock drift is recovered', () => {
  // audioSec = 0.0010001 * hostMs — the audio clock runs 100 ppm fast
  const clean = Array.from({ length: 21 }, (_, i) => ({ hostMs: i * 500, audioSec: i * 500 * 0.0010001 }));
  const res = estimateDrift(clean);
  assert.equal(res.ok, true);
  assert.ok(Math.abs(res.drift.ppm - 100) < 1e-6, 'recovered 100 ppm (got ' + res.drift.ppm + ')');
});

test('drift: shape/degeneracy refusals', () => {
  assert.equal(estimateDrift([]).error.code, 'DRIFT_SAMPLES');
  assert.equal(estimateDrift([{ hostMs: 1, audioSec: 1 }, { hostMs: 2, audioSec: 2 }]).error.code, 'DRIFT_SAMPLES');
  assert.equal(estimateDrift([{ hostMs: 1, audioSec: NaN }, { hostMs: 2, audioSec: 2 }, { hostMs: 3, audioSec: 3 }]).error.code, 'DRIFT_SAMPLE_SHAPE');
  assert.equal(estimateDrift([{ hostMs: 5, audioSec: 1 }, { hostMs: 5, audioSec: 2 }, { hostMs: 5, audioSec: 3 }]).error.code, 'DRIFT_DEGENERATE');
});
