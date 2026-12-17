import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  C, M3, rat, rAdd, rSub, rMul, rDiv, rCmp, rEq, rShow, rToNumber, rPair,
  noteSegment, restSegment, totalDuration, onsets,
  makeEvent, sortEvents, eventsDigest, EDO, JUST12, assertTuning,
} from './common.mjs';
import * as V from './voices.mjs';
import * as MO from './motifs.mjs';
import * as A from './articulation.mjs';
import * as T from './tracker.mjs';
import * as L from './live.mjs';
import * as W from './wav.mjs';
import * as P from './pieces.mjs';
import * as O from './oracle.mjs';

function rng(seed) {
  let s = seed >>> 0;
  return (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s % n; };
}

test('common: Event contract, tuning explicitness, sorting and digest', () => {
  const tuning = EDO(19);
  const e = makeEvent({ track: 'lead', onset: rat(1, 4), duration: rat(1, 4), step: 25, velocity: 0.8, instrument: 'pulse', tuning });
  assert.equal(rShow(e.onset), '1/4');
  assert.equal(rShow(e.gate), '1/4');
  assert.deepEqual(e.tuning, { kind: 'edo', name: '19-EDO', steps: 19 });
  assert.deepEqual(Object.keys(e).sort(), ['duration', 'gate', 'instrument', 'onset', 'step', 'track', 'tuning', 'velocity']);
  assert.throws(() => makeEvent({ track: '', onset: rat(0), duration: rat(1), step: 0 }), /track/);
  assert.throws(() => makeEvent({ track: 'a', onset: rat(-1, 4), duration: rat(1), step: 0 }), /non-negative/);
  assert.throws(() => makeEvent({ track: 'a', onset: rat(0), duration: rat(1, 4), gate: rat(1, 2), step: 0 }), /gate cannot exceed/);
  assert.throws(() => makeEvent({ track: 'a', onset: rat(0), duration: rat(1), step: 0, tuning: { kind: 'edo' } }), /steps/);
  assert.throws(() => assertTuning(null), /never defaulted/);
  const a = makeEvent({ track: 'a', onset: rat(1, 2), duration: rat(1, 4), step: 60 });
  const b = makeEvent({ track: 'b', onset: rat(0), duration: rat(1, 4), step: 64 });
  const sorted = sortEvents([a, b]);
  assert.equal(sorted[0].track, 'b');
  const d1 = eventsDigest([a, b]);
  const d2 = eventsDigest([b, a]);
  assert.equal(d1, d2);
  assert.match(d1, /^[0-9a-f]{16}$/);
  const b2 = makeEvent({ ...b, velocity: 0.5 });
  assert.notEqual(eventsDigest([a, b]), eventsDigest([a, b2]));
  // JUST12 re-export usable
  assert.equal(assertTuning(JUST12()).kind, 'just');
});

test('voices: validation, register/leap constraints, order, bounded candidates', () => {
  assert.throws(() => V.validateVoices([{ id: 'a', step: 60, min: 60, max: 64 }, { id: 'a', step: 64, min: 60, max: 64 }]), /duplicate/);
  assert.throws(() => V.validateVoices([{ id: 'a', step: 50, min: 60, max: 64 }]), /outside register/);
  assert.throws(() => V.validateVoices(Array.from({ length: 7 }, (_, i) => ({ id: `v${i}`, step: 60, min: 0, max: 120 }))), /bounded to 6/);
  assert.throws(() => V.voiceLeadingBound([{ id: 'a', step: 0, min: 0, max: 100 }], [0], 1), /exceeds bound 8/);

  // C major -> A minor: baseline [60,64,69] violates soprano max 68; constrained is feasible and more costly.
  const voices = [
    { id: 'bass', step: 60, min: 55, max: 60, maxLeap: 3 },
    { id: 'alto', step: 64, min: 56, max: 66, maxLeap: 4 },
    { id: 'soprano', step: 67, min: 64, max: 68, maxLeap: 3 },
  ];
  const cmp = V.compareConstrained(voices, [69, 72, 76], 12, { enforceOrder: true });
  assert.equal(cmp.baseline.cost, 2);
  assert.deepEqual(cmp.baseline.to, [60, 64, 69]);
  assert.equal(cmp.baseline.violations.length, 1);
  assert.equal(cmp.baseline.violations[0].kind, 'register');
  assert.equal(cmp.constrained.ok, true);
  assert.ok(cmp.constrained.cost > cmp.baseline.cost);
  assert.deepEqual(cmp.constrained.to, [57, 60, 64]);
  assert.ok(cmp.constrained.statesEvaluated <= cmp.constrained.bound.worstTransitions);
  assert.ok(cmp.constrained.cost <= cmp.constrained.bound.worstCostPerTransition);

  // order constraint rejects descending candidates; maxLeap constraint rejects far jumps
  const ordered = V.constrainedVoiceLead([{ id: 'low', step: 60, min: 48, max: 84 }, { id: 'high', step: 67, min: 48, max: 84 }], [67, 60], 12, { enforceOrder: true });
  assert.equal(ordered.ok, true);
  assert.ok(ordered.to[0] < ordered.to[1]);
  const leapFail = V.constrainedVoiceLead([{ id: 'a', step: 60, min: 48, max: 84, maxLeap: 0 }], [61], 12);
  assert.equal(leapFail.ok, false);
  assert.equal(leapFail.reason, 'NO_FEASIBLE_REGISTER_CANDIDATE');
  const orderFail = V.constrainedVoiceLead([
    { id: 'low', step: 60, min: 60, max: 60, maxLeap: 0 },
    { id: 'high', step: 48, min: 48, max: 48, maxLeap: 0 },
  ], [60, 48], 12, { enforceOrder: true });
  assert.equal(orderFail.ok, false);
});

