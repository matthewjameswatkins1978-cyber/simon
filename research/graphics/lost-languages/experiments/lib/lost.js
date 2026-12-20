/*
 * lost.js — deterministic, zero-dependency mechanisms for the
 * "Lost Languages of Computer Art" visual studies (SIMON-VISUAL-RESEARCH-001).
 *
 * Clean-room original implementations of documented mathematical principles:
 * harmonic orbit motion, Lissajous curves, L-system rewriting, bounded
 * stochastic jitter, perceptual colour, Euclidean rhythm, LFSR (Galois) state
 * sequences, and raster feedback accumulation. Browser + Node pure; no ambient
 * randomness, no wall clock, all loops bounded by caller-supplied sizes.
 */

export const TAU = Math.PI * 2;

/* ---------- deterministic integer hashing / value noise ---------- */

export function hashInt(x, seed = 0) {
  let h = (Math.imul((x | 0) ^ (seed | 0), 0x9e3779b1) + 0x7f4a7c15) | 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b) | 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) | 0;
  h ^= h >>> 16;
  return h >>> 0;
}

export function hash2(x, y, seed = 0) {
  const h = hashInt((x | 0) * 374761393 + (y | 0) * 668265263, seed);
  return h / 4294967296;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

export function valueNoise2(x, y, seed = 0) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smooth(x - xi);
  const yf = smooth(y - yi);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}

/* ---------- harmonic motion and Lissajous figures ---------- */

export function lissajous(a, b, delta, t) {
  return { x: Math.sin(a * t + delta), y: Math.sin(b * t) };
}

/**
 * Harmonic ("differential rotation") orbit: n rotors sharing a centre, the
 * k-th rotor turning at k * base (whole-number ratios, as in John Whitney's
 * differential motion / harmonic series). Returns unit-circle points ordered
 * from slowest to fastest, with a common angular phase so the figure closes
 * after t = TAU / base.
 */
export function harmonicOrbit(count, t, base = 1, phase = 0) {
  const pts = [];
  for (let k = 1; k <= count; k++) {
    const a = k * base * t + phase * k;
    pts.push({ k, x: Math.cos(a), y: Math.sin(a), a });
  }
  return pts;
}

export function maxOrbitClosureError(count, base = 1, phase = 0) {
  const period = TAU / base;
  const at0 = harmonicOrbit(count, 0, base, phase);
  const atT = harmonicOrbit(count, period, base, phase);
  let max = 0;
  for (let i = 0; i < at0.length; i++) {
    max = Math.max(max, Math.hypot(at0[i].x - atT[i].x, at0[i].y - atT[i].y));
  }
  return max;
}

/* ---------- L-systems / turtle ---------- */

export function lsystem(axiom, rules, iterations, maxLen = 4096) {
  let s = axiom;
  let truncated = false;
  for (let it = 0; it < iterations; it++) {
    let out = '';
    for (const ch of s) {
      out += rules[ch] ?? ch;
      if (out.length >= maxLen) {
        out = out.slice(0, maxLen);
        truncated = true;
        break;
      }
    }
    s = out;
    if (truncated) break;
  }
  return { string: s, truncated };
}

export function turtlePath(str, { step = 6, angleDeg = 25, startX = 0, startY = 0, headingDeg = 90 } = {}) {
  const stack = [];
  let x = startX;
  let y = startY;
  let h = (headingDeg * Math.PI) / 180;
  const segments = [];
  let turns = 0;
  for (const ch of str) {
    if (ch === 'F') {
      const nx = x + Math.cos(h) * step;
      const ny = y + Math.sin(h) * step;
      segments.push({ x1: x, y1: y, x2: nx, y2: ny });
      x = nx;
      y = ny;
    } else if (ch === 'f') {
      x += Math.cos(h) * step;
      y += Math.sin(h) * step;
    } else if (ch === '+') {
      h += (angleDeg * Math.PI) / 180;
      turns++;
    } else if (ch === '-') {
      h -= (angleDeg * Math.PI) / 180;
      turns++;
    } else if (ch === '[') {
      stack.push({ x, y, h });
    } else if (ch === ']') {
      const p = stack.pop();
      if (p) { x = p.x; y = p.y; h = p.h; }
    }
  }
  return { segments, turns, depthMax: stack.length, end: { x, y } };
}

