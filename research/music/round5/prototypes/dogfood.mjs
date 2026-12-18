// SIMON-MUSIC-005 dogfood runner: executes the native vocabulary and pieces
// directly against the observed production build (read-only import of
// <sut-root>/dist), checks them against the independent JS oracle, exercises
// REPL transactional restore/plan/replace/stale/invalid/undo/redo/export, and
// runs negative SUT probes. No production files are written or modified.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as O from './native_oracle.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROUND_ROOT = path.resolve(here, '..');
export const REPO_ROOT = path.resolve(here, '../../../..');
export const PRELUDE_PATH = path.join(ROUND_ROOT, 'native', 'music_vocabulary.simon');
export const EXAMPLES_DIR = path.join(ROUND_ROOT, 'examples');
export const ARTIFACTS_DIR = path.join(ROUND_ROOT, 'artifacts');

export const PIECES = Object.freeze([
  {
    id: 'piece_01_metric_survey', file: 'piece_01_metric_survey.simon',
    event: 'render', payload: { tuning: '12-edo' }, expected: O.expectedPiece1,
    nominalBeats: 4,
  },
  {
    id: 'piece_02_pulse_grid', file: 'piece_02_pulse_grid.simon',
    event: 'render', payload: { tuning: '12-edo' }, expected: O.expectedPiece2,
    nominalBeats: 8,
  },
  {
    id: 'piece_03_nineteen_bells', file: 'piece_03_nineteen_bells.simon',
    event: 'render', payload: { tuning: '19-edo' }, expected: O.expectedPiece3,
    nominalBeats: 4,
  },
]);

const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const read = (p) => fs.readFileSync(p, 'utf8');
export function sourceStats(text) {
  return {
    bytes: Buffer.byteLength(text, 'utf8'),
    chars: text.length,
    lines: text.split(/\r?\n/).length,
    sha256: sha256(text),
  };
}

