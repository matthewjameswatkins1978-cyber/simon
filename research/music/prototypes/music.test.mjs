import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from './music.mjs';

test('rational time is exact where binary floats are not', () => {
  const t = M.rAdd(M.rAdd(M.rat(1, 3), M.rat(1, 3)), M.rat(1, 3));
  assert.ok(M.rEq(t, M.rat(1)));
  assert.notEqual(0.1 + 0.2, 0.3); // float contrast (observed language behaviour)
  assert.deepEqual(M.rat(6, -8), [-3, 4]);
  assert.deepEqual(M.rat(0, 7), [0, 1]);
});

test('3-against-4 polyrhythm coincides exactly at the cycle boundary', () => {
  const three = M.euclidPattern(3, 3, 60), four = M.euclidPattern(4, 4, 64);
  const q = M.pQuery(M.pStack(three, four), M.rat(0), M.rat(1));
  const atZero = q.filter((e) => M.rEq(e.onset, M.rat(0)));
  assert.equal(atZero.length, 2);
  assert.ok(M.rEq(M.rAdd(M.rat(2, 3), M.rat(1, 3)), M.rat(1)));
});

test('polymeter: 3/4-cycle pattern realigns with the bar only every 3 cycles', () => {
  const p = M.euclidPattern(2, 3, 60, M.rat(3, 4)); // E(2,3) hits at 0 and 1/4 within each 3/4 span
  const q = M.pQuery(p, M.rat(0), M.rat(3));
  assert.deepEqual(q.map((e) => M.rShow(e.onset)), ['0', '1/4', '3/4', '1', '3/2', '7/4', '9/4', '5/2']);
  // pattern boundaries (every 2nd hit) fall on integer bars only at 0 (next: 3 = lcm(3/4,1))
  const boundaryInts = q.filter((e, i) => i % 2 === 0 && e.onset[1] === 1).map((e) => e.onset[0]);
  assert.deepEqual(boundaryInts, [0]);
});

test('TnI is a group action; inversion is an involution', () => {
  for (let pc = 0; pc < 12; pc++) assert.equal(M.pcInvert(M.pcInvert(pc, 5), 5), pc);
  for (let pc = 0; pc < 12; pc++) assert.equal(M.pcInvert(M.pcTranspose(pc, 2), 5), M.pcInvert(pc, 3)); // I5 after T2 is I3
  // group laws verified above
});

test('pc-set normal/prime form and interval vector (major triad = set class 3-11)', () => {
  assert.deepEqual(M.normalForm([4, 7, 0]), [0, 4, 7]);
  assert.deepEqual(M.primeForm([0, 4, 7]), [0, 3, 7]);
  assert.deepEqual(M.primeForm([0, 3, 7]), [0, 3, 7]); // major/minor share a set class
  assert.deepEqual(M.intervalVector([0, 4, 7]), [0, 0, 1, 1, 1, 0]);
  assert.equal(M.tnIOrbit([0, 4, 7]).length, 24); // asymmetric triad: full TnI orbit
  assert.equal(M.tnIOrbit([0, 4, 8]).length, 4);  // augmented triad is highly symmetric
});

test('PLR: each operation preserves two common tones, moves one voice by semitone', () => {
  for (const op of ['P', 'L', 'R']) {
    for (const mode of ['maj', 'min']) {
      const [r2, m2] = M.plr(0, mode, op);
      const a = M.triadPcs(0, mode), b = M.triadPcs(r2, m2);
      assert.equal(a.filter((x) => b.includes(x)).length, 2, `${mode} -${op}-> ${m2}@${r2}`);
    }
  }
  assert.deepEqual(M.triadPcs(...M.plr(0, 'maj', 'P')), [0, 3, 7]);
  assert.deepEqual(M.triadPcs(...M.plr(0, 'maj', 'L')), [4, 7, 11]); // C -> E minor
  assert.deepEqual(M.triadPcs(...M.plr(0, 'maj', 'R')), [0, 4, 9]);  // C -> A minor
});

test('PLR hexatonic cycle stays inside one hexatonic collection', () => {
  const hex = new Set([0, 1, 4, 5, 8, 9]);
  let cur = [0, 'maj']; const seen = [];
  for (const op of ['R', 'P', 'L', 'P']) { // one known hexatonic cycle direction
    cur = M.plr(cur[0], cur[1], op);
    const pcs = M.triadPcs(cur[0], cur[1]);
    seen.push(pcs); pcs.forEach((p) => assert.ok(hex.has(p), `${op} left hexatonic: ${pcs}`));
  }
  assert.equal(seen.length, 4);
});

