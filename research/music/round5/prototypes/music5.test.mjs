import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runDogfood, sourceStats, PRELUDE_PATH, EXAMPLES_DIR } from './dogfood.mjs';
import * as O from './native_oracle.mjs';

const sutRoot = process.env.SIMON_MUSIC5_SUT_ROOT ?? 'F:/Projects/simon';
const hasSut = fs.existsSync(path.join(sutRoot, 'dist', 'src', 'core', 'index.js'));
let cached = null;
async function getRun() {
  if (!hasSut) return null;
  if (!cached) cached = await runDogfood({ sutRoot, writeArtifacts: false });
  return cached;
}
const skipNoSut = hasSut ? false : `SUT dist not built at ${sutRoot} (set SIMON_MUSIC5_SUT_ROOT)`;

test('native SUT probe: direct check/plan succeeds for vocabulary and all three pieces', { skip: skipNoSut }, async () => {
  const run = await getRun();
  assert.ok(run.sut.head === null || /^[0-9a-f]{40}$/.test(run.sut.head));
  assert.equal(run.sut.distChecks.hasPatternArrange, true);
  assert.equal(run.sut.distChecks.hasPatternChord, true);
  assert.equal(run.sut.distChecks.hasMusicScaleChord, true);
  assert.equal(run.sut.distChecks.hasMusicVoiceLead, true);
  assert.equal(run.selftest.checkedStatus, 'valid');
  assert.equal(run.selftest.planOk, true);
  for (const p of run.pieces) {
    assert.equal(p.checkedStatus, 'valid', p.id);
    assert.equal(p.planOk, true, p.id);
    assert.equal(p.error, null, p.id);
    assert.ok(p.metrics.fuelUsed < p.metrics.fuelLimit, `${p.id} fuel within limit`);
    assert.ok(p.metrics.allocationsUsed < p.metrics.allocationsLimit, `${p.id} alloc within limit`);
    assert.ok(p.metrics.maxCallDepthReached <= 32, `${p.id} depth within limit`);
    assert.equal(p.metrics.actionCount, 0, `${p.id} has no host actions`);
    assert.equal(p.actions, 0);
  }
});

test('native vocabulary selftest matches independent oracle exactly within float tolerance', { skip: skipNoSut }, async () => {
  const run = await getRun();
  assert.deepEqual(run.selftest.oracleDiffs, []);
  assert.equal(run.selftest.deterministic, true);
  const st = run.selftest.state;
  assert.deepEqual(st.chord4, [0, 4, 7, 11]);
  assert.deepEqual(st.nearest, [57, 0, 0, 0]);
  assert.deepEqual(st.vl_oct, { cost: 10, steps: [57, 60, 64] });
  assert.deepEqual(st.vl_bound, { cost: 10, steps: [57, 60, 64] });
  assert.deepEqual(st.vl_19, { cost: 16, steps: [-5, 0, 6] });
  assert.deepEqual(st.vl_plain, { cost: 154, steps: [9, 12, 16] });
  assert.deepEqual(st.diatonic, [2, 5, 9]);
  assert.deepEqual(st.grid_steps, [60, 64, 67]);
  assert.deepEqual(st.grid_onsets, [{ n: 0, d: 1 }, { n: 1, d: 4 }, { n: 1, d: 2 }]);
  assert.ok(Math.abs(st.accent[0] - 1) < 1e-12);
  assert.ok(Math.abs(st.accent[1] - 0.8 * (1 + 0.25 * (0.5 / 6.5))) < 1e-12);
});

test('piece 1 Metric Survey: oracle match, exact timing, presentation and session parity', { skip: skipNoSut }, async () => {
  const run = await getRun();
  const p = run.pieces[0];
  assert.equal(p.id, 'piece_01_metric_survey');
  assert.deepEqual(p.oracleDiffs, []);
  assert.equal(p.deterministic, true);
  assert.equal(p.trackCount, 4);
  assert.equal(p.eventCount, 18);
  assert.deepEqual(p.trackSummary.map((t) => [t.name, t.instrument, t.tuning, t.events]), [
    ['lead', 'sawtooth', '12-edo', 6],
    ['bass', 'triangle', '12-edo', 4],
    ['alto', 'square', '12-edo', 4],
    ['soprano', 'sine', '12-edo', 4],
  ]);
  assert.equal(p.presentation.auto.role, 'musical_pattern');
  assert.equal(p.presentation.auto.valid, true);
  assert.equal(p.presentation.auto.textFallback, '[musical_pattern tempo=104 tuning=12-edo tracks=4]');
  assert.equal(p.presentation.explicitWithConsoleGrants.renderPermitted, false);
  assert.match(p.presentation.explicitWithConsoleGrants.refusalReason ?? '', /music\.tone/);
  assert.equal(p.presentation.explicitWithExhibitGrants.renderPermitted, true);
  assert.equal(p.session.restoreStatus, 'ok');
  assert.equal(p.session.planStatus, 'ok');
  assert.equal(p.session.planMatchesDirectState, true);
  assert.equal(p.session.effectsAdded, 0);
});

