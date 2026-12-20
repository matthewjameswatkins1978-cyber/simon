/*
 * Sample generator (committed reproducibility: every committed sample SVG
 * regenerates byte-identically from this file). Original probe: sb-cvp-sample.mjs
 */
import { PIXEL_FUNCTIONS } from "../../../../../dist/src/baby/graphics/pixel.js";
import { OPTICS_FUNCTIONS } from "../../../../../dist/src/baby/graphics/optics.js";
import { VECTOR_FUNCTIONS } from "../../../../../dist/src/baby/graphics/vector.js";
import { SVG_FUNCTIONS } from "../../../../../dist/src/baby/graphics/svg.js";
import fs from "node:fs";
const find = (t, n) => t.find((f) => f.name === n).impl;
const charset = find(PIXEL_FUNCTIONS, "gfx.pixel_charset");
const vignette = find(OPTICS_FUNCTIONS, "gfx.optics_vignette");
const poster = find(VECTOR_FUNCTIONS, "gfx.vector_poster");
const artSvg = find(SVG_FUNCTIONS, "gfx.art_svg");
const region = [{ x: 30, y: 30 }, { x: 360, y: 30 }, { x: 360, y: 370 }, { x: 30, y: 370 }];
const cs = { kind: "scene", background: "#f2ede2", elements: charset([region, 0.12, 1, 26, 3]).elements };
const posterArt = poster(["NOCTURNE", "an evening of printed sound", "#c24a22", "#191410", "#f2ede2", 12]);
const vig = vignette([cs, 0.7, 5]);
fs.writeFileSync("../../out/collection/charset-poster-sample.svg", artSvg([{
  kind: "art", width: 1300, height: 1200, background: "#f2ede2",
  layers: [
    { name: "charset-vignette", scene: { kind: "scene", background: "#f2ede2", width: 0, height: 0, elements: [...vig.elements] } },
    { name: "poster", scene: posterArt.layers[0].scene },
    { name: "poster-type", scene: posterArt.layers[1].scene },
  ],
}]), "utf8");
console.log("charset-poster-sample.svg written");

