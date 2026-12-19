/*
 * Sample generator (committed reproducibility: every committed sample SVG
 * regenerates byte-identically from this file). Original probe: sb-of-sample.mjs
 */
import { OPTICS_FUNCTIONS } from "../../../../../dist/src/baby/graphics/optics.js";
import { FIELD_FUNCTIONS } from "../../../../../dist/src/baby/graphics/field.js";
import { SVG_FUNCTIONS } from "../../../../../dist/src/baby/graphics/svg.js";
import fs from "node:fs";
const find = (t, n) => t.find((f) => f.name === n).impl;
const duotone = find(OPTICS_FUNCTIONS, "gfx.optics_duotone");
const grain = find(OPTICS_FUNCTIONS, "gfx.optics_grain");
const flow = find(FIELD_FUNCTIONS, "gfx.field_flow");
const artSvg = find(SVG_FUNCTIONS, "gfx.art_svg");
const tri = [{ x: 30, y: 30 }, { x: 370, y: 60 }, { x: 200, y: 360 }];
const quad = [{ x: 430, y: 40 }, { x: 770, y: 40 }, { x: 770, y: 370 }, { x: 430, y: 370 }];
const duo = duotone([tri, 0.15, 0.95, "#1c3f6e", "#c24a22", 12, 7]);
const flowScene = flow([quad, 90, 14, 55, 21]);
const art = {
  kind: "art", width: 800, height: 400, background: "#f2ede2",
  layers: [
    { name: "duotone", scene: duo },
    { name: "flow", scene: grain([flowScene, 0.35, 5]) },
  ],
};
fs.writeFileSync("../../out/collection/optics-field-sample.svg", artSvg([art]), "utf8");
console.log("optics-field-sample.svg:", duo.elements.length, "duotone cells +", flowScene.elements.length, "flow traces (grained)");

