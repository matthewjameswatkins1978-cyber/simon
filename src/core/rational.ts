import { DataBoundaryError } from "./data.js";

export type RatValue = {
  readonly n: number;
  readonly d: number;
};

export function gcdInt(a: number, b: number, onStep?: () => void): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    onStep?.();
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0 ? 1 : x;
}

export function safeMulInt(a: number, b: number): number {
  const p = a * b;
  if (!Number.isSafeInteger(p)) {
    throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", `Safe integer overflow in rational multiplication (${a} * ${b})`);
  }
  return p === 0 ? 0 : p;
}

export function safeAddInt(a: number, b: number): number {
  const s = a + b;
  if (!Number.isSafeInteger(s)) {
    throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", `Safe integer overflow in rational addition (${a} + ${b})`);
  }
  return s === 0 ? 0 : s;
}

export function makeRat(
  nRaw: number,
  dRaw: number,
  onStep?: () => void,
  zeroDenomCode = "INVALID_RATIONAL"
): RatValue {
  if (!Number.isSafeInteger(nRaw) || !Number.isSafeInteger(dRaw)) {
    throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", `Rational component out of safe integer range (${nRaw}/${dRaw})`);
  }
  if (dRaw === 0) {
    throw new DataBoundaryError(zeroDenomCode, "Rational denominator cannot be zero");
  }
  if (nRaw === 0) {
    return Object.freeze(Object.assign(Object.create(null), { n: 0, d: 1 }));
  }
  const sign = dRaw < 0 ? -1 : 1;
  const nSigned = nRaw * sign;
  const dPos = Math.abs(dRaw);
  const g = gcdInt(nSigned, dPos, onStep);
  const n = nSigned / g;
  const d = dPos / g;
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d)) {
    throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", "Normalized rational overflow");
  }
  return Object.freeze(Object.assign(Object.create(null), { n: n === 0 ? 0 : n, d }));
}

export function assertCanonicalRat(raw: unknown, onStep?: () => void): RatValue {
  if (typeof raw !== "object" || raw === null) {
    throw new DataBoundaryError("INVALID_RATIONAL", "Expected rational record { n, d }");
  }
  const r = raw as { n: unknown; d: unknown };
  if (typeof r.n !== "number" || typeof r.d !== "number" || !Number.isSafeInteger(r.n) || !Number.isSafeInteger(r.d) || r.d <= 0) {
    throw new DataBoundaryError("INVALID_RATIONAL", `Invalid rational { n: ${String(r.n)}, d: ${String(r.d)} }`);
  }
  if (r.n === 0 && r.d !== 1) {
    throw new DataBoundaryError("INVALID_RATIONAL", `Non-canonical zero rational { n: ${r.n}, d: ${r.d} }`);
  }
  if (r.n !== 0 && gcdInt(r.n, r.d, onStep) !== 1) {
    throw new DataBoundaryError("INVALID_RATIONAL", `Non-canonical rational { n: ${r.n}, d: ${r.d} }`);
  }
  return { n: r.n === 0 ? 0 : r.n, d: r.d };
}

export function assertPositiveRat(raw: unknown, onStep?: () => void): RatValue {
  const r = assertCanonicalRat(raw, onStep);
  if (r.n <= 0) {
    throw new DataBoundaryError("NON_POSITIVE_DURATION", `Duration must be strictly positive, got ${r.n}/${r.d}`);
  }
  return r;
}

export function addRat(a: RatValue, b: RatValue, onStep?: () => void): RatValue {
  const g = gcdInt(a.d, b.d, onStep);
  const bdg = b.d / g;
  const adg = a.d / g;
  return makeRat(safeAddInt(safeMulInt(a.n, bdg), safeMulInt(b.n, adg)), safeMulInt(a.d, bdg), onStep);
}

export function subRat(a: RatValue, b: RatValue, onStep?: () => void): RatValue {
  return addRat(a, { n: -b.n, d: b.d }, onStep);
}

export function mulRat(a: RatValue, b: RatValue, onStep?: () => void): RatValue {
  const g1 = gcdInt(a.n, b.d, onStep);
  const g2 = gcdInt(b.n, a.d, onStep);
  return makeRat(safeMulInt(a.n / g1, b.n / g2), safeMulInt(a.d / g2, b.d / g1), onStep);
}

export function cmpRat(a: RatValue, b: RatValue): number {
  const lhs = safeMulInt(a.n, b.d);
  const rhs = safeMulInt(b.n, a.d);
  return lhs < rhs ? -1 : lhs > rhs ? 1 : 0;
}

export function eqRat(a: RatValue, b: RatValue): boolean {
  return a.n === b.n && a.d === b.d;
}

export function ratToTicks(t: RatValue, ppq: number): number {
  if (!Number.isSafeInteger(ppq) || ppq <= 0) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `ppq must be positive safe integer, got ${ppq}`);
  }
  const num = safeMulInt(t.n, ppq);
  if (num % t.d !== 0) {
    throw new DataBoundaryError("INEXACT_TICK_CONVERSION", `${t.n}/${t.d} at ppq=${ppq} is not an exact integer tick`);
  }
  const ticks = num / t.d;
  return ticks === 0 ? 0 : ticks;
}
