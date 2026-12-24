/*
 * Simon Baby Graphics — pure data-driven edits on named parts.
 *
 * GRAPHICS-004 §5: create, inspect, select and change individual named
 * elements without re-running a whole generator. Elements are addressed by
 * stable index (documented by SVG export as data-el), edits are ordinary
 * record transforms — no string surgery on SVG, no mutation of inputs, no
 * code-valued predicates. Bounded to the existing scene caps.
 *
 * Clean-room MIT; browser + Node pure.
 */
import { DataBoundaryError } from "../../core/data.js";
import { PureFnContract, SimonValue, TYPE_NUM, TYPE_TEXT, typeList, typeRecord } from "../../core/types.js";
import {
  MAX_ELEMENTS,
  MAX_POINTS,
  TYPE_SCENE,
  TYPE_SCENE_EL,
  mkEl,
} from "./element.js";
import { assertHex, assertFinite, freezeRec } from "./color.js";

const TYPE_SCENE_EL_REF = TYPE_SCENE_EL;

const EDITABLE_FIELDS = new Set([
  "shape", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r",
  "width", "height", "strokeWidth", "size", "opacity",
  "fill", "stroke", "content", "transform", "points",
]);

const SHAPES = new Set(["circle", "rect", "line", "polygon", "polyline", "text"]);

function assertSceneValue(raw: unknown, label: string): { kind: string; background: string; elements: readonly Record<string, unknown>[] } {
  const scene = raw as { kind: string; background: string; elements: unknown };
  if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be a graphic_scene`);
  }
  if (scene.elements.length > MAX_ELEMENTS) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} exceeds the ${MAX_ELEMENTS} element cap`);
  }
  return { kind: scene.kind, background: scene.background, elements: scene.elements as readonly Record<string, unknown>[] };
}

function assertIndex(sceneElements: readonly unknown[], raw: unknown, label: string): number {
  const n = assertFinite(raw, label);
  if (!Number.isInteger(n) || n < 0 || n >= sceneElements.length) {
    throw new DataBoundaryError(
      "INVALID_ARGUMENT",
      `${label} must be an integer index 0..${sceneElements.length - 1}, got ${n}`,
    );
  }
  return n;
}

function assertPatch(raw: unknown, label: string): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be a record of element field overrides`);
  }
  const patch = raw as Record<string, unknown>;
  for (const key of Object.keys(patch)) {
    if (!EDITABLE_FIELDS.has(key)) {
      throw new DataBoundaryError("INVALID_ARGUMENT", `${label}.${key} is not an editable scene-element field`);
    }
  }
  return patch;
}

/** Validate a complete element record (defaults filled by mkEl), bounded. */
function assertValidElement(fields: Record<string, unknown>, label: string): Record<string, unknown> {
  if (!SHAPES.has(String(fields.shape))) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label}.shape '${fields.shape}' is not a scene shape`);
  }
  for (const key of ["x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "width", "height", "strokeWidth", "size", "opacity"] as const) {
    assertFinite(fields[key], `${label}.${key}`);
  }
  if ((fields.opacity as number) < 0 || (fields.opacity as number) > 1) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label}.opacity must be in [0,1]`);
  }
  if ((fields.shape as string) !== "text" && typeof fields.content === "string" && fields.content.length > 0) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label}.content is only meaningful for text elements`);
  }
  // "none" is the legitimate transparent default for paint fields
  if (fields.fill !== "none") assertHex(fields.fill as string, `${label}.fill`);
  if (fields.stroke !== "none") assertHex(fields.stroke as string, `${label}.stroke`);
  const points = fields.points as unknown;
  if (Array.isArray(points)) {
    if (points.length > MAX_POINTS) {
      throw new DataBoundaryError("INVALID_ARGUMENT", `${label}.points exceeds the ${MAX_POINTS} point cap`);
    }
    for (let i = 0; i < points.length; i++) {
      const p = points[i] as { x?: unknown; y?: unknown };
      assertFinite(p?.x, `${label}.points[${i}].x`);
      assertFinite(p?.y, `${label}.points[${i}].y`);
    }
  }
  return mkEl(fields as Record<string, unknown>);
}

