// SIMON-MUSIC-003 — Round 3 prototype core.
// Original research code for this lane (MIT-compatible; no third-party code copied).
// Reuses this lane's Round 2 exact rational and tuning helpers unchanged:
//   ../../round2/prototypes/segments.mjs
// Shapes are aligned with the live std.pattern / std.music contract observed
// in the SIMON-005 integration work (see RECEIPT.md provenance):
//   Rat        = { n, d }   canonical, d > 0, safe integers
//   EventVal   = { kind: "note" | "rest", step: int, value: finite num }
//   Segment    = { value: EventVal, duration: Rat }
//   TimedEvent = { onset: Rat, duration: Rat, value: EventVal }
// Rests always have step = 0 and value = 0. Tuning is applied only at render
// time via explicit contexts; no function here assumes 12-EDO.

import {
  rat, rAdd, rSub, rMul, rCmp, rEq, rShow, rPair,
  centsOf, edoTuning, JUST_12, wrapStep, mod,
} from '../../round2/prototypes/segments.mjs';

export {
  rat, rAdd, rSub, rMul, rCmp, rEq, rShow, rPair,
  centsOf, edoTuning, JUST_12, wrapStep, mod,
};

const MAX = Number.MAX_SAFE_INTEGER;

export function checkSafeInt(x, what) {
  if (!Number.isSafeInteger(x)) throw new TypeError(`${what} must be a safe integer, got ${x}`);
  return x === 0 ? 0 : x;
}
export function checkFinite(x, what) {
  if (typeof x !== 'number' || !Number.isFinite(x)) throw new TypeError(`${what} must be a finite number, got ${x}`);
  return x === 0 ? 0 : x;
}
export function checked(x, what) {
  if (!Number.isSafeInteger(x)) throw new RangeError(`overflow (conservative rejection) in ${what}`);
  return x === 0 ? 0 : x;
}

// ---------- exact rational extras (built on the Round 2 canonical ops) ----------
export function rDiv(a, b) {
  if (!b || b.n === 0) throw new RangeError('rational division by zero');
  return rMul(a, rat(b.d, b.n));
}
export function rFloor(r) {
  let q = Math.floor(r.n / r.d);
  while (rCmp(rSub(r, rat(q)), rat(0)) < 0) q -= 1;
  while (rCmp(rSub(r, rat(q + 1)), rat(0)) >= 0) q += 1;
  return q;
}
export function rMod(a, m) {
  if (!m || !(m.n > 0)) throw new RangeError('rational modulus must be strictly positive');
  return rSub(a, rMul(rat(rFloor(rDiv(a, m))), m));
}
export function rIsMultipleOf(a, grid) {
  if (!grid || !(grid.n > 0)) throw new RangeError('grid step must be strictly positive');
  return rEq(rMod(a, grid), rat(0));
}
export const rToNumber = (r) => r.n / r.d;

export function assertRat(r, what) {
  if (!r || typeof r !== 'object' || !Number.isSafeInteger(r.n) || !Number.isSafeInteger(r.d) || r.d <= 0) {
    throw new TypeError(`${what} must be a canonical Rat { n, d } with safe integers and d > 0`);
  }
  const c = rat(r.n, r.d);
  if (c.n !== r.n || c.d !== r.d) throw new RangeError(`${what} must be a canonical (gcd-normalised) Rat`);
  return c;
}
export function assertPositiveRat(r, what) {
  const c = assertRat(r, what);
  if (c.n <= 0) throw new RangeError(`${what} must be a strictly positive Rat`);
  return c;
}

// ---------- values & segments (matches std.pattern closed shapes) ----------
export function noteValue(step, value = 1) {
  return Object.freeze({ kind: 'note', step: checkSafeInt(step, 'step'), value: checkFinite(value, 'note value') });
}
export function restValue() {
  return Object.freeze({ kind: 'rest', step: 0, value: 0 });
}
export function cloneValue(v) {
  if (!v || (v.kind !== 'note' && v.kind !== 'rest')) {
    throw new TypeError("EventVal kind must be 'note' or 'rest'");
  }
  if (v.kind === 'rest') return restValue();
  return noteValue(v.step, v.value);
}
export function segment(value, duration) {
  const val = cloneValue(value);
  const dur = assertPositiveRat(duration, 'segment duration');
  return Object.freeze({ value: val, duration: Object.freeze({ n: dur.n, d: dur.d }) });
}
export const noteSegment = (step, value, duration) => segment(noteValue(step, value), duration);
export const restSegment = (duration) => segment(restValue(), duration);

