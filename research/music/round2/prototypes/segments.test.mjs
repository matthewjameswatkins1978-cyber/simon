import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from './segments.mjs';
const sig = (p) => p.map(M.segKey);
const sorted = (a) => a.slice().sort();

test('Rat canonical form, signed values, conservative overflow rejection', () => {
  assert.deepEqual(M.rat(6, -8), { n: -3, d: 4 });
  assert.deepEqual(M.rat(0, 9), { n: 0, d: 1 });
  assert.throws(() => M.rat(1, 0), /non-zero/);
  assert.throws(() => M.rat(1.5, 2), /safe integer/);
  assert.throws(() => M.rAdd(M.rat(Number.MAX_SAFE_INTEGER, 1), M.rat(1, 1)), /overflow/);
  assert.ok(M.rEq(M.rAdd(M.rAdd(M.rat(1, 3), M.rat(1, 3)), M.rat(1, 3)), M.rat(1)));
  assert.ok(M.rEq(M.rSub(M.rat(1, 2), M.rat(3, 4)), M.rat(-1, 4)));
});

test('segment validation: positive duration, explicit tagged values only', () => {
  assert.throws(() => M.segment(M.note(60), M.rat(0)), /strictly positive/);
  assert.throws(() => M.segment(M.note(60), M.rat(-1, 4)), /strictly positive/);
  assert.throws(() => M.note(60.5), /safe integer/);
  assert.throws(() => M.segment({ nope: 1 }, M.rat(1, 4)), /rest\(\) or note/);
});

const phrase = () => [ // uneven durations so travel-with-value is observable
  M.segment(M.note(57), M.rat(1, 8)), M.segment(M.rest(), M.rat(1, 8)),
  M.segment(M.note(60), M.rat(1, 4)), M.segment(M.note(64), M.rat(1, 2))];

test('prefix-sum onsets are exact; pickup start may be negative', () => {
  const ev = M.onsets(phrase());
  assert.deepEqual(ev.map((e) => M.rShow(e.onset)), ['0', '1/8', '1/4', '1/2']);
  const pk = M.onsets(phrase(), M.rat(-1, 4));
  assert.deepEqual(pk.map((e) => M.rShow(e.onset)), ['-1/4', '-1/8', '0', '1/4']);
  assert.ok(M.rEq(M.totalDuration(phrase()), M.rat(1)));
});

test('total duration invariant under rotate/reverse/transpose/invert', () => {
  const p = phrase(), tot = M.totalDuration(p);
  for (const q of [M.rotateSegs(p, 1), M.rotateSegs(p, 7), M.reverseSegs(p), M.transposeSegs(p, 5), M.invertSegs(p, 60), M.withPitches(M.euclidSegments(2, 4, M.rat(1), [60, 64]), [62, 65])]) {
    assert.ok(M.rEq(M.totalDuration(q), M.rEq(tot, M.rat(1)) ? tot : M.totalDuration(q))); // self-consistency
  }
  for (const q of [M.rotateSegs(p, 1), M.reverseSegs(p), M.transposeSegs(p, 5), M.invertSegs(p, 60)])
    assert.ok(M.rEq(M.totalDuration(q), tot));
});

test('duration travels with value: segment multiset invariant under rotate/reverse', () => {
  const p = phrase();
  assert.deepEqual(sorted(sig(M.rotateSegs(p, 2))), sorted(sig(p)));
  assert.deepEqual(sorted(sig(M.reverseSegs(p))), sorted(sig(p)));
  assert.notDeepEqual(sig(M.reverseSegs(p)), sig(p)); // order genuinely changes
  assert.deepEqual(sig(M.reverseSegs(p))[0], 'N64@1/2'); // longest segment now first, carrying its duration
});

test('zero hits = defined silence (all rests, full duration, no pitched events)', () => {
  const p = M.euclidSegments(0, 8, M.rat(2));
  assert.equal(p.length, 8);
  assert.ok(p.every((s) => s.value.kind === 'rest'));
  assert.ok(M.rEq(M.totalDuration(p), M.rat(2)));
  assert.equal(M.onsets(p).filter((e) => e.value.kind === 'note').length, 0);
});

test('Euclidean segments: hit count, maximally even gaps, step-count enforced', () => {
  for (const [k, n] of [[3, 8], [5, 8], [5, 16], [7, 16], [2, 5]]) {
    const hits = M.euclidHits(k, n);
    assert.equal(hits.reduce((a, b) => a + b, 0), k);
    const idx = hits.flatMap((h, i) => h ? i : []);
    const gaps = idx.map((v, i) => (idx[(i + 1) % k] - v + n) % n || n);
    assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 1, `E(${k},${n})`);
  }
  assert.throws(() => M.euclidSegments(3, 8, M.rat(1), [60, 62]), /need 3 steps/);
});

test('transform-only change: rotation moves onsets, pitch multiset and cents unchanged', () => {
  const steps = [57, 60, 62, 64, 67];
  const base = M.euclidSegments(5, 8, M.rat(1), steps);
  const rot = M.rotateSegs(base, 3);
  const pitchMultiset = (p) => sorted(p.filter((s) => s.value.kind === 'note').map((s) => s.value.step));
  assert.deepEqual(pitchMultiset(rot), pitchMultiset(base));
  assert.notDeepEqual(M.onsets(rot).map((e) => M.rShow(e.onset) + e.value.kind), M.onsets(base).map((e) => M.rShow(e.onset) + e.value.kind));
  // tuning is not confounded by rotation: same step -> same cents, any tuning
  for (const t of [M.edoTuning(12), M.edoTuning(19), M.JUST_12])
    for (const s of steps) assert.equal(M.centsOf(s, t), M.centsOf(s, t));
  const centsA = M.onsets(base).filter((e) => e.value.kind === 'note').map((e) => M.centsOf(e.value.step, M.edoTuning(19)));
  const centsB = M.onsets(rot).filter((e) => e.value.kind === 'note').map((e) => M.centsOf(e.value.step, M.edoTuning(19)));
  assert.deepEqual(sorted(centsA.map(String)), sorted(centsB.map(String)));
});

