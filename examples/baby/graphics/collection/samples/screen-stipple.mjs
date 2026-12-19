/*
 * Sample generator (committed reproducibility: every committed sample SVG
 * regenerates byte-identically from this file). Original probe: sb-sfc-sample.mjs
 */
import { INK_FUNCTIONS } from "../../../../../dist/src/baby/graphics/ink.js";
import { PRESS_FUNCTIONS } from "../../../../../dist/src/baby/graphics/press.js";
import { OPTICS_FUNCTIONS } from "../../../../../dist/src/baby/graphics/optics.js";
import { SVG_FUNCTIONS } from "../../../../../dist/src/baby/graphics/svg.js";
import fs from "node:fs";
const find = (t, n) => t.find((f) => f.name === n).impl;
const screen = find(PRESS_FUNCTIONS, "gfx.press_screen");
const stippleFlow = find(INK_FUNCTIONS, "gfx.ink_stipple_flow");
const crossstar = find(OPTICS_FUNCTIONS, "gfx.optics_crossstar");
const artSvg = find(SVG_FUNCTIONS, "gfx.art_svg");
const tri = [{ x: 30, y: 30 }, { x: 340, y: 60 }, { x: 180, y: 350 }];
const scr = { kind: "scene", background: "none", elements: screen([tri, 0.75, "#1c3f6e", "#c24a22", 15, 3]).elements };
const lights = {
  kind: "scene", background: "none",
  elements: [
    { shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 590, cy: 130, r: 12, width: 0, height: 0, strokeWidth: 1, size: 10, opacity: 1, fill: "#ffe9a8", stroke: "none", content: "", transform: "", points: [] },
  ],
};
fs.writeFileSync("../../out/collection/screen-stipple-sample.svg", artSvg([{
  kind: "art", width: 800, height: 400, background: "#f2ede2",
  layers: [
    { name: "separation", scene: scr },
    { name: "stipple-flow", scene: stippleFlow([[{ x: 420, y: 40 }, { x: 770, y: 40 }, { x: 770, y: 360 }, { x: 420, y: 360 }], 5, 10, 3]) },
    { name: "flare", scene: crossstar([lights, 0.85, 5]) },
  ],
}]), "utf8");
console.log("screen-stipple-sample.svg written:", scr.elements.length, "screen dots");