test('voices: differential oracle over seeded registers/leaps/order across 12/19/31-EDO', () => {
  const rnd = rng(424242);
  let feasible = 0;
  let infeasible = 0;
  for (const S of [12, 19, 31]) {
    for (let t = 0; t < 40; t++) {
      const n = 1 + rnd(4);
      const voices = [];
      for (let i = 0; i < n; i++) {
        const step = rnd(3 * S) - S;
        const min = step - rnd(2 * S);
        const max = step + rnd(2 * S);
        const maxLeap = rnd(3) === 0 ? null : rnd(2 * S);
        voices.push({ id: `v${i}`, step, min, max, maxLeap });
      }
      const target = Array.from({ length: n }, () => rnd(4 * S) - S);
      const options = { enforceOrder: rnd(2) === 0 };
      const proto = V.constrainedVoiceLead(voices, target, S, options);
      const oracle = O.oracleVoiceLead(voices, target, S, options);
      assert.equal(proto.ok, oracle.ok, `S=${S} voices=${JSON.stringify(voices)} target=${target} opt=${JSON.stringify(options)}`);
      if (proto.ok) {
        feasible++;
        assert.equal(proto.cost, oracle.cost);
        assert.deepEqual(proto.to, oracle.to);
        assert.ok(proto.cost <= proto.bound.worstCostPerTransition);
        assert.ok(proto.statesEvaluated <= proto.bound.worstTransitions);
      } else {
        infeasible++;
        assert.equal(proto.cost, null);
      }
    }
  }
  assert.ok(feasible > 20 && infeasible > 0, `feasible=${feasible} infeasible=${infeasible}`);
});

test('voices: baseline feasible => constrained matches baseline optimal cost', () => {
  const rnd = rng(777);
  for (let t = 0; t < 40; t++) {
    const n = 1 + rnd(3);
    const S = [12, 19, 31][rnd(3)];
    const voices = [];
    for (let i = 0; i < n; i++) {
      const step = rnd(3 * S) - S;
      voices.push({ id: `v${i}`, step, min: step - 3 * S, max: step + 3 * S, maxLeap: null });
    }
    const target = Array.from({ length: n }, () => rnd(4 * S) - S);
    const cmp = V.compareConstrained(voices, target, S, {});
    assert.equal(cmp.baseline.violations.length, 0);
    assert.equal(cmp.constrained.ok, true);
    assert.equal(cmp.constrained.cost, cmp.baseline.cost);
    assert.ok(cmp.constrained.cost >= 0);
  }
});

test('voices: constrained I-vi-IV-V progression and stated bounds', () => {
  const entries = [
    { degree: 0, duration: rat(1, 2) }, { degree: 5, duration: rat(1, 2) },
    { degree: 3, duration: rat(1, 2) }, { degree: 4, duration: rat(1, 2) },
  ];
  const res = V.constrainedProgression(entries, {
    root: 60, intervals: P.MAJOR_12, octaveSteps: 12, shape: [0, 2, 4],
    voices: P.ETUDE_VOICES, enforceOrder: true,
  });
  assert.equal(res.ok, true);
  assert.equal(res.totalCost, 17);
  assert.equal(res.baseline.totalCost, 9);
  assert.equal(res.baseline.violations.length, 2);
  assert.deepEqual(res.movements.map((m) => m.to), [[60, 64, 67], [57, 60, 64], [57, 60, 65], [59, 62, 67]]);
  assert.ok(res.totalStates <= res.bound.worstTransitionsTotal);
  assert.ok(res.totalCost <= res.bound.worstCostTotal);
  for (const v of res.voices) {
    assert.equal(v.pattern.length, 4);
    assert.ok(v.pattern.every((s) => rEq(s.duration, rat(1, 2))));
  }
  // every constrained transition satisfies register/maxLeap/order from own initial voices
  let prev = P.ETUDE_VOICES.map((v) => v.step);
  res.movements.forEach((m, j) => {
    const specNow = P.ETUDE_VOICES.map((v, i) => ({ ...v, step: prev[i] }));
    assert.deepEqual(V.countViolations(specNow, m.to, { enforceOrder: true }), [], `transition ${j}`);
    prev = m.to;
  });
  // infeasible progression reported atomically
  const frozen = P.ETUDE_VOICES.map((v) => ({ ...v, maxLeap: 0 }));
  const bad = V.constrainedProgression([
    { degree: 0, duration: rat(1, 2) }, { degree: 5, duration: rat(1, 2) },
  ], { root: 60, intervals: P.MAJOR_12, octaveSteps: 12, shape: [0, 2, 4], voices: frozen, enforceOrder: true });
  assert.equal(bad.ok, false);
  assert.equal(bad.failedAt, 1);
  assert.ok(['INFEASIBLE', 'NO_FEASIBLE_REGISTER_CANDIDATE'].includes(bad.reason));
  assert.equal(bad.movements.length, 1);
});

