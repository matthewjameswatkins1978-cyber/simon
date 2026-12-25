/*
 * Simon Baby Graphics — canonical scene-element builders.
 *
 * Element records use the exact `std.scene` record shape (all fields always
 * present, frozen, insertion-ordered) so baby.graphics output composes with
 * `std.scene` functions and Toolglass consumers. Scenes are
 * { kind: "scene", background, elements } mirroring std.scene.
 *
 * Also hosts the shared polygon scanline clipper used by the Ink/Press
 * hatching recipes. Clean-room MIT; browser + Node pure.
 */
import { DataBoundaryError } from "../../core/data.js";
import { SimonValue, TYPE_NUM, TYPE_TEXT, typeList, typeRecord } from "../../core/types.js";
import { assertHex, assertFinite, freezeRec } from "./color.js";

export const TYPE_PT = typeRecord({ x: TYPE_NUM, y: TYPE_NUM });
export const TYPE_SCENE_EL = typeRecord({
  shape: TYPE_TEXT,
  x: TYPE_NUM,
  y: TYPE_NUM,
  x1: TYPE_NUM,
  y1: TYPE_NUM,
  x2: TYPE_NUM,
  y2: TYPE_NUM,
  cx: TYPE_NUM,
  cy: TYPE_NUM,
  r: TYPE_NUM,
  width: TYPE_NUM,
  height: TYPE_NUM,
  strokeWidth: TYPE_NUM,
  size: TYPE_NUM,
  opacity: TYPE_NUM,
  fill: TYPE_TEXT,
  stroke: TYPE_TEXT,
  content: TYPE_TEXT,
  transform: TYPE_TEXT,
  points: typeList(TYPE_PT),
});
export const TYPE_SCENE = typeRecord({
  kind: TYPE_TEXT,
  background: TYPE_TEXT,
  elements: typeList(TYPE_SCENE_EL),
});

export const MAX_ELEMENTS = 500; // matches std.scene MAX_SCENE_ELEMENTS
export const MAX_POINTS = 256; // matches std.scene MAX_POINTS
export const MAX_HATCH_SCANS = 4096; // hard scanline cap before hatch loops (TerraBat blocker)
export interface HatchMeter {
  burnFuel?(amount?: number): void;
  alloc?(count?: number): void;
}

export interface Pt {
  readonly x: number;
  readonly y: number;
}

export function mkEl(fields: Record<string, unknown>): Record<string, unknown> {
  return freezeRec({
    shape: "circle",
    x: 0,
    y: 0,
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 0,
    cx: 0,
    cy: 0,
    r: 0,
    width: 0,
    height: 0,
    strokeWidth: 1.5,
    size: 14,
    opacity: 1,
    fill: "none",
    stroke: "none",
    content: "",
    transform: "",
    points: Object.freeze([]),
    ...fields,
  });
}

export function mkScene(background: string, elements: readonly unknown[]): SimonValue {
  // std.scene convention: background may be "none" (transparent overlay layers)
  return freezeRec({
    kind: "scene",
    background: background === "none" ? "none" : assertHex(background, "scene.background"),
    elements: Object.freeze(elements.slice()),
  }) as unknown as SimonValue;
}

export function assertElementCount(n: number, label: string): void {
  if (n > MAX_ELEMENTS) {
    throw new DataBoundaryError(
      "INVALID_ARGUMENT",
      `${label} would emit ${n} elements, above the ${MAX_ELEMENTS} scene cap; coarsen spacing or split into layers`,
    );
  }
}

export function ptsFrom(raw: unknown, label: string, min = 1, max = MAX_POINTS): Pt[] {
  if (!Array.isArray(raw) || raw.length < min || raw.length > max) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be a list of ${min}..${max} points`);
  }
  return raw.map((pRaw, i) => {
    const p = pRaw as { x: number; y: number };
    const x = assertFinite(p.x, `${label}[${i}].x`);
    const y = assertFinite(p.y, `${label}[${i}].y`);
    return { x, y };
  });
}

export function freezePts(pts: readonly Pt[]): SimonValue {
  return Object.freeze(pts.map((p) => freezeRec({ x: p.x, y: p.y })));
}

/**
 * Even-odd scanline clip of a polyline hatch against a simple polygon.
 * Returns the inside segments along one axis after rotation, back in world
 * space. Deterministic; O(lines * edges).
 */
export function hatchPolygon(
  poly: readonly Pt[],
  spacing: number,
  angleDeg: number,
  meter?: HatchMeter,
): Array<[Pt, Pt]> {
  if (typeof spacing !== "number" || !Number.isFinite(spacing) || spacing <= 0) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `hatchPolygon.spacing must be finite and > 0, got ${String(spacing)}`);
  }
  // Refuse degenerate zero-area/collinear polygons explicitly: they can never yield
  // even-odd hatch pairs and would otherwise scan until the line budget ends.
  let twiceArea = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
    twiceArea += a.x * b.y - b.x * a.y;
  }
  if (!Number.isFinite(twiceArea) || twiceArea === 0) {
    throw new DataBoundaryError("INVALID_ARGUMENT", "hatchPolygon.poly must be a non-degenerate polygon with nonzero area");
  }
  const rad = (-angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  // rotate polygon so hatch lines are horizontal in rotated space
  const rot = poly.map((p) => ({ x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos }));
  let minY = Infinity, maxY = -Infinity;
  for (const p of rot) {
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const spanY = maxY - minY;
  const rawLines = spanY / spacing;
  if (!Number.isFinite(spanY) || !Number.isFinite(rawLines) || rawLines < 0 || rawLines > MAX_HATCH_SCANS - 1) {
    throw new DataBoundaryError("SIZE_LIMIT", `hatchPolygon scanlines exceed the ${MAX_HATCH_SCANS} scan budget (extent ${String(spanY)}, spacing ${String(spacing)}); increase spacing or reduce region extent`);
  }
  const lines = Math.floor(rawLines) + 1;
  if (!Number.isSafeInteger(lines) || lines < 1 || lines > MAX_HATCH_SCANS) {
    throw new DataBoundaryError("SIZE_LIMIT", `hatchPolygon scanlines exceed the ${MAX_HATCH_SCANS} scan budget`);
  }
  // Proportionate work accounting through existing evaluator hooks when exposed.
  if (meter && typeof meter.burnFuel === "function") meter.burnFuel(Math.max(1, lines * Math.max(1, rot.length)));
  if (meter && typeof meter.alloc === "function") meter.alloc(2 + rot.length + Math.min(lines, MAX_ELEMENTS));
  const out: Array<[Pt, Pt]> = [];
  const back = (p: Pt): Pt => ({ x: p.x * cos + p.y * sin, y: -p.x * sin + p.y * cos });
  for (let i = 0; i < lines && out.length < MAX_ELEMENTS; i++) {
    const y = minY + i * spacing + spacing / 2;
    const xs: number[] = [];
    for (let e = 0; e < rot.length; e++) {
      const a = rot[e]!, b = rot[(e + 1) % rot.length]!;
      if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
        xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
      }
    }
    xs.sort((u, v) => u - v);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const seg: [Pt, Pt] = [back({ x: xs[k]!, y }), back({ x: xs[k + 1]!, y })];
      const len = Math.hypot(seg[1].x - seg[0].x, seg[1].y - seg[0].y);
      if (len > 1e-6) out.push(seg);
    }
  }
  return out;
}
