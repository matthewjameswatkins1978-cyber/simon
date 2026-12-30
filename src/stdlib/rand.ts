import { DataBoundaryError } from "../core/data.js";
import { PureLibrary, TYPE_NUM, typeList, typeRecord } from "../core/types.js";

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

function sample(seed: number, x: number): number {
  let h = ((seed) ^ Math.imul(x, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function checkedSeed(raw: unknown): number {
  if (!Number.isSafeInteger(raw)) throw new DataBoundaryError("INVALID_ARGUMENT", "Expected a safe integer seed");
  return (raw as number) >>> 0;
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
        return sample(seedRaw as number, xRaw as number);
      },
    },
    {
      name: "rand.permutation", library: "std.rand", version: "1",
      params: [{ name: "seed", type: TYPE_NUM }, { name: "count", type: TYPE_NUM }],
      returnType: typeList(TYPE_NUM),
      summary: "Shuffle indices 0..count without replacement. Apply with gather(list, indices).",
      impl: ([seed, count], ctx) => {
        let state = checkedSeed(seed);
        const n = count as number;
        if (!Number.isSafeInteger(n) || n < 0 || n > ctx.limits.maxListLength) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "Permutation size must be an integer from 0 to maxListLength");
        }
        ctx.burnFuel(Math.max(1, n));
        ctx.alloc(1);
        const order = Array.from({ length: n }, (_, i) => i);
        for (let i = n - 1; i > 0; i--) {
          const r = mulberryStep(state);
          state = r.seed;
          const j = Math.floor(r.value * (i + 1));
          [order[i], order[j]] = [order[j]!, order[i]!];
        }
        return Object.freeze(order);
      },
    },
    {
      name: "rand.weighted", library: "std.rand", version: "1",
      params: [{ name: "seed", type: TYPE_NUM }, { name: "weights", type: typeList(TYPE_NUM) }],
      returnType: TYPE_RAND_RES,
      summary: "Draw a zero-based index by relative weight and return {value, seed}. Zero weights never win.",
      impl: ([seed, raw], ctx) => {
        const r = mulberryStep(checkedSeed(seed));
        const weights = raw as readonly number[];
        ctx.burnFuel(Math.max(1, 2 * weights.length));
        let sum = 0;
        for (const w of weights) {
          if (w < 0 || !Number.isFinite(w)) throw new DataBoundaryError("INVALID_ARGUMENT", "Weights must be finite and non-negative");
          sum += w;
        }
        if (!Number.isFinite(sum) || sum <= 0) throw new DataBoundaryError("INVALID_ARGUMENT", "Weights need a positive finite sum");
        const target = r.value * sum;
        let cumulative = 0, value = 0;
        for (let i = 0; i < weights.length; i++) {
          const w = weights[i]!;
          if (!w) continue;
          value = i;
          cumulative += w;
          if (target < cumulative) break;
        }
        ctx.alloc(1);
        return Object.freeze(Object.assign(Object.create(null), { value, seed: r.seed }));
      },
    },
    {
      name: "rand.noise", library: "std.rand", version: "1",
      params: [{ name: "seed", type: TYPE_NUM }, { name: "x", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Smooth seeded value noise in [0,1] through rand.hash at integer coordinates.",
      impl: ([raw, position], ctx) => {
        const seed = checkedSeed(raw);
        const x = position as number;
        const i = Math.floor(x);
        if (!Number.isSafeInteger(i) || !Number.isSafeInteger(i + 1)) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "Noise needs two safe integer neighbours");
        }
        ctx.burnFuel(2);
        const t = x - i;
        const a = sample(seed, i);
        return a + (sample(seed, i + 1) - a) * t * t * (3 - 2 * t);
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
