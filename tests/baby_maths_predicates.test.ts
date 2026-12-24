// SIMON-MATHS-CREATIVE-SUPPORT-003 tests: planar predicates and intersections.
// Oracles: hand-computed orientations, exact diagonal/overlap intersections,
// shoelace areas, winding point-in-polygon cases, concave shapes, boundary
// tolerance behavior, degenerate edge removal and bound/refusal paths.
import test from "node:test";
import assert from "node:assert/strict";

import {
  PREDICATE_LIMITS,
  orient2d,
  segmentIntersection,
  polylineIntersections,
  polygonAreaAndWinding,
  pointInPolygon,
  removeDegenerateEdges,
  type PointInPolygonResult,
  type SegmentIntersection,
} from "../src/baby/maths/predicates.js";
import type { Point2 } from "../src/baby/maths/curves.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean => e instanceof DataBoundaryError && e.code === code;
const close = (a: number, b: number, tol = 1e-12): boolean => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
const TOL = 1e-9;

const square: Point2[] = [
  { x: 0, y: 0 },
  { x: 2, y: 0 },
  { x: 2, y: 2 },
  { x: 0, y: 2 },
];

test("PR1: orient2d signs, determinant and perpendicular-distance tolerance", () => {
  const left = orient2d({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, TOL);
  assert.equal(left.value, 1);
  assert.equal(left.sign, 1);
  assert.equal(left.withinTolerance, false);
  assert.equal(left.tolerance, TOL);

  const right = orient2d({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: -1 }, TOL);
  assert.equal(right.value, -1);
  assert.equal(right.sign, -1);

  // Perpendicular distance 1e-10: zero under tol 1e-9, positive under 1e-12.
  const near = orient2d({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1e-10 }, 1e-9);
  assert.equal(near.sign, 0);
  assert.equal(near.withinTolerance, true);
  assert.ok(near.value > 0);
  assert.equal(orient2d({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1e-10 }, 1e-12).sign, 1);

  // Scaling the base edge changes determinant but not perpendicular distance.
  const scaled = orient2d({ x: 0, y: 0 }, { x: 1e4, y: 0 }, { x: 0, y: 1e-10 }, 1e-9);
  assert.equal(scaled.sign, 0);
  assert.equal(orient2d({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, TOL).sign, 0);
  assert.equal(orient2d({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 }, TOL).sign, 0);

  assert.throws(() => orient2d({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, 0), throwsCode("BAD_TOLERANCE"));
  assert.throws(() => orient2d({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, -1), throwsCode("BAD_TOLERANCE"));
  assert.throws(() => orient2d({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, Number.NaN), throwsCode("NON_FINITE"));
  assert.throws(() => orient2d({ x: 0, y: 0 }, { x: Number.NaN, y: 0 }, { x: 0, y: 1 }, TOL), throwsCode("NON_FINITE"));
  assert.throws(
    () => orient2d({ x: 0, y: 0 }, { x: PREDICATE_LIMITS.maxCoordinate + 1, y: 0 }, { x: 0, y: 1 }, TOL),
    throwsCode("SIZE_LIMIT")
  );
});

test("PR2: segment intersections distinguish crossing, endpoint, none and collinear overlap", () => {
  const crossHit = segmentIntersection(
    { x: 0, y: 0 },
    { x: 2, y: 2 },
    { x: 0, y: 2 },
    { x: 2, y: 0 },
    TOL
  ) as Extract<SegmentIntersection, { kind: "point" }>;
  assert.equal(crossHit.kind, "point");
  assert.ok(close(crossHit.x, 1) && close(crossHit.y, 1));
  assert.ok(close(crossHit.t, 0.5) && close(crossHit.u, 0.5));
  assert.equal(crossHit.tolerance, TOL);

  const touch = segmentIntersection(
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 1 },
    TOL
  ) as Extract<SegmentIntersection, { kind: "point" }>;
  assert.equal(touch.kind, "point");
  assert.equal(touch.x, 1);
  assert.equal(touch.y, 0);
  assert.ok(close(touch.t, 1) && touch.u === 0);

  assert.equal(
    segmentIntersection({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }, TOL).kind,
    "none"
  );
  assert.equal(
    segmentIntersection({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, TOL).kind,
    "none"
  );

  const overlap = segmentIntersection(
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 1, y: 0 },
    { x: 6, y: 0 },
    TOL
  ) as Extract<SegmentIntersection, { kind: "collinearOverlap" }>;
  assert.equal(overlap.kind, "collinearOverlap");
  assert.ok(close(overlap.startX, 1) && close(overlap.startY, 0));
  assert.ok(close(overlap.endX, 4) && close(overlap.endY, 0));
  assert.ok(close(overlap.tMin, 0.25) && close(overlap.tMax, 1));
  assert.ok(close(overlap.uMin, 0) && close(overlap.uMax, 0.6));
  assert.ok(close(overlap.overlapLength, 3));

  const contained = segmentIntersection(
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 2, y: 0 },
    { x: 4, y: 0 },
    TOL
  ) as Extract<SegmentIntersection, { kind: "collinearOverlap" }>;
  assert.equal(contained.kind, "collinearOverlap");
  assert.ok(close(contained.tMin, 0.2) && close(contained.tMax, 0.4));
  assert.ok(close(contained.uMin, 0) && close(contained.uMax, 1));
  assert.ok(close(contained.overlapLength, 2));

  // Degenerate zero-length segment on a line.
  const zero = segmentIntersection({ x: 2, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 0 }, { x: 4, y: 0 }, TOL);
  assert.equal(zero.kind, "point");
  const zeroOutside = segmentIntersection({ x: 5, y: 0 }, { x: 5, y: 0 }, { x: 0, y: 0 }, { x: 4, y: 0 }, TOL);
  assert.equal(zeroOutside.kind, "none");
});

test("PR3: segment tolerance classifies near-contact without snapping the point", () => {
  // C lies 1e-10 off AB: within tolerance, so the actual endpoint C is
  // reported (not projected onto AB) and the tolerance is echoed.
  const near = segmentIntersection(
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 5, y: 1e-10 },
    { x: 5, y: 1 },
    1e-9
  ) as Extract<SegmentIntersection, { kind: "point" }>;
  assert.equal(near.kind, "point");
  assert.equal(near.x, 5);
  assert.equal(near.y, 1e-10, "coordinates are not silently snapped");
  assert.equal(near.tolerance, 1e-9);

  // Under a tighter tolerance the same segments both start above AB, so the
  // near-contact is classified as no intersection.
  const tight = segmentIntersection(
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 5, y: 1e-10 },
    { x: 5, y: 1 },
    1e-12
  );
  assert.equal(tight.kind, "none");

  // A segment that genuinely crosses AB at (5, 0): u = 1e-10/(1+1e-10).
  const exact = segmentIntersection(
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 5, y: -1e-10 },
    { x: 5, y: 1 },
    1e-12
  ) as Extract<SegmentIntersection, { kind: "point" }>;
  assert.equal(exact.kind, "point");
  assert.ok(close(exact.x, 5, 1e-12));
  assert.ok(Math.abs(exact.y) <= 1e-12);
  assert.ok(Math.abs(exact.u - 1e-10 / (1 + 1e-10)) <= 1e-15);

  // Negative side: endpoint D touches within tolerance.
  const nearD = segmentIntersection(
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 7, y: 1 },
    { x: 7, y: -1e-10 },
    1e-9
  ) as Extract<SegmentIntersection, { kind: "point" }>;
  assert.equal(nearD.kind, "point");
  assert.equal(nearD.x, 7);
  assert.equal(nearD.y, -1e-10);
});

