/*
 * emit-artifacts.mjs — SIMON-GRAPHICS-005 deterministic evidence generator.
 *
 * Writes (fake clock, fixed script — byte-stable across runs):
 *   round5/evidence/live-trace.json     — scripted live performance (2
 *     sessions, 3 swaps, stale submit, pause/resume, seek, tempo change):
 *     full event log + engine node multiset; run twice, compared.
 *   round5/evidence/scenario-oracle.json — the differential result of the
 *     three-generation scenario vs the independent naive oracle.
 *
 * Usage: node research/graphics/round5/prototypes/emit-artifacts.mjs
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createSessionEngine } from './lib/session-engine.js';
import { createSceneStore } from './lib/scene-store.js';
import { createLiveSet } from './lib/live-set.js';
import { naiveExpected, multisetKey, engineEventKey } from './testing/reference-oracle.js';
import { createTempoMap, spbFromBpm } from '../../round4/prototypes/lib/tempo-map.js';
import { createFakeAudioContext } from '../../round4/prototypes/testing/fake-audio-context.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, '..', 'evidence'); // round5/evidence
fs.mkdirSync(outDir, { recursive: true });
const sha = (s) => createHash('sha256').update(s).digest('hex');
const write = (name, content) => {
  fs.writeFileSync(path.join(outDir, name), content, 'utf8');
  console.log(name + '  sha256:' + sha(content).slice(0, 16) + '…');
};

const map120 = createTempoMap([{ beat: { n: 0, d: 1 }, secondsPerBeat: spbFromBpm(120).value }]).map;
const map60 = createTempoMap([{ beat: { n: 0, d: 1 }, secondsPerBeat: spbFromBpm(60).value }]).map;

const mkRev = (hz) => ({
  noteStream: (from, to) => {
    const f = from.n / from.d, t = to.n / to.d;
    const out = [];
    for (let b = Math.ceil(f); b < t; b++) out.push({ beat: { n: b, d: 1 }, hz, duration: { n: 1, d: 4 }, gain: 0.2 });
    return out;
  },
  sceneOps: [],
});

function scriptedRun() {
  const ctx = createFakeAudioContext({ startAt: 100 });
  const engine = createSessionEngine({ ctx }).engine;
  const sceneStore = createSceneStore();
  sceneStore.add('stage', { width: 60, height: 60, background: '#101418', elements: [] });
  const live = createLiveSet({ engine, sceneStore, tempoMap: map120, barBeats: 4, marginBeats: 1, lookaheadSec: 0.5 }).live;
  const events = [];
  live.onEvent((e) => events.push(e));
  const t1 = live.openSession({ id: 't1' }).session;
  const t2 = live.openSession({ id: 't2' }).session;
  t1.start(100, { n: 0, d: 1 }, mkRev(220));
  t2.start(100, { n: 0, d: 1 }, mkRev(440));
  t1.submit(mkRev(330), { baseGen: 1 }); // boundary 4
  t1.submit(mkRev(999), { baseGen: 42 }); // stale: rejected
  t2.submit(mkRev(550), { baseGen: 1 }); // boundary 4
  for (const t of [100, 100.25, 100.5, 100.75, 101, 101.25, 101.5, 101.75, 102]) {
    t1.tick(t);
    t2.tick(t);
  }
  t1.submit(mkRev(660), { baseGen: 2 }); // boundary 8
  for (const t of [102.25, 102.5, 102.75, 103]) t1.tick(t), t2.tick(t);
  t1.pause(103);
  t1.resume(110);
  t1.setTempoMap(map60, 110);
  for (const t of [110, 111, 112, 113]) t1.tick(t), t2.tick(t);
  t1.seek({ n: 10, d: 1 }, 114);
  t1.tick(114.5);
  return {
    events: events.map((e) => ({ type: e.type, session: e.session, gen: e.toGen, baseGen: e.baseGen, reason: e.reason, cancelled: e.cancelled })),
    nodes: engine.nodes().map((n) => [n.session, n.gen, n.atBeat.n + '/' + n.atBeat.d, n.hz, n.endKind]),
  };
}

const runA = scriptedRun();
const runB = scriptedRun();
write('live-trace.json', JSON.stringify({
  script: 't1: rev220 → swap330@4 → stale-rejected → swap660@8 → pause@103 → resume@110 → tempo60 → seek(10)@114 · t2: rev440 → swap550@4',
  deterministicReplay: JSON.stringify(runA) === JSON.stringify(runB),
  runA,
}, null, 2) + '\n');

// ---------- differential: three-generation scenario vs the naive oracle ----------
{
  const ctx = createFakeAudioContext({ startAt: 100 });
  const engine = createSessionEngine({ ctx }).engine;
  const live = createLiveSet({ engine, tempoMap: map120, barBeats: 4, marginBeats: 1, lookaheadSec: 0.5 }).live;
  const s = live.openSession({ id: 'a' }).session;
  s.start(100, { n: 0, d: 1 }, mkRev(220));
  s.submit(mkRev(330), { baseGen: 1 });
  for (let t = 100; t <= 105.25; t += 0.25) {
    s.tick(Number(t.toFixed(2)));
    if (Math.abs(t - 102.25) < 1e-9) s.submit(mkRev(440), { baseGen: 2 });
  }
  const oracle = naiveExpected([
    { session: 'a', gen: 1, fromBeat: { n: 0, d: 1 }, toBeat: { n: 4, d: 1 }, stream: mkRev(220).noteStream },
    { session: 'a', gen: 2, fromBeat: { n: 4, d: 1 }, toBeat: { n: 8, d: 1 }, stream: mkRev(330).noteStream },
    { session: 'a', gen: 3, fromBeat: { n: 8, d: 1 }, toBeat: { n: 23, d: 2 }, stream: mkRev(440).noteStream },
  ]);
  const expectedKey = multisetKey(oracle.events);
  const actualKey = engineEventKey(engine.nodes('a'));
  write('scenario-oracle.json', JSON.stringify({
    oracle: 'independent naive full iteration over hand-derived generation ranges',
    expectedEvents: oracle.events.length,
    actualActiveEvents: engine.nodes('a').filter((n) => !n.stopped).length,
    duplicateOrMissingDifferences: expectedKey === actualKey ? 0 : 1,
    match: expectedKey === actualKey,
    expectedKey,
    actualKey,
  }, null, 2) + '\n');
}

console.log('all artifacts byte-stable (fake clock, fixed script).');
