import { DataBoundaryError } from "../core/data.js";
import { PureLibrary, TYPE_BOOL, TYPE_NUM, typeRecord } from "../core/types.js";

const TYPE_RAT = typeRecord({ n: TYPE_NUM, d: TYPE_NUM });

function gcdInt(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0 ? 1 : x;
}

function makeRat(nRaw: number, dRaw: number) {
  if (!Number.isSafeInteger(nRaw) || !Number.isSafeInteger(dRaw)) {
    throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", `Rational component out of safe integer range (${nRaw}/${dRaw})`);
  }
  if (dRaw === 0) {
    throw new DataBoundaryError("DIVISION_BY_ZERO", "Rational denominator cannot be zero");
  }
  const sign = dRaw < 0 ? -1 : 1;
  const nSigned = nRaw * sign;
  const dPos = Math.abs(dRaw);
  const g = gcdInt(nSigned, dPos);
  const n = nSigned / g;
  const d = dPos / g;
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d)) {
    throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", "Normalized rational overflow");
  }
  return Object.freeze(Object.assign(Object.create(null), { n: n === 0 ? 0 : n, d }));
}

function readRat(raw: unknown): { n: number; d: number } {
  const r = raw as { n: number; d: number };
  if (!Number.isSafeInteger(r.n) || !Number.isSafeInteger(r.d) || r.d <= 0) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `Invalid rational { n: ${r.n}, d: ${r.d} }`);
  }
  return r;
}

function safeMul(a: number, b: number): number {
  const p = a * b;
  if (!Number.isSafeInteger(p)) {
    throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", `Safe integer overflow in rational multiplication (${a} * ${b})`);
  }
  return p;
}

function safeAdd(a: number, b: number): number {
  const s = a + b;
  if (!Number.isSafeInteger(s)) {
    throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", `Safe integer overflow in rational addition (${a} + ${b})`);
  }
  return s;
}

function cmpRat(a: { n: number; d: number }, b: { n: number; d: number }): number {
  const lhs = safeMul(a.n, b.d);
  const rhs = safeMul(b.n, a.d);
  return lhs < rhs ? -1 : lhs > rhs ? 1 : 0;
}

export const STD_TIME: PureLibrary = {
  id: "std.time",
  version: "1",
  functions: [
    {
      name: "time.rat",
      library: "std.time",
      version: "1",
      params: [{ name: "n", type: TYPE_NUM }, { name: "d", type: TYPE_NUM }],
      returnType: TYPE_RAT,
      summary: "Construct normalized exact rational { n, d } with d > 0",
      impl: ([n, d]) => makeRat(n as number, d as number),
    },
    {
      name: "time.add",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT }, { name: "b", type: TYPE_RAT }],
      returnType: TYPE_RAT,
      summary: "Exact rational addition",
      impl: ([aRaw, bRaw]) => {
        const a = readRat(aRaw);
        const b = readRat(bRaw);
        const g = gcdInt(a.d, b.d);
        const bdg = b.d / g;
        const adg = a.d / g;
        return makeRat(safeAdd(safeMul(a.n, bdg), safeMul(b.n, adg)), safeMul(a.d, bdg));
      },
    },
    {
      name: "time.sub",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT }, { name: "b", type: TYPE_RAT }],
      returnType: TYPE_RAT,
      summary: "Exact rational subtraction",
      impl: ([aRaw, bRaw]) => {
        const a = readRat(aRaw);
        const b = readRat(bRaw);
        const g = gcdInt(a.d, b.d);
        const bdg = b.d / g;
        const adg = a.d / g;
        return makeRat(safeAdd(safeMul(a.n, bdg), -safeMul(b.n, adg)), safeMul(a.d, bdg));
      },
    },
    {
      name: "time.mul",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT }, { name: "b", type: TYPE_RAT }],
      returnType: TYPE_RAT,
      summary: "Exact rational multiplication",
      impl: ([aRaw, bRaw]) => {
        const a = readRat(aRaw);
        const b = readRat(bRaw);
        const g1 = gcdInt(a.n, b.d);
        const g2 = gcdInt(b.n, a.d);
        return makeRat(safeMul(a.n / g1, b.n / g2), safeMul(a.d / g2, b.d / g1));
      },
    },
    {
      name: "time.cmp",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT }, { name: "b", type: TYPE_RAT }],
      returnType: TYPE_NUM,
      summary: "Compare rationals: -1, 0, or 1",
      impl: ([aRaw, bRaw]) => cmpRat(readRat(aRaw), readRat(bRaw)),
    },
    {
      name: "time.eq",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT }, { name: "b", type: TYPE_RAT }],
      returnType: TYPE_BOOL,
      summary: "Exact rational equality",
      impl: ([aRaw, bRaw]) => cmpRat(readRat(aRaw), readRat(bRaw)) === 0,
    },
    {
      name: "time.to_ticks",
      library: "std.time",
      version: "1",
      params: [{ name: "t", type: TYPE_RAT }, { name: "ppq", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Convert rational beat time to exact integer ticks at PPQ; rejects inexact conversion",
      impl: ([tRaw, ppqRaw]) => {
        const t = readRat(tRaw);
        const ppq = ppqRaw as number;
        if (!Number.isSafeInteger(ppq) || ppq <= 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `ppq must be positive safe integer, got ${ppq}`);
        }
        const num = safeMul(t.n, ppq);
        if (num % t.d !== 0) {
          throw new DataBoundaryError("INEXACT_TICK_CONVERSION", `${t.n}/${t.d} at ppq=${ppq} is not an exact integer tick`);
        }
        const ticks = num / t.d;
        return ticks === 0 ? 0 : ticks;
      },
    },
    {
      name: "time.in_window",
      library: "std.time",
      version: "1",
      params: [{ name: "t", type: TYPE_RAT }, { name: "start", type: TYPE_RAT }, { name: "end", type: TYPE_RAT }],
      returnType: TYPE_BOOL,
      summary: "Half-open window check start <= t < end",
      impl: ([tRaw, sRaw, eRaw]) => {
        const t = readRat(tRaw);
        const s = readRat(sRaw);
        const e = readRat(eRaw);
        return cmpRat(t, s) >= 0 && cmpRat(t, e) < 0;
      },
    },
  ],
};
