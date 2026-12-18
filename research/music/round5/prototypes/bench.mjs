// SIMON-MUSIC-005 measurements on the observed production build (read-only).
// Run: node research/music/round5/prototypes/bench.mjs [--sut-root PATH]
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import {
  loadSut, runDogfood, PRELUDE_PATH, EXAMPLES_DIR, PIECES, sourceStats,
} from './dogfood.mjs';

const argRoot = process.argv.find((a) => a.startsWith('--sut-root='));
const sutRoot = argRoot ? argRoot.slice('--sut-root='.length) : (process.env.SIMON_MUSIC5_SUT_ROOT ?? 'F:/Projects/simon');
const sut = await loadSut(sutRoot);
const prelude = fs.readFileSync(PRELUDE_PATH, 'utf8');
const ctx = { manifest: sut.host.CONSOLE_MANIFEST, libraries: sut.std.ALL_STD_LIBRARIES };

function median(arr) { const s = arr.slice().sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; }
function timeIt(label, iterations, fn) {
  for (let i = 0; i < Math.min(3, iterations); i++) fn();
  const samples = [];
  for (let r = 0; r < 5; r++) {
    const t0 = performance.now();
    for (let i = 0; i < iterations; i++) fn();
    samples.push((performance.now() - t0) / iterations);
  }
  const med = median(samples);
  console.log(`${label.padEnd(52)} median ${med >= 0.01 ? med.toFixed(3) + ' ms' : (med * 1000).toFixed(1) + ' µs'}/op (${iterations} x5)`);
  return med;
}

console.log(`Node ${process.version} · ${process.platform}/${process.arch}`);
console.log(`SUT dist root=${sut.root} head=${sut.head ?? 'snapshot'} clean=${sut.statusPorcelain === ''}`);
const preludeStats = sourceStats(prelude);
console.log(`prelude bytes=${preludeStats.bytes} lines=${preludeStats.lines} sha256=${preludeStats.sha256.slice(0, 16)}…`);
console.log('');

const direct = [];
for (const cfg of PIECES) {
  const pieceText = fs.readFileSync(path.join(EXAMPLES_DIR, cfg.file), 'utf8');
  const assembled = `${prelude}\n\n${pieceText}`;
  const tCheckStart = performance.now();
  const checked = sut.core.check(assembled, ctx);
  const checkMs = performance.now() - tCheckStart;
  if (checked.status !== 'valid') throw new Error(`piece ${cfg.id} invalid`);
  const planMs = timeIt(`plan ${cfg.id}`, 30, () => sut.core.plan(checked, cfg.event, cfg.payload, null));
  const planned = sut.core.plan(checked, cfg.event, cfg.payload, null);
  if (!planned.ok) throw new Error(`piece ${cfg.id} plan failed`);
  const bytes = Buffer.byteLength(pieceText, 'utf8') + preludeStats.bytes;
  console.log(`  check=${checkMs.toFixed(3)} ms planMedian=${planMs.toFixed(3)} ms bytes(piece+prelude)=${bytes} events=${planned.state.tracks.reduce((s, t) => s + t.events.length, 0)} fuel=${planned.metrics.fuelUsed} alloc=${planned.metrics.allocationsUsed} depth=${planned.metrics.maxCallDepthReached}`);
  direct.push({ id: cfg.id, checkMs, planMs, bytes, metrics: planned.metrics, events: planned.state.tracks.reduce((s, t) => s + t.events.length, 0) });
}

