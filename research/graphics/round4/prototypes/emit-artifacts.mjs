/*
 * emit-artifacts.mjs — SIMON-GRAPHICS-004 deterministic evidence generator.
 *
 * Writes (no ambient clock, no randomness — byte-stable across runs):
 *   round4/evidence/lookahead-trace.json — the exact schedule trace of a
 *     scripted session (start, overlapping ticks, tempo change at beat 4,
 *     seek, stop) against the deterministic fake audio clock; run twice in
 *     one process and compared for byte-equality (deterministic restart).
 *   round4/evidence/tempo-oracle.json — hand-derived tempo oracles diffed
 *     against the library output (zero differences expected).
 *
 * Usage: node research/graphics/round4/prototypes/emit-artifacts.mjs
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createTempoMap, spbFromBpm } from './lib/tempo-map.js';
import { createLookaheadScheduler } from './lib/lookahead-scheduler.js';
import { createFakeAudioContext } from './testing/fake-audio-context.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, '..', 'evidence'); // round4/evidence
fs.mkdirSync(outDir, { recursive: true });
const sha = (s) => createHash('sha256').update(s).digest('hex');
const write = (name, content) => {
  fs.writeFileSync(path.join(outDir, name), content, 'utf8');
  console.log(name + '  sha256:' + sha(content).slice(0, 16) + '…');
};

// ---------- 1. deterministic lookahead schedule trace ----------
const mapA = createTempoMap([{ beat: { n: 0, d: 1 }, secondsPerBeat: spbFromBpm(120).value }]).map;
const mapB = createTempoMap([
  { beat: { n: 0, d: 1 }, secondsPerBeat: spbFromBpm(120).value },
  { beat: { n: 4, d: 1 }, secondsPerBeat: spbFromBpm(60).value },
]).map;

const noteStream = (from, to) => {
  const notes = [];
  for (let b = Math.ceil(from.n / from.d); b < to.n / to.d; b++) {
    notes.push({ beat: { n: b, d: 1 }, hz: 220 + (b % 8) * 20, duration: { n: 1, d: 4 }, gain: 0.2 });
  }
  return notes;
};

function scriptedRun() {
  const engine = createFakeAudioContext({ startAt: 10 });
  const sched = createLookaheadScheduler({ noteStream, tempoMap: mapA, engine, lookaheadSec: 0.15 });
  const events = [];
  const snap = (label, r) => events.push({
    label,
    state: sched.state(),
    scheduled: r && r.ok ? r.scheduled : null,
    error: r && r.error ? r.error.code : null,
  });
  snap('start', sched.start(10));
  snap('tick(10)', sched.tick(10));
  snap('tick(10) again', sched.tick(10)); // overlapping tick: no re-schedule
  snap('tick(11)', sched.tick(11));
  snap('tempo-change@12', sched.setTempoMap(mapB, 12));
  snap('tick(12)', sched.tick(12));
  snap('tick(13)', sched.tick(13));
  snap('seek(6)@20', sched.seek({ n: 6, d: 1 }, 20));
  snap('tick(20)', sched.tick(20));
  snap('stop', sched.stop());
  return {
    events,
    schedule: engine.scheduled.map((n) => ({
      beat: n.atBeat.n + '/' + n.atBeat.d,
      atSeconds: n.atSeconds,
      durationSeconds: n.durationSeconds,
      hz: n.hz,
    })),
  };
}

const runA = scriptedRun();
const runB = scriptedRun();
write('lookahead-trace.json', JSON.stringify({
  script: 'start@10 · tick(10)×2 · tick(11) · tempo 120→60 @12 · tick(12) · tick(13) · seek(6)@20 · tick(20) · stop',
  deterministicRestart: JSON.stringify(runA) === JSON.stringify(runB),
  runA,
  runB,
}, null, 2) + '\n');

// ---------- 2. hand-derived tempo oracles vs the library ----------
const oracles = [
  { map: '120bpm', beat: { n: 4, d: 1 }, expectSeconds: { n: 2, d: 1 } },
  { map: '120bpm', beat: { n: 3, d: 1 }, expectSeconds: { n: 3, d: 2 } },
  { map: '120→60@4', beat: { n: 4, d: 1 }, expectSeconds: { n: 2, d: 1 } },
  { map: '120→60@4', beat: { n: 5, d: 1 }, expectSeconds: { n: 3, d: 1 } },
  { map: '120→60@4', beat: { n: 8, d: 1 }, expectSeconds: { n: 6, d: 1 } },
  { map: '120→60@4', beat: { n: 12, d: 1 }, expectSeconds: { n: 10, d: 1 } },
];
const maps = { '120bpm': mapA, '120→60@4': mapB };
const diffs = oracles.map((o) => {
  const got = maps[o.map].beatToSeconds(o.beat).value;
  return {
    case: o.map + ' @ beat ' + o.beat.n + '/' + o.beat.d,
    expected: o.expectSeconds,
    got,
    match: got.n === o.expectSeconds.n && got.d === o.expectSeconds.d,
  };
});
write('tempo-oracle.json', JSON.stringify({
  source: 'hand-derived from tempo definitions (see tempo-map.test.js)',
  differences: diffs.filter((d) => !d.match).length,
  cases: diffs,
}, null, 2) + '\n');

console.log('all artifacts byte-stable (fake clock, fixed script).');
