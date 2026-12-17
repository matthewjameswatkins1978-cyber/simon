// SIMON-MUSIC-002 musical demonstration. Run: node example.mjs
// Writes phrase.abc (notation, 12-EDO) and phrase.wav (host-rendered sine plucks)
// next to this file. The agent has NOT listened to phrase.wav; it is an artifact
// for human/Lucy audition. All timing below is exact rational cycles (1 cycle = 4 beats).
import { writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as M from './segments.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const show = (e) => `${M.rShow(e.onset)}:${e.value.kind === 'rest' ? 'R' : e.value.step}(${M.rShow(e.dur)})`;
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const name12 = (s) => `${NAMES[M.mod(s, 12)]}${Math.floor(s / 12) - 1}`;

// --- Phrase: cycle 1 driven by an E(5,8) rhythm; cycle 2 free segments with a rest.
const penta = [57, 60, 62, 64, 67]; // A3 C4 D4 E4 G4 steps
const cyc1 = M.euclidSegments(5, 8, M.rat(1), penta);
const cyc2 = [
  M.segment(M.note(69), M.rat(1, 2)), M.segment(M.rest(), M.rat(1, 4)),
  M.segment(M.note(64), M.rat(1, 8)), M.segment(M.note(62), M.rat(1, 8))];
const phraseSegs = [...cyc1, ...cyc2];
const phraseEv = M.onsets(phraseSegs);
console.log('phrase (2 cycles, total', M.rShow(M.totalDuration(phraseSegs)), ')');
console.log(' ', phraseEv.map(show).join(' '));
console.log(' names:', phraseEv.map((e) => e.value.kind === 'rest' ? 'R' : name12(e.value.step)).join(' '));

// --- Transformed variation: reverse cycle 1 segments, then invert about step 62. Transform only.
const variationSegs = [...M.invertSegs(M.reverseSegs(cyc1), 62), ...M.transposeSegs(cyc2, -5)];
const varEv = M.onsets(variationSegs, M.rat(2)); // placed after the phrase
console.log('\nvariation (reversed+inverted cyc1, transposed cyc2) total', M.rShow(M.totalDuration(variationSegs)));
console.log(' ', varEv.map(show).join(' '));

// --- Polyrhythm 3:4 over one cycle as a merged trace (graphics-consumable).
const polyA = M.euclidSegments(3, 3, M.rat(1), [48, 52, 55]);
const polyB = M.euclidSegments(4, 4, M.rat(1), [72, 76, 79, 84]);
const polyTr = M.stackEvents(M.onsets(polyA), M.onsets(polyB));
console.log('\npolyrhythm 3:4 merged trace:');
console.log(' ', polyTr.filter((e) => e.value.kind === 'note').map(show).join(' '));

// --- Same phrase trace rendered in three explicit tunings (steps identical; cents differ).
console.log('\nphrase first 5 pitched steps rendered per tuning (cents):');
const firstNotes = phraseEv.filter((e) => e.value.kind === 'note').slice(0, 5);
for (const t of [M.edoTuning(12), M.edoTuning(19), M.edoTuning(31), M.JUST_12])
  console.log(` ${t.name}:`, firstNotes.map((e) => `${e.value.step}:${M.centsOf(e.value.step, t).toFixed(1)}`).join(' '));

// --- Trace JSON (first 3 events, 19-EDO) — the cross-lane consumable form.
console.log('\ntrace JSON sample (19-EDO):', JSON.stringify(M.toTrace(phraseEv.slice(0, 3), M.edoTuning(19))));

// --- ABC notation artifact (12-EDO only; L:1/8 = eighth-note unit; cycle = 8 eighths).
function abcNote(e) {
  // duration in eighths: dur * 8 must be a positive integer for this phrase grid
  const eighths = e.dur.n * 8 / e.dur.d;
  if (!Number.isInteger(eighths) || eighths < 1) throw new Error(`ABC grid: duration ${M.rShow(e.dur)} not on eighth grid`);
  const len = eighths === 1 ? '' : String(eighths);
  if (e.value.kind === 'rest') return `z${len}`;
  const s = e.value.step, nm = name12(s).replace('#', '^');
  const letter = nm[0], acc = nm.includes('^') ? '^' : '';
  const oct = Math.floor(s / 12) - 1; // scientific octave: C4=60
  const core = acc + letter.toUpperCase() + (oct >= 5 ? "'".repeat(oct - 4) : oct <= 3 ? ','.repeat(4 - oct) : '');
  return core + len;
}
const abc = ['X:1', 'T:SIMON-MUSIC-002 phrase (generated; 12-EDO notation of exact rational trace)', 'M:4/4', 'L:1/8', 'K:C', [...phraseEv.map(abcNote), ...M.onsets(variationSegs).map(abcNote)].join(' '), ''].join('\n');
writeFileSync(`${here}/phrase.abc`, abc);
console.log('\nwrote phrase.abc:\n' + abc);

// --- WAV artifact: sine pluck per pitched event, 12-EDO, A4 (step 69) = 440 Hz, cycle = 1.6 s.
function writeWav(path, events, cycleSeconds = 1.6, sr = 22050) {
  const totalSec = 4 * cycleSeconds; // phrase (2) + variation (2)
  const n = Math.floor(totalSec * sr), data = new Int16Array(n);
  const freq = (step) => 440 * Math.pow(2, (step - 69) / 12);
  const all = [...events, ...varEv];
  for (const e of all) {
    if (e.value.kind !== 'note') continue;
    const t0 = e.onset.n / e.onset.d * cycleSeconds, dur = e.dur.n / e.dur.d * cycleSeconds;
    const i0 = Math.floor(t0 * sr), i1 = Math.min(n, Math.floor((t0 + dur) * sr));
    for (let i = i0; i < i1; i++) {
      const t = (i - i0) / sr;
      data[i] += Math.round(12000 * Math.exp(-3 * t) * Math.sin(2 * Math.PI * freq(e.value.step) * t));
    }
  }
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  data.forEach((v, i) => buf.writeInt16LE(Math.max(-32767, Math.min(32767, v)), 44 + i * 2));
  writeFileSync(path, buf);
  return buf.length;
}
const bytes = writeWav(`${here}/phrase.wav`, phraseEv);
console.log(`wrote phrase.wav (${bytes} bytes, NOT auditioned by the agent — artifact for human/Lucy)`);
