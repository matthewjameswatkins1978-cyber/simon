/*
 * Simon Baby Graphics — optional bounded host rasterizer (preview capability).
 *
 * src/host/baby-graphics-preview.ts — HOST capability, requiresGrant.
 * Renders std.scene-compatible graphic_scene values to RGBA and encodes
 * PNG ENTIRELY in pure TypeScript (uncompressed DEFLATE "stored" blocks,
 * Adler-32, CRC-32): browser + Node pure, no node:*, zero dependencies.
 *
 * Deterministic: identical (scene, width, height) produce byte-identical
 * PNG. Bounded: <= 512x512, <= 500 elements, ~<= 2 MiB PNG. The editable
 * output remains SVG; this is a cheap preview/shading surface only.
 *
 * Text rendering note: the rasteriser draws text as its bounding mass
 * block (like the Artificial Eyes glyph-mass approximation). Exact glyph
 * outlines need the future shared font-metric capability (escalation
 * candidate, not requested). SVG stays the editable, fully-typeset output.
 *
 * Clean-room MIT.
 */
import { DataBoundaryError } from "../core/data.js";
import {
  CapabilityContract,
  SimonValue,
  TYPE_NUM,
  TYPE_TEXT,
} from "../core/types.js";
import { createManifest } from "./registry.js";
import { CapabilityExecutor, HostGrants } from "./runner.js";
import { TYPE_SCENE } from "../baby/graphics/element.js";
import { TYPE_ART } from "../baby/graphics/svg.js";

export const MAX_PREVIEW_DIM = 512;
export const MAX_PREVIEW_PIXELS = 262144; // 512 x 512

/* ---------------- validation ---------------- */

interface ElRec {
  shape: string;
  x: number; y: number;
  x1: number; y1: number; x2: number; y2: number;
  cx: number; cy: number; r: number;
  width: number; height: number;
  strokeWidth: number; size: number; opacity: number;
  fill: string; stroke: string; content: string;
  points: ReadonlyArray<{ x: number; y: number }>;
}

interface SceneRec {
  kind: string;
  background: string;
  elements: ReadonlyArray<Record<string, unknown>>;
}

function validateScene(scene: unknown, label: string): SceneRec {
  const s = scene as SceneRec;
  if (!s || s.kind !== "scene" || !Array.isArray(s.elements)) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be a graphic_scene`);
  }
  if (s.elements.length > 500) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} exceeds 500 elements`);
  }
  return s;
}

interface ArtRec {
  kind: string;
  width: number;
  height: number;
  background: string;
  layers: ReadonlyArray<{ name: string; scene: unknown }>;
}

const MAX_ART_ELEMENTS = 2500; // 5 layers x 500, bounded

function validateArt(art: unknown, label: string): ArtRec {
  const a = art as ArtRec;
  if (!a || a.kind !== "art" || !Array.isArray(a.layers)) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be an art composite`);
  }
  let total = 0;
  for (let i = 0; i < a.layers.length; i++) {
    const layer = a.layers[i]!;
    if (typeof layer.name !== "string" || layer.name.length === 0 || layer.name.length > 64) {
      throw new DataBoundaryError("INVALID_ARGUMENT", `${label}.layers[${i}].name must be 1..64 chars`);
    }
    total += validateScene(layer.scene, `${label}.layers[${i}].scene`).elements.length;
  }
  if (total > MAX_ART_ELEMENTS) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label}: ${total} elements exceeds the ${MAX_ART_ELEMENTS} art bound`);
  }
  return a;
}

