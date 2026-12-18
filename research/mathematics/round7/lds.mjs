// SIMON-MATH-007 round7 — Prototype B: additive low-discrepancy sequences.
//
// The historical mechanism: Weyl's 1916 equidistribution theorem — for
// irrational alpha, the fractional parts frac(n*alpha) fill [0,1) uniformly.
// One multiply (or, incrementally, one add) per sample, fully deterministic,
// seedable by the starting point. Roberts' R2 (2018) picks the generalised
// golden/plastic constants to optimise 2-D low discrepancy.
//
// We do NOT trust the blog claims: we measure star discrepancy ourselves
// against Halton(2,3) and a seeded PRNG baseline, and Monte Carlo integration
// error on a function with a closed-form integral.
//
// All code is original. Zero dependencies. MIT (per lane licence).

export const GOLDEN = (Math.sqrt(5) - 1) / 2;            // 1/phi, 1-D optimal (Weyl)
export const PLASTIC = Math.cbrt(0.5 + Math.sqrt(23 / 108)) +
  Math.cbrt(0.5 - Math.sqrt(23 / 108));                   // rho: x^3 = x + 1

const frac = (x) => x - Math.floor(x);

// Index form (bounded ulp error; use for quality-critical sampling).
export function r1(i) { return frac((i + 1) * GOLDEN); }
export function r2(i) {
  return [frac((i + 1) / PLASTIC), frac((i + 1) / (PLASTIC * PLASTIC))];
}

// Incremental form: one add per sample (cheapest possible sampler).
export function makeR1(start = 0) {
  let x = start;
  return function next() { x = frac(x + GOLDEN); return x; };
}
export function makeR2(start = [0, 0]) {
  const a1 = 1 / PLASTIC, a2 = 1 / (PLASTIC * PLASTIC);
  let x = start[0], y = start[1];
  return function next() {
    x = frac(x + a1); y = frac(y + a2);
    return [x, y];
  };
}
// Seeded d-dimensional Weyl sequence; good alpha: sqrt of primes (Kronecker).
export function makeWeyl(d, start = null) {
  const alpha = [];
  for (let k = 0; k < d; k++) alpha.push(Math.sqrt(k + 2) % 1);
  let s = (start || new Array(d).fill(0)).slice();
  return function next() {
    const out = new Array(d);
    for (let k = 0; k < d; k++) { s[k] = frac(s[k] + alpha[k]); out[k] = s[k]; }
    return out;
  };
}

// Radical inverse (van der Corput / Halton).
export function radicalInverse(i, base) {
  let b = 0, f = 1, r = 0, ii = i;
  while (ii > 0) {
    f /= base;
    b = ii % base;
    r += f * b;
    ii = (ii - b) / base;
  }
  return r;
}
export function halton2(i) { return [radicalInverse(i + 1, 2), radicalInverse(i + 1, 3)]; }

// Seeded PRNG baseline (splitmix32 — matches round4 phaseworld's splitmix
// philosophy; independent 32-bit implementation for this file).
export function makePRNG(seed = 0x9e3779b9) {
  let s = seed >>> 0;
  return function next() {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
    z = (z ^ (z >>> 15)) >>> 0;
    return z / 4294967296;
  };
}
export function makePRNG2(seed = 0x9e3779b9) {
  const a = makePRNG(seed), b = makePRNG(seed ^ 0x85ebca6b);
  return function next() { return [a(), b()]; };
}

// ---- independent oracle: star discrepancy (closed-box definition) ----
// D* = sup over [0,a]x[0,b] boxes of | #points in box / N - a*b |.
// The sup is attained at (a,b) = (x_i, y_j) corners of the point set.
// We evaluate the sup exactly with an O(N^2 log N) sweep (N <= ~2000).
export function starDiscrepancy2D(points) {
  const n = points.length;
  if (n === 0) return 0;
  const pts = points.slice().sort((p, q) => p[0] - q[0]);
  const ys = [];
  let dMax = 0;
  const consider = (c, a, b) => {
    const v = Math.abs(c / n - a * b);
    if (v > dMax) dMax = v;
  };
  consider(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const [x, y] = pts[i];
    // insert y into sorted ys
    let lo = 0, hi = ys.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (ys[mid] < y) lo = mid + 1; else hi = mid; }
    ys.splice(lo, 0, y);
    // For fixed a=x_i the sup over b is attained at b = y_j (after a jump)
    // or at b=1 (F decreases in b between jumps).
    let jMax = 0;
    for (let j = 0; j < ys.length; j++) {
      consider(j + 1, x, ys[j]);
      if (ys[j] > jMax) jMax = ys[j];
    }
    consider(i + 1, x, 1);
  }
  // a=1 corners: box [0,1]x[0,b] for every candidate b.
  for (let j = 0; j < ys.length; j++) {
    consider(j + 1, 1, ys[j]);
  }
  consider(n, 1, 1); // 1 - 1 = 0, kept for completeness
  return dMax;
}

// Monte-Carlo integration test function with a closed-form integral:
//   f(x,y) = 1/((x+2)(y+2)) on [0,1]^2 ; integral = ln(3/2)^2
export const MC_EXACT = Math.log(1.5) ** 2;
export function mcSample(stream, n) {
  let s = 0;
  for (let i = 0; i < n; i++) {
    const [x, y] = stream(i);
    s += 1 / ((x + 2) * (y + 2));
  }
  return s / n;
}
