/*
 * sdf.js — SIMON-GRAPHICS-007 prototype 2: exact squared Euclidean distance
 * transform (research prototype, zero dependencies).
 *
 * The forgotten-but-fundamental line: Danielsson 1980 ("Euclidean distance
 * mapping") -> Meijster/Roerdink/Hesselink 2000 (general linear-time DT) ->
 * Felzenszwalb & Huttenlocher 2012 (Theory of Computing: "Distance
 * Transforms of Sampled Functions" — lower envelope of parabolas, O(n) per
 * dimension). Two separable 1D passes give the EXACT squared Euclidean
 * distance transform of a binary seed grid — the engine behind SDF sprites,
 * AA edges, outlines and erosion/dilation (Glass '78 sprites; Toolglass AA).
 *
 * squaredEDT(grid) -> Float64Array of exact squared distances to the nearest
 * seed cell (0 at seeds). Grid = { width, height, seed(x,y) -> bool } — the
 * input predicate is injected, so tests use seeded shapes and the browser
 * demo can feed canvas masks.
 *
 * Brute-force reference lives in testing/grid-oracle.js (independent).
 * Deterministic; bounded by width·height (validated, cap 4M cells).
 * Licensing: clean-room implementation of the published envelope-of-parabolas
 * algorithm (Felzenszwalb & Huttenlocher, Theory of Computing 8(19), 2012 —
 * public algorithm description; this code is original).
 */
const err = (code, message) => ({ ok: false, error: { code, message: message || code } });

const MAX_CELLS = 4 * 1024 * 1024;

/* lower envelope of parabolas: 1D squared distance transform (FH2012 §2). */
function dt1d(f, n, out) {
  const INF = Number.POSITIVE_INFINITY;
  const v = new Int32Array(n); // locations of parabolas in the lower envelope
  const z = new Float64Array(n + 1); // boundaries between parabolas
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s;
    for (;;) {
      const p = v[k];
      s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p);
      if (s <= z[k]) {
        k -= 1;
        if (k < 0) { k = 0; break; }
        continue;
      }
      break;
    }
    k += 1;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k += 1;
    const p = v[k];
    const dq = q - p;
    out[q] = dq * dq + f[p];
  }
}

/*
 * squaredEDT({ width, height, seed }) -> { ok:true, dist: Float64Array } |
 * { ok:false, error }. dist[y*width+x] = squared distance to nearest seed.
 * Seeds are cells with seed(x,y) === true. Empty grids (no seeds) are
 * refused EMPTY_GRID; every cell a seed yields all zeros.
 */
export function squaredEDT(grid) {
  if (!grid || typeof grid !== 'object') return err('GRID_SHAPE');
  const { width, height, seed } = grid;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
    return err('GRID_DIMENSIONS');
  }
  if (width * height > MAX_CELLS) return err('GRID_TOO_LARGE');
  if (typeof seed !== 'function') return err('GRID_SEED_FN');

  // Finite sentinel inside float64 exact-integer range: any larger and
  // f[q] + q*q loses q*q to rounding (found by test — FINDINGS F1).
  // Max real squared distance on this grid is <= (w-1)^2 + (h-1)^2.
  const INF = (width + height) * (width + height) + 1;
  const n = width * height;
  const f = new Float64Array(n);
  let anySeed = false;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const isSeed = seed(x, y);
      if (isSeed === true) {
        anySeed = true;
        f[y * width + x] = 0;
      } else if (isSeed === false) {
        f[y * width + x] = INF;
      } else {
        return err('GRID_SEED_NOT_BOOL');
      }
    }
  }
  if (!anySeed) return err('GRID_EMPTY');

  const col = new Float64Array(Math.max(width, height));
  const out = new Float64Array(Math.max(width, height));
  // pass 1: columns
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) col[y] = f[y * width + x];
    dt1d(col, height, out);
    for (let y = 0; y < height; y++) f[y * width + x] = out[y];
  }
  // pass 2: rows
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) col[x] = f[y * width + x];
    dt1d(col, width, out);
    for (let x = 0; x < width; x++) f[y * width + x] = out[x];
  }
  return { ok: true, dist: f, width, height };
}

/* Convenience: sqrt distances (for display), still exact until the sqrt. */
export function toDistance(edt) {
  if (!edt || !edt.ok) return err('EDT_REQUIRED');
  const out = new Float64Array(edt.dist.length);
  for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(edt.dist[i]);
  return { ok: true, dist: out };
}