test('motifs: differential oracle, duration/value invariants, group laws, diatonic explicit S', () => {
  const motif = [
    noteSegment(60, 0.8, rat(1, 4)), restSegment(rat(1, 8)),
    noteSegment(64, 1, rat(1, 4)), noteSegment(67, 1, rat(1, 2)),
  ];
  const opSets = [
    [{ kind: 'transpose', steps: 5 }],
    [{ kind: 'invert', axis: 62 }],
    [{ kind: 'retrograde' }],
    [{ kind: 'augment', factor: rat(1, 2) }],
    [{ kind: 'rotate', by: 7 }],
    [{ kind: 'diatonic', root: 60, intervals: P.MAJOR_12, octaveSteps: 12, degreeShift: 3 }],
    [{ kind: 'retrograde' }, { kind: 'diatonic', root: 0, intervals: P.DIATONIC_19, octaveSteps: 19, degreeShift: -2 }],
    [{ kind: 'augment', factor: rat(3, 2) }, { kind: 'rotate', by: -1 }, { kind: 'invert', axis: 60 }],
  ];
  const motif19 = motif.map((s) => s.value.kind === 'rest' ? s : noteSegment(
    M3.scaleDegreeStep(0, P.DIATONIC_19, 19, s.value.step - 50), s.value.value, s.duration,
  ));
  for (const base of [motif, motif19]) {
    for (const ops of opSets) {
      // skip 12-EDO diatonic op on 19-EDO motif (steps may not be in scale) except all-scale transposed fixture
      if (base === motif19 && ops.some((o) => o.kind === 'diatonic' && o.octaveSteps === 12)) continue;
      if (base === motif && ops.some((o) => o.kind === 'diatonic' && o.octaveSteps === 19)) continue;
      const got = MO.developMotif(base, ops);
      const want = O.oracleMotif(base, ops);
      assert.deepEqual(got.map((s) => ({ value: s.value, duration: s.duration })), want);
      const expectedAug = ops.filter((o) => o.kind === 'augment').reduce((acc, o) => rMul(acc, o.factor), rat(1));
      assert.ok(rEq(totalDuration(got), rMul(totalDuration(base), expectedAug)));
      const notesIn = base.filter((s) => s.value.kind === 'note').map((s) => s.value.value).sort();
      const notesOut = got.filter((s) => s.value.kind === 'note').map((s) => s.value.value).sort();
      assert.deepEqual(notesOut, notesIn);
    }
  }
  assert.deepEqual(MO.developMotif(MO.developMotif(motif, [{ kind: 'retrograde' }]), [{ kind: 'retrograde' }]).map((s) => s.value),
    motif.map((s) => s.value));
  assert.deepEqual(MO.developMotif(MO.developMotif(motif, [{ kind: 'invert', axis: 60 }]), [{ kind: 'invert', axis: 60 }]).map((s) => s.value),
    motif.map((s) => s.value));
  // diatonic shift by scale length equals transpose by S for scale tones
  const scaleTones = [noteSegment(60, 1, rat(1, 4)), noteSegment(67, 1, rat(1, 4)), restSegment(rat(1, 4))];
  assert.deepEqual(
    MO.diatonicShiftSegments(scaleTones, { root: 60, intervals: P.MAJOR_12, octaveSteps: 12, degreeShift: 7 }).map((s) => s.value),
    C.transposeSegments(scaleTones, 12).map((s) => s.value),
  );
  assert.throws(() => MO.diatonicShiftSegments([noteSegment(61, 1, rat(1, 4))], { root: 60, intervals: P.MAJOR_12, octaveSteps: 12, degreeShift: 1 }), /not in the explicit scale/);
  assert.throws(() => MO.developMotif(motif, [{ kind: 'nope' }]), /unknown motif op/);
});

