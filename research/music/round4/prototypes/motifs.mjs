// SIMON-MUSIC-004 — motif development over finite Segment patterns.
// Sequential, immutable operations; exact rational timing/durations preserved
// except explicit augmentation/diminution; tuning stays render-time only.
import {
  C, M3, rat, rAdd, rCmp, rMul, checkSafeInt, assertRat, assertPositiveRat,
  cloneValue, segment, noteSegment, restSegment, totalDuration,
} from './common.mjs';

export const MAX_VARIANT_REPEATS = 64;
export const MAX_SEQUENCE_SEGMENTS = 4096;

function validateMotif(motif) {
  if (!Array.isArray(motif)) throw new TypeError('motif must be a list of Segment records');
  if (motif.length === 0) return [];
  for (const s of motif) {
    if (!s || typeof s !== 'object') throw new TypeError('motif segments must be objects');
    assertPositiveRat(s.duration, 'motif segment duration');
    cloneValue(s.value);
  }
  return motif;
}

export function diatonicShiftSegments(pattern, { root, intervals, octaveSteps, degreeShift }) {
  validateMotif(pattern);
  const shift = checkSafeInt(degreeShift, 'degreeShift');
  const S = checkSafeInt(octaveSteps, 'octaveSteps');
  if (S <= 0) throw new RangeError('octaveSteps must be positive');
  return pattern.map((s) => {
    const dur = assertPositiveRat(s.duration, 'segment duration');
    const val = cloneValue(s.value);
    if (val.kind === 'rest') return segment(C.restValue(), dur);
    const info = M3.degreeOfStep(root, intervals, S, val.step);
    if (!info) throw new RangeError(`diatonicShift: step ${val.step} is not in the explicit scale`);
    const nextStep = M3.scaleDegreeStep(root, intervals, S, info.degree + shift);
    return segment(C.noteValue(nextStep, val.value), dur);
  });
}

function applyOp(pattern, op, index) {
  if (!op || typeof op !== 'object') throw new TypeError(`motif op [${index}] must be an object`);
  switch (op.kind) {
    case 'transpose':
      return C.transposeSegments(pattern, checkSafeInt(op.steps, `op[${index}].steps`));
    case 'invert':
      return C.invertSegments(pattern, checkSafeInt(op.axis, `op[${index}].axis`));
    case 'retrograde':
      return C.reverseSegments(pattern);
    case 'augment':
      return C.scaleTime(pattern, assertPositiveRat(op.factor, `op[${index}].factor`));
    case 'rotate':
      return C.rotateSegments(pattern, checkSafeInt(op.by, `op[${index}].by`));
    case 'diatonic':
      return diatonicShiftSegments(pattern, {
        root: op.root, intervals: op.intervals, octaveSteps: op.octaveSteps, degreeShift: op.degreeShift,
      });
    default:
      throw new TypeError(`unknown motif op kind '${op.kind}' at [${index}]`);
  }
}

export function developMotif(motif, ops = []) {
  validateMotif(motif);
  if (!Array.isArray(ops)) throw new TypeError('ops must be a list');
  let current = motif;
  for (let i = 0; i < ops.length; i++) current = applyOp(current, ops[i], i);
  return current;
}

// variants: [{ ops: [...], repeat: int>=1 }]; gap is an optional explicit rest
// inserted between consecutive variant occurrences (never after the last).
export function motifSequence(motif, variants, options = {}) {
  validateMotif(motif);
  if (!Array.isArray(variants)) throw new TypeError('variants must be a list of { ops, repeat } records');
  const gap = options.gap === undefined ? null : assertRat(options.gap, 'gap');
  if (gap !== null && gap.n < 0) throw new RangeError('gap must be non-negative');
  const repeatCap = options.maxRepeat === undefined ? MAX_VARIANT_REPEATS : checkSafeInt(options.maxRepeat, 'maxRepeat');
  const items = [];
  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    if (!v || typeof v !== 'object') throw new TypeError(`variants[${i}] must be an object`);
    const repeat = v.repeat === undefined ? 1 : checkSafeInt(v.repeat, `variants[${i}].repeat`);
    if (repeat < 1 || repeat > repeatCap) throw new RangeError(`variants[${i}].repeat must be in [1, ${repeatCap}]`);
    const developed = developMotif(motif, v.ops === undefined ? [] : v.ops);
    for (let r = 0; r < repeat; r++) items.push(developed);
  }
  const out = [];
  for (let i = 0; i < items.length; i++) {
    for (const seg of items[i]) out.push(seg);
    if (i < items.length - 1 && gap !== null && gap.n > 0) out.push(restSegment(gap));
    if (out.length > MAX_SEQUENCE_SEGMENTS) {
      throw new RangeError(`motifSequence exceeds ${MAX_SEQUENCE_SEGMENTS} Segment bound`);
    }
  }
  return out;
}

export function motifDuration(motif) {
  validateMotif(motif);
  return totalDuration(motif);
}
