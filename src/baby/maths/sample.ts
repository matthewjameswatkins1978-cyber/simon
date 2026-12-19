// SIMON-BABY-MATHS-001: low-discrepancy sampling.
// Bounded sampling shell over std.rand's deterministic sequences
// (rand.lowdisc_1d golden-ratio, rand.lowdisc_2d Roberts R2), applied to the
// baby maths field trees from field.ts. For coverage, integration, and
// supersampling - not noise; for noise use the seeded std.rand streams.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation. Outputs are frozen JSON-serialisable
// plain data.
//
// Low-discrepancy points are only produced for inputDim 1 and 2 (matching the
// std.rand primitives); higher dimensions are refused explicitly rather than
// approximated with degraded constructions (UNSUPPORTED_DIM).

import { DataBoundaryError } from "../../core/data.js";
import { DEFAULT_LIMITS, type Limits, type PureFnContract, type PureFnContext } from "../../core/types.js";
import { validateField, evalFieldTree, type FieldNode, type FieldSort } from "./field.js";
import { STD_RAND } from "../../stdlib/rand.js";
import { STD_MATH } from "../../stdlib/math.js";

export const SAMPLE_LIMITS = Object.freeze({
  maxPoints: 4_096,
});

/** Request for low-discrepancy samples of a field over a box domain. */
export interface LowDiscSpec {
  readonly count: number;
  /** Deterministic disjoint subsequence offset; sample k uses index indexBase + k. */
  readonly indexBase?: number;
  /** Axis-aligned domain corners; default is the unit box [0,1)^dim. */
  readonly domain?: { readonly lo: readonly number[]; readonly hi: readonly number[] };
}

export interface SampleStats {
  readonly min: number;
  readonly max: number;
  readonly mean: number;
}

/** Frozen sample set: points, evaluated values, and scalar stats (scalar fields only). */
export interface FieldSamples {
  readonly kind: "baby.maths.field-samples";
  readonly precision: "approximate";
  readonly sampler: string;
  readonly inputDim: number;
  readonly sort: FieldSort;
  readonly count: number;
  readonly indexBase: number;
  readonly domain: { readonly lo: readonly number[]; readonly hi: readonly number[] };
  readonly points: readonly (readonly number[])[];
  /** One entry per point: number for scalar fields, frozen vector array for vector sorts. */
  readonly values: readonly (number | readonly number[])[];
  readonly stats: SampleStats | null;
}

const randFn = (name: string): PureFnContract => {
  const hit = STD_RAND.functions.find((f) => f.name === name);
  if (hit === undefined) throw new DataBoundaryError("MISSING_PRIMITIVE", `std.rand does not expose ${name}`);
  return hit;
};
const mathFn = (name: string): PureFnContract => {
  const hit = STD_MATH.functions.find((f) => f.name === name);
  if (hit === undefined) throw new DataBoundaryError("MISSING_PRIMITIVE", `std.math does not expose ${name}`);
  return hit;
};
const LOWDISC_1D = randFn("rand.lowdisc_1d");
const LOWDISC_2D = randFn("rand.lowdisc_2d");
const SUM_COMP = mathFn("math.sum_compensated");

