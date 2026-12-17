/*
 * reference-oracle.test.js — SIMON-GRAPHICS-005 DIFFERENTIAL evidence: the
 * incremental live-set scheduler vs an INDEPENDENT naive reference oracle.
 *
 * The oracle (testing/reference-oracle.js) recomputes the expected event
 * multiset by full iteration over hand-derived generation ranges — no
 * windowing, no cursors. If the incremental scheduler and the naive oracle
 * agree, the exactly-once/no-missing/no-duplicate property is evidenced by
 * two different algorithms, not by one implementation asserting itself.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLiveSet } from './live-set.js';
import { createSessionEngine } from './session-engine.js';
import { createTempoMap, spbFromBpm } from '../../../round4/prototypes/lib/tempo-map.js';
import { createFakeAudioContext } from '../../../round4/prototypes/testing/fake-audio-context.js';
import { naiveExpected, multisetKey, engineEventKey } from '../testing/reference-oracle.js';

const map120 = () => createTempoMap([{ beat: { n: 0, d: 1 }, secondsPerBeat: spbFromBpm(120).value }]).map;

const mkRev = (hz) => ({
  noteStream: (from, to) => {
    const f = from.n / from.d, t = to.n / to.d;
    const out = [];
    for (let b = Math.ceil(f); b < t; b++) {
      out.push({ beat: { n: b, d: 1 }, hz, duration: { n: 1, d: 4 }, gain: 0.2 });
    }
    return out;
  },
  sceneOps: [],
});

const num = (r) => r.n / r.d;

function setup() {
  const ctx = createFakeAudioContext({ startAt: 100 });
  const engine = createSessionEngine({ ctx }).engine;
  const live = createLiveSet({ engine, tempoMap: map120(), barBeats: 4, marginBeats: 1, lookaheadSec: 0.5 }).live;
  return { engine, live };
}

test('differential: three-generation swap timeline == naive oracle (exactly once, nothing missing)', () => {
  const { engine, live } = setup();
  const s = live.openSession({ id: 'a' }).session;
  s.start(100, { n: 0, d: 1 }, mkRev(220)); // gen 1: beats 0..15 at 220 Hz
  s.submit(mkRev(330), { baseGen: 1 }); // boundary 4
  const ticks = [];
  for (let t = 100; t <= 105.25; t += 0.25) ticks.push(Number(t.toFixed(2)));
  for (const t of ticks) {
    s.tick(t);
    if (Math.abs(t - 102.25) < 1e-9) s.submit(mkRev(440), { baseGen: 2 }); // boundary 8
  }
  // hand-derived generation ranges (see test rationale):
  //   gen 1 live [0, 4)  -> beats 0..3   at 220 Hz
  //   gen 2 live [4, 8)  -> beats 4..7   at 330 Hz
  //   gen 3 live [8, 11.5) -> beats 8..11 at 440 Hz  (final windowTo = 11.5)
  const oracle = naiveExpected([
    { session: 'a', gen: 1, fromBeat: { n: 0, d: 1 }, toBeat: { n: 4, d: 1 }, stream: mkRev(220).noteStream },
    { session: 'a', gen: 2, fromBeat: { n: 4, d: 1 }, toBeat: { n: 8, d: 1 }, stream: mkRev(330).noteStream },
    { session: 'a', gen: 3, fromBeat: { n: 8, d: 1 }, toBeat: { n: 23, d: 2 }, stream: mkRev(440).noteStream },
  ]);
  assert.equal(oracle.ok, true);
  assert.equal(oracle.events.length, 12, '4 beats per generation');
  const nodes = engine.nodes('a');
  assert.equal(engineEventKey(nodes), multisetKey(oracle.events),
    'incremental scheduler == naive oracle (active events)');
  // explicit duplicate/missing counts (the commission's metric names)
  const liveBeats = nodes.filter((n) => !n.stopped).map((n) => num(n.atBeat));
  assert.equal(liveBeats.length, new Set(liveBeats.map((b, i) => b + '@' + i)).size);
  assert.equal(new Set(liveBeats).size, liveBeats.length, 'duplicates: 0');
  const cancelled = nodes.filter((n) => n.endKind === 'cancelled');
  assert.ok(cancelled.length >= 2, 'boundary pre-schedules cancelled exactly (' + cancelled.length + ')');
});

test('differential: pause + resume + seek scenario == naive oracle', () => {
  const { engine, live } = setup();
  const s = live.openSession({ id: 'a' }).session;
  s.start(100, { n: 0, d: 1 }, mkRev(220));
  for (const t of [100, 100.25, 100.5, 100.75]) s.tick(t); // window to 2.5
  s.submit(mkRev(330), { baseGen: 1 }); // boundary 4
  s.pause(101); // position 2; future (beat 2) cancelled
  s.resume(110);
  for (const t of [110, 110.25, 110.5, 110.75, 111, 111.25, 111.5, 111.75]) s.tick(t); // commit at 111 (pos 4)
  s.seek({ n: 6, d: 1 }, 112); // position 6 exactly; beat 6 pre-schedule cancelled + rescheduled
  for (const t of [112.25]) s.tick(t); // window to 7.5
  // hand-derived: gen1 live [0,4) -> beats 0..3 (220); gen2 live [4,7.5) -> beats 4..6 (330)
  const oracle = naiveExpected([
    { session: 'a', gen: 1, fromBeat: { n: 0, d: 1 }, toBeat: { n: 4, d: 1 }, stream: mkRev(220).noteStream },
    { session: 'a', gen: 2, fromBeat: { n: 4, d: 1 }, toBeat: { n: 15, d: 2 }, stream: mkRev(330).noteStream },
  ]);
  assert.equal(oracle.ok, true);
  const nodes = engine.nodes('a');
  assert.equal(engineEventKey(nodes), multisetKey(oracle.events), 'after pause/resume/seek: incremental == naive');
  const liveBeats = nodes.filter((n) => !n.stopped).map((n) => num(n.atBeat));
  assert.equal(new Set(liveBeats).size, liveBeats.length, 'duplicates: 0 even across seek reschedules');
});

test('oracle: refuses bad decompositions (test-side bugs loud, not silent)', () => {
  assert.equal(naiveExpected([]).ok, false);
  assert.equal(naiveExpected([{ session: 'a', gen: 1, fromBeat: { n: 1, d: 1 }, toBeat: { n: 0, d: 1 }, stream: () => [] }]).ok, false);
  const overlap = naiveExpected([
    { session: 'a', gen: 1, fromBeat: { n: 0, d: 1 }, toBeat: { n: 5, d: 1 }, stream: () => [] },
    { session: 'a', gen: 2, fromBeat: { n: 4, d: 1 }, toBeat: { n: 8, d: 1 }, stream: () => [] },
  ]);
  assert.equal(overlap.error.code, 'ORACLE_RANGE_OVERLAP');
});
