// SIMON-MUSIC-003 microbenchmarks (local, deterministic workloads, no network).
// Run: node research/music/round3/prototypes/bench.mjs
import { performance } from 'node:perf_hooks';
import * as C from './core.mjs';
import * as M from './music3.mjs';

const { rat } = C;
const METER_44 = {
  bar: rat(1),
  levels: [
    { grid: rat(1), weight: 3 },
    { grid: rat(1, 2), weight: 2 },
    { grid: rat(1, 4), weight: 1 },
    { grid: rat(1, 8), weight: 0.5 },
  ],
};
const MAJOR_12 = [0, 2, 4, 5, 7, 9, 11];
const SCALE = { root: 60, intervals: MAJOR_12, octaveSteps: 12, degreeWeights: [1, 0.15, 0.45, 0.15, 0.7, 0.1, 0.1] };
const CONTOUR = [{ at: rat(0), value: 0.75 }, { at: rat(1, 2), value: 1.2 }, { at: rat(1), value: 0.8 }];
const ENTRIES = [
  { degree: 0, duration: rat(1, 2) }, { degree: 5, duration: rat(1, 2) },
  { degree: 3, duration: rat(1, 2) }, { degree: 4, duration: rat(1, 2) },
  { degree: 0, duration: rat(1, 2) }, { degree: 5, duration: rat(1, 2) },
  { degree: 3, duration: rat(1, 2) }, { degree: 4, duration: rat(1, 2) },
];
const PROG_OPTS = { root: 60, intervals: MAJOR_12, octaveSteps: 12, shape: [0, 2, 4] };

function makePattern(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    if (i % 8 === 7) out.push(C.restSegment(rat(1, 16))); // breath rests
    else out.push(C.noteSegment(60 + ((i * 5) % 12), 1, rat(1, 16)));
  }
  return out;
}
const PAT = makePattern(64);
const ACCENT_OPTS = { meter: METER_44, gain: 0.35, scale: SCALE, scaleGain: 0.2 };
const PHRASE_OPTS = { breath: rat(1, 16), contour: CONTOUR };

function bench(label, iterations, fn) {
  // warmup
  for (let i = 0; i < Math.min(50, iterations); i++) fn();
  const samples = [];
  for (let r = 0; r < 5; r++) {
    const t0 = performance.now();
    for (let i = 0; i < iterations; i++) fn();
    samples.push((performance.now() - t0) / iterations);
  }
  samples.sort((a, b) => a - b);
  const med = samples[2];
  console.log(`${label.padEnd(42)} median ${med >= 0.01 ? med.toFixed(4) + ' ms' : (med * 1000).toFixed(2) + ' µs'}/op  (${iterations} ops x5)`);
  return med;
}

console.log(`Node ${process.version} · ${process.platform}/${process.arch}`);
console.log(`pattern segments=${PAT.length}; accent scale octaveSteps=12; progression chords=${ENTRIES.length} (3 voices)\n`);

bench('rational rAdd baseline', 50000, () => C.rAdd(rat(1, 3), rat(1, 7)));
bench('metricWeight(onset, 4/4)', 20000, () => M.metricWeight(rat(5, 8), METER_44));
bench('accentSegments(64 seg, metric+scale)', 2000, () => M.accentSegments(PAT, ACCENT_OPTS));
bench('splitPhrases(64 seg, breath 1/16)', 2000, () => M.splitPhrases(PAT, { breath: rat(1, 16) }));
bench('shapePhrases(64 seg, 3-pt contour)', 1000, () => M.shapePhrases(PAT, PHRASE_OPTS));
bench('voiceLead 3 voices (sorted exact L1)', 50000, () => M.voiceLead([60, 64, 69], [59, 62, 67]));
bench('voiceLead 6 voices (sorted exact L1)', 20000, () => M.voiceLead([48, 55, 60, 64, 67, 72], [50, 57, 59, 62, 65, 69]));
bench('compactVoiceLead 3 voices (6 perms)', 10000, () => M.compactVoiceLead([60, 64, 69], [67, 71, 74], 12));
bench('compactVoiceLead 6 voices (720 perms)', 100, () => M.compactVoiceLead([48, 55, 60, 64, 67, 72], [19, 22, 25, 28, 31, 34], 19));
bench('voiceLeadProgression 8 chords/3 voices', 1000, () => M.voiceLeadProgression(ENTRIES, PROG_OPTS));
bench('centsOf(step, 19-EDO) x64', 5000, () => { let s = 0; for (let i = 0; i < 64; i++) s += C.centsOf(60 + i, C.edoTuning(19)); return s; });

// deterministic operation counts (independent of wall clock)
console.log('\nOperation counts (deterministic):');
const c3 = M.compactVoiceLead([60, 64, 69], [67, 71, 74], 12);
const c6 = M.compactVoiceLead([48, 55, 60, 64, 67, 72], [19, 22, 25, 28, 31, 34], 19);
const c6dup = M.compactVoiceLead([48, 55, 60, 64, 67, 72], [50, 50, 50, 50, 50, 50], 19);
console.log(`compactVoiceLead evaluated: 3 distinct pcs=${c3.evaluated}, 6 distinct pcs=${c6.evaluated}, 6 identical pcs=${c6dup.evaluated}`);
const led = M.voiceLeadProgression(ENTRIES, PROG_OPTS);
console.log(`progression 8 chords: movements=${led.movements.length}, sum movement costs=${led.totalCost}, total evaluated assignments=${led.movements.reduce((s, m) => s + m.evaluated, 0)}`);
