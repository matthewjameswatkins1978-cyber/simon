// SIMON-VISUAL-MATHS-001 — L-systems, cellular automata and reaction-diffusion
// reference kernels. Original code; zero dependencies. Bounded by construction.

import { hash1 } from "./control.mjs";

/** Derive an L-system string by parallel rewriting. Symbols with no rule are kept. */
export function rewriteLSystem(axiom, rules, iterations, maxLength = 100_000) {
  if (typeof axiom !== "string" || !rules || typeof rules !== "object") throw new TypeError("invalid L-system");
  if (!Number.isInteger(iterations) || iterations < 0 || iterations > 32) throw new RangeError("iterations out of range");
  let s = axiom;
  for (let it = 0; it < iterations; it++) {
    let next = "";
    for (const ch of s) {
      const replacement = Object.prototype.hasOwnProperty.call(rules, ch) ? rules[ch] : ch;
      if (typeof replacement !== "string") throw new TypeError(`rule for ${ch} must be a string`);
      next += replacement;
      if (next.length > maxLength) throw new RangeError("L-system exceeded maxLength");
    }
    s = next;
  }
  return s;
}

/**
 * Bracket turtle interpretation. F/G draw, +/- turn, [ ] push/pop state.
 * At the default heading 0, F moves along +x; positive turns rotate CCW.
 */
export function interpretTurtle(word, {
  length = 1, angleDeg = 90, headingDeg = 0, x = 0, y = 0,
} = {}) {
  if (typeof word !== "string") throw new TypeError("word must be string");
  if (!Number.isFinite(length) || !Number.isFinite(angleDeg)) throw new RangeError("length and angle must be finite");
  if (word.length > 1_000_000) throw new RangeError("word too long");
  const rad = (a) => a * Math.PI / 180;
  let px = x, py = y, h = headingDeg;
  const stack = [];
  const segments = [];
  for (const ch of word) {
    if (ch === "F" || ch === "G") {
      const snap = (v) => Math.abs(v) < 1e-15 ? 0 : Math.abs(Math.abs(v) - 1) < 1e-15 ? Math.sign(v) : v;
      const nx = px + length * snap(Math.cos(rad(h)));
      const ny = py + length * snap(Math.sin(rad(h)));
      segments.push(Object.freeze({ x1: px, y1: py, x2: nx, y2: ny, symbol: ch }));
      px = nx; py = ny;
    } else if (ch === "+") {
      h += angleDeg;
    } else if (ch === "-") {
      h -= angleDeg;
    } else if (ch === "[") {
      stack.push({ x: px, y: py, h });
    } else if (ch === "]") {
      if (!stack.length) throw new RangeError("unmatched ]");
      const st = stack.pop();
      px = st.x; py = st.y; h = st.h;
    } else if (ch === "|") {
      h += 180;
    } else if (ch !== " " && ch !== "\n") {
      throw new RangeError(`unknown turtle symbol ${ch}`);
    }
  }
  if (stack.length) throw new RangeError("unmatched [");
  let minX = 0, maxX = 0, minY = 0, maxY = 0;
  for (const s of segments) {
    minX = Math.min(minX, s.x1, s.x2); maxX = Math.max(maxX, s.x1, s.x2);
    minY = Math.min(minY, s.y1, s.y2); maxY = Math.max(maxY, s.y1, s.y2);
  }
  return Object.freeze({
    segmentCount: segments.length,
    segments: Object.freeze(segments),
    endpoint: Object.freeze({ x: px, y: py }),
    bounds: Object.freeze({ minX, maxX, minY, maxY }),
  });
}

/**
 * Conway Life (B3/S23) on a finite grid. `live` is an array of [x,y] integer
 * cells. `wrap` selects toroidal neighbours; otherwise outside is dead.
 */
export function lifeStep(live, { cols, rows, wrap = false }) {
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 1 || rows < 1 || cols * rows > 250_000) {
    throw new RangeError("grid must satisfy 1x1..250000 cells");
  }
  const key = (x, y) => y * cols + x;
  const state = new Set();
  if (!Array.isArray(live)) throw new TypeError("live must be array");
  for (const cell of live) {
    if (!Array.isArray(cell) || cell.length !== 2) throw new TypeError("live cells are [x,y]");
    const [x, y] = cell;
    if (!Number.isInteger(x) || !Number.isInteger(y)) throw new TypeError("live coordinates must be integers");
    if (!wrap && (x < 0 || y < 0 || x >= cols || y >= rows)) continue;
    const nx = ((x % cols) + cols) % cols;
    const ny = ((y % rows) + rows) % rows;
    state.add(key(nx, ny));
  }
  const counts = new Map();
  for (const k of state) {
    const x = k % cols, y = Math.floor(k / cols);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        if (!wrap && (x + dx < 0 || y + dy < 0 || x + dx >= cols || y + dy >= rows)) continue;
        const nx = ((x + dx) % cols + cols) % cols;
        const ny = ((y + dy) % rows + rows) % rows;
        const nk = key(nx, ny);
        counts.set(nk, (counts.get(nk) ?? 0) + 1);
      }
    }
  }
  const out = [];
  for (const [k, count] of counts) {
    const alive = state.has(k);
    if ((alive && (count === 2 || count === 3)) || (!alive && count === 3)) {
      out.push([k % cols, Math.floor(k / cols)]);
    }
  }
  out.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  return Object.freeze(out.map((p) => Object.freeze(p)));
}

