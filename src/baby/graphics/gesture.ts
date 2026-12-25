/*
 * Simon Baby Graphics — editable pressure/calligraphic strokes.
 *
 * Pointer samples are untrusted input: finite coordinates, bounded sample
 * counts, explicit pressure normalisation. The generated outline remains a
 * polygon/scene (or an SVG path), so downstream code can edit, animate,
 * recolour and compose it with the existing scene tools.
 *
 * Clean-room MIT; browser + Node pure.
 */
import { DataBoundaryError } from "../../core/data.js";
import {
  PureFnContract,
  SimonValue,
  TYPE_BOOL,
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
  typeRecord,
} from "../../core/types.js";
import { resamplePolyline } from "../maths/curves.js";
import { polylineIntersections, type PolylineIntersection } from "../maths/predicates.js";
import { assertFinite, assertHex } from "./color.js";
import { MAX_POINTS, Pt, TYPE_PT, freezePts, mkEl, mkScene, ptsFrom } from "./element.js";
import { TYPE_SCENE } from "./element.js";
import { fmt } from "./svg.js";

export const MAX_STROKE_SAMPLES = 128;
export const TYPE_POINTS = typeList(TYPE_PT);
export const TYPE_PRESSURES = typeList(TYPE_NUM);
export const TYPE_RESAMPLED_POINT = typeRecord({
  x: TYPE_NUM,
  y: TYPE_NUM,
  distance: TYPE_NUM,
  tangentX: TYPE_NUM,
  tangentY: TYPE_NUM,
  normalX: TYPE_NUM,
  normalY: TYPE_NUM,
});
export const TYPE_PATH_HIT = typeRecord({
  x: TYPE_NUM,
  y: TYPE_NUM,
  segmentA: TYPE_NUM,
  segmentB: TYPE_NUM,
  kind: TYPE_TEXT,
});

function bounded(value: unknown, label: string, min: number, max: number): number {
  const n = assertFinite(value, label);
  if (n < min || n > max) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be in [${min},${max}], got ${n}`);
  }
  return n;
}

function pressuresFrom(raw: unknown, count: number, label: string): number[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_STROKE_SAMPLES) {
    throw new DataBoundaryError(
      "INVALID_ARGUMENT",
      `${label} must contain 1..${MAX_STROKE_SAMPLES} pressure samples`,
    );
  }
  const values = raw.map((value, i) => bounded(value, `${label}[${i}]`, 0, 1));
  if (values.length === 1) return new Array<number>(count).fill(values[0]!);
  if (values.length !== count) {
    throw new DataBoundaryError(
      "INVALID_ARGUMENT",
      `${label} must contain one pressure or exactly one per path point (${count}), got ${values.length}`,
    );
  }
  return values;
}

/**
 * Build a closed variable-width outline from a centreline and pressure.
 * Pressure 0 still leaves a hairline (8% of nominal width); pressure 1 uses
 * the full width. Vertex normals are averaged from adjacent segments.
 */
export function strokeOutline(
  points: readonly Pt[],
  pressures: readonly number[],
  width: number,
): Pt[] {
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i < points.length; i++) {
    const before = points[Math.max(0, i - 1)]!;
    const after = points[Math.min(points.length - 1, i + 1)]!;
    let tx = after.x - before.x;
    let ty = after.y - before.y;
    let length = Math.hypot(tx, ty);
    if (length < 1e-9) {
      tx = 1;
      ty = 0;
      length = 1;
    }
    const nx = -ty / length;
    const ny = tx / length;
    const pressure = pressures[i] ?? pressures[pressures.length - 1] ?? 0;
    const half = width * (0.08 + 0.92 * pressure) / 2;
    const p = points[i]!;
    left.push({ x: p.x + nx * half, y: p.y + ny * half });
    right.push({ x: p.x - nx * half, y: p.y - ny * half });
  }
  return left.concat(right.reverse());
}

function pressureAt(pressures: readonly number[], fraction: number, closed: boolean): number {
  if (pressures.length === 1) return pressures[0]!;
  const span = closed ? pressures.length : pressures.length - 1;
  const x = Math.max(0, Math.min(span, fraction * span));
  const i = Math.min(pressures.length - 1, Math.floor(x));
  const j = closed ? (i + 1) % pressures.length : Math.min(pressures.length - 1, i + 1);
  const t = x - i;
  return pressures[i]! * (1 - t) + pressures[j]! * t;
}

/**
 * Arc-length resampled pressure outline using Maths' canonical curve metric.
 * Unlike strokeOutline's input-index normals, these vertices are evenly spaced
 * by distance and use Maths' averaged unit tangents/left normals.
 */
export function strokeResampledOutline(
  points: readonly Pt[],
  pressures: readonly number[],
  width: number,
  count: number,
  closed = false,
): Pt[] {
  if (!Number.isInteger(count) || count < 2 || count > MAX_STROKE_SAMPLES) {
    throw new DataBoundaryError(
      "INVALID_ARGUMENT",
      `resampled stroke count must be an integer in [2,${MAX_STROKE_SAMPLES}]`,
    );
  }
  const sampled = resamplePolyline(points, { count, closed, includeTangents: true });
  const left: Pt[] = [];
  const right: Pt[] = [];
  const pressureValues = pressures.length === 1
    ? new Array<number>(points.length).fill(pressures[0]!)
    : [...pressures];
  for (let i = 0; i < sampled.points.length; i++) {
    const p = sampled.points[i]!;
    const fraction = count === 1 ? 0 : i / (count - 1);
    const pressure = pressureAt(pressureValues, fraction, closed);
    const half = width * (0.08 + 0.92 * pressure) / 2;
    left.push({ x: p.x + p.normalX! * half, y: p.y + p.normalY! * half });
    right.push({ x: p.x - p.normalX! * half, y: p.y - p.normalY! * half });
  }
  return left.concat(right.reverse());
}

function pathHits(hits: readonly PolylineIntersection[]): SimonValue {
  if (hits.length > MAX_POINTS) {
    throw new DataBoundaryError(
      "INVALID_ARGUMENT",
      `path intersections exceed Graphics' ${MAX_POINTS}-point inspection budget`,
    );
  }
  return Object.freeze(hits.map((hit) => {
    const item = hit.intersection;
    const point = item.kind === "point"
      ? { x: item.x, y: item.y }
      : { x: (item.startX + item.endX) / 2, y: (item.startY + item.endY) / 2 };
    return Object.freeze({
      x: point.x,
      y: point.y,
      segmentA: hit.segmentA,
      segmentB: hit.segmentB,
      kind: item.kind,
    });
  })) as unknown as SimonValue;
}

