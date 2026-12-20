/*
 * Sample generator (committed reproducibility: every committed sample SVG
 * regenerates byte-identically from this file). Original probe: sb-tpc-sample.mjs
 */
import { PIXEL_FUNCTIONS } from "../../../../../dist/src/baby/graphics/pixel.js";
import { OPTICS_FUNCTIONS } from "../../../../../dist/src/baby/graphics/optics.js";
import { FIELD_FUNCTIONS } from "../../../../../dist/src/baby/graphics/field.js";
import { SVG_FUNCTIONS } from "../../../../../dist/src/baby/graphics/svg.js";
import fs from "node:fs";
const find = (t, n) => t.find((f) => f.name === n).impl;
const plasma = find(PIXEL_FUNCTIONS, "gfx.pixel_plasma");
const tonecurve = find(OPTICS_FUNCTIONS, "gfx.optics_tonecurve");
const phyllotaxis = find(FIELD_FUNCTIONS, "gfx.field_phyllotaxis");
const artSvg = find(SVG_FUNCTIONS, "gfx.art_svg");
const region = [{ x: 30, y: 30 }, { x: 370, y: 30 }, { x: 370, y: 370 }, { x: 30, y: 370 }];
const pl = plasma([region, 5, 22, "#1c3f6e", "#e8b83a", 3]);
const phy = phyllotaxis([600, 200, 260, 300, 3]);
const toned = tonecurve([phy, "scurve", 0.6, 3]);
fs.writeFileSync("../../out/collection/plasma-phyllotaxis-sample.svg", artSvg([{
  kind: "art", width: 800, height: 400, background: "#f2ede2",
  layers: [
    { name: "plasma", scene: pl },
    { name: "phyllotaxis", scene: toned },
  ],
}]), "utf8");
console.log("plasma-phyllotaxis-sample.svg written:", pl.elements.length, "plasma cells +", phy.elements.length, "seeds");