// Session restore/plan/replace timing (piece_01).
const piece1 = fs.readFileSync(path.join(EXAMPLES_DIR, PIECES[0].file), 'utf8');
const defs = sut.repl.splitTopLevelDefinitions(`${prelude}\n\n${piece1}`);
console.log('');
timeIt('SessionManager open+restore (prelude+piece1)', 10, () => {
  const mgr = sut.repl.createSessionManager();
  const o = mgr.handle({ requestId: 'o', operation: 'open', arguments: { profile: 'console', withStdlib: true } });
  const r = mgr.handle({ requestId: 'r', sessionId: o.sessionId, expectedRevision: o.revision, operation: 'restore', arguments: { definitions: defs } });
  if (r.status !== 'ok') throw new Error(`restore failed ${r.status}`);
});
function setupSession() {
  const mgr = sut.repl.createSessionManager();
  const o = mgr.handle({ requestId: 'o', operation: 'open', arguments: { profile: 'console', withStdlib: true } });
  const r = mgr.handle({ requestId: 'r', sessionId: o.sessionId, expectedRevision: o.revision, operation: 'restore', arguments: { definitions: defs } });
  if (r.status !== 'ok') throw new Error('restore failed');
  return { mgr, sessionId: o.sessionId, revision: r.revision };
}
timeIt('SessionManager replace fn piece_tempo 104->112 (bare)', 10, () => {
  const s = setupSession();
  const res = s.mgr.handle({ requestId: 'rep', sessionId: s.sessionId, expectedRevision: s.revision, operation: 'replace', arguments: { source: 'fn piece_tempo() -> num = 112' } });
  if (res.status !== 'ok') throw new Error('replace failed');
});
{
  // measure bare plan on an already-open/restored session (20 distinct requestIds per sample)
  const s = setupSession();
  let counter = 0;
  timeIt('SessionManager plan execute:false piece1 (bare)', 20, () => {
    counter++;
    const p = s.mgr.handle({ requestId: `p-${counter}`, sessionId: s.sessionId, expectedRevision: s.revision, operation: 'plan', arguments: { event: 'render', payload: { tuning: '12-edo' }, execute: false } });
    if (p.status !== 'ok') throw new Error(`plan failed ${p.status}`);
  });
}

// Production demo baselines (read-only source).
console.log('');
for (const file of ['demo_02_first_sounds.simon', 'demo_03_four_voices.simon']) {
  const src = fs.readFileSync(path.join(sut.root, 'examples', file), 'utf8');
  const event = 'render';
  const payload = file.startsWith('demo_02') ? { tuning: '12-edo' } : { tempo: 120, tuning: '12-edo' };
  const checked = sut.core.check(src, ctx);
  if (checked.status !== 'valid') throw new Error(`${file} invalid`);
  const planMs = timeIt(`plan production ${file}`, 30, () => sut.core.plan(checked, event, payload, null));
  const planned = sut.core.plan(checked, event, payload, null);
  console.log(`  bytes=${Buffer.byteLength(src, 'utf8')} events=${planned.state.tracks.reduce((s, t) => s + t.events.length, 0)} fuel=${planned.metrics.fuelUsed} alloc=${planned.metrics.allocationsUsed} planMedian=${planMs.toFixed(3)} ms`);
}

// Self-test program timing.
const selftest = fs.readFileSync(path.join(EXAMPLES_DIR, 'vocabulary_selftest.simon'), 'utf8');
const checkedSelf = sut.core.check(`${prelude}\n\n${selftest}`, ctx);
if (checkedSelf.status !== 'valid') throw new Error('selftest invalid');
console.log('');
const selfMs = timeIt('plan vocabulary_selftest', 30, () => sut.core.plan(checkedSelf, 'selftest', null, null));
const selfState = sut.core.plan(checkedSelf, 'selftest', null, null);
console.log(`  planMedian=${selfMs.toFixed(3)} ms fuel=${selfState.metrics.fuelUsed} alloc=${selfState.metrics.allocationsUsed}`);

// Verify clean-vs-observed dogfood summary consistency without rewriting artifacts.
const summary = await runDogfood({ sutRoot, writeArtifacts: false });
console.log('\ndogfood summary:', JSON.stringify({
  selftestOracleDiffs: summary.selftest.oracleDiffs.length,
  pieceOracleDiffs: summary.pieces.map((p) => p.oracleDiffs.length),
  allPlanOk: summary.selftest.planOk && summary.pieces.every((p) => p.planOk),
  deterministic: summary.selftest.deterministic && summary.pieces.every((p) => p.deterministic),
  editTempoValues: summary.editDogfood.tempoValues,
  negativeCodes: summary.negativeResults.map((n) => [n.id, n.errorCode]),
}));
