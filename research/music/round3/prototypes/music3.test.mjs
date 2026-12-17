import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from './core.mjs';
import * as M from './music3.mjs';

const { rat, rShow, rPair, rEq, rCmp } = C;
const pair = (r) => rPair(r);
const sigPattern = (p) => p.map((s) => `${s.value.kind === 'rest' ? 'R' : s.value.step}:${s.value.value}@${rShow(s.duration)}`);
const sigTiming = (p) => p.map((s) => `${s.value.kind === 'rest' ? 'R' : s.value.step}@${rShow(s.duration)}`);
const valueMultiset = (p) => p.map((s) => s.value.value).sort((a, b) => a - b);

// Explicit 4/4 meter: bar = 1/1 (whole note), levels bar/half/beat/eighth.
const METER_44 = Object.freeze({
  bar: rat(1),
  levels: Object.freeze([
    Object.freeze({ grid: rat(1), weight: 3 }),
    Object.freeze({ grid: rat(1, 2), weight: 2 }),
    Object.freeze({ grid: rat(1, 4), weight: 1 }),
    Object.freeze({ grid: rat(1, 8), weight: 0.5 }),
  ]),
});
const MAJOR_12 = Object.freeze([0, 2, 4, 5, 7, 9, 11]);
const DIATONIC_19 = Object.freeze([0, 3, 6, 8, 11, 14, 17]);
const DIATONIC_31 = Object.freeze([0, 5, 9, 10, 16, 21, 26]);

test('core: Rat extras, canonical checks, pickups and std.pattern-shaped records', () => {
  assert.deepEqual(C.rDiv(rat(1), rat(3)), rat(1, 3));
  assert.equal(C.rFloor(rat(-1, 3)), -1);
  assert.deepEqual(C.rMod(rat(-1, 4), rat(1)), rat(3, 4));
  assert.equal(C.rIsMultipleOf(rat(3, 4), rat(1, 4)), true);
  assert.equal(C.rIsMultipleOf(rat(1, 3), rat(1, 4)), false);
  assert.throws(() => C.assertRat({ n: 2, d: 4 }, 'x'), /canonical/);
  assert.throws(() => C.assertPositiveRat({ n: 0, d: 1 }, 'x'), /strictly positive/);

  const seg = C.noteSegment(60, 0.8, rat(1, 4));
  assert.deepEqual(Object.keys(seg).sort(), ['duration', 'value']);
  assert.deepEqual(Object.keys(seg.value).sort(), ['kind', 'step', 'value']);
  assert.deepEqual(seg.value, { kind: 'note', step: 60, value: 0.8 });
  const rest = C.restSegment(rat(1, 8));
  assert.deepEqual(rest.value, { kind: 'rest', step: 0, value: 0 });

  const p = [C.noteSegment(0, 1, rat(1, 4)), C.noteSegment(4, 1, rat(1, 4)), C.noteSegment(7, 1, rat(1, 2))];
  assert.deepEqual(pair(C.totalDuration(p)), [1, 1]);
  const ev = C.onsets(p, rat(-1, 4));
  assert.deepEqual(ev.map((e) => rShow(e.onset)), ['-1/4', '0', '1/4']);
  assert.deepEqual(ev.map((e) => rShow(e.duration)), ['1/4', '1/4', '1/2']);
  assert.deepEqual(Object.keys(ev[0]).sort(), ['duration', 'onset', 'value']);
  assert.throws(() => C.noteSegment(60, NaN, rat(1, 4)), /finite/);
  assert.throws(() => C.restSegment(rat(0)), /strictly positive/);
});

test('metricWeight: exact 4/4 hierarchy, cyclic bars, negative pickup and unreachable positions', () => {
  assert.equal(M.metricWeight(rat(0), METER_44), 6.5);
  assert.equal(M.metricWeight(rat(1, 2), METER_44), 3.5);
  assert.equal(M.metricWeight(rat(1, 4), METER_44), 1.5);
  assert.equal(M.metricWeight(rat(3, 4), METER_44), 1.5);
  assert.equal(M.metricWeight(rat(1, 8), METER_44), 0.5);
  assert.equal(M.metricWeight(rat(1, 3), METER_44), 0); // exact rational miss: not on the 1/8 grid
  assert.equal(M.metricWeight(rat(5, 4), METER_44), M.metricWeight(rat(1, 4), METER_44));
  assert.equal(M.metricWeight(rat(-3, 4), METER_44), M.metricWeight(rat(1, 4), METER_44));
  assert.equal(M.metricWeight(rat(2), METER_44), 6.5);
});

