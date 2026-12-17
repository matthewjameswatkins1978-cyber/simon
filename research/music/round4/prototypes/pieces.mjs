// SIMON-MUSIC-004 — three short, inspectable pieces built with the Round 4
// vocabulary (not a DAW; no host scheduling). Exact rational timing, explicit
// tuning per event, deterministic event traces, optional offline WAV in demo.
import {
  C, M3, rat, rAdd, rCmp, rEq, rShow, rPair, restSegment, noteSegment,
  scaleTime, transposeSegments, invertSegments, reverseSegments, rotateSegments,
  sortEvents, EDO, makeEvent,
} from './common.mjs';
import { constrainedProgression } from './voices.mjs';
import { developMotif, motifSequence, diatonicShiftSegments } from './motifs.mjs';
import { segmentsToEvents, resolveArticulation } from './articulation.mjs';
import { createTrackerPattern, cellsFromSegments } from './tracker.mjs';

export const MAJOR_12 = Object.freeze([0, 2, 4, 5, 7, 9, 11]);
export const DIATONIC_19 = Object.freeze([0, 3, 6, 8, 11, 14, 17]);

export const METER_44 = Object.freeze({
  bar: rat(1),
  levels: Object.freeze([
    Object.freeze({ grid: rat(1), weight: 3 }),
    Object.freeze({ grid: rat(1, 2), weight: 2 }),
    Object.freeze({ grid: rat(1, 4), weight: 1 }),
    Object.freeze({ grid: rat(1, 8), weight: 0.5 }),
  ]),
});

export const SCALE_12 = Object.freeze({
  root: 60, intervals: MAJOR_12, octaveSteps: 12,
  degreeWeights: Object.freeze([1, 0.15, 0.45, 0.15, 0.7, 0.1, 0.1]),
});
export const SCALE_19 = Object.freeze({
  root: 0, intervals: DIATONIC_19, octaveSteps: 19,
  degreeWeights: Object.freeze([1, 0.15, 0.45, 0.15, 0.7, 0.1, 0.1]),
});

const ENV_PLUCK = Object.freeze({ attack: rat(1, 128), decay: rat(1, 16), sustain: 0.4, release: rat(1, 24) });
const ENV_SOFT = Object.freeze({ attack: rat(1, 64), decay: rat(1, 8), sustain: 0.55, release: rat(1, 12) });
const ENV_BASS = Object.freeze({ attack: rat(1, 256), decay: rat(1, 12), sustain: 0.6, release: rat(1, 32) });
const ENV_PERC = Object.freeze({ attack: rat(0), decay: rat(1, 32), sustain: 0.0, release: rat(1, 64) });

export const INSTRUMENTS = Object.freeze([
  Object.freeze({ id: 'lead_pulse', wave: 'pulse', duty: 0.25, gain: 0.18, refHz: 261.625565, envelope: ENV_PLUCK }),
  Object.freeze({ id: 'tri_bass', wave: 'triangle', duty: 0.5, gain: 0.30, refHz: 261.625565, envelope: ENV_BASS }),
  Object.freeze({ id: 'saw_pad', wave: 'saw', duty: 0.5, gain: 0.10, refHz: 261.625565, envelope: ENV_SOFT }),
  Object.freeze({ id: 'sine_sweet', wave: 'sine', duty: 0.5, gain: 0.16, refHz: 261.625565, envelope: ENV_SOFT }),
  Object.freeze({ id: 'noise_perc', wave: 'noise', duty: 0.5, gain: 0.16, refHz: 261.625565, envelope: ENV_PERC }),
]);

export const PROGRESSION_ENTRIES = Object.freeze([
  Object.freeze({ degree: 0, duration: rat(1, 2) }),
  Object.freeze({ degree: 5, duration: rat(1, 2) }),
  Object.freeze({ degree: 3, duration: rat(1, 2) }),
  Object.freeze({ degree: 4, duration: rat(1, 2) }),
]);

export const ETUDE_VOICES = Object.freeze([
  Object.freeze({ id: 'bass', step: 60, min: 55, max: 60, maxLeap: 3 }),
  Object.freeze({ id: 'alto', step: 64, min: 56, max: 66, maxLeap: 4 }),
  Object.freeze({ id: 'soprano', step: 67, min: 64, max: 68, maxLeap: 3 }),
]);