export function strokePathData(outline: readonly Pt[]): string {
  if (outline.length === 0) return "";
  const parts = [`M${fmt(outline[0]!.x)} ${fmt(outline[0]!.y)}`];
  for (let i = 1; i < outline.length; i++) parts.push(`L${fmt(outline[i]!.x)} ${fmt(outline[i]!.y)}`);
  parts.push("Z");
  return parts.join(" ");
}

function strokeArgs(args: readonly SimonValue[], label: string): {
  points: Pt[];
  pressures: number[];
  width: number;
  color: string;
  opacity: number;
} {
  const points = ptsFrom(args[0], `${label}.points`, 2, MAX_STROKE_SAMPLES);
  const pressures = pressuresFrom(args[1], points.length, `${label}.pressures`);
  const width = bounded(args[2], `${label}.width`, 0.1, 512);
  const color = assertHex(args[3], `${label}.color`);
  const opacity = bounded(args[4], `${label}.opacity`, 0, 1);
  return { points, pressures, width, color, opacity };
}

export const GESTURE_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.stroke_outline",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "points", type: TYPE_POINTS },
      { name: "pressures", type: TYPE_PRESSURES },
      { name: "width", type: TYPE_NUM },
    ],
    returnType: TYPE_POINTS,
    summary:
      "Closed variable-width outline for a pressure stroke; 2..128 samples, one or per-point pressures in [0,1], deterministic averaged normals",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const points = ptsFrom(args[0], "gfx.stroke_outline.points", 2, MAX_STROKE_SAMPLES);
      const pressures = pressuresFrom(args[1], points.length, "gfx.stroke_outline.pressures");
      const width = bounded(args[2], "gfx.stroke_outline.width", 0.1, 512);
      const outline = strokeOutline(points, pressures, width);
      if (outline.length > MAX_POINTS) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.stroke_outline exceeds ${MAX_POINTS} outline points`);
      }
      return freezePts(outline);
    },
  },
  {
    name: "gfx.stroke_svg",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "points", type: TYPE_POINTS },
      { name: "pressures", type: TYPE_PRESSURES },
      { name: "width", type: TYPE_NUM },
      { name: "color", type: TYPE_TEXT },
      { name: "opacity", type: TYPE_NUM },
    ],
    returnType: TYPE_TEXT,
    summary:
      "Editable SVG path for a variable-width pressure stroke, suitable for a named composition layer or direct scene authoring",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const { points, pressures, width, color, opacity } = strokeArgs(args, "gfx.stroke_svg");
      return `<path data-mark="pressure-stroke" d="${strokePathData(strokeOutline(points, pressures, width))}" fill="${color}" opacity="${fmt(opacity)}"/>`;
    },
  },
  {
    name: "gfx.stroke_scene",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "points", type: TYPE_POINTS },
      { name: "pressures", type: TYPE_PRESSURES },
      { name: "width", type: TYPE_NUM },
      { name: "color", type: TYPE_TEXT },
      { name: "opacity", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Pressure stroke as an editable std.scene-compatible polygon on a transparent scene; bounded to 256 outline points",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const { points, pressures, width, color, opacity } = strokeArgs(args, "gfx.stroke_scene");
      return mkScene("none", [
        mkEl({
          shape: "polygon",
          points: freezePts(strokeOutline(points, pressures, width)),
          fill: color,
          stroke: "none",
          opacity,
        }),
      ]);
    },
  },
  {
    name: "gfx.stroke_scene_even",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "points", type: TYPE_POINTS },
      { name: "pressures", type: TYPE_PRESSURES },
      { name: "width", type: TYPE_NUM },
      { name: "color", type: TYPE_TEXT },
      { name: "opacity", type: TYPE_NUM },
      { name: "count", type: TYPE_NUM },
      { name: "closed", type: TYPE_BOOL },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Arc-length-even pressure stroke via Maths resamplePolyline; deterministic tangents/normals and editable polygon output",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const points = ptsFrom(args[0], "gfx.stroke_scene_even.points", 2, MAX_STROKE_SAMPLES);
      const pressures = pressuresFrom(args[1], points.length, "gfx.stroke_scene_even.pressures");
      const width = bounded(args[2], "gfx.stroke_scene_even.width", 0.1, 512);
      const color = assertHex(args[3], "gfx.stroke_scene_even.color");
      const opacity = bounded(args[4], "gfx.stroke_scene_even.opacity", 0, 1);
      const count = bounded(args[5], "gfx.stroke_scene_even.count", 2, MAX_STROKE_SAMPLES);
      if (!Number.isInteger(count)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.stroke_scene_even.count must be an integer");
      }
      if (typeof args[6] !== "boolean") {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.stroke_scene_even.closed must be boolean");
      }
      return mkScene("none", [
        mkEl({
          shape: "polygon",
          points: freezePts(strokeResampledOutline(points, pressures, width, count, args[6])),
          fill: color,
          stroke: "none",
          opacity,
        }),
      ]);
    },
  },
  {
    name: "gfx.path_resample",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "points", type: TYPE_POINTS },
      { name: "count", type: TYPE_NUM },
      { name: "closed", type: TYPE_BOOL },
    ],
    returnType: typeList(TYPE_RESAMPLED_POINT),
    summary:
      "Equal-arc-length path samples from Maths with unwrapped distance and unit tangent/left-normal data; 1..256 samples",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const points = ptsFrom(args[0], "gfx.path_resample.points", 2, MAX_POINTS);
      const count = bounded(args[1], "gfx.path_resample.count", 1, MAX_POINTS);
      if (!Number.isInteger(count)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.path_resample.count must be an integer");
      }
      if (typeof args[2] !== "boolean") {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.path_resample.closed must be boolean");
      }
      const sampled = resamplePolyline(points, { count, closed: args[2], includeTangents: true });
      return Object.freeze(sampled.points.map((p) => Object.freeze({
        x: p.x,
        y: p.y,
        distance: p.distance,
        tangentX: p.tangentX ?? 0,
        tangentY: p.tangentY ?? 0,
        normalX: p.normalX ?? 0,
        normalY: p.normalY ?? 0,
      }))) as unknown as SimonValue;
    },
  },
  {
    name: "gfx.path_intersections",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "a", type: TYPE_POINTS },
      { name: "b", type: TYPE_POINTS },
      { name: "tol", type: TYPE_NUM },
      { name: "closedA", type: TYPE_BOOL },
      { name: "closedB", type: TYPE_BOOL },
    ],
    returnType: typeList(TYPE_PATH_HIT),
    summary:
      "Bounded segment intersections between editable polylines using Maths predicates; overlap hits report their midpoint",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const a = ptsFrom(args[0], "gfx.path_intersections.a", 2, MAX_STROKE_SAMPLES);
      const b = ptsFrom(args[1], "gfx.path_intersections.b", 2, MAX_STROKE_SAMPLES);
      const tol = assertFinite(args[2], "gfx.path_intersections.tol");
      if (!(tol > 0)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.path_intersections.tol must be > 0");
      }
      if (typeof args[3] !== "boolean" || typeof args[4] !== "boolean") {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.path_intersections closed flags must be boolean");
      }
      return pathHits(polylineIntersections(a, b, { tol, closedA: args[3], closedB: args[4] }));
    },
  },
  {
    name: "gfx.path_self_intersections",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "points", type: TYPE_POINTS },
      { name: "tol", type: TYPE_NUM },
      { name: "closed", type: TYPE_BOOL },
    ],
    returnType: typeList(TYPE_PATH_HIT),
    summary:
      "Non-adjacent self-intersections of an editable path; filters duplicate/shared-vertex pairs deterministically",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const points = ptsFrom(args[0], "gfx.path_self_intersections.points", 3, MAX_STROKE_SAMPLES);
      const tol = assertFinite(args[1], "gfx.path_self_intersections.tol");
      if (!(tol > 0)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.path_self_intersections.tol must be > 0");
      }
      if (typeof args[2] !== "boolean") {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.path_self_intersections.closed must be boolean");
      }
      const hits = polylineIntersections(points, points, {
        tol,
        closedA: args[2],
        closedB: args[2],
      });
      const segmentCount = args[2] ? points.length : points.length - 1;
      const filtered = hits.filter((hit) => {
        if (hit.segmentA >= hit.segmentB) return false;
        if (hit.segmentB === hit.segmentA + 1) return false;
        if (args[2] && hit.segmentA === 0 && hit.segmentB === segmentCount - 1) return false;
        return true;
      });
      return pathHits(filtered);
    },
  },
]);