/** Convenience Life advance returning maps for easy rendering and inspection. */
export function lifeTrace(initial, { cols, rows, generations, wrap = false }) {
  if (!Number.isInteger(generations) || generations < 0 || generations > 10_000) throw new RangeError("generations out of range");
  const frames = [initial];
  let cur = initial;
  for (let i = 0; i < generations; i++) {
    cur = lifeStep(cur, { cols, rows, wrap });
    frames.push(cur);
  }
  return Object.freeze(frames);
}

/**
 * One forward-Euler Gray-Scott step with a five-point stencil and periodic
 * boundaries. State is a pair of Float64Array or number[] fields, row-major.
 *   du/dt = Du ∇²u - u v² + F (1-u)
 *   dv/dt = Dv ∇²v + u v² - (F+k) v
 * Caller owns time step and parameter choice; no claim of physical accuracy.
 */
export function grayScottStep(state, {
  width, height, Du = 0.16, Dv = 0.08, F = 0.035, k = 0.065, dt = 1,
}) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2 || width * height > 1_000_000) {
    throw new RangeError("invalid grid dimensions");
  }
  const n = width * height;
  if (!state || !state.u || !state.v || state.u.length !== n || state.v.length !== n) throw new RangeError("field size mismatch");
  for (const [label, v] of [["Du", Du], ["Dv", Dv], ["F", F], ["k", k], ["dt", dt]]) {
    if (!(Number.isFinite(v) && v >= 0)) throw new RangeError(`${label} must be finite and >= 0`);
  }
  if (!(dt > 0)) throw new RangeError("dt must be > 0");
  const u = new Float64Array(n);
  const v = new Float64Array(n);
  const at = (f, x, y) => f[((y + height) % height) * width + ((x + width) % width)];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const uc = state.u[i], vc = state.v[i];
      const lu = at(state.u, x - 1, y) + at(state.u, x + 1, y) + at(state.u, x, y - 1) + at(state.u, x, y + 1) - 4 * uc;
      const lv = at(state.v, x - 1, y) + at(state.v, x + 1, y) + at(state.v, x, y - 1) + at(state.v, x, y + 1) - 4 * vc;
      const reaction = uc * vc * vc;
      u[i] = uc + dt * (Du * lu - reaction + F * (1 - uc));
      v[i] = vc + dt * (Dv * lv + reaction - (F + k) * vc);
      if (!Number.isFinite(u[i]) || !Number.isFinite(v[i])) throw new RangeError("Gray-Scott overflowed");
    }
  }
  return Object.freeze({ width, height, u, v });
}

/** Deterministic seeded initial condition with a central seed and sparse V speckles. */
export function seedGrayScott({ width, height, seed = 1 }) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 4 || height < 4 || width * height > 1_000_000) {
    throw new RangeError("grid must be at least 4x4 and at most 1e6 cells");
  }
  const n = width * height;
  const u = new Float64Array(n).fill(1);
  const v = new Float64Array(n);
  const cx = width >> 1, cy = height >> 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const d = Math.hypot(x - cx, y - cy);
      const i = y * width + x;
      const r = hash1(seed, i);
      if (d < Math.min(width, height) * 0.16) {
        v[i] = 0.35 + 0.15 * r;
        u[i] = 0.5 - 0.1 * r;
      } else if (r > 0.997) {
        v[i] = 0.25;
        u[i] = 0.8;
      }
    }
  }
  return Object.freeze({ width, height, u, v });
}

export function grayScottEnergy(state) {
  let us = 0, vs = 0, vmax = 0;
  for (let i = 0; i < state.u.length; i++) {
    us += state.u[i]; vs += state.v[i];
    if (state.v[i] > vmax) vmax = state.v[i];
  }
  return Object.freeze({
    meanU: us / state.u.length,
    meanV: vs / state.v.length,
    maxV: vmax,
    finite: Number.isFinite(us) && Number.isFinite(vs) && Number.isFinite(vmax),
  });
}
