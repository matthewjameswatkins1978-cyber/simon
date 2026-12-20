/*
 * SIMON-BABY-GRAPHICS-002 — "Growth Study: twelve specimens"
 * Generative composition: a botanical specimen sheet — twelve L-system
 * growths from ONE seed family, varied rules/angles/depths, each placed
 * and scaled in its plate cell with a specimen tick and index.
 * Organic forms dominate (a different language again: no flat fields,
 * no motif tiling). Seeded variation is the subject itself.
 * Deterministic. Run after build:
 *   node examples/baby/graphics/collection/growth.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { INK_FUNCTIONS } from "../../../../dist/src/baby/graphics/ink.js";
import { VECTOR_FUNCTIONS } from "../../../../dist/src/baby/graphics/vector.js";
import { SVG_FUNCTIONS } from "../../../../dist/src/baby/graphics/svg.js";
import { ANIMATION_FUNCTIONS } from "../../../../dist/src/baby/graphics/animation.js";
import { EYES_FUNCTIONS } from "../../../../dist/src/baby/graphics/eyes.js";
import { createBabyGraphicsPreviewHost } from "../../../../dist/src/host/baby-graphics-preview.js";

const ALL = [...INK_FUNCTIONS, ...VECTOR_FUNCTIONS, ...SVG_FUNCTIONS, ...ANIMATION_FUNCTIONS, ...EYES_FUNCTIONS];
const call = (name, args) => ALL.find((f) => f.name === name).impl(args, {});

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "..", "out", "collection");
fs.mkdirSync(outDir, { recursive: true });

const W = 1400, H = 1000;
const PAPER = "#f6f1e7";
const INK = "#22331f";
const RUST = "#c24a22";

const el = (fields) => ({
  shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0,
  width: 0, height: 0, strokeWidth: 1.5, size: 14, opacity: 1,
  fill: "none", stroke: "none", content: "", transform: "", points: [],
  ...fields,
});

// twelve parameter sets — one family, visible variation
const RULES = [
  [{ from: "F", to: "F[+F]F[-F]F" }],
  [{ from: "X", to: "F[+X][-X]FX" }],
  [{ from: "F", to: "FF-[-F+F]+[+F-F]" }],
  [{ from: "F", to: "F[+F]F" }],
];
const specimens = [];
for (let i = 0; i < 12; i++) {
  const rules = RULES[i % RULES.length];
  const iters = 2 + (i % 2); // 2..3 depth keeps each specimen under the plate cap
  const angle = 14 + (i * 5) % 26;
  // axiom must be drawn by the rules: only the X-rule set defines X
  const usesX = rules.some((r) => r.from === "X");
  const plant = call("gfx.vector_lsystem", [
    usesX ? "X" : "F", rules, iters, angle, 30, 20261219 + i * 17,
  ]);
  // scale + place each specimen into its plate cell (4 cols x 3 rows)
  const col = i % 4, row = Math.floor(i / 4);
  const cellX = 130 + col * 320, cellY = 258 + row * 205;
  const placed = call("gfx.transform_scene", [plant, {
    a: 0.62, b: 0, c: 0, d: 0.62, tx: cellX, ty: cellY + 150,
  }]);
  specimens.push({
    label: String(i + 1).padStart(2, "0"),
    scene: placed,
    cellX, cellY,
  });
}

const specimenRows = [0, 1, 2].map((r) =>
  specimens.slice(r * 4, r * 4 + 4).flatMap((s) => [...s.scene.elements]),
);
const plateLayer = specimens.map((s) => el({
  shape: "line", x1: s.cellX - 70, y1: s.cellY + 152, x2: s.cellX - 20, y2: s.cellY + 152,
  strokeWidth: 1.5, stroke: RUST,
})).concat(specimens.map((s) => el({
  shape: "text", x: s.cellX - 70, y: s.cellY + 140, size: 17, content: s.label, fill: "#6b5d4d",
})));

// stipple soil drift along the bottom (sparse, organic)
const soil = call("gfx.ink_stipple", [
  [{ x: 60, y: 890 }, { x: 1340, y: 868 }, { x: 1340, y: 935 }, { x: 60, y: 945 }],
  0.16, 12, 909,
]);

const art = {
  kind: "art", width: W, height: H, background: PAPER,
  layers: [
    { name: "soil", scene: { kind: "scene", background: PAPER, elements: soil.elements } },
    { name: "specimens-r1", scene: { kind: "scene", background: PAPER, elements: specimenRows[0] } },
    { name: "specimens-r2", scene: { kind: "scene", background: PAPER, elements: specimenRows[1] } },
    { name: "specimens-r3", scene: { kind: "scene", background: PAPER, elements: specimenRows[2] } },
    { name: "plate-type", scene: { kind: "scene", background: PAPER, elements: [
      el({ shape: "text", x: 84, y: 120, size: 58, content: "GROWTH STUDY", fill: INK }),
      el({ shape: "text", x: 86, y: 168, size: 24, content: "twelve specimens from one seed family", fill: "#6b5d4d" }),
      el({ shape: "line", x1: 86, y1: 196, x2: 620, y2: 196, strokeWidth: 3, stroke: RUST }),
      ...plateLayer,
      el({ shape: "text", x: 86, y: 962, size: 18, content: "rules varied · seeds 20261219+n·17 · one press", fill: "#6b5d4d" }),
    ] } },
  ],
};

/* export + preview + analysis */
const host = createBabyGraphicsPreviewHost();
const svg = call("gfx.art_svg", [art]);
fs.writeFileSync(path.join(outDir, "growth-study.svg"), svg, "utf8");
const scaleTo = { a: 0.36, b: 0, c: 0, d: 0.36, tx: 0, ty: 0 };
const scaledLayers = art.layers.map((l) => ({
  name: l.name,
  scene: call("gfx.transform_scene", [l.scene, scaleTo]),
}));
const png = host.executors["gfx.render_art_preview_png"](
  ["growth-study", { ...art, width: 504, height: 360, layers: scaledLayers }, 504, 360],
);
fs.writeFileSync(path.join(outDir, "growth-study.png"), png.png);

const flat = { kind: "scene", background: PAPER, elements: art.layers.flatMap((l) => [...l.scene.elements]) };
const analysis = {
  analysis: call("gfx.analyse_scene", [flat, "growth-study"]),
  clipped: call("gfx.clipped_indices", [flat, W, H]),
  stats: call("gfx.scene_stats", [flat]),
};
fs.writeFileSync(path.join(outDir, "growth-study-analysis.json"), JSON.stringify(analysis, null, 2) + "\n", "utf8");
console.log("wrote out/collection/growth-study.{svg,png}, growth-study-analysis.json");
