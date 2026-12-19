/*
 * SIMON-BABY-GRAPHICS-002 — "Constructive Interference No. 1"
 * Geometric abstraction: hard-edge flat fields, strong asymmetry,
 * one engraved texture patch, seeded micro-jitter on the bar group.
 * A different visual language from the sleeve/editorial/engraving work
 * (no type, no motif tiling — pure compositional tension), same identity
 * palette. Deterministic. Run after build:
 *   node examples/baby/graphics/collection/abstraction.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { INK_FUNCTIONS } from "../../../../dist/src/baby/graphics/ink.js";
import { IMPERFECTION_FUNCTIONS } from "../../../../dist/src/baby/graphics/imperfection.js";
import { SVG_FUNCTIONS } from "../../../../dist/src/baby/graphics/svg.js";
import { GEOMETRY_FUNCTIONS } from "../../../../dist/src/baby/graphics/geometry.js";
import { ANIMATION_FUNCTIONS } from "../../../../dist/src/baby/graphics/animation.js";
import { EYES_FUNCTIONS } from "../../../../dist/src/baby/graphics/eyes.js";
import { createBabyGraphicsPreviewHost } from "../../../../dist/src/host/baby-graphics-preview.js";

const ALL = [...INK_FUNCTIONS, ...IMPERFECTION_FUNCTIONS, ...SVG_FUNCTIONS, ...GEOMETRY_FUNCTIONS, ...ANIMATION_FUNCTIONS, ...EYES_FUNCTIONS];
const call = (name, args) => ALL.find((f) => f.name === name).impl(args, {});

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "..", "out", "collection");
fs.mkdirSync(outDir, { recursive: true });

const W = 1200, H = 900;
const PAPER = "#f2ede2";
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

// golden-section horizon at 0.618 * 900 = 556
const HORIZON = 556;

// seeded micro-jitter for the bar group (fingerprints on the "mechanical" parts)
const jitter = call("gfx.jitter_pts", [
  Array.from({ length: 7 }, (_, i) => ({ x: 120 + i * 34, y: 760 })),
  2.5, 20261219,
]);

const bars = jitter.map((p, i) => el({
  shape: "rect", x: p.x, y: p.y - (i % 3) * 26, width: 18, height: 90 + (i % 3) * 26,
  fill: INK, opacity: 0.92,
}));

// one engraved texture patch (the printmaking DNA in an abstract field)
const patch = call("gfx.ink_hatch", [
  [{ x: 950, y: 704 }, { x: 1300, y: 704 }, { x: 1300, y: 1000 }, { x: 950, y: 1000 }],
  0.55, 42, 9, 1.2, 4242,
]);

const front = {
  kind: "art", width: W, height: H, background: PAPER,
  layers: [
    { name: "fields", scene: { kind: "scene", background: PAPER, elements: [
      // navy field right of centre, hard edge
      el({ shape: "rect", x: 640, y: 0, width: 380, height: HORIZON, fill: NAVY }),
      // rust vertical band entering from the left edge (deliberate bleed)
      el({ shape: "rect", x: -40, y: 120, width: 170, height: 780, fill: RUST }),
      // ochre disc crossing the horizon (the one curved form)
      el({ shape: "circle", cx: 640, cy: HORIZON, r: 132, fill: OCHRE, opacity: 0.95 }),
      // paper notch cut into the navy field (negative-space figure)
      el({ shape: "rect", x: 856, y: 96, width: 164, height: 164, fill: PAPER }),
    ] } },
    { name: "rules", scene: { kind: "scene", background: PAPER, elements: [
      // thin construction rules along the horizon and one vertical
      el({ shape: "line", x1: 0, y1: HORIZON, x2: W, y2: HORIZON, strokeWidth: 2, stroke: INK }),
      el({ shape: "line", x1: 640, y1: 0, x2: 640, y2: H, strokeWidth: 1, stroke: INK, opacity: 0.5 }),
      el({ shape: "line", x1: 176, y1: 120, x2: 176, y2: 856, strokeWidth: 1, stroke: PAPER, opacity: 0.7 }),
    ] } },
    { name: "texture", scene: { kind: "scene", background: PAPER, elements: patch.elements } },
    { name: "bars", scene: { kind: "scene", background: PAPER, elements: bars } },
  ],
};

/* export + preview + analysis */
const host = createBabyGraphicsPreviewHost();
const svg = call("gfx.art_svg", [front]);
fs.writeFileSync(path.join(outDir, "abstraction-01.svg"), svg, "utf8");
const scaleTo480 = { a: 0.4, b: 0, c: 0, d: 0.4, tx: 0, ty: 0 };
const scaledLayers = front.layers.map((l) => ({
  name: l.name,
  scene: call("gfx.transform_scene", [l.scene, scaleTo480]),
}));
const png = host.executors["gfx.render_art_preview_png"](
  ["abstraction-01", { ...front, width: 480, height: 360, layers: scaledLayers }, 480, 360],
);
fs.writeFileSync(path.join(outDir, "abstraction-01.png"), png.png);

const flat = { kind: "scene", background: PAPER, elements: front.layers.flatMap((l) => [...l.scene.elements]) };
const analysis = {
  analysis: call("gfx.analyse_scene", [flat, "abstraction-01"]),
  clipped: call("gfx.clipped_indices", [flat, W, H]),
  stats: call("gfx.scene_stats", [flat]),
};
fs.writeFileSync(path.join(outDir, "abstraction-01-analysis.json"), JSON.stringify(analysis, null, 2) + "\n", "utf8");
console.log("wrote out/collection/abstraction-01.{svg,png}, abstraction-01-analysis.json");