function validateDim(v: unknown, label: string): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > MAX_PREVIEW_DIM) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be an integer in [1,${MAX_PREVIEW_DIM}], got ${String(v)}`);
  }
  return v;
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function hexToRgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

/* ---------------- rasteriser (src-over, deterministic scanline) ---------------- */

export interface Raster {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array; // RGBA, row-major
}

function blend(pixels: Uint8Array, idx: number, r: number, g: number, b: number, a: number): void {
  if (a <= 0) return;
  const ia = 1 - a;
  pixels[idx] = Math.round(r * a + pixels[idx]! * ia);
  pixels[idx + 1] = Math.round(g * a + pixels[idx + 1]! * ia);
  pixels[idx + 2] = Math.round(b * a + pixels[idx + 2]! * ia);
  pixels[idx + 3] = Math.round(Math.min(255, a * 255 + pixels[idx + 3]! * ia));
}

function paintColor(
  pixels: Uint8Array, width: number, height: number,
  color: string, opacity: number,
  covers: (x: number, y: number) => boolean,
): void {
  if (color === "none" || opacity <= 0) return;
  const [r, g, b] = hexToRgb(color);
  const a = Math.min(1, Math.max(0, opacity));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (covers(x, y)) blend(pixels, (y * width + x) * 4, r, g, b, a);
    }
  }
}

function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len2));
  const qx = px - (ax + t * dx), qy = py - (ay + t * dy);
  return qx * qx + qy * qy;
}

export function renderSceneToRaster(scene: unknown, width: number, height: number, label = "gfx.render_preview_png.scene"): Raster {
  const s = validateScene(scene, label);
  const w = validateDim(width, `${label}.width`);
  const h = validateDim(height, `${label}.height`);
  if (w * h > MAX_PREVIEW_PIXELS) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label}: ${w}x${h} exceeds ${MAX_PREVIEW_PIXELS} pixels`);
  }
  const pixels = new Uint8Array(w * h * 4);
  // background
  if (s.background !== "none" && HEX_RE.test(s.background)) {
    const [r, g, b] = hexToRgb(s.background);
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i] = r; pixels[i + 1] = g; pixels[i + 2] = b; pixels[i + 3] = 255;
    }
  }
  for (const elRaw of s.elements) {
    const e = elRaw as unknown as ElRec;
    const op = Math.min(1, Math.max(0, e.opacity));
    if (e.shape === "circle") {
      const rr = e.r * e.r;
      paintColor(pixels, w, h, e.fill, op, (x, y) => {
        const dx = x + 0.5 - e.cx, dy = y + 0.5 - e.cy;
        return dx * dx + dy * dy <= rr;
      });
      const half = Math.max(0, e.strokeWidth / 2);
      paintColor(pixels, w, h, e.stroke, op, (x, y) => {
        const dx = x + 0.5 - e.cx, dy = y + 0.5 - e.cy;
        const d2 = dx * dx + dy * dy;
        return d2 <= rr && Math.sqrt(d2) > e.r - half;
      });
    } else if (e.shape === "rect") {
      paintColor(pixels, w, h, e.fill, op, (x, y) =>
        x + 0.5 >= e.x && x + 0.5 <= e.x + e.width && y + 0.5 >= e.y && y + 0.5 <= e.y + e.height);
    } else if (e.shape === "polygon") {
      const pts = e.points;
      paintColor(pixels, w, h, e.fill, op, (x, y) => {
        let inside = false;
        const px = x + 0.5, py = y + 0.5;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const a = pts[i]!, b = pts[j]!;
          if (a.y > py !== b.y > py && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) inside = !inside;
        }
        return inside;
      });
    } else if (e.shape === "line") {
      const half = Math.max(0.5, e.strokeWidth / 2);
      paintColor(pixels, w, h, e.stroke, op, (x, y) =>
        segDist2(x + 0.5, y + 0.5, e.x1, e.y1, e.x2, e.y2) <= half * half);
    } else if (e.shape === "polyline") {
      const pts = e.points;
      const half = Math.max(0.5, e.strokeWidth / 2);
      paintColor(pixels, w, h, e.stroke, op, (x, y) => {
        for (let i = 0; i + 1 < pts.length; i++) {
          if (segDist2(x + 0.5, y + 0.5, pts[i]!.x, pts[i]!.y, pts[i + 1]!.x, pts[i + 1]!.y) <= half * half) return true;
        }
        return false;
      });
    } else if (e.shape === "text") {
      // documented placeholder: glyph-mass block (see header note)
      const tw = Math.max(1, e.content.length * e.size * 0.55);
      const th = Math.max(1, e.size);
      // ~30% opacity: approximates perceived glyph coverage, not solid ink
      paintColor(pixels, w, h, e.fill, op * 0.3, (x, y) =>
        x + 0.5 >= e.x && x + 0.5 <= e.x + tw && y + 0.5 >= e.y - th * 0.8 && y + 0.5 <= e.y + th * 0.2);
    } else {
      throw new DataBoundaryError("INVALID_ARGUMENT", `${label}: unknown shape '${e.shape}'`);
    }
  }
  return { width: w, height: h, pixels };
}

