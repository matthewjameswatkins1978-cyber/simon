/*
 * SIMON-BABY-GRAPHICS-001 — swing-driven artwork (joint interop demo).
 *
 * Rhythm-driven composition using the EXACT Pi Music interop shape
 * (their eventsForGraphicsFold emits {beat: {n,d}, value}):
 *   - a swung 8th-note groove (onsets 0, 2/3, 1, 5/3, ... quarter-beats)
 *   - gfx.event_fold_value      -> accent flash (STEP: ink tone darkens on
 *     onsets, velocity = darkness)
 *   - gfx.beat_keyframe_value   -> continuous rotation (cosine track)
 * Both signals drive one printed tile per frame: a p6m wallpaper motif
 * under rotation with an ink-hatch panel whose tone breathes with the
 * groove. 24 fps, 4 quarter-beats (2 bars at 120 bpm) = 48 frames.
 *
 * Deterministic (fixed seed; canonical rationals). Run after build:
 *   node examples/baby/graphics/swing-demo.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { INK_FUNCTIONS } from "../../../dist/src/baby/graphics/ink.js";
import { GEOMETRY_FUNCTIONS } from "../../../dist/src/baby/graphics/geometry.js";
import { SVG_FUNCTIONS } from "../../../dist/src/baby/graphics/svg.js";
import { ANIMATION_FUNCTIONS } from "../../../dist/src/baby/graphics/animation.js";
import { EYES_FUNCTIONS } from "../../../dist/src/baby/graphics/eyes.js";
import { createBabyGraphicsPreviewHost } from "../../../dist/src/host/baby-graphics-preview.js";

const ALL = [...INK_FUNCTIONS, ...GEOMETRY_FUNCTIONS, ...SVG_FUNCTIONS, ...ANIMATION_FUNCTIONS, ...EYES_FUNCTIONS];
const call = (name, args) => ALL.find((f) => f.name === name).impl(args, {});

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "out");
const frameDir = path.join(outDir, "swing-frames");
fs.mkdirSync(frameDir, { recursive: true });

const gcd = (a, b) => (b === 0 ? Math.abs(a) : gcd(b, a % b));
const rat = (n, d) => { const g = gcd(n, d); return { n: n / g, d: d / g }; };

const TEMPO = { n: 120, d: 1 };
const FPS = 24;

/* ---- Pi Music interop shape: swung 8th-note groove over 2 bars ---- */
// onsets at 0, 2/3, 1, 5/3, 2, 8/3, 3, 10/3 quarter-beats (triplet swing);
// velocity values in 0..1 exactly like eventsForGraphicsFold(..., "velocity")
const events = [
  { beat: { n: 0, d: 1 }, value: 1.0 },   // downbeat 1
  { beat: { n: 2, d: 3 }, value: 0.45 },  // swung off-8th
  { beat: { n: 1, d: 1 }, value: 0.75 },
  { beat: { n: 5, d: 3 }, value: 0.45 },
  { beat: { n: 2, d: 1 }, value: 1.0 },   // downbeat 2
  { beat: { n: 8, d: 3 }, value: 0.45 },
  { beat: { n: 3, d: 1 }, value: 0.75 },
  { beat: { n: 10, d: 3 }, value: 0.45 },
];

/* continuous rotation track (beat domain, cosine) */
const rotationTrack = [
  { beat: { n: 0, d: 1 }, value: 0, ease: "cosine" },
  { beat: { n: 4, d: 1 }, value: 180, ease: "linear" },
];

/* fixed printed tile */
const motif = call("gfx.geometry_wallpaper", [
  [{ x: 24, y: 0 }, { x: 42, y: 30 }, { x: 6, y: 30 }],
  "p6m", 52, 3, "#1c3f6e", 20261218,
]);

const host = createBabyGraphicsPreviewHost();
const frames = [];
for (let i = 0; i < 8; i++) {
  const f = i * 6; // frames 0,6,...,42 of 48
  const beat = rat(f, 12); // f/12 quarter-beats at 4 beats / 48 frames
  const rotation = call("gfx.beat_keyframe_value", [rotationTrack, TEMPO, FPS, beat]);
  const flash = call("gfx.event_fold_value", [events, TEMPO, FPS, beat]);

  // rotate the tile about its own centre (motif spans 0..130 x 0..92)
  const rad = (rotation * Math.PI) / 180;
  const mcx = 65, mcy = 46, ccx = 80, ccy = 76;
  const a = Math.cos(rad), b = Math.sin(rad);
  const tile = call("gfx.transform_scene", [motif, {
    a, b, c: -b, d: a,
    tx: ccx - (a * mcx - b * mcy), ty: ccy - (b * mcx + a * mcy),
  }]);

  // accent flash: ink-hatch panel whose tone follows the folded velocity
  const hatch = call("gfx.ink_hatch", [
    [{ x: 10, y: 130 }, { x: 150, y: 130 }, { x: 150, y: 152 }, { x: 10, y: 152 }],
    0.12 + flash * 0.65, 8, 5, 1.0, 777,
  ]);

  const scene = {
    kind: "scene", background: "#f4efe4",
    elements: [...tile.elements, ...hatch.elements],
  };
  const svg = call("gfx.scene_svg", [scene, 160, 160]);
  fs.writeFileSync(path.join(frameDir, `swing-${String(i).padStart(2, "0")}.svg`), svg, "utf8");
  frames.push({
    frame: f,
    beat: beat,
    rotationDeg: Math.round(rotation * 1000) / 1000,
    velocityFold: flash,
    stats: call("gfx.scene_stats", [scene]),
  });
  // raster previews for two frames (one silent, one accent)
  if (i === 0 || i === 7) { // accent (velocity 1.0) vs quietest (0.45) for contrast
    const art = host.renderPreviewPng(`swing-frame-${i}`, scene, 160, 160);
    fs.writeFileSync(path.join(outDir, `swing-frame-${String(i).padStart(2, "0")}.png`), art.png);
  }
}

const analysis = {
  note: "swing-driven composition: event_fold_value (step accents) + beat_keyframe_value (cosine rotation) over a 2-bar triplet-swing groove in the Pi Music interop shape",
  tempoBpm: TEMPO,
  fps: FPS,
  events,
  frames,
};
fs.writeFileSync(path.join(outDir, "swing-analysis.json"), JSON.stringify(analysis, null, 2) + "\n", "utf8");
console.log("wrote swing-frames/ (8 SVG), swing-frame-00/07.png, swing-analysis.json");