test("PR4: polylineIntersections reports bounded tagged pairs and closed closure", () => {
  const a: Point2[] = [
    { x: 0, y: 0 },
    { x: 2, y: 0 },
    { x: 2, y: 2 },
  ];
  const b: Point2[] = [
    { x: 1, y: -1 },
    { x: 1, y: 3 },
  ];
  const hits = polylineIntersections(a, b, { tol: TOL });
  assert.equal(hits.length, 1);
  assert.equal(hits[0]!.segmentA, 0);
  assert.equal(hits[0]!.segmentB, 0);
  assert.equal(hits[0]!.intersection.kind, "point");
  assert.ok(hits[0]!.intersection.kind === "point" && close(hits[0]!.intersection.x, 1) && close(hits[0]!.intersection.y, 0));

  // Closed square crossed by a horizontal line at y=1 gives two point hits.
  const diag: Point2[] = [
    { x: -1, y: 1 },
    { x: 3, y: 1 },
  ];
  const closedHits = polylineIntersections(square, diag, { tol: TOL, closedA: true });
  assert.equal(closedHits.length, 2);
  assert.deepEqual(closedHits.map((h) => h.segmentA).sort((x, y) => x - y), [1, 3]);

  // The same square without closure misses the left edge crossing.
  const openHits = polylineIntersections(square, diag, { tol: TOL, closedA: false });
  assert.equal(openHits.length, 1);
  assert.equal(openHits[0]!.segmentA, 1);
  assert.ok(Object.isFrozen(hits) && Object.isFrozen(hits[0]) && Object.isFrozen(hits[0]!.intersection));

  assert.throws(() => polylineIntersections(a, b, { tol: 0 }), throwsCode("BAD_TOLERANCE"));
  assert.throws(() => polylineIntersections([{ x: 0, y: 0 }], b, { tol: TOL }), throwsCode("BAD_INPUT"));
  assert.throws(
    () => polylineIntersections(new Array(PREDICATE_LIMITS.maxVertices + 1).fill({ x: 0, y: 0 }), b, { tol: TOL }),
    throwsCode("SIZE_LIMIT")
  );
});

