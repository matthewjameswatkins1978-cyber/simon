/*
 * tempo-map.test.js — SIMON-GRAPHICS-004 evidence for exact musical time.
 * Oracles derived BY HAND from the tempo definitions, not from the library.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTempoMap, spbFromBpm } from './tempo-map.js';

const ok = (res) => {
  assert.equal(res.ok, true, JSON.stringify(res.error || {}));
  return res;
};

test('tempo: bpm helper is exact (60/bpm as a normalised rational)', () => {
  assert.deepEqual(spbFromBpm(120).value, { n: 1, d: 2 });
  assert.deepEqual(spbFromBpm(60).value, { n: 1, d: 1 });
  assert.deepEqual(spbFromBpm(180).value, { n: 1, d: 3 });
  assert.equal(spbFromBpm(0).error.code, 'BPM_INVALID');
  assert.equal(spbFromBpm(12.5).error.code, 'BPM_INVALID');
});

test('tempo: construction validation is fail-closed', () => {
  assert.equal(createTempoMap([]).error.code, 'TEMPO_ANCHORS_EMPTY');
  assert.equal(createTempoMap(Array.from({ length: 33 }, () => ({ beat: { n: 0, d: 1 }, secondsPerBeat: { n: 1, d: 2 } }))).error.code, 'TEMPO_TOO_MANY_ANCHORS');
  assert.equal(createTempoMap([{ beat: { n: 1, d: 1 }, secondsPerBeat: { n: 1, d: 2 } }]).error.code, 'TEMPO_FIRST_ANCHOR_NOT_ZERO');
  assert.equal(createTempoMap([
    { beat: { n: 0, d: 1 }, secondsPerBeat: { n: 1, d: 2 } },
    { beat: { n: 4, d: 1 }, secondsPerBeat: { n: 1, d: 1 } },
    { beat: { n: 4, d: 1 }, secondsPerBeat: { n: 1, d: 1 } },
  ]).error.code, 'TEMPO_BEATS_NOT_INCREASING');
  assert.equal(createTempoMap([{ beat: { n: 0, d: 1 }, secondsPerBeat: { n: 0, d: 1 } }]).error.code, 'TEMPO_SPB_NOT_POSITIVE');
  assert.equal(createTempoMap([{ beat: { n: 0, d: 0 }, secondsPerBeat: { n: 1, d: 2 } }]).error.code, 'TEMPO_ANCHOR_INVALID');
});

test('tempo: single segment 120 bpm — hand oracle (beat b maps to b/2 seconds)', () => {
  const map = ok(createTempoMap([{ beat: { n: 0, d: 1 }, secondsPerBeat: { n: 1, d: 2 } }])).map;
  assert.deepEqual(ok(map.beatToSeconds({ n: 0, d: 1 })).value, { n: 0, d: 1 });
  assert.deepEqual(ok(map.beatToSeconds({ n: 1, d: 1 })).value, { n: 1, d: 2 });
  assert.deepEqual(ok(map.beatToSeconds({ n: 4, d: 1 })).value, { n: 2, d: 1 });
  assert.deepEqual(ok(map.secondsToBeat({ n: 2, d: 1 })).value, { n: 4, d: 1 });
});

test('tempo: tempo change at beat 4 — hand oracle (120→60 bpm)', () => {
  // beats 0..4 at 120 bpm (0.5 s/beat) => 2 s; beats 4..∞ at 60 bpm (1 s/beat)
  const map = ok(createTempoMap([
    { beat: { n: 0, d: 1 }, secondsPerBeat: spbFromBpm(120).value },
    { beat: { n: 4, d: 1 }, secondsPerBeat: spbFromBpm(60).value },
  ])).map;
  assert.deepEqual(ok(map.beatToSeconds({ n: 4, d: 1 })).value, { n: 2, d: 1 }, 'continuous at the anchor');
  assert.deepEqual(ok(map.beatToSeconds({ n: 5, d: 1 })).value, { n: 3, d: 1 });
  assert.deepEqual(ok(map.beatToSeconds({ n: 8, d: 1 })).value, { n: 6, d: 1 });
  assert.deepEqual(ok(map.beatToSeconds({ n: 12, d: 1 })).value, { n: 10, d: 1 }, 'extrapolates at the last tempo');
  assert.deepEqual(ok(map.secondsToBeat({ n: 2, d: 1 })).value, { n: 4, d: 1 });
  assert.deepEqual(ok(map.secondsToBeat({ n: 3, d: 1 })).value, { n: 5, d: 1 });
  assert.deepEqual(ok(map.secondsToBeat({ n: 6, d: 1 })).value, { n: 8, d: 1 });
  assert.deepEqual(ok(map.secondsToBeat({ n: 10, d: 1 })).value, { n: 12, d: 1 });
});

test('tempo: round trip is EXACT across segments (beat -> seconds -> beat)', () => {
  const map = ok(createTempoMap([
    { beat: { n: 0, d: 1 }, secondsPerBeat: spbFromBpm(120).value },
    { beat: { n: 4, d: 1 }, secondsPerBeat: spbFromBpm(60).value },
    { beat: { n: 8, d: 1 }, secondsPerBeat: spbFromBpm(90).value },
  ])).map;
  for (const b of [{ n: 0, d: 1 }, { n: 3, d: 1 }, { n: 7, d: 2 }, { n: 4, d: 1 }, { n: 9, d: 1 }, { n: 22, d: 3 }]) {
    const sec = ok(map.beatToSeconds(b)).value;
    assert.deepEqual(ok(map.secondsToBeat(sec)).value, b, 'round trip exact at ' + JSON.stringify(b));
  }
});

test('tempo: thirds are exact (180 bpm: three beats = 1 second, no float drift)', () => {
  const map = ok(createTempoMap([{ beat: { n: 0, d: 1 }, secondsPerBeat: spbFromBpm(180).value }])).map;
  assert.deepEqual(ok(map.beatToSeconds({ n: 3, d: 1 })).value, { n: 1, d: 1 }, '1/3+1/3+1/3 = 1 exactly');
  assert.deepEqual(ok(map.beatToSeconds({ n: 1, d: 3 })).value, { n: 1, d: 9 });
});

test('tempo: refusals — negative beats/seconds, bad pairs, loud overflow', () => {
  const map = ok(createTempoMap([{ beat: { n: 0, d: 1 }, secondsPerBeat: { n: 1, d: 2 } }])).map;
  assert.equal(map.beatToSeconds({ n: -1, d: 1 }).error.code, 'BEAT_NEGATIVE');
  assert.equal(map.secondsToBeat({ n: -1, d: 2 }).error.code, 'SECONDS_NEGATIVE');
  assert.equal(map.beatToSeconds({ n: 1, d: 0 }).error.code, 'BEAT_INVALID');
  assert.equal(map.secondsToBeat('x').error.code, 'SECONDS_INVALID');
  // overflow: huge beat × large tempo -> loud refusal, never a wrong number
  const fast = ok(createTempoMap([{ beat: { n: 0, d: 1 }, secondsPerBeat: { n: 100000, d: 1 } }])).map;
  assert.equal(fast.beatToSeconds({ n: Number.MAX_SAFE_INTEGER, d: 1 }).error.code, 'RATIONAL_OVERFLOW');
});
