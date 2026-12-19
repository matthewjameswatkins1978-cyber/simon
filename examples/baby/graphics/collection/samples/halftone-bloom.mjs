/*
 * Sample generator (committed reproducibility: every committed sample SVG
 * regenerates byte-identically from this file). Original probe: sb-hb-sample.mjs
 */
import { PIXEL_FUNCTIONS } from "../../../../../dist/src/baby/graphics/pixel.js";
import { OPTICS_FUNCTIONS } from "../../../../../dist/src/baby/graphics/optics.js";
import { SVG_FUNCTIONS } from "../../../../../dist/src/baby/graphics/svg.js";
import fs from "node:fs";
const find = (t, n) => t.find((f) => f.name === n).impl;
const halftone = find(PIXEL_FUNCTIONS, "gfx.pixel_halftone");
const bloom = find(OPTICS_FUNCTIONS, "gfx.optics_bloom");
const artSvg = find(SVG_FUNCTIONS, "gfx.art_svg");
const tri = [{ x: 30, y: 30 }, { x: 370, y: 60 }, { x: 200, y: 360 }];
const ht = { kind: "scene", background: "#f2ede2", elements: halftone([tri, 0.15, 1, 16, 15, 7]).elements };
const bloomBase = {
  kind: "scene", background: "#1c2a4a",
  elements: [
    { shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 560, cy: 200, r: 60, width: 0, height: 0, strokeWidth: 1, size: 10, opacity: 1, fill: "#ffe9a8", stroke: "none", content: "", transform: "", points: [] },
    { shape: "rect", x: 640, y: 130, width: 70, height: 140, width2: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0, height: 140, strokeWidth: 1, size: 10, opacity: 1, fill: "#fff6d8", stroke: "none", content: "", transform: "", points: [] },
    { shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 560, cy: 200, r: 22, width: 0, height: 0, strokeWidth: 1, size: 10, opacity: 1, fill: "#fffdf2", stroke: "none", content: "", transform: "", points: [] },
  ],
};
const art = {
  kind: "art", width: 800, height: 400, background: "#f2ede2",
  layers: [
    { name: "halftone", scene: ht },
    { name: "bloom", scene: bloom([bloomBase, 0.85, 5]) },
  ],
};
fs.writeFileSync("../../out/collection/halftone-bloom-sample.svg", artSvg([art]), "utf8");
console.log("halftone-bloom-sample.svg:", ht.elements.length, "dots +", bloom([bloomBase, 0.85, 5]).elements.length, "bloomed elements");

