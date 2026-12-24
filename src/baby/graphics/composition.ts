/*
 * Simon Baby Graphics — bounded SVG composition and animated studies.
 *
 * The editable scene remains the source of truth. These functions add the
 * missing presentation layer: named transparent scene layers with affine
 * placement, group opacity, contact sheets and a script-free SVG showreel.
 * Sound supplies musical folds; Connect owns transport. This module owns
 * neither a clock nor a renderer, only deterministic SVG structure.
 *
 * Clean-room MIT; browser + Node pure. No runtime dependencies.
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
import { TYPE_MAT2D } from "./animation.js";
import { assertFinite, assertHex, freezeRec } from "./color.js";
import { MAX_ELEMENTS, TYPE_SCENE } from "./element.js";
import { SceneRec, esc, fmt, sceneBody, wrapSvg } from "./svg.js";

export const MAX_COMPOSITE_LAYERS = 24;
export const MAX_COMPOSITE_SCENES = 64;
export const MAX_COMPOSITE_CHARS = 400000;
const MAX_COMPOSITE_ELEMENTS = 2000;

export const TYPE_COMPOSITE_LAYER = typeRecord({
  name: TYPE_TEXT,
  scene: TYPE_SCENE,
  opacity: TYPE_NUM,
  matrix: TYPE_MAT2D,
});

const BLEND_MODES = new Set([
  "normal", "multiply", "screen", "darken", "lighten",
  "overlay", "soft-light", "hard-light", "difference", "exclusion",
]);

function bounded(value: unknown, label: string, min: number, max: number): number {
  const n = assertFinite(value, label);
  if (n < min || n > max) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be in [${min},${max}], got ${n}`);
  }
  return n;
}

function intBounded(value: unknown, label: string, min: number, max: number): number {
  const n = bounded(value, label, min, max);
  if (!Number.isInteger(n)) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be an integer, got ${n}`);
  }
  return n;
}

function dimension(value: unknown, label: string, max = 10000): number {
  return bounded(value, label, 1, max);
}

function background(value: unknown, label: string): string {
  if (value === "none") return "none";
  return assertHex(value, label);
}

function layerName(value: unknown, label: string): string {
  if (typeof value !== "string" || !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(value)) {
    throw new DataBoundaryError(
      "INVALID_ARGUMENT",
      `${label} must be a stable SVG-safe name (letter, then letters/digits/_/-; <=64 chars)`,
    );
  }
  return value;
}

function matrix(raw: unknown, label: string): { a: number; b: number; c: number; d: number; tx: number; ty: number } {
  const m = raw as { a: number; b: number; c: number; d: number; tx: number; ty: number };
  for (const key of ["a", "b", "c", "d", "tx", "ty"] as const) {
    bounded(m[key], `${label}.${key}`, -100000, 100000);
  }
  return { a: m.a, b: m.b, c: m.c, d: m.d, tx: m.tx, ty: m.ty };
}

function matrixText(m: { a: number; b: number; c: number; d: number; tx: number; ty: number }): string {
  return `matrix(${fmt(m.a)} ${fmt(m.b)} ${fmt(m.c)} ${fmt(m.d)} ${fmt(m.tx)} ${fmt(m.ty)})`;
}

function assertScene(raw: unknown, label: string): SceneRec {
  const scene = raw as SceneRec;
  if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be a graphic_scene`);
  }
  if (scene.elements.length > MAX_ELEMENTS) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} exceeds ${MAX_ELEMENTS} elements`);
  }
  return scene;
}

function assertSceneList(raw: unknown, label: string, max: number): SceneRec[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > max) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must contain 1..${max} scenes`);
  }
  return raw.map((scene, i) => assertScene(scene, `${label}[${i}]`));
}

function assertTotalElements(scenes: readonly SceneRec[], label: string): void {
  let total = 0;
  for (const scene of scenes) total += scene.elements.length;
  if (total > MAX_COMPOSITE_ELEMENTS) {
    throw new DataBoundaryError(
      "INVALID_ARGUMENT",
      `${label} would compose ${total} elements; the SVG composition cap is ${MAX_COMPOSITE_ELEMENTS}`,
    );
  }
}

function svgRoot(width: number, height: number, bg: string, body: string[]): string {
  const lines: string[] = [];
  if (bg !== "none") {
    lines.push(`<rect data-background="true" x="0" y="0" width="${fmt(width)}" height="${fmt(height)}" fill="${bg}"/>`);
  }
  lines.push(...body);
  return wrapSvg(width, height, lines, MAX_COMPOSITE_CHARS);
}

function time(value: number): string {
  return (Math.round(value * 1_000_000) / 1_000_000).toFixed(6);
}

/** Multiply a scene's element opacities without changing its editable geometry. */
export function sceneOpacity(scene: SceneRec, factor: number): SimonValue {
  const elements = scene.elements.map((el) => freezeRec({
    ...el,
    opacity: Math.max(0, Math.min(1, (el.opacity as number) * factor)),
  }));
  return freezeRec({ kind: "scene", background: scene.background, elements: Object.freeze(elements) }) as unknown as SimonValue;
}

