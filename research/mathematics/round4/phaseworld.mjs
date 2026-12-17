// Spike D (flagship) — ONE mathematical system, three media. A Kuramoto lattice of
// coupled phase oscillators (Kuramoto 1975) is simultaneously:
//   GEOMETRY: hub phases displace the centres of an SDF field tree (Round 3), so the
//             world's solid shapes breathe/shift as synchrony evolves;
//   MOTION:   an agent steered by a deterministic input script avoids the field using
//             the field's dual gradient (Spike C machinery), i.e. playable movement;
//   MUSIC:    hub oscillators crossing phase zero emit notes whose onsets are exact
//             rationals (Round 2 safe-int library, step = 1/20), pitch from hub class.
// Synchrony (order parameter R) is the shared state variable: unsynchronised worlds
// are geometrically restless and musically sparse/dissonant-clustered; synchronised
// worlds are calm and periodic. No part calls another medium's code — all read phases.
// Zero dependencies beyond this repo's research rounds. Fully deterministic.
import * as F from "../round3/field.mjs";
import { mul as ratMul } from "../round2/safelib.mjs";

export const DT_RAT = [1, 20]; // musical clock: one simulation step is exactly 1/20
const TAU = Math.PI * 2;
export const wrap = (a) => ((a % TAU) + TAU) % TAU;

export function splitmix(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x9e3779b9) >>> 0; let z = s; z = Math.imul(z ^ (z >>> 16), 0x21f0aaad); z = Math.imul(z ^ (z >>> 15), 0x735a2d97); return ((z ^ (z >>> 15)) >>> 0) / 4294967296; };
}

export function createWorld({ size = 12, seed = 20261217, K = 2.2, baseFreq = 1.0 } = {}) {
  const rnd = splitmix(seed);
  const phases = new Float64Array(size * size), freqs = new Float64Array(size * size);
  for (let i = 0; i < phases.length; i++) { phases[i] = rnd() * TAU; freqs[i] = baseFreq + (rnd() - 0.5) * 0.6; }
  return { size, K, phases, freqs, step: 0, hubs: [0, Math.floor(size * size / 3), Math.floor(size * size / 2), size * size - 1] };
}

export function stepWorld(w, dt = 0.05) {
  const { size, K, phases, freqs } = w, n = size;
  const d = new Float64Array(phases.length);
  const idx = (r, c) => ((r + n) % n) * n + ((c + n) % n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * n + c;
    let s = 0; for (const j of [idx(r - 1, c), idx(r + 1, c), idx(r, c - 1), idx(r, c + 1)]) s += Math.sin(phases[j] - phases[i]);
    d[i] = freqs[i] + (K / 4) * s;
  }
  for (let i = 0; i < phases.length; i++) phases[i] = wrap(phases[i] + dt * d[i]);
  w.step++;
  return d; // instantaneous frequencies (phase velocities), used for music crossings
}

export const orderParameter = (w) => {
  let re = 0, im = 0; for (const p of w.phases) { re += Math.cos(p); im += Math.sin(p); }
  return Math.hypot(re, im) / w.phases.length;
};

/** Geometry from phases: union (smin) of three circles whose centres ride hub phases. */
export function geometryField(w) {
  const [h0, h1, h2] = w.hubs.map((h) => w.phases[h]);
  const c = (base, ph, amp) => base + amp * Math.cos(ph);
  return F.smin(
    F.smin(F.sdCircle(c(-0.6, h0, 0.35), c(-0.5, h0, 0.25), 0.55), F.sdCircle(c(0.65, h1, 0.3), c(0.45, h1, 0.35), 0.5), 0.2),
    F.sdCircle(c(0, h2, 0.45), c(-0.05, h2, 0.3), 0.42), 0.2);
}

/** Run the world. inputScript: array of [dx,dy] intents, replayed cyclically (the "player").
 *  Returns synchrony trace, exact-rational music events, agent trajectory, field snapshots. */
export function runWorld({ steps = 600, inputScript = [[1, 0.4]], collectFramesAt = [], ...worldOpts } = {}) {
  const w = createWorld(worldOpts);
  const agent = [-1.35, -1.35], goal = [1.3, 1.3];
  const events = [], traceR = [], frames = [];
  const unwrapped = new Float64Array(w.hubs.length);
  let prevAgent = [...agent];
  for (let s = 0; s < steps; s++) {
    const before = w.hubs.map((h) => w.phases[h]);
    const d = stepWorld(w);
    // music: hub phase-zero crossings (unwrapped accumulation), exact rational onset
    w.hubs.forEach((h, hi) => {
      const prev = unwrapped[hi]; unwrapped[hi] += d[h] * 0.05;
      if (Math.floor(unwrapped[hi] / TAU) > Math.floor(prev / TAU)) {
        const onset = ratMul([s + 1, 1], DT_RAT);
        if (!onset.ok) throw new Error(onset.code);
        const scale = [0, 2, 4, 7, 9];
        events.push({ onset: onset.value, hub: hi, midi: 60 + scale[hi % 5] + (hi === 3 ? 12 : 0), phase: before[hi] });
      }
    });
    // motion: scripted intent + gradient avoidance of the living geometry
    const field = geometryField(w);
    const intent = inputScript[s % inputScript.length];
    const f = F.evalTree(field, agent), g = F.gradient(field, agent);
    const avoid = f < 0.35 ? g.map((v) => v * (0.35 - f) * 3) : [0, 0];
    prevAgent = [...agent];
    agent[0] += (intent[0] * 0.55 + avoid[0]) * 0.05 * 4;
    agent[1] += (intent[1] * 0.55 + avoid[1]) * 0.05 * 4;
    agent[0] = Math.min(1.45, Math.max(-1.45, agent[0])); agent[1] = Math.min(1.45, Math.max(-1.45, agent[1]));
    if (s % 20 === 0) traceR.push(orderParameter(w));
    if (collectFramesAt.includes(s)) frames.push({ step: s, field, agent: [...agent], R: orderParameter(w) });
    void prevAgent;
  }
  const distGoal = Math.hypot(agent[0] - goal[0], agent[1] - goal[1]);
  return { world: w, events, traceR, frames, agent, distGoal, R: orderParameter(w) };
}

/** FNV-1a hash over quantised phases: determinism evidence. */
export function worldHash(w) {
  let h = 0x811c9dc5;
  for (const p of w.phases) { const q = Math.round(p * 1e6); for (let b = 0; b < 4; b++) { h ^= (q >> (8 * b)) & 255; h = Math.imul(h, 0x01000193); } }
  return (h >>> 0).toString(16).padStart(8, "0");
}
