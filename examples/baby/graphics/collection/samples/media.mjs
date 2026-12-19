/*
 * Sample generator (committed reproducibility: every committed sample SVG
 * regenerates byte-identically from this file). Original probe: sb-media-sample.mjs
 */
import { PIXEL_FUNCTIONS } from "../../../../../dist/src/baby/graphics/pixel.js";
import { PIGMENT_FUNCTIONS } from "../../../../../dist/src/baby/graphics/pigment.js";
import { SVG_FUNCTIONS } from "../../../../../dist/src/baby/graphics/svg.js";
import fs from "node:fs";

const find = (t, n) => t.find((f) => f.name === n).impl;
const dither = find(PIXEL_FUNCTIONS, "gfx.pixel_dither");
const charcoal = find(PIGMENT_FUNCTIONS, "gfx.pigment_charcoal");
const artSvg = find(SVG_FUNCTIONS, "gfx.art_svg");

const tri = [{ x: 30, y: 30 }, { x: 370, y: 60 }, { x: 200, y: 360 }];
const quad = [{ x: 420, y: 40 }, { x: 760, y: 40 }, { x: 760, y: 370 }, { x: 420, y: 370 }];

const ditherScene = { kind: "scene", background: "#f2ede2", elements: dither([tri, 0.15, 0.95, 12, 7]).elements };
const charcoalScene = { kind: "scene", background: "#f2ede2", elements: charcoal([quad, 0.55, 26, 11]).elements };
const art = {
  kind: "art", width: 800, height: 400, background: "#f2ede2",
  layers: [
    { name: "dither", scene: ditherScene },
    { name: "charcoal", scene: charcoalScene },
  ],
};
fs.writeFileSync("../../out/collection/media-sample.svg", artSvg([art]), "utf8");
console.log("media-sample.svg written:", ditherScene.elements.length, "dither cells +", charcoalScene.elements.length, "charcoal marks");

