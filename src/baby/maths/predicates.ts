// SIMON-MATHS-CREATIVE-SUPPORT-003: robust planar predicates and bounded
// intersections requested by Baby Graphics (issue #7). Maths owns geometric
// truth here; Graphics owns mask/scene policy, clipping policy and rendering.
//
// All functions take an explicit positive tolerance `tol` (coordinate units,
// except where noted). The tolerance classifies near-degenerate results
// explicitly and is echoed in every result: coordinates are never mutated or
// silently snapped, and returned parameters are never rounded to a grid.
//
//   - orient2d(a,b,c,tol): determinant + sign; sign 0 when perpendicular
//     distance from c to line ab is <= tol.
//   - segmentIntersection(a,b,c,d,tol): tagged none | point |
//     collinearOverlap with parameters on both segments.
//   - polylineIntersections(a,b,{tol,closedA?,closedB?}): bounded pairwise
//     intersection list (<=4096), each tagged with segment indices.
//   - polygonAreaAndWinding(polygon,tol): signed/absolute shoelace area and
//     orientation winding (+1 CCW, -1 CW, 0 degenerate within tol).
//   - pointInPolygon(point,polygon,tol): boundary-aware location, strict
//     inside flag and winding number.
//   - removeDegenerateEdges(points,{tol,closed?}): drops points whose edge to
//     the previous kept point is <= tol, reports removed input indices.
//
// Bounds: <=256 vertices per polygon/polyline, <=4096 reported intersections,
// coordinate magnitude <=1e6; all checked before allocation/work bursts.
// Arithmetic is float64 ("exact-ish"), with determinant/overflow checks.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation. Frozen plain outputs.

import { DataBoundaryError } from "../../core/data.js";
import type { Point2 } from "./curves.js";

export const PREDICATE_LIMITS = Object.freeze({
  maxVertices: 256,
  maxIntersections: 4096,
  maxCoordinate: 1_000_000,
});

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const pos0 = (v: number): number => (v === 0 ? 0 : v);

interface Vec {
  readonly x: number;
  readonly y: number;
}

function needTolerance(tol: unknown): number {
  if (!isFin(tol)) fail("NON_FINITE", "tolerance must be a finite number");
  const t = tol as number;
  if (!(t > 0)) fail("BAD_TOLERANCE", "tolerance must be strictly positive");
  return t;
}

function needPoint(p: unknown, what: string): Vec {
  if (p === null || typeof p !== "object") fail("NON_FINITE", `${what} must be an {x, y} point`);
  const q = p as { x: unknown; y: unknown };
  if (!isFin(q.x) || !isFin(q.y)) fail("NON_FINITE", `${what} coordinates must be finite numbers`);
  const qx = q.x as number;
  const qy = q.y as number;
  if (Math.abs(qx) > PREDICATE_LIMITS.maxCoordinate || Math.abs(qy) > PREDICATE_LIMITS.maxCoordinate) {
    fail("SIZE_LIMIT", `${what} coordinate exceeds +/-${PREDICATE_LIMITS.maxCoordinate}`);
  }
  return { x: pos0(qx), y: pos0(qy) };
}

function needPointArray(points: unknown, what: string, minLen: number): Vec[] {
  if (!Array.isArray(points) || points.length < minLen) {
    fail("BAD_INPUT", `${what} must be an array of at least ${minLen} points`);
  }
  const arr = points as readonly unknown[];
  if (arr.length > PREDICATE_LIMITS.maxVertices) {
    fail("SIZE_LIMIT", `${what} has ${arr.length} vertices > ${PREDICATE_LIMITS.maxVertices}`);
  }
  const out: Vec[] = [];
  for (let i = 0; i < arr.length; i++) out.push(needPoint(arr[i], `${what}[${i}]`));
  return out;
}

const cross = (ax: number, ay: number, bx: number, by: number): number => ax * by - ay * bx;

// --- orientation ------------------------------------------------------------

