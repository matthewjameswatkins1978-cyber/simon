/*
 * SIMON-BABY-GRAPHICS-001 — Stage B demonstration generator.
 *
 * Composes the eight curated recipes into:
 *   out/editorial-illustration.svg  — original layered editorial illustration
 *                                     (Ink + Press + Vector/Turtle + type)
 *   out/signal-frames/frame-XX.svg  — 24 fps composition driven by an
 *                                     external keyframe signal (6 frames)
 *   out/analysis.json               — Artificial Eyes reports + preview stats
 *
 * Deterministic: fixed seeds everywhere. Run after `npm run build`:
 *   node examples/baby/graphics/generate.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { INK_FUNCTIONS } from "../../../dist/src/baby/graphics/ink.js";
import { PRESS_FUNCTIONS } from "../../../dist/src/baby/graphics/press.js";
import { VECTOR_FUNCTIONS } from "../../../dist/src/baby/graphics/vector.js";
import { GEOMETRY_FUNCTIONS } from "../../../dist/src/baby/graphics/geometry.js";
import { SVG_FUNCTIONS } from "../../../dist/src/baby/graphics/svg.js";
import { ANIMATION_FUNCTIONS } from "../../../dist/src/baby/graphics/animation.js";
import { EYES_FUNCTIONS } from "../../../dist/src/baby/graphics/eyes.js";

const ALL = [...INK_FUNCTIONS, ...PRESS_FUNCTIONS, ...VECTOR_FUNCTIONS, ...GEOMETRY_FUNCTIONS, ...SVG_FUNCTIONS, ...ANIMATION_FUNCTIONS, ...EYES_FUNCTIONS];
const call = (name, args) => ALL.find((f) => f.name === name).impl(args, {});

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "out");
const frameDir = path.join(outDir, "signal-frames");
fs.mkdirSync(frameDir, { recursive: true });

const W = 800, H = 1000;

/* ---------- editorial illustration (layered art) ---------- */

// botanical engraving: L-system plant, scaled and placed by affine bake
const plant = call("gfx.vector_lsystem", ["X", [
  { from: "X", to: "F[+X][-X]FX" },
  { from: "F", to: "FF" },
], 4, 22, 26, 20261218]);
const place = (sc, s, tx, ty) =>
  call("gfx.transform_scene", [sc, { a: s, b: 0, c: 0, d: s, tx, ty }]);

const figurePlant = place(plant, 0.5, 430, 780); // clear of the body copy (visual review)
const smallPlant = place(plant, 0.28, 610, 800);

// hatched ground / hill
// lighter ground: single tone layer, finer pen (visual review: the mass was too heavy)
const groundHatch = call("gfx.ink_hatch", [
  [{ x: 0, y: 780 }, { x: 800, y: 745 }, { x: 800, y: 1000 }, { x: 0, y: 1000 }],
  0.3, 18, 8, 1.0, 31337,
]);
const hatchEls = groundHatch.elements;

// woodcut sun block
const sunBlock = call("gfx.press_woodcut", [
  [{ x: 560, y: 60 }, { x: 720, y: 60 }, { x: 720, y: 220 }, { x: 560, y: 220 }],
  0.72, 10, 35, 2.2, 777,
]);

// stipple atmosphere
// atmosphere sits in the mid field only: the headline area stays clean (visual review)
const air = call("gfx.ink_stipple", [
  [{ x: 60, y: 300 }, { x: 740, y: 280 }, { x: 700, y: 620 }, { x: 120, y: 640 }],
  0.18, 10, 4242,
]);

// typography layer: headline, deck, rules (canonical std.scene element shape)
const el = (fields) => ({
  shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0,
  width: 0, height: 0, strokeWidth: 1.5, size: 14, opacity: 1,
  fill: "none", stroke: "none", content: "", transform: "", points: [],
  ...fields,
});
const type = {
  kind: "scene", background: "#f4efe4",
  elements: [
    el({ shape: "text", x: 60, y: 120, size: 64, content: "The Printed Garden", fill: "#191410" }),
    el({ shape: "text", x: 62, y: 164, size: 22, content: "plates, seeds and presswork — a field guide", fill: "#4a3f33" }),
    el({ shape: "line", x1: 60, y1: 190, x2: 740, y2: 190, strokeWidth: 4, stroke: "#c23a22" }),
    el({ shape: "rect", x: 40, y: 916, width: 470, height: 38, fill: "#f4efe4" }),
    el({ shape: "text", x: 60, y: 940, size: 16, content: "engraved from seed 20261218 · simon baby graphics", fill: "#6b5d4d" }),
    el({ shape: "rect", x: 60, y: 230, width: 12, height: 420, fill: "#c23a22", opacity: 0.9 }),
    el({ shape: "text", x: 92, y: 262, size: 18, content: "I. Seed", fill: "#191410" }),
    el({ shape: "text", x: 92, y: 296, size: 18, content: "II. Plate", fill: "#191410" }),
    el({ shape: "text", x: 92, y: 330, size: 18, content: "III. Press", fill: "#191410" }),
    el({ shape: "text", x: 92, y: 364, size: 18, content: "IV. Print", fill: "#191410" }),
    el({ shape: "line", x1: 92, y1: 392, x2: 300, y2: 392, strokeWidth: 1, stroke: "#6b5d4d", opacity: 0.6 }),
    el({ shape: "text", x: 92, y: 424, size: 15, content: "cross-hatched shade obeys the tone it is given;", fill: "#4a3f33" }),
    el({ shape: "text", x: 92, y: 450, size: 15, content: "every wobble in the line is the same wobble", fill: "#4a3f33" }),
    el({ shape: "text", x: 92, y: 476, size: 15, content: "tomorrow — seeded, never random.", fill: "#4a3f33" }),
    el({ shape: "circle", cx: 690, cy: 880, r: 34, fill: "#e8b83a" }),
    el({ shape: "line", x1: 668, y1: 880, x2: 712, y2: 880, strokeWidth: 2.5, stroke: "#191410" }),
    el({ shape: "line", x1: 690, y1: 858, x2: 690, y2: 902, strokeWidth: 2.5, stroke: "#191410" }),
  ],
};