test("PR5: polygon area/winding and point-in-polygon on square and concave shape", () => {
  const area = polygonAreaAndWinding(square, TOL);
  assert.equal(area.signedArea, 4);
  assert.equal(area.area, 4);
  assert.equal(area.winding, 1);
  assert.equal(area.orientation, "ccw");
  assert.equal(area.perimeter, 8);
  assert.equal(polygonAreaAndWinding([...square, square[0]!], TOL).signedArea, 4, "duplicate closure ignored");

  const cw = polygonAreaAndWinding([...square].reverse(), TOL);
  assert.equal(cw.signedArea, -4);
  assert.equal(cw.area, 4);
  assert.equal(cw.winding, -1);
  assert.equal(cw.orientation, "cw");

  const flat = polygonAreaAndWinding(
    [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
    ],
    TOL
  );
  assert.equal(flat.winding, 0);
  assert.equal(flat.orientation, "degenerate");
  assert.equal(flat.area, 0);
  assert.equal(
    polygonAreaAndWinding(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
      ],
      1
    ).orientation,
    "degenerate",
    "tiny area <= tol*perimeter is explicitly degenerate"
  );

  const inside = pointInPolygon({ x: 1, y: 1 }, square, TOL) as PointInPolygonResult;
  assert.equal(inside.location, "inside");
  assert.equal(inside.inside, true);
  assert.equal(inside.onBoundary, false);
  assert.equal(inside.windingNumber, 1);
  const outside = pointInPolygon({ x: 3, y: 1 }, square, TOL);
  assert.equal(outside.location, "outside");
  assert.equal(outside.inside, false);
  assert.equal(outside.windingNumber, 0);
  for (const p of [
    { x: 0, y: 1 },
    { x: 2, y: 2 },
    { x: 1, y: 0 },
  ]) {
    const b = pointInPolygon(p, square, TOL);
    assert.equal(b.location, "boundary", `boundary ${p.x},${p.y}`);
    assert.equal(b.onBoundary, true);
    assert.equal(b.inside, false);
    assert.equal(b.windingNumber, 0);
  }
  // Within tolerance of the edge counts as boundary; just outside does not.
  assert.equal(pointInPolygon({ x: 2 + 0.5e-9, y: 1 }, square, TOL).location, "boundary");
  assert.equal(pointInPolygon({ x: 2 + 2e-9, y: 1 }, square, TOL).location, "outside");

  // Clockwise winding gives -1 but still inside.
  const cwInside = pointInPolygon({ x: 1, y: 1 }, [...square].reverse(), TOL);
  assert.equal(cwInside.location, "inside");
  assert.equal(cwInside.inside, true);
  assert.equal(cwInside.windingNumber, -1);

  // Concave L-shape: notch point is outside, arm point inside.
  const lshape: Point2[] = [
    { x: 0, y: 0 },
    { x: 3, y: 0 },
    { x: 3, y: 1 },
    { x: 1, y: 1 },
    { x: 1, y: 3 },
    { x: 0, y: 3 },
  ];
  assert.equal(pointInPolygon({ x: 0.5, y: 2.5 }, lshape, TOL).location, "inside");
  assert.equal(pointInPolygon({ x: 2, y: 2 }, lshape, TOL).location, "outside");
  assert.equal(polygonAreaAndWinding(lshape, TOL).signedArea, 5);

  assert.throws(() => polygonAreaAndWinding(square, 0), throwsCode("BAD_TOLERANCE"));
  assert.throws(() => pointInPolygon({ x: 1, y: 1 }, square, -1), throwsCode("BAD_TOLERANCE"));
  assert.throws(() => pointInPolygon({ x: 1, y: Number.NaN }, square, TOL), throwsCode("NON_FINITE"));
  assert.throws(() => polygonAreaAndWinding(square.slice(0, 2), TOL), throwsCode("BAD_INPUT"));
});

test("PR6: removeDegenerateEdges removes tolerance-short edges and closure duplicates without snapping", () => {
  const pts: Point2[] = [
    { x: 0, y: 0 },
    { x: 0.001, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 0.001 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
    { x: 0, y: 0 },
  ];
  const r = removeDegenerateEdges(pts, { tol: 0.01, closed: true });
  assert.deepEqual(r.removed, [1, 3, 4, 7]);
  assert.deepEqual(r.points, [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ]);
  assert.equal(r.closed, true);
  assert.equal(r.tolerance, 0.01);
  // Kept points are the original coordinates (no snapping to a grid).
  assert.equal(r.points[0]!.x, pts[0]!.x);
  assert.ok(Object.isFrozen(r.points) && Object.isFrozen(r.removed));

  // With open mode the explicit closure point stays; exact duplicates still go.
  const open = removeDegenerateEdges(pts, { tol: 0.0001, closed: false });
  assert.equal(open.points[open.points.length - 1]!.x, 0);
  assert.ok(open.removed.includes(3));
  assert.ok(!open.removed.includes(7));

  assert.throws(() => removeDegenerateEdges(pts, { tol: 0 }), throwsCode("BAD_TOLERANCE"));
  assert.throws(() => removeDegenerateEdges([], { tol: TOL }), throwsCode("BAD_INPUT"));
  assert.throws(() => removeDegenerateEdges([{ x: 0, y: 0 }, { x: Number.NaN, y: 0 }], { tol: TOL }), throwsCode("NON_FINITE"));
});
