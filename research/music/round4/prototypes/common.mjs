// SIMON-MUSIC-004 — Round 4 common helpers (research prototype, zero deps).
// Reuses Round 3 core rational/tuning and music combinators unchanged.
// Performance event contract (JSON-safe, exact rational timing):
//   Event = { track: text, onset: Rat, duration: Rat, gate: Rat, step: int,
//             velocity: finite num>=0, instrument: text|null, tuning: Tuning|null }
// `duration` is the exact notated/slot duration; `gate` is exact sounding
// note length (gate <= duration) after articulation. Release envelope tails
// are continuous render-time data, never part of onsets or rational scheduling.
import * as C from '../../round3/prototypes/core.mjs';
import * as M3 from '../../round3/prototypes/music3.mjs';

export { C, M3 };
export const {
  rat, rAdd, rSub, rMul, rDiv, rCmp, rEq, rShow, rPair, rToNumber, rMod, rFloor, rIsMultipleOf,
  checkSafeInt, checkFinite, checked, assertRat, assertPositiveRat,
  noteValue, restValue, cloneValue, segment, noteSegment, restSegment,
  onsets, totalDuration, transposeSegments, invertSegments,
  reverseSegments, rotateSegments, scaleTime, withPitches,
} = C;

export const mod = (x, n) => ((x % n) + n) % n;

export function cloneTuning(t) {
  if (t.kind === 'edo') {
    return Object.freeze({ kind: 'edo', name: typeof t.name === 'string' ? t.name : `${t.steps}-EDO`, steps: t.steps });
  }
  return Object.freeze({
    kind: 'just',
    name: typeof t.name === 'string' ? t.name : 'just',
    steps: t.steps,
    ratios: Object.freeze(t.ratios.map((r) => Object.freeze([r[0], r[1]]))),
  });
}

export function assertTuning(t, what = 'tuning') {
  if (!t || typeof t !== 'object') throw new TypeError(`${what} must be an explicit tuning context (never defaulted)`);
  const steps = checkSafeInt(t.steps, `${what}.steps`);
  if (steps <= 0) throw new RangeError(`${what}.steps must be positive`);
  if (t.kind === 'edo') return cloneTuning({ ...t, steps });
  if (t.kind === 'just') {
    if (!Array.isArray(t.ratios) || t.ratios.length !== steps) {
      throw new RangeError(`${what}: just tuning needs exactly ${steps} ratios`);
    }
    for (let i = 0; i < t.ratios.length; i++) {
      const r = t.ratios[i];
      if (!Array.isArray(r) || r.length !== 2 || !(r[0] > 0) || !(r[1] > 0)) {
        throw new RangeError(`${what}.ratios[${i}] must be a positive [num,den] ratio`);
      }
    }
    return cloneTuning({ ...t, steps });
  }
  throw new RangeError(`${what}.kind must be 'edo' or 'just'`);
}

export const EDO = (steps) => assertTuning(C.edoTuning(steps), 'edo tuning');
export const JUST12 = () => assertTuning(C.JUST_12, 'just tuning');

export function makeEvent(spec) {
  if (!spec || typeof spec !== 'object') throw new TypeError('event must be an object');
  const track = spec.track;
  if (typeof track !== 'string' || track.trim() === '') throw new TypeError('event.track must be a non-empty string');
  const onset = assertRat(spec.onset, 'event.onset');
  if (onset.n < 0) throw new RangeError('event.onset must be non-negative');
  const duration = assertPositiveRat(spec.duration, 'event.duration');
  const gate = spec.gate === undefined ? duration : assertPositiveRat(spec.gate, 'event.gate');
  if (rCmp(gate, duration) > 0) throw new RangeError('event.gate cannot exceed event.duration');
  const step = checkSafeInt(spec.step, 'event.step');
  const velocity = spec.velocity === undefined ? 1 : checkFinite(spec.velocity, 'event.velocity');
  if (velocity < 0) throw new RangeError('event.velocity must be non-negative');
  let instrument = null;
  if (spec.instrument !== undefined && spec.instrument !== null) {
    if (typeof spec.instrument !== 'string' || spec.instrument.trim() === '') {
      throw new TypeError('event.instrument must be a non-empty string or null');
    }
    instrument = spec.instrument;
  }
  const tuning = spec.tuning === undefined || spec.tuning === null ? null : assertTuning(spec.tuning, 'event.tuning');
  return Object.freeze({
    track,
    onset: Object.freeze({ n: onset.n, d: onset.d }),
    duration: Object.freeze({ n: duration.n, d: duration.d }),
    gate: Object.freeze({ n: gate.n, d: gate.d }),
    step,
    velocity: velocity === 0 ? 0 : velocity,
    instrument,
    tuning,
  });
}

export const cloneEvent = (e) => makeEvent(e);

export function compareEvents(a, b) {
  return (
    rCmp(a.onset, b.onset) ||
    (a.track < b.track ? -1 : a.track > b.track ? 1 : 0) ||
    a.step - b.step ||
    rCmp(a.duration, b.duration) ||
    rCmp(a.gate, b.gate) ||
    a.velocity - b.velocity
  );
}

export function sortEvents(events) {
  return events.map(cloneEvent).sort(compareEvents);
}

export function assertEventList(events, what = 'events', max = 4096) {
  if (!Array.isArray(events)) throw new TypeError(`${what} must be a list of events`);
  if (events.length > max) throw new RangeError(`${what}: ${events.length} events exceeds bound ${max}`);
  return events.map(cloneEvent);
}

export function envelopeOf(value) {
  // Accept an envelope-validated object from articulation.mjs; kept structural here.
  if (!value || typeof value !== 'object') throw new TypeError('envelope must be an object');
  return value;
}

// Deterministic, non-cryptographic 64-bit FNV-1a digest over canonical event
// records. Used for revision/state identity in tests and traces (not security).
export function eventsDigest(events) {
  const normalized = sortEvents(events).map((e) => [
    e.track, e.onset.n, e.onset.d, e.duration.n, e.duration.d,
    e.gate.n, e.gate.d, e.step, e.velocity, e.instrument,
    e.tuning ? [e.tuning.kind, e.tuning.steps, e.tuning.name || '', e.tuning.ratios || null] : null,
  ]);
  const text = JSON.stringify(normalized);
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < text.length; i++) {
    h ^= BigInt(text.charCodeAt(i));
    h = (h * prime) & mask;
  }
  return h.toString(16).padStart(16, '0');
}