test('metricWeight: additive 7/8 grouping via exact marks (no uniform-grid assumption)', () => {
  const m78 = {
    bar: rat(7, 8),
    levels: [{ grid: rat(1, 8), weight: 0.5 }],
    marks: [
      { at: rat(0), weight: 2 },
      { at: rat(2, 8), weight: 1 },
      { at: rat(4, 8), weight: 1 },
    ],
  };
  assert.equal(M.metricWeight(rat(0), m78), 2.5);
  assert.equal(M.metricWeight(rat(2, 8), m78), 1.5);
  assert.equal(M.metricWeight(rat(4, 8), m78), 1.5);
  assert.equal(M.metricWeight(rat(1, 8), m78), 0.5);
  assert.equal(M.metricWeight(rat(7, 8), m78), 2.5); // next bar downbeat
  assert.equal(M.metricWeight(rat(9, 8), m78), 1.5); // 2/8 in bar 2
});

test('accentSegments: timing/steps/rests preserved, downbeats louder, gain=0 exact no-op', () => {
  const base = [
    C.noteSegment(60, 2, rat(1, 4)), // 0 downbeat
    C.noteSegment(62, 1, rat(1, 8)), // 1/4
    C.noteSegment(64, 1, rat(1, 8)), // 3/8 offbeat
    C.restSegment(rat(1, 4)),        // 1/2
    C.noteSegment(67, 1, rat(1, 4)), // 3/4
  ];
  const acc = M.accentSegments(base, { meter: METER_44, gain: 0.5, scaleGain: 0 });
  assert.deepEqual(sigTiming(acc), sigTiming(base));
  assert.deepEqual(acc.map((s) => s.value.kind), base.map((s) => s.value.kind));
  assert.deepEqual(acc[3].value, { kind: 'rest', step: 0, value: 0 });
  const bySig = Object.fromEntries(acc.map((s, i) => [i, s.value.value]));
  assert.ok(bySig[0] > bySig[1] && bySig[1] > bySig[2]);
  assert.ok(bySig[4] > bySig[2]); assert.equal(bySig[4], bySig[1]);
  const f0 = M.accentFactorAt(rat(0), 60, { meter: METER_44, gain: 0.5 });
  assert.ok(Math.abs(bySig[0] - 2 * f0.factor) < 1e-15);
  const noop = M.accentSegments(base, { meter: METER_44, gain: 0, scaleGain: 0 });
  assert.deepEqual(sigPattern(noop), sigPattern(base));
  assert.throws(() => M.accentSegments(base, { meter: { bar: rat(0), levels: [] } }), /positive/);
  assert.throws(() => M.accentSegments(base, { meter: { bar: rat(1), levels: [] } }), /positive/);
});