test('motifs: sequence exact duration, repeats, gap and bounds', () => {
  const motif = [noteSegment(60, 1, rat(1, 4)), noteSegment(64, 1, rat(1, 4))];
  const seq = MO.motifSequence(motif, [
    { ops: [] }, { ops: [{ kind: 'retrograde' }], repeat: 2 },
  ], { gap: rat(1, 8) });
  // 3 occurrences each 1/2, gaps between 3 items: 2 gaps of 1/8 => 3/2 + 1/4 = 7/4
  assert.ok(rEq(totalDuration(seq), rat(7, 4)));
  assert.equal(seq.length, 3 * 2 + 2);
  assert.ok(seq.some((s) => s.value.kind === 'rest' && rEq(s.duration, rat(1, 8))));
  assert.throws(() => MO.motifSequence(motif, [{ repeat: 0 }]), /repeat/);
  assert.throws(() => MO.motifSequence(motif, [{ repeat: 65 }]), /repeat/);
});

test('articulation: exact gates, velocity accents, segmentsToEvents, presets', () => {
  const pat = [
    noteSegment(60, 0.8, rat(1, 4)),
    restSegment(rat(1, 8)),
    noteSegment(64, 1, rat(1, 2)),
  ];
  const tuning = EDO(12);
  const evs = A.segmentsToEvents(pat, { track: 'lead', instrument: 'pulse', tuning, articulation: 'staccato' });
  assert.equal(evs.length, 2);
  assert.equal(rShow(evs[0].onset), '0');
  assert.equal(rShow(evs[0].duration), '1/4');
  assert.equal(rShow(evs[0].gate), '1/8'); // staccato gate 1/2 exact
  assert.equal(rShow(evs[1].onset), '3/8');
  assert.equal(rShow(evs[1].gate), '1/4');
  assert.ok(Math.abs(evs[0].velocity - 0.8) < 1e-15);
  assert.equal(evs[0].instrument, 'pulse');
  assert.deepEqual(evs[0].tuning, { kind: 'edo', name: '12-EDO', steps: 12 });
  assert.throws(() => A.segmentsToEvents(pat, { track: 'x', pickup: rat(-1, 4) }), /non-negative/);
  const marc = A.applyArticulationToEvents(evs, 'marcato');
  assert.equal(rShow(marc[0].gate), '3/16');
  assert.ok(Math.abs(marc[0].velocity - 0.8 * 1.2) < 1e-12);
  assert.equal(rShow(marc[0].duration), '1/4'); // duration preserved; only gate/velocity change
  assert.ok(rEq(marc[0].onset, evs[0].onset));
  const custom = A.resolveArticulation({ gate: rat(2, 3), accent: 0.9 });
  assert.equal(custom.name, 'custom');
  assert.throws(() => A.resolveArticulation({ gate: rat(3, 2) }), /<= 1/);
  assert.throws(() => A.resolveArticulation('unknown'), /unknown articulation/);
});

test('envelopes: exact rational boundaries, oracle agreement, seconds render function', () => {
  const env = { attack: rat(1, 8), decay: rat(1, 8), sustain: 0.5, release: rat(1, 4) };
  assert.equal(A.envelopeValueAt(env, rat(0), rat(1)), 0);
  assert.equal(A.envelopeValueAt(env, rat(1, 8), rat(1)), 1);
  assert.equal(A.envelopeValueAt(env, rat(1, 4), rat(1)), 0.5);
  assert.equal(A.envelopeValueAt(env, rat(1, 2), rat(1)), 0.5); // held sustain
  assert.equal(A.envelopeValueAt(env, rat(1), rat(1)), 0.5); // release starts at gate
  assert.equal(A.envelopeValueAt(env, rat(9, 8), rat(1)), 0.25); // halfway release
  assert.equal(A.envelopeValueAt(env, rat(3, 2), rat(1)), 0); // past release
  assert.equal(rShow(A.envelopeTotalDuration(env, rat(1))), '5/4');
  const zeroRel = { attack: rat(0), decay: rat(0), sustain: 0.7, release: rat(0) };
  assert.equal(A.envelopeValueAt(zeroRel, rat(0), rat(1)), 0.7);
  assert.equal(A.envelopeValueAt(zeroRel, rat(1), rat(1)), 0);
  assert.throws(() => A.validateEnvelope({ attack: rat(0), decay: rat(0), sustain: 1.2, release: rat(0) }), /sustain/);
  assert.throws(() => A.validateEnvelope({ attack: rat(-1), decay: rat(0), sustain: 0.5, release: rat(0) }), /non-negative/);
  const rnd = rng(2026);
  for (let t = 0; t < 60; t++) {
    const a = rnd(4), d = rnd(4), r = rnd(5);
    const e = { attack: rat(a, 8), decay: rat(d, 8), sustain: rnd(101) / 100, release: rat(r, 8) };
    const gate = rat(1 + rnd(8), 8);
    const tt = rat(rnd(24), 8);
    const got = A.envelopeValueAt(e, tt, gate);
    const want = O.oracleEnvelope(e, tt, gate);
    assert.ok(Number.isFinite(got) && got >= 0 && got <= 1);
    assert.ok(Math.abs(got - want) < 1e-12, `env=${JSON.stringify(e)} t=${rShow(tt)} g=${rShow(gate)} got=${got} want=${want}`);
    const sec = A.envelopeValueSeconds(e, rToNumber(tt) * 2, rToNumber(gate) * 2, 2);
    assert.ok(Math.abs(sec - got) < 1e-12);
  }
});

