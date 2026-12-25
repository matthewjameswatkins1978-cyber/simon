// SIMON-MATHS-CREATIVE-SUPPORT-003 tests: deterministic bounded Poisson-disc.
// Oracles: std.rand stream identity of the first point, pairwise min-distance
// invariants (Euclidean and toroidal minimum-image), domain inclusion,
// reproducible replay, cap/exhaustion honesty and explicit refusal bounds.
import test from "node:test";
import assert from "node:assert/strict";

import {
  POISSON_DISC_LIMITS,
  samplePoissonDisc2D,
  type PoissonDiscSpec,
  type PoissonDiscResult,
} from "../src/baby/maths/poisson.js";
import { sampleUniform } from "../src/baby/maths/stats.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean => e instanceof DataBoundaryError && e.code === code;
const close = (a: number, b: number, tol = 1e-12): boolean => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));

function minImageDistance(a: { x: number; y: number }, b: { x: number; y: number }, w: number, h: number, toroidal: boolean): number {
  let dx = Math.abs(a.x - b.x);
  let dy = Math.abs(a.y - b.y);
  if (toroidal) {
    if (dx > w / 2) dx = w - dx;
    if (dy > h / 2) dy = h - dy;
  }
  return Math.hypot(dx, dy);
}

function assertInvariants(r: PoissonDiscResult, spec: PoissonDiscSpec): void {
  assert.equal(r.accepted, r.points.length);
  assert.ok(r.accepted >= 1 && r.accepted <= spec.maxPoints);
  assert.ok(r.attempts >= 0 && r.attempts <= spec.maxAttempts);
  for (const p of r.points) {
    assert.ok(p.x >= 0 && p.x < spec.width, `x ${p.x} in [0,${spec.width})`);
    assert.ok(p.y >= 0 && p.y < spec.height, `y ${p.y} in [0,${spec.height})`);
  }
  for (let i = 0; i < r.points.length; i++) {
    for (let j = i + 1; j < r.points.length; j++) {
      const d = minImageDistance(r.points[i]!, r.points[j]!, spec.width, spec.height, spec.toroidal ?? false);
      // Small rounding slack only below the requested distance (never above it).
      assert.ok(d >= spec.minDistance * (1 - 1e-12), `pair ${i},${j} distance ${d} < ${spec.minDistance}`);
    }
  }
}

test("PD1: first point reuses std.rand stream and replay is byte-identical", () => {
  const spec: PoissonDiscSpec = {
    width: 10,
    height: 8,
    minDistance: 1,
    seed: 12345,
    maxPoints: 1,
    maxAttempts: 10,
  };
  const r = samplePoissonDisc2D(spec);
  const u = sampleUniform(12345, 2, 0, 1).values;
  assert.ok(close(r.points[0]!.x, spec.width * u[0]!));
  assert.ok(close(r.points[0]!.y, spec.height * u[1]!));
  assert.equal(r.attempts, 0);
  assert.equal(r.accepted, 1);
  assert.equal(r.exhausted, true, "maxPoints cap stopped before frontier exhaustion");

  const full = samplePoissonDisc2D({ width: 12, height: 9, minDistance: 1.1, seed: 77, maxPoints: 64, maxAttempts: 5000 });
  const replay = samplePoissonDisc2D({ width: 12, height: 9, minDistance: 1.1, seed: 77, maxPoints: 64, maxAttempts: 5000 });
  assert.deepEqual(replay, full);
  assert.ok(Object.isFrozen(full) && Object.isFrozen(full.points) && Object.isFrozen(full.points[0]));
  assert.deepEqual(JSON.parse(JSON.stringify(full)), full);
  assertInvariants(full, { width: 12, height: 9, minDistance: 1.1, seed: 77, maxPoints: 64, maxAttempts: 5000 });
});

test("PD2: rectangular packing invariants across seeds and honest cap exhaustion", () => {
  for (const seed of [1, 2, 42, 9999]) {
    const spec: PoissonDiscSpec = { width: 6, height: 4, minDistance: 0.75, seed, maxPoints: 80, maxAttempts: 20_000 };
    const r = samplePoissonDisc2D(spec);
    assertInvariants(r, spec);
    assert.ok(r.accepted > 5, `seed ${seed} accepted only ${r.accepted}`);
    // Natural exhaustion (or cap) must be reported honestly against remaining frontier.
    if (r.exhausted) assert.ok(r.attempts === spec.maxAttempts || r.accepted === spec.maxPoints);
    else assert.ok(r.attempts < spec.maxAttempts && r.accepted < spec.maxPoints);
  }
  // Different seeds produce different first points / sets.
  const a = samplePoissonDisc2D({ width: 10, height: 10, minDistance: 1, seed: 10, maxPoints: 20, maxAttempts: 1000 });
  const b = samplePoissonDisc2D({ width: 10, height: 10, minDistance: 1, seed: 11, maxPoints: 20, maxAttempts: 1000 });
  assert.notDeepEqual(a.points, b.points);

  // A tiny domain exhausts naturally after the 30 failed local candidates.
  const tiny: PoissonDiscSpec = { width: 1, height: 1, minDistance: 2, seed: 3, maxPoints: 50, maxAttempts: 1000 };
  const tinyR = samplePoissonDisc2D(tiny);
  assert.equal(tinyR.accepted, 1);
  assert.equal(tinyR.attempts, POISSON_DISC_LIMITS.candidatesPerPoint);
  assert.equal(tinyR.exhausted, false, "frontier emptied naturally, no cap reached");
  assertInvariants(tinyR, tiny);

  // A one-attempt cap before frontier exhaustion is explicitly exhausted.
  const cappedAttempts = samplePoissonDisc2D({ width: 10, height: 10, minDistance: 1, seed: 4, maxPoints: 50, maxAttempts: 1 });
  assert.equal(cappedAttempts.attempts, 1);
  assert.equal(cappedAttempts.exhausted, true);
});