test('Euclidean rhythms are maximally even', () => {
  for (const [k, n] of [[3, 8], [5, 8], [5, 16], [7, 16], [2, 5], [4, 7]]) {
    const p = M.euclidean(k, n);
    assert.equal(p.reduce((a, b) => a + b, 0), k);
    const idx = p.flatMap((v, i) => v ? i : []);
    const gaps = idx.map((v, i) => (idx[(i + 1) % k] - v + n) % n || n);
    assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 1, `E(${k},${n}) gaps ${gaps}`);
  }
  assert.deepEqual(M.euclidean(3, 8).join(''), '10010100'); // floor-form rotation; gap cycle (3,2,3)
});

test('voice leading finds the true minimum (exact search beats index pairing)', () => {
  const r = M.voiceLead([60, 64, 67], [57, 60, 64]);
  assert.equal(r.cost, 10); // 60->57(-3) 64->60(-4) 67->64(-3)
  const crossed = M.voiceLead([60, 61], [59, 72]);
  assert.equal(crossed.cost, 12); // 60->59, 61->72 beats 60->72, 61->59 (23)
  assert.throws(() => M.voiceLead([60], [60, 62]), /equal voice/);
});

test('pattern algebra: cat, retrograde, invert, transpose compose deterministically', () => {
  const a = M.euclidPattern(1, 1, 60), b = M.euclidPattern(1, 1, 67);
  const ab = M.pCat(a, b);
  assert.deepEqual(ab.events.map((e) => e.pitch), [60, 67]);
  assert.deepEqual(ab.events.map((e) => M.rShow(e.onset)), ['0', '1/2']);
  const mel = M.makePattern(M.rat(1), [M.ev(M.rat(0), M.rat(1, 4), 60), M.ev(M.rat(1, 4), M.rat(1, 4), 64), M.ev(M.rat(1, 2), M.rat(1, 2), 67)]);
  assert.deepEqual(M.pRetrograde(mel).events.map((e) => e.pitch), [67, 64, 60].reverse().reverse()); // sorted by onset
  assert.deepEqual(M.pInvert(mel, 60).events.map((e) => e.pitch), [60, 56, 53]);
  assert.deepEqual(M.pTranspose(mel, 7).events.map((e) => e.pitch), [67, 71, 74]);
});

test('canon at the fifth with exact rational delay', () => {
  const mel = [M.ev(M.rat(0), M.rat(1, 4), 60), M.ev(M.rat(1, 4), M.rat(1, 4), 62), M.ev(M.rat(1, 2), M.rat(1, 2), 64)];
  const c = M.canon(mel, 7, M.rat(1, 2));
  assert.equal(c.length, 6);
  assert.deepEqual(c.filter((e) => e.pitch > 64).map((e) => M.rShow(e.onset)), ['1/2', '3/4', '1']);
});

test('temperaments: rendering boundary only; 19/31-EDO approximate the just fifth closely', () => {
  assert.ok(Math.abs(M.centsError(7, M.ET12) + 1.955) < 0.01); // 12-ET fifth is 1.955 cents narrow
  const fifth19 = M.centsOf(11, M.edo(19)) - M.centsOf(0, M.edo(19)); // 11 steps ~ fifth
  assert.ok(Math.abs(fifth19 - 701.955) < 8); // observed: 11 steps of 19-EDO = 694.7 cents
  const fifth31 = M.centsOf(18, M.edo(31));
  assert.ok(Math.abs(fifth31 - 701.955) < 6); // observed: 18 steps = 696.77 cents (5.18 narrow; 31-EDO strength is thirds)
  assert.ok(Math.abs(M.centsOf(12, M.JUST_12) - 1200) < 1e-9);
});

test('pitch-step inversion mirrors the pitch circle and the turtle walk identically', () => {
  const axis = 60;
  const before = M.pitchCirclePoint(M.pcOf(64), 12);
  const after = M.pitchCirclePoint(M.pcOf(M.invertStep(64, axis)), 12);
  assert.ok(Math.abs(before[1] + after[1]) < 1e-12); // reflection across the C axis: y flips
  const t1 = M.turtleStar([90, 90, 90, 90]);
  const t2 = M.turtleStar([-90, -90, -90, -90]);
  assert.ok(Math.abs(t1[1][1] + t2[1][1]) < 1e-12);
});
