import { DataBoundaryError } from "../core/data.js";
import { PureLibrary, SimonValue, TYPE_NUM, TYPE_TEXT, typeList, typeRecord } from "../core/types.js";

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MAX_SCENE_ELEMENTS = 500;
const MAX_POINTS = 256;
const MAX_TEXT = 64;

const TYPE_PT = typeRecord({ x: TYPE_NUM, y: TYPE_NUM });
const TYPE_SCENE_EL = typeRecord({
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

const TYPE_SCENE = typeRecord({
  kind: TYPE_TEXT,
  background: TYPE_TEXT,
  elements: typeList(TYPE_SCENE_EL),
});

function freezeRec<T extends Record<string, unknown>>(obj: T): T {
  return Object.freeze(Object.assign(Object.create(null), obj));
}

function assertFinite(v: number, label: string): number {
  if (!Number.isFinite(v) || Math.abs(v) > 100000) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be finite within [-100000, 100000], got ${v}`);
  }
  return v === 0 ? 0 : v;
}

function assertColor(c: string, label: string): string {
  if (c === "none" || HEX_COLOR_RE.test(c)) return c;
  throw new DataBoundaryError("INVALID_HEX_COLOR", `${label} must be #rrggbb or 'none', got '${c}'`);
}

function mkBaseEl(fields: Record<string, unknown>) {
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

function checkPoints(ptsRaw: readonly { readonly x: number; readonly y: number }[], label: string) {
  if (ptsRaw.length < 2 || ptsRaw.length > MAX_POINTS) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} requires 2..${MAX_POINTS} points, got ${ptsRaw.length}`);
  }
  return Object.freeze(
    ptsRaw.map((p) => freezeRec({ x: assertFinite(p.x, `${label}.x`), y: assertFinite(p.y, `${label}.y`) }))
  );
}

export const STD_SCENE: PureLibrary = {
  id: "std.scene",
  version: "1",
  functions: [
    {
      name: "scene.empty",
      library: "std.scene",
      version: "1",
      params: [{ name: "background", type: TYPE_TEXT }],
      returnType: TYPE_SCENE,
      summary: "Create an empty tagged scene with #rrggbb background",
      impl: ([bg], ctx) => {
        ctx.alloc(1);
        const background = assertColor(bg as string, "background");
        if (background === "none") {
          throw new DataBoundaryError("INVALID_HEX_COLOR", "Scene background must be #rrggbb");
        }
        return freezeRec({ kind: "scene", background, elements: Object.freeze([]) }) as unknown as SimonValue;
      },
    },
    {
      name: "scene.circle",
      library: "std.scene",
      version: "1",
      params: [
        { name: "cx", type: TYPE_NUM },
        { name: "cy", type: TYPE_NUM },
        { name: "r", type: TYPE_NUM },
        { name: "fill", type: TYPE_TEXT },
        { name: "stroke", type: TYPE_TEXT },
      ],
      returnType: TYPE_SCENE_EL,
      summary: "Construct a circle element",
      impl: ([cx, cy, r, fill, stroke], ctx) => {
        ctx.alloc(1);
        const rv = assertFinite(r as number, "r");
        if (rv < 0) throw new DataBoundaryError("INVALID_ARGUMENT", "Circle radius must be >= 0");
        return mkBaseEl({
          shape: "circle",
          cx: assertFinite(cx as number, "cx"),
          cy: assertFinite(cy as number, "cy"),
          r: rv,
          fill: assertColor(fill as string, "fill"),
          stroke: assertColor(stroke as string, "stroke"),
        }) as unknown as SimonValue;
      },
    },
    {
      name: "scene.rect",
      library: "std.scene",
      version: "1",
      params: [
        { name: "x", type: TYPE_NUM },
        { name: "y", type: TYPE_NUM },
        { name: "width", type: TYPE_NUM },
        { name: "height", type: TYPE_NUM },
        { name: "fill", type: TYPE_TEXT },
        { name: "stroke", type: TYPE_TEXT },
      ],
      returnType: TYPE_SCENE_EL,
      summary: "Construct a rectangle element",
      impl: ([x, y, w, h, fill, stroke], ctx) => {
        ctx.alloc(1);
        const wv = assertFinite(w as number, "width");
        const hv = assertFinite(h as number, "height");
        if (wv < 0 || hv < 0) throw new DataBoundaryError("INVALID_ARGUMENT", "Rectangle width and height must be >= 0");
        return mkBaseEl({
          shape: "rect",
          x: assertFinite(x as number, "x"),
          y: assertFinite(y as number, "y"),
          width: wv,
          height: hv,
          fill: assertColor(fill as string, "fill"),
          stroke: assertColor(stroke as string, "stroke"),
        }) as unknown as SimonValue;
      },
    },
    {
      name: "scene.line",
      library: "std.scene",
      version: "1",
      params: [
        { name: "x1", type: TYPE_NUM },
        { name: "y1", type: TYPE_NUM },
        { name: "x2", type: TYPE_NUM },
        { name: "y2", type: TYPE_NUM },
        { name: "stroke", type: TYPE_TEXT },
        { name: "stroke_width", type: TYPE_NUM },
      ],
      returnType: TYPE_SCENE_EL,
      summary: "Construct a line segment element",
      impl: ([x1, y1, x2, y2, stroke, sw], ctx) => {
        ctx.alloc(1);
        const swv = assertFinite(sw as number, "stroke_width");
        if (swv < 0) throw new DataBoundaryError("INVALID_ARGUMENT", "stroke_width must be >= 0");
        return mkBaseEl({
          shape: "line",
          x1: assertFinite(x1 as number, "x1"),
          y1: assertFinite(y1 as number, "y1"),
          x2: assertFinite(x2 as number, "x2"),
          y2: assertFinite(y2 as number, "y2"),
          stroke: assertColor(stroke as string, "stroke"),
          strokeWidth: swv,
        }) as unknown as SimonValue;
      },
    },
    {
      name: "scene.polygon",
      library: "std.scene",
      version: "1",
      params: [
        { name: "points", type: typeList(TYPE_PT) },
        { name: "fill", type: TYPE_TEXT },
        { name: "stroke", type: TYPE_TEXT },
      ],
      returnType: TYPE_SCENE_EL,
      summary: "Construct a closed polygon element from points",
      impl: ([pts, fill, stroke], ctx) => {
        ctx.alloc(1);
        const checkedPts = checkPoints(pts as readonly { x: number; y: number }[], "polygon.points");
        ctx.burnFuel(checkedPts.length);
        return mkBaseEl({
          shape: "polygon",
          points: checkedPts,
          fill: assertColor(fill as string, "fill"),
          stroke: assertColor(stroke as string, "stroke"),
        }) as unknown as SimonValue;
      },
    },
    {
      name: "scene.polyline",
      library: "std.scene",
      version: "1",
      params: [
        { name: "points", type: typeList(TYPE_PT) },
        { name: "stroke", type: TYPE_TEXT },
        { name: "stroke_width", type: TYPE_NUM },
      ],
      returnType: TYPE_SCENE_EL,
      summary: "Construct an open polyline element from points",
      impl: ([pts, stroke, sw], ctx) => {
        ctx.alloc(1);
        const checkedPts = checkPoints(pts as readonly { x: number; y: number }[], "polyline.points");
        ctx.burnFuel(checkedPts.length);
        const swv = assertFinite(sw as number, "stroke_width");
        if (swv < 0) throw new DataBoundaryError("INVALID_ARGUMENT", "stroke_width must be >= 0");
        return mkBaseEl({
          shape: "polyline",
          points: checkedPts,
          stroke: assertColor(stroke as string, "stroke"),
          strokeWidth: swv,
        }) as unknown as SimonValue;
      },
    },
    {
      name: "scene.text",
      library: "std.scene",
      version: "1",
      params: [
        { name: "x", type: TYPE_NUM },
        { name: "y", type: TYPE_NUM },
        { name: "content", type: TYPE_TEXT },
        { name: "fill", type: TYPE_TEXT },
        { name: "size", type: TYPE_NUM },
      ],
      returnType: TYPE_SCENE_EL,
      summary: "Construct a bounded text element (max 64 chars)",
      impl: ([x, y, content, fill, size], ctx) => {
        ctx.alloc(1);
        const txt = content as string;
        if (txt.length > MAX_TEXT) {
          throw new DataBoundaryError("STRING_TOO_LONG", `scene.text content exceeds ${MAX_TEXT} chars`);
        }
        const sz = assertFinite(size as number, "size");
        if (sz <= 0) throw new DataBoundaryError("INVALID_ARGUMENT", "Text size must be > 0");
        return mkBaseEl({
          shape: "text",
          x: assertFinite(x as number, "x"),
          y: assertFinite(y as number, "y"),
          content: txt,
          fill: assertColor(fill as string, "fill"),
          size: sz,
        }) as unknown as SimonValue;
      },
    },
    {
      name: "scene.style",
      library: "std.scene",
      version: "1",
      params: [
        { name: "el", type: TYPE_SCENE_EL },
        { name: "fill", type: TYPE_TEXT },
        { name: "stroke", type: TYPE_TEXT },
        { name: "opacity", type: TYPE_NUM },
        { name: "stroke_width", type: TYPE_NUM },
      ],
      returnType: TYPE_SCENE_EL,
      summary: "Return element with updated fill, stroke, opacity [0..1], and strokeWidth",
      impl: ([elRaw, fill, stroke, opacity, sw], ctx) => {
        ctx.alloc(1);
        const el = elRaw as Record<string, unknown>;
        const op = assertFinite(opacity as number, "opacity");
        if (op < 0 || op > 1) throw new DataBoundaryError("INVALID_ARGUMENT", "opacity must be in [0, 1]");
        const swv = assertFinite(sw as number, "stroke_width");
        if (swv < 0) throw new DataBoundaryError("INVALID_ARGUMENT", "stroke_width must be >= 0");
        return freezeRec({
          ...el,
          fill: assertColor(fill as string, "fill"),
          stroke: assertColor(stroke as string, "stroke"),
          opacity: op,
          strokeWidth: swv,
        }) as unknown as SimonValue;
      },
    },
    {
      name: "scene.translate",
      library: "std.scene",
      version: "1",
      params: [{ name: "el", type: TYPE_SCENE_EL }, { name: "dx", type: TYPE_NUM }, { name: "dy", type: TYPE_NUM }],
      returnType: TYPE_SCENE_EL,
      summary: "Append translate(dx, dy) transform to element",
      impl: ([elRaw, dx, dy], ctx) => {
        ctx.alloc(1);
        const el = elRaw as Record<string, unknown>;
        const t = `translate(${assertFinite(dx as number, "dx").toFixed(2)}, ${assertFinite(dy as number, "dy").toFixed(2)})`;
        const prev = typeof el.transform === "string" && el.transform ? `${el.transform} ` : "";
        return freezeRec({ ...el, transform: `${prev}${t}` }) as unknown as SimonValue;
      },
    },
    {
      name: "scene.rotate",
      library: "std.scene",
      version: "1",
      params: [{ name: "el", type: TYPE_SCENE_EL }, { name: "deg", type: TYPE_NUM }],
      returnType: TYPE_SCENE_EL,
      summary: "Append rotate(deg) transform to element",
      impl: ([elRaw, deg], ctx) => {
        ctx.alloc(1);
        const el = elRaw as Record<string, unknown>;
        const t = `rotate(${assertFinite(deg as number, "deg").toFixed(2)})`;
        const prev = typeof el.transform === "string" && el.transform ? `${el.transform} ` : "";
        return freezeRec({ ...el, transform: `${prev}${t}` }) as unknown as SimonValue;
      },
    },
    {
      name: "scene.scale",
      library: "std.scene",
      version: "1",
      params: [{ name: "el", type: TYPE_SCENE_EL }, { name: "sx", type: TYPE_NUM }, { name: "sy", type: TYPE_NUM }],
      returnType: TYPE_SCENE_EL,
      summary: "Append scale(sx, sy) transform to element",
      impl: ([elRaw, sx, sy], ctx) => {
        ctx.alloc(1);
        const el = elRaw as Record<string, unknown>;
        const t = `scale(${assertFinite(sx as number, "sx").toFixed(2)}, ${assertFinite(sy as number, "sy").toFixed(2)})`;
        const prev = typeof el.transform === "string" && el.transform ? `${el.transform} ` : "";
        return freezeRec({ ...el, transform: `${prev}${t}` }) as unknown as SimonValue;
      },
    },
    {
      name: "scene.add",
      library: "std.scene",
      version: "1",
      params: [{ name: "sc", type: TYPE_SCENE }, { name: "el", type: TYPE_SCENE_EL }],
      returnType: TYPE_SCENE,
      summary: "Append element to scene (bounded to max 500 elements)",
      impl: ([scRaw, elRaw], ctx) => {
        const sc = scRaw as { kind: string; background: string; elements: readonly unknown[] };
        if (sc.elements.length >= MAX_SCENE_ELEMENTS) {
          throw new DataBoundaryError("SCENE_ELEMENT_LIMIT", `Scene exceeds ${MAX_SCENE_ELEMENTS} elements`);
        }
        ctx.alloc(1);
        ctx.burnFuel(1);
        return freezeRec({
          kind: "scene",
          background: assertColor(sc.background, "background"),
          elements: Object.freeze([...sc.elements, elRaw]),
        }) as unknown as SimonValue;
      },
    },
    {
      name: "scene.replace",
      library: "std.scene",
      version: "1",
      params: [{ name: "sc", type: TYPE_SCENE }, { name: "index", type: TYPE_NUM }, { name: "el", type: TYPE_SCENE_EL }],
      returnType: TYPE_SCENE,
      summary: "Replace element at integer index in scene",
      impl: ([scRaw, idxRaw, elRaw], ctx) => {
        const sc = scRaw as { kind: string; background: string; elements: readonly unknown[] };
        const idx = idxRaw as number;
        if (!Number.isSafeInteger(idx) || idx < 0 || idx >= sc.elements.length) {
          throw new DataBoundaryError("INDEX_OUT_OF_BOUNDS", `scene.replace index ${idx} out of bounds [0, ${sc.elements.length})`);
        }
        ctx.alloc(1);
        ctx.burnFuel(Math.max(1, sc.elements.length));
        const next = sc.elements.slice();
        next[idx] = elRaw;
        return freezeRec({
          kind: "scene",
          background: assertColor(sc.background, "background"),
          elements: Object.freeze(next),
        }) as unknown as SimonValue;
      },
    },
    {
      name: "scene.clear",
      library: "std.scene",
      version: "1",
      params: [{ name: "sc", type: TYPE_SCENE }],
      returnType: TYPE_SCENE,
      summary: "Remove all elements from scene while preserving background",
      impl: ([scRaw], ctx) => {
        ctx.alloc(1);
        const sc = scRaw as { background: string };
        return freezeRec({
          kind: "scene",
          background: assertColor(sc.background, "background"),
          elements: Object.freeze([]),
        }) as unknown as SimonValue;
      },
    },
    {
      name: "scene.compose",
      library: "std.scene",
      version: "1",
      params: [{ name: "base", type: TYPE_SCENE }, { name: "overlay", type: TYPE_SCENE }],
      returnType: TYPE_SCENE,
      summary: "Compose two scenes by appending overlay elements onto base",
      impl: ([aRaw, bRaw], ctx) => {
        const a = aRaw as { background: string; elements: readonly unknown[] };
        const b = bRaw as { elements: readonly unknown[] };
        const total = a.elements.length + b.elements.length;
        if (total > MAX_SCENE_ELEMENTS) {
          throw new DataBoundaryError("SCENE_ELEMENT_LIMIT", `Composed scene (${total}) exceeds ${MAX_SCENE_ELEMENTS} elements`);
        }
        ctx.alloc(1);
        ctx.burnFuel(Math.max(1, total));
        return freezeRec({
          kind: "scene",
          background: assertColor(a.background, "background"),
          elements: Object.freeze([...a.elements, ...b.elements]),
        }) as unknown as SimonValue;
      },
    },
  ],
};
