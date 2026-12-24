// SIMON-MATHS-CREATIVE-SUPPORT-003 tests: arc-length polyline resampling.
// Oracles: exact hand-computed square/L-path distances, endpoint and closure
// rules, equal-spacing invariants, tangent/normal unit and left-hand checks,
// duplicate handling, and explicit size/refusal paths.
import test from "node:test";
import assert from "node:assert/strict";

import { resamplePolyline, POLYLINE_LIMITS, type Point2 } from "../src/baby/maths/curves.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean => e instanceof DataBoundaryError && e.code === code;
const close = (a: number, b: number, tol = 1e-12): boolean => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));

const line: Point2[] = [
  { x: 0, y: 0 },
  { x: 3, y: 0 },
  { x: 3, y: 4 },
];
const square: Point2[] = [
  { x: 0, y: 0 },
  { x: 2, y: 0 },
  { x: 2, y: 2 },
  { x: 0, y: 2 },
];

test("CV1: open arc-length count samples equal distances including both endpoints", () => {
  const r = resamplePolyline(line, { count: 3 });
  assert.equal(r.closed, false);
  assert.equal(r.totalLength, 7);
  assert.equal(r.points.length, 3);
  assert.deepEqual(r.points.map((p) => p.distance), [0, 3.5, 7]);
  assert.ok(close(r.points[0]!.x, 0) && close(r.points[0]!.y, 0));
  assert.ok(close(r.points[1]!.x, 3) && close(r.points[1]!.y, 0.5));
  assert.ok(close(r.points[2]!.x, 3) && close(r.points[2]!.y, 4));
  // Tangents: first along +x, second along +y, endpoint along +y.
  const tangents = r.points.map((p) => [p.tangentX!, p.tangentY!]);
  assert.deepEqual(tangents, [
    [1, 0],
    [0, 1],
    [0, 1],
  ]);
  // Normal is the left-hand perpendicular (-ty, tx).
  for (const p of r.points) {
    assert.ok(close(p.normalX!, -p.tangentY!));
    assert.ok(close(p.normalY!, p.tangentX!));
    assert.ok(close(Math.hypot(p.tangentX!, p.tangentY!), 1));
  }
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.points) && Object.isFrozen(r.points[0]));
  assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
});

test("CV2: spacing mode is equal-spaced on open paths and includes the endpoint", () => {
  const r = resamplePolyline(line, { spacing: 2 });
  assert.deepEqual(r.points.map((p) => p.distance), [0, 2, 4, 6, 7]);
  const r2 = resamplePolyline(line, { spacing: 2.5 });
  assert.deepEqual(r2.points.map((p) => p.distance), [0, 2.5, 5, 7]);
  // All interior steps (before the optional final shorter step) equal spacing.
  for (let i = 2; i < r.points.length - 1; i++) {
    assert.ok(close(r.points[i]!.distance - r.points[i - 1]!.distance, 2));
  }
  const big = resamplePolyline(line, { spacing: 100 });
  assert.deepEqual(big.points.map((p) => p.distance), [0, 7], "spacing > path still yields start and end");
});

test("CV3: closed square has no duplicate terminal sample unless explicitly requested", () => {
  const r = resamplePolyline(square, { closed: true, count: 4 });
  assert.equal(r.closed, true);
  assert.equal(r.totalLength, 8);
  assert.deepEqual(r.points.map((p) => p.distance), [0, 2, 4, 6]);
  assert.deepEqual(r.points.map((p) => [p.x, p.y]), [
    [0, 0],
    [2, 0],
    [2, 2],
    [0, 2],
  ]);
  // At the first corner, incoming tangent (0,-1) + outgoing (1,0) average.
  const invSqrt2 = 1 / Math.sqrt(2);
  assert.ok(close(r.points[0]!.tangentX!, invSqrt2));
  assert.ok(close(r.points[0]!.tangentY!, -invSqrt2));

  const exact = resamplePolyline(square, { closed: true, spacing: 2 });
  assert.deepEqual(exact.points.map((p) => p.distance), [0, 2, 4, 6], "exact divisor does not repeat start");
  const nonDivisor = resamplePolyline(square, { closed: true, spacing: 3 });
  assert.deepEqual(nonDivisor.points.map((p) => p.distance), [0, 3, 6]);

  const one = resamplePolyline(square, { closed: true, count: 1 });
  assert.equal(one.points.length, 1);
  assert.equal(one.points[0]!.distance, 0);
});

test("CV4: fractions are explicit, closed fraction 1 requests the closure duplicate", () => {
  const open = resamplePolyline(line, { fractions: [0, 0.5, 1] });
  assert.deepEqual(open.points.map((p) => p.distance), [0, 3.5, 7]);
  const closed = resamplePolyline(square, { closed: true, fractions: [0, 0.25, 0.5, 1] });
  assert.deepEqual(closed.points.map((p) => p.distance), [0, 2, 4, 8]);
  assert.deepEqual(closed.points.map((p) => [p.x, p.y]), [
    [0, 0],
    [2, 0],
    [2, 2],
    [0, 0],
  ]);
  assert.throws(() => resamplePolyline(line, { fractions: [0.5, 0.25] }), throwsCode("BAD_INPUT"));
  assert.throws(() => resamplePolyline(line, { fractions: [0, 1.1] }), throwsCode("BAD_INPUT"));
  assert.throws(() => resamplePolyline(line, { fractions: [] }), throwsCode("BAD_INPUT"));
  assert.throws(() => resamplePolyline(line, { fractions: [0, Number.NaN] }), throwsCode("NON_FINITE"));
});

