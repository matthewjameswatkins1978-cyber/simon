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