// ---------- existing std.pattern semantics (subset used by Round 3 evidence) ----------
export function totalDuration(pattern) {
  if (!Array.isArray(pattern)) throw new TypeError('pattern must be a list of segments');
  let t = rat(0);
  for (const s of pattern) t = rAdd(t, assertPositiveRat(s.duration, 'segment duration'));
  return t;
}
export function onsets(pattern, pickup = rat(0)) {
  const t0 = assertRat(pickup, 'pickup');
  let t = t0;
  const out = [];
  for (const s of pattern) {
    const dur = assertPositiveRat(s.duration, 'segment duration');
    out.push(Object.freeze({
      onset: Object.freeze({ n: t.n, d: t.d }),
      duration: Object.freeze({ n: dur.n, d: dur.d }),
      value: cloneValue(s.value),
    }));
    t = rAdd(t, dur);
  }
  return Object.freeze(out);
}
export function rotateSegments(pattern, k) {
  const kk = checkSafeInt(k, 'k');
  if (pattern.length === 0) return [];
  const shift = ((kk % pattern.length) + pattern.length) % pattern.length;
  return pattern.slice(shift).concat(pattern.slice(0, shift));
}
export const reverseSegments = (pattern) => pattern.slice().reverse();
export function transposeSegments(pattern, shift) {
  const k = checkSafeInt(shift, 'shift');
  return pattern.map((s) => segment(
    s.value.kind === 'note' ? noteValue(checked(s.value.step + k, 'transpose step'), s.value.value) : restValue(),
    s.duration,
  ));
}
export function invertSegments(pattern, axis) {
  const a = checkSafeInt(axis, 'axis');
  return pattern.map((s) => segment(
    s.value.kind === 'note' ? noteValue(checked(2 * a - s.value.step, 'invert step'), s.value.value) : restValue(),
    s.duration,
  ));
}
export function scaleTime(pattern, factor) {
  const f = assertPositiveRat(factor, 'scale_time factor');
  return pattern.map((s) => segment(s.value, rMul(assertPositiveRat(s.duration, 'duration'), f)));
}
export function withPitches(pattern, steps) {
  if (!Array.isArray(steps)) throw new TypeError('steps must be a list');
  let p = 0;
  const out = pattern.map((s) => {
    const dur = assertPositiveRat(s.duration, 'duration');
    if (s.value.kind === 'rest') return segment(restValue(), dur);
    if (p >= steps.length) throw new RangeError('withPitches: not enough steps');
    return segment(noteValue(steps[p++], s.value.value), dur);
  });
  if (p !== steps.length) throw new RangeError('withPitches: step count mismatch');
  return out;
}
export function euclidSegments(hits, steps, total, pitches = []) {
  const k = checkSafeInt(hits, 'hits');
  const n = checkSafeInt(steps, 'steps');
  if (n < 1 || k < 0 || k > n) throw new RangeError(`bad E(${k},${n})`);
  const tot = assertPositiveRat(total, 'total');
  if (!Array.isArray(pitches) || pitches.length !== k) throw new RangeError(`euclidSegments: need ${k} pitches, got ${pitches?.length}`);
  const stepDur = rMul(tot, rat(1, n));
  let pi = 0;
  return Array.from({ length: n }, (_, i) => {
    const hit = Math.floor((i + 1) * k / n) > Math.floor(i * k / n);
    return hit ? noteSegment(pitches[pi++], 1, stepDur) : restSegment(stepDur);
  });
}
export function stackEvents(...lists) {
  const flat = lists.flat();
  return flat
    .map((e, i) => ({ e, i }))
    .sort((a, b) => rCmp(a.e.onset, b.e.onset) || a.i - b.i)
    .map(({ e }) => e);
}
