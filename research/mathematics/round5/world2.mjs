// SIMON-MATH-005: interactive phase world v2 — a pure deterministic engine suitable for
// REPL driving (this is the form SIMON-REPL-001 direction would need; that document was
// not present in any accessible repo, see FINDINGS). State advances ONLY via
// stepWorld2(state, input); replaying the input log reproduces the run bit-exactly.
// Musical mappings make collective regimes perceptually distinct by construction:
//   regime (from order parameter R) selects the pitch collection, hub local coherence
//   sets velocity, and a bass pulse appears only in the synchronised regime.
// All mappings are pure functions of the oscillator state — measurable, assertable.
import * as PW from "../round4/phaseworld.mjs";
import * as F from "../round3/field.mjs";
import { mul as ratMul } from "../round2/safelib.mjs";

export const SCALES = Object.freeze({
  incoherent: Object.freeze([0, 1, 3, 4, 6]),       // clustered semitones: restless
  transitional: Object.freeze([0, 2, 4, 7, 9]),     // pentatonic: searching
  synchronised: Object.freeze([0, 4, 7, 11, 12]),   // major: settled
});
export const regimeOf = (R) => (R < 0.33 ? "incoherent" : R < 0.75 ? "transitional" : "synchronised");

export function createWorld2(opts = {}) {
  const base = PW.createWorld(opts);
  return {
    base, agent: [-1.35, -1.35], goal: [1.3, 1.3], tick: 0,
    unwrapped: new Float64Array(base.hubs.length), events: [], inputsApplied: 0,
    K: opts.K ?? 2.2,
  };
}

function localCoherence(base, hubIdx) {
  const { size, phases } = base, n = size, r = Math.floor(hubIdx / n), c = hubIdx % n;
  const cells = [[r, c], [r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]];
  let re = 0, im = 0;
  for (const [rr, cc] of cells) { const p = phases[((rr + n) % n) * n + ((cc + n) % n)]; re += Math.cos(p); im += Math.sin(p); }
  return Math.hypot(re, im) / cells.length;
}

/** One finite step. input: {move:[dx,dy]} | {poke: cellIndex} | {K: number} | {} (all optional, combinable). */
export function stepWorld2(state, input = {}) {
  const w = state.base;
  if (typeof input.K === "number" && Number.isFinite(input.K)) w.K = input.K;
  if (Number.isInteger(input.poke)) w.phases[((input.poke % w.phases.length) + w.phases.length) % w.phases.length] = PW.wrap(w.phases[((input.poke % w.phases.length) + w.phases.length) % w.phases.length] + Math.PI / 2);
  const d = PW.stepWorld(w);
  state.tick++;
  const R = PW.orderParameter(w), regime = regimeOf(R), scale = SCALES[regime];
  w.hubs.forEach((h, hi) => {
    const prev = state.unwrapped[hi]; state.unwrapped[hi] += d[h] * 0.05;
    if (Math.floor(state.unwrapped[hi] / (2 * Math.PI)) > Math.floor(prev / (2 * Math.PI))) {
      const onset = ratMul([state.tick, 1], PW.DT_RAT); if (!onset.ok) throw new Error(onset.code);
      state.events.push({ onset: onset.value, tick: state.tick, hub: hi, midi: 60 + scale[hi % scale.length] + (hi === 3 ? 12 : 0), velocity: Number(localCoherence(w, h).toFixed(4)), regime });
    }
  });
  if (regime === "synchronised" && state.tick % 20 === 0) { // bass pulse: one per exact second, sync regime only
    const onset = ratMul([state.tick, 1], PW.DT_RAT); if (!onset.ok) throw new Error(onset.code);
    state.events.push({ onset: onset.value, tick: state.tick, hub: -1, midi: 36, velocity: 1, regime });
  }
  // agent: input intent + gradient avoidance of the living geometry
  const intent = Array.isArray(input.move) ? input.move : [0, 0];
  const field = PW.geometryField(w);
  const f = F.evalTree(field, state.agent), g = F.gradient(field, state.agent);
  const avoid = f < 0.35 ? g.map((v) => v * (0.35 - f) * 3) : [0, 0];
  state.agent[0] = Math.min(1.45, Math.max(-1.45, state.agent[0] + (intent[0] * 0.55 + avoid[0]) * 0.2));
  state.agent[1] = Math.min(1.45, Math.max(-1.45, state.agent[1] + (intent[1] * 0.55 + avoid[1]) * 0.2));
  state.inputsApplied++;
  return { tick: state.tick, R, regime, field };
}

export function runWorld2(inputLog, opts = {}) {
  const state = createWorld2(opts);
  let last;
  for (const input of inputLog) last = stepWorld2(state, input);
  return { state, last };
}

/** ASCII frame: '#' inside geometry, '.' near surface, 'A' agent, 'G' goal. Pure render. */
export function renderAscii(state, cols = 36, rows = 18) {
  const field = PW.geometryField(state.base), lines = [];
  for (let r = 0; r < rows; r++) {
    let line = "";
    for (let c = 0; c < cols; c++) {
      const p = [-1.5 + (3 * c) / (cols - 1), -1.5 + (3 * r) / (rows - 1)];
      const ac = Math.round(((state.agent[0] + 1.5) / 3) * (cols - 1)), ar = Math.round(((state.agent[1] + 1.5) / 3) * (rows - 1));
      const gc = Math.round(((state.goal[0] + 1.5) / 3) * (cols - 1)), gr = Math.round(((state.goal[1] + 1.5) / 3) * (rows - 1));
      line += r === ar && c === ac ? "A" : r === gr && c === gc ? "G" : (() => { const v = F.evalTree(field, p); return v < 0 ? "#" : v < 0.12 ? "." : " "; })();
    }
    lines.push(line);
  }
  return lines.join("\n");
}

// ---- Challenge to Round 4: quantised hashing is NOT bit identity. These are. ----
/** Exact hash over the IEEE-754 bytes of the phase array (FNV-1a over bytes). */
export function exactStateHash(state) {
  const buf = new DataView(new ArrayBuffer(8));
  let h = 0x811c9dc5;
  const mix = (byte) => { h ^= byte; h = Math.imul(h, 0x01000193); };
  for (const v of state.base.phases) { buf.setFloat64(0, v); for (let b = 0; b < 8; b++) mix(buf.getUint8(b)); }
  mix(state.tick & 255); mix((state.tick >> 8) & 255);
  return (h >>> 0).toString(16).padStart(8, "0");
}
const bits = (v) => { const b = new DataView(new ArrayBuffer(8)); b.setFloat64(0, v); return `${b.getUint32(0)}:${b.getUint32(4)}`; };
export const statesBitwiseEqual = (a, b) =>
  a.tick === b.tick && a.base.phases.length === b.base.phases.length &&
  [...a.base.phases].every((v, i) => bits(v) === bits(b.base.phases[i])) &&
  a.agent.every((v, i) => bits(v) === bits(b.agent[i]));