test('scale-aware accents: explicit S in 12/19/31-EDO, chromatic notes get no degree bonus, octave invariant', () => {
  // scale degree round-trips
  for (const [intervals, S] of [[MAJOR_12, 12], [DIATONIC_19, 19], [DIATONIC_31, 31]]) {
    for (let deg = -8; deg <= 20; deg++) {
      const step = M.scaleDegreeStep(10, intervals, S, deg);
      const info = M.degreeOfStep(10, intervals, S, step);
      assert.ok(info, `S=${S} deg=${deg}`);
      assert.equal(info.degree, deg);
      assert.equal(info.degreeClass, ((deg % intervals.length) + intervals.length) % intervals.length);
    }
    assert.equal(M.degreeOfStep(10, intervals, S, 10 + 1), null);
  }

  const scale19 = {
    root: 0, intervals: DIATONIC_19, octaveSteps: 19,
    degreeWeights: [1, 0.1, 0.4, 0.1, 0.7, 0.1, 0.1],
  };
  const opts = { meter: METER_44, gain: 0, scale: scale19, scaleGain: 0.2 };
  const tonicWeak = M.accentFactorAt(rat(1, 8), 0, opts); // tonic, offbeat, metric gain 0
  const chromaticWeak = M.accentFactorAt(rat(1, 8), 1, opts); // not in scale
  const dominantWeak = M.accentFactorAt(rat(1, 8), DIATONIC_19[4], opts);
  assert.equal(tonicWeak.scaleNorm, 1);
  assert.ok(Math.abs(tonicWeak.factor - 1.2) < 1e-15);
  assert.equal(chromaticWeak.scaleNorm, 0);
  assert.equal(chromaticWeak.factor, 1);
  assert.ok(Math.abs(dominantWeak.factor - 1.14) < 1e-15);
  // Octave transposition (+S) must not change scale-class weighting or metric position.
  const tonicOctave = M.accentFactorAt(rat(1, 8), 19, opts);
  assert.equal(tonicOctave.factor, tonicWeak.factor);

  // 12-EDO major and 19/31 outputs: every note value finite positive, timing preserved.
  const pat = [C.noteSegment(0, 1, rat(1, 4)), C.noteSegment(1, 1, rat(1, 8)), C.noteSegment(19, 1, rat(1, 8)), C.noteSegment(0, 1, rat(1, 2))];
  const acc = M.accentSegments(pat, opts);
  assert.deepEqual(sigTiming(acc), sigTiming(pat));
  assert.ok(acc.every((s) => Number.isFinite(s.value.value) && s.value.value > 0));
  assert.equal(acc[2].value.value, acc[0].value.value); // gain=0: octave-equivalent tonic gets identical scale bonus
  // The final note at 1/2 is octave-equivalent tonic but stronger metric position than onset 0? calculate via factor
  const fLast = M.accentFactorAt(rat(1, 2), 0, opts).factor;
  assert.ok(Math.abs(acc[3].value.value - fLast) < 1e-15);
});

test('accent invariance: rational time scaling, tuning rendering, and transposition', () => {
  const base = [C.noteSegment(0, 1, rat(1, 4)), C.noteSegment(4, 1, rat(1, 4)), C.noteSegment(7, 1, rat(1, 2))];
  const opts = { meter: METER_44, gain: 0.4, scaleGain: 0 };
  const acc = M.accentSegments(base, opts);
  const scaledPattern = C.scaleTime(base, rat(2));
  const scaledMeter = {
    bar: rat(2),
    levels: METER_44.levels.map((l) => ({ grid: C.rMul(l.grid, rat(2)), weight: l.weight })),
  };
  const accScaled = M.accentSegments(scaledPattern, { meter: scaledMeter, gain: 0.4, scaleGain: 0 });
  assert.deepEqual(accScaled.map((s) => s.value.value), acc.map((s) => s.value.value));
  for (let i = 0; i < acc.length; i++) {
    assert.ok(rEq(accScaled[i].duration, C.rMul(acc[i].duration, rat(2))));
  }
  // Tuning is only a render-time context: pattern values and timing stay identical.
  const before = JSON.stringify(acc);
  const cents = [];
  for (const tuning of [C.edoTuning(12), C.edoTuning(19), C.edoTuning(31), C.JUST_12]) {
    cents.push(acc.map((s) => s.value.kind === 'note' ? C.centsOf(s.value.step, tuning) : null));
  }
  assert.equal(JSON.stringify(acc), before);
  assert.notDeepEqual(cents[0], cents[1]);
  // Transposition by one octave under a matching scale leaves accent velocities identical.
  const scale = { root: 60, intervals: MAJOR_12, octaveSteps: 12, degreeWeights: [1, 0.2, 0.5, 0.2, 0.8, 0.2, 0.2] };
  const accA = M.accentSegments([C.noteSegment(60, 1, rat(1, 4)), C.noteSegment(64, 1, rat(1, 4))], { meter: METER_44, gain: 0.3, scale, scaleGain: 0.2 });
  const accB = M.accentSegments([C.noteSegment(72, 1, rat(1, 4)), C.noteSegment(76, 1, rat(1, 4))], { meter: METER_44, gain: 0.3, scale, scaleGain: 0.2 });
  assert.deepEqual(accA.map((s) => s.value.value), accB.map((s) => s.value.value));
});

