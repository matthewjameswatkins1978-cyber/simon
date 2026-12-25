/*
 * Simon Baby Graphics — deterministic editable SVG export.
 *
 * Exports std.scene-compatible graphic_scene values (and layered art
 * composites) to standalone SVG text. Editability is structural: layers are
 * real <g> groups with data-layer names, elements keep their semantic shape
 * and stable document order, and no visual data is baked away.
 *
 * Determinism rules: fixed attribute order, fixed float formatting (3
 * decimals, trailing zeros trimmed, -0 normalised), stable element order,
 * escaped text. Same scene -> byte-identical SVG. Bounded output.
 * Clean-room MIT.
 */
import { DataBoundaryError } from "../../core/data.js";
import {
  PureFnContract,
  SimonValue,
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
  typeRecord,
} from "../../core/types.js";
import { assertHex, assertFinite, freezeRec } from "./color.js";
import { TYPE_PT, TYPE_SCENE, mkEl, mkScene } from "./element.js";

export const TYPE_LAYER = typeRecord({ name: TYPE_TEXT, scene: TYPE_SCENE });
export const TYPE_ART = typeRecord({
  kind: TYPE_TEXT,
  width: TYPE_NUM,
  height: TYPE_NUM,
  background: TYPE_TEXT,
  layers: typeList(TYPE_LAYER),
});

export const MAX_SVG_CHARS = 200000;

export function fmt(n: number): string {
  if (!Number.isFinite(n)) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `svg export met non-finite coordinate ${n}`);
  }
  const r = Math.round(n * 1000) / 1000;
  const s = String(r === 0 ? 0 : r);
  return s;
}

export function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

interface ElRec {
  shape: string;
  x: number; y: number;
  x1: number; y1: number; x2: number; y2: number;
  cx: number; cy: number; r: number;
  width: number; height: number;
  strokeWidth: number; size: number; opacity: number;
  fill: string; stroke: string; content: string; transform: string;
  points: ReadonlyArray<{ x: number; y: number }>;
}

function elSvg(e: ElRec, index: number): string {
  const paint = `fill="${e.fill}" stroke="${e.stroke}" stroke-width="${fmt(e.strokeWidth)}" opacity="${fmt(e.opacity)}"`;
  const tf = e.transform ? ` transform="${esc(e.transform)}"` : "";
  const tag = ` data-el="${index}"`;
  switch (e.shape) {
    case "circle":
      return `<circle${tag} cx="${fmt(e.cx)}" cy="${fmt(e.cy)}" r="${fmt(e.r)}" ${paint}${tf}/>`;
    case "rect":
      return `<rect${tag} x="${fmt(e.x)}" y="${fmt(e.y)}" width="${fmt(e.width)}" height="${fmt(e.height)}" ${paint}${tf}/>`;
    case "line":
      return `<line${tag} x1="${fmt(e.x1)}" y1="${fmt(e.y1)}" x2="${fmt(e.x2)}" y2="${fmt(e.y2)}" ${paint}${tf}/>`;
    case "polygon":
    case "polyline": {
      const pts = e.points.map((p) => `${fmt(p.x)},${fmt(p.y)}`).join(" ");
      return `<${e.shape}${tag} points="${pts}" ${paint}${tf}/>`;
    }
    case "text":
      return `<text${tag} x="${fmt(e.x)}" y="${fmt(e.y)}" font-size="${fmt(e.size)}" font-family="serif" fill="${e.fill}" opacity="${fmt(e.opacity)}"${tf}>${esc(e.content)}</text>`;
    default:
      throw new DataBoundaryError("INVALID_ARGUMENT", `svg export met unknown shape '${e.shape}'`);
  }
}

export interface SceneRec {
  kind: string;
  background: string;
  elements: ReadonlyArray<Record<string, unknown>>;
}

export function sceneBody(scene: SceneRec, width: number, height: number, includeBackground = true): string[] {
  const lines: string[] = [];
  if (includeBackground && scene.background !== "none") {
    lines.push(`<rect data-background="true" x="0" y="0" width="${fmt(width)}" height="${fmt(height)}" fill="${scene.background}"/>`);
  }
  scene.elements.forEach((el, i) => lines.push(elSvg(el as unknown as ElRec, i)));
  return lines;
}