/* ---------- bounded stochastic composition ---------- */

/**
 * Displace a lattice point by at most `amp` in each axis using seeded hash.
 * Guaranteed bound: |dx| <= amp, |dy| <= amp.
 */
export function jitterPoint(x, y, amp, seed = 0) {
  const rx = hash2(x * 2 + 17, y * 2 + 31, seed) * 2 - 1;
  const ry = hash2(x * 2 + 53, y * 2 + 71, seed + 101) * 2 - 1;
  return { x: x + rx * amp, y: y + ry * amp, dx: rx * amp, dy: ry * amp };
}

/* ---------- perceptual colour (OKLab/OKLCH, Ottosson 2020) ---------- */

function gammaEncode(v) {
  return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

export function oklchToSrgb(L, C, hDeg) {
  const h = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  const r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return { r: clamp01(gammaEncode(r)), g: clamp01(gammaEncode(g)), b: clamp01(gammaEncode(bl)) };
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

export function rgbToHex({ r, g, b }) {
  const to = (v) => {
    const n = Math.round(clamp01(v) * 255);
    return n.toString(16).padStart(2, '0');
  };
  return `#${to(r)}${to(g)}${to(b)}`;
}

export function oklchHex(L, C, hDeg) {
  return rgbToHex(oklchToSrgb(L, C, hDeg));
}

/* ---------- Euclidean rhythm (shared with musical pattern) ---------- */

export function euclid(hits, steps) {
  if (steps <= 0 || hits < 0 || hits > steps) throw new Error('invalid euclid arguments');
  const out = [];
  let bucket = 0;
  for (let i = 0; i < steps; i++) {
    bucket += hits;
    if (bucket >= steps) { bucket -= steps; out.push(true); }
    else out.push(false);
  }
  return out;
}

/* ---------- Galois / LFSR sequence (Bonačić-inspired shared structure) ---------- */

export const LFSR8_TAPS = 0xb8; // x^8 + x^6 + x^5 + x^4 + 1, maximal period 255

export function lfsr8Step(state) {
  const s = state & 0xff;
  const lsb = s & 1;
  let next = s >>> 1;
  if (lsb) next ^= LFSR8_TAPS;
  return next & 0xff;
}

export function lfsr8Sequence(seed = 1, count = 255) {
  if ((seed & 0xff) === 0) throw new Error('LFSR seed must be non-zero');
  const states = [];
  let s = seed & 0xff;
  for (let i = 0; i < count; i++) {
    states.push(s);
    s = lfsr8Step(s);
  }
  return states;
}

export function lfsr8Period(seed = 1) {
  let s = seed & 0xff;
  if (s === 0) throw new Error('LFSR seed must be non-zero');
  let n = 0;
  do {
    s = lfsr8Step(s);
    n++;
    if (n > 1000) break;
  } while (s !== (seed & 0xff));
  return n;
}

/* ---------- raster feedback accumulation ---------- */

/**
 * One frame of framebuffer feedback: sample the previous buffer through an
 * affine rotation+scale about the centre, decay it, and add an impulse field.
 */
export function feedbackStep(prev, w, h, opts = {}) {
  const {
    angle = 0.12,
    scale = 0.965,
    dx = 0.8,
    dy = 0.35,
    decay = 0.94,
    impulse = null,
  } = opts;
  const out = new Float64Array(w * h);
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const c = Math.cos(angle) / scale;
  const s = Math.sin(angle) / scale;
  const bilinear = (buf, x, y) => {
    if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return 0;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const x1 = Math.min(x0 + 1, w - 1), y1 = Math.min(y0 + 1, h - 1);
    const fx = x - x0, fy = y - y0;
    const a = buf[y0 * w + x0], b = buf[y0 * w + x1];
    const cc = buf[y1 * w + x0], d = buf[y1 * w + x1];
    return a + (b - a) * fx + (cc - a) * fy + (a - b - cc + d) * fx * fy;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x - cx - dx;
      const py = y - cy - dy;
      const sx = c * px + s * py + cx;
      const sy = -s * px + c * py + cy;
      let v = decay * bilinear(prev, sx, sy);
      if (impulse) v += impulse(x, y);
      out[y * w + x] = v;
    }
  }
  return out;
}

/* ---------- small deterministic helpers ---------- */

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

export function round2(v) { return Math.round(v * 100) / 100; }