test('tracker: four-track construction, validation, oracle expansion and grid cells', () => {
  const tuning = EDO(19);
  const inst = [
    { id: 'pulse', wave: 'pulse', duty: 0.25, gain: 0.2, envelope: { attack: rat(0), decay: rat(1, 16), sustain: 0.4, release: rat(1, 32) } },
    { id: 'tri', wave: 'triangle', gain: 0.3, envelope: { attack: rat(0), decay: rat(1, 16), sustain: 0.6, release: rat(1, 32) } },
  ];
  const cellsA = [ { step: 0, articulation: 'staccato' }, null, { step: 6, velocity: 0.5, duration: rat(1, 8) }, null ];
  const cellsB = [ null, { step: 11, gate: rat(1, 16) }, null, null ];
  const pattern = T.createTrackerPattern({
    rows: 4, rowDuration: rat(1, 16), instruments: inst,
    tracks: [
      { id: 'a', instrument: 'pulse', tuning, cells: cellsA },
      { id: 'b', instrument: 'tri', tuning: EDO(12), cells: cellsB },
    ],
  });
  assert.ok(rEq(pattern.duration, rat(1, 4)));
  assert.equal(pattern.events.length, 3);
  assert.deepEqual(pattern.events, O.oracleTrackerEvents(pattern));
  assert.equal(rShow(pattern.events[0].gate), '1/32'); // staccato 1/2 of 1/16
  assert.equal(rShow(pattern.events[1].onset), '1/16');
  assert.equal(rShow(pattern.events[1].gate), '1/16');
  assert.equal(pattern.events[0].tuning.steps, 19);
  assert.equal(pattern.events[1].tuning.steps, 12);
  assert.equal(rShow(pattern.events[2].gate), '1/8');
  assert.throws(() => T.createTrackerPattern({ rows: 4, rowDuration: rat(1, 16), instruments: inst, tracks: [1, 2, 3, 4, 5].map((i) => ({ id: `t${i}`, instrument: 'pulse', tuning, cells: [null, null, null, null] })) }), /1\.\.4/);
  assert.throws(() => T.createTrackerPattern({ rows: 4, rowDuration: rat(1, 16), instruments: inst, tracks: [{ id: 'a', instrument: 'missing', tuning, cells: [null, null, null, null] }] }), /unknown instrument/);
  assert.throws(() => T.createTrackerPattern({ rows: 4, rowDuration: rat(1, 16), instruments: inst, tracks: [{ id: 'a', instrument: 'pulse', tuning, cells: [{ step: 0, articulation: 'staccato', gate: rat(1, 32) }, null, null, null] }] }), /not both/);
  assert.throws(() => T.createTrackerPattern({ rows: 2, rowDuration: rat(1, 16), instruments: inst, tracks: [{ id: 'a', instrument: 'pulse', tuning, cells: [{ step: 0, duration: rat(1, 4) }, null] }] }), /beyond pattern duration/);

  const pat = M3.accentSegments([
    noteSegment(19, 1, rat(1, 4)), restSegment(rat(1, 8)), noteSegment(25, 1, rat(1, 8)),
  ], { meter: P.METER_44, gain: 0.3, scaleGain: 0 });
  const cells = T.cellsFromSegments(pat, { rowDuration: rat(1, 16), articulation: 'staccato' });
  assert.equal(cells.length, 8);
  assert.equal(cells[0].step, 19);
  assert.equal(cells[4], null); // rest rows 4..5
  assert.equal(cells[6].step, 25);
  assert.throws(() => T.cellsFromSegments([noteSegment(60, 1, rat(1, 12))], { rowDuration: rat(1, 16), pickup: rat(1, 32) }), /row grid/);
});

