// Musical demonstrations for SIMON-MUSIC-001. Run: node example.mjs
import * as M from './music.mjs';
const show = (e) => `${M.rShow(e.onset)}:${M.stepName(e.pitch)}(${M.rShow(e.dur)})`;

console.log('== 1. Subject, retrograde-inversion, and canon at the fifth (exact time) ==');
const subject = M.makePattern(M.rat(1), [
  M.ev(M.rat(0), M.rat(1, 8), 60), M.ev(M.rat(1, 8), M.rat(1, 8), 64),
  M.ev(M.rat(1, 4), M.rat(1, 4), 67), M.ev(M.rat(1, 2), M.rat(1, 4), 64),
  M.ev(M.rat(3, 4), M.rat(1, 4), 62)]);
console.log('subject       ', subject.events.map(show).join(' '));
console.log('retrograde    ', M.pRetrograde(subject).events.map(show).join(' '));
console.log('inversion@60  ', M.pInvert(subject, 60).events.map(show).join(' '));
console.log('retro-inversion', M.pRetrograde(M.pInvert(subject, 60)).events.map(show).join(' '));
const canon = M.canon(subject.events, 7, M.rat(1, 2));
console.log('canon +7 @1/2 ', canon.map(show).join(' '));

console.log('\n== 2. Neo-Riemannian hexatonic cycle: alternating P and L from A minor ==');
let cur = [9, 'min']; const name = ([r, m]) => `${M.NOTE_NAMES[r]}${m === 'maj' ? '+' : 'm'}`;
console.log(name(cur), M.triadPcs(cur[0], cur[1]).join(','));
const hex = new Set(M.triadPcs(cur[0], cur[1]));
for (const op of ['P', 'L', 'P', 'L', 'P', 'L']) {
  cur = M.plr(cur[0], cur[1], op);
  M.triadPcs(cur[0], cur[1]).forEach((p) => hex.add(p));
  console.log(`-${op}-> ${name(cur)}`, M.triadPcs(cur[0], cur[1]).join(','));
}
console.log('pitch classes touched:', [...hex].sort((a, b) => a - b).join(','), '(one hexatonic collection; 6 triads, back at Am)');

console.log('\n== 3. Euclidean rhythms ==');
console.log(`E(3,8) tresillo phase (rotate 3): ${M.rotate(M.euclidean(3, 8), 3).join('')}`);
console.log(`E(5,16) bossa clave phase (rotate 10): ${M.rotate(M.euclidean(5, 16), 10).join('')}`);
for (const [k, n] of [[5, 8], [7, 16], [4, 7]]) {
  console.log(`E(${k},${n}): ${M.euclidean(k, n).join('')}`);
}

console.log('\n== 4. Polyrhythm 3:4 and polymeter 3/4-over-4/4 (query window [0,3)) ==');
const q34 = M.pQuery(M.pStack(M.euclidPattern(3, 3, 60), M.euclidPattern(4, 4, 67)), M.rat(0), M.rat(1));
console.log('3:4 stacked  ', q34.map(show).join(' '));
const poly = M.pQuery(M.euclidPattern(2, 3, 60, M.rat(3, 4)), M.rat(0), M.rat(3));
console.log('3/4 polymeter', poly.map(show).join(' '));

console.log('\n== 5. Voice-leading geometry: nearest triads to C major {60,64,67} ==');
const triads = { 'C': [60, 64, 67], 'Am': [57, 60, 64], 'Em': [59, 64, 67], 'F': [57, 60, 65], 'G': [59, 62, 67], 'A': [57, 61, 64], 'Dm': [57, 62, 65] }; // close position around middle C
for (const [nm, pcs] of Object.entries(triads)) {
  if (nm === 'C') continue;
  const r = M.voiceLead(triads.C, pcs);
  console.log(`C -> ${nm}: cost ${r.cost} semitones, voices ${r.to.map(M.stepName).join(' ')}`);
}

console.log('\n== 6. Temperament rendering of the just fifth and major third (steps 7 and 4 in 12-EDO) ==');
for (const [nm, t] of [['12-EDO', M.ET12], ['19-EDO', M.edo(19)], ['31-EDO', M.edo(31)], ['just-12', M.JUST_12]]) {
  const fifthStep = Math.round(7 / 12 * t.steps), thirdStep = Math.round(4 / 12 * t.steps);
  console.log(`${nm}: fifth ${M.centsOf(fifthStep, t).toFixed(2)}c (err ${(M.centsOf(fifthStep, t) - 701.955).toFixed(2)}), third ${M.centsOf(thirdStep, t).toFixed(2)}c (err ${(M.centsOf(thirdStep, t) - 386.314).toFixed(2)})`);
}

console.log('\n== 7. Same affine map, pitch circle and turtle (inversion about C) ==');
const mel = [60, 64, 67, 71];
console.log('pitches      ', mel.map(M.stepName).join(' '));
console.log('inverted@60  ', mel.map((p) => M.stepName(M.invertStep(p, 60))).join(' '));
console.log('circle before', mel.map((p) => M.pitchCirclePoint(M.pcOf(p)).map((v) => v.toFixed(2)).join('/')).join(' '));
console.log('circle after ', mel.map((p) => M.pitchCirclePoint(M.pcOf(M.invertStep(p, 60))).map((v) => v.toFixed(2)).join('/')).join(' '));
console.log('turtle intervals [4,3,4] vs inverted [-4,-3,-4]:');
console.log(' fwd pts', M.turtleStar([4, 3, 4]).map((p) => p.map((v) => v.toFixed(2)).join(',')).join(' '));
console.log(' inv pts', M.turtleStar([-4, -3, -4]).map((p) => p.map((v) => v.toFixed(2)).join(',')).join(' '));
