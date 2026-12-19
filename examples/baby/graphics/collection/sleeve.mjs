/*
 * SIMON-BABY-GRAPHICS-002 — "Harmonic Engraving" record sleeve package.
 *
 * The album Matthew approved as cover-quality gets a full 12" sleeve:
 *   out/collection/sleeve-front.svg / .png  — cover: title lockup, the p6m
 *     motif as focal mass with a deliberate edge bleed, harmonic halo,
 *     cross-hatch band, negative space upper-left
 *   out/collection/sleeve-back.svg / .png   — tracklist typography for the
 *     four printmaking stages, credits, stipple panel, woodcut colophon
 *   out/collection/sleeve-analysis.json    — Artificial Eyes for both faces
 *
 * Faces are LAYERED art composites (editable groups per art_svg); the
 * clip detector records the front's deliberate motif bleed as an informed
 * art-direction decision, not an accident.
 *
 * Composition aims (Priority 1): focal hierarchy, deliberate negative
 * space, variation between faces — fingerprints kept (seeded imperfection),
 * not sterile polish. Deterministic. Run after build:
 *   node examples/baby/graphics/collection/sleeve.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { INK_FUNCTIONS } from "../../../../dist/src/baby/graphics/ink.js";
import { PRESS_FUNCTIONS } from "../../../../dist/src/baby/graphics/press.js";
import { GEOMETRY_FUNCTIONS } from "../../../../dist/src/baby/graphics/geometry.js";
import { SVG_FUNCTIONS } from "../../../../dist/src/baby/graphics/svg.js";
import { ANIMATION_FUNCTIONS } from "../../../../dist/src/baby/graphics/animation.js";
import { EYES_FUNCTIONS } from "../../../../dist/src/baby/graphics/eyes.js";
import { createBabyGraphicsPreviewHost } from "../../../../dist/src/host/baby-graphics-preview.js";

const ALL = [...INK_FUNCTIONS, ...PRESS_FUNCTIONS, ...GEOMETRY_FUNCTIONS, ...SVG_FUNCTIONS, ...ANIMATION_FUNCTIONS, ...EYES_FUNCTIONS];
const call = (name, args) => ALL.find((f) => f.name === name).impl(args, {});

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "..", "out", "collection");
fs.mkdirSync(outDir, { recursive: true });

const S = 1200; // 12" sleeve, square
const PAPER = "#f4efe4";
const INK = "#191410";
const RUST = "#c24a22";
const NAVY = "#1c3f6e";
const OCHRE = "#d98e32";

const el = (fields) => ({
  shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0,
  width: 0, height: 0, strokeWidth: 1.5, size: 14, opacity: 1,
  fill: "none", stroke: "none", content: "", transform: "", points: [],
  ...fields,
});
const scene = (elements) => ({ kind: "scene", background: PAPER, elements });

/* ================= FRONT COVER (layered) ================= */

// cross-hatch band: a diagonal field low-right, NOT full bleed — the upper
// left stays paper for the title (deliberate negative space)
const band = call("gfx.ink_hatch", [
  [{ x: 340, y: 1200 }, { x: 1200, y: 420 }, { x: 1200, y: 1200 }],
  0.42, 24, 10, 1.1, 20261219,
]);

// the motif: focal mass lower-right, deliberately bleeding off two edges
const motif = call("gfx.geometry_wallpaper", [
  [{ x: 46, y: 0 }, { x: 78, y: 54 }, { x: 14, y: 54 }],
  "p6m", 150, 4, OCHRE, 20261219,
]);
const motifPlaced = call("gfx.transform_scene", [motif, {
  a: 1.35, b: 0, c: 0, d: 1.35, tx: 690, ty: 560,
}]);

const halo = scene([
  el({ shape: "circle", cx: 880, cy: 830, r: 330, stroke: NAVY, strokeWidth: 3, opacity: 0.9 }),
  el({ shape: "circle", cx: 880, cy: 830, r: 316, stroke: NAVY, strokeWidth: 1.6, opacity: 0.7 }),
  el({ shape: "circle", cx: 880, cy: 830, r: 262, stroke: RUST, strokeWidth: 2, opacity: 0.8 }),
]);

const frontType = scene([
  el({ shape: "text", x: 84, y: 172, size: 104, content: "HARMONIC", fill: INK }),
  el({ shape: "text", x: 84, y: 286, size: 104, content: "ENGRAVING", fill: INK }),
  el({ shape: "line", x1: 86, y1: 330, x2: 560, y2: 330, strokeWidth: 5, stroke: RUST }),
  el({ shape: "text", x: 86, y: 382, size: 30, content: "an engraving in four stages", fill: "#4a3f33" }),
  el({ shape: "text", x: 86, y: 1136, size: 22, content: "SBG-001 · 33⅓ · side a", fill: INK }),
  el({ shape: "line", x1: 86, y1: 1092, x2: 330, y2: 1092, strokeWidth: 2, stroke: INK }),
]);

