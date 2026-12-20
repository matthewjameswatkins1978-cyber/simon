/*
 * SIMON-BABY-GRAPHICS-002 — "The Quiet Machine" editorial plate
 * Technical-editorial illustration: a printing press drawn as an engraved
 * mechanism diagram — construction lines, hatched metal, callout labels,
 * magazine hierarchy. Different subject (machine, not garden) and layout
 * (hero diagram + callouts, not multi-figure plate) from the first
 * editorial illustration. Deterministic. Run after build:
 *   node examples/baby/graphics/collection/press-plate.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { INK_FUNCTIONS } from "../../../../dist/src/baby/graphics/ink.js";
import { PRESS_FUNCTIONS } from "../../../../dist/src/baby/graphics/press.js";
import { SVG_FUNCTIONS } from "../../../../dist/src/baby/graphics/svg.js";
import { ANIMATION_FUNCTIONS } from "../../../../dist/src/baby/graphics/animation.js";
import { EYES_FUNCTIONS } from "../../../../dist/src/baby/graphics/eyes.js";
import { createBabyGraphicsPreviewHost } from "../../../../dist/src/host/baby-graphics-preview.js";

const ALL = [...INK_FUNCTIONS, ...PRESS_FUNCTIONS, ...SVG_FUNCTIONS, ...ANIMATION_FUNCTIONS, ...EYES_FUNCTIONS];
const call = (name, args) => ALL.find((f) => f.name === name).impl(args, {});

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "..", "out", "collection");
fs.mkdirSync(outDir, { recursive: true });

const W = 900, H = 1200;
const PAPER = "#f6f1e7";
const INK = "#191410";
const RUST = "#c24a22";
const STEEL = "#4a3f33";

const el = (fields) => ({
  shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0,
  width: 0, height: 0, strokeWidth: 1.5, size: 14, opacity: 1,
  fill: "none", stroke: "none", content: "", transform: "", points: [],
  ...fields,
});

/* ---- the press: engraved mechanism diagram ---- */
// platen: the hatched metal slab (left), bed: the angled form (right)
const platen = call("gfx.ink_hatch", [
  [{ x: 150, y: 470 }, { x: 380, y: 470 }, { x: 380, y: 700 }, { x: 150, y: 700 }],
  0.62, 38, 8, 1.2, 20261219,
]);
const bed = call("gfx.ink_hatch", [
  [{ x: 470, y: 640 }, { x: 720, y: 560 }, {x: 720, y: 640 }, { x: 470, y: 720 }],
  0.35, 12, 9, 1.0, 20261219,
]);

const mechanism = [
  // frame: posts and beam (hollow, heavy stroke)
  el({ shape: "rect", x: 120, y: 380, width: 30, height: 420, fill: "none", stroke: INK, strokeWidth: 3.5 }),
  el({ shape: "rect", x: 400, y: 380, width: 30, height: 420, fill: "none", stroke: INK, strokeWidth: 3.5 }),
  el({ shape: "rect", x: 120, y: 350, width: 310, height: 30, fill: "none", stroke: INK, strokeWidth: 3.5 }),
  // platen slab outline over the hatch
  el({ shape: "rect", x: 150, y: 470, width: 230, height: 230, fill: "none", stroke: INK, strokeWidth: 2.5 }),
  // screw + handle wheel
  el({ shape: "line", x1: 265, y1: 380, x2: 265, y2: 470, strokeWidth: 6, stroke: INK }),
  el({ shape: "circle", cx: 265, cy: 340, r: 46, fill: "none", stroke: INK, strokeWidth: 3 }),
  el({ shape: "line", x1: 219, y1: 340, x2: 311, y2: 340, strokeWidth: 2, stroke: INK }),
  el({ shape: "line", x1: 265, y1: 294, x2: 265, y2: 386, strokeWidth: 2, stroke: INK }),
  // bed: angled slab with hatch + its frame
  el({ shape: "polygon", points: [{ x: 470, y: 640 }, { x: 720, y: 560 }, { x: 720, y: 640 }, { x: 470, y: 720 }], fill: "none", stroke: INK, strokeWidth: 2.5 }),
  el({ shape: "line", x1: 470, y1: 720, x2: 470, y2: 800, strokeWidth: 3.5, stroke: INK }),
  el({ shape: "line", x1: 720, y1: 640, x2: 720, y2: 800, strokeWidth: 3.5, stroke: INK }),
  el({ shape: "line", x1: 440, y1: 800, x2: 750, y2: 800, strokeWidth: 3.5, stroke: INK }),
  // printed sheet leaving the press (the one rust accent in the mechanism)
  el({ shape: "polygon", points: [{ x: 490, y: 560 }, { x: 640, y: 512 }, { x: 664, y: 548 }, { x: 514, y: 596 }], fill: PAPER, stroke: RUST, strokeWidth: 2 }),
  el({ shape: "line", x1: 520, y1: 556, x2: 610, y2: 528, strokeWidth: 1.5, stroke: RUST, opacity: 0.8 }),
  el({ shape: "line", x1: 528, y1: 572, x2: 618, y2: 544, strokeWidth: 1.5, stroke: RUST, opacity: 0.8 }),
];

