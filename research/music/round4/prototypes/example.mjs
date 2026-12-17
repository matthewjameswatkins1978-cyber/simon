// SIMON-MUSIC-004 example. Run: node research/music/round4/prototypes/example.mjs
// Builds three short pieces using the Round 4 vocabulary, writes inspectable
// exact-rational JSON traces (committed) and optional offline WAV audio
// (generated locally, gitignored). WAV files are GENERATED, NOT AUDITIONED.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { rat, rPair, rShow, eventsDigest, EDO } from './common.mjs';
import * as P from './pieces.mjs';
import * as L from './live.mjs';
import * as W from './wav.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const artifacts = join(here, '..', 'artifacts');
mkdirSync(artifacts, { recursive: true });
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

function eventJson(e) {
  return {
    track: e.track,
    onset: rPair(e.onset),
    duration: rPair(e.duration),
    gate: rPair(e.gate),
    step: e.step,
    velocity: Number(e.velocity.toFixed(6)),
    instrument: e.instrument,
    tuning: e.tuning,
  };
}

function pieceTrace(piece) {
  const trace = {
    format: 'simon-music-round4-piece-v1',
    id: piece.id,
    title: piece.title,
    description: piece.description,
    tuning: piece.tuning,
    duration: rPair(piece.duration),
    instrumentIds: piece.instruments.map((i) => i.id),
    eventCount: piece.events.length,
    eventDigest: eventsDigest(piece.events),
    events: piece.events.map(eventJson),
    analysis: piece.analysis,
  };
  if (piece.tracker) {
    trace.tracker = {
      rows: piece.tracker.rows,
      rowDuration: rPair(piece.tracker.rowDuration),
      tracks: piece.tracker.tracks.map((t) => ({
        id: t.id, instrument: t.instrument, tuning: t.tuning,
        cellCount: t.cells.filter((c) => c !== null).length,
      })),
    };
  }
  return trace;
}

const pieces = P.buildPieces();
const summary = [];
console.log('=== SIMON-MUSIC-004 pieces (GENERATED, NOT AUDITIONED) ===');
for (const piece of pieces) {
  const trace = pieceTrace(piece);
  const traceText = JSON.stringify(trace, null, 2) + '\n';
  writeFileSync(join(artifacts, `${piece.id}.json`), traceText);
  const wav = W.renderEventsWav(piece.events, { sampleRate: 22050, secondsPerUnit: 2, instruments: piece.instruments });
  const wavPath = join(artifacts, `${piece.id}.wav`);
  writeFileSync(wavPath, wav.bytes);
  const includes = trace.analysis.harmony
    ? ` | constrainedCost=${trace.analysis.harmony.constrainedCost} baselineCost=${trace.analysis.harmony.baselineCost} baselineViolations=${trace.analysis.harmony.baselineViolations.length}`
    : '';
  console.log(`- ${piece.title} [${piece.id}] duration=${rShow(piece.duration)} events=${piece.events.length} digest=${trace.eventDigest}${includes}`);
  console.log(`  trace=${piece.id}.json (${Buffer.byteLength(traceText)} B, sha256 ${sha256(traceText)})`);
  console.log(`  wav=${piece.id}.wav (${wav.stats.bytes} B, ${wav.stats.durationSeconds.toFixed(3)}s, ${wav.stats.samples} samples @ ${wav.stats.sampleRate}Hz, peak=${wav.stats.peak.toFixed(4)}, rms=${wav.stats.rms.toFixed(4)}, sha256 ${sha256(Buffer.from(wav.bytes))})`);
  summary.push({
    id: piece.id, title: piece.title, duration: rShow(piece.duration), eventCount: piece.events.length,
    eventDigest: trace.eventDigest, traceSha256: sha256(traceText),
    wavBytes: wav.stats.bytes, wavDurationSeconds: wav.stats.durationSeconds,
    wavPeak: wav.stats.peak, wavRms: wav.stats.rms, wavSha256: sha256(Buffer.from(wav.bytes)),
  });
}

// Live finite-window replacement demonstration on piece 1: swap bar 2 of the
// lead track in a transactional revision session (preview, stale reject,
// commit, undo, redo, replay), while harmony and bar 1 stay exact.
const etude = pieces[0];
const replacement = P.buildEtudeLiveReplacement();
const session = L.createPatternSession(etude.events, { duration: etude.duration, maxHistory: 8, maxEvents: 256 });
const before = session.head();
const edit = { baseRevision: 1, start: rat(1), end: rat(2), tracks: ['lead'], replacement };
const preview = session.preview(edit);
const stale = session.submit({ ...edit, baseRevision: 0 });
const commit = session.submit(edit);
const after = session.head();
const undo = session.undo();
const undoHead = session.head();
const redo = session.redo();
const redoHead = session.head();
const replay = L.replayPatternSession(etude.events, { duration: etude.duration, maxHistory: 8, maxEvents: 256 }, session.operations());
if (!commit.ok || !undo.ok || !redo.ok || stale.code !== 'STALE_REVISION' || preview.revision !== 1) {
  throw new Error('live replacement demo encountered an unexpected transaction outcome');
}
const liveTrace = {
  format: 'simon-music-round4-live-variant-v1',
  pieceId: etude.id,
  window: { start: rPair(edit.start), end: rPair(edit.end), tracks: edit.tracks },
  replacementEvents: replacement.map(eventJson),
  previewRevision: preview.revision,
  staleResult: { code: stale.code, revision: stale.revision },
  commit: { ok: commit.ok, revision: commit.revision, digest: after.digest, eventCount: after.eventCount },
  undo: { ok: undo.ok, revision: undo.revision, digest: undoHead.digest },
  redo: { ok: redo.ok, revision: redo.revision, digest: redoHead.digest },
  replayDigest: replay.digest,
  replayMatchesLive: replay.digest === redoHead.digest,
  operations: session.operations().map((op) => ({ op: op.op, revision: op.revision })),
  events: after.events.map(eventJson),
};
const liveText = JSON.stringify(liveTrace, null, 2) + '\n';
writeFileSync(join(artifacts, 'live_variant.json'), liveText);
console.log('\n=== Live finite-window replacement (transactional session) ===');
console.log(`piece=${etude.id} window=[${rShow(edit.start)},${rShow(edit.end)}) tracks=${edit.tracks.join(',')} baseRevision=1`);
console.log(`beforeDigest=${before.digest} previewRevision=${preview.revision} stale=${stale.code} commitRevision=${after.revision} afterDigest=${after.digest}`);
console.log(`undoDigest=${undoHead.digest} redoDigest=${redoHead.digest} replayMatchesLive=${liveTrace.replayMatchesLive}`);
console.log(`live_variant.json (${Buffer.byteLength(liveText)} B, sha256 ${sha256(liveText)})`);
console.log('\nAll WAV audio above is generated offline and NOT auditioned by the agent.');