test("CV5: startOffset shifts traversal coherently on open and closed paths", () => {
  const open = resamplePolyline(
    [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ],
    { count: 3, startOffset: 2 }
  );
  assert.deepEqual(open.points.map((p) => p.distance), [2, 6, 10]);
  assert.deepEqual(open.points.map((p) => p.x), [2, 6, 10]);

  const closed = resamplePolyline(square, { closed: true, count: 4, startOffset: 1 });
  assert.deepEqual(closed.points.map((p) => p.distance), [1, 3, 5, 7]);
  assert.deepEqual(closed.points.map((p) => [p.x, p.y]), [
    [1, 0],
    [2, 1],
    [1, 2],
    [0, 1],
  ]);
  // Unwrapped distance stays monotone even when the closed traversal wraps.
  const wrapped = resamplePolyline(square, { closed: true, count: 3, startOffset: 7 });
  assert.deepEqual(wrapped.points.map((p) => p.distance), [7, 7 + 8 / 3, 7 + 16 / 3]);
  assert.ok(close(wrapped.points[0]!.x, 0) && close(wrapped.points[0]!.y, 1));

  const fn = resamplePolyline(line, { fractions: [0, 0.5, 1], startOffset: 3.5 });
  assert.deepEqual(fn.points.map((p) => p.distance), [3.5, 5.25, 7]);
  assert.throws(() => resamplePolyline(line, { count: 2, startOffset: 7 }), throwsCode("BAD_INPUT"));
  assert.throws(() => resamplePolyline(line, { count: 2, startOffset: -1 }), throwsCode("BAD_INPUT"));
});

test("CV6: duplicate points and repeated closed terminal are handled explicitly", () => {
  const dup = resamplePolyline(
    [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 2 },
    ],
    { count: 3 }
  );
  assert.equal(dup.totalLength, 4);
  assert.deepEqual(dup.points.map((p) => p.distance), [0, 2, 4]);
  assert.deepEqual(dup.points.map((p) => [p.x, p.y]), [
    [0, 0],
    [2, 0],
    [2, 2],
  ]);

  const triangleClosed = resamplePolyline(
    [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 2 },
      { x: 0, y: 0 },
    ],
    { closed: true, count: 3 }
  );
  assert.ok(close(triangleClosed.totalLength, 4 + Math.sqrt(8)));
  assert.equal(triangleClosed.points.length, 3);
  const last = triangleClosed.points[2]!;
  assert.notDeepEqual([last.x, last.y], [0, 0], "no duplicate terminal sample");
  assert.throws(
    () => resamplePolyline([{ x: 1, y: 1 }, { x: 1, y: 1 }], { count: 2 }),
    throwsCode("DEGENERATE_PATH")
  );
});

test("CV7: includeTangents=false omits tangent/normal fields; option and bound refusals", () => {
  const r = resamplePolyline(line, { count: 2, includeTangents: false });
  assert.deepEqual(Object.keys(r.points[0]!).sort(), ["distance", "x", "y"]);
  assert.equal(r.points[0]!.tangentX, undefined);

  assert.throws(() => resamplePolyline([], { count: 2 }), throwsCode("EMPTY_PATH"));
  assert.throws(() => resamplePolyline([{ x: 0, y: 0 }], { count: 2 }), throwsCode("DEGENERATE_PATH"));
  assert.throws(() => resamplePolyline([{ x: 0, y: Number.NaN }, { x: 1, y: 0 }], { count: 2 }), throwsCode("NON_FINITE"));
  assert.throws(() => resamplePolyline([{ x: 0, y: 0 }, { x: 1, y: Number.POSITIVE_INFINITY }], { count: 2 }), throwsCode("NON_FINITE"));
  assert.throws(() => resamplePolyline([{ x: 0, y: 0 }, { x: POLYLINE_LIMITS.maxCoordinate + 1, y: 0 }], { count: 2 }), throwsCode("SIZE_LIMIT"));
  assert.throws(() => resamplePolyline([{ x: -1e6, y: 0 }, { x: 1e6, y: 0 }], { count: 2 }), throwsCode("SIZE_LIMIT")); // length 2e6
  assert.throws(() => resamplePolyline(new Array(POLYLINE_LIMITS.maxPoints + 1).fill({ x: 0, y: 0 }), { count: 2 }), throwsCode("SIZE_LIMIT"));
  assert.throws(() => resamplePolyline(line, {}), throwsCode("BAD_INPUT"));
  assert.throws(() => resamplePolyline(line, { count: 2, spacing: 1 }), throwsCode("BAD_INPUT"));
  assert.throws(() => resamplePolyline(line, { count: 0 }), throwsCode("BAD_INPUT"));
  assert.throws(() => resamplePolyline(line, { count: 2.5 }), throwsCode("BAD_INPUT"));
  assert.throws(() => resamplePolyline(line, { count: POLYLINE_LIMITS.maxPoints + 1 }), throwsCode("BAD_INPUT"));
  assert.throws(() => resamplePolyline(line, { spacing: 0 }), throwsCode("BAD_INPUT"));
  assert.throws(() => resamplePolyline(line, { spacing: Number.NaN }), throwsCode("BAD_INPUT"));
  assert.throws(() => resamplePolyline(line, { spacing: 0.0001 }), throwsCode("SIZE_LIMIT"));
  assert.throws(() => resamplePolyline(line, { count: 2, startOffset: Number.NaN }), throwsCode("NON_FINITE"));
});