test('splitPhrases: breath rest splits; short rests stay internal; exact rational phrase spans', () => {
  const pat = [
    C.noteSegment(60, 1, rat(1, 4)), // 0
    C.restSegment(rat(1, 16)),        // 1/4 short internal rest
    C.noteSegment(64, 1, rat(1, 4)), // 5/16
    C.restSegment(rat(1, 8)),         // 9/16 breath boundary
    C.noteSegment(67, 1, rat(1, 4)), // 11/16
    C.noteSegment(69, 1, rat(1, 4)), // 15/16
    C.restSegment(rat(1, 8)),         // 19/16 trailing boundary rest
  ];
  assert.ok(rEq(C.totalDuration(pat), rat(21, 16)));
  const phrases = M.splitPhrases(pat, { breath: rat(1, 8) });
  assert.equal(phrases.length, 2);
  assert.equal(phrases[0].index, 0);
  assert.deepEqual(phrases[0].indices, [0, 1, 2]);
  assert.equal(rShow(phrases[0].start), '0');
  assert.equal(rShow(phrases[0].end), '9/16');
  assert.deepEqual(phrases[0].events.map((e) => rShow(e.onset)), ['0', '1/4', '5/16']);
  assert.equal(rShow(phrases[1].start), '11/16');
  assert.equal(rShow(phrases[1].end), '19/16');
  assert.deepEqual(phrases[1].indices, [4, 5]);
  assert.equal(phrases[1].events.some((e) => e.value.kind === 'rest'), false);

  // pickup shifts all phrase addresses exactly; leading/trailing rests never create empty phrases
  const pickup = M.splitPhrases(pat, { breath: rat(1, 8), pickup: rat(-1, 4) });
  assert.equal(rShow(pickup[0].start), '-1/4');
  assert.equal(rShow(pickup[0].end), '5/16');
  assert.equal(rShow(pickup[1].start), '7/16');
  assert.equal(M.splitPhrases([C.restSegment(rat(1, 4))], { breath: rat(1, 8) }).length, 0);
  // a larger breath threshold keeps the 1/8 rest inside a single phrase
  const onePhase = M.splitPhrases(pat, { breath: rat(1, 4) });
  assert.equal(onePhase.length, 1);
  assert.deepEqual(onePhase[0].indices, [0, 1, 2, 3, 4, 5, 6]);
  assert.throws(() => M.splitPhrases(pat, { breath: rat(0) }), /strictly positive/);
});

test('shapePhrases: phrase-local contour, exact timing preserved, rests untouched, amount=0 no-op', () => {
  const pat = [
    C.noteSegment(60, 1, rat(1, 4)), // phrase 0, p = 0
    C.noteSegment(62, 1, rat(1, 4)), // phrase 0, p = 1/2
    C.restSegment(rat(1, 8)),         // breath
    C.noteSegment(64, 2, rat(1, 4)), // phrase 1, p = 0
    C.noteSegment(65, 1, rat(1, 4)), // phrase 1, p = 1/4
    C.noteSegment(67, 1, rat(1, 2)), // phrase 1, p = 1/2
  ];
  const contour = [
    { at: rat(0), value: 0.5 },
    { at: rat(1, 2), value: 1.5 },
    { at: rat(1), value: 0.5 },
  ];
  const shaped = M.shapePhrases(pat, { breath: rat(1, 8), contour });
  assert.deepEqual(sigTiming(shaped), sigTiming(pat));
  assert.deepEqual(shaped.map((s) => s.value.kind), pat.map((s) => s.value.kind));
  assert.deepEqual(shaped[2].value, { kind: 'rest', step: 0, value: 0 });
  assert.ok(Math.abs(shaped[0].value.value - 0.5) < 1e-12);
  assert.ok(Math.abs(shaped[1].value.value - 1.5) < 1e-12);
  assert.ok(Math.abs(shaped[3].value.value - 2 * 0.5) < 1e-12);
  assert.ok(Math.abs(shaped[4].value.value - 1.0) < 1e-12);
  assert.ok(Math.abs(shaped[5].value.value - 1.5) < 1e-12);
  const noop = M.shapePhrases(pat, { breath: rat(1, 8), contour, amount: 0 });
  assert.deepEqual(sigPattern(noop), sigPattern(pat));
  assert.throws(() => M.shapePhrases(pat, { breath: rat(1, 8), contour: [{ at: rat(0), value: 1 }] }), /at least two/);
  assert.throws(() => M.shapePhrases(pat, { breath: rat(1, 8), contour: [{ at: rat(0), value: 1 }, { at: rat(1, 2), value: 1 }] }), /end at exact/);
  // composition order with accents preserves all timing and steps
  const acc = M.accentSegments(pat, { meter: METER_44, gain: 0.3, scaleGain: 0 });
  const composedA = M.shapePhrases(acc, { breath: rat(1, 8), contour });
  const composedB = M.accentSegments(shaped, { meter: METER_44, gain: 0.3, scaleGain: 0 });
  assert.deepEqual(sigTiming(composedA), sigTiming(pat));
  assert.deepEqual(sigTiming(composedB), sigTiming(pat));
  for (let i = 0; i < pat.length; i++) {
    assert.ok(Math.abs(composedA[i].value.value - composedB[i].value.value) < 1e-12);
  }
});