/**
 * Selection criteria: plain data — no code-valued predicates cross this
 * boundary. All fields optional; an absent field imposes no constraint.
 */
export const TYPE_SELECT_CRITERIA = typeRecord({
  shape: typeList(TYPE_TEXT),
  fill: TYPE_TEXT,
  stroke: TYPE_TEXT,
  contentIncludes: TYPE_TEXT,
  minOpacity: TYPE_NUM,
  maxOpacity: TYPE_NUM,
  withinX: typeRecord({ from: TYPE_NUM, to: TYPE_NUM }),
  withinY: typeRecord({ from: TYPE_NUM, to: TYPE_NUM }),
});

/** Open record: keys are editable scene-element field names. */
export const TYPE_ELEMENT_PATCH = typeRecord({});

function focalPoint(el: Record<string, unknown>, axis: "x" | "y"): number {
  if (el.shape === "line") {
    return axis === "x" ? Math.max(Number(el.x1), Number(el.x2)) : Math.max(Number(el.y1), Number(el.y2));
  }
  if (el.shape === "circle") return Number(axis === "x" ? el.cx : el.cy);
  if (el.shape === "text" || el.shape === "rect") {
    const w = el.shape === "text" ? String(el.content).length * Number(el.size) * 0.55 : Number(el.width);
    const h = el.shape === "text" ? Number(el.size) : Number(el.height);
    return Number(axis === "x" ? el.x : el.y) + (axis === "x" ? w : h) / 2;
  }
  // polygon/polyline: centroid of declared points
  const pts = (el.points as readonly { x: number; y: number }[]) ?? [];
  if (pts.length === 0) return Number(el[axis === "x" ? "x" : "y"]);
  const sum = pts.reduce((acc, p) => acc + Number(axis === "x" ? p.x : p.y), 0);
  return sum / pts.length;
}

function matchesCriteria(el: Record<string, unknown>, c: Record<string, unknown>): boolean {
  if (Array.isArray(c.shape) && c.shape.length > 0 && !c.shape.map(String).includes(String(el.shape))) return false;
  if (typeof c.fill === "string" && c.fill !== "any" && String(el.fill) !== c.fill) return false;
  if (typeof c.stroke === "string" && c.stroke !== "any" && String(el.stroke) !== c.stroke) return false;
  if (typeof c.contentIncludes === "string" && c.contentIncludes.length > 0
    && !String(el.content).includes(c.contentIncludes)) return false;
  const op = Number(el.opacity);
  if (typeof c.minOpacity === "number" && op < c.minOpacity) return false;
  if (typeof c.maxOpacity === "number" && op > c.maxOpacity) return false;
  if (c.withinX && typeof c.withinX === "object") {
    const w = c.withinX as { from?: unknown; to?: unknown };
    const from = typeof w.from === "number" ? w.from : -Infinity;
    const to = typeof w.to === "number" ? w.to : Infinity;
    if (focalPoint(el, "x") < from || focalPoint(el, "x") > to) return false;
  }
  if (c.withinY && typeof c.withinY === "object") {
    const w = c.withinY as { from?: unknown; to?: unknown };
    const from = typeof w.from === "number" ? w.from : -Infinity;
    const to = typeof w.to === "number" ? w.to : Infinity;
    if (focalPoint(el, "y") < from || focalPoint(el, "y") > to) return false;
  }
  return true;
}

function sceneFrom(scene: SceneRaw, elements: readonly Record<string, unknown>[]): SimonValue {
  return freezeRec({ kind: "scene", background: scene.background, elements: Object.freeze(elements.slice()) }) as unknown as SimonValue;
}

interface SceneRaw {
  kind: string;
  background: string;
  elements: readonly Record<string, unknown>[];
}

