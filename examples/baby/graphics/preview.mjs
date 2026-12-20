/*
 * SIMON-BABY-GRAPHICS-001 — raster preview demo (host capability).
 *
 * Renders a recipe-built scene through the bounded gfx.render_preview_png
 * capability and writes out/preview-bauhaus.png. Deterministic.
 * Run after `npm run build`: node examples/baby/graphics/preview.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GEOMETRY_FUNCTIONS } from "../../../dist/src/baby/graphics/geometry.js";
import { ANIMATION_FUNCTIONS } from "../../../dist/src/baby/graphics/animation.js";
import { createBabyGraphicsPreviewHost } from "../../../dist/src/host/baby-graphics-preview.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "out");
fs.mkdirSync(outDir, { recursive: true });

const call = (name, args) => GEOMETRY_FUNCTIONS.find((f) => f.name === name).impl(args, {});
const scene = call("gfx.geometry_bauhaus", [320, 240, ["#c23a22", "#1c3f6e", "#e8b83a"], 0.6, 20261218]);

const host = createBabyGraphicsPreviewHost();
const artifact = host.renderPreviewPng("bauhaus-preview", scene, 320, 240);
fs.writeFileSync(path.join(outDir, "preview-bauhaus.png"), artifact.png);

console.log("wrote out/preview-bauhaus.png", artifact.pngBytes, "bytes,", artifact.elementCount, "elements");

// flagship: the editorial illustration through the same bounded capability
// (scaled 0.24 to fit the 512px raster bound; text renders as mass blocks)
const artPath = path.join(outDir, "editorial-art.json");
if (fs.existsSync(artPath)) {
  const art = JSON.parse(fs.readFileSync(artPath, "utf8"));
  // scale the layered composite 0.24 to fit the raster bound (800x1000 -> 192x240)
  const scale = ANIMATION_FUNCTIONS.find((f) => f.name === "gfx.transform_scene").impl;
  const scaledLayers = art.layers.map((l) => ({
    name: l.name,
    scene: scale([l.scene, { a: 0.24, b: 0, c: 0, d: 0.24, tx: 0, ty: 0 }], {}),
  }));
  const big = host.executors["gfx.render_art_preview_png"](
    ["editorial-preview", { ...art, width: 192, height: 240, layers: scaledLayers }, 192, 240],
  );
  fs.writeFileSync(path.join(outDir, "preview-editorial.png"), big.png);
  console.log("wrote out/preview-editorial.png", big.pngBytes, "bytes,", big.elementCount, "elements");
} else {
  console.log("editorial-art.json missing; run generate.mjs first for the flagship preview");
}