test('harmonic: scale chords in explicit 12/19/31 step contexts; exact rational progression spans', () => {
  assert.deepEqual(M.scaleChordSteps(60, MAJOR_12, 12, 0), [60, 64, 67]);
  assert.deepEqual(M.scaleChordSteps(60, MAJOR_12, 12, 4), [67, 71, 74]);
  assert.deepEqual(M.scaleChordSteps(60, MAJOR_12, 12, 5), [69, 72, 76]);
  assert.equal(M.scaleDegreeStep(60, MAJOR_12, 12, 7), 72);
  assert.deepEqual(M.scaleChordSteps(0, DIATONIC_19, 19, 0), [0, 6, 11]);
  assert.deepEqual(M.scaleChordSteps(0, DIATONIC_31, 31, 0), [0, 9, 16]);
  for (const [intervals, S] of [[MAJOR_12, 12], [DIATONIC_19, 19], [DIATONIC_31, 31]]) {
    for (const degree of [-3, 0, 4, 5, 7]) {
      const chord = M.scaleChordSteps(0, intervals, S, degree, [0, 2, 4, 6]);
      assert.equal(chord.length, 4);
      chord.forEach((step, k) => {
        const info = M.degreeOfStep(0, intervals, S, step);
        assert.ok(info);
        assert.equal(info.degree, degree + [0, 2, 4, 6][k]);
      });
    }
  }
  const entries = [
    { degree: 0, duration: rat(1, 2) },
    { degree: 5, duration: rat(1, 2) },
    { degree: 3, duration: rat(1, 2) },
    { degree: 4, duration: rat(1, 2) },
  ];
  const prog = M.buildProgression(entries, { root: 60, intervals: MAJOR_12, octaveSteps: 12, shape: [0, 2, 4] });
  assert.equal(prog.spans.length, 4);
  assert.deepEqual(prog.spans.map((s) => rShow(s.onset)), ['0', '1/2', '1', '3/2']);
  assert.deepEqual(prog.spans.map((s) => rShow(s.duration)), ['1/2', '1/2', '1/2', '1/2']);
  assert.equal(rShow(prog.total), '2');
  assert.deepEqual(prog.spans.map((s) => s.chord), [[60, 64, 67], [69, 72, 76], [65, 69, 72], [67, 71, 74]]);
  assert.throws(() => M.buildProgression([{ degree: 0, duration: rat(0) }], { root: 0, intervals: MAJOR_12, octaveSteps: 12 }), /strictly positive/);
  assert.throws(() => M.scaleChordSteps(0, [0, 2, 2], 12, 0), /strictly ascending/);
  assert.throws(() => M.scaleChordSteps(0, [0, 12], 12, 0), /outside/);
  assert.throws(() => M.scaleChordSteps(0, MAJOR_12, 12, 0, [0, 2, 1]), /strictly ascending/);
});

function permutations(arr) {
  if (arr.length <= 1) return [arr.slice()];
  const out = [];
  arr.forEach((v, i) => {
    for (const rest of permutations(arr.slice(0, i).concat(arr.slice(i + 1)))) out.push([v, ...rest]);
  });
  return out;
}
function bruteMinCost(from, to) {
  let best = Infinity;
  for (const p of permutations(to)) {
    const cost = from.reduce((s, f, i) => s + Math.abs(f - p[i]), 0);
    if (cost < best) best = cost;
  }
  return best;
}

