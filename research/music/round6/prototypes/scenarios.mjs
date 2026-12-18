// Deterministic seeded scenarios for SIMON-MUSIC-006 prototypes.

export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickInt(rng, n) {
  return Math.floor(rng() * n) % n;
}

const MAJOR_12 = [0, 2, 4, 5, 7, 9, 11];
const MAJOR_19 = [0, 3, 6, 8, 11, 14, 17];

function triad(scale, octaveSteps, degree, rootShift = 0) {
  const n = scale.length;
  const at = (i) => rootShift + Math.floor(i / n) * octaveSteps + scale[((i % n) + n) % n];
  return {
    name: `deg${(degree % n + n) % n + 1}`,
    pcs: [at(degree), at(degree + 2), at(degree + 4)].map((x) => ((x % octaveSteps) + octaveSteps) % octaveSteps),
  };
}

export const SCENARIOS = Object.freeze({
  keyboard_12edo: Object.freeze({
    id: "keyboard_12edo",
    config: Object.freeze({
      tuning: "12-edo",
      voices: Object.freeze([
        Object.freeze({ id: "bass", min: -24, max: 0, maxLeap: 7 }),
        Object.freeze({ id: "tenor", min: -12, max: 12, maxLeap: 7 }),
        Object.freeze({ id: "alto", min: -5, max: 19, maxLeap: 7 }),
        Object.freeze({ id: "soprano", min: 0, max: 24, maxLeap: 7 }),
      ]),
      maxSpacing: 12,
      style: Object.freeze({ forbidParallelIntervals: Object.freeze([7, 0]) }),
    }),
    chords: Object.freeze([
      { name: "I", pcs: [0, 4, 7] },
      { name: "vi", pcs: [9, 0, 4] },
      { name: "IV", pcs: [5, 9, 0] },
      { name: "V", pcs: [7, 11, 2] },
      { name: "I", pcs: [0, 4, 7] },
    ]),
  }),
  guitar_12edo: Object.freeze({
    id: "guitar_12edo",
    config: Object.freeze({
      tuning: "12-edo",
      voices: Object.freeze([
        Object.freeze({ id: "d", min: -10, max: 20, maxLeap: 8 }),
        Object.freeze({ id: "g", min: -5, max: 25, maxLeap: 8 }),
        Object.freeze({ id: "b", min: -1, max: 28, maxLeap: 8 }),
        Object.freeze({ id: "e", min: 4, max: 32, maxLeap: 8 }),
      ]),
      guitar: Object.freeze({
        openSteps: Object.freeze([-10, -5, -1, 4]),
        maxFret: 15,
        maxSpan: 4,
      }),
      style: Object.freeze({ forbidParallelIntervals: Object.freeze([7, 0]) }),
    }),
    chords: Object.freeze([
      { name: "I", pcs: [0, 4, 7] },
      { name: "vi", pcs: [9, 0, 4] },
      { name: "IV", pcs: [5, 9, 0] },
      { name: "V", pcs: [7, 11, 2] },
      { name: "I", pcs: [0, 4, 7] },
    ]),
  }),
  microtonal_19edo: Object.freeze({
    id: "microtonal_19edo",
    config: Object.freeze({
      tuning: "19-edo",
      voices: Object.freeze([
        Object.freeze({ id: "bass", min: -38, max: 0, maxLeap: 11 }),
        Object.freeze({ id: "tenor", min: -19, max: 19, maxLeap: 11 }),
        Object.freeze({ id: "alto", min: -8, max: 30, maxLeap: 11 }),
        Object.freeze({ id: "soprano", min: 0, max: 38, maxLeap: 11 }),
      ]),
      maxSpacing: 19,
      style: Object.freeze({ forbidParallelIntervals: Object.freeze([11, 0]) }),
    }),
    chords: Object.freeze([
      triad(MAJOR_19, 19, 0),
      triad(MAJOR_19, 19, 5),
      triad(MAJOR_19, 19, 3),
      triad(MAJOR_19, 19, 4),
      triad(MAJOR_19, 19, 0),
    ]),
  }),
});

export function seededKeyboard12(seed, stable = 1) {
  const rng = makeRng(seed);
  const degrees = [0, pickInt(rng, 7)];
  for (let i = 0; i < 3; i++) degrees.push(pickInt(rng, 7));
  degrees.push(0);
  return {
    id: `seeded_keyboard12_${seed}`,
    config: {
      tuning: "12-edo",
      voices: [
        { id: "bass", min: -24, max: 0, maxLeap: 12 },
        { id: "tenor", min: -12, max: 12, maxLeap: 12 },
        { id: "alto", min: -5, max: 19, maxLeap: 12 },
        { id: "soprano", min: 0, max: 24, maxLeap: 12 },
      ],
      maxSpacing: 12,
      style: { forbidParallelIntervals: [7, 0] },
    },
    chords: degrees.map((d, i) => ({ ...triad(MAJOR_12, 12, d), name: `${i}:${(d + 1)}` })),
  };
}

export function seededGuitar12(seed) {
  const rng = makeRng(seed);
  const degrees = [0, pickInt(rng, 7)];
  for (let i = 0; i < 3; i++) degrees.push(pickInt(rng, 7));
  degrees.push(0);
  return {
    id: `seeded_guitar12_${seed}`,
    config: {
      tuning: "12-edo",
      voices: [
        { id: "d", min: -10, max: 20, maxLeap: 12 },
        { id: "g", min: -5, max: 25, maxLeap: 12 },
        { id: "b", min: -1, max: 28, maxLeap: 12 },
        { id: "e", min: 4, max: 32, maxLeap: 12 },
      ],
      guitar: { openSteps: [-10, -5, -1, 4], maxFret: 15, maxSpan: 4 },
      style: { forbidParallelIntervals: [7, 0] },
    },
    chords: degrees.map((d, i) => ({ ...triad(MAJOR_12, 12, d), name: `${i}:${(d + 1)}` })),
  };
}

export function seededMicrotonal19(seed) {
  const rng = makeRng(seed);
  const degrees = [0, pickInt(rng, 7)];
  for (let i = 0; i < 3; i++) degrees.push(pickInt(rng, 7));
  degrees.push(0);
  return {
    id: `seeded_micro19_${seed}`,
    config: {
      tuning: "19-edo",
      voices: [
        { id: "bass", min: -38, max: 0, maxLeap: 19 },
        { id: "tenor", min: -19, max: 19, maxLeap: 19 },
        { id: "alto", min: -8, max: 30, maxLeap: 19 },
        { id: "soprano", min: 0, max: 38, maxLeap: 19 },
      ],
      maxSpacing: 19,
      style: { forbidParallelIntervals: [11, 0] },
    },
    chords: degrees.map((d, i) => ({ ...triad(MAJOR_19, 19, d), name: `${i}:${(d + 1)}` })),
  };
}
