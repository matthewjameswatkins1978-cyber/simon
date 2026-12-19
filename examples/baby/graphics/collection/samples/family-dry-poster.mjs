/*
 * Sample generator (committed reproducibility: every committed sample SVG
 * regenerates byte-identically from this file). Original probe: sb-fdp-sample.mjs
 */
import { INK_FUNCTIONS } from "../../../../../dist/src/baby/graphics/ink.js";
import { PIGMENT_FUNCTIONS } from "../../../../../dist/src/baby/graphics/pigment.js";
import { PIXEL_FUNCTIONS } from "../../../../../dist/src/baby/graphics/pixel.js";
import { SVG_FUNCTIONS } from "../../../../../dist/src/baby/graphics/svg.js";
import fs from "node:fs";
const find = (t, n) => t.find((f) => f.name === n).impl;
const fam = find(INK_FUNCTIONS, "gfx.ink_guilloche_family");
const dry = find(PIGMENT_FUNCTIONS, "gfx.pigment_drybrush");
const post = find(PIXEL_FUNCTIONS, "gfx.pixel_posterize");
const artSvg = find(SVG_FUNCTIONS, "gfx.art_svg");
const region = [{ x: 430, y: 40 }, { x: 760, y: 40 }, { x: 760, y: 360 }, { x: 430, y: 360 }];
const art = {
  kind: "art", width: 800, height: 400, background: "#f2ede2",
  layers: [
    { name: "family", scene: fam([200, 200, 165, 11, 5, 88]) },
    { name: "drybrush", scene: dry([region, 0.55, 60, 3]) },
  ],
};
const postArt = {
  kind: "art", width: 800, height: 400, background: "#f2ede2",
  layers: [{ name: "posterize", scene: post([[{ x: 30, y: 30 }, { x: 370, y: 55 }, { x: 200, y: 360 }], 0.1, 1, 5, "#1c3f6e", "#e8b83a", 14, 3]) }],
};
fs.writeFileSync("../../out/collection/family-dry-poster-sample.svg", artSvg([{
  kind: "art", width: 800, height: 400, background: "#f2ede2",
  layers: [
    { name: "family", scene: fam([185, 200, 150, 11, 5, 88]) },
    { name: "drybrush", scene: dry([region, 0.55, 60, 3]) },
    { name: "posterize", scene: post([[{ x: 190, y: 30 }, { x: 330, y: 30 }, { x: 330, y: 150 }, { x: 190, y: 150 }], 0.15, 0.95, 5, "#1c3f6e", "#e8b83a", 11, 3]) },
  ],
}]), "utf8");
console.log("family-dry-poster-sample.svg written");

