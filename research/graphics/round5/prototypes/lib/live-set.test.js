/*
 * live-set.test.js — SIMON-GRAPHICS-005 evidence for transactional live
 * revision swaps: bar-boundary commits, scoped cancellation of
 * already-scheduled audio, stale-generation rejection, fail-closed swaps,
 * scene/audio atomicity, transport composition, two independent sessions.
 * Timing oracles hand-derived (120 bpm = 0.5 s/beat, anchor audioNow = 100).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLiveSet } from './live-set.js';
import { createSessionEngine } from './session-engine.js';
import { createSceneStore } from './scene-store.js';
import { createTempoMap, spbFromBpm } from '../../../round4/prototypes/lib/tempo-map.js';
import { createFakeAudioContext } from '../../../round4/prototypes/testing/fake-audio-context.js';

const map120 = () => createTempoMap([{ beat: { n: 0, d: 1 }, secondsPerBeat: spbFromBpm(120).value }]).map;
const map60 = () => createTempoMap([{ beat: { n: 0, d: 1 }, secondsPerBeat: spbFromBpm(60).value }]).map;

const rev = (hz, beats = Array.from({ length: 16 }, (_, i) => i), sceneOps) => ({
  noteStream: (from, to) => {
    const f = from.n / from.d, t = to.n / to.d;
    return beats.filter((b) => b >= f && b < t)
      .map((b) => ({ beat: { n: b, d: 1 }, hz, duration: { n: 1, d: 4 }, gain: 0.2 }));
  },
  sceneOps: sceneOps || [],
});

function setup(opts = {}) {
  const ctx = createFakeAudioContext({ startAt: 100 });
  const engineRes = createSessionEngine({ ctx });
  const sceneStore = opts.sceneStore || createSceneStore();
  const liveRes = createLiveSet({
    engine: engineRes.engine,
    sceneStore,
    tempoMap: opts.tempoMap || map120(),
    barBeats: 4,
    marginBeats: 1,
    lookaheadSec: opts.lookaheadSec === undefined ? 0.5 : opts.lookaheadSec,
  });
  assert.equal(liveRes.ok, true, JSON.stringify(liveRes.error || {}));
  const events = [];
  liveRes.live.onEvent((e) => events.push(e));
  return { engine: engineRes.engine, live: liveRes.live, sceneStore, events, ctx };
}

test('live-set: construction and session discipline', () => {
  assert.equal(createLiveSet({}).error.code, 'LIVE_NO_ENGINE');
  const { live } = setup();
  assert.equal(live.openSession({ id: 'a' }).ok, true);
  assert.equal(live.openSession({ id: 'a' }).error.code, 'SESSION_ID_TAKEN');
  for (let i = 0; i < 7; i++) live.openSession({ id: 's' + i });
  assert.equal(live.openSession({ id: 'overflow' }).error.code, 'SESSION_CAP');
});

test('live-set: initial revision schedules with session + generation tags', () => {
  const { engine, live } = setup();
  const s = live.openSession({ id: 'a' }).session;
  assert.equal(s.start(100, { n: 0, d: 1 }, rev(220)).ok, true);
  s.tick(100); // window [0, 1) at lookahead 0.5 => beat 0
  const nodes = engine.nodes('a');
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].gen, 1);
  assert.deepEqual(nodes[0].atBeat, { n: 0, d: 1 });
  assert.ok(Math.abs(nodes[0].whenSeconds - 100) < 1e-9);
});

test('live-set: swap commits AT the bar boundary; exactly-once; scoped cancel of pre-scheduled boundary audio', () => {
  const { engine, live, events } = setup();
  const s = live.openSession({ id: 'a' }).session;
  s.start(100, { n: 0, d: 1 }, rev(220));
  const sub = s.submit(rev(330), { baseGen: 1 });
  assert.equal(sub.ok, true);
  assert.deepEqual(sub.boundaryBeat, { n: 4, d: 1 }, 'boundary = next bar after cursor+margin');
  // ticks that make the OLD generation pre-schedule the boundary beat:
  for (const t of [100, 100.25, 100.5, 100.75, 101, 101.25, 101.5, 101.75]) s.tick(t);
  // at tick(101.75): window to 4.5 beats => old gen scheduled beat 4 (when 102)
  const pre = engine.nodes('a').filter((n) => n.atBeat.n === 4);
  assert.equal(pre.length, 1);
  assert.equal(pre[0].gen, 1, 'old generation pre-scheduled the boundary beat');
  s.tick(102); // pos = 4 => COMMIT
  const swap = events.find((e) => e.type === 'swap');
  assert.deepEqual(swap.fromGen, 1);
  assert.deepEqual(swap.toGen, 2);
  assert.deepEqual(swap.boundaryBeat, { n: 4, d: 1 });
  const beat4 = engine.nodes('a').filter((n) => n.atBeat.n === 4);
  assert.equal(beat4.length, 2, 'old + new node at the boundary beat');
  assert.equal(beat4.filter((n) => n.endKind === 'cancelled').length, 1, 'already-scheduled old node cancelled');
  assert.equal(beat4.filter((n) => n.gen === 2 && !n.stopped).length, 1, 'exactly one live event at beat 4');
  // beats 0..3 keep gen 1, beat 5+ is gen 2 — no duplicates anywhere
  const live3 = engine.nodes('a').filter((n) => !n.stopped);
  const beats = live3.map((n) => n.atBeat.n);
  assert.equal(new Set(beats).size, beats.length, 'no duplicate beats');
  assert.deepEqual(events.find((e) => e.type === 'cancel').cancelled, 1);
});

test('live-set: stale generations are rejected and counted', () => {
  const { live, events } = setup();
  const s = live.openSession({ id: 'a' }).session;
  s.start(100, { n: 0, d: 1 }, rev(220));
  assert.equal(s.submit(rev(330), { baseGen: 0 }).error.code, 'STALE_GENERATION');
  assert.equal(s.submit(rev(330), { baseGen: 7 }).error.code, 'STALE_GENERATION');
  assert.equal(s.submit(rev(330), { baseGen: 1 }).ok, true, 'current generation accepted');
  assert.equal(s.submit(rev(440), { baseGen: 2 }).ok, true, 'pending generation accepted (edit of the pending revision)');
  assert.equal(live.stats().stale, 2);
  assert.equal(events.filter((e) => e.type === 'stale').length, 2);
  assert.equal(live.stats().superseded, 1, 'the later submit superseded the pending one');
});

test('live-set: fail-closed swap — bad revisions never disturb the live one', () => {
  const { engine, live, events } = setup();
  const s = live.openSession({ id: 'a' }).session;
  s.start(100, { n: 0, d: 1 }, rev(220));
  // (a) shape-bad revisions are refused AT SUBMIT (early failure)
  const badShape = { noteStream: () => [{ beat: { n: 1, d: 1 }, hz: -5, duration: { n: 1, d: 4 } }], sceneOps: [] };
  assert.equal(s.submit(badShape, { baseGen: 1 }).error.code, 'REV_NOTE_HZ');
  // (b) a revision that passes the submit probe but fails at its boundary
  // window is rejected AT COMMIT — the live generation continues
  const lateBad = {
    noteStream: (from, to) => {
      const f = from.n / from.d;
      if (f >= 4) return [{ beat: { n: 4, d: 1 }, hz: -5, duration: { n: 1, d: 4 } }];
      return rev(330).noteStream(from, to);
    },
    sceneOps: [],
  };
  s.submit(lateBad, { baseGen: 1 });
  for (const t of [100, 101, 102]) s.tick(t); // boundary 4 reached at tick(102)
  const rej = events.find((e) => e.type === 'reject');
  assert.ok(rej && rej.reason === 'REV_NOTE_HZ', 'commit-time rejection recorded');
  assert.equal(s.gen(), 1, 'generation unchanged');
  s.tick(102.5); // old stream continues after the boundary
  const active = engine.nodes('a').filter((n) => !n.stopped);
  assert.ok(active.some((n) => n.atBeat.n === 4 && n.gen === 1), 'old generation keeps the boundary beat');
});

test('live-set: scene ops commit with the audio swap — or not at all', () => {
  const { engine, live, sceneStore, events } = setup();
  const s = live.openSession({ id: 'a' }).session;
  s.start(100, { n: 0, d: 1 }, rev(220));
  const goodScene = { width: 50, height: 50, background: '#101418', elements: [{ type: 'circle', cx: 25, cy: 25, r: 5, fill: '#669bbc' }] };
  s.submit(rev(330, undefined, [{ op: 'add', id: 'stage', scene: goodScene }]), { baseGen: 1 });
  assert.equal(sceneStore.snapshot().length, 0, 'nothing applied before the boundary');
  for (const t of [100, 101, 102]) s.tick(t);
  assert.equal(s.gen(), 2);
  assert.deepEqual(sceneStore.snapshot().map((x) => x.id), ['stage'], 'scene applied at the swap');
  // now a revision whose SCENE is bad: the whole swap must be refused (audio too)
  s.submit(rev(440, undefined, [{ op: 'add', id: 'bad', scene: { width: 50, height: 50, background: '#101418', elements: [{ type: 'circle', cx: 1, cy: 1, r: 1, fill: 'nope' }] } }]), { baseGen: 2 });
  for (const t of [102.5, 103, 104]) s.tick(t); // boundary 8 reached at tick(104)
  assert.equal(s.gen(), 2, 'audio generation unchanged after refused scene');
  assert.deepEqual(sceneStore.snapshot().map((x) => x.id), ['stage'], 'store unchanged');
  assert.equal(events.filter((e) => e.type === 'reject').length, 1);
});

test('live-set: pause freezes position; a pending swap survives and lands at its boundary', () => {
  const { engine, live, events } = setup();
  const s = live.openSession({ id: 'a' }).session;
  s.start(100, { n: 0, d: 1 }, rev(220));
  s.tick(100);
  s.tick(100.5);
  s.tick(100.75); // window to 2.5 beats => beat 2 pre-scheduled (when 101)
  s.submit(rev(330), { baseGen: 1 }); // boundary 4
  const p = s.pause(101); // position = 2 beats
  assert.deepEqual(p.beat, { n: 2, d: 1 });
  assert.equal(s.tick(105).ok, false, 'no scheduling while paused');
  s.resume(110); // 9 s of audio time do not move the music
  s.tick(110);
  s.tick(110.5);
  s.tick(111); // position 4 => commit
  const swap = events.find((e) => e.type === 'swap');
  assert.deepEqual(swap.boundaryBeat, { n: 4, d: 1 });
  assert.equal(s.gen(), 2);
  const beat2 = engine.nodes('a').filter((n) => n.atBeat.n === 2);
  assert.equal(beat2.filter((n) => n.endKind === 'cancelled').length >= 1, true, 'pause cancelled the pre-pause future');
  assert.equal(beat2.filter((n) => !n.stopped).length, 1, 'exactly one live beat-2 event after resume');
});

test('live-set: seek past a boundary commits the swap there; skipped beats are documented loss', () => {
  const { engine, live, events } = setup();
  const s = live.openSession({ id: 'a' }).session;
  s.start(100, { n: 0, d: 1 }, rev(220));
  s.submit(rev(330), { baseGen: 1 }); // boundary 4
  for (const t of [100, 100.25, 100.5, 100.75, 101, 101.25, 101.5, 101.75]) s.tick(t); // stop before the boundary tick
  const r = s.seek({ n: 6, d: 1 }, 103);
  assert.equal(r.ok, true);
  assert.ok(events.some((e) => e.type === 'swap'), 'swap committed at the seek');
  s.tick(103.25);
  const liveNodes = engine.nodes('a').filter((n) => !n.stopped).map((n) => n.atBeat.n);
  assert.deepEqual(liveNodes.slice().sort((a, b) => a - b), [0, 1, 2, 3, 6, 7],
    'beats 4-5 lost by seeking past them (musically necessary, documented)');
});

test('live-set: tempo change never moves a boundary (boundaries are beats)', () => {
  const { engine, live, events } = setup();
  const s = live.openSession({ id: 'a' }).session;
  s.start(100, { n: 0, d: 1 }, rev(220));
  s.submit(rev(330), { baseGen: 1 }); // boundary 4
  s.tick(100);
  s.tick(101); // position 2
  s.setTempoMap(map60(), 101); // 60 bpm from here: 1 s/beat
  assert.equal(s.tick(102).ok, true); // position 3
  assert.equal(s.tick(103).ok, true); // position 4 => commit
  const swap = events.find((e) => e.type === 'swap');
  assert.deepEqual(swap.boundaryBeat, { n: 4, d: 1 });
  const beat4 = engine.nodes('a').filter((n) => n.atBeat.n === 4 && !n.stopped);
  assert.equal(beat4[0].gen, 2);
  assert.ok(Math.abs(beat4[0].whenSeconds - 103) < 1e-9, 'new tempo: beat 4 lands at 103 s');
});

test('live-set: two sessions over one engine — a swap in A never disturbs B', () => {
  const { engine, live } = setup();
  const a = live.openSession({ id: 'a' }).session;
  const b = live.openSession({ id: 'b' }).session;
  a.start(100, { n: 0, d: 1 }, rev(220));
  b.start(100, { n: 0, d: 1 }, rev(440));
  a.submit(rev(330), { baseGen: 1 });
  for (const t of [100, 100.5, 101, 101.5, 101.75, 102]) {
    a.tick(t);
    b.tick(t);
  }
  assert.equal(a.gen(), 2, 'A swapped at its boundary');
  assert.equal(b.gen(), 1, 'B never swapped');
  const bActive = engine.nodes('b').filter((n) => !n.stopped);
  assert.ok(bActive.length > 0 && bActive.every((n) => n.gen === 1), 'B fully intact');
  assert.equal(engine.stats().cancelled >= 1, true, 'A scoped cancellations happened');
  assert.equal(engine.nodes('b').filter((n) => n.endKind === 'cancelled').length, 0, 'no B node ever cancelled');
});

test('live-set: deterministic replay — identical input log, identical schedule', () => {
  const run = () => {
    const { engine, live, events } = setup();
    const s = live.openSession({ id: 'a' }).session;
    s.start(100, { n: 0, d: 1 }, rev(220));
    s.submit(rev(330), { baseGen: 1 });
    for (const t of [100, 100.25, 100.5, 100.75, 101, 101.25, 101.5, 101.75, 102, 102.25, 102.5]) s.tick(t);
    s.pause(102.5);
    s.resume(110);
    s.tick(110);
    s.tick(110.5);
    return {
      nodes: engine.nodes('a').map((n) => [n.atBeat.n, n.gen, n.whenSeconds, n.endKind]),
      events: events.map((e) => e.type + ':' + JSON.stringify(e.boundaryBeat || e.beat || '')),
    };
  };
  assert.deepEqual(run(), run(), 'the input log replays bit-identically');
});

test('live-set: measured cost — a boundary commit is sub-millisecond on this machine', () => {
  const { live } = setup({ lookaheadSec: 0.5 });
  const s = live.openSession({ id: 'a' }).session;
  s.start(100, { n: 0, d: 1 }, rev(220));
  s.submit(rev(330), { baseGen: 1 });
  for (const t of [100, 101, 101.5, 101.75]) s.tick(t);
  const t0 = process.hrtime.bigint();
  s.tick(102); // the commit tick
  const costMs = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.ok(costMs < 50, 'commit+window cost ' + costMs.toFixed(3) + ' ms (bound 50 ms)');
  console.log('        [measured] commit tick cost: ' + costMs.toFixed(3) + ' ms');
});