export interface Orient2D {
  /** Raw determinant (b-a) x (c-a). */
  readonly value: number;
  /** +1 left/CCW, -1 right/CW, 0 within perpendicular-distance tolerance. */
  readonly sign: -1 | 0 | 1;
  readonly tolerance: number;
  /** True exactly when the tolerance classified the determinant as zero. */
  readonly withinTolerance: boolean;
}

/** Robust orientation determinant with perpendicular-distance tolerance. */
export function orient2d(aRaw: Point2, bRaw: Point2, cRaw: Point2, tolRaw: number): Orient2D {
  const tol = needTolerance(tolRaw);
  const a = needPoint(aRaw, "orient2d.a");
  const b = needPoint(bRaw, "orient2d.b");
  const c = needPoint(cRaw, "orient2d.c");
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const acx = c.x - a.x;
  const acy = c.y - a.y;
  const value = cross(abx, aby, acx, acy);
  if (!isFin(value)) fail("NON_FINITE", "orient2d determinant is not finite");
  const len = Math.hypot(abx, aby);
  const within = !(len > 0) || Math.abs(value) <= tol * len;
  const sign: -1 | 0 | 1 = within ? 0 : value > 0 ? 1 : -1;
  return Object.freeze({ value: pos0(value), sign, tolerance: tol, withinTolerance: within });
}

// --- segment intersection ---------------------------------------------------

interface PtParam {
  readonly t: number;
  readonly u: number;
  readonly x: number;
  readonly y: number;
}

export type SegmentIntersection =
  | { readonly kind: "none"; readonly tolerance: number }
  | {
      readonly kind: "point";
      readonly x: number;
      readonly y: number;
      /** Parameter on segment AB in [0, 1]. */
      readonly t: number;
      /** Parameter on segment CD in [0, 1]. */
      readonly u: number;
      readonly tolerance: number;
    }
  | {
      readonly kind: "collinearOverlap";
      readonly startX: number;
      readonly startY: number;
      readonly endX: number;
      readonly endY: number;
      /** Sorted parameter range on segment AB. */
      readonly tMin: number;
      readonly tMax: number;
      /** Sorted parameter range on segment CD. */
      readonly uMin: number;
      readonly uMax: number;
      readonly overlapLength: number;
      readonly tolerance: number;
    };

const pointOn = (a: Vec, r: Vec, t: number): PtParam => ({
  t,
  u: 0,
  x: pos0(a.x + r.x * t),
  y: pos0(a.y + r.y * t),
});

const projectParam = (p: Vec, origin: Vec, dir: Vec, lenSq: number): number =>
  ((p.x - origin.x) * dir.x + (p.y - origin.y) * dir.y) / lenSq;

/**
 * Bounded segment intersection with caller tolerance. The tolerance controls
 * orientation classification (perpendicular distance <= tol) and near-contact
 * parameter slack (tol / segment length). Returned points/parameters are
 * actual projections, not snapped coordinates; the tolerance is echoed.
 */