interface CompositeLayerRec {
  name: string;
  scene: SceneRec;
  opacity: number;
  matrix: { a: number; b: number; c: number; d: number; tx: number; ty: number };
}

function compositeLayer(raw: unknown, label: string): CompositeLayerRec {
  const layer = raw as { name: unknown; scene: unknown; opacity: unknown; matrix: unknown };
  return {
    name: layerName(layer.name, `${label}.name`),
    scene: assertScene(layer.scene, `${label}.scene`),
    opacity: bounded(layer.opacity, `${label}.opacity`, 0, 1),
    matrix: matrix(layer.matrix, `${label}.matrix`),
  };
}

function compositeBody(layers: readonly CompositeLayerRec[]): string[] {
  const body: string[] = [];
  for (const layer of layers) {
    body.push(
      `<g id="layer-${esc(layer.name)}" data-layer="${esc(layer.name)}" opacity="${fmt(layer.opacity)}" transform="${matrixText(layer.matrix)}">`,
    );
    for (const line of sceneBody(layer.scene, 0, 0, false)) body.push("  " + line);
    body.push("</g>");
  }
  return body;
}

function stampBody(
  path: ReadonlyArray<{ x: number; y: number }>,
  stamp: SceneRec,
  step: number,
  scale: number,
  rotate: boolean,
): { body: string[]; count: number } {
  const indices: number[] = [];
  for (let i = 0; i < path.length; i += step) indices.push(i);
  if (indices[indices.length - 1] !== path.length - 1) indices.push(path.length - 1);
  if (indices.length > MAX_COMPOSITE_SCENES) {
    throw new DataBoundaryError(
      "INVALID_ARGUMENT",
      `gfx.svg_stamp would emit ${indices.length} stamps; cap is ${MAX_COMPOSITE_SCENES}`,
    );
  }
  if (indices.length * stamp.elements.length > MAX_COMPOSITE_ELEMENTS) {
    throw new DataBoundaryError(
      "INVALID_ARGUMENT",
      `gfx.svg_stamp would emit ${indices.length * stamp.elements.length} elements; cap is ${MAX_COMPOSITE_ELEMENTS}`,
    );
  }
  const body: string[] = [];
  indices.forEach((pointIndex, stampIndex) => {
    const p = path[pointIndex]!;
    const before = path[Math.max(0, pointIndex - 1)]!;
    const after = path[Math.min(path.length - 1, pointIndex + 1)]!;
    const angle = rotate ? Math.atan2(after.y - before.y, after.x - before.x) * 180 / Math.PI : 0;
    body.push(
      `<g data-stamp="${stampIndex}" data-path-index="${pointIndex}" transform="translate(${fmt(p.x)} ${fmt(p.y)}) rotate(${fmt(angle)}) scale(${fmt(scale)})">`,
    );
    for (const line of sceneBody(stamp, 0, 0, false)) body.push("  " + line);
    body.push("</g>");
  });
  return { body, count: indices.length };
}

