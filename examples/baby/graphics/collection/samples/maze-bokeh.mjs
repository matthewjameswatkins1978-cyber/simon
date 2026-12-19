/*
 * Sample generator (committed reproducibility: every committed sample SVG
 * regenerates byte-identically from this file). Original probe: sb-mpb-sample.mjs
 */
import { PIXEL_FUNCTIONS } from "../../../../../dist/src/baby/graphics/pixel.js";
import { PRESS_FUNCTIONS } from "../../../../../dist/src/baby/graphics/press.js";
import { OPTICS_FUNCTIONS } from "../../../../../dist/src/baby/graphics/optics.js";
import { SVG_FUNCTIONS } from "../../../../../dist/src/baby/graphics/svg.js";
import fs from "node:fs";
const find = (t, n) => t.find((f) => f.name === n).impl;
const maze = find(PIXEL_FUNCTIONS, "gfx.pixel_maze");
const paper = find(PRESS_FUNCTIONS, "gfx.press_paper");
const bokeh = find(OPTICS_FUNCTIONS, "gfx.optics_bokeh");
const artSvg = find(SVG_FUNCTIONS, "gfx.art_svg");
const mz = maze([15, 22, 5]);
const lights = {
  kind: "scene", background: "#101820",
  elements: [
    { shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 560, cy: 120, r: 14, width: 0, height: 0, strokeWidth: 1, size: 10, opacity: 1, fill: "#ffe9a8", stroke: "none", content: "", transform: "", points: [] },
    { shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 660, cy: 240, r: 10, width: 0, height: 0, strokeWidth: 1, size: 10, opacity: 1, fill: "#ffd27a", stroke: "none", content: "", transform: "", points: [] },
    { shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 480, cy: 300, r: 7, width: 0, height: 0, strokeWidth: 1, size: 10, opacity: 1, fill: "#fff2c9", stroke: "none", content: "", transform: "", points: [] },
  ],
};
fs.writeFileSync("../../out/collection/maze-bokeh-sample.svg", artSvg([{
  kind: "art", width: 800, height: 400, background: "#f2ede2",
  layers: [
    { name: "maze", scene: mz },
    { name: "bokeh-night", scene: bokeh([lights, 0.85, 5]) },
    { name: "paper", scene: paper([800, 400, 0.5, 5]) },
  ],
}]), "utf8");
console.log("maze-bokeh-sample.svg written:", mz.elements.length, "walls");

