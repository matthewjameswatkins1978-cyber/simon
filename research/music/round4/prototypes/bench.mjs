// SIMON-MUSIC-004 microbenchmarks and worst-case bounds (local, deterministic).
// Run: node research/music/round4/prototypes/bench.mjs
import { performance } from 'node:perf_hooks';
import {
  M3, rat, rShow, noteSegment, restSegment, makeEvent, EDO, eventsDigest,
} from './common.mjs';
import * as V from './voices.mjs';
import * as MO from './motifs.mjs';
import * as A from './articulation.mjs';
import * as T from './tracker.mjs';
import * as L from './live.mjs';
import * as W from './wav.mjs';
import * as P from './pieces.mjs';
import * as O from './oracle.mjs';

function bench(label, iterations, fn) {
  for (let i = 0; i < Math.min(50, iterations); i++) fn();
  const samples = [];
  for (let r = 0; r < 5; r++) {
    const t0 = performance.now();
    for (let i = 0; i < iterations; i++) fn();
    samples.push((performance.now() - t0) / iterations);
  }
  samples.sort((a, b) => a - b);
  const med = samples[2];
  console.log(`${label.padEnd(48)} median ${med >= 0.01 ? med.toFixed(4) + ' ms' : (med * 1000).toFixed(2) + ' µs'}/op  (${iterations} ops x5)`);
  return med;
}

const entries = P.PROGRESSION_ENTRIES;
const PROG_OPTS = {
  root: 60, intervals: P.MAJOR_12, octaveSteps: 12, shape: [0, 2, 4],
  voices: P.ETUDE_VOICES, enforceOrder: true,
};
const etude = P.buildConstrainedEtude();
const pulse = P.buildGlass78Pulse();
const lullaby = P.buildNineteenLullaby();

console.log(`Node ${process.version} · ${process.platform}/${process.arch}`);
console.log(`pieces events: etude=${etude.events.length}, pulse=${pulse.events.length}, lullaby=${lullaby.events.length}\n`);

// --- voice-leading baselines, constrained solver, operation counts / bounds ---
const firstVoices = P.ETUDE_VOICES.map((v) => ({ ...v }));
const firstChord = M3.scaleChordSteps(60, P.MAJOR_12, 12, 5, [0, 2, 4]);
const baseOne = V.compareConstrained(firstVoices, firstChord, 12, { enforceOrder: true });
console.log('Single transition C major -> A minor (3 voices, order, registers/leaps):');
console.log(`  baseline cost=${baseOne.baseline.cost} violations=${baseOne.baseline.violations.length}; constrained ok=${baseOne.constrained.ok} cost=${baseOne.constrained.cost} states=${baseOne.constrained.statesEvaluated} <= worstTransitions ${baseOne.constrained.bound.worstTransitions}; cost <= worstCostBound ${baseOne.constrained.bound.worstCostPerTransition}`);
const prog = V.constrainedProgression(entries, PROG_OPTS);
console.log(`Progression I-vi-IV-V (4 chords, 3 voices): constrained cost=${prog.totalCost}, baseline cost=${prog.baseline.totalCost}, baselineViolations=${prog.baseline.violations.length}, states=${prog.totalStates} <= bound ${prog.bound.worstTransitionsTotal}, cost <= bound ${prog.bound.worstCostTotal}`);
const sixVoices = [
  { id: 'v1', step: 48, min: 36, max: 65, maxLeap: 8 },
  { id: 'v2', step: 55, min: 43, max: 72, maxLeap: 8 },
  { id: 'v3', step: 60, min: 48, max: 77, maxLeap: 8 },
  { id: 'v4', step: 64, min: 52, max: 81, maxLeap: 8 },
  { id: 'v5', step: 67, min: 55, max: 84, maxLeap: 8 },
  { id: 'v6', step: 72, min: 60, max: 89, maxLeap: 8 },
];
console.log('6-voice worst-case bounds:', JSON.stringify(V.voiceLeadingBound(sixVoices, [50, 57, 59, 62, 65, 69], 19, { enforceOrder: true })));
try { V.voiceLeadingBound([{ id: 'wide', step: 0, min: 0, max: 100 }], [0], 1); } catch (e) { console.log('range cap refusal:', e.message); }
try { V.validateVoices(Array.from({ length: 7 }, (_, i) => ({ id: `v${i}`, step: 60, min: 0, max: 120 }))); } catch (e) { console.log('voice count cap refusal:', e.message); }