export function renderArtToRaster(art: unknown, width: number, height: number, label = "gfx.render_art_preview_png.art"): Raster {
  const a = validateArt(art, label);
  const w = validateDim(width, `${label}.width`);
  const h = validateDim(height, `${label}.height`);
  if (w * h > MAX_PREVIEW_PIXELS) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label}: ${w}x${h} exceeds ${MAX_PREVIEW_PIXELS} pixels`);
  }
  // the art owns the background exactly once; layers composite in order
  const base = { kind: "scene", background: a.background, elements: [] } as unknown;
  const out = renderSceneToRaster(base, w, h, label);
  for (let i = 0; i < a.layers.length; i++) {
    const layer = validateScene(a.layers[i]!.scene, `${label}.layers[${i}].scene`);
    const layerRaster = renderSceneToRaster(
      { kind: "scene", background: "none", elements: layer.elements } as unknown,
      w, h, `${label}.layers[${i}]`,
    );
    for (let p = 0; p < out.pixels.length; p += 4) {
      const sa = layerRaster.pixels[p + 3]! / 255;
      if (sa > 0) {
        // blend() works in the 0..255 colour domain (alpha is 0..1)
        blend(out.pixels, p, layerRaster.pixels[p]!, layerRaster.pixels[p + 1]!, layerRaster.pixels[p + 2]!, sa);
      }
    }
  }
  return out;
}

/* ---------------- PNG encoder (uncompressed DEFLATE, pure TS) ---------------- */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1, b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]!) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

export function encodePng(raster: Raster): Uint8Array {
  const { width, height, pixels } = raster;
  // raw scanlines: filter byte 0 + RGBA
  const raw = new Uint8Array(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0;
    raw.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), rowStart + 1);
  }
  // zlib stream with stored (uncompressed) DEFLATE blocks
  const blocks: number[] = [0x78, 0x01];
  const MAX_STORED = 65535;
  for (let off = 0; off < raw.length; off += MAX_STORED) {
    const len = Math.min(MAX_STORED, raw.length - off);
    const final = off + len >= raw.length ? 1 : 0;
    blocks.push(final, len & 0xff, (len >>> 8) & 0xff, ~len & 0xff, (~len >>> 8) & 0xff);
    for (let i = 0; i < len; i++) blocks.push(raw[off + i]!);
  }
  const ad = adler32(raw);
  blocks.push((ad >>> 24) & 0xff, (ad >>> 16) & 0xff, (ad >>> 8) & 0xff, ad & 0xff);
  const idat = new Uint8Array(blocks);

  const ihdr = new Uint8Array(13);
  const iv = new DataView(ihdr.buffer);
  iv.setUint32(0, width);
  iv.setUint32(4, height);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // colour type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const parts = [sig, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", new Uint8Array(0))];
  const total = parts.reduce((n, p) => n + p.length, 0);
  const png = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    png.set(p, o);
    o += p.length;
  }
  return png;
}

/* ---------------- capability surface ---------------- */

export const BABY_GRAPHICS_PREVIEW_CAPABILITIES: readonly CapabilityContract[] = Object.freeze([
  {
    name: "gfx.render_preview_png",
    version: "1",
    effect: "raster_preview",
    description:
      "Bounded deterministic raster preview of a graphic_scene as PNG (pure-TS encoder; <= 512x512, <= 500 elements; text drawn as glyph-mass blocks). Host-granted capability; SVG remains the editable output.",
    parameters: [
      { name: "artifactId", type: TYPE_TEXT, maxLength: 64 },
      { name: "scene", type: TYPE_SCENE },
      { name: "width", type: TYPE_NUM, min: 1, max: MAX_PREVIEW_DIM, integer: true },
      { name: "height", type: TYPE_NUM, min: 1, max: MAX_PREVIEW_DIM, integer: true },
    ],
    result: "action",
  },
  {
    name: "gfx.render_art_preview_png",
    version: "1",
    effect: "raster_preview",
    description:
      "Bounded deterministic raster preview of a layered art composite as PNG (layers composite in paint order over the art background; same bounds as gfx.render_preview_png). Host-granted capability; SVG remains the editable output.",
    parameters: [
      { name: "artifactId", type: TYPE_TEXT, maxLength: 64 },
      { name: "art", type: TYPE_ART },
      { name: "width", type: TYPE_NUM, min: 1, max: MAX_PREVIEW_DIM, integer: true },
      { name: "height", type: TYPE_NUM, min: 1, max: MAX_PREVIEW_DIM, integer: true },
    ],
    result: "action",
  },
]);

export const BABY_GRAPHICS_PREVIEW_MANIFEST = createManifest(BABY_GRAPHICS_PREVIEW_CAPABILITIES);

export interface PreviewArtifact {
  readonly artifactId: string;
  readonly png: Uint8Array;
  readonly pngBytes: number;
  readonly width: number;
  readonly height: number;
  readonly elementCount: number;
}

export interface BabyGraphicsPreviewHost {
  readonly manifest: typeof BABY_GRAPHICS_PREVIEW_MANIFEST;
  readonly grants: HostGrants;
  readonly executors: Readonly<Record<string, CapabilityExecutor>>;
  readonly artifacts: ReadonlyMap<string, PreviewArtifact>;
  renderPreviewPng(artifactId: string, scene: unknown, width: number, height: number): PreviewArtifact;
}

export function createBabyGraphicsPreviewHost(): BabyGraphicsPreviewHost {
  const artifacts = new Map<string, PreviewArtifact>();
  let totalBytes = 0;
  const render = (artifactId: unknown, scene: unknown, width: unknown, height: unknown): PreviewArtifact => {
    if (typeof artifactId !== "string" || artifactId.length === 0 || artifactId.length > 64) {
      throw new DataBoundaryError("INVALID_ARGUMENT", "artifactId must be 1..64 chars");
    }
    const isArt = (scene as { kind?: string } | null)?.kind === "art";
    const raster = isArt
      ? renderArtToRaster(scene, width as number, height as number)
      : renderSceneToRaster(scene, width as number, height as number);
    const png = encodePng(raster);
    if (png.length > 2 * 1024 * 1024) {
      throw new DataBoundaryError("INVALID_ARGUMENT", `preview PNG ${png.length} bytes exceeds the 2 MiB bound`);
    }
    if (totalBytes + png.length > 8 * 1024 * 1024) {
      throw new DataBoundaryError("INVALID_ARGUMENT", "preview artifacts would exceed the 8 MiB host bound");
    }
    const artifact: PreviewArtifact = Object.freeze({
      artifactId,
      png,
      pngBytes: png.length,
      width: raster.width,
      height: raster.height,
      elementCount: isArt
        ? validateArt(scene, "art").layers.reduce((n, l) => n + validateScene(l.scene, "layer").elements.length, 0)
        : validateScene(scene, "scene").elements.length,
    });
    artifacts.set(artifactId, artifact);
    totalBytes += png.length;
    return artifact;
  };
  const executors: Record<string, CapabilityExecutor> = {
    "gfx.render_preview_png": (args: readonly unknown[]) => render(args[0], args[1], args[2], args[3]),
    "gfx.render_art_preview_png": (args: readonly unknown[]) => render(args[0], args[1], args[2], args[3]),
  };
  return Object.freeze({
    manifest: BABY_GRAPHICS_PREVIEW_MANIFEST,
    grants: Object.freeze({
      allowedCapabilities: new Set(Object.keys(executors)),
      maxActions: 16,
      maxPayloadBytes: 262_144,
    }),
    executors,
    artifacts,
    renderPreviewPng: (artifactId: string, scene: unknown, width: number, height: number) =>
      render(artifactId, scene, width, height),
  });
}


export type { SimonValue };
