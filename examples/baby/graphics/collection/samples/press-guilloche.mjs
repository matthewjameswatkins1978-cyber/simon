/*
 * Sample generator (committed reproducibility: every committed sample SVG
 * regenerates byte-identically from this file). Original probe: sb-pg-sample.mjs
 */
import { INK_FUNCTIONS } from "../../../../../dist/src/baby/graphics/ink.js";
import { PRESS_FUNCTIONS } from "../../../../../dist/src/baby/graphics/press.js";
import { SVG_FUNCTIONS } from "../../../../../dist/src/baby/graphics/svg.js";
import fs from "node:fs";
const find = (t, n) => t.find((f) => f.name === n).impl;
const guilloche = find(INK_FUNCTIONS, "gfx.ink_guilloche");
const letterpress = find(PRESS_FUNCTIONS, "gfx.press_letterpress");
const bleed = find(PRESS_FUNCTIONS, "gfx.press_bleed");
const artSvg = find(SVG_FUNCTIONS, "gfx.art_svg");
const mk = (fields) => ({ shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0, width: 0, height: 0, strokeWidth: 1, size: 10, opacity: 1, fill: "none", stroke: "none", content: "", transform: "", points: [], ...fields });
const typeScene = {
  kind: "scene", background: "#f2ece0",
  elements: [
    mk({ shape: "text", x: 430, y: 130, size: 64, content: "Pressed", fill: "#1a1410" }),
    mk({ shape: "rect", x: 430, y: 170, width: 260, height: 14, fill: "#c24a22" }),
    mk({ shape: "circle", cx: 560, cy: 290, r: 55, fill: "#1c3f6e" }),
    mk({ shape: "rect", x: 470, y: 240, width: 60, height: 100, fill: "#d98e32" }),
  ],
};
const art = {
  kind: "art", width: 800, height: 400, background: "#f2ece0",
  layers: [
    { name: "guilloche", scene: guilloche([200, 200, 150, 9, 5, 2026]) },
    { name: "press", scene: bleed([letterpress([typeScene, 0.7, 5]), 0.6, 5]) },
  ],
};
fs.writeFileSync("../../out/collection/press-guilloche-sample.svg", artSvg([art]), "utf8");
console.log("press-guilloche-sample.svg written");

