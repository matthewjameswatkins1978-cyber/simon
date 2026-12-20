// SIMON-VISUAL-MATHS-001 — constrained disorder, symmetry, feedback, palettes
// and shape interpolation. Original reference code; zero dependencies.

export const TAU = 2 * Math.PI;

function assertSafeInt(v, label) {
  if (!Number.isSafeInteger(v)) throw new RangeError(`${label} must be a safe integer`);
  return v;
}

/** Deterministic 32-bit coordinate hash in [0,1); release-compatible rand.hash core. */
export function hash1(seed, x) {
  assertSafeInt(seed, "seed");
  assertSafeInt(x, "x");
  let h = ((seed ^ Math.imul(x, 0x9e3779b1)) >>> 0);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Deterministic coordinate hash for edges, cells, layers or seeds. */
export function hash2(seed, x, y) {
  assertSafeInt(seed, "seed");
  assertSafeInt(x, "x");
  assertSafeInt(y, "y");
  const a = ((seed ^ Math.imul(x, 0x9e3779b1)) >>> 0);
  const b = ((Math.imul(y, 0x85ebca6b) ^ Math.imul(a, 0xc2b2ae35)) >>> 0);
  let h = Math.imul(b ^ (b >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Centred bounded jitter in [-amount, +amount], optionally quantized. */
export function boundedJitter({ seed = 1, index = 0, iy = 0, amount = 0.1, quantize = 0 }) {
  if (!(Number.isFinite(amount) && amount >= 0)) throw new RangeError("amount must be finite and >= 0");
  if (!(Number.isFinite(quantize) && quantize >= 0)) throw new RangeError("quantize must be finite and >= 0");
  const u = hash2(seed, index, iy);
  let v = (2 * u - 1) * amount;
  if (quantize > 0) v = Math.round(v / quantize) * quantize;
  // Avoid negative zero in serialized evidence.
  return v === 0 ? 0 : v;
}

/**
 * A rectangular lattice with bounded per-vertex displacement. `rotate` chooses
 * an alternative Molnár-like controlled disorder: each square cell gets a small
 * rotation angle while its centre stays fixed.
 */
export function perturbedLattice({
  cols, rows, spacing = 1, seed = 1, amount = 0.1, quantize = 0, mode = "displace",
}) {
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 1 || rows < 1 || cols * rows > 10000) {
    throw new RangeError("cols/rows must be positive and cols*rows <= 10000");
  }
  if (!(Number.isFinite(spacing) && spacing > 0)) throw new RangeError("spacing must be > 0");
  if (mode !== "displace" && mode !== "rotate") throw new RangeError("mode must be displace or rotate");
  const cells = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const cx = (i - (cols - 1) / 2) * spacing;
      const cy = (j - (rows - 1) / 2) * spacing;
      const id = j * cols + i;
      if (mode === "rotate") {
        const angle = boundedJitter({ seed, index: id, iy: 17, amount, quantize });
        cells.push(Object.freeze({ i, j, cx, cy, angle }));
      } else {
        const dx = boundedJitter({ seed, index: id, iy: 31, amount, quantize });
        const dy = boundedJitter({ seed, index: id, iy: 47, amount, quantize });
        cells.push(Object.freeze({
          i, j,
          x: cx + dx,
          y: cy + dy,
          displacement: Math.hypot(dx, dy),
        }));
      }
    }
  }
  return Object.freeze({ cols, rows, spacing, seed, amount, quantize, mode, cells: Object.freeze(cells) });
}

/** Apply a dihedral symmetry D_n: optional reflection followed by k rotations. */
export function dihedralPoint({ x, y, n, k, reflect = false }) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError("n must be a positive integer");
  if (!Number.isInteger(k)) throw new RangeError("k must be an integer");
  const reflectedY = reflect ? -y : y;
  const angle = (TAU * (((k % n) + n) % n)) / n;
  const c = Math.cos(angle), s = Math.sin(angle);
  return Object.freeze({ x: c * x - s * reflectedY, y: s * x + c * reflectedY });
}

/** D_n orbit size for a generic point; duplicates are retained to expose stabilizers. */
export function dihedralOrbit({ x, y, n }) {
  const out = [];
  for (const reflect of [false, true]) {
    for (let k = 0; k < n; k++) out.push(dihedralPoint({ x, y, n, k, reflect }));
  }
  return Object.freeze(out);
}

/** Cyclic indexed-colour lookup; indices may be negative. */
export function paletteAt(palette, index) {
  if (!Array.isArray(palette) || palette.length === 0) throw new RangeError("palette must be non-empty");
  if (!Number.isFinite(index)) throw new RangeError("index must be finite");
  const i = ((Math.trunc(index) % palette.length) + palette.length) % palette.length;
  return palette[i];
}