test('live replaceEventWindow: exact clipping policy and oracle differential', () => {
  const tuning = EDO(12);
  const ev = (track, on, dur, step, gate) => makeEvent({
    track, onset: on, duration: dur, step, gate, instrument: 'pulse', tuning,
  });
  const events = [
    ev('lead', rat(0), rat(1, 2), 60, rat(1, 2)),      // crosses start -> clip to 1/4
    ev('bass', rat(0), rat(1), 48, rat(1)),             // nonselected track untouched
    ev('lead', rat(1, 4), rat(1, 2), 62, rat(1, 2)),    // attack inside -> dropped
    ev('lead', rat(1, 2), rat(1, 2), 64, rat(1, 2)),    // spans end, attack inside -> dropped
    ev('lead', rat(1), rat(1, 4), 67, rat(1, 4)),       // at end -> untouched
  ];
  const replacement = [
    ev('lead', rat(0), rat(1, 4), 72, rat(1, 4)),
    ev('lead', rat(1, 4), rat(1, 2), 76, rat(1, 2)),    // extends past end -> clipped
    ev('lead', rat(1), rat(1, 4), 79, rat(1, 4)),       // completely beyond end -> dropped
  ];
  const edit = { start: rat(1, 4), end: rat(3, 4), tracks: ['lead'], replacement };
  const out = L.replaceEventWindow(events, edit);
  assert.deepEqual(out, O.oracleReplaceWindow(events, edit));
  const byStep = new Map(out.filter((e) => e.track === 'lead').map((e) => [e.step, e]));
  assert.equal(rShow(byStep.get(60).duration), '1/4'); // left clip at start
  assert.equal(rShow(byStep.get(60).gate), '1/4');
  assert.equal(byStep.has(62), false);
  assert.equal(byStep.has(64), false);
  assert.equal(rShow(byStep.get(72).onset), '1/4');
  assert.equal(rShow(byStep.get(76).onset), '1/2');
  assert.equal(rShow(byStep.get(76).duration), '1/4'); // clipped to window end
  assert.equal(rShow(byStep.get(76).gate), '1/4');
  assert.equal(byStep.has(79), false);
  assert.equal(rShow(byStep.get(67).onset), '1');
  const bass = out.filter((e) => e.track === 'bass');
  assert.equal(bass.length, 1);
  assert.equal(rShow(bass[0].duration), '1');
  assert.throws(() => L.replaceEventWindow(events, { ...edit, replacement: [ev('bass', rat(0), rat(1, 8), 50)] }), /outside selected/);
  assert.throws(() => L.replaceEventWindow(events, { start: rat(3, 4), end: rat(1, 4), replacement: [] }), /start must be </);
  // seeded differential across random windows/tracks
  const rnd = rng(9090);
  for (let t = 0; t < 50; t++) {
    const tracks = ['a', 'b', 'c'];
    const list = [];
    for (let k = 0; k < 8; k++) {
      const track = tracks[rnd(3)];
      const start = rnd(16);
      const dur = 1 + rnd(6);
      list.push(ev(track, rat(start, 16), rat(dur, 16), 60 + k, rat(Math.max(1, dur - rnd(3)), 16)));
    }
    const ws = rnd(12), we = ws + 1 + rnd(8);
    const selected = tracks.filter(() => rnd(2) === 0);
    const filter = selected.length > 0 ? selected : null;
    const replacement = [];
    for (let k = 0; k < 3; k++) {
      const track = filter ? filter[rnd(filter.length)] : tracks[rnd(3)];
      const on = rnd(12);
      const dur = 1 + rnd(5);
      replacement.push(ev(track, rat(on, 16), rat(dur, 16), 80 + k, rat(Math.max(1, dur - 1), 16)));
    }
    const edit2 = { start: rat(ws, 16), end: rat(we, 16), tracks: filter, replacement };
    assert.deepEqual(L.replaceEventWindow(list, edit2), O.oracleReplaceWindow(list, edit2), `case ${t}`);
  }
});

