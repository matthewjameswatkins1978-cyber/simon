// SIMON-BABY-MATHS-001 tests: low-discrepancy field sampling.
// Independent oracles: direct std.rand lowdisc impls for the point sequence,
// evalFieldTree for the values, analytic integrals for R2 quality, and manual
// min/max/mean for stats.
import test from "node:test";
import assert from "node:assert/strict";

import { SAMPLE_LIMITS, sampleFieldLowDisc } from "../src/baby/maths/sample.js";
import { evalFieldTree, type FieldNode } from "../src/baby/maths/field.js";
import { DataBoundaryError } from "../src/core/data.js";
import { DEFAULT_LIMITS } from "../src/core/types.js";
import { STD_RAND } from "../src/stdlib/rand.js";

const node = (op: string, ...args: unknown[]): FieldNode => ({ op, args });

const expectBoundary = (code: string, fn: () => unknown): void => {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof DataBoundaryError, `expected DataBoundaryError ${code}, got ${String(e)}`);
    assert.equal((e as DataBoundaryError).code, code);
    return;
  }
  assert.fail(`expected DataBoundaryError with code ${code}, but no error was thrown`);
};

const ctx = Object.freeze({
  burnFuel: (): void => undefined,
  alloc: (): void => undefined,
  limits: DEFAULT_LIMITS,
});
const LOWDISC_1D = STD_RAND.functions.find((f) => f.name === "rand.lowdisc_1d")!;
const LOWDISC_2D = STD_RAND.functions.find((f) => f.name === "rand.lowdisc_2d")!;

// (x + y) * 2 - integral 2 over the unit square
const F_LINEAR: FieldNode = node("mul", node("add", node("coord", 0), node("coord", 1)), node("const", 2));
// x + 2y - integral 1.5 over the unit square
const F_PLANE: FieldNode = node("add", node("coord", 0), node("mul", node("coord", 1), node("const", 2)));
// vec(x, y) over the plane
const F_VEC2: FieldNode = node("vec", node("coord", 0), node("coord", 1));
// sqrt(x - 0.5): non-finite over x < 0.5
const F_SQRT_NEGATIVE: FieldNode = node("sqrt", node("sub", node("coord", 0), node("const", 0.5)));

test("S1: points are the R2 sequence mapped through the domain", () => {
  const s = sampleFieldLowDisc(F_LINEAR, 2, { count: 64, domain: { lo: [-1, 0], hi: [1, 3] } });
  for (let k = 0; k < 64; k++) {
    const p = LOWDISC_2D.impl([k], ctx) as { x: number; y: number };
    const exX = -1 + (1 - -1) * p.x;
    const exY = 0 + 3 * p.y;
    assert.deepEqual(s.points[k], [exX, exY]);
    assert.ok(s.points[k]![0]! >= -1 && s.points[k]![0]! < 1);
    assert.ok(s.points[k]![1]! >= 0 && s.points[k]![1]! < 3);
  }
});

test("S2: scalar values match evalFieldTree; vectors sample too", () => {
  const s = sampleFieldLowDisc(F_LINEAR, 2, { count: 32 });
  for (let k = 0; k < 32; k++) {
    assert.equal(s.values[k], evalFieldTree(F_LINEAR, s.points[k]!, 2));
  }
  const v = sampleFieldLowDisc(F_VEC2, 2, { count: 32 });
  for (let k = 0; k < 32; k++) {
    assert.deepEqual(v.values[k], evalFieldTree(F_VEC2, v.points[k]!, 2));
  }
  assert.equal(v.sort, "V2");
  assert.equal(v.stats, null);
});

test("S3: R2 quality oracle - mean of x+2y over the unit box is near 1.5", () => {
  const s = sampleFieldLowDisc(F_PLANE, 2, { count: 1024 });
  assert.ok(s.stats !== null);
  assert.ok(Math.abs(s.stats.mean - 1.5) <= 5e-3, `R2 integration error too large: ${s.stats.mean - 1.5}`);
  // measured ~3e-3 at n=1024: true L-D behaviour, ~7x tighter than the ~0.02 MC scatter
  // far better than the ~1/sqrt(n) ~ 0.03 scatter of an average RNG stream
  assert.ok(s.stats.mean !== 1.5, "mean must be a measured value, not the analytic constant");
});

