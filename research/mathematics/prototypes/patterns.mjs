// Pattern mathematics shared by music and graphics: Euclidean rhythms, SDF combinators,
// and deterministic seeded randomness (splitmix32). Zero dependencies.

// Maximally-even rhythm: k onsets over n pulses via the Bresenham/floor rule.
// Bjorklund's algorithm (Toussaint 2005) produces a rotation of exactly this set;
// the floor rule is the auditable bounded form suitable for a fuel-metered evaluator.
export function euclidean(k, n) {
  if (!Number.isInteger(k) || !Number.isInteger(n) || k < 0 || n <= 0 || k > n) throw new RangeError("need 0 <= k <= n, n > 0");
  const out = [];
  for (let i = 0; i < n; i++) out.push(Math.floor(((i + 1) * k) / n) - Math.floor((i * k) / n) === 1 ? 1 : 0);
  return Object.freeze(out);
}
export const rotate = (p, r) => Object.freeze(p.map((_, i) => p[(((i - r) % p.length) + p.length) % p.length]));

// Signed distance fields: negative inside, zero on surface. Composition is min/max algebra.
export const sdCircle = (px, py, r) => Math.hypot(px, py) - r;
export const sdBox = (px, py, hx, hy) => { const dx = Math.abs(px) - hx, dy = Math.abs(py) - hy; return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0); };
export const smin = (a, b, k) => { const h = Math.min(Math.max(0.5 + 0.5 * (b - a) / k, 0), 1); return b * (1 - h) + a * h - k * h * (1 - h); };
export const union = Math.min, intersect = Math.max, subtract = (a, b) => Math.max(a, -b);

// splitmix32: deterministic, seedable, period 2^32. Same seed -> same stream on every host.
export function splitmix32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad); z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
    return ((z ^ (z >>> 15)) >>> 0) / 4294967296;
  };
}