test('live transactional session: stale/invalid atomic rejection, preview, undo/redo branching, history bound, replay', () => {
  const tuning = EDO(12);
  const initial = [
    makeEvent({ track: 'lead', onset: rat(0), duration: rat(1, 2), step: 60, instrument: 'pulse', tuning }),
    makeEvent({ track: 'bass', onset: rat(1, 2), duration: rat(1, 2), step: 48, instrument: 'tri', tuning }),
  ];
  const initialDigest = eventsDigest(initial);
  const s = L.createPatternSession(initial, { duration: rat(2), maxHistory: 2, maxEvents: 8 });
  assert.equal(s.head().revision, 1);
  assert.equal(s.head().digest, initialDigest);
  assert.equal(eventsDigest(initial), initialDigest); // input not mutated

  const rep = [makeEvent({ track: 'lead', onset: rat(0), duration: rat(1, 4), step: 72, instrument: 'pulse', tuning })];
  const edit = { baseRevision: 1, start: rat(1, 2), end: rat(1), tracks: ['lead'], replacement: rep };
  const prev = s.preview(edit);
  assert.equal(prev.ok, true);
  assert.equal(prev.revision, 1);
  assert.equal(s.head().revision, 1);
  assert.equal(s.head().digest, initialDigest);

  const r1 = s.submit(edit);
  assert.equal(r1.ok, true);
  assert.equal(r1.revision, 2);
  assert.notEqual(r1.digest, initialDigest);
  const digest2 = r1.digest;
  assert.equal(s.head().revision, 2);

  // stale revision rejected, no state change
  const stale = s.submit({ ...edit, baseRevision: 1 });
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'STALE_REVISION');
  assert.equal(s.head().revision, 2);
  assert.equal(s.head().digest, digest2);

  // invalid edit (window outside duration? negative start) rejected atomically
  const invalid = s.submit({ baseRevision: 2, start: rat(-1), end: rat(1), tracks: ['lead'], replacement: [] });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, 'INVALID_EDIT');
  assert.equal(s.head().revision, 2);
  assert.equal(s.head().digest, digest2);
  const limit = s.submit({
    baseRevision: 2, start: rat(0), end: rat(1), tracks: ['bass'],
    replacement: Array.from({ length: 9 }, (_, k) => makeEvent({ track: 'bass', onset: rat(k, 16), duration: rat(1, 16), step: 40, tuning })),
  });
  assert.equal(limit.ok, false);
  assert.equal(limit.code, 'EVENT_LIMIT');
  assert.equal(s.head().revision, 2);

  const u1 = s.undo();
  assert.equal(u1.ok, true);
  assert.equal(u1.revision, 3);
  assert.equal(s.head().digest, initialDigest);
  assert.equal(s.head().canRedo, true);
  const red = s.redo();
  assert.equal(red.ok, true);
  assert.equal(red.revision, 4);
  assert.equal(s.head().digest, digest2);
  assert.equal(s.redo().code, 'NO_REDO');
  // branch after undo truncates redo
  const u2 = s.undo();
  assert.equal(u2.ok, true);
  assert.equal(s.head().digest, initialDigest);
  const branchEdit = { baseRevision: s.head().revision, start: rat(0), end: rat(1, 2), tracks: ['lead'], replacement: [] };
  const br = s.submit(branchEdit);
  assert.equal(br.ok, true);
  assert.equal(s.head().canRedo, false);
  assert.equal(s.undo().ok, true);
  // history bound maxHistory=2: after >2 commits oldest snapshot dropped
  let rev = s.head().revision;
  for (let k = 0; k < 4; k++) {
    const res = s.submit({ baseRevision: s.head().revision, start: rat(0), end: rat(1, 16), tracks: ['lead'], replacement: [] });
    assert.equal(res.ok, true);
    rev = res.revision;
  }
  assert.ok(s.head().historySize <= 3);
  assert.equal(s.undo().ok, true);
  assert.equal(s.undo().ok, true);
  assert.equal(s.undo().code, 'NO_UNDO');

  // replay from initial with the committed operations log reproduces the live final state
  const live = s.head();
  const log = s.operations();
  const replayed = L.replayPatternSession(initial, { duration: rat(2), maxHistory: 2, maxEvents: 8 }, log);
  assert.equal(replayed.digest, live.digest);
  assert.equal(replayed.revision, live.revision);
  assert.deepEqual(replayed.events, live.events);
  assert.equal(log.filter((e) => e.op === 'replace').length, 6); // 2 commits + branch + 3? actual successful commits
});

test('live demo: replacing one bar of etude lead keeps harmony exact and preserves track isolation', () => {
  const etude = P.buildConstrainedEtude();
  const replacement = P.buildEtudeLiveReplacement();
  const s = L.createPatternSession(etude.events, { duration: etude.duration, maxHistory: 8, maxEvents: 256 });
  const before = s.head();
  const originalHarmony = sortEvents(before.events.filter((e) => e.track !== 'lead'));
  const originalLeadEarly = sortEvents(before.events.filter((e) => e.track === 'lead' && rCmp(e.onset, rat(1)) < 0));
  const edit = { baseRevision: 1, start: rat(1), end: rat(2), tracks: ['lead'], replacement };
  const res = s.submit(edit);
  assert.equal(res.ok, true);
  const after = s.head();
  const afterHarmony = sortEvents(after.events.filter((e) => e.track !== 'lead'));
  const afterLeadEarly = sortEvents(after.events.filter((e) => e.track === 'lead' && rCmp(e.onset, rat(1)) < 0));
  assert.deepEqual(afterHarmony, originalHarmony);
  assert.deepEqual(afterLeadEarly, originalLeadEarly);
  const leadBar2 = sortEvents(after.events.filter((e) => e.track === 'lead' && rCmp(e.onset, rat(1)) >= 0));
  assert.equal(leadBar2.length, replacement.length);
  assert.ok(leadBar2.every((e) => rCmp(e.onset, rat(1)) >= 0 && rCmp(e.onset, rat(2)) < 0));
  assert.equal(rShow(leadBar2[0].onset), '1');
  assert.equal(leadBar2[0].step, replacement[0].step);
  assert.notEqual(after.digest, before.digest);
  // stale edit based on pre-swap revision rejected; undo restores exact original digest
  assert.equal(s.submit({ ...edit, baseRevision: 1 }).code, 'STALE_REVISION');
  assert.equal(s.undo().ok, true);
  assert.equal(s.head().digest, before.digest);
  assert.deepEqual(sortEvents(s.head().events), before.events);
  assert.equal(s.redo().ok, true);
  assert.equal(s.head().digest, after.digest);
});

