// SIMON-MATHS-CREATIVE-SUPPORT-003: arc-length polyline resampling requested
// by Baby Graphics (issue #7). Maths owns metric parameterisation; Graphics
// owns stroke/scene construction and rendering.
//
// Input points accept the `{x, y}` objects returned by gfx.bezier_path.
// resamplePolyline samples a 2-D polyline at equal arc-length positions:
//   - exactly one of count | spacing | fractions must be supplied;
//   - count: open path includes both endpoints (count=1 -> start); closed path
//     places count samples around the whole perimeter with no duplicate end;
//   - spacing: open path walks from start to end at <= spacing and always
//     includes the final endpoint; closed path samples start + k*spacing while
//     strictly short of one full perimeter (no duplicate closing sample);
//   - fractions: explicit nondecreasing fractions in [0, 1] of the traversed
//     span; a closed fraction 1 explicitly requests the repeated closure point.
// startOffset (default 0) begins traversal that far along the path. For open
// paths it must lie in [0, totalLength); for closed paths it is reduced modulo
// totalLength. Output `distance` is the unwrapped traversal arc coordinate, so
// it increases monotonically in output order (on a closed path it can exceed
// totalLength by the offset; reduce modulo totalLength for the original edge
// coordinate).
//
// Duplicate consecutive points are collapsed; a repeated terminal point on a
// closed path is treated as the closure marker and dropped before measuring.
// Tangents are unit vectors in the direction of increasing arc length; at a
// vertex the incoming and outgoing unit tangents are averaged (outgoing wins
// if they cancel) so turns have a deterministic direction. Normal is the
// left-hand perpendicular (-ty, tx). All arithmetic is float64/approximate.
//
// Bounds: input and output points <= 4096, coordinates and total length
// <= 1e6. Refusals: EMPTY_PATH, DEGENERATE_PATH, SIZE_LIMIT, NON_FINITE, plus
// BAD_INPUT for invalid option combinations/values.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation. Frozen plain outputs.

import { DataBoundaryError } from "../../core/data.js";

export const POLYLINE_LIMITS = Object.freeze({
  maxPoints: 4096,
  maxCoordinate: 1_000_000,
  maxTotalLength: 1_000_000,
});

export interface Point2 {
  readonly x: number;
  readonly y: number;
}

export interface ResamplePolylineOptions {
  readonly closed?: boolean;
  readonly count?: number;
  readonly spacing?: number;
  readonly fractions?: readonly number[];
  readonly startOffset?: number;
  readonly includeTangents?: boolean;
}

export interface ResampledPoint {
  readonly x: number;
  readonly y: number;
  /** Unwrapped traversal arc distance (monotone in output order). */
  readonly distance: number;
  readonly tangentX?: number;
  readonly tangentY?: number;
  readonly normalX?: number;
  readonly normalY?: number;
}

export interface ResampledPolyline {
  readonly points: readonly ResampledPoint[];
  readonly totalLength: number;
  readonly closed: boolean;
}

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const pos0 = (v: number): number => (v === 0 ? 0 : v);

interface Vec {
  readonly x: number;
  readonly y: number;
}

interface Seg {
  readonly a: Vec;
  readonly b: Vec;
  /** Unit direction from a to b. */
  readonly tx: number;
  readonly ty: number;
  readonly length: number;
  /** Cumulative arc length at segment start. */
  readonly start: number;
}

function readPoints(raw: readonly Point2[]): Vec[] {
  if (!Array.isArray(raw) || raw.length === 0) fail("EMPTY_PATH", "points must be a non-empty array of {x, y}");
  if (raw.length > POLYLINE_LIMITS.maxPoints) {
    fail("SIZE_LIMIT", `input points ${raw.length} exceeds ${POLYLINE_LIMITS.maxPoints}`);
  }
  const out: Vec[] = [];
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i]!;
    if (p === null || typeof p !== "object") fail("NON_FINITE", `points[${i}] must be an {x, y} object`);
    if (!isFin(p.x) || !isFin(p.y)) fail("NON_FINITE", `points[${i}] coordinates must be finite numbers`);
    if (Math.abs(p.x) > POLYLINE_LIMITS.maxCoordinate || Math.abs(p.y) > POLYLINE_LIMITS.maxCoordinate) {
      fail("SIZE_LIMIT", `points[${i}] coordinate exceeds +/-${POLYLINE_LIMITS.maxCoordinate}`);
    }
    const x = pos0(p.x);
    const y = pos0(p.y);
    const last = out[out.length - 1];
    // Collapse exact consecutive duplicates (including closure repeats later).
    if (last !== undefined && last.x === x && last.y === y) continue;
    out.push({ x, y });
  }
  return out;
}