const frontArt = {
  kind: "art", width: S, height: S, background: PAPER,
  layers: [
    { name: "hatch-band", scene: scene(band.elements) },
    { name: "motif", scene: scene(motifPlaced.elements) },
    { name: "harmonic-halo", scene: halo },
    { name: "typography", scene: frontType },
  ],
};

/* ================= BACK COVER (layered) ================= */

const tracks = [
  ["I", "Seed", "4:12"],
  ["II", "Plate", "5:03"],
  ["III", "Press", "3:48"],
  ["IV", "Print", "6:21"],
];
const backType = [
  el({ shape: "text", x: 84, y: 132, size: 44, content: "HARMONIC ENGRAVING", fill: INK }),
  el({ shape: "line", x1: 86, y1: 168, x2: 660, y2: 168, strokeWidth: 3, stroke: RUST }),
];
let ty = 268;
for (const [num, title, dur] of tracks) {
  backType.push(el({ shape: "text", x: 86, y: ty, size: 26, content: num, fill: RUST }));
  backType.push(el({ shape: "text", x: 150, y: ty, size: 30, content: title, fill: INK }));
  backType.push(el({ shape: "text", x: 600, y: ty, size: 26, content: dur, fill: "#4a3f33" }));
  backType.push(el({ shape: "line", x1: 86, y1: ty + 22, x2: 660, y2: ty + 22, strokeWidth: 1, stroke: "#6b5d4d", opacity: 0.55 }));
  ty += 84;
}
const credits = [
  "engraved from seed 20261219 — plates printed in sequence",
  "cross-hatch · stipple · woodcut · p6m tile, one press",
  "composed by the machine with the rabbit's ink",
  "printed in oklab · pressed at 120 beats",
];
let cy2 = 700;
for (const line of credits) {
  backType.push(el({ shape: "text", x: 86, y: cy2, size: 21, content: line, fill: "#4a3f33" }));
  cy2 += 38;
}
// decorative barcode block (geometric design element)
let bx = 86;
for (let i = 0; i < 22; i++) {
  const w = 4 + ((i * 7) % 5) * 3;
  backType.push(el({ shape: "rect", x: bx, y: 1040, width: w, height: 74, fill: INK }));
  bx += w + 6;
}
backType.push(el({ shape: "text", x: 760, y: 1136, size: 20, content: "sbg-001 · the printed garden series", fill: "#6b5d4d" }));

const stipplePanel = call("gfx.ink_stipple", [
  [{ x: 760, y: 250 }, { x: 1120, y: 250 }, { x: 1120, y: 760 }, { x: 760, y: 760 }],
  0.28, 11, 2468,
]);
const woodcut = call("gfx.press_woodcut", [
  [{ x: 800, y: 860 }, { x: 1080, y: 860 }, { x: 1080, y: 1080 }, { x: 800, y: 1080 }],
  0.72, 5, 42, 5.5, 1357,
]);

const backArt = {
  kind: "art", width: S, height: S, background: PAPER,
  layers: [
    { name: "texture", scene: scene([...stipplePanel.elements, ...woodcut.elements]) },
    { name: "typography", scene: scene(backType) },
  ],
};

/* ================= EXPORT + PREVIEW + ANALYSIS ================= */

const host = createBabyGraphicsPreviewHost();
const scale = ANIMATION_FUNCTIONS.find((f) => f.name === "gfx.transform_scene").impl;
const out = { faces: {} };
for (const [name, art] of [["front", frontArt], ["back", backArt]]) {
  const svg = call("gfx.art_svg", [art]);
  fs.writeFileSync(path.join(outDir, `sleeve-${name}.svg`), svg, "utf8");
  // raster preview scaled 0.4 (1200 -> 480, within the 512 raster bound)
  const scaledLayers = art.layers.map((l) => ({
    name: l.name,
    scene: scale([l.scene, { a: 0.4, b: 0, c: 0, d: 0.4, tx: 0, ty: 0 }], {}),
  }));
  const png = host.executors["gfx.render_art_preview_png"](
    [`sleeve-${name}`, { ...art, width: 480, height: 480, layers: scaledLayers }, 480, 480],
  );
  fs.writeFileSync(path.join(outDir, `sleeve-${name}.png`), png.png);
  // analysis over the flattened face (metrics are measurements, not taste)
  const flat = scene(art.layers.flatMap((l) => [...l.scene.elements]));
  out.faces[name] = {
    analysis: call("gfx.analyse_scene", [flat, `sleeve-${name}`]),
    clipped: call("gfx.clipped_indices", [flat, S, S]),
    stats: call("gfx.scene_stats", [flat]),
  };
}
fs.writeFileSync(path.join(outDir, "sleeve-analysis.json"), JSON.stringify(out, null, 2) + "\n", "utf8");
console.log("wrote out/collection/sleeve-{front,back}.{svg,png}, sleeve-analysis.json");
