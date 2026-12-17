// Exact rational arithmetic on BigInt (normalised, denominator > 0) and float intervals.
// Zero dependencies. Rationals suit discrete time, rhythm and pitch ratios; intervals bound float error.
const bgcd = (a, b) => (b === 0n ? (a < 0n ? -a : a) : bgcd(b, a % b));
export function rat(n, d = 1n) {
  n = BigInt(n); d = BigInt(d);
  if (d === 0n) throw new RangeError("zero denominator");
  if (d < 0n) { n = -n; d = -d; }
  const g = bgcd(n, d) || 1n;
  return Object.freeze([n / g, d / g]);
}
export const radd = (a, b) => rat(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
export const rmul = (a, b) => rat(a[0] * b[0], a[1] * b[1]);
export const rtoNumber = (a) => Number(a[0]) / Number(a[1]);
export const req = (a, b) => a[0] === b[0] && a[1] === b[1];

// Interval [lo, hi] with outward-naive (non-directed-rounding) float ops: a library-level bound, not a proof.
export const iv = (lo, hi) => Object.freeze([lo, hi]);
export const iadd = (a, b) => iv(a[0] + b[0], a[1] + b[1]);
export const imul = (a, b) => {
  const p = [a[0] * b[0], a[0] * b[1], a[1] * b[0], a[1] * b[1]];
  return iv(Math.min(...p), Math.max(...p));
};
export const iwidth = (a) => a[1] - a[0];