export function segmentIntersection(
  aRaw: Point2,
  bRaw: Point2,
  cRaw: Point2,
  dRaw: Point2,
  tolRaw: number
): SegmentIntersection {
  const tol = needTolerance(tolRaw);
  const a = needPoint(aRaw, "segmentIntersection.a");
  const b = needPoint(bRaw, "segmentIntersection.b");
  const c = needPoint(cRaw, "segmentIntersection.c");
  const d = needPoint(dRaw, "segmentIntersection.d");
  const r = { x: b.x - a.x, y: b.y - a.y };
  const s = { x: d.x - c.x, y: d.y - c.y };
  const rLen = Math.hypot(r.x, r.y);
  const sLen = Math.hypot(s.x, s.y);
  const rLenSq = r.x * r.x + r.y * r.y;
  const sLenSq = s.x * s.x + s.y * s.y;
  if (![r.x, r.y, s.x, s.y, rLen, sLen, rLenSq, sLenSq].every(isFin)) {
    fail("NON_FINITE", "segment difference/norm is not finite");
  }

  const paramSlackAB = rLen > 0 ? tol / rLen : Infinity;
  const paramSlackCD = sLen > 0 ? tol / sLen : Infinity;

  // Point-segment / point-point degeneracies.
  if (rLen === 0 && sLen === 0) {
    return Math.hypot(a.x - c.x, a.y - c.y) <= tol
      ? Object.freeze({ kind: "point", x: a.x, y: a.y, t: 0, u: 0, tolerance: tol })
      : Object.freeze({ kind: "none", tolerance: tol });
  }
  if (rLen === 0) {
    const o = orient2d(c, d, a, tol);
    if (o.sign === 0) {
      const uRaw = projectParam(a, c, s, sLenSq);
      if (uRaw >= -paramSlackCD && uRaw <= 1 + paramSlackCD) {
        const u = Math.min(1, Math.max(0, uRaw));
        return Object.freeze({ kind: "point", x: a.x, y: a.y, t: 0, u: pos0(u), tolerance: tol });
      }
    }
    return Object.freeze({ kind: "none", tolerance: tol });
  }
  if (sLen === 0) {
    const o = orient2d(a, b, c, tol);
    if (o.sign === 0) {
      const tRaw = projectParam(c, a, r, rLenSq);
      if (tRaw >= -paramSlackAB && tRaw <= 1 + paramSlackAB) {
        const t = Math.min(1, Math.max(0, tRaw));
        return Object.freeze({ kind: "point", x: c.x, y: c.y, t: pos0(t), u: 0, tolerance: tol });
      }
    }
    return Object.freeze({ kind: "none", tolerance: tol });
  }

  const o1 = orient2d(a, b, c, tol).sign; // c relative to AB
  const o2 = orient2d(a, b, d, tol).sign; // d relative to AB
  const o3 = orient2d(c, d, a, tol).sign; // a relative to CD
  const o4 = orient2d(c, d, b, tol).sign; // b relative to CD

  // Proper interior crossing: strict opposite signs on both lines.
  if (o1 * o2 < 0 && o3 * o4 < 0) {
    const denom = cross(r.x, r.y, s.x, s.y);
    if (!isFin(denom)) fail("NON_FINITE", "intersection denominator is not finite");
    if (denom !== 0) {
      const cax = c.x - a.x;
      const cay = c.y - a.y;
      const t = cross(cax, cay, s.x, s.y) / denom;
      const u = cross(cax, cay, r.x, r.y) / denom;
      if (!isFin(t) || !isFin(u)) fail("NON_FINITE", "intersection parameters are not finite");
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
        return Object.freeze({
          kind: "point",
          x: pos0(a.x + r.x * t),
          y: pos0(a.y + r.y * t),
          t: pos0(t),
          u: pos0(u),
          tolerance: tol,
        });
      }
    }
    return Object.freeze({ kind: "none", tolerance: tol });
  }

  // All four endpoints within tolerance of the other line: collinear-like.
  if (o1 === 0 && o2 === 0 && o3 === 0 && o4 === 0) {
    const tC = projectParam(c, a, r, rLenSq);
    const tD = projectParam(d, a, r, rLenSq);
    const loRaw = Math.max(0, Math.min(tC, tD));
    const hiRaw = Math.min(1, Math.max(tC, tD));
    if (hiRaw < loRaw - paramSlackAB) return Object.freeze({ kind: "none", tolerance: tol });
    if (hiRaw <= loRaw + paramSlackAB) {
      // Point contact or near-contact no longer than tolerance slack: return
      // the midpoint of the overlap/gap on AB, explicitly tolerance-classified.
      const t = Math.min(1, Math.max(0, (loRaw + hiRaw) / 2));
      const p = pointOn(a, r, t);
      const u = Math.min(1, Math.max(0, projectParam({ x: p.x, y: p.y }, c, s, sLenSq)));
      return Object.freeze({ kind: "point", x: p.x, y: p.y, t: pos0(t), u: pos0(u), tolerance: tol });
    }
    const p0 = pointOn(a, r, loRaw);
    const p1 = pointOn(a, r, hiRaw);
    const u0 = projectParam({ x: p0.x, y: p0.y }, c, s, sLenSq);
    const u1 = projectParam({ x: p1.x, y: p1.y }, c, s, sLenSq);
    return Object.freeze({
      kind: "collinearOverlap",
      startX: p0.x,
      startY: p0.y,
      endX: p1.x,
      endY: p1.y,
      tMin: pos0(loRaw),
      tMax: pos0(hiRaw),
      uMin: pos0(Math.min(u0, u1)),
      uMax: pos0(Math.max(u0, u1)),
      overlapLength: pos0((hiRaw - loRaw) * rLen),
      tolerance: tol,
    });
  }

  // Endpoint touches: return the actual endpoint coordinates, not a snapped
  // point, with parameters clamped to the segment range after tolerance check.
  const touchC = (): SegmentIntersection | null => {
    if (o1 !== 0) return null;
    const t = projectParam(c, a, r, rLenSq);
    if (t < -paramSlackAB || t > 1 + paramSlackAB) return null;
    return Object.freeze({
      kind: "point",
      x: c.x,
      y: c.y,
      t: pos0(Math.min(1, Math.max(0, t))),
      u: 0,
      tolerance: tol,
    });
  };
  const touchD = (): SegmentIntersection | null => {
    if (o2 !== 0) return null;
    const t = projectParam(d, a, r, rLenSq);
    if (t < -paramSlackAB || t > 1 + paramSlackAB) return null;
    return Object.freeze({
      kind: "point",
      x: d.x,
      y: d.y,
      t: pos0(Math.min(1, Math.max(0, t))),
      u: 1,
      tolerance: tol,
    });
  };
  const touchA = (): SegmentIntersection | null => {
    if (o3 !== 0) return null;
    const u = projectParam(a, c, s, sLenSq);
    if (u < -paramSlackCD || u > 1 + paramSlackCD) return null;
    return Object.freeze({
      kind: "point",
      x: a.x,
      y: a.y,
      t: 0,
      u: pos0(Math.min(1, Math.max(0, u))),
      tolerance: tol,
    });
  };
  const touchB = (): SegmentIntersection | null => {
    if (o4 !== 0) return null;
    const u = projectParam(b, c, s, sLenSq);
    if (u < -paramSlackCD || u > 1 + paramSlackCD) return null;
    return Object.freeze({
      kind: "point",
      x: b.x,
      y: b.y,
      t: 1,
      u: pos0(Math.min(1, Math.max(0, u))),
      tolerance: tol,
    });
  };
  for (const candidate of [touchC, touchD, touchA, touchB]) {
    const hit = candidate();
    if (hit !== null) return hit;
  }
  return Object.freeze({ kind: "none", tolerance: tol });
}

