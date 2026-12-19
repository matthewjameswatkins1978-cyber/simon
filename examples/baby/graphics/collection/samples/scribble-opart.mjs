/*
 * Sample generator (committed reproducibility: every committed sample SVG
 * regenerates byte-identically from this file). Original probe: sb-sos-sample.mjs
 */
import { INK_FUNCTIONS } from "../../../../../dist/src/baby/graphics/ink.js";
import { GEOMETRY_FUNCTIONS } from "../../../../../dist/src/baby/graphics/geometry.js";
import { PIGMENT_FUNCTIONS } from "../../../../../dist/src/baby/graphics/pigment.js";
import { SVG_FUNCTIONS } from "../../../../../dist/src/baby/graphics/svg.js";
import fs from "node:fs";
const find = (t, n) => t.find((f) => f.name === n).impl;
const scribble = find(INK_FUNCTIONS, "gfx.ink_scribble");
const opart = find(GEOMETRY_FUNCTIONS, "gfx.geometry_opart");
const smudge = find(PIGMENT_FUNCTIONS, "gfx.pigment_smudge");
const artSvg = find(SVG_FUNCTIONS, "gfx.art_svg");
const region = [{ x: 30, y: 30 }, { x: 370, y: 40 }, { x: 360, y: 370 }, { x: 40, y: 360 }];
const sc = scribble([region, 0.55, 160, 11]);
const op = opart([600, 200, 165, 16, 0.9, 11, 3]);
const sm = smudge([{
  kind: "scene", background: "#f6f1e7",
  elements: [...sc.elements, ...op.elements],
}, 0.45, 5]);
fs.writeFileSync("../../out/collection/scribble-opart-sample.svg", artSvg([{
  kind: "art", width: 800, height: 400, background: "#f6f1e7",
  layers: [{ name: "smudged", scene: sm }],
}]), "utf8");
console.log("scribble-opart-sample.svg written");