/**
 * One step of an affine feedback recurrence:
 *   p' = decay * R(angle) * scale * p + translation + input
 * No framebuffer semantics are implied; this is the point-map model whose
 * contractive regime gives a stable fading memory.
 */
export function feedbackStep(p, {
  decay = 0.9, angle = 0, scale = 1, translation = { x: 0, y: 0 }, input = { x: 0, y: 0 },
} = {}) {
  if (!(Number.isFinite(decay) && decay >= 0 && decay <= 1)) throw new RangeError("decay must be in [0,1]");
  if (!(Number.isFinite(scale) && scale > 0)) throw new RangeError("scale must be > 0");
  if (!Number.isFinite(angle)) throw new RangeError("angle must be finite");
  const g = decay * scale;
  const c = Math.cos(angle), s = Math.sin(angle);
  const x = g * (c * p.x - s * p.y) + translation.x + input.x;
  const y = g * (s * p.x + c * p.y) + translation.y + input.y;
  return Object.freeze({ x, y });
}

/** Spectral radius of the linear part of feedbackStep. */
export function feedbackSpectralRadius({ decay, scale = 1 }) {
  return decay * scale;
}

/** Closed-form fixed point when the linear map is contractive (radius < 1). */
export function feedbackFixedPoint({ decay, angle = 0, scale = 1, translation = { x: 0, y: 0 }, input = { x: 0, y: 0 } }) {
  const g = decay * scale;
  if (!(g < 1)) throw new RangeError("fixed point is finite only for decay*scale < 1");
  const c = Math.cos(angle), s = Math.sin(angle);
  // (I - gR)^-1 = 1/det * [1-gc, gs; -gs, 1-gc]
  const b = { x: translation.x + input.x, y: translation.y + input.y };
  const det = (1 - g * c) * (1 - g * c) + g * s * g * s;
  if (det === 0) throw new RangeError("singular feedback fixed point");
  return Object.freeze({
    x: ((1 - g * c) * b.x - g * s * b.y) / det,
    y: (g * s * b.x + (1 - g * c) * b.y) / det,
  });
}

export function iterateFeedback(initial, spec, steps) {
  if (!Number.isInteger(steps) || steps < 0 || steps > 1_000_000) throw new RangeError("steps out of range");
  let p = initial;
  const trace = [p];
  for (let i = 0; i < steps; i++) {
    p = feedbackStep(p, spec);
    trace.push(p);
  }
  return Object.freeze(trace);
}

function dist(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Arc-length resampling of an open polyline into n points (n >= 2). */
export function resamplePolyline(points, n) {
  if (!Array.isArray(points) || points.length < 2) throw new RangeError("polyline requires >= 2 points");
  if (!Number.isInteger(n) || n < 2 || n > 10000) throw new RangeError("n must be integer in [2,10000]");
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + dist(points[i - 1], points[i]));
  const total = cum[cum.length - 1];
  if (!(total > 0)) return Object.freeze(Array.from({ length: n }, () => Object.freeze({ ...points[0] })));
  const out = [];
  let seg = 0;
  for (let k = 0; k < n; k++) {
    const target = (total * k) / (n - 1);
    while (seg < points.length - 2 && cum[seg + 1] < target) seg++;
    const a = points[seg], b = points[seg + 1];
    const len = cum[seg + 1] - cum[seg];
    const t = len === 0 ? 0 : (target - cum[seg]) / len;
    out.push(Object.freeze({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }));
  }
  return Object.freeze(out);
}

/** Closed contour resampling without duplicating the final point. */
export function resampleClosed(points, n) {
  if (!Array.isArray(points) || points.length < 3) throw new RangeError("closed contour requires >= 3 points");
  if (!Number.isInteger(n) || n < 3 || n > 10000) throw new RangeError("n must be integer in [3,10000]");
  const loop = [...points, points[0]];
  const dense = resamplePolyline(loop, n + 1);
  return Object.freeze(dense.slice(0, n));
}

/** Resample two compatible contours by arc length, then linearly interpolate. */
export function morphPolylines(a, b, t, n = 64) {
  if (!(Number.isFinite(t))) throw new RangeError("t must be finite");
  const aa = resamplePolyline(a, n);
  const bb = resamplePolyline(b, n);
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push(Object.freeze({
      x: aa[i].x + (bb[i].x - aa[i].x) * t,
      y: aa[i].y + (bb[i].y - aa[i].y) * t,
    }));
  }
  return Object.freeze(out);
}

/** Exact Euler/phase composition of an indexed palette cycle. */
export function paletteSequence(palette, start, step, count) {
  if (!Array.isArray(palette) || palette.length === 0) throw new RangeError("palette must be non-empty");
  if (!Number.isInteger(count) || count < 0 || count > 100000) throw new RangeError("count out of range");
  const out = [];
  for (let i = 0; i < count; i++) out.push(paletteAt(palette, start + i * step));
  return Object.freeze(out);
}
