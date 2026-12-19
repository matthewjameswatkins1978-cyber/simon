/*
 * Sample generator (committed reproducibility: every committed sample SVG
 * regenerates byte-identically from this file). Original probe: sb-es-sample.mjs
 */
import { INK_FUNCTIONS } from "../../../../../dist/src/baby/graphics/ink.js";
import { VECTOR_FUNCTIONS } from "../../../../../dist/src/baby/graphics/vector.js";
import { SVG_FUNCTIONS } from "../../../../../dist/src/baby/graphics/svg.js";
import fs from "node:fs";
const find = (t, n) => t.find((f) => f.name === n).impl;
const engrave = find(INK_FUNCTIONS, "gfx.ink_engrave");
const specimen = find(VECTOR_FUNCTIONS, "gfx.vector_specimen");
const artSvg = find(SVG_FUNCTIONS, "gfx.art_svg");
const region = [{ x: 20, y: 20 }, { x: 460, y: 40 }, { x: 440, y: 360 }, { x: 40, y: 340 }];
const art = {
  kind: "art", width: 1400, height: 1250, background: "#f6f1e7",
  layers: [
    { name: "engrave", scene: { kind: "scene", background: "#f6f1e7", elements: engrave([region, 0.08, 1, 24, 14, 9]).elements } },
    { name: "specimen", scene: specimen(["R", "The Roman", "#c24a22", "#191410", "#f6f1e7", 20261219]).layers[0].scene },
  ],
};
fs.writeFileSync("../../out/collection/engrave-specimen-sample.svg", artSvg([art]), "utf8");
console.log("engrave-specimen-sample.svg written");