// --- polyline intersections -------------------------------------------------

export interface PolylineIntersectionOptions {
  readonly tol: number;
  readonly closedA?: boolean;
  readonly closedB?: boolean;
}

export interface PolylineIntersection {
  readonly segmentA: number;
  readonly segmentB: number;
  readonly intersection: Exclude<SegmentIntersection, { kind: "none" }>;
}

function segmentsOf(points: Vec[], closed: boolean): { a: Vec; b: Vec }[] {
  const out: { a: Vec; b: Vec }[] = [];
  for (let i = 0; i + 1 < points.length; i++) out.push({ a: points[i]!, b: points[i + 1]! });
  if (closed && points.length > 2) out.push({ a: points[points.length - 1]!, b: points[0]! });
  return out;
}

/** Bounded pairwise segment intersections between two polylines. */
export function polylineIntersections(
  aRaw: readonly Point2[],
  bRaw: readonly Point2[],
  options: PolylineIntersectionOptions
): readonly PolylineIntersection[] {
  if (options === null || typeof options !== "object") fail("BAD_INPUT", "options with tol are required");
  const tol = needTolerance(options.tol);
  const closedA = options.closedA ?? false;
  const closedB = options.closedB ?? false;
  if (typeof closedA !== "boolean" || typeof closedB !== "boolean") {
    fail("BAD_INPUT", "closedA and closedB must be booleans");
  }
  const a = needPointArray(aRaw, "polylineIntersections.a", 2);
  const b = needPointArray(bRaw, "polylineIntersections.b", 2);
  const segA = segmentsOf(a, closedA);
  const segB = segmentsOf(b, closedB);
  const out: PolylineIntersection[] = [];
  for (let i = 0; i < segA.length; i++) {
    for (let j = 0; j < segB.length; j++) {
      const hit = segmentIntersection(segA[i]!.a, segA[i]!.b, segB[j]!.a, segB[j]!.b, tol);
      if (hit.kind === "none") continue;
      if (out.length >= PREDICATE_LIMITS.maxIntersections) {
        fail("SIZE_LIMIT", `reported intersections exceed ${PREDICATE_LIMITS.maxIntersections}`);
      }
      out.push(Object.freeze({ segmentA: i, segmentB: j, intersection: hit }));
    }
  }
  return Object.freeze(out);
}