test("PD3: toroidal mode wraps and obeys minimum-image separation", () => {
  for (const seed of [5, 21, 88]) {
    const spec: PoissonDiscSpec = {
      width: 3,
      height: 2,
      minDistance: 0.7,
      seed,
      maxPoints: 60,
      maxAttempts: 8000,
      toroidal: true,
    };
    const r = samplePoissonDisc2D(spec);
    assertInvariants(r, spec);
    assert.ok(r.accepted > 3);
  }
  // First point still uses the same stream, wrapped candidates stay in domain.
  const spec: PoissonDiscSpec = { width: 2, height: 2, minDistance: 0.9, seed: 12, maxPoints: 20, maxAttempts: 3000, toroidal: true };
  const r = samplePoissonDisc2D(spec);
  assertInvariants(r, spec);
  assert.ok(r.points.every((p) => p.x >= 0 && p.x < 2 && p.y >= 0 && p.y < 2));
});

test("PD4: spec validation, resource bounds and refusals", () => {
  const base: PoissonDiscSpec = { width: 4, height: 4, minDistance: 0.5, seed: 1, maxPoints: 16, maxAttempts: 100 };
  assert.throws(() => samplePoissonDisc2D(null as unknown as PoissonDiscSpec), throwsCode("BAD_INPUT"));
  assert.throws(() => samplePoissonDisc2D({ ...base, width: Number.NaN }), throwsCode("NON_FINITE"));
  assert.throws(() => samplePoissonDisc2D({ ...base, height: Number.POSITIVE_INFINITY }), throwsCode("NON_FINITE"));
  assert.throws(() => samplePoissonDisc2D({ ...base, minDistance: Number.NaN }), throwsCode("NON_FINITE"));
  assert.throws(() => samplePoissonDisc2D({ ...base, width: 0 }), throwsCode("RANGE"));
  assert.throws(() => samplePoissonDisc2D({ ...base, height: -1 }), throwsCode("RANGE"));
  assert.throws(() => samplePoissonDisc2D({ ...base, minDistance: 0 }), throwsCode("RANGE"));
  assert.throws(() => samplePoissonDisc2D({ ...base, minDistance: -0.1 }), throwsCode("RANGE"));
  assert.throws(() => samplePoissonDisc2D({ ...base, seed: 1.5 }), throwsCode("BAD_SEED"));
  assert.throws(() => samplePoissonDisc2D({ ...base, seed: Number.NaN }), throwsCode("BAD_SEED"));
  assert.throws(() => samplePoissonDisc2D({ ...base, maxPoints: 0 }), throwsCode("BAD_COUNT"));
  assert.throws(() => samplePoissonDisc2D({ ...base, maxPoints: 2.5 }), throwsCode("BAD_COUNT"));
  assert.throws(() => samplePoissonDisc2D({ ...base, maxPoints: POISSON_DISC_LIMITS.maxPoints + 1 }), throwsCode("SIZE_LIMIT"));
  assert.throws(() => samplePoissonDisc2D({ ...base, maxAttempts: 0 }), throwsCode("BAD_COUNT"));
  assert.throws(() => samplePoissonDisc2D({ ...base, maxAttempts: POISSON_DISC_LIMITS.maxAttempts + 1 }), throwsCode("SIZE_LIMIT"));
  assert.throws(() => samplePoissonDisc2D({ ...base, width: POISSON_DISC_LIMITS.maxExtent + 1 }), throwsCode("SIZE_LIMIT"));
  assert.throws(() => samplePoissonDisc2D({ ...base, toroidal: "yes" as unknown as boolean }), throwsCode("BAD_INPUT"));
  // Tiny minDistance would require an unbounded grid resolution: refused up front.
  assert.throws(
    () => samplePoissonDisc2D({ width: 4096, height: 4096, minDistance: 1e-3, seed: 1, maxPoints: 10, maxAttempts: 10 }),
    throwsCode("SIZE_LIMIT")
  );
});
