/*
 * Sample generator (committed reproducibility: every committed sample SVG
 * regenerates byte-identically from this file). Original probe: sb-wd-sample.mjs
 */
import { PIGMENT_FUNCTIONS } from "../../../../../dist/src/baby/graphics/pigment.js";
import { FIELD_FUNCTIONS } from "../../../../../dist/src/baby/graphics/field.js";
import { SVG_FUNCTIONS } from "../../../../../dist/src/baby/graphics/svg.js";
import fs from "node:fs";
const find = (t, n) => t.find((f) => f.name === n).impl;
const wash = find(PIGMENT_FUNCTIONS, "gfx.pigment_wash");
const dla = find(FIELD_FUNCTIONS, "gfx.field_dla");
const artSvg = find(SVG_FUNCTIONS, "gfx.art_svg");
const region = [{ x: 40, y: 40 }, { x: 330, y: 70 }, { x: 300, y: 330 }, { x: 70, y: 300 }];
const art = {
  kind: "art", width: 800, height: 400, background: "#f6f1e7",
  layers: [
    { name: "wash", scene: { kind: "scene", background: "#f6f1e7", elements: wash([region, 0.7, 5, 33]).elements } },
    { name: "dla", scene: { kind: "scene", background: "#f6f1e7", elements: dla([64, 300, 5]).elements } },
  ],
};
fs.writeFileSync("../../out/collection/wash-dla-sample.svg", artSvg([art]), "utf8");
console.log("wash-dla-sample.svg written");