// construction lines + callouts (thin, technical)
const callouts = [
  el({ shape: "line", x1: 265, y1: 340, x2: 760, y2: 260, strokeWidth: 1, stroke: STEEL, opacity: 0.7 }),
  el({ shape: "text", x: 700, y: 252, size: 19, content: "handle wheel", fill: STEEL }),
  el({ shape: "line", x1: 265, y1: 585, x2: 120, y2: 940, strokeWidth: 1, stroke: STEEL, opacity: 0.7 }),
  el({ shape: "text", x: 120, y: 968, size: 19, content: "platen — cross-hatched, 38°", fill: STEEL }),
  el({ shape: "line", x1: 600, y1: 640, x2: 780, y2: 880, strokeWidth: 1, stroke: STEEL, opacity: 0.7 }),
  el({ shape: "text", x: 640, y: 908, size: 19, content: "bed — set at 12°", fill: STEEL }),
  el({ shape: "line", x1: 590, y1: 540, x2: 790, y2: 470, strokeWidth: 1, stroke: STEEL, opacity: 0.7 }),
  el({ shape: "text", x: 720, y: 462, size: 19, content: "first pull", fill: "#a33a1c" }),
];

/* ---- page furniture: magazine hierarchy ---- */
const ragged = (x, y, lines, width, color) => lines.map((len, i) => el({
  shape: "line", x1: x, y1: y + i * 26, x2: x + width * len, y2: y + i * 26,
  strokeWidth: 2.2, stroke: color, opacity: 0.55,
}));
const bodyLeft = ragged(70, 1010, [1, 0.96, 0.9, 0.98, 0.88], 330, INK);
const bodyRight = ragged(470, 1010, [0.95, 1, 0.92, 0.85, 0.97], 330, INK);

const art = {
  kind: "art", width: W, height: H, background: PAPER,
  layers: [
    { name: "hatch-metal", scene: { kind: "scene", background: PAPER, elements: [...platen.elements, ...bed.elements] } },
    { name: "mechanism", scene: { kind: "scene", background: PAPER, elements: mechanism } },
    { name: "callouts", scene: { kind: "scene", background: PAPER, elements: callouts } },
    { name: "typography", scene: { kind: "scene", background: PAPER, elements: [
      el({ shape: "text", x: 70, y: 110, size: 22, content: "MECHANISM · No. 4", fill: "#a33a1c" }),
      el({ shape: "text", x: 68, y: 188, size: 74, content: "The Quiet Machine", fill: INK }),
      el({ shape: "text", x: 70, y: 238, size: 26, content: "how the press learned to hold still", fill: STEEL }),
      el({ shape: "line", x1: 70, y1: 268, x2: 830, y2: 268, strokeWidth: 3, stroke: RUST }),
      ...bodyLeft, ...bodyRight,
      el({ shape: "text", x: 70, y: 1168, size: 17, content: "cross-hatch 38° · bed angle 12° · one pull, seed 20261219", fill: STEEL }),
      el({ shape: "text", x: 800, y: 1168, size: 17, content: "47", fill: INK }),
    ] } },
  ],
};

/* export + preview + analysis */
const host = createBabyGraphicsPreviewHost();
const svg = call("gfx.art_svg", [art]);
fs.writeFileSync(path.join(outDir, "quiet-machine.svg"), svg, "utf8");
const scaleTo = { a: 0.4, b: 0, c: 0, d: 0.4, tx: 0, ty: 0 };
const scaledLayers = art.layers.map((l) => ({
  name: l.name,
  scene: call("gfx.transform_scene", [l.scene, scaleTo], {}),
}));
const png = host.executors["gfx.render_art_preview_png"](
  ["quiet-machine", { ...art, width: 360, height: 480, layers: scaledLayers }, 360, 480],
);
fs.writeFileSync(path.join(outDir, "quiet-machine.png"), png.png);

const flat = { kind: "scene", background: PAPER, elements: art.layers.flatMap((l) => [...l.scene.elements]) };
const analysis = {
  analysis: call("gfx.analyse_scene", [flat, "quiet-machine"]),
  clipped: call("gfx.clipped_indices", [flat, W, H]),
  stats: call("gfx.scene_stats", [flat]),
};
fs.writeFileSync(path.join(outDir, "quiet-machine-analysis.json"), JSON.stringify(analysis, null, 2) + "\n", "utf8");
console.log("wrote out/collection/quiet-machine.{svg,png}, quiet-machine-analysis.json");
