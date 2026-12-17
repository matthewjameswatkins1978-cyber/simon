import { addRat, assertCanonicalRat, cmpRat, eqRat, makeRat, mulRat, ratToTicks, subRat } from "../core/rational.js";
import { PureLibrary, TYPE_BOOL, TYPE_NUM, typeRecord } from "../core/types.js";

const TYPE_RAT = typeRecord({ n: TYPE_NUM, d: TYPE_NUM });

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
      impl: ([n, d], ctx) => makeRat(n as number, d as number, () => ctx.burnFuel(1), "DIVISION_BY_ZERO"),
    },
    {
      name: "time.add",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT }, { name: "b", type: TYPE_RAT }],
      returnType: TYPE_RAT,
      summary: "Exact rational addition",
      impl: ([aRaw, bRaw], ctx) => addRat(assertCanonicalRat(aRaw), assertCanonicalRat(bRaw), () => ctx.burnFuel(1)),
    },
    {
      name: "time.sub",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT }, { name: "b", type: TYPE_RAT }],
      returnType: TYPE_RAT,
      summary: "Exact rational subtraction",
      impl: ([aRaw, bRaw], ctx) => subRat(assertCanonicalRat(aRaw), assertCanonicalRat(bRaw), () => ctx.burnFuel(1)),
    },
    {
      name: "time.mul",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT }, { name: "b", type: TYPE_RAT }],
      returnType: TYPE_RAT,
      summary: "Exact rational multiplication",
      impl: ([aRaw, bRaw], ctx) => mulRat(assertCanonicalRat(aRaw), assertCanonicalRat(bRaw), () => ctx.burnFuel(1)),
    },
    {
      name: "time.cmp",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT }, { name: "b", type: TYPE_RAT }],
      returnType: TYPE_NUM,
      summary: "Compare rationals: -1, 0, or 1",
      impl: ([aRaw, bRaw], ctx) => cmpRat(assertCanonicalRat(aRaw, () => ctx.burnFuel(1)), assertCanonicalRat(bRaw, () => ctx.burnFuel(1))),
    },
    {
      name: "time.eq",
      library: "std.time",
      version: "1",
      params: [{ name: "a", type: TYPE_RAT }, { name: "b", type: TYPE_RAT }],
      returnType: TYPE_BOOL,
      summary: "Exact rational equality",
      impl: ([aRaw, bRaw], ctx) => eqRat(assertCanonicalRat(aRaw, () => ctx.burnFuel(1)), assertCanonicalRat(bRaw, () => ctx.burnFuel(1))),
    },
    {
      name: "time.to_ticks",
      library: "std.time",
      version: "1",
      params: [{ name: "t", type: TYPE_RAT }, { name: "ppq", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Convert rational beat time to exact integer ticks at PPQ; rejects inexact conversion",
      impl: ([tRaw, ppqRaw], ctx) => ratToTicks(assertCanonicalRat(tRaw, () => ctx.burnFuel(1)), ppqRaw as number),
    },
    {
      name: "time.in_window",
      library: "std.time",
      version: "1",
      params: [{ name: "t", type: TYPE_RAT }, { name: "start", type: TYPE_RAT }, { name: "end", type: TYPE_RAT }],
      returnType: TYPE_BOOL,
      summary: "Half-open window check start <= t < end",
      impl: ([tRaw, sRaw, eRaw], ctx) => {
        const t = assertCanonicalRat(tRaw, () => ctx.burnFuel(1));
        const s = assertCanonicalRat(sRaw, () => ctx.burnFuel(1));
        const e = assertCanonicalRat(eRaw, () => ctx.burnFuel(1));
        return cmpRat(t, s) >= 0 && cmpRat(t, e) < 0;
      },
    },
  ],
};
