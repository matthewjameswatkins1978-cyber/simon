// SIMON-MATH-002 independent BigInt oracle (RESEARCH ONLY — not a proposed kernel type).
// Exact rational time: rat = frozen [num, den] BigInt, den > 0, gcd(|num|, den) = 1, zero = [0n, 1n].
const bgcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
export function rat(n, d = 1n) {
  n = BigInt(n); d = BigInt(d);
  if (d === 0n) throw new RangeError("zero denominator");
  if (n === 0n) return Object.freeze([0n, 1n]);
  if (d < 0n) { n = -n; d = -d; }
  const g = bgcd(n, d); return Object.freeze([n / g, d / g]);
}
export const add = (a, b) => rat(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
export const sub = (a, b) => rat(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
export const mul = (a, b) => rat(a[0] * b[0], a[1] * b[1]);
export const cmp = (a, b) => { const l = a[0] * b[1], r = b[0] * a[1]; return l < r ? -1 : l > r ? 1 : 0; };
export const eq = (a, b) => a[0] === b[0] && a[1] === b[1];
export const isPositive = (a) => a[0] > 0n;

/** Exact conversion to integer ticks at `ticksPerUnit` (BigInt > 0). Rejects non-representable times; never rounds. */
export function toTicks(t, ticksPerUnit) {
  const scaled = mul(t, rat(ticksPerUnit));
  if (scaled[1] !== 1n) throw new RangeError(`time ${t} not representable at ${ticksPerUnit} ticks/unit`);
  return scaled[0];
}
export const fromTicks = (ticks, ticksPerUnit) => rat(BigInt(ticks), BigInt(ticksPerUnit));

/** Half-open window [lo, hi): lo inclusive, hi exclusive. Requires lo <= hi; empty window allowed. */
export function inWindow(t, lo, hi) {
  if (cmp(lo, hi) > 0) throw new RangeError("window lo > hi");
  return cmp(t, lo) >= 0 && cmp(t, hi) < 0;
}
/** Onsets of segments with explicit durations: prefix sums starting at `offset` (may be negative = pickup/anacrusis). Every duration must be positive. */
export function onsets(durations, offset = rat(0)) {
  const out = [offset]; let acc = offset;
  for (const d of durations) { if (!isPositive(d)) throw new RangeError("duration must be positive"); acc = add(acc, d); out.push(acc); }
  return Object.freeze(out); // length = durations.length + 1; onset[i] starts segment i; last = total end
}
/** Smallest t > 0 that is an integer multiple of both periods (exact period alignment / realignment). */
export function align(p, q) {
  if (!isPositive(p) || !isPositive(q)) throw new RangeError("periods must be positive");
  // lcm of rationals in lowest terms: lcm(nums) / gcd(dens)
  const lcm = (a, b) => (a / bgcd(a, b)) * b;
  return rat(lcm(p[0], q[0]), bgcd(p[1], q[1]));
}
export { bgcd };