function buildSegments(vertices: Vec[], closed: boolean): { segs: Seg[]; totalLength: number } {
  const segs: Seg[] = [];
  const segCount = closed ? vertices.length : vertices.length - 1;
  if (segCount < 1) fail("DEGENERATE_PATH", "polyline needs at least two distinct points and positive length");
  let cumulative = 0;
  for (let i = 0; i < segCount; i++) {
    const a = vertices[i]!;
    const b = vertices[(i + 1) % vertices.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (!isFin(length)) fail("NON_FINITE", "segment length is not finite");
    if (length === 0) continue; // can occur for closure when first/last coincide
    cumulative += length;
    if (!isFin(cumulative) || cumulative > POLYLINE_LIMITS.maxTotalLength) {
      fail("SIZE_LIMIT", `polyline length exceeds ${POLYLINE_LIMITS.maxTotalLength}`);
    }
    segs.push({ a, b, tx: dx / length, ty: dy / length, length, start: cumulative - length });
  }
  if (segs.length === 0 || !(cumulative > 0)) {
    fail("DEGENERATE_PATH", "polyline has zero total length");
  }
  return { segs, totalLength: cumulative };
}

function tangentAtVertex(index: number, vertices: Vec[], segs: Seg[], closed: boolean): readonly [number, number] {
  const m = vertices.length;
  const segCount = segs.length;
  let incoming: Seg | undefined;
  let outgoing: Seg | undefined;
  if (closed) {
    incoming = segs[(index - 1 + segCount) % segCount];
    outgoing = segs[index % segCount];
  } else {
    if (index > 0) incoming = segs[index - 1];
    if (index < m - 1) outgoing = segs[index];
  }
  let tx = 0;
  let ty = 0;
  if (incoming) {
    tx += incoming.tx;
    ty += incoming.ty;
  }
  if (outgoing) {
    tx += outgoing.tx;
    ty += outgoing.ty;
  }
  const norm = Math.hypot(tx, ty);
  if (norm <= 1e-12) {
    const fallback = outgoing ?? incoming!;
    return [fallback.tx, fallback.ty];
  }
  return [tx / norm, ty / norm];
}

/**
 * Sample a 2-D polyline at arc-length positions. See the module header for
 * mode semantics, startOffset, tangent convention and bounds.
 */
export function resamplePolyline(
  rawPoints: readonly Point2[],
  options: ResamplePolylineOptions = {}
): ResampledPolyline {
  if (options === null || typeof options !== "object") fail("BAD_INPUT", "options must be an object");
  const closed = options.closed ?? false;
  if (typeof closed !== "boolean") fail("BAD_INPUT", "closed must be a boolean");
  const includeTangents = options.includeTangents ?? true;
  if (typeof includeTangents !== "boolean") fail("BAD_INPUT", "includeTangents must be a boolean");

  const input = readPoints(rawPoints);
  if (closed && input.length > 1) {
    const first = input[0]!;
    const last = input[input.length - 1]!;
    if (first.x === last.x && first.y === last.y) input.pop(); // closure marker, not a separate vertex
  }
  if (input.length < 2) fail("DEGENERATE_PATH", "polyline needs at least two distinct points");
  const { segs, totalLength: L } = buildSegments(input, closed);

  const modes = (options.count !== undefined ? 1 : 0) + (options.spacing !== undefined ? 1 : 0) + (options.fractions !== undefined ? 1 : 0);
  if (modes !== 1) fail("BAD_INPUT", "provide exactly one of count, spacing or fractions");

  let offset = 0;
  if (options.startOffset !== undefined) {
    if (!isFin(options.startOffset)) fail("NON_FINITE", "startOffset must be finite");
    if (closed) {
      offset = options.startOffset % L;
      if (offset < 0) offset += L;
      if (offset === L) offset = 0;
    } else {
      if (options.startOffset < 0 || options.startOffset >= L) {
        fail("BAD_INPUT", `open-path startOffset must be in [0, ${L})`);
      }
      offset = options.startOffset;
    }
  }

  // Generate unwrapped traversal distances; sampling geometry wraps only when closed.
  const distances: number[] = [];
  const pushDistance = (d: number): void => {
    if (!isFin(d)) fail("NON_FINITE", "sampling distance is not finite");
    if (distances.length >= POLYLINE_LIMITS.maxPoints) {
      fail("SIZE_LIMIT", `sampled output exceeds ${POLYLINE_LIMITS.maxPoints} points`);
    }
    distances.push(pos0(d));
  };

  if (options.count !== undefined) {
    const count = options.count;
    if (!Number.isInteger(count) || count < 1 || count > POLYLINE_LIMITS.maxPoints) {
      fail("BAD_INPUT", `count must be an integer in [1, ${POLYLINE_LIMITS.maxPoints}]`);
    }
    if (closed) {
      for (let k = 0; k < count; k++) pushDistance(offset + (k * L) / count);
    } else {
      const span = L - offset;
      if (count === 1) pushDistance(offset);
      else for (let k = 0; k < count; k++) pushDistance(offset + (k * span) / (count - 1));
    }
  } else if (options.spacing !== undefined) {
    const spacing = options.spacing;
    if (!isFin(spacing) || !(spacing > 0)) fail("BAD_INPUT", "spacing must be finite and > 0");
    if (closed) {
      // Points at offset + k*spacing strictly short of one perimeter; exact
      // multiples of L do not repeat the starting point.
      const nRaw = Math.ceil(L / spacing - 1e-12);
      if (!isFin(nRaw) || nRaw < 1) fail("SIZE_LIMIT", "spacing produces no samples");
      if (nRaw > POLYLINE_LIMITS.maxPoints) {
        fail("SIZE_LIMIT", `spacing would produce more than ${POLYLINE_LIMITS.maxPoints} points`);
      }
      for (let k = 0; k < nRaw; k++) {
        const delta = k * spacing;
        if (delta >= L) break;
        pushDistance(offset + delta);
      }
      if (distances.length === 0) pushDistance(offset);
    } else {
      let d = offset;
      pushDistance(d);
      while (d + spacing <= L) {
        d += spacing;
        pushDistance(d);
      }
      // Always include the open endpoint unless it is already the last sample.
      if (L - d > 1e-12 * Math.max(1, L)) pushDistance(L);
    }
  } else {
    const fractions = options.fractions!;
    if (!Array.isArray(fractions) || fractions.length === 0) {
      fail("BAD_INPUT", "fractions must be a non-empty array");
    }
    if (fractions.length > POLYLINE_LIMITS.maxPoints) {
      fail("SIZE_LIMIT", `fractions ${fractions.length} exceeds ${POLYLINE_LIMITS.maxPoints}`);
    }
    let prev = -Infinity;
    for (let i = 0; i < fractions.length; i++) {
      const f = fractions[i];
      if (!isFin(f)) fail("NON_FINITE", `fractions[${i}] must be finite`);
      if (f < 0 || f > 1) fail("BAD_INPUT", `fractions[${i}] must be in [0, 1]`);
      if (f < prev) fail("BAD_INPUT", "fractions must be nondecreasing");
      prev = f;
    }
    const span = closed ? L : L - offset;
    for (const f of fractions) pushDistance(offset + f * span);
  }

  const sampleAt = (rawDistance: number): ResampledPoint => {
    // Geometry coordinate: closed wraps modulo L; open stays in [0, L].
    let d = rawDistance;
    if (closed) {
      d = d % L;
      if (d < 0) d += L;
      if (d === L) d = 0;
    } else if (d < 0) d = 0;
    else if (d > L) d = L;
    const eps = 1e-12 * Math.max(1, L);
    const nVerts = input.length;

    // Endpoint/closure vertex cases.
    if (d <= eps) {
      const t = tangentAtVertex(0, input, segs, closed);
      return makePoint(input[0]!, rawDistance, t, includeTangents);
    }
    if (!closed && d >= L - eps) {
      const t = tangentAtVertex(nVerts - 1, input, segs, closed);
      return makePoint(input[nVerts - 1]!, rawDistance, t, includeTangents);
    }

    // Binary search for the segment whose cumulative interval contains d.
    let lo = 0;
    let hi = segs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const s = segs[mid]!;
      if (d < s.start + s.length) hi = mid;
      else lo = mid + 1;
    }
    const seg = segs[lo]!;
    const local = Math.min(1, Math.max(0, (d - seg.start) / seg.length));
    // Exact vertex hit (within rounding): use averaged incoming/outgoing tangent.
    const endDist = seg.start + seg.length;
    if (local <= 1e-12) {
      const idx = lo;
      const t = tangentAtVertex(idx, input, segs, closed);
      return makePoint(input[idx]!, rawDistance, t, includeTangents);
    }
    if (local >= 1 - 1e-12) {
      const idx = (lo + 1) % nVerts;
      if (!closed || idx !== 0 || endDist < L - eps) {
        const t = tangentAtVertex(idx, input, segs, closed);
        return makePoint(input[idx]!, rawDistance, t, includeTangents);
      }
    }
    const x = seg.a.x + (seg.b.x - seg.a.x) * local;
    const y = seg.a.y + (seg.b.y - seg.a.y) * local;
    return makePoint({ x, y }, rawDistance, [seg.tx, seg.ty], includeTangents);
  };

  const points = Object.freeze(distances.map(sampleAt));
  return Object.freeze({ points, totalLength: L, closed });
}

function makePoint(
  p: Vec,
  distance: number,
  tangent: readonly [number, number],
  includeTangents: boolean
): ResampledPoint {
  const base: Record<string, number> = { x: pos0(p.x), y: pos0(p.y), distance: pos0(distance) };
  if (includeTangents) {
    const tx = pos0(tangent[0]);
    const ty = pos0(tangent[1]);
    base.tangentX = tx;
    base.tangentY = ty;
    base.normalX = pos0(-ty);
    base.normalY = pos0(tx);
  }
  return Object.freeze(base as unknown as ResampledPoint);
}