const art = {
  kind: "art", width: W, height: H, background: "#f4efe4",
  layers: [
    { name: "atmosphere", scene: air },
    { name: "sun-block", scene: sunBlock },
    { name: "figure-ink", scene: { kind: "scene", background: "#f4efe4", elements: [...figurePlant.elements, ...smallPlant.elements] } },
    { name: "hatch-shade", scene: { kind: "scene", background: "#f4efe4", elements: hatchEls } },
    { name: "typography", scene: type },
  ],
};
const illustrationSvg = call("gfx.art_svg", [art]);
fs.writeFileSync(path.join(outDir, "editorial-illustration.svg"), illustrationSvg, "utf8");

/* ---------- signal-driven animated composition (24 fps, 6 frames) ---------- */

// external signal: a bounded keyframe track (what baby.connect routes in)
const signal = [
  { frame: 0, value: 0, ease: "cosine" },
  { frame: 24, value: 1, ease: "cosine" },
  { frame: 48, value: 0.25, ease: "linear" },
  { frame: 72, value: 1, ease: "hold" },
  { frame: 96, value: 0, ease: "cosine" },
];
const motif = call("gfx.geometry_wallpaper", [
  [{ x: 34, y: 0 }, { x: 58, y: 42 }, { x: 10, y: 42 }],
  "p6m", 110, 3, "#1c3f6e", 909,
]);
const frameSummaries = [];
for (let i = 0; i < 6; i++) {
  const frame = i * 16; // 24 fps -> frames 0,16,32,48,64,80
  const v = call("gfx.keyframe_value", [signal, frame]);
  const angle = v * 40;
  const s = 0.8 + v * 0.45;
  const rad = (angle * Math.PI) / 180;
  // rotate + scale about the canvas centre (affine bake; stays editable)
  // rotate about the motif centre (165,140), translate to canvas centre (300,300)
  const mcx = 165, mcy = 140, ccx = 300, ccy = 300;
  const a = s * Math.cos(rad), b = s * Math.sin(rad);
  const scene = call("gfx.transform_scene", [motif, {
    a, b, c: -b, d: a,
    tx: ccx - (a * mcx - b * mcy), ty: ccy - (b * mcx + a * mcy),
  }]);
  const svg = call("gfx.scene_svg", [scene, 600, 600]);
  fs.writeFileSync(path.join(frameDir, `frame-${String(i).padStart(2, "0")}.svg`), svg, "utf8");
  frameSummaries.push({ frame, signalValue: v, stats: call("gfx.scene_stats", [scene]) });
}

/* ---------- Artificial Eyes ---------- */

// flatten the illustration for analysis (single graphic_scene view)
const flat = {
  kind: "scene", background: "#f4efe4",
  elements: art.layers.flatMap((l) => [...l.scene.elements]),
};
fs.writeFileSync(path.join(outDir, "editorial-scene.json"), JSON.stringify(flat, null, 2) + "\n", "utf8"); // editable intermediate (analysis view)
fs.writeFileSync(path.join(outDir, "editorial-art.json"), JSON.stringify(art, null, 2) + "\n", "utf8"); // layered composite for the raster preview
const illustrationReport = call("gfx.analyse_scene", [flat, "editorial-illustration"]);
const motifReport = call("gfx.analyse_scene", [motif, "signal-motif"]);
const analysis = {
  note: "Artificial Eyes reports: separate labelled metrics, never a single quality score",
  subjects: {
    "editorial-illustration": illustrationReport,
    "signal-motif": motifReport,
  },
  signalFrames: frameSummaries,
};
fs.writeFileSync(path.join(outDir, "analysis.json"), JSON.stringify(analysis, null, 2) + "\n", "utf8");

console.log("wrote:", path.join(outDir, "editorial-illustration.svg"));
console.log("wrote:", frameDir, "(6 frames)");
console.log("wrote:", path.join(outDir, "analysis.json"));
