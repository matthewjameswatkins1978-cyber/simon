/*
 * SIMON-BABY-GRAPHICS-002 P4 — "Velvet Funk: a printed groove"
 * Synchronised animated composition to Pi Music's Velvet Funk export
 * (examples/baby/sound/velvet_funk.fold.json, baby/sound-001 @ a979bbb):
 *   - score strip: every velocity event prints an ink mark (height/opacity
 *     = velocity); the 23 accents print taller rust stamps
 *   - tone panel: ink-hatch density driven by gfx.event_fold_value over the
 *     velocity fold (the export's declared consumer)
 *   - continuous motion: p6m tile rotated by gfx.beat_keyframe_value
 *   - 12 frames sample the groove PRINTING ITSELF (strip fills to the
 *     playhead) + a hero of the finished print
 *
 * The house push is preserved exactly (downbeats at 1/80 beat — never
 * quantised). Deterministic. Run after build:
 *   node examples/baby/graphics/collection/velvet-funk.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { INK_FUNCTIONS } from "../../../../dist/src/baby/graphics/ink.js";
import { GEOMETRY_FUNCTIONS } from "../../../../dist/src/baby/graphics/geometry.js";
import { SVG_FUNCTIONS } from "../../../../dist/src/baby/graphics/svg.js";
import { ANIMATION_FUNCTIONS } from "../../../../dist/src/baby/graphics/animation.js";
import { EYES_FUNCTIONS } from "../../../../dist/src/baby/graphics/eyes.js";
import { createBabyGraphicsPreviewHost } from "../../../../dist/src/host/baby-graphics-preview.js";

const ALL = [...INK_FUNCTIONS, ...GEOMETRY_FUNCTIONS, ...SVG_FUNCTIONS, ...ANIMATION_FUNCTIONS, ...EYES_FUNCTIONS];
const call = (name, args) => ALL.find((f) => f.name === name).impl(args, {});

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "..", "out", "collection");
const frameDir = path.join(outDir, "velvet-frames");
fs.mkdirSync(frameDir, { recursive: true });

const fold = JSON.parse(fs.readFileSync(path.join(here, "data", "velvet_funk.fold.json"), "utf8"));
const TEMPO = fold.tempoBpm;              // { n: 98, d: 1 }
const TOTAL = fold.totalBeats.n / fold.totalBeats.d; // 36 quarter-beats
const rat = (r) => r.n / r.d;             // display only; fold math stays rational

const W = 1600, H = 900;
const PAPER = "#f2ece0";
const INK = "#1a1410";
const RUST = "#c24a22";
const OCHRE = "#d98e32";
const X0 = 90, PX_PER_BEAT = (W - 260) / TOTAL; // strip margin left + right room for tile
const BASE = 620;

const el = (fields) => ({
  shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0,
  width: 0, height: 0, strokeWidth: 1.5, size: 14, opacity: 1,
  fill: "none", stroke: "none", content: "", transform: "", points: [],
  ...fields,
});

const beatX = (b) => X0 + rat(b) * PX_PER_BEAT;

// canonical query rationals on the 1/80 push grid ({0,80} must be {0,1})
const gcd2 = (a, b) => (b === 0 ? Math.abs(a) : gcd2(b, a % b));
const beatRat = (beatNum) => {
  const n = Math.round(beatNum * 80);
  const g = gcd2(n, 80) || 1;
  return { n: n / g, d: 80 / g };
};

// fixed tile + rotation track over the whole piece (continuous layer)
const tile = call("gfx.geometry_wallpaper", [
  [{ x: 30, y: 0 }, { x: 51, y: 34 }, { x: 9, y: 34 }],
  "p6m", 76, 3, OCHRE, 9898,
]);
const rotationTrack = [
  { beat: { n: 0, d: 1 }, value: 0, ease: "cosine" },
  { beat: { n: 36, d: 1 }, value: 180, ease: "linear" },
];

function frameElements(upToBeat) {
  const els = [];
  // baseline + bar grid
  els.push(el({ shape: "line", x1: X0, y1: BASE, x2: X0 + TOTAL * PX_PER_BEAT, y2: BASE, strokeWidth: 2, stroke: INK }));
  for (let bar = 0; bar <= 9; bar++) {
    const x = X0 + bar * 4 * PX_PER_BEAT;
    els.push(el({ shape: "line", x1: x, y1: BASE, x2: x, y2: BASE + 14, strokeWidth: 1.5, stroke: INK, opacity: 0.7 }));
    if (bar < 9) els.push(el({ shape: "text", x: x + 6, y: BASE + 38, size: 16, content: String(bar + 1), fill: "#6b5d4d" }));
  }
  // velocity marks printed up to the playhead (the groove printing itself)
  for (const e of fold.velocity) {
    const x = beatX(e.beat);
    if (rat(e.beat) > upToBeat + 1e-9) continue;
    const h = 18 + e.value * 170;
    els.push(el({
      shape: "line", x1: x, y1: BASE, x2: x, y2: BASE - h,
      strokeWidth: 2.6, stroke: INK, opacity: 0.45 + e.value * 0.55,
    }));
    if (els.length > 470) break;
  }
  // accent stamps: taller rust marks with a diamond head
  for (const e of fold.accent) {
    const x = beatX(e.beat);
    if (rat(e.beat) > upToBeat + 1e-9) continue;
    els.push(el({ shape: "line", x1: x, y1: BASE, x2: x, y2: BASE - 300, strokeWidth: 5, stroke: RUST, opacity: 0.85 }));
    els.push(el({
      shape: "polygon",
      points: [{ x, y: BASE - 316 }, { x: x + 9, y: BASE - 304 }, { x, y: BASE - 292 }, { x: x - 9, y: BASE - 304 }],
      fill: RUST,
    }));
    if (els.length > 478) break;
  }
  return els;
}

function toneAt(beatNum) {
  return call("gfx.event_fold_value", [fold.velocity, TEMPO, 24, beatRat(beatNum)]);
}

const host = createBabyGraphicsPreviewHost();
const frames = [];
for (let i = 0; i < 12; i++) {
  const beatNum = i * 3; // 0,3,...,33
  const els = frameElements(beatNum);
  // tone panel: hatch density at the playhead (velocity fold, exact rationals)
  const tone = toneAt(beatNum);
  const panel = call("gfx.ink_hatch", [
    [{ x: X0, y: 700 }, { x: X0 + TOTAL * PX_PER_BEAT, y: 700 }, { x: X0 + TOTAL * PX_PER_BEAT, y: 800 }, { x: X0, y: 800 }],
    0.12 + tone * 0.6, 7, 10, 1.1, 4242,
  ]);
  // rotating tile (beat keyframes, continuous)
  const rot = call("gfx.beat_keyframe_value", [rotationTrack, TEMPO, 24, beatRat(beatNum)]);
  const rad = (rot * Math.PI) / 180;
  const a = Math.cos(rad), b = Math.sin(rad);
  const tilePlaced = call("gfx.transform_scene", [tile, {
    a, b, c: -b, d: a,
    tx: 1470 - (a * 114 - b * 51), ty: 220 - (b * 114 + a * 51),
  }]);
  const scene = {
    kind: "scene", background: PAPER,
    elements: [
      ...panel.elements,
      ...tilePlaced.elements,
      ...els,
      el({ shape: "line", x1: X0 + beatNum * PX_PER_BEAT, y1: 250, x2: X0 + beatNum * PX_PER_BEAT, y2: BASE + 44, strokeWidth: 2, stroke: RUST, opacity: 0.8 }),
      el({ shape: "text", x: X0, y: 120, size: 46, content: "VELVET FUNK", fill: INK }),
      el({ shape: "text", x: X0, y: 162, size: 21, content: `a printed groove · ${fold.totalBeats.n} beats · 98 bpm · house push 1/80`, fill: "#6b5d4d" }),
      el({ shape: "line", x1: X0, y1: 188, x2: X0 + 620, y2: 188, strokeWidth: 3, stroke: RUST }),
      el({ shape: "text", x: X0 + beatNum * PX_PER_BEAT + 8, y: 240, size: 18, content: `beat ${beatNum}`, fill: RUST }),
    ],
  };
  const svg = call("gfx.scene_svg", [scene, W, H]);
  fs.writeFileSync(path.join(frameDir, `velvet-${String(i).padStart(2, "0")}.svg`), svg, "utf8");
  frames.push({ frame: i, beat: beatNum, velocityFold: tone, stats: call("gfx.scene_stats", [scene]) });
}

// hero: the finished print (full strip, all marks, tile at rest position)
const heroEls = frameElements(TOTAL);
const heroPanel = call("gfx.ink_hatch", [[{ x: X0, y: 700 }, { x: X0 + TOTAL * PX_PER_BEAT, y: 700 }, { x: X0 + TOTAL * PX_PER_BEAT, y: 800 }, { x: X0, y: 800 }], 0.45, 7, 10, 1.1, 4242]);
const heroType = [
  el({ shape: "text", x: X0, y: 120, size: 46, content: "VELVET FUNK", fill: INK }),
  el({ shape: "text", x: X0, y: 162, size: 21, content: `a printed groove · ${fold.totalBeats.n} beats · 98 bpm · house push 1/80`, fill: "#6b5d4d" }),
  el({ shape: "line", x1: X0, y1: 188, x2: X0 + 620, y2: 188, strokeWidth: 3, stroke: RUST }),
];
const heroScene = {
  kind: "scene", background: PAPER,
  elements: [...heroPanel.elements, ...heroEls, ...heroType],
};
const heroSvg = call("gfx.scene_svg", [heroScene, W, H]);
fs.writeFileSync(path.join(outDir, "velvet-funk-hero.svg"), heroSvg, "utf8");
// PNG preview for the review guide (layered art keeps every part under 500)
{
  const mkLayer = (name, elements) => ({ name, scene: { kind: "scene", background: PAPER, elements } });
  const art = { kind: "art", width: 480, height: 270, background: PAPER, layers: [
    mkLayer("panel", heroPanel.elements), mkLayer("groove", heroEls), mkLayer("type", heroType),
  ] };
  const scaledArt = { ...art, layers: art.layers.map((l) => ({ name: l.name, scene: call("gfx.transform_scene", [l.scene, { a: 0.3, b: 0, c: 0, d: 0.3, tx: 0, ty: 0 }]) })) };
  const png = host.executors["gfx.render_art_preview_png"](["velvet-funk-hero", scaledArt, 480, 270]);
  fs.writeFileSync(path.join(outDir, "velvet-funk-hero.png"), png.png);
}

const flatHero = heroScene;
fs.writeFileSync(path.join(outDir, "velvet-funk-analysis.json"), JSON.stringify({
  track: { id: fold.id, tempoBpm: fold.tempoBpm, totalBeats: fold.totalBeats, tuning: fold.tuning, push: "downbeats at 1/80 beat preserved (not quantised)" },
  events: { velocity: fold.velocity.length, accent: fold.accent.length },
  frames,
  analysis: call("gfx.analyse_scene", [flatHero, "velvet-funk-hero"]),
  clipped: call("gfx.clipped_indices", [flatHero, W, H]),
}, null, 2) + "\n", "utf8");
console.log("wrote velvet-frames/ (12), velvet-funk-hero.svg, velvet-funk-analysis.json");
