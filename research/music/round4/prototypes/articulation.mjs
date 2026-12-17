// SIMON-MUSIC-004 — articulation and ADSR envelopes over exact rational time.
// Gate durations are exact rationals (duration * exact gate fraction); envelope
// boundaries are exact rational comparisons. Only sampled audio levels are
// deterministic floats, at the render boundary.
import {
  rat, rAdd, rSub, rMul, rDiv, rCmp, rToNumber, checkFinite,
  assertRat, assertPositiveRat, cloneValue, onsets, makeEvent, assertEventList,
} from './common.mjs';

export const MAX_ENVELOPE_TIME = 64; // units, conservative bound on each ADSR time

export const ARTICULATIONS = Object.freeze({
  legato: Object.freeze({ gate: rat(1), accent: 1 }),
  tenuto: Object.freeze({ gate: rat(1), accent: 1 }),
  staccato: Object.freeze({ gate: rat(1, 2), accent: 1 }),
  staccatissimo: Object.freeze({ gate: rat(1, 4), accent: 1 }),
  marcato: Object.freeze({ gate: rat(3, 4), accent: 1.2 }),
});

export function resolveArticulation(art) {
  if (art === undefined || art === null) return Object.freeze({ name: 'plain', gate: rat(1), accent: 1 });
  if (typeof art === 'string') {
    const preset = ARTICULATIONS[art];
    if (!preset) throw new RangeError(`unknown articulation preset '${art}'`);
    return Object.freeze({ name: art, gate: preset.gate, accent: preset.accent });
  }
  if (typeof art !== 'object') throw new TypeError('articulation must be a preset name or { gate: Rat, accent?: num }');
  const gate = assertPositiveRat(art.gate, 'articulation.gate');
  if (rCmp(gate, rat(1)) > 0) throw new RangeError('articulation.gate must be <= 1/1');
  const accent = art.accent === undefined ? 1 : checkFinite(art.accent, 'articulation.accent');
  if (accent < 0) throw new RangeError('articulation.accent must be non-negative');
  return Object.freeze({ name: typeof art.name === 'string' ? art.name : 'custom', gate, accent });
}

export function validateEnvelope(envRaw) {
  if (!envRaw || typeof envRaw !== 'object') throw new TypeError('envelope must be an object { attack, decay, sustain, release }');
  const times = {};
  for (const k of ['attack', 'decay', 'release']) {
    const r = assertRat(envRaw[k], `envelope.${k}`);
    if (r.n < 0) throw new RangeError(`envelope.${k} must be non-negative`);
    if (rCmp(r, rat(MAX_ENVELOPE_TIME)) > 0) throw new RangeError(`envelope.${k} exceeds bound ${MAX_ENVELOPE_TIME}`);
    times[k] = r;
  }
  const sustain = checkFinite(envRaw.sustain, 'envelope.sustain');
  if (sustain < 0 || sustain > 1) throw new RangeError('envelope.sustain must lie in [0, 1]');
  return Object.freeze({
    attack: times.attack, decay: times.decay, release: times.release, sustain,
  });
}

function heldLevel(env, t) {
  const a = env.attack;
  const d = env.decay;
  const ad = rAdd(a, d);
  if (rCmp(t, a) < 0) {
    // a > 0 because t >= 0 and t < a
    return Math.max(0, Math.min(1, rToNumber(rDiv(t, a))));
  }
  if (rCmp(t, ad) < 0) {
    // d > 0 here
    const u = rSub(t, a);
    const frac = rToNumber(rDiv(u, d));
    return Math.max(0, Math.min(1, 1 - (1 - env.sustain) * frac));
  }
  return env.sustain;
}