test('voiceLead: exact L1 optimum equals brute-force permutations; transposition/reflection/scaling laws', () => {
  let seed = 123456789;
  const rnd = (n) => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % n; };
  for (let t = 0; t < 150; t++) {
    const n = 1 + rnd(5);
    const from = Array.from({ length: n }, () => -12 + rnd(48));
    const to = Array.from({ length: n }, () => -12 + rnd(48));
    const res = M.voiceLead(from, to);
    assert.equal(res.cost, bruteMinCost(from, to), `from=${from} to=${to}`);
    const k = 7;
    assert.equal(M.voiceLead(from.map((x) => x + k), to.map((x) => x + k)).cost, res.cost);
    assert.equal(M.voiceLead(from.map((x) => -x), to.map((x) => -x)).cost, res.cost);
    assert.equal(M.voiceLead(from.map((x) => x * 3), to.map((x) => x * 3)).cost, res.cost * 3);
  }
  assert.equal(M.voiceLead([60, 64, 67], [60, 64, 67]).cost, 0);
  assert.equal(M.voiceLead([60, 64, 67], [69, 72, 76]).cost, 26);
  assert.throws(() => M.voiceLead([60], [60, 64]), /equal voice counts/);
});

function bruteCompactCost(prev, pcs, S) {
  let best = Infinity;
  for (const perm of permutations(pcs)) {
    let cost = 0;
    for (let i = 0; i < prev.length; i++) {
      let bestVoice = Infinity;
      for (let k = -3; k <= 3; k++) {
        const cand = perm[i] + k * S;
        bestVoice = Math.min(bestVoice, Math.abs(cand - prev[i]));
      }
      cost += bestVoice;
    }
    if (cost < best) best = cost;
  }
  return best;
}

test('compactVoiceLead: exact bounded octave-nearest assignment, common-tone economy, independent brute-force check', () => {
  const cToAm = M.compactVoiceLead([60, 64, 67], [69, 72, 76], 12);
  assert.equal(cToAm.cost, 2);
  assert.deepEqual(cToAm.to, [60, 64, 69]);
  assert.equal(cToAm.evaluated, 6);
  // tie prefers the lower octave placement: target 6 equidistant from 0 and 12
  assert.equal(M.compactVoiceLead([6], [0], 12).to[0], 0);
  // S=19 works with no 12-EDO assumption
  const nine = M.compactVoiceLead([0, 6, 11], [19, 22, 25], 19);
  assert.ok(nine.cost <= 10);
  assert.equal(nine.cost, bruteCompactCost([0, 6, 11], [19 % 19, 22 % 19, 25 % 19], 19));

  let seed = 987654321;
  const rnd = (n) => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % n; };
  for (const S of [12, 19, 31]) {
    for (let t = 0; t < 40; t++) {
      const n = 1 + rnd(4);
      const prev = Array.from({ length: n }, () => rnd(2 * S) - S);
      const target = Array.from({ length: n }, () => rnd(S));
      const res = M.compactVoiceLead(prev, target, S);
      assert.equal(res.cost, bruteCompactCost(prev, target.map((x) => x % S), S), `S=${S} prev=${prev} target=${target}`);
      assert.equal(res.to.length, n);
      // every emitted step is congruent to a target pitch class
      const pcs = target.map((x) => ((x % S) + S) % S).sort((a, b) => a - b);
      const got = res.to.map((x) => ((x % S) + S) % S).sort((a, b) => a - b);
      assert.deepEqual(got, pcs);
    }
  }
  assert.throws(() => M.compactVoiceLead([0, 1, 2, 3, 4, 5, 6], [0, 1, 2, 3, 4, 5, 6], 12), /bounded to 6/);
  assert.throws(() => M.compactVoiceLead([0, 4, 7], [0, 4], 12), /equal voice counts/);
});