export const COMPOSITION_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.scene_opacity",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "factor", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Multiply every element opacity in an editable scene by a bounded factor; geometry and paint order are preserved",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = assertScene(args[0], "gfx.scene_opacity.scene");
      return sceneOpacity(scene, bounded(args[1], "gfx.scene_opacity.factor", 0, 1));
    },
  },
  {
    name: "gfx.svg_composite",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "width", type: TYPE_NUM },
      { name: "height", type: TYPE_NUM },
      { name: "background", type: TYPE_TEXT },
      { name: "layers", type: typeList(TYPE_COMPOSITE_LAYER) },
    ],
    returnType: TYPE_TEXT,
    summary:
      "Compose named editable scenes as SVG groups with opacity and affine placement; transparent layers, deterministic output, <=24 layers and <=2000 elements",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const width = dimension(args[0], "gfx.svg_composite.width");
      const height = dimension(args[1], "gfx.svg_composite.height");
      const bg = background(args[2], "gfx.svg_composite.background");
      if (!Array.isArray(args[3]) || args[3].length === 0 || args[3].length > MAX_COMPOSITE_LAYERS) {
        throw new DataBoundaryError(
          "INVALID_ARGUMENT",
          `gfx.svg_composite.layers must contain 1..${MAX_COMPOSITE_LAYERS} layers`,
        );
      }
      const layers = args[3].map((raw, i) => compositeLayer(raw, `gfx.svg_composite.layers[${i}]`));
      assertTotalElements(layers.map((layer) => layer.scene), "gfx.svg_composite.layers");
      return svgRoot(width, height, bg, compositeBody(layers));
    },
  },
  {
    name: "gfx.svg_stamp",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "width", type: TYPE_NUM },
      { name: "height", type: TYPE_NUM },
      { name: "background", type: TYPE_TEXT },
      { name: "path", type: typeList(typeRecord({ x: TYPE_NUM, y: TYPE_NUM })) },
      { name: "stamp", type: TYPE_SCENE },
      { name: "step", type: TYPE_NUM },
      { name: "scale", type: TYPE_NUM },
      { name: "rotate", type: TYPE_BOOL },
    ],
    returnType: TYPE_TEXT,
    summary:
      "Place an editable stamp scene along a polyline as SVG groups; tangent alignment is explicit, placement deterministic and bounded",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const width = dimension(args[0], "gfx.svg_stamp.width");
      const height = dimension(args[1], "gfx.svg_stamp.height");
      const bg = background(args[2], "gfx.svg_stamp.background");
      if (!Array.isArray(args[3]) || args[3].length < 2 || args[3].length > 128) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.svg_stamp.path must contain 2..128 points");
      }
      const path = args[3].map((raw, i) => {
        const p = raw as { x: number; y: number };
        return {
          x: bounded(p.x, `gfx.svg_stamp.path[${i}].x`, -100000, 100000),
          y: bounded(p.y, `gfx.svg_stamp.path[${i}].y`, -100000, 100000),
        };
      });
      const stamp = assertScene(args[4], "gfx.svg_stamp.stamp");
      const step = intBounded(args[5], "gfx.svg_stamp.step", 1, 64);
      const scale = bounded(args[6], "gfx.svg_stamp.scale", 0.001, 100);
      if (typeof args[7] !== "boolean") {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.svg_stamp.rotate must be bool");
      }
      const stamped = stampBody(path, stamp, step, scale, args[7]);
      return svgRoot(width, height, bg, stamped.body);
    },
  },
  {
    name: "gfx.svg_contact_sheet",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scenes", type: typeList(TYPE_SCENE) },
      { name: "sceneWidth", type: TYPE_NUM },
      { name: "sceneHeight", type: TYPE_NUM },
      { name: "thumbWidth", type: TYPE_NUM },
      { name: "thumbHeight", type: TYPE_NUM },
      { name: "columns", type: TYPE_NUM },
      { name: "gap", type: TYPE_NUM },
      { name: "background", type: TYPE_TEXT },
    ],
    returnType: TYPE_TEXT,
    summary:
      "Lay out up to 64 editable scenes as a deterministic numbered SVG contact sheet for render inspection and review",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scenes = assertSceneList(args[0], "gfx.svg_contact_sheet.scenes", MAX_COMPOSITE_SCENES);
      const sceneWidth = dimension(args[1], "gfx.svg_contact_sheet.sceneWidth");
      const sceneHeight = dimension(args[2], "gfx.svg_contact_sheet.sceneHeight");
      const thumbWidth = dimension(args[3], "gfx.svg_contact_sheet.thumbWidth", 512);
      const thumbHeight = dimension(args[4], "gfx.svg_contact_sheet.thumbHeight", 512);
      const columns = intBounded(args[5], "gfx.svg_contact_sheet.columns", 1, 8);
      const gap = bounded(args[6], "gfx.svg_contact_sheet.gap", 0, 96);
      const bg = background(args[7], "gfx.svg_contact_sheet.background");
      assertTotalElements(scenes, "gfx.svg_contact_sheet.scenes");
      const rows = Math.ceil(scenes.length / columns);
      const width = columns * thumbWidth + (columns + 1) * gap;
      const height = rows * thumbHeight + (rows + 1) * gap;
      if (width > 10000 || height > 10000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.svg_contact_sheet output exceeds 10000px bounds");
      }
      const scale = Math.min(thumbWidth / sceneWidth, thumbHeight / sceneHeight);
      const body: string[] = [];
      scenes.forEach((scene, i) => {
        const col = i % columns;
        const row = Math.floor(i / columns);
        const x = gap + col * (thumbWidth + gap);
        const y = gap + row * (thumbHeight + gap);
        const dx = x + (thumbWidth - sceneWidth * scale) / 2;
        const dy = y + (thumbHeight - sceneHeight * scale) / 2;
        body.push(`<g data-frame="${i}" transform="translate(${fmt(dx)} ${fmt(dy)}) scale(${fmt(scale)})">`);
        for (const line of sceneBody(scene, sceneWidth, sceneHeight, true)) body.push("  " + line);
        body.push("</g>");
        body.push(
          `<g data-frame-label="${i}"><rect x="${fmt(x + 3)}" y="${fmt(y + 3)}" width="26" height="16" fill="#ffffff" opacity="0.82"/><text x="${fmt(x + 7)}" y="${fmt(y + 15)}" font-family="monospace" font-size="11" fill="#111111">${String(i + 1).padStart(2, "0")}</text></g>`,
        );
      });
      return svgRoot(width, height, bg, body);
    },
  },
  {
    name: "gfx.svg_showreel",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scenes", type: typeList(TYPE_SCENE) },
      { name: "width", type: TYPE_NUM },
      { name: "height", type: TYPE_NUM },
      { name: "fps", type: TYPE_NUM },
      { name: "background", type: TYPE_TEXT },
      { name: "loop", type: TYPE_BOOL },
    ],
    returnType: TYPE_TEXT,
    summary:
      "Create a script-free silent SVG animation from editable scenes: deterministic discrete frame timing, optional loop, <=64 frames",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scenes = assertSceneList(args[0], "gfx.svg_showreel.scenes", MAX_COMPOSITE_SCENES);
      const width = dimension(args[1], "gfx.svg_showreel.width");
      const height = dimension(args[2], "gfx.svg_showreel.height");
      const fps = bounded(args[3], "gfx.svg_showreel.fps", 1, 60);
      const bg = background(args[4], "gfx.svg_showreel.background");
      if (typeof args[5] !== "boolean") {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.svg_showreel.loop must be bool");
      }
      const loop = args[5];
      assertTotalElements(scenes, "gfx.svg_showreel.scenes");
      const count = scenes.length;
      const duration = count / fps;
      const body: string[] = [];
      scenes.forEach((scene, i) => {
        const first = i === 0;
        const last = i === count - 1;
        // The first frame is the static/non-SMIL poster; SMIL takes over at t=0.
        const initial = count === 1 || first ? 1 : 0;
        body.push(`<g data-frame="${i}" opacity="${initial}">`);
        if (count > 1) {
          const repeat = loop ? "indefinite" : "1";
          const freeze = !loop && last ? ' fill="freeze"' : "";
          if (first) {
            body.push(
              `  <animate attributeName="opacity" begin="0s" dur="${time(duration)}s" repeatCount="${repeat}"${freeze} calcMode="discrete" values="1;0" keyTimes="0;${time(1 / count)}"/>`,
            );
          } else if (last && !loop) {
            body.push(
              `  <animate attributeName="opacity" begin="0s" dur="${time(duration)}s" repeatCount="1" fill="freeze" calcMode="discrete" values="0;1" keyTimes="0;${time(i / count)}"/>`,
            );
          } else {
            body.push(
              `  <animate attributeName="opacity" begin="0s" dur="${time(duration)}s" repeatCount="${repeat}"${freeze} calcMode="discrete" values="0;1;0" keyTimes="0;${time(i / count)};${time((i + 1) / count)}"/>`,
            );
          }
        }
        for (const line of sceneBody(scene, width, height, false)) body.push("  " + line);
        body.push("</g>");
      });
      return svgRoot(width, height, bg, body);
    },
  },
]);

// Keep the allow-list visible to tests/docs without exposing a mutation route.
export function isCompositeBlendMode(value: string): boolean {
  return BLEND_MODES.has(value);
}