export const EDIT_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.get_element",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "index", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE_EL_REF,
    summary:
      "Return one scene element copied by stable index (the same order SVG export stamps data-el) for inspection before a targeted edit",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = assertSceneValue(args[0], "gfx.get_element.scene");
      const i = assertIndex(scene.elements, args[1], "gfx.get_element.index");
      return freezeRec({ ...scene.elements[i]! }) as unknown as SimonValue;
    },
  },
  {
    name: "gfx.edit_element",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "index", type: TYPE_NUM },
      { name: "patch", type: TYPE_ELEMENT_PATCH },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Replace named element fields by index in a copied scene: targeted art edit without regenerating the plate; fails closed on unknown fields, shape changes or invalid values",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = assertSceneValue(args[0], "gfx.edit_element.scene");
      const i = assertIndex(scene.elements, args[1], "gfx.edit_element.index");
      const patch = assertPatch(args[2], "gfx.edit_element.patch");
      const original = scene.elements[i]!;
      if (typeof patch.shape === "string" && patch.shape !== original.shape) {
        throw new DataBoundaryError(
          "INVALID_ARGUMENT",
          `gfx.edit_element cannot change an element's shape (${String(original.shape)} -> ${String(patch.shape)}); remove and insert instead`,
        );
      }
      const updated = assertValidElement({ ...original, ...patch }, `gfx.edit_element.elements[${i}]`);
      const elements = scene.elements.slice();
      elements[i] = updated;
      return sceneFrom(scene, elements);
    },
  },
  {
    name: "gfx.remove_element",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "index", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Remove one element by index in a copied scene; later indices keep their relative order, so re-select after removal",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = assertSceneValue(args[0], "gfx.remove_element.scene");
      const i = assertIndex(scene.elements, args[1], "gfx.remove_element.index");
      const elements = scene.elements.slice();
      elements.splice(i, 1);
      return sceneFrom(scene, elements);
    },
  },
  {
    name: "gfx.insert_element",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "index", type: TYPE_NUM },
      { name: "element", type: TYPE_ELEMENT_PATCH },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Insert one element at an insertion point in a copied scene; missing fields take the documented element defaults (strokeWidth 1.5, size 14, opacity 1)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = assertSceneValue(args[0], "gfx.insert_element.scene");
      const iRaw = assertFinite(args[1], "gfx.insert_element.index");
      if (!Number.isInteger(iRaw) || iRaw < 0 || iRaw > scene.elements.length) {
        throw new DataBoundaryError(
          "INVALID_ARGUMENT",
          `gfx.insert_element.index must be an insertion point 0..${scene.elements.length}, got ${iRaw}`,
        );
      }
      const element = assertValidElement(args[2] as Record<string, unknown>, "gfx.insert_element.element");
      const elements = scene.elements.slice();
      elements.splice(iRaw, 0, element);
      if (elements.length > MAX_ELEMENTS) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.insert_element would exceed the ${MAX_ELEMENTS} element cap`);
      }
      return sceneFrom(scene, elements);
    },
  },
  {
    name: "gfx.select_elements",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "criteria", type: TYPE_SELECT_CRITERIA },
    ],
    returnType: typeList(TYPE_NUM),
    summary:
      "Indices of elements matching plain-data criteria (shape list, fill/stroke hex, content substring, opacity bounds, axis windows); missing criteria impose no constraint",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = assertSceneValue(args[0], "gfx.select_elements.scene");
      if (args[1] !== undefined && args[1] !== null && (typeof args[1] !== "object" || Array.isArray(args[1]))) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.select_elements.criteria must be a criteria record");
      }
      const c = (args[1] ?? {}) as Record<string, unknown>;
      if (Array.isArray(c.shape)) {
        for (const s of c.shape as unknown[]) {
          if (!SHAPES.has(String(s))) {
            throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.select_elements.criteria.shape '${String(s)}' is not a scene shape`);
          }
        }
      }
      const out = scene.elements
        .map((el, i) => (matchesCriteria(el, c) ? i : -1))
        .filter((i) => i >= 0);
      return Object.freeze(out) as unknown as SimonValue;
    },
  },
]);