test('voiceLeadProgression: I-vi-IV-V voice-led accompaniment, exact spans/patterns, economical vs naive', () => {
  const entries = [
    { degree: 0, duration: rat(1, 2) },
    { degree: 5, duration: rat(1, 2) },
    { degree: 3, duration: rat(1, 2) },
    { degree: 4, duration: rat(1, 2) },
  ];
  const opts = { root: 60, intervals: MAJOR_12, octaveSteps: 12, shape: [0, 2, 4] };
  const res = M.voiceLeadProgression(entries, opts);
  assert.equal(rShow(res.totalDuration), '2');
  assert.equal(res.voices.length, 3);
  assert.equal(res.movements.length, 4);
  assert.deepEqual(res.movements.map((m) => m.cost), [0, 2, 1, 6]);
  assert.equal(res.totalCost, 9);
  for (const v of res.voices) {
    assert.equal(v.pattern.length, 4);
    assert.deepEqual(v.pattern.map((s) => rShow(s.duration)), ['1/2', '1/2', '1/2', '1/2']);
    assert.ok(v.pattern.every((s) => s.value.kind === 'note' && s.value.value === 1));
    assert.ok(rEq(C.totalDuration(v.pattern), rat(2)));
  }
  // every voice step belongs to the chord at that span
  res.voices.forEach((v) => v.steps.forEach((step, j) => {
    assert.ok(res.spans[j].pcs.includes(((step % 12) + 12) % 12), `voice ${v.index} span ${j}`);
  }));
  // naive close-position chords cost much more (no octave-adaptive voicing)
  let naive = 0;
  for (let j = 1; j < res.spans.length; j++) naive += M.voiceLead(res.spans[j - 1].chord, res.spans[j].chord).cost;
  assert.equal(naive, 43);
  assert.ok(res.totalCost < naive);

  // same combinators in 19-EDO diatonic scale: no 12-EDO assumption, exact timing identical pattern
  const res19 = M.voiceLeadProgression(entries, { root: 0, intervals: DIATONIC_19, octaveSteps: 19, shape: [0, 2, 4] });
  assert.equal(rShow(res19.totalDuration), '2');
  assert.equal(res19.voices.length, 3);
  res19.voices.forEach((v) => v.steps.forEach((step, j) => {
    const info = M.degreeOfStep(0, DIATONIC_19, 19, step);
    assert.ok(info && res19.spans[j].pcs.includes(((step % 19) + 19) % 19));
  }));
  assert.equal(res19.totalCost, res19.movements.reduce((s, m) => s + m.cost, 0));
  assert.throws(() => M.voiceLeadProgression(entries, { root: 60, intervals: MAJOR_12, octaveSteps: 12, shape: [0, 2, 4, 6, 0, 1, 2] }), /strictly ascending/);
});

test('integration: stacked melody + voice-led harmony remains JSON-safe exact rational timing', () => {
  const melody = [
    C.noteSegment(72, 1, rat(1, 4)), C.noteSegment(76, 1, rat(1, 4)),
    C.noteSegment(79, 1, rat(1, 8)), C.noteSegment(76, 1, rat(1, 8)),
    C.noteSegment(72, 1, rat(1, 8)), C.restSegment(rat(1, 8)),
    C.noteSegment(79, 1, rat(1, 4)), C.noteSegment(76, 1, rat(1, 4)),
    C.noteSegment(74, 1, rat(1, 8)), C.noteSegment(76, 1, rat(1, 8)),
    C.noteSegment(72, 1, rat(1, 4)),
  ];
  const acc = M.accentSegments(melody, {
    meter: METER_44, gain: 0.35, scaleGain: 0.2,
    scale: { root: 60, intervals: MAJOR_12, octaveSteps: 12, degreeWeights: [1, 0.15, 0.45, 0.15, 0.7, 0.1, 0.1] },
  });
  const shaped = M.shapePhrases(acc, {
    breath: rat(1, 8),
    contour: [{ at: rat(0), value: 0.75 }, { at: rat(1, 2), value: 1.2 }, { at: rat(1), value: 0.8 }],
  });
  assert.deepEqual(sigTiming(shaped), sigTiming(melody));
  const res = M.voiceLeadProgression([
    { degree: 0, duration: rat(1, 2) }, { degree: 5, duration: rat(1, 2) },
    { degree: 3, duration: rat(1, 2) }, { degree: 4, duration: rat(1, 2) },
  ], { root: 60, intervals: MAJOR_12, octaveSteps: 12, shape: [0, 2, 4] });
  const melodyTrace = C.onsets(shaped);
  const voiceTraces = res.voices.map((v) => C.onsets(v.pattern));
  const combined = C.stackEvents(melodyTrace, ...voiceTraces);
  assert.equal(combined.length, melody.length + 3 * 4);
  for (let i = 1; i < combined.length; i++) assert.ok(rCmp(combined[i - 1].onset, combined[i].onset) <= 0);
  const round = JSON.parse(JSON.stringify(combined));
  assert.deepEqual(round, combined);
  assert.equal(round[0].onset.n, 0);
  assert.equal(round[0].duration.d, 4);
  assert.ok(combined.every((e) => rEq(C.totalDuration([C.segment(e.value, e.duration)]), e.duration)));
  // every note value remains finite positive after accent+phrase composition
  assert.ok(shaped.filter((s) => s.value.kind === 'note').every((s) => Number.isFinite(s.value.value) && s.value.value > 0));
});

