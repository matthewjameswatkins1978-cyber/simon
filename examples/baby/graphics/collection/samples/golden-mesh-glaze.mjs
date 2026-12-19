/*
 * Sample generator (committed reproducibility: every committed sample SVG
 * regenerates byte-identically from this file). Original probe: sb-gmgp-sample.mjs
 */
import { GEOMETRY_FUNCTIONS } from "../../../../../dist/src/baby/graphics/geometry.js";
import { INK_FUNCTIONS } from "../../../../../dist/src/baby/graphics/ink.js";
import { PIGMENT_FUNCTIONS } from "../../../../../dist/src/baby/graphics/pigment.js";
import { OPTICS_FUNCTIONS } from "../../../../../dist/src/baby/graphics/optics.js";
import { SVG_FUNCTIONS } from "../../../../../dist/src/baby/graphics/svg.js";
import fs from "node:fs";
const find = (t, n) => t.find((f) => f.name === n).impl;
const golden = find(GEOMETRY_FUNCTIONS, "gfx.geometry_goldenspiral");
const mesh = find(INK_FUNCTIONS, "gfx.ink_mesh");
const glaze = find(PIGMENT_FUNCTIONS, "gfx.pigment_glaze");
const prism = find(OPTICS_FUNCTIONS, "gfx.optics_prism");
const artSvg = find(SVG_FUNCTIONS, "gfx.art_svg");
const lights = {
  kind: "scene", background: "none",
  elements: [
    { shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 200, cy: 200, r: 30, width: 0, height: 0, strokeWidth: 1, size: 10, opacity: 1, fill: "#ffe9a8", stroke: "none", content: "", transform: "", points: [] },
  ],
};
fs.writeFileSync("../../out/collection/golden-mesh-glaze-sample.svg", artSvg([{
  kind: "art", width: 800, height: 400, background: "#f6f1e7",
  layers: [
    { name: "glaze", scene: glaze([[{ x: 30, y: 30 }, { x: 250, y: 30 }, { x: 250, y: 370 }, { x: 30, y: 370 }], "#1c3f6e", "#c24a22", 5, 3]) },
    { name: "mesh", scene: mesh([[{ x: 290, y: 30 }, { x: 510, y: 30 }, { x: 510, y: 370 }, { x: 290, y: 370 }], 13, 30, 3]) },
    { name: "spiral", scene: golden([655, 215, 215, 9, 3]) },
    { name: "prism-light", scene: prism([lights, 0.7, 5]) },
  ],
}]), "utf8");
console.log("golden-mesh-glaze-sample.svg written");