export function wrapSvg(width: number, height: number, body: string[], maxChars = MAX_SVG_CHARS): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(width)}" height="${fmt(height)}" viewBox="0 0 ${fmt(width)} ${fmt(height)}">\n` +
    body.join("\n") +
    `\n</svg>\n`;
  if (svg.length > maxChars) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `svg export would exceed ${maxChars} chars (${svg.length})`);
  }
  return svg;
}

function assertDim(v: unknown, label: string): number {
  const n = assertFinite(v, label);
  if (n <= 0 || n > 100000) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be in (0,100000], got ${n}`);
  }
  return n;
}

export const SVG_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.scene_svg",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "width", type: TYPE_NUM },
      { name: "height", type: TYPE_NUM },
    ],
    returnType: TYPE_TEXT,
    summary:
      "Deterministic editable SVG for a graphic_scene: stable order, fixed float formatting, semantic shapes, data-el indices; same scene always yields byte-identical SVG",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = args[0] as unknown as SceneRec;
      if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.scene_svg.scene must be a graphic_scene");
      }
      const width = assertDim(args[1], "gfx.scene_svg.width");
      const height = assertDim(args[2], "gfx.scene_svg.height");
      return wrapSvg(width, height, sceneBody(scene, width, height));
    },
  },
  {
    name: "gfx.art_svg",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "art", type: TYPE_ART },
    ],
    returnType: TYPE_TEXT,
    summary:
      "Deterministic editable SVG for layered art: every layer becomes a named <g data-layer> group so illustrations stay editable after export",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const art = args[0] as unknown as {
        kind: string; width: number; height: number; background: string;
        layers: ReadonlyArray<{ name: string; scene: SceneRec }>;
      };
      if (!art || art.kind !== "art" || !Array.isArray(art.layers)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.art_svg.art must be an art composite");
      }
      const width = assertDim(art.width, "gfx.art_svg.art.width");
      const height = assertDim(art.height, "gfx.art_svg.art.height");
      assertHex(art.background, "gfx.art_svg.art.background");
      const body: string[] = [];
      if (art.background !== "none") {
        body.push(`<rect data-background="true" x="0" y="0" width="${fmt(width)}" height="${fmt(height)}" fill="${art.background}"/>`);
      }
      for (const layer of art.layers) {
        if (typeof layer.name !== "string" || layer.name.length === 0 || layer.name.length > 64) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.art_svg layer names must be 1..64 chars");
        }
        body.push(`<g id="layer-${esc(layer.name)}" data-layer="${esc(layer.name)}">`);
        if (!layer.scene || layer.scene.kind !== "scene") {
          throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.art_svg layers must carry graphic_scene values");
        }
        // layers are transparent groups; the art composite owns the background
        for (const line of sceneBody(layer.scene, width, height, false)) body.push("  " + line);
        body.push("</g>");
      }
      return wrapSvg(width, height, body);
    },
  },
  {
    name: "gfx.scene_stats",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "scene", type: TYPE_SCENE }],
    returnType: typeList(TYPE_NUM),
    summary:
      "Cheap preview statistics [elementCount, uniqueColours, totalStrokeLength, bboxWidth, bboxHeight]",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = args[0] as unknown as SceneRec;
      if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.scene_stats.scene must be a graphic_scene");
      }
      const colours = new Set<string>();
      let strokeLen = 0;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      const grow = (x: number, y: number): void => {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      };
      for (const elRaw of scene.elements) {
        const e = elRaw as unknown as ElRec;
        if (e.fill !== "none") colours.add(e.fill);
        if (e.stroke !== "none") colours.add(e.stroke);
        if (e.shape === "line") {
          strokeLen += Math.hypot(e.x2 - e.x1, e.y2 - e.y1);
          grow(e.x1, e.y1); grow(e.x2, e.y2);
        } else if (e.shape === "circle") {
          strokeLen += 2 * Math.PI * e.r;
          grow(e.cx - e.r, e.cy - e.r); grow(e.cx + e.r, e.cy + e.r);
        } else {
          grow(e.x, e.y); grow(e.x + e.width, e.y + e.height);
        }
      }
      if (scene.elements.length === 0) return Object.freeze([0, 0, 0, 0, 0]);
      return Object.freeze([
        scene.elements.length,
        colours.size,
        Math.round(strokeLen * 1000) / 1000,
        Math.round((maxX - minX) * 1000) / 1000,
        Math.round((maxY - minY) * 1000) / 1000,
      ]);
    },
  },
]);
