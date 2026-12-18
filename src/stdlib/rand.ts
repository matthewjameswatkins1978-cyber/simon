import { DataBoundaryError } from "../core/data.js";
import { PureLibrary, TYPE_NUM, typeRecord } from "../core/types.js";

const TYPE_RAND_RES = typeRecord({ value: TYPE_NUM, seed: TYPE_NUM });
const TYPE_PT_2D = typeRecord({ x: TYPE_NUM, y: TYPE_NUM });

const GOLDEN = (Math.sqrt(5) - 1) / 2;
const PLASTIC = Math.cbrt(0.5 + Math.sqrt(23 / 108)) + Math.cbrt(0.5 - Math.sqrt(23 / 108));
const R2_A1 = 1 / PLASTIC;
const R2_A2 = 1 / (PLASTIC * PLASTIC);
const MAX_LOWDISC_INDEX = 1_000_000_000;

function frac(x: number): number {
  const r = x - Math.floor(x);
  return r === 0 ? 0 : r;
}

function assertLowDiscIndex(idxRaw: number, label: string): number {
  if (!Number.isSafeInteger(idxRaw) || idxRaw < 0 || idxRaw > MAX_LOWDISC_INDEX) {
    throw new DataBoundaryError(
      "INVALID_ARGUMENT",
      `${label} requires integer index in [0, ${MAX_LOWDISC_INDEX}], got ${String(idxRaw)}`
    );
  }
  return idxRaw;
}

function mulberryStep(seedRaw: number): { value: number; seed: number } {
  if (!Number.isSafeInteger(seedRaw)) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `Seed must be a safe integer, got ${seedRaw}`);
  }
  const nextSeed = (seedRaw + 0x6d2b79f5) >>> 0;
  let t = Math.imul(nextSeed ^ (nextSeed >>> 15), 1 | nextSeed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const u = (t ^ (t >>> 14)) >>> 0;
  return { value: u / 4294967296, seed: nextSeed };
}

export const STD_RAND: PureLibrary = {
  id: "std.rand",
  version: "1",
  functions: [
    {
      name: "rand.next",
      library: "std.rand",
      version: "1",
      params: [{ name: "seed", type: TYPE_NUM }],
      returnType: TYPE_RAND_RES,
      summary: "Deterministic Mulberry32 step returning { value in [0,1), seed }",
      impl: ([seed]) => {
        const r = mulberryStep(seed as number);
        return Object.freeze(Object.assign(Object.create(null), r));
      },
    },
    {
      name: "rand.int",
      library: "std.rand",
      version: "1",
      params: [{ name: "seed", type: TYPE_NUM }, { name: "min", type: TYPE_NUM }, { name: "max", type: TYPE_NUM }],
      returnType: TYPE_RAND_RES,
      summary: "Deterministic integer in [min, max] returning { value, seed }",
      impl: ([seed, minRaw, maxRaw]) => {
        const min = minRaw as number;
        const max = maxRaw as number;
        if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `rand.int requires safe integer min <= max, got [${min}, ${max}]`);
        }
        const span = max - min + 1;
        if (!Number.isSafeInteger(span) || span <= 0 || span > 0x100000000) {
          throw new DataBoundaryError("SAFE_INTEGER_OVERFLOW", `rand.int range [${min}, ${max}] exceeds 32-bit uniform span`);
        }
        const r = mulberryStep(seed as number);
        const val = min + Math.floor(r.value * span);
        return Object.freeze(Object.assign(Object.create(null), { value: val === 0 ? 0 : val, seed: r.seed }));
      },
    },
    {
      name: "rand.hash",
      library: "std.rand",
      version: "1",
      params: [{ name: "seed", type: TYPE_NUM }, { name: "x", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Deterministic 32-bit hash in [0, 1) from (seed, integer x)",
      impl: ([seedRaw, xRaw]) => {
        if (!Number.isSafeInteger(seedRaw) || !Number.isSafeInteger(xRaw)) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "rand.hash requires safe integer seed and x");
        }
        let h = ((seedRaw as number) ^ Math.imul(xRaw as number, 0x9e3779b1)) >>> 0;
        h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
        h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
      },
    },
    {
      name: "rand.lowdisc_1d",
      library: "std.rand",
      version: "1",
      params: [{ name: "index", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Deterministic golden-ratio 1D low-discrepancy sample in [0,1) for coverage/integration (not noise)",
      impl: ([idxRaw], ctx) => {
        const idx = assertLowDiscIndex(idxRaw as number, "rand.lowdisc_1d");
        ctx.burnFuel(1);
        return frac((idx + 1) * GOLDEN);
      },
    },
    {
      name: "rand.lowdisc_2d",
      library: "std.rand",
      version: "1",
      params: [{ name: "index", type: TYPE_NUM }],
      returnType: TYPE_PT_2D,
      summary: "Deterministic Roberts R2 2D low-discrepancy point in [0,1)^2 for coverage/supersampling (not noise)",
      impl: ([idxRaw], ctx) => {
        const idx = assertLowDiscIndex(idxRaw as number, "rand.lowdisc_2d");
        ctx.burnFuel(1);
        ctx.alloc(1);
        return Object.freeze(
          Object.assign(Object.create(null), {
            x: frac((idx + 1) * R2_A1),
            y: frac((idx + 1) * R2_A2),
          })
        );
      },
    },
  ],
};