export const LULLABY_VOICES = Object.freeze([
  Object.freeze({ id: 'bass', step: 0, min: -5, max: 8, maxLeap: 5 }),
  Object.freeze({ id: 'alto', step: 6, min: 0, max: 14, maxLeap: 5 }),
  Object.freeze({ id: 'soprano', step: 11, min: 6, max: 14, maxLeap: 5 }),
]);

function motifA12() {
  return [
    noteSegment(72, 1, rat(1, 4)), noteSegment(76, 1, rat(1, 4)),
    noteSegment(79, 1, rat(1, 8)), noteSegment(76, 1, rat(1, 8)),
    noteSegment(72, 1, rat(1, 8)),
  ];
}
const ETUDE_VARIANT_OPS = Object.freeze([
  Object.freeze({ kind: 'diatonic', root: 60, intervals: MAJOR_12, octaveSteps: 12, degreeShift: -2 }),
  Object.freeze({ kind: 'retrograde' }),
]);
const ETUDE_CONTOUR = Object.freeze([
  Object.freeze({ at: rat(0), value: 0.8 }),
  Object.freeze({ at: rat(1, 2), value: 1.2 }),
  Object.freeze({ at: rat(1), value: 0.85 }),
]);

function etudeMelodyShaped() {
  const motif = motifA12();
  let melody = motifSequence(motif, [{ ops: [] }, { ops: ETUDE_VARIANT_OPS }], { gap: rat(1, 8) });
  melody = [...melody, restSegment(rat(1, 8))];
  const accented = M3.accentSegments(melody, {
    meter: METER_44, gain: 0.35, scale: SCALE_12, scaleGain: 0.2,
  });
  return M3.shapePhrases(accented, { breath: rat(1, 8), contour: ETUDE_CONTOUR });
}

function eventsFromShapedPattern(shaped, spec) {
  const phrases = M3.splitPhrases(shaped, { breath: rat(1, 8) });
  const events = [];
  for (const ph of phrases) {
    const segs = ph.indices.map((i) => shaped[i]);
    const art = spec.articulations[ph.index % spec.articulations.length];
    const evs = segmentsToEvents(segs, {
      track: spec.track, instrument: spec.instrument, tuning: spec.tuning,
      pickup: ph.start, articulation: art,
    });
    for (const e of evs) events.push(e);
  }
  return events;
}

function harmonyEvents(progResult, instrumentsByVoice, tuning) {
  const out = [];
  for (const v of progResult.voices) {
    const evs = segmentsToEvents(v.pattern, {
      track: v.id,
      instrument: instrumentsByVoice[v.id],
      tuning,
      articulation: 'tenuto',
    });
    for (const e of evs) out.push(e);
  }
  return out;
}

// Piece 1: expressive melody + register-constrained 3-voice I-vi-IV-V harmony.
export function buildConstrainedEtude() {
  const shaped = etudeMelodyShaped();
  const tuning = EDO(12);
  const leadEvents = eventsFromShapedPattern(shaped, {
    track: 'lead', instrument: 'lead_pulse', tuning, articulations: ['staccato', 'tenuto'],
  });
  const harmony = constrainedProgression(PROGRESSION_ENTRIES, {
    root: 60, intervals: MAJOR_12, octaveSteps: 12, shape: [0, 2, 4],
    voices: ETUDE_VOICES, enforceOrder: true,
  });
  if (!harmony.ok) throw new Error(`constrained etude harmony infeasible at ${harmony.failedAt}: ${harmony.reason}`);
  const hEvents = harmonyEvents(harmony, { bass: 'tri_bass', alto: 'saw_pad', soprano: 'sine_sweet' }, tuning);
  const events = Object.freeze(sortEvents([...leadEvents, ...hEvents]));
  return Object.freeze({
    id: 'constrained_etude',
    title: 'Glass 78 — Constrained Etude',
    description: 'Two-phrase accented C-major melody and I-vi-IV-V harmony with explicit voice registers/leaps and strict order.',
    tuning: Object.freeze({ kind: 'edo', steps: 12, name: '12-EDO' }),
    duration: rat(2),
    events,
    instruments: INSTRUMENTS,
    analysis: Object.freeze({
      harmony: Object.freeze({
        voices: Object.freeze(ETUDE_VOICES.map((v) => Object.freeze({ ...v }))),
        constrainedCost: harmony.totalCost,
        constrainedStates: harmony.totalStates,
        bound: harmony.bound,
        baselineCost: harmony.baseline.totalCost,
        baselineViolations: harmony.baseline.violations,
        movements: Object.freeze(harmony.movements.map((m) => Object.freeze({
          index: m.index, cost: m.cost, states: m.statesEvaluated, to: m.to,
        }))),
      }),
      melodyPhrases: Object.freeze(M3.splitPhrases(shaped, { breath: rat(1, 8) }).map((p) => Object.freeze({
        index: p.index, start: rPair(p.start), end: rPair(p.end), indices: p.indices,
      }))),
    }),
  });
}

