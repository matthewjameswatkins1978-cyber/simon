// Spike B — one dyadic multiscale primitive (orthonormal Haar) shared by image fields
// and audio signals. Claim under test: the same averaging/differencing cascade that
// compresses a rendered SDF field image also denoises/analyses a 1-D sound, with
// perfect reconstruction and exact energy preservation (Parseval), beating a
// same-budget low-pass (approximation-only) baseline on the image task.
// Zero dependencies. Sizes must be powers of two (bounded, checked).

const checkPow2 = (n, what) => { if (n < 2 || (n & (n - 1)) !== 0) throw new RangeError(`${what} length ${n} not a power of two >= 2`); };
const S = Math.SQRT1_2;

export function haar1d(x) {
  checkPow2(x.length, "haar1d");
  const a = Float64Array.from(x);
  for (let len = a.length; len > 1; len >>= 1) {
    const half = len >> 1, tmp = new Float64Array(len);
    for (let i = 0; i < half; i++) { const p = a[2 * i], q = a[2 * i + 1]; tmp[i] = (p + q) * S; tmp[half + i] = (p - q) * S; }
    a.set(tmp.subarray(0, len), 0);
  }
  return a;
}
export function ihaar1d(c) {
  checkPow2(c.length, "ihaar1d");
  const a = Float64Array.from(c);
  for (let len = 2; len <= a.length; len <<= 1) {
    const half = len >> 1, tmp = new Float64Array(len);
    for (let i = 0; i < half; i++) { const p = a[i], q = a[half + i]; tmp[2 * i] = (p + q) * S; tmp[2 * i + 1] = (p - q) * S; }
    a.set(tmp.subarray(0, len), 0);
  }
  return a;
}
/** In-place-style 2D transform on an array of rows (square, power of two). Returns rows. */
export function haar2d(rows) {
  const n = rows.length; checkPow2(n, "haar2d");
  const m = rows.map((r) => haar1d(r));
  const cols = [];
  for (let c = 0; c < n; c++) cols.push(haar1d(m.map((r) => r[c])));
  return Array.from({ length: n }, (_, r) => cols.map((col) => col[r]));
}
export function ihaar2d(rows) {
  const n = rows.length; checkPow2(n, "ihaar2d");
  const cols = [];
  for (let c = 0; c < n; c++) cols.push(ihaar1d(rows.map((r) => r[c])));
  const m = Array.from({ length: n }, (_, r) => cols.map((col) => col[r]));
  return m.map((r) => [...ihaar1d(r)]);
}
/** Keep the k largest-magnitude coefficients, zero the rest. Deterministic tie-break by index. */
export function topK(flat, k) {
  const idx = [...flat.keys()].sort((a, b) => Math.abs(flat[b]) - Math.abs(flat[a]) || a - b);
  const keep = new Set(idx.slice(0, k));
  return flat.map((v, i) => (keep.has(i) ? v : 0));
}
/** Approximation-only baseline: keep an m×m top-left (coarsest) block, zero details. */
export function approxOnly(rows, m) {
  return rows.map((row, r) => row.map((v, c) => (r < m && c < m ? v : 0)));
}
export const relErr = (a, b) => { let n = 0, d = 0; for (let i = 0; i < a.length; i++) { n += (a[i] - b[i]) ** 2; d += b[i] ** 2; } return Math.sqrt(n / d); };
export const energy = (a) => a.reduce((s, v) => s + v * v, 0);
