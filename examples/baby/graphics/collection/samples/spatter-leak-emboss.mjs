/*
 * Sample generator (committed reproducibility: every committed sample SVG
 * regenerates byte-identically from this file). Original probe: sb-sle-sample.mjs
 */
import { INK_FUNCTIONS } from "../../../../../dist/src/baby/graphics/ink.js";
import { OPTICS_FUNCTIONS } from "../../../../../dist/src/baby/graphics/optics.js";
import { PRESS_FUNCTIONS } from "../../../../../dist/src/baby/graphics/press.js";
import { SVG_FUNCTIONS } from "../../../../../dist/src/baby/graphics/svg.js";
import fs from "node:fs";
const find = (t, n) => t.find((f) => f.name === n).impl;
const spatter = find(INK_FUNCTIONS, "gfx.ink_spatter");
const lightleak = find(OPTICS_FUNCTIONS, "gfx.optics_lightleak");
const emboss = find(PRESS_FUNCTIONS, "gfx.press_emboss");
const artSvg = find(SVG_FUNCTIONS, "gfx.art_svg");
const base = {
  kind: "scene", background: "#243447",
  elements: [
    { shape: "rect", x: 480, y: 90, width: 220, height: 150, width2: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0, height: 150, strokeWidth: 1, size: 10, opacity: 1, fill: "#d98e32", stroke: "none", content: "", transform: "", points: [] },
    { shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 620, cy: 300, r: 55, width: 0, height: 0, strokeWidth: 1, size: 10, opacity: 1, fill: "#c24a22", stroke: "none", content: "", transform: "", points: [] },
  ],
};
fs.writeFileSync("../../out/collection/spatter-leak-emboss-sample.svg", artSvg([{
  kind: "art", width: 800, height: 400, background: "#243447",
  layers: [
    { name: "emboss-forms", scene: emboss([base, 0.75, 5]) },
    { name: "spatter", scene: spatter([[{ x: 30, y: 30 }, { x: 770, y: 30 }, { x: 770, y: 370 }, { x: 30, y: 370 }], 0.35, 26, 3]) },
    { name: "light-leak", scene: lightleak([base, 0.85, 5]) },
  ],
}]), "utf8");
console.log("spatter-leak-emboss-sample.svg written");

