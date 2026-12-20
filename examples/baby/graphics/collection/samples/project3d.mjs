/*
 * Sample generator (committed reproducibility: every committed sample SVG
 * regenerates byte-identically from this file). Original probe: sb-p3d-sample.mjs
 */
import { VECTOR_FUNCTIONS } from "../../../../../dist/src/baby/graphics/vector.js";
import { SVG_FUNCTIONS } from "../../../../../dist/src/baby/graphics/svg.js";
import fs from "node:fs";
const find = (t, n) => t.find((f) => f.name === n).impl;
const p3d = find(VECTOR_FUNCTIONS, "gfx.vector_project3d");
const artSvg = find(SVG_FUNCTIONS, "gfx.art_svg");
const elements = [
  ...p3d([200, 200, 150, 35, 22, "box", "#c24a22", 5]).elements,
  ...p3d([500, 220, 160, -20, 15, "pyramid", "#1c3f6e", 5]).elements,
  ...p3d([660, 300, 130, 60, -15, "prism", "#d98e32", 5]).elements,
];
fs.writeFileSync("../../out/collection/project3d-sample.svg", artSvg([{
  kind: "art", width: 800, height: 440, background: "#f6f1e7",
  layers: [{ name: "solids", scene: { kind: "scene", background: "#f6f1e7", elements } }],
}]), "utf8");
console.log("project3d-sample.svg written:", elements.length, "faces");