test('piece 2 Pulse Grid: four-track score and oracle match including rest events', { skip: skipNoSut }, async () => {
  const run = await getRun();
  const p = run.pieces[1];
  assert.equal(p.id, 'piece_02_pulse_grid');
  assert.deepEqual(p.oracleDiffs, []);
  assert.equal(p.deterministic, true);
  assert.equal(p.trackCount, 4);
  assert.equal(p.eventCount, 44);
  assert.deepEqual(p.trackSummary.map((t) => [t.name, t.instrument, t.events]), [
    ['lead', 'square', 8],
    ['bass', 'triangle', 4],
    ['arp', 'sawtooth', 16],
    ['perc', 'noise', 16],
  ]);
  assert.equal(p.presentation.auto.valid, true);
  assert.equal(p.presentation.auto.textFallback, '[musical_pattern tempo=128 tuning=12-edo tracks=4]');
  assert.equal(p.session.planMatchesDirectState, true);
});

test('piece 3 Nineteen Bells: explicit 19-EDO score, no 12-EDO fallback', { skip: skipNoSut }, async () => {
  const run = await getRun();
  const p = run.pieces[2];
  assert.equal(p.id, 'piece_03_nineteen_bells');
  assert.deepEqual(p.oracleDiffs, []);
  assert.equal(p.deterministic, true);
  assert.equal(p.trackCount, 4);
  assert.equal(p.eventCount, 20);
  assert.ok(p.trackSummary.every((t) => t.tuning === '19-edo'));
  assert.equal(p.presentation.auto.valid, true);
  assert.equal(p.presentation.auto.textFallback, '[musical_pattern tempo=76 tuning=19-edo tracks=4]');
  const expected = O.expectedPiece3();
  assert.equal(expected.tuning, '19-edo');
  assert.ok(expected.tracks.some((t) => t.events.some((e) => e.value.kind === 'note' && e.value.step > 19)));
  assert.equal(p.session.planMatchesDirectState, true);
});

test('transactional native authoring: restore/plan/replace/stale/invalid/undo/redo/export direct SUT', { skip: skipNoSut }, async () => {
  const run = await getRun();
  const ed = run.editDogfood;
  assert.equal(ed.openStatus, 'ok');
  assert.equal(ed.restoreStatus, 'ok');
  assert.equal(ed.planA.status, 'ok');
  assert.equal(ed.planA.tempo, 104);
  assert.equal(ed.planA.effectsAdded, 0);
  assert.equal(ed.replace.status, 'ok');
  assert.equal(ed.replace.committed, true);
  assert.equal(ed.planB.status, 'ok');
  assert.equal(ed.planB.tempo, 112);
  assert.equal(ed.stale.status, 'stale_revision');
  assert.equal(ed.stale.code, 'STALE_REVISION');
  assert.equal(ed.invalid.status, 'validation_error');
  assert.ok(ed.invalid.diagnostics >= 1);
  assert.equal(ed.invalidKeptRevision, true);
  assert.equal(ed.undo.status, 'ok');
  assert.equal(ed.planC.tempo, 104);
  assert.equal(ed.redo.status, 'ok');
  assert.equal(ed.planD.tempo, 112);
  assert.deepEqual(ed.tempoValues, [104, 112, 104, 112]);
  assert.equal(ed.export.planOk, true);
  assert.equal(ed.export.tempo, 112);
  assert.equal(ed.export.stateMatchesRedisPlan, true);
  assert.ok(ed.export.exportedBytes < 32768);
  assert.match(ed.export.exportedSha256, /^[0-9a-f]{64}$/);
});

test('negative SUT probes return explicit bounded errors (no silent clamping)', { skip: skipNoSut }, async () => {
  const run = await getRun();
  const byId = Object.fromEntries(run.negativeResults.map((n) => [n.id, n]));
  for (const n of run.negativeResults) {
    assert.equal(n.checkedStatus, 'valid', `${n.id} type-checks before runtime bound check`);
    assert.equal(n.planOk, false, `${n.id} refuses at plan`);
  }
  assert.equal(byId.inexact_metric_ticks.errorCode, 'INEXACT_TICK_CONVERSION');
  assert.equal(byId.infeasible_bounded_register.errorCode, 'INVALID_RANGE');
  assert.equal(byId.too_many_tracks.errorCode, 'INVALID_ARGUMENT');
  assert.match(byId.too_many_tracks.errorMessage ?? '', /1\.\.4 tracks/);
  assert.equal(byId.chord_velocity_out_of_range.errorCode, 'INVALID_ARGUMENT');
  assert.match(byId.chord_velocity_out_of_range.errorMessage ?? '', /velocity must be in \[0, 1\]/);
});