// --- polygon area, winding, point-in-polygon --------------------------------

export interface PolygonAreaWinding {
  readonly signedArea: number;
  readonly area: number;
  /** +1 CCW, -1 CW, 0 degenerate within tolerance*perimeter. */
  readonly winding: -1 | 0 | 1;
  readonly orientation: "ccw" | "cw" | "degenerate";
  readonly perimeter: number;
  readonly tolerance: number;
}

function polygonVertices(pointsRaw: readonly Point2[], what: string): Vec[] {
  const pts = needPointArray(pointsRaw, what, 3);
  if (pts.length > 1) {
    const first = pts[0]!;
    const last = pts[pts.length - 1]!;
    if (first.x === last.x && first.y === last.y) pts.pop();
  }
  if (pts.length < 3) fail("BAD_INPUT", `${what} needs at least 3 distinct vertices`);
  return pts;
}

/** Shoelace signed area, perimeter and orientation winding of a polygon. */
export function polygonAreaAndWinding(pointsRaw: readonly Point2[], tolRaw: number): PolygonAreaWinding {
  const tol = needTolerance(tolRaw);
  const pts = polygonVertices(pointsRaw, "polygonAreaAndWinding.polygon");
  let twiceArea = 0;
  let perimeter = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    const term = p.x * q.y - q.x * p.y;
    if (!isFin(term)) fail("NON_FINITE", "shoelace term is not finite");
    twiceArea += term;
    if (!isFin(twiceArea)) fail("NON_FINITE", "signed area sum is not finite");
    perimeter += Math.hypot(q.x - p.x, q.y - p.y);
    if (!isFin(perimeter)) fail("NON_FINITE", "polygon perimeter is not finite");
  }
  const signedArea = twiceArea / 2;
  if (!isFin(signedArea)) fail("NON_FINITE", "signed area is not finite");
  const degenerate = Math.abs(signedArea) <= tol * Math.max(1, perimeter);
  const winding: -1 | 0 | 1 = degenerate ? 0 : signedArea > 0 ? 1 : -1;
  return Object.freeze({
    signedArea: pos0(signedArea),
    area: pos0(Math.abs(signedArea)),
    winding,
    orientation: winding > 0 ? "ccw" : winding < 0 ? "cw" : "degenerate",
    perimeter: pos0(perimeter),
    tolerance: tol,
  });
}

export interface PointInPolygonResult {
  readonly location: "inside" | "outside" | "boundary";
  /** Strictly inside; boundary points report false and onBoundary true. */
  readonly inside: boolean;
  readonly onBoundary: boolean;
  readonly windingNumber: number;
  readonly tolerance: number;
}