// Piece 2: four-track retro synth/tracker pattern (pulse lead, triangle bass,
// saw arpeggio, noise percussion) reused from the same etude material.
export function buildGlass78Pulse() {
  const etude = buildConstrainedEtude();
  const shaped = etudeMelodyShaped();
  const rowDuration = rat(1, 16);
  const rows = 32;
  const tuning = EDO(12);
  const leadCells = cellsFromSegments(shaped, { rowDuration, rows, articulation: 'staccato' });

  const bassCells = Array(rows).fill(null);
  const bassRoots = [48, 57, 53, 55]; // C3 A3 F3 G3 roots of I vi IV V
  for (let j = 0; j < 4; j++) {
    bassCells[j * 8] = Object.freeze({
      step: bassRoots[j], velocity: 0.9, duration: rat(1, 2), articulation: 'tenuto',
    });
  }

  const harmony = constrainedProgression(PROGRESSION_ENTRIES, {
    root: 60, intervals: MAJOR_12, octaveSteps: 12, shape: [0, 2, 4],
    voices: ETUDE_VOICES, enforceOrder: true,
  });
  if (!harmony.ok) throw new Error('pulse arpeggio harmony infeasible');
  const arpCells = Array(rows).fill(null);
  for (let j = 0; j < 4; j++) {
    const [v0, v1, v2] = harmony.movements[j].to;
    const arp = [v0, v1, v2, v1];
    for (let k = 0; k < 4; k++) {
      arpCells[j * 8 + k * 2] = Object.freeze({
        step: arp[k], velocity: 0.75, duration: rat(1, 8), articulation: 'staccato',
      });
    }
  }

  const percCells = Array(rows).fill(null);
  for (let r = 0; r < rows; r += 8) {
    percCells[r] = Object.freeze({ step: 60, velocity: 1, duration: rat(1, 16), articulation: 'staccato' });
    percCells[r + 4] = Object.freeze({ step: 62, velocity: 0.8, duration: rat(1, 16), articulation: 'staccato' });
  }
  for (let r = 2; r < rows; r += 4) {
    if (percCells[r] === null) percCells[r] = Object.freeze({ step: 64, velocity: 0.35, duration: rat(1, 16), articulation: 'staccato' });
  }

  const pattern = createTrackerPattern({
    rows,
    rowDuration,
    instruments: INSTRUMENTS,
    tracks: [
      { id: 'lead', instrument: 'lead_pulse', tuning, cells: leadCells },
      { id: 'bass', instrument: 'tri_bass', tuning, cells: bassCells },
      { id: 'arp', instrument: 'saw_pad', tuning, cells: arpCells },
      { id: 'perc', instrument: 'noise_perc', tuning, cells: percCells },
    ],
  });
  return Object.freeze({
    id: 'glass78_pulse',
    title: "Glass '78 Pulse",
    description: 'Four-track tracker pattern: pulse lead, triangle bass, saw arpeggio driven by constrained voicings, noise percussion.',
    tuning: Object.freeze({ kind: 'edo', steps: 12, name: '12-EDO' }),
    duration: pattern.duration,
    events: pattern.events,
    tracker: pattern,
    instruments: INSTRUMENTS,
    analysis: Object.freeze({
      rows, rowDuration: rPair(rowDuration), eventCount: pattern.events.length,
      baselineViolations: harmony.baseline.violations,
      constrainedCost: harmony.totalCost,
    }),
  });
}

