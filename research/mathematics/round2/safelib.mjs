// SIMON-MATH-002 candidate finite safe-integer rational library (plain Simon `num` pairs [n, d]).
// Contract: inputs must be safe integers, d > 0. Every intermediate is checked; on any unsafe
// intermediate the operation returns { ok:false, code:"RAT_OVERFLOW" } — a conservative rejection.
// It NEVER returns a wrong (rounded) answer: a product/sum of safe integers that exceeds the safe
// range is represented by a double >= 2^53 in magnitude, which Number.isSafeInteger rejects.
const MAX = Number.MAX_SAFE_INTEGER;
const ok = (v) => ({ ok: true, value: v });
const fail = (code) => ({ ok: false, code });
const safe = (x) => Number.isSafeInteger(x);
function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; }
export function validate(n, d) {
  if (!safe(n) || !safe(d)) return fail("RAT_NON_SAFE_INTEGER");
  if (d === 0) return fail("RAT_ZERO_DENOMINATOR");
  return null;
}
export function make(n, d) {
  const bad = validate(n, d); if (bad) return bad;
  if (n === 0) return ok([0, 1]);
  let nn = n, dd = d; if (dd < 0) { nn = -nn; dd = -dd; }
  const g = gcd(nn, dd); return ok([nn / g, dd / g]);
}
const chk = (x) => (safe(x) ? x : null); // null sentinel => overflow
export function add(a, b) {
  // Add via gcd of denominators to minimise intermediates: n = an*(bd/g) + bn*(ad/g), d = (ad/g)*bd.
  const g = gcd(a[1], b[1]), ad = a[1] / g, bd = b[1] / g;
  const t1 = chk(a[0] * bd), t2 = chk(b[0] * ad), n = t1 === null || t2 === null ? null : chk(t1 + t2);
  const d = chk(ad * b[1]);
  if (n === null || d === null) return fail("RAT_OVERFLOW");
  return make(n, d);
}
export const sub = (a, b) => add(a, [-b[0], b[1]]);
export function mul(a, b) {
  // Cross-cancel BEFORE multiplying: (an/g1)*(bn/g2) / ((ad/g2)*(bd/g1)).
  const g1 = gcd(a[0], b[1]), g2 = gcd(b[0], a[1]);
  const n = chk((a[0] / g1) * (b[0] / g2)), d = chk((a[1] / g2) * (b[1] / g1));
  if (n === null || d === null) return fail("RAT_OVERFLOW");
  return make(n, d);
}
export const cmp = (a, b) => { const l = a[0] * b[1], r = b[0] * a[1]; if (!safe(l) || !safe(r)) return fail("RAT_OVERFLOW"); return ok(l < r ? -1 : l > r ? 1 : 0); };
export const eq = (a, b) => a[0] === b[0] && a[1] === b[1];

// --- F03-adjacent narrow helpers: finite matrix and seeded RNG with explicit domain checks ---
export function matRotate(theta) {
  if (!Number.isFinite(theta)) return fail("NON_FINITE_INPUT");
  // Angle is finite but huge angles lose all meaning in double argument reduction; policy: reject |theta| > 2^26 (~one-bit-of-phase left), do not silently return inaccurate cos/sin.
  if (Math.abs(theta) > 67108864) return fail("ANGLE_OUT_OF_DOMAIN");
  const c = Math.cos(theta), s = Math.sin(theta);
  return ok({ a: c, b: -s, c: s, d: c }); // note: fields renamed below by caller convention a,b,c,d = m00,m01,m10,m11
}
export function splitmix32(seed) {
  if (!safe(seed)) return fail("RNG_NON_SAFE_SEED");
  let s = seed >>> 0;
  return ok(() => { s = (s + 0x9e3779b9) >>> 0; let z = s; z = Math.imul(z ^ (z >>> 16), 0x21f0aaad); z = Math.imul(z ^ (z >>> 15), 0x735a2d97); return ((z ^ (z >>> 15)) >>> 0) / 4294967296; });
}
export function randInt(seed, lo, hi) {
  if (!safe(seed) || !safe(lo) || !safe(hi) || lo > hi) return fail("RNG_BAD_RANGE");
  const span = hi - lo; if (!safe(span) || span > 4294967295) return fail("RNG_RANGE_TOO_WIDE"); // narrow scope: 32-bit spans only
  const gen = splitmix32(seed); if (!gen.ok) return gen;
  return ok(lo + Math.floor(gen.value() * (span + 1)));
}
export { MAX };