test('native sources are bounded, session-portable and pure (no top-level let/host effects)', { skip: skipNoSut }, async () => {
  const run = await getRun();
  const prelude = fs.readFileSync(PRELUDE_PATH, 'utf8');
  assert.equal(prelude, prelude.trimEnd() + '\n');
  assert.equal(/^let\s/m.test(prelude), false, 'prelude has no top-level let (SessionManager drops top-level let with handlers)');
  assert.equal(/console\.|music\.tone|anim\.|gfx\.|node:|eval\s*\(/.test(prelude), false, 'prelude has no host capability or node/eval calls');
  assert.ok(run.sourceStats.prelude.bytes < 12000);
  assert.ok(run.sourceStats.preludeDefs.total <= 128);
  assert.ok(run.sourceStats.preludeDefs.types > 0 && run.sourceStats.preludeDefs.fns > 0);
  for (const p of run.pieces) {
    const text = fs.readFileSync(path.join(EXAMPLES_DIR, p.file), 'utf8');
    assert.equal(/^let\s/m.test(text), false, `${p.id} no top-level let`);
    assert.ok(sourceStats(text).bytes < 4096, `${p.id} source compact`);
    assert.ok(p.assembledBytes < 12000, `${p.id} assembled bytes bounded`);
    assert.ok(p.session.defsCount <= 128, `${p.id} definitions bounded`);
  }
});

test('production demo baselines and resource envelopes compared (read-only)', { skip: skipNoSut }, async () => {
  const run = await getRun();
  const [d2, d3] = run.baselineModes;
  assert.equal(d2.file, 'demo_02_first_sounds.simon');
  assert.equal(d2.planOk, true);
  assert.equal(d2.metrics.fuelUsed, 422);
  assert.equal(d2.metrics.allocationsUsed, 124);
  assert.equal(d2.trackCount, 2);
  assert.equal(d2.eventCount, 6);
  assert.equal(d3.file, 'demo_03_four_voices.simon');
  assert.equal(d3.planOk, true);
  assert.equal(d3.metrics.fuelUsed, 1800);
  assert.equal(d3.metrics.allocationsUsed, 527);
  assert.equal(d3.trackCount, 4);
  assert.equal(d3.eventCount, 24);
  // Dogfood pieces remain well inside default budgets despite richer vocabulary.
  const expected = [
    ['piece_01_metric_survey', 6384, 606, 5, 18],
    ['piece_02_pulse_grid', 9524, 1165, 5, 44],
    ['piece_03_nineteen_bells', 7300, 651, 5, 20],
  ];
  for (let i = 0; i < expected.length; i++) {
    const [id, fuel, alloc, depth, events] = expected[i];
    const p = run.pieces[i];
    assert.equal(p.id, id);
    assert.equal(p.metrics.fuelUsed, fuel);
    assert.equal(p.metrics.allocationsUsed, alloc);
    assert.equal(p.metrics.maxCallDepthReached, depth);
    assert.equal(p.eventCount, events);
    assert.ok(p.metrics.fuelUsed <= 0.2 * p.metrics.fuelLimit);
    assert.ok(p.metrics.allocationsUsed <= 0.12 * p.metrics.allocationsLimit);
  }
});

test('independent oracle sanity: known vectors and piece reconstruction structure', () => {
  const st = O.expectedSelftest();
  assert.deepEqual(st.chord4, [0, 4, 7, 11]);
  assert.deepEqual(st.nearest, [57, 0, 0, 0]);
  assert.deepEqual(st.vl_oct, { cost: 10, steps: [57, 60, 64] });
  assert.deepEqual(st.vl_19, { cost: 16, steps: [-5, 0, 6] });
  assert.deepEqual(st.vl_plain, { cost: 154, steps: [9, 12, 16] });
  assert.deepEqual(st.diatonic, [2, 5, 9]);
  assert.deepEqual(st.grid_onsets, [{ n: 0, d: 1 }, { n: 1, d: 4 }, { n: 1, d: 2 }]);
  const p1 = O.expectedPiece1();
  assert.equal(p1.tempo, 104);
  assert.equal(p1.tracks.length, 4);
  assert.equal(p1.tracks[0].events.length, 6);
  assert.deepEqual(p1.tracks[0].events[0].onset, { n: 0, d: 1 });
  assert.deepEqual(p1.tracks[0].events[0].duration, { n: 3, d: 8 }); // 1/2 * 3/4 exact
  const p2 = O.expectedPiece2();
  assert.equal(p2.tracks[3].events.length, 16);
  assert.equal(p2.tracks[3].events.filter((e) => e.value.kind === 'rest').length, 5);
  assert.equal(p2.tracks[3].events.filter((e) => e.value.kind === 'note').length, 11);
  const p3 = O.expectedPiece3();
  assert.equal(p3.tuning, '19-edo');
  assert.deepEqual(p3.tracks[0].events.map((e) => e.value.step), [19, 25, 30, 27, 14, 19, 25, 22]);
  assert.deepEqual(p3.tracks[1].events.map((e) => e.value.step), [0, -5, -11, -8]);
  assert.deepEqual(O.compareScores(p1, O.expectedPiece1()), []);
  assert.deepEqual(O.compareScores(p2, O.expectedPiece2()), []);
  assert.deepEqual(O.compareScores(p3, O.expectedPiece3()), []);
});