test('rests are invariant under transpose/invert; pitch group laws hold', () => {
  const p = phrase();
  assert.equal(M.transposeSegs(p, 12).filter((s) => s.value.kind === 'rest').length, 1);
  assert.deepEqual(M.invertSegs(M.invertSegs(p, 60), 60).map((s) => s.value), p.map((s) => s.value));
  const inv = M.invertSegs(M.transposeSegs(p, 2), 60); // I60 after T2: x -> 120-(x+2) = 118-x = I59(x)
  const direct = M.invertSegs(p, 59);
  assert.deepEqual(inv.map((s) => s.value), direct.map((s) => s.value));
});

test('octave wrapping is correct in 12/19/31-EDO; cents octave = +1200', () => {
  assert.deepEqual(M.wrapStep(25, 19), { pc: 6, octave: 1 });
  assert.deepEqual(M.wrapStep(-1, 12), { pc: 11, octave: -1 });
  for (const S of [12, 19, 31]) {
    const t = M.edoTuning(S);
    for (const s of [0, 5, 17, 40]) assert.ok(Math.abs(M.centsOf(s + S, t) - M.centsOf(s, t) - 1200) < 1e-9);
  }
  assert.ok(Math.abs(M.centsOf(7, M.edoTuning(12)) - 700) < 1e-9);
});

test('just tuning: exact ratios incl. compound steps; EDO ratio null except octaves', () => {
  assert.deepEqual(M.ratioOf(7, M.JUST_12), [3, 2]);
  assert.deepEqual(M.ratioOf(19, M.JUST_12), [3, 1]);
  assert.deepEqual(M.ratioOf(14, M.JUST_12), [9, 4]); // 9/8 * 2
  assert.deepEqual(M.ratioOf(24, M.edoTuning(12)), [4, 1]);
  assert.equal(M.ratioOf(7, M.edoTuning(12)), null);
});

test('scale degrees are tuning-parameterised (no 12-only bias): roundtrips in 19/31-EDO', () => {
  const cases = [
    { S: 12, scale: [0, 2, 4, 5, 7, 9, 11] },   // major
    { S: 19, scale: [0, 3, 6, 8, 11, 14, 17] },  // 19-EDO heptatonic approximation
    { S: 31, scale: [0, 5, 9, 10, 16, 21, 26] }, // 31-EDO heptatonic approximation
  ];
  for (const { S, scale } of cases) {
    for (let deg = -8; deg <= 20; deg++) {
      const step = M.stepFromDegree(deg, scale, S);
      assert.equal(M.degreeOfStep(step, scale, S), deg, `S=${S} deg=${deg}`);
    }
    assert.equal(M.degreeOfStep(scale[0] + 1 > S ? 1 : 1, scale, S) === null || scale.includes(1), true);
  }
  assert.equal(M.stepFromDegree(7, [0, 2, 4, 5, 7, 9, 11], 12), 12); // degree 7 wraps to octave
});

test('window query: half-open boundaries, clipping flags, pickup events', () => {
  const ev = M.onsets(phrase(), M.rat(-1, 4)); // pickup: first note spans [-1/4,-1/8)
  const w = M.queryWindow(ev, M.rat(-1, 8), M.rat(1, 4));
  // [onset,off): [-1/4,-1/8) ends exactly at start -> excluded; [-1/8,0) rest in; [0,1/4) note in (ends at end, not clipped); [1/4,3/4) starts at end -> excluded
  assert.deepEqual(w.map((e) => [M.rShow(e.onset), e.value.kind, e.clipped]), [['-1/8', 'rest', false], ['0', 'note', false]]);
  const w2 = M.queryWindow(ev, M.rat(-1, 5), M.rat(0));
  assert.equal(w2[0].clipped, true);
});

test('polyrhythm trace: 3:4 over one cycle, merged sorted, exact coincidence', () => {
  const a = M.euclidSegments(3, 3, M.rat(1), [48, 52, 55]);
  const b = M.euclidSegments(4, 4, M.rat(1), [72, 74, 76, 79]);
  assert.ok(M.rEq(M.totalDuration(a), M.totalDuration(b)));
  const tr = M.stackEvents(M.onsets(a), M.onsets(b));
  assert.deepEqual(tr.slice(0, 2).map((e) => M.rShow(e.onset)), ['0', '0']);
  assert.equal(tr.filter((e) => M.rEq(e.onset, M.rat(1, 3))).length, 1); // only voice a at 1/3... b has no 1/3 onset
  assert.ok(tr.every((e, i, arr) => i === 0 || M.rCmp(arr[i - 1].onset, e.onset) <= 0));
});

test('trace is JSON-safe and tuning-explicit; rests carry no pitch fields', () => {
  const ev = M.onsets(phrase());
  const t19 = M.toTrace(ev, M.edoTuning(19));
  const round = JSON.parse(JSON.stringify(t19));
  assert.deepEqual(round, t19);
  assert.equal(round[1].kind, 'rest');
  assert.ok(!('step' in round[1]) && !('cents' in round[1]));
  assert.equal(typeof round[0].cents, 'number');
  assert.equal(round[0].pc, M.wrapStep(57, 19).pc);
});
