// SIMON-VISUAL-MATHS-001 — harmonic motion, Lissajous curves and shared phase.
// Original reference implementation; zero dependencies. Angles are radians unless
// a function explicitly names degrees. No rendered output is owned by this lane.

export const TAU = 2 * Math.PI;

export function gcd(a, b) {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) [x, y] = [y, x % y];
  return x || 1;
}

/** Reduce a pair of positive integers to lowest terms. */
export function reducedRatio(a, b) {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a <= 0 || b <= 0) {
    throw new RangeError("reducedRatio requires positive integers");
  }
  const g = gcd(a, b);
  return { p: a / g, q: b / g, gcd: g };
}

/** Common period T for sin(a t), sin(b t): T = 2π / gcd(a,b). */
export function fundamentalPeriod(a, b) {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a === 0 || b === 0) {
    throw new RangeError("fundamentalPeriod requires nonzero integer frequencies");
  }
  return TAU / gcd(a, b);
}

/** Closed Lissajous point x=sin(a t+phi), y=sin(b t+psi). */
export function lissajousPoint({ a, b, phi = 0, psi = 0, t = 0 }) {
  return Object.freeze({
    x: Math.sin(a * t + phi),
    y: Math.sin(b * t + psi),
  });
}

/**
 * A bank of rotors with integer velocities. A negative velocity reverses
 * direction. Radii and phases are units of the caller's coordinate system.
 */
export function rotorPositions(rotors, t) {
  return Object.freeze(rotors.map((r) => Object.freeze({
    x: r.radius * Math.cos(r.velocity * t + (r.phase ?? 0)),
    y: r.radius * Math.sin(r.velocity * t + (r.phase ?? 0)),
  })));
}

/**
 * Minimal k > 0 such that all integer rations k*velocity are multiples of
 * `cycles`. Returns null if any velocity is non-integer. This is the discrete
 * closure test for a frame/event grid, distinct from continuous periodicity.
 */
export function closureSamples(velocities, cycles = 1) {
  if (!Number.isInteger(cycles) || cycles <= 0) throw new RangeError("cycles must be positive integer");
  if (!velocities.length) return 1;
  for (const v of velocities) {
    if (!Number.isInteger(v)) return null;
  }
  let g = Math.abs(velocities[0]);
  for (let i = 1; i < velocities.length; i++) g = gcd(g, velocities[i]);
  return cycles / gcd(g, cycles);
}

/**
 * Positions at a rational frame grid. `frames` is the number of equal steps
 * per common period. Frames and period are both restored exactly (to rounding)
 * because the same rotation cell is composed a finite number of times.
 */
export function closedGrid({ a, b, frames, phi = 0, psi = 0 }) {
  if (!Number.isInteger(frames) || frames < 1) throw new RangeError("frames must be positive integer");
  const period = fundamentalPeriod(a, b);
  const out = [];
  for (let k = 0; k <= frames; k++) {
    out.push(Object.freeze({
      frame: k,
      t: (k * period) / frames,
      ...lissajousPoint({ a, b, phi, psi, t: (k * period) / frames }),
    }));
  }
  return Object.freeze({ period, frames, points: Object.freeze(out) });
}

/** Relative radial precession caused by a non-integral detune over one cycle. */
export function precessionDrift({ a, b, detune = 0, t }) {
  const p = lissajousPoint({ a, b: b + detune, t });
  const q = lissajousPoint({ a, b, t });
  return Math.hypot(p.x - q.x, p.y - q.y);
}

/**
 * One shared phase state projected independently into several media.
 * No medium is derived from another medium's output: they share only (a,b,t)
 * and their own deterministic projection.
 */
export function sharedPhaseProjections({ a, b, t, paletteSize = 12, scale = 7 }) {
  const p = lissajousPoint({ a, b, t });
  // Triangle mapping, not a visual-to-audio conversion: both use the oscillator.
  const pitchClass = ((Math.round(((p.x + 1) / 2) * scale) % scale) + scale) % scale;
  const colourIndex = ((Math.floor(((p.y + 1) / 2) * paletteSize) % paletteSize) + paletteSize) % paletteSize;
  return Object.freeze({
    oscillator: Object.freeze({ a, b, t }),
    geometry: p,
    colour: Object.freeze({ paletteIndex: colourIndex, phase: p.y }),
    music: Object.freeze({ step: 60 + pitchClass, velocity: (p.x + 1) / 2 }),
    choreography: Object.freeze({ x: p.x, y: p.y, rotation: p.y * Math.PI / 2 }),
  });
}
