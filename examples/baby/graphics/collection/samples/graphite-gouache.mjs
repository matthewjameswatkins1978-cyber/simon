/*
 * Sample generator (committed reproducibility: every committed sample SVG
 * regenerates byte-identically from this file). Original probe: sb-gg-sample.mjs
 */
import { PIGMENT_FUNCTIONS } from "../../../../../dist/src/baby/graphics/pigment.js";
import { SVG_FUNCTIONS } from "../../../../../dist/src/baby/graphics/svg.js";
import fs from "node:fs";
const find = (t, n) => t.find((f) => f.name === n).impl;
const graphite = find(PIGMENT_FUNCTIONS, "gfx.pigment_graphite");
const gouache = find(PIGMENT_FUNCTIONS, "gfx.pigment_gouache");
const artSvg = find(SVG_FUNCTIONS, "gfx.art_svg");
const region = [{ x: 30, y: 30 }, { x: 370, y: 45 }, { x: 350, y: 370 }, { x: 40, y: 355 }];
const region2 = [{ x: 430, y: 30 }, { x: 770, y: 30 }, { x: 770, y: 370 }, { x: 430, y: 370 }];
fs.writeFileSync("../../out/collection/graphite-gouache-sample.svg", artSvg([{
  kind: "art", width: 800, height: 400, background: "#f2ede2",
  layers: [
    { name: "graphite", scene: graphite([region, 0.75, 62, 3.5, 3]) },
    { name: "gouache", scene: gouache([region2, "#1c3f6e", 0.85, 3, 3]) },
  ],
}]), "utf8");
console.log("graphite-gouache-sample.svg written");