function pointSegmentDistance(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.min(1, Math.max(0, t));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/** Boundary-aware point-in-polygon query using winding number. */
export function pointInPolygon(
  pointRaw: Point2,
  polygonRaw: readonly Point2[],
  tolRaw: number
): PointInPolygonResult {
  const tol = needTolerance(tolRaw);
  const p = needPoint(pointRaw, "pointInPolygon.point");
  const poly = polygonVertices(polygonRaw, "pointInPolygon.polygon");
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const d = pointSegmentDistance(p, a, b);
    if (!isFin(d)) fail("NON_FINITE", "point-to-edge distance is not finite");
    if (d <= tol) {
      return Object.freeze({
        location: "boundary",
        inside: false,
        onBoundary: true,
        windingNumber: 0,
        tolerance: tol,
      });
    }
  }
  let wn = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const side = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (!isFin(side)) fail("NON_FINITE", "point-in-polygon orientation is not finite");
    if (a.y <= p.y) {
      if (b.y > p.y && side > 0) wn++;
    } else if (b.y <= p.y && side < 0) {
      wn--;
    }
  }
  const inside = wn !== 0;
  return Object.freeze({
    location: inside ? "inside" : "outside",
    inside,
    onBoundary: false,
    windingNumber: wn,
    tolerance: tol,
  });
}

// --- degenerate edge removal ------------------------------------------------

export interface DegenerateEdgesOptions {
  readonly tol: number;
  readonly closed?: boolean;
}

export interface DegenerateEdgesResult {
  readonly points: readonly Point2[];
  /** Original input indices removed as consecutive edge-degenerate points. */
  readonly removed: readonly number[];
  readonly closed: boolean;
  readonly tolerance: number;
}

/**
 * Remove consecutive points whose distance from the previous kept point is
 * <= tol. For closed input the final closure point near the first kept point
 * is removed too. Kept coordinates are unchanged (no snapping).
 */
export function removeDegenerateEdges(
  pointsRaw: readonly Point2[],
  options: DegenerateEdgesOptions
): DegenerateEdgesResult {
  if (options === null || typeof options !== "object") fail("BAD_INPUT", "options with tol are required");
  const tol = needTolerance(options.tol);
  const closed = options.closed ?? false;
  if (typeof closed !== "boolean") fail("BAD_INPUT", "closed must be a boolean");
  if (!Array.isArray(pointsRaw) || pointsRaw.length < 1) {
    fail("BAD_INPUT", "points must be a non-empty array");
  }
  if (pointsRaw.length > PREDICATE_LIMITS.maxVertices) {
    fail("SIZE_LIMIT", `points has ${pointsRaw.length} vertices > ${PREDICATE_LIMITS.maxVertices}`);
  }
  const pts: Vec[] = [];
  const removed: number[] = [];
  for (let i = 0; i < pointsRaw.length; i++) {
    const p = needPoint(pointsRaw[i], `removeDegenerateEdges.points[${i}]`);
    const last = pts[pts.length - 1];
    if (last !== undefined) {
      const d = Math.hypot(p.x - last.x, p.y - last.y);
      if (!isFin(d)) fail("NON_FINITE", "edge distance is not finite");
      if (d <= tol) {
        removed.push(i);
        continue;
      }
    }
    pts.push(p);
  }
  if (closed && pts.length > 1) {
    const first = pts[0]!;
    const last = pts[pts.length - 1]!;
    const d = Math.hypot(last.x - first.x, last.y - first.y);
    if (d <= tol) {
      pts.pop();
      removed.push(pointsRaw.length - 1);
      removed.sort((a, b) => a - b);
    }
  }
  return Object.freeze({
    points: Object.freeze(pts.map((p) => Object.freeze({ x: p.x, y: p.y }))),
    removed: Object.freeze(removed),
    closed,
    tolerance: tol,
  });
}