export function envelopeValueAt(envRaw, tOffsetRaw, gateRaw) {
  const env = validateEnvelope(envRaw);
  const t = assertRat(tOffsetRaw, 'envelope time offset');
  if (t.n < 0) throw new RangeError('envelope time offset must be non-negative');
  const gate = assertPositiveRat(gateRaw, 'gate');
  if (rCmp(t, gate) < 0) return heldLevel(env, t);
  const levelGate = heldLevel(env, gate);
  const elapsed = rSub(t, gate);
  if (rCmp(elapsed, env.release) >= 0) return 0;
  if (env.release.n === 0) return 0;
  const frac = rToNumber(rDiv(elapsed, env.release));
  return Math.max(0, Math.min(1, levelGate * (1 - frac)));
}

export function envelopeTotalDuration(envRaw, gateRaw) {
  const env = validateEnvelope(envRaw);
  const gate = assertPositiveRat(gateRaw, 'gate');
  return rAdd(gate, env.release);
}

// Continuous render-time version: times in seconds, envelope rationals scaled
// by secondsPerUnit. Deterministic linear ADSR for offline synthesis only.
export function envelopeValueSeconds(envRaw, tSeconds, gateSeconds, secondsPerUnit) {
  const env = validateEnvelope(envRaw);
  if (!(Number.isFinite(tSeconds) && tSeconds >= 0)) return 0;
  if (!(Number.isFinite(gateSeconds) && gateSeconds > 0)) return 0;
  if (!(Number.isFinite(secondsPerUnit) && secondsPerUnit > 0)) throw new RangeError('secondsPerUnit must be positive finite');
  const a = rToNumber(env.attack) * secondsPerUnit;
  const d = rToNumber(env.decay) * secondsPerUnit;
  const r = rToNumber(env.release) * secondsPerUnit;
  const s = env.sustain;
  const held = (t) => {
    if (t < a) return a === 0 ? s : Math.max(0, Math.min(1, t / a));
    if (t < a + d) return d === 0 ? s : Math.max(0, Math.min(1, 1 - (1 - s) * ((t - a) / d)));
    return s;
  };
  if (tSeconds < gateSeconds) return held(tSeconds);
  const levelGate = held(gateSeconds);
  const elapsed = tSeconds - gateSeconds;
  if (r === 0 || elapsed >= r) return 0;
  return Math.max(0, Math.min(1, levelGate * (1 - elapsed / r)));
}

export function applyArticulationToEvents(eventsRaw, articulation) {
  const events = assertEventList(eventsRaw, 'events');
  const art = resolveArticulation(articulation);
  return Object.freeze(events.map((e) => makeEvent({
    track: e.track,
    onset: e.onset,
    duration: e.duration,
    gate: rMul(e.duration, art.gate),
    step: e.step,
    velocity: e.velocity * art.accent,
    instrument: e.instrument,
    tuning: e.tuning,
  })));
}

// Convert a finite Segment pattern into performance events on one track.
// Note `value` becomes velocity, multiplied by articulation accent.
export function segmentsToEvents(pattern, options) {
  if (!Array.isArray(pattern)) throw new TypeError('pattern must be a list of Segment records');
  if (!options || typeof options !== 'object') throw new TypeError('segmentsToEvents options with track required');
  if (typeof options.track !== 'string' || options.track.trim() === '') throw new TypeError('options.track required');
  const art = resolveArticulation(options.articulation);
  const pickup = options.pickup === undefined ? rat(0) : assertRat(options.pickup, 'pickup');
  if (pickup.n < 0) throw new RangeError('performance events require non-negative pickup');
  const timed = onsets(pattern, pickup);
  const events = [];
  for (const ev of timed) {
    const dur = assertPositiveRat(ev.duration, 'segment duration');
    const val = cloneValue(ev.value);
    if (val.kind !== 'note') continue;
    const gate = rMul(dur, art.gate);
    const velocity = val.value * art.accent;
    events.push(makeEvent({
      track: options.track,
      onset: ev.onset,
      duration: dur,
      gate,
      step: val.step,
      velocity,
      instrument: options.instrument === undefined ? null : options.instrument,
      tuning: options.tuning === undefined ? null : options.tuning,
    }));
  }
  return Object.freeze(events);
}