test('wav: deterministic offline renderer header/stats, explicit tuning, error bounds', () => {
  const instruments = [
    { id: 'sine', wave: 'sine', gain: 0.4, envelope: { attack: rat(1, 128), decay: rat(1, 32), sustain: 0.5, release: rat(1, 32) } },
    { id: 'pulse', wave: 'pulse', duty: 0.25, gain: 0.3, envelope: { attack: rat(0), decay: rat(1, 64), sustain: 0.3, release: rat(1, 64) } },
  ];
  const evs = [
    makeEvent({ track: 'a', onset: rat(0), duration: rat(1, 4), step: 0, instrument: 'sine', tuning: EDO(12) }),
    makeEvent({ track: 'b', onset: rat(1, 8), duration: rat(1, 4), step: 7, instrument: 'pulse', tuning: EDO(19) }),
  ];
  const out = W.renderEventsWav(evs, { sampleRate: 8000, secondsPerUnit: 0.5, instruments });
  assert.equal(out.bytes[0], 'R'.charCodeAt(0));
  assert.equal(out.bytes[8], 'W'.charCodeAt(0));
  assert.equal(out.stats.sampleRate, 8000);
  assert.ok(out.stats.samples > 100);
  assert.ok(out.stats.rms > 0 && out.stats.peak > 0);
  assert.equal(out.bytes.length, 44 + out.stats.samples * 2);
  const out2 = W.renderEventsWav(evs, { sampleRate: 8000, secondsPerUnit: 0.5, instruments });
  assert.deepEqual(out.bytes, out2.bytes);
  // explicit tuning changes rendered bytes (19-EDO vs 12-EDO on the same step)
  const evs12 = evs.map((e) => makeEvent({ ...e, tuning: EDO(12) }));
  const out12 = W.renderEventsWav(evs12, { sampleRate: 8000, secondsPerUnit: 0.5, instruments });
  assert.notDeepEqual(out.bytes, out12.bytes);
  assert.throws(() => W.renderEventsWav([makeEvent({ track: 'a', onset: rat(0), duration: rat(1, 4), step: 0, instrument: 'sine' })], { sampleRate: 8000, secondsPerUnit: 0.5, instruments }), /explicit tuning/);
  assert.throws(() => W.renderEventsWav(evs, { sampleRate: 8000, secondsPerUnit: 200, instruments }), /30s bound/);
  assert.throws(() => W.renderEventsWav(evs, { sampleRate: 100, secondsPerUnit: 0.5, instruments }), /sampleRate/);
});

test('pieces: three deterministic pieces, exact timing, explicit tuning, track/voice structure', () => {
  const pieces = P.buildPieces();
  assert.deepEqual(pieces.map((p) => p.id), ['constrained_etude', 'glass78_pulse', 'nineteen_lullaby']);
  for (const p of pieces) {
    assert.ok(rEq(p.duration, rat(2)));
    assert.ok(p.events.length > 0);
    for (const e of p.events) {
      assert.ok(e.instrument && p.instruments.some((i) => i.id === e.instrument));
      assert.ok(e.tuning && (e.tuning.kind === 'edo' || e.tuning.kind === 'just'));
      assert.ok(rCmp(e.gate, e.duration) <= 0);
      assert.ok(rCmp(rAdd(e.onset, e.duration), p.duration) <= 0);
    }
    assert.equal(eventsDigest(p.events), eventsDigest(P.buildPieces().find((q) => q.id === p.id).events));
  }
  const etude = pieces[0];
  assert.deepEqual([...new Set(etude.events.map((e) => e.track))].sort(), ['alto', 'bass', 'lead', 'soprano']);
  assert.equal(etude.analysis.harmony.constrainedCost, 17);
  assert.equal(etude.analysis.harmony.baselineCost, 9);
  assert.equal(etude.analysis.harmony.baselineViolations.length, 2);
  const pulse = pieces[1];
  assert.equal(pulse.tracker.rows, 32);
  assert.equal(pulse.tracker.tracks.length, 4);
  assert.equal(pulse.tracker.tracks.length, T.MAX_TRACKS);
  assert.equal(pulse.analysis.baselineViolations.length, 2);
  assert.equal(pulse.events.filter((e) => e.track === 'lead').length, 10);
  assert.equal(pulse.events.filter((e) => e.track === 'bass').length, 4);
  assert.equal(pulse.events.filter((e) => e.track === 'arp').length, 16);
  assert.equal(pulse.events.filter((e) => e.track === 'perc').length, 16);
  const lull = pieces[2];
  assert.ok(lull.events.every((e) => e.tuning.kind === 'edo' && e.tuning.steps === 19 && e.tuning.name === '19-EDO'));
  assert.equal(lull.analysis.harmony.constrainedCost, 15);
  assert.equal(lull.analysis.harmony.baselineCost, 14);
  assert.equal(lull.analysis.harmony.baselineViolations.length, 1);
  // no 12-EDO fallback: 19-EDO lead steps are not treated as MIDI names; tuning stays explicit
  assert.ok(lull.events.some((e) => e.track === 'lead' && e.step > 19));
});