export async function loadSut(sutRoot = 'F:/Projects/simon') {
  const root = path.resolve(sutRoot);
  if (!fs.existsSync(path.join(root, 'dist', 'src', 'core', 'index.js'))) {
    throw new Error(`SUT dist not found at ${root}/dist; native dogfood requires built production output`);
  }
  const importDist = (rel) => import(pathToFileURL(path.join(root, 'dist', 'src', rel)).href);
  const core = await importDist('core/index.js');
  const std = await importDist('stdlib/index.js');
  const host = await importDist('host/index.js');
  const repl = await importDist('repl/index.js');
  let head = null;
  let statusPorcelain = '';
  let isGitRepo = true;
  try {
    head = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    statusPorcelain = execFileSync('git', ['-C', root, 'status', '--porcelain=v1'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    isGitRepo = false;
  }
  const distPattern = read(path.join(root, 'dist', 'src', 'stdlib', 'pattern.js'));
  const distMusic = read(path.join(root, 'dist', 'src', 'stdlib', 'music.js'));
  const distChecks = {
    hasPatternArrange: distPattern.includes('pattern.arrange'),
    hasPatternChord: distPattern.includes('pattern.chord'),
    hasMusicScaleChord: distMusic.includes('music.scale_chord'),
    hasMusicVoiceLead: distMusic.includes('music.voice_lead'),
  };
  const dirtyPaths = statusPorcelain === '' ? [] : statusPorcelain.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const distProvenance = {
    hasPrebuiltModulesJs: fs.existsSync(path.join(root, 'dist', 'src', 'core', 'modules.js')),
    coreCheckerJsSha256: sha256(read(path.join(root, 'dist', 'src', 'core', 'checker.js'))),
    patternJsSha256: sha256(distPattern),
    musicJsSha256: sha256(distMusic),
    replSessionJsSha256: sha256(read(path.join(root, 'dist', 'src', 'repl', 'session.js'))),
  };
  return { root, core, std, host, repl, head, statusPorcelain, dirtyPaths, distChecks, distProvenance, isGitRepo };
}

function checkPlan(sut, source, event, payload, state = null) {
  const checked = sut.core.check(source, { manifest: sut.host.CONSOLE_MANIFEST, libraries: sut.std.ALL_STD_LIBRARIES });
  if (checked.status !== 'valid') {
    return { checkedStatus: checked.status, diagnostics: checked.diagnostics ?? [], planOk: false };
  }
  const planned = sut.core.plan(checked, event, payload, state);
  if (!planned.ok) {
    return { checkedStatus: checked.status, planOk: false, error: planned.error, metrics: planned.metrics };
  }
  return {
    checkedStatus: checked.status,
    planOk: true,
    state: planned.state,
    actions: planned.actions,
    metrics: planned.metrics,
  };
}

function validatePresentation(sut, state) {
  const registry = sut.repl.createDefaultPresentationRegistry();
  const auto = sut.repl.resolvePresentation(state, undefined, registry);
  const consoleHost = sut.host.createConsoleHost();
  const exhibitHost = sut.host.createExhibitHost();
  const withConsoleGrants = sut.repl.resolvePresentation(state, undefined, registry, consoleHost.grants, 'musical_pattern');
  const withExhibitGrants = sut.repl.resolvePresentation(state, undefined, registry, exhibitHost.grants, 'musical_pattern');
  const summarize = (r) => ({
    role: r.role, valid: r.valid, renderPermitted: r.renderPermitted,
    mechanisms: r.mechanisms, refusalReason: r.refusalReason ?? null, textFallback: r.textFallback,
  });
  return {
    auto: summarize(auto),
    explicitWithConsoleGrants: summarize(withConsoleGrants),
    explicitWithExhibitGrants: summarize(withExhibitGrants),
    consoleGrantCapabilities: [...consoleHost.grants.allowedCapabilities].sort(),
  };
}

function exerciseSession(sut, assembled, pieceId, payload) {
  const defs = sut.repl.splitTopLevelDefinitions(assembled);
  const mgr = sut.repl.createSessionManager();
  const open = mgr.handle({ requestId: `${pieceId}-open`, requestSeq: 1, operation: 'open', arguments: { profile: 'console', withStdlib: true } });
  const restore = mgr.handle({
    requestId: `${pieceId}-restore`, sessionId: open.sessionId, expectedRevision: open.revision,
    operation: 'restore', arguments: { definitions: defs },
  });
  if (restore.status !== 'ok') {
    return { openStatus: open.status, restoreStatus: restore.status, diagnostics: restore.diagnostics ?? [] };
  }
  const plan1 = mgr.handle({
    requestId: `${pieceId}-plan1`, sessionId: open.sessionId, expectedRevision: restore.revision,
    operation: 'plan', arguments: { event: 'render', payload, state: null, execute: false },
  });
  return { mgr, sessionId: open.sessionId, openStatus: open.status, restoreStatus: restore.status, restoreRevision: restore.revision, restoreContentHash: restore.contentHash, defsCount: defs.length, plan1 };
}

function uniqueIndices(values) { return [...new Set(values)].sort((a, b) => a - b); }

export async function runDogfood(options = {}) {
  const sutRoot = options.sutRoot ?? process.env.SIMON_MUSIC5_SUT_ROOT ?? 'F:/Projects/simon';
  const writeArtifacts = options.writeArtifacts === true;
  const sut = await loadSut(sutRoot);
  const prelude = read(PRELUDE_PATH);
  const selftestSource = read(path.join(EXAMPLES_DIR, 'vocabulary_selftest.simon'));
  const selftestAssembled = `${prelude}\n\n${selftestSource}`;
  const selftestRun = checkPlan(sut, selftestAssembled, 'selftest', null, null);
  const selftestOracleDiffs = selftestRun.planOk
    ? O.compareSelftest(selftestRun.state, O.expectedSelftest())
    : ['selftest did not plan'];
  const selftestRun2 = selftestRun.planOk ? checkPlan(sut, selftestAssembled, 'selftest', null, null) : null;
  const selftestDeterministic = !!(selftestRun.planOk && selftestRun2?.planOk && JSON.stringify(selftestRun.state) === JSON.stringify(selftestRun2.state) && JSON.stringify(selftestRun.metrics) === JSON.stringify(selftestRun2.metrics));

  const pieceResults = [];
  for (const cfg of PIECES) {
    const pieceText = read(path.join(EXAMPLES_DIR, cfg.file));
    const assembled = `${prelude}\n\n${pieceText}`;
    const run = checkPlan(sut, assembled, cfg.event, cfg.payload, null);
    const diffs = run.planOk ? O.compareScores(run.state, cfg.expected()) : ['piece did not plan'];
    const run2 = run.planOk ? checkPlan(sut, assembled, cfg.event, cfg.payload, null) : null;
    const deterministic = !!(run.planOk && run2?.planOk && JSON.stringify(run.state) === JSON.stringify(run2.state) && JSON.stringify(run.metrics) === JSON.stringify(run2.metrics));
    let presentation = null;
    if (run.planOk) presentation = validatePresentation(sut, run.state);
    const eventCount = run.planOk ? run.state.tracks.reduce((sum, tr) => sum + tr.events.length, 0) : 0;
    const session = exerciseSession(sut, assembled, cfg.id, cfg.payload);
    let sessionSummary;
    if (session.restoreStatus === 'ok') {
      const plan1 = session.plan1;
      sessionSummary = {
        openStatus: session.openStatus,
        restoreStatus: session.restoreStatus,
        defsCount: session.defsCount,
        restoreRevision: session.restoreRevision,
        restoreContentHash: session.restoreContentHash,
        planStatus: plan1.status,
        planMatchesDirectState: plan1.status === 'ok' && JSON.stringify(plan1.value) === JSON.stringify(run.state),
        planMetrics: plan1.metrics,
        effectsAdded: plan1.effectsAdded ?? null,
        hostEffectStatus: plan1.hostEffectStatus ?? null,
        planRevision: plan1.revision,
      };
    } else {
      sessionSummary = session;
    }
    pieceResults.push({
      id: cfg.id, file: cfg.file, payload: cfg.payload,
      source: sourceStats(pieceText),
      assembledBytes: Buffer.byteLength(assembled, 'utf8'),
      checkedStatus: run.checkedStatus,
      planOk: run.planOk,
      error: run.error ?? null,
      oracleDiffs: diffs,
      deterministic,
      metrics: run.metrics ?? null,
      actions: run.actions?.length ?? null,
      trackCount: run.planOk ? run.state.tracks.length : null,
      eventCount,
      trackSummary: run.planOk ? run.state.tracks.map((tr) => ({ name: tr.name, instrument: tr.instrument, tuning: tr.tuning, events: tr.events.length })) : null,
      presentation,
      session: sessionSummary,
      state: run.state ?? null,
    });
  }

  // Transactional native authoring dogfood on piece_01 (direct SessionManager).
  const piece1 = pieceResults[0];
  const assembled1 = `${prelude}\n\n${read(path.join(EXAMPLES_DIR, PIECES[0].file))}`;
  let editDogfood;
  {
    const defs = sut.repl.splitTopLevelDefinitions(assembled1);
    const mgr = sut.repl.createSessionManager();
    const open = mgr.handle({ requestId: 'edit-open', requestSeq: 1, operation: 'open', arguments: { profile: 'console', withStdlib: true } });
    const restore = mgr.handle({ requestId: 'edit-restore', sessionId: open.sessionId, expectedRevision: open.revision, operation: 'restore', arguments: { definitions: defs } });
    const planA = restore.status === 'ok' ? mgr.handle({
      requestId: 'edit-plan-a', sessionId: open.sessionId, expectedRevision: restore.revision,
      operation: 'plan', arguments: { event: 'render', payload: { tuning: '12-edo' }, execute: false },
    }) : null;
    const replace = restore.status === 'ok' ? mgr.handle({
      requestId: 'edit-replace', sessionId: open.sessionId, expectedRevision: restore.revision,
      operation: 'replace', arguments: { source: 'fn piece_tempo() -> num = 112' },
    }) : null;
    const planB = replace?.status === 'ok' ? mgr.handle({
      requestId: 'edit-plan-b', sessionId: open.sessionId, expectedRevision: replace.revision,
      operation: 'plan', arguments: { event: 'render', payload: { tuning: '12-edo' }, execute: false },
    }) : null;
    const stale = replace?.status === 'ok' ? mgr.handle({
      requestId: 'edit-plan-stale', sessionId: open.sessionId, expectedRevision: restore.revision,
      operation: 'plan', arguments: { event: 'render', payload: { tuning: '12-edo' }, execute: false },
    }) : null;
    const invalid = replace?.status === 'ok' ? mgr.handle({
      requestId: 'edit-invalid', sessionId: open.sessionId, expectedRevision: replace.revision,
      operation: 'define', arguments: { source: 'fn broken( -> num = 1' },
    }) : null;
    const undo = replace?.status === 'ok' ? mgr.handle({
      requestId: 'edit-undo', sessionId: open.sessionId, expectedRevision: invalid?.revision ?? replace.revision,
      operation: 'undo',
    }) : null;
    const planC = undo?.status === 'ok' ? mgr.handle({
      requestId: 'edit-plan-c', sessionId: open.sessionId, expectedRevision: undo.revision,
      operation: 'plan', arguments: { event: 'render', payload: { tuning: '12-edo' }, execute: false },
    }) : null;
    const redo = undo?.status === 'ok' ? mgr.handle({
      requestId: 'edit-redo', sessionId: open.sessionId, expectedRevision: planC?.revision ?? undo.revision,
      operation: 'redo',
    }) : null;
    const planD = redo?.status === 'ok' ? mgr.handle({
      requestId: 'edit-plan-d', sessionId: open.sessionId, expectedRevision: redo.revision,
      operation: 'plan', arguments: { event: 'render', payload: { tuning: '12-edo' }, execute: false },
    }) : null;
    const exportResp = replace?.status === 'ok' ? mgr.handle({ requestId: 'edit-export', sessionId: open.sessionId, operation: 'export' }) : null;
    let exportCheck = null;
    if (exportResp?.status === 'ok') {
      const runExport = checkPlan(sut, exportResp.exportedSource, 'render', { tuning: '12-edo' }, null);
      exportCheck = {
        exportedBytes: Buffer.byteLength(exportResp.exportedSource, 'utf8'),
        exportedSha256: sha256(exportResp.exportedSource),
        planOk: runExport.planOk,
        tempo: runExport.planOk ? runExport.state.tempo : null,
        stateMatchesRedisPlan: !!(runExport.planOk && planD?.status === 'ok' && JSON.stringify(runExport.state) === JSON.stringify(planD.value)),
        metrics: runExport.metrics ?? null,
      };
    }
    editDogfood = {
      openStatus: open.status,
      restoreStatus: restore.status,
      restoreRevision: restore.revision,
      planA: planA ? { status: planA.status, tempo: planA.value?.tempo ?? null, metrics: planA.metrics, effectsAdded: planA.effectsAdded ?? null } : null,
      replace: replace ? { status: replace.status, revision: replace.revision, committed: replace.committed, error: replace.error ?? null } : null,
      planB: planB ? { status: planB.status, tempo: planB.value?.tempo ?? null, metrics: planB.metrics } : null,
      stale: stale ? { status: stale.status, code: stale.error?.code ?? null, revision: stale.revision } : null,
      invalid: invalid ? { status: invalid.status, revision: invalid.revision, diagnostics: invalid.diagnostics?.length ?? 0 } : null,
      undo: undo ? { status: undo.status, revision: undo.revision } : null,
      planC: planC ? { status: planC.status, tempo: planC.value?.tempo ?? null, metrics: planC.metrics } : null,
      redo: redo ? { status: redo.status, revision: redo.revision } : null,
      planD: planD ? { status: planD.status, tempo: planD.value?.tempo ?? null, metrics: planD.metrics } : null,
      export: exportCheck,
      tempoValues: [planA?.value?.tempo ?? null, planB?.value?.tempo ?? null, planC?.value?.tempo ?? null, planD?.value?.tempo ?? null],
      invalidKeptRevision: invalid ? invalid.revision === replace?.revision : false,
    };
  }

  // Negative SUT probes (observed error codes on production build).
  const negProbes = [
    {
      id: 'inexact_metric_ticks',
      source: `${prelude}\n\non go() -> { state: list<TimedEvent>, actions: list<action> } = { state: metric_accents(pattern.onsets(note_grid([60, 62], 1/3r, 0.8), 0/1r), { ppq: 4, bar_ticks: 16, levels: [{ grid_ticks: 4, weight: 1.0 }] }, 0.2), actions: [] }`,
    },
    {
      id: 'infeasible_bounded_register',
      source: `${prelude}\n\non go() -> { state: num, actions: list<action> } = { state: bounded_octave_step(0, 14, 19, 0, 3, 1), actions: [] }`,
    },
    {
      id: 'too_many_tracks',
      source: `${prelude}\n\non go() -> { state: Score, actions: list<action> } = { state: pattern.arrange(120, [pattern.track("a","sine","12-edo",pattern.chord([0],1/1r,0.5)), pattern.track("b","sine","12-edo",pattern.chord([1],1/1r,0.5)), pattern.track("c","sine","12-edo",pattern.chord([2],1/1r,0.5)), pattern.track("d","sine","12-edo",pattern.chord([3],1/1r,0.5)), pattern.track("e","sine","12-edo",pattern.chord([4],1/1r,0.5))]), actions: [] }`,
    },
    {
      id: 'chord_velocity_out_of_range',
      source: `${prelude}\n\non go() -> { state: list<TimedEvent>, actions: list<action> } = { state: pattern.chord([0], 1/1r, 1.2), actions: [] }`,
    },
  ];
  const negativeResults = negProbes.map((probe) => {
    const run = checkPlan(sut, probe.source, 'go', null, null);
    return { id: probe.id, checkedStatus: run.checkedStatus, planOk: run.planOk, errorCode: run.error?.code ?? null, errorMessage: run.error?.message ?? null };
  });

  // Baseline production demos run read-only for context measurements.
  const baselineModes = ['demo_02_first_sounds.simon', 'demo_03_four_voices.simon'].map((file) => {
    const p = path.join(sut.root, 'examples', file);
    if (!fs.existsSync(p)) return { file, available: false };
    const src = read(p);
    const event = 'render';
    const payload = file.startsWith('demo_02') ? { tuning: '12-edo' } : { tempo: 120, tuning: '12-edo' };
    const run = checkPlan(sut, src, event, payload, null);
    return {
      file, available: true, checkedStatus: run.checkedStatus, planOk: run.planOk,
      metrics: run.metrics ?? null, error: run.error ?? null,
      trackCount: run.planOk ? run.state.tracks.length : null,
      eventCount: run.planOk ? run.state.tracks.reduce((s, t) => s + t.events.length, 0) : null,
    };
  });

  const preludeDefs = sut.repl.splitTopLevelDefinitions(prelude);
  const summary = {
    format: 'simon-music-round5-dogfood-v1',
    sut: {
      root: sut.root,
      head: options.sutHead ?? sut.head,
      source: options.sutSource ?? (sut.isGitRepo ? 'working-tree-dist' : 'clean-archive-snapshot'),
      clean: sut.isGitRepo ? sut.statusPorcelain === '' : options.sutClean !== false,
      dirtyPaths: sut.dirtyPaths,
      distChecks: sut.distChecks,
      distProvenance: sut.distProvenance,
    },
    sourceStats: {
      prelude: sourceStats(prelude),
      preludeDefs: { total: preludeDefs.length, types: preludeDefs.filter((d) => d.kind === 'type').length, fns: preludeDefs.filter((d) => d.kind === 'fn').length },
      selftest: sourceStats(selftestSource),
    },
    selftest: {
      checkedStatus: selftestRun.checkedStatus,
      planOk: selftestRun.planOk,
      oracleDiffs: selftestOracleDiffs,
      deterministic: selftestDeterministic,
      metrics: selftestRun.metrics ?? null,
      state: selftestRun.state ?? null,
    },
    pieces: pieceResults.map(({ state, ...rest }) => rest), // state written separately to artifact
    editDogfood,
    negativeResults,
    baselineModes,
  };

  if (writeArtifacts) {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    const written = [];
    if (selftestRun.planOk) {
      const p = path.join(ARTIFACTS_DIR, 'vocabulary_selftest.json');
      fs.writeFileSync(p, JSON.stringify({
        format: 'simon-music-round5-selftest-v1',
        sutHead: sut.head,
        metrics: selftestRun.metrics,
        oracleDiffs: selftestOracleDiffs,
        state: selftestRun.state,
      }, null, 2) + '\n');
      written.push(p);
    }
    for (const pr of pieceResults) {
      if (!pr.planOk) continue;
      const p = path.join(ARTIFACTS_DIR, `${pr.id}.json`);
      fs.writeFileSync(p, JSON.stringify({
        format: 'simon-music-round5-piece-trace-v1',
        id: pr.id,
        sutHead: sut.head,
        payload: pr.payload,
        metrics: pr.metrics,
        presentation: pr.presentation,
        oracleDiffs: pr.oracleDiffs,
        state: pr.state,
      }, null, 2) + '\n');
      written.push(p);
    }
    const reportPath = path.join(ARTIFACTS_DIR, 'dogfood_report.json');
    fs.writeFileSync(reportPath, JSON.stringify(summary, null, 2) + '\n');
    written.push(reportPath);
    summary.artifactsWritten = written.map((p) => path.relative(ROUND_ROOT, p));
  }
  return summary;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const argValue = (prefix) => {
    const found = args.find((a) => a.startsWith(prefix));
    return found ? found.slice(prefix.length) : undefined;
  };
  const sutRoot = argValue('--sut-root=');
  const sutHead = argValue('--sut-head=');
  const sutSource = argValue('--sut-source=');
  const writeArtifacts = !args.includes('--no-write');
  const summary = await runDogfood({
    sutRoot: sutRoot ?? process.env.SIMON_MUSIC5_SUT_ROOT ?? 'F:/Projects/simon',
    sutHead, sutSource, sutClean: args.includes('--sut-clean') ? true : undefined, writeArtifacts,
  });
  console.log('SIMON-MUSIC-005 native vocabulary dogfood');
  console.log(`SUT head=${summary.sut.head ?? 'snapshot'} source=${summary.sut.source} clean=${summary.sut.clean}`);
  console.log(`prelude bytes=${summary.sourceStats.prelude.bytes} lines=${summary.sourceStats.prelude.lines} defs=${summary.sourceStats.preludeDefs.total}`);
  console.log(`selftest planOk=${summary.selftest.planOk} oracleDiffs=${summary.selftest.oracleDiffs.length} deterministic=${summary.selftest.deterministic} fuel=${summary.selftest.metrics?.fuelUsed} alloc=${summary.selftest.metrics?.allocationsUsed}`);
  for (const p of summary.pieces) {
    console.log(`${p.id}: checked=${p.checkedStatus} planOk=${p.planOk} oracleDiffs=${p.oracleDiffs.length} deterministic=${p.deterministic} tracks=${p.trackCount} events=${p.eventCount} fuel=${p.metrics?.fuelUsed} alloc=${p.metrics?.allocationsUsed} presentation=${p.presentation?.auto.role}/${p.presentation?.auto.valid}`);
  }
  console.log(`edit tempoValues=${JSON.stringify(summary.editDogfood.tempoValues)} stale=${summary.editDogfood.stale?.code} exportMatches=${summary.editDogfood.export?.stateMatchesRedisPlan}`);
  console.log('negative probes:', summary.negativeResults.map((n) => `${n.id}:${n.errorCode}`).join(', '));
  if (writeArtifacts) console.log('wrote', summary.artifactsWritten.join(', '));
}