test('transform compatibility: rotate/reverse/scaleTime/withPitches preserve segment contract', () => {
  const base = [
    C.noteSegment(0, 1, rat(1, 4)), C.restSegment(rat(1, 8)),
    C.noteSegment(4, 0.5, rat(1, 8)), C.noteSegment(7, 1, rat(1, 2)),
  ];
  assert.ok(rEq(C.totalDuration(base), rat(1)));
  const rot = C.rotateSegments(base, 5);
  const rev = C.reverseSegments(base);
  assert.ok(rEq(C.totalDuration(rot), rat(1)));
  assert.ok(rEq(C.totalDuration(rev), rat(1)));
  assert.deepEqual(valueMultiset(rot), valueMultiset(base));
  assert.deepEqual(valueMultiset(rev), valueMultiset(base));
  assert.notDeepEqual(sigTiming(rot), sigTiming(base));
  const scaled = C.scaleTime(base, rat(3, 2));
  assert.ok(rEq(C.totalDuration(scaled), rat(3, 2)));
  const filled = C.withPitches(base, [60, 64, 67]);
  assert.deepEqual(filled.map((s) => s.value.kind === 'note' ? s.value.step : 'R'), [60, 'R', 64, 67]);
  assert.equal(filled[0].value.value, 1);
  assert.equal(filled[2].value.value, 0.5);
  // euclid value convention remains 1 for notes and 0 for rests
  const e = C.euclidSegments(3, 8, rat(1), [60, 64, 67]);
  assert.equal(e.filter((s) => s.value.kind === 'note').length, 3);
  assert.ok(e.every((s) => s.value.kind === 'note' ? s.value.value === 1 : s.value.value === 0));
});

test('edge/fail-closed: invalid options rejected even for empty patterns; mutable data is revalidated', () => {
  assert.throws(() => M.accentSegments([], { meter: { bar: rat(1), levels: [] } }), /positive/);
  assert.throws(() => M.accentSegments([C.restSegment(rat(1))], { meter: METER_44, gain: -1 }), /non-negative/);
  assert.throws(() => M.accentFactorAt(rat(0), 60, { meter: METER_44, scale: { root: 0, intervals: MAJOR_12, octaveSteps: 12, degreeWeights: [1] } }), /degreeWeights/);
  const m = { bar: rat(1), levels: [{ grid: rat(1), weight: 1 }] };
  assert.equal(M.metricWeight(rat(0), m), 1);
  m.levels.push({ grid: rat(1, 2), weight: 2 });
  assert.equal(M.metricWeight(rat(1, 2), m), 2); // mutated meter observed, no stale cache
  assert.deepEqual(M.splitPhrases([], { breath: rat(1, 8) }), []);
  assert.deepEqual(M.shapePhrases([], { breath: rat(1, 8), contour: [{ at: rat(0), value: 1 }, { at: rat(1), value: 1 }] }), []);
  const emptyProg = M.voiceLeadProgression([], { root: 0, intervals: MAJOR_12, octaveSteps: 12 });
  assert.equal(emptyProg.spans.length, 0);
  assert.equal(emptyProg.voices.length, 0);
  assert.equal(rShow(emptyProg.totalDuration), '0');
  assert.deepEqual(M.compactVoiceLead([], [], 12), { cost: 0, to: [], evaluated: 1 });
  // phrase with a single note has exact start/end and progress 0 at its onset
  const single = M.splitPhrases([C.noteSegment(60, 1, rat(1, 4))], { breath: rat(1, 8) });
  assert.equal(single.length, 1);
  assert.equal(rShow(single[0].start), '0');
  assert.equal(rShow(single[0].end), '1/4');
  const shapedSingle = M.shapePhrases([C.noteSegment(60, 1, rat(1, 4))], {
    breath: rat(1, 8),
    contour: [{ at: rat(0), value: 0.5 }, { at: rat(1), value: 1.5 }],
  });
  assert.equal(shapedSingle[0].value.value, 0.5);
  // explicit meter phase rotates the bar origin
  const phased = { bar: rat(1), phase: rat(1, 4), levels: [{ grid: rat(1), weight: 5 }] };
  assert.equal(M.metricWeight(rat(1, 4), phased), 5);
  assert.equal(M.metricWeight(rat(0), phased), 0);
});