const fail = (code: string, msg: string): never => {
  throw new DataBoundaryError(code, msg);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const asNum = (v: unknown, what: string): number => (isFin(v) ? v : fail("NON_FINITE", `${what} is not a finite number`));

const ctxOf = (fuelMax: number, allocMax: number): PureFnContext => {
  let fuelUsed = 0;
  let allocUsed = 0;
  const limits: Limits = DEFAULT_LIMITS;
  return Object.freeze({
    burnFuel: (amount = 1) => {
      fuelUsed += amount;
      if (fuelUsed > fuelMax) fail("FUEL", `sampling fuel ${fuelMax} exhausted`);
    },
    alloc: (count = 1) => {
      allocUsed += count;
      if (allocUsed > allocMax) fail("SIZE_LIMIT", `sampling allocations ${allocMax} exhausted`);
    },
    limits,
  });
};

interface ValidatedSpec {
  readonly count: number;
  readonly base: number;
  readonly sort: FieldSort;
  readonly lo: readonly number[];
  readonly hi: readonly number[];
}

const validateSpec = (node: FieldNode, inputDim: number, spec: LowDiscSpec, maxPoints: number): ValidatedSpec => {
  if (!Number.isInteger(inputDim) || inputDim < 1 || inputDim > 4) {
    fail("BAD_INPUT_DIM", `inputDim must be an integer in [1, 4], got ${String(inputDim)}`);
  }
  if (inputDim !== 1 && inputDim !== 2) {
    fail("UNSUPPORTED_DIM", `low-discrepancy sampling supports inputDim 1 or 2, got inputDim ${inputDim}`);
  }
  const { sort } = validateField(node, inputDim);

  const count = spec.count;
  if (!Number.isInteger(count) || count < 1 || count > maxPoints) {
    fail("SIZE_LIMIT", `count must be an integer in [1, ${maxPoints}], got ${String(count)}`);
  }
  const base = spec.indexBase ?? 0;
  if (!Number.isInteger(base) || base < 0 || base > 1_000_000_000 - count) {
    fail("BAD_SPEC", `indexBase must be an integer leaving room for ${count} samples below 1e9`);
  }

  let lo: readonly number[];
  let hi: readonly number[];
  if (spec.domain === undefined) {
    lo = new Array<number>(inputDim).fill(0);
    hi = new Array<number>(inputDim).fill(1);
  } else {
    lo = spec.domain.lo;
    hi = spec.domain.hi;
    if (lo.length !== inputDim || hi.length !== inputDim) {
      fail("BAD_SPEC", `domain corners must have length ${inputDim}`);
    }
    for (let i = 0; i < inputDim; i++) {
      if (!isFin(lo[i]) || !isFin(hi[i])) fail("BAD_SPEC", "domain bounds must be finite");
      if (!(hi[i]! > lo[i]!)) fail("BAD_SPEC", `domain requires hi[${i}] > lo[${i}]`);
    }
  }
  return { count, base, sort, lo, hi };
};

/**
 * Sample a scalar or vector field at deterministic low-discrepancy points.
 * 1D fields use the golden-ratio sequence over [lo, hi); 2D fields the
 * Roberts R2 sequence over the box. Refusals: field validation codes,
 * BAD_INPUT_DIM, UNSUPPORTED_DIM, SIZE_LIMIT, BAD_SPEC, FUEL, NON_FINITE,
 * BAD_STATE.
 */
export function sampleFieldLowDisc(
  node: FieldNode,
  inputDim: number,
  spec: LowDiscSpec,
  limits: { maxPoints?: number } = {}
): FieldSamples {
  const maxPoints = limits.maxPoints ?? SAMPLE_LIMITS.maxPoints;
  const { count, base, sort, lo, hi } = validateSpec(node, inputDim, spec, maxPoints);
  const dim = inputDim;
  const ctx = ctxOf(count * 3 + 8, count * 3 + 8);

  const points: (readonly number[])[] = [];
  const values: (number | readonly number[])[] = [];
  const scalars: number[] = [];
  const isScalar = sort === "S";

  for (let k = 0; k < count; k++) {
    const u: number[] = [];
    if (dim === 1) {
      u.push(asNum(LOWDISC_1D.impl([base + k], ctx), `lowdisc_1d(${base + k})`));
    } else {
      const p = LOWDISC_2D.impl([base + k], ctx);
      if (typeof p !== "object" || p === null || !isFin((p as { x?: unknown }).x) || !isFin((p as { y?: unknown }).y)) {
        fail("BAD_STATE", `lowdisc_2d(${base + k}) returned a malformed point`);
      }
      u.push((p as { x: number }).x, (p as { y: number }).y);
    }
    const p: number[] = [];
    for (let i = 0; i < dim; i++) p.push(lo[i]! + (hi[i]! - lo[i]!) * u[i]!);
    points.push(Object.freeze(p));

    const v = evalFieldTree(node, p, dim);
    if (isScalar) {
      const x = asNum(v, `sample ${k} value`);
      values.push(x);
      scalars.push(x);
    } else {
      if (typeof v !== "number" && !Array.isArray(v)) {
        fail("BAD_STATE", `sample ${k} value is neither scalar nor vector array`);
      }
      const vecArr = Array.isArray(v) ? (v as readonly number[]) : [v as number];
      for (const c of vecArr) asNum(c, `sample ${k} vector component`);
      values.push(Object.freeze(vecArr));
    }
  }

  let stats: SampleStats | null = null;
  if (isScalar) {
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const x of scalars) {
      if (x < min) min = x;
      if (x > max) max = x;
    }
    const sum = asNum(SUM_COMP.impl([Object.freeze(scalars)], ctxOf(count + 8, 8)), "sum_compensated");
    stats = Object.freeze({ min, max, mean: sum / count });
  }

  return Object.freeze({
    kind: "baby.maths.field-samples",
    precision: "approximate",
    sampler:
      dim === 1
        ? "golden-ratio low-discrepancy sequence (std.rand.lowdisc_1d)"
        : "Roberts R2 low-discrepancy sequence (std.rand.lowdisc_2d)",
    inputDim: dim,
    sort,
    count,
    indexBase: base,
    domain: Object.freeze({ lo: Object.freeze([...lo]), hi: Object.freeze([...hi]) }),
    points: Object.freeze(points),
    values: Object.freeze(values),
    stats,
  });
}
