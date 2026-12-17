// SIMON-MUSIC-003 musical demonstration. Run: node example.mjs
// Demonstrates, over the current std.pattern Segment shape:
//   1. scale-aware metric accents on a two-phrase melody in 4/4
//   2. breath-delimited phrasing with a phrase-local dynamic arch
//   3. harmonic movement (I-vi-IV-V) with economical compact voice leading
//   4. the same structures under explicit 12/19/31-EDO and just-5limit tunings
// Writes example_trace.json (deterministic JSON-safe artifact) next to this file.
import { writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as C from './core.mjs';
import * as M from './music3.mjs';

const { rat, rShow, rPair, rEq, rCmp } = C;
const here = dirname(fileURLToPath(import.meta.url));
const fmt = (x) => (typeof x === 'number' ? (Number.isInteger(x) ? String(x) : x.toFixed(4)) : String(x));
const noteName12 = (s) => {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return `${names[((s % 12) + 12) % 12]}${Math.floor(s / 12) - 1}`;
};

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
const DIATONIC_19 = [0, 3, 6, 8, 11, 14, 17];
const SCALE_12 = { root: 60, intervals: MAJOR_12, octaveSteps: 12, degreeWeights: [1, 0.15, 0.45, 0.15, 0.7, 0.1, 0.1] };

// Two 4/4 bars, breath rest at the bar boundary. C5 E5 G5 E5 C5 | (breath) G5 E5 D5 E5 C5
const melody = [
  C.noteSegment(72, 1, rat(1, 4)),  // 0      beat 1, tonic
  C.noteSegment(76, 1, rat(1, 4)),  // 1/4    beat 2, mediant
  C.noteSegment(79, 1, rat(1, 8)),  // 1/2    beat 3, dominant
  C.noteSegment(76, 1, rat(1, 8)),  // 5/8    offbeat
  C.noteSegment(72, 1, rat(1, 8)),  // 3/4    beat 4, tonic
  C.restSegment(rat(1, 8)),         // 7/8    breath rest
  C.noteSegment(79, 1, rat(1, 4)),  // 1      bar 2 beat 1, dominant
  C.noteSegment(76, 1, rat(1, 4)),  // 5/4    beat 2
  C.noteSegment(74, 1, rat(1, 8)),  // 3/2    beat 3, supertonic
  C.noteSegment(76, 1, rat(1, 8)),  // 13/8   offbeat
  C.noteSegment(72, 1, rat(1, 4)),  // 7/4    beat 4, tonic
];
if (!rEq(C.totalDuration(melody), rat(2))) throw new Error('demo melody must total 2/1');
const PHRASE_CONTOUR = [
  { at: rat(0), value: 0.75 },
  { at: rat(1, 2), value: 1.2 },
  { at: rat(1), value: 0.8 },
];
const ACCENT_OPTS = { meter: METER_44, gain: 0.35, scale: SCALE_12, scaleGain: 0.2 };

const accented = M.accentSegments(melody, ACCENT_OPTS);
const shaped = M.shapePhrases(accented, { breath: rat(1, 8), contour: PHRASE_CONTOUR });
const baseEvents = C.onsets(melody);
const shapedEvents = C.onsets(shaped);
const phrases = M.splitPhrases(melody, { breath: rat(1, 8) });
if (phrases.length !== 2) throw new Error('demo should split into two phrases');

console.log('=== 1. Metric + scale-aware accents (4/4 bar = 1/1, meter weights 6.5 ceiling) ===');
console.log('onset      dur    kind step metricW norm   scale  accVal  shaped name   phrase');
const phraseOfIndex = new Map();
for (const ph of phrases) for (const idx of ph.indices) phraseOfIndex.set(idx, ph.index);
const shapedSegments = shaped; // indexed exactly like melody
for (let i = 0; i < melody.length; i++) {
  const e = baseEvents[i];
  const ph = phraseOfIndex.has(i) ? phraseOfIndex.get(i) : '-';
  if (e.value.kind === 'rest') {
    console.log(`${rShow(e.onset).padEnd(10)} ${rShow(e.duration).padEnd(6)} rest   -    -       -      -      ${fmt(shapedSegments[i].value.value).padEnd(7)} ${fmt(accented[i].value.value).padEnd(6)} -      ${ph}`);
  } else {
    const aff = M.accentFactorAt(e.onset, e.value.step, ACCENT_OPTS);
    console.log(`${rShow(e.onset).padEnd(10)} ${rShow(e.duration).padEnd(6)} note   ${String(e.value.step).padEnd(4)} ${fmt(aff.metricWeight).padEnd(7)} ${fmt(aff.metricNorm).padEnd(6)} ${fmt(aff.scaleNorm).padEnd(6)} ${fmt(accented[i].value.value).padEnd(7)} ${fmt(shapedSegments[i].value.value).padEnd(6)} ${noteName12(e.value.step).padEnd(6)} ${ph}`);
  }
}
console.log('phrases:', phrases.map((p) => `#${p.index}[${rShow(p.start)}..${rShow(p.end)}] notes/events=${p.events.length}`).join('  '));
console.log('timing preserved by accent+phrase shaping:', JSON.stringify(shaped.map((s) => [s.value.kind, s.value.kind === 'note' ? s.value.step : 0, rShow(s.duration)])) === JSON.stringify(melody.map((s) => [s.value.kind, s.value.kind === 'note' ? s.value.step : 0, rShow(s.duration)])));

// --- 2. Harmonic movement: I-vi-IV-V over 2 bars, two beats each ---
const entries = [
  { degree: 0, duration: rat(1, 2) }, // I
  { degree: 5, duration: rat(1, 2) }, // vi
  { degree: 3, duration: rat(1, 2) }, // IV
  { degree: 4, duration: rat(1, 2) }, // V
];
const chordSpec12 = { root: 60, intervals: MAJOR_12, octaveSteps: 12, shape: [0, 2, 4] };
const led = M.voiceLeadProgression(entries, chordSpec12);
let naiveCost = 0;
for (let j = 1; j < led.spans.length; j++) naiveCost += M.voiceLead(led.spans[j - 1].chord, led.spans[j].chord).cost;

console.log('\n=== 2. Harmonic movement and voice leading (C major, explicit 12-EDO scale) ===');
console.log('degree labels: I vi IV V, each duration 1/2 (2/1 total, exact rational)');
console.log('spans:', led.spans.map((s) => `${rShow(s.onset)}:deg${s.degree}[${s.chord.join(',')}]`).join('  '));
console.log('compact voice-leading movements:');
for (const m of led.movements) {
  console.log(`  chord ${m.index}: cost=${m.cost} evaluated=${m.evaluated} ${m.from ? `[${m.from.join(',')}] -> [${m.to.join(',')}]` : `initial [${m.to.join(',')}]`}`);
}
console.log(`total compact cost = ${led.totalCost} step-units; naive close-position cost = ${naiveCost}; voices:`);
for (const v of led.voices) {
  console.log(`  voice ${v.index}: steps [${v.steps.join(', ')}]  timing [${v.pattern.map((s) => rShow(s.duration)).join(', ')}]`);
}
console.log('every voice step belongs to its span chord pitch classes:', led.voices.every((v) => v.steps.every((step, j) => led.spans[j].pcs.includes(((step % 12) + 12) % 12))));

// Same degree progression in 19-EDO diatonic steps: no hidden 12-EDO assumption.
const spec19 = { root: 0, intervals: DIATONIC_19, octaveSteps: 19, shape: [0, 2, 4] };
const led19 = M.voiceLeadProgression(entries, spec19);
console.log('\nSame I-vi-IV-V in explicit 19-EDO diatonic scale (S=19):');
console.log('spans:', led19.spans.map((s) => `${rShow(s.onset)}:deg${s.degree}[${s.chord.join(',')}]`).join('  '));
console.log('movement costs:', led19.movements.map((m) => m.cost).join(', '), '| total =', led19.totalCost);

// --- 3. Explicit tuning contexts are render-only ---
console.log('\n=== 3. Tuning contexts (render-only; pattern steps/onsets unchanged) ===');
const tunings = [
  ['12-EDO', C.edoTuning(12)],
  ['19-EDO', C.edoTuning(19)],
  ['31-EDO', C.edoTuning(31)],
  ['just-5limit', C.JUST_12],
];
const snapshotBeforeTuning = JSON.stringify(shaped);
const tuningCents = {};
for (const [name, tuning] of tunings) {
  const vals = shapedEvents.filter((e) => e.value.kind === 'note').map((e) => C.centsOf(e.value.step, tuning));
  tuningCents[name] = vals.map((v) => Math.round(v * 1e6) / 1e6);
  console.log(`${name.padEnd(12)}: ${vals.map((v) => v.toFixed(1)).join(' ')}`);
}
console.log('tuning rendering did not alter accented+shaped pattern:', snapshotBeforeTuning === JSON.stringify(shaped));


// --- JSON trace artifact (exact rational pairs + musical annotation) ---
const trace = {
  format: 'simon-music-round3-demo-v1',
  meter: { bar: rPair(METER_44.bar), levels: METER_44.levels.map((l) => ({ grid: rPair(l.grid), weight: l.weight })) },
  scale: { root: SCALE_12.root, intervals: SCALE_12.intervals, octaveSteps: SCALE_12.octaveSteps, degreeWeights: SCALE_12.degreeWeights },
  phrases: phrases.map((p) => ({ index: p.index, start: rPair(p.start), end: rPair(p.end), indices: [...p.indices] })),
  melody: shapedEvents.map((e, i) => {
    const base = { onset: rPair(e.onset), duration: rPair(e.duration), kind: e.value.kind, value: e.value.value };
    if (e.value.kind === 'note') {
      const aff = M.accentFactorAt(e.onset, e.value.step, ACCENT_OPTS);
      return {
        ...base, step: e.value.step, phraseIndex: phraseOfIndex.get(i) ?? null,
        metricWeight: aff.metricWeight, metricNorm: aff.metricNorm, scaleNorm: aff.scaleNorm,
      };
    }
    return { ...base, step: 0, phraseIndex: null };
  }),
  harmony: {
    chordSpec: chordSpec12,
    spans: led.spans.map((s) => ({ index: s.index, degree: s.degree, onset: rPair(s.onset), duration: rPair(s.duration), chord: [...s.chord], pcs: [...s.pcs] })),
    voices: led.voices.map((v) => ({ index: v.index, steps: [...v.steps], pattern: v.pattern.map((seg) => ({ step: seg.value.step, value: seg.value.value, duration: rPair(seg.duration) })) })),
    movements: led.movements.map((m) => ({ index: m.index, cost: m.cost, evaluated: m.evaluated, from: m.from ? [...m.from] : null, to: [...m.to] })),
    totalCost: led.totalCost,
    naiveCost,
  },
  harmony19: {
    spans: led19.spans.map((s) => ({ index: s.index, degree: s.degree, onset: rPair(s.onset), duration: rPair(s.duration), chord: [...s.chord] })),
    voices: led19.voices.map((v) => ({ index: v.index, steps: [...v.steps] })),
    totalCost: led19.totalCost,
  },
  tuningCents,
};
writeFileSync(`${here}/example_trace.json`, JSON.stringify(trace, null, 2) + '\n');
console.log('\nwrote example_trace.json');