console.log('');
bench('constrainedVoiceLead 3v (piece1 chord1)', 5000, () => V.constrainedVoiceLead(firstVoices, firstChord, 12, { enforceOrder: true }));
bench('baseline compactVoiceLead 3v', 20000, () => M3.compactVoiceLead(firstVoices.map((v) => v.step), firstChord, 12));
bench('oracleVoiceLead 3v (slow DFS)', 1000, () => O.oracleVoiceLead(firstVoices, firstChord, 12, { enforceOrder: true }));
bench('constrainedVoiceLead 6v (bound check)', 2000, () => V.constrainedVoiceLead(sixVoices, [50, 57, 59, 62, 65, 69], 19, { enforceOrder: true }));
bench('constrainedProgression 4 chords/3v', 5000, () => V.constrainedProgression(entries, PROG_OPTS));

// --- motif, articulation/envelope, tracker, live, wav ---
const motif = Array.from({ length: 64 }, (_, i) => (i % 9 === 8 ? restSegment(rat(1, 16)) : noteSegment(60 + (i % 12), 1, rat(1, 16))));
const ops = [{ kind: 'transpose', steps: 2 }, { kind: 'retrograde' }, { kind: 'invert', axis: 66 }];
console.log('');
bench('developMotif 3 ops on 64 segments', 2000, () => MO.developMotif(motif, ops));
bench('tracker create 64 rows x 4 tracks', 500, () => T.createTrackerPattern({
  rows: 64, rowDuration: rat(1, 16), instruments: P.INSTRUMENTS,
  tracks: ['lead', 'bass', 'arp', 'perc'].map((id, k) => ({
    id, instrument: P.INSTRUMENTS[k].id, tuning: EDO(12),
    cells: Array.from({ length: 64 }, (_, r) => (r % (k + 2) === 0 ? { step: 40 + k + (r % 12), duration: rat(1, 32) } : null)),
  })),
}));
bench('oracleTrackerEvents pulse (32 rows)', 2000, () => O.oracleTrackerEvents(pulse.tracker));
const env = { attack: rat(1, 128), decay: rat(1, 16), sustain: 0.4, release: rat(1, 24) };
bench('envelopeValueAt rational', 50000, () => A.envelopeValueAt(env, rat(1, 64), rat(1, 4)));
bench('envelopeValueSeconds render', 50000, () => A.envelopeValueSeconds(env, 0.02, 0.25, 2));

// live session benchmark: 100-event timeline, repeated window edits
const initial = Array.from({ length: 100 }, (_, i) => makeEvent({
  track: ['lead', 'bass', 'arp', 'perc'][i % 4],
  onset: rat(i, 100), duration: rat(1, 100), step: 40 + (i % 24), instrument: 'sine', tuning: EDO(12),
}));
const windowEdit = {
  baseRevision: 1, start: rat(1, 4), end: rat(1, 2), tracks: ['lead'],
  replacement: [makeEvent({ track: 'lead', onset: rat(0), duration: rat(1, 16), step: 72, instrument: 'sine', tuning: EDO(12) })],
};
console.log('');
bench('replaceEventWindow 100 events', 2000, () => L.replaceEventWindow(initial, windowEdit));
bench('session preview+submit cycle (100 events)', 500, () => {
  const s = L.createPatternSession(initial, { duration: rat(1), maxHistory: 32, maxEvents: 512 });
  s.preview(windowEdit);
  s.submit(windowEdit);
});
const logSession = L.createPatternSession(initial, { duration: rat(1), maxHistory: 32, maxEvents: 512 });
for (let i = 0; i < 8; i++) {
  logSession.submit({ ...windowEdit, baseRevision: logSession.head().revision, start: rat(i, 32), end: rat(i + 1, 32) });
}
bench('replay 8-commit session log', 300, () => L.replayPatternSession(initial, { duration: rat(1), maxHistory: 32, maxEvents: 512 }, logSession.operations()));

console.log('');
const wavTime = bench('render etude WAV 22.05kHz mono', 5, () => W.renderEventsWav(etude.events, { sampleRate: 22050, secondsPerUnit: 2, instruments: etude.instruments }));
const rendered = W.renderEventsWav(etude.events, { sampleRate: 22050, secondsPerUnit: 2, instruments: etude.instruments });
console.log(`etude WAV: bytes=${rendered.stats.bytes}, samples=${rendered.stats.samples}, duration=${rendered.stats.durationSeconds.toFixed(3)}s, peak=${rendered.stats.peak.toFixed(4)}, rms=${rendered.stats.rms.toFixed(4)}; median render ${wavTime.toFixed(2)} ms`);
console.log('\nPiece digests:', [etude, pulse, lullaby].map((p) => `${p.id}:${eventsDigest(p.events)}`).join('  '));