// Piece 3: explicit 19-EDO diatonic lullaby with diatonic motif development
// and register-constrained 3-voice harmony.
export function buildNineteenLullaby() {
  const tuning = EDO(19);
  const degreeMotif = [7, 9, 11, 10, 8]; // 19-EDO diatonic degrees (tonic octave up)
  const durs = [rat(1, 4), rat(1, 4), rat(1, 8), rat(1, 8), rat(1, 8)];
  const motif = degreeMotif.map((deg, i) => noteSegment(
    M3.scaleDegreeStep(0, DIATONIC_19, 19, deg), 1, durs[i],
  ));
  const variantOps = [
    { kind: 'diatonic', root: 0, intervals: DIATONIC_19, octaveSteps: 19, degreeShift: -2 },
    { kind: 'retrograde' },
  ];
  let melody = motifSequence(motif, [{ ops: [] }, { ops: variantOps }], { gap: rat(1, 8) });
  melody = [...melody, restSegment(rat(1, 8))];
  const accented = M3.accentSegments(melody, {
    meter: METER_44, gain: 0.3, scale: SCALE_19, scaleGain: 0.2,
  });
  const shaped = M3.shapePhrases(accented, {
    breath: rat(1, 8),
    contour: [{ at: rat(0), value: 0.85 }, { at: rat(1, 2), value: 1.15 }, { at: rat(1), value: 0.8 }],
  });
  const leadEvents = eventsFromShapedPattern(shaped, {
    track: 'lead', instrument: 'sine_sweet', tuning, articulations: ['tenuto', 'staccato'],
  });
  const harmony = constrainedProgression(PROGRESSION_ENTRIES, {
    root: 0, intervals: DIATONIC_19, octaveSteps: 19, shape: [0, 2, 4],
    voices: LULLABY_VOICES, enforceOrder: true,
  });
  if (!harmony.ok) throw new Error(`19-EDO harmony infeasible at ${harmony.failedAt}: ${harmony.reason}`);
  const hEvents = harmonyEvents(harmony, { bass: 'tri_bass', alto: 'saw_pad', soprano: 'sine_sweet' }, tuning);
  const events = Object.freeze(sortEvents([...leadEvents, ...hEvents]));
  return Object.freeze({
    id: 'nineteen_lullaby',
    title: 'Nineteen Lullaby',
    description: 'Explicit 19-EDO diatonic melody with diatonic motif variation and register-constrained 3-voice harmony; no 12-EDO assumptions.',
    tuning: Object.freeze({ kind: 'edo', steps: 19, name: '19-EDO' }),
    duration: rat(2),
    events,
    instruments: INSTRUMENTS,
    analysis: Object.freeze({
      scale: Object.freeze({ root: 0, intervals: DIATONIC_19, octaveSteps: 19 }),
      melodyDegrees: Object.freeze(degreeMotif),
      harmony: Object.freeze({
        voices: Object.freeze(LULLABY_VOICES.map((v) => Object.freeze({ ...v }))),
        constrainedCost: harmony.totalCost,
        constrainedStates: harmony.totalStates,
        bound: harmony.bound,
        baselineCost: harmony.baseline.totalCost,
        baselineViolations: harmony.baseline.violations,
        movements: Object.freeze(harmony.movements.map((m) => Object.freeze({
          index: m.index, cost: m.cost, states: m.statesEvaluated, to: m.to,
        }))),
      }),
    }),
  });
}

export function buildPieces() {
  return Object.freeze([buildConstrainedEtude(), buildGlass78Pulse(), buildNineteenLullaby()]);
}

// Replacement pattern for the live finite-window edit demo: replace bar 2 of
// the etude's `lead` track with an octave+retrograde variant motif (relative
// onsets 0..7/8 inside the [1/1,2/1) window).
export function buildEtudeLiveReplacement() {
  const motif = motifA12();
  const variant = developMotif(motif, [
    { kind: 'transpose', steps: 12 },
    { kind: 'retrograde' },
  ]);
  const withRest = [...variant, restSegment(rat(1, 8))];
  const accented = M3.accentSegments(withRest, { meter: METER_44, gain: 0.3, scale: SCALE_12, scaleGain: 0.2 });
  const events = segmentsToEvents(accented, {
    track: 'lead', instrument: 'lead_pulse', tuning: EDO(12), articulation: 'tenuto',
  });
  return Object.freeze(events);
}