test("S4: deterministic replay, frozen output, JSON round-trip", () => {
  const a = sampleFieldLowDisc(F_LINEAR, 2, { count: 16 });
  const b = sampleFieldLowDisc(F_LINEAR, 2, { count: 16 });
  assert.deepEqual(a, b);
  assert.ok(Object.isFrozen(a));
  assert.ok(Object.isFrozen(a.points));
  assert.ok(Object.isFrozen(a.points[0]));
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
});

test("S5: stats are honest min/max/mean over the samples", () => {
  const s = sampleFieldLowDisc(F_PLANE, 2, { count: 128 });
  assert.ok(s.stats !== null);
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  let sum = 0;
  for (const v of s.values as readonly number[]) {
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  assert.equal(s.stats.min, min);
  assert.equal(s.stats.max, max);
  assert.ok(Math.abs(s.stats.mean - sum / 128) <= 1e-12);
});

test("S6: indexBase selects a disjoint deterministic subsequence", () => {
  const a = sampleFieldLowDisc(F_LINEAR, 2, { count: 16, indexBase: 0 });
  const b = sampleFieldLowDisc(F_LINEAR, 2, { count: 16, indexBase: 16 });
  const seen = new Set(a.points.map((p) => `${p[0]},${p[1]}`));
  for (const p of b.points) assert.ok(!seen.has(`${p[0]},${p[1]}`), "subsequences must not overlap");
  // equality with manual offset evaluation
  const c = sampleFieldLowDisc(F_LINEAR, 2, { count: 5, indexBase: 7 });
  const p9 = LOWDISC_2D.impl([7 + 2], ctx) as { x: number; y: number };
  assert.deepEqual(c.points[2], [p9.x, p9.y]);
});

test("S7: 1D mapping oracle over an interval", () => {
  const s = sampleFieldLowDisc(node("coord", 0), 1, { count: 48, domain: { lo: [2], hi: [5] } });
  assert.equal(s.inputDim, 1);
  for (let k = 0; k < 48; k++) {
    const u = LOWDISC_1D.impl([k], ctx) as number;
    assert.deepEqual(s.points[k], [2 + 3 * u]);
  }
});

test("S8: refusal audit", () => {
  expectBoundary("SIZE_LIMIT", () => sampleFieldLowDisc(F_LINEAR, 2, { count: SAMPLE_LIMITS.maxPoints + 1 }));
  expectBoundary("SIZE_LIMIT", () => sampleFieldLowDisc(F_LINEAR, 2, { count: 0 }));
  expectBoundary("SIZE_LIMIT", () => sampleFieldLowDisc(F_LINEAR, 2, { count: 2.5 }));
  expectBoundary("BAD_INPUT_DIM", () => sampleFieldLowDisc(F_LINEAR, 0, { count: 2 }));
  expectBoundary("BAD_INPUT_DIM", () => sampleFieldLowDisc(F_LINEAR, 5, { count: 2 }));
  expectBoundary("UNSUPPORTED_DIM", () => sampleFieldLowDisc(F_LINEAR, 3, { count: 2 }));
  expectBoundary("BAD_SPEC", () => sampleFieldLowDisc(F_LINEAR, 2, { count: 2, indexBase: 1_000_000_000 }));
  expectBoundary("BAD_SPEC", () => sampleFieldLowDisc(F_LINEAR, 2, { count: 2, indexBase: -1 }));
  expectBoundary("BAD_SPEC", () => sampleFieldLowDisc(F_LINEAR, 2, { count: 2, domain: { lo: [0, 0], hi: [1] } }));
  expectBoundary("BAD_SPEC", () => sampleFieldLowDisc(F_LINEAR, 2, { count: 2, domain: { lo: [1, 0], hi: [0, 1] } }));
  expectBoundary("BAD_SPEC", () => sampleFieldLowDisc(F_LINEAR, 2, { count: 2, domain: { lo: [0, Number.NaN], hi: [1, 1] } }));
  // field validation refusals pass through
  expectBoundary("UNKNOWN_OP", () => sampleFieldLowDisc(node("quux", 1), 2, { count: 2 }));
  expectBoundary("BAD_COORD", () => sampleFieldLowDisc(node("coord", 2), 2, { count: 2 }));
  // sqrt of a negative operand refuses with the declared domain code
  expectBoundary("DOMAIN", () => sampleFieldLowDisc(F_SQRT_NEGATIVE, 2, { count: 8 }));
});
