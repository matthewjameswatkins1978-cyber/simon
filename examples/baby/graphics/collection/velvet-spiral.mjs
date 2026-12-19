/*
 * SIMON-BABY-GRAPHICS-002 P4 — "Velvet Spiral: three lanes, one groove"
 * The designed-together piece (Sound x Maths x Graphics on one grid):
 *   - LANE 1 (Sound): Velvet Funk's groove prints as marks up to each
 *     playhead; accents stamp rust diamonds (velvet_funk.fold.json)
 *   - LANE 2 (Maths): the damped phase-plane spiral (513 frozen pairs,
 *     omega0=2.5, gamma=0.35) engraves as the hero; spiralDrawOn drives
 *     draw-on/weight; breathe (ADSR) drives opacity; tileRotation (triangle
 *     LFO) rotates the p6m tile; stippleField sin(3r) displaces particles
 *     along its gradient (velvet_cartridge.json, fingerprint c95b2793)
 *   - LANE 3 (Graphics): engraving composition + Artificial Eyes
 *
 * The field is evaluated from the FROZEN tree with a tiny local evaluator,
 * build-time verified against the cartridge's hand-checked gradient probe
 * (interop by evidence, not by import). House push preserved. Deterministic.
 * Run after build: node examples/baby/graphics/collection/velvet-spiral.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { INK_FUNCTIONS } from "../../../../dist/src/baby/graphics/ink.js";
import { GEOMETRY_FUNCTIONS } from "../../../../dist/src/baby/graphics/geometry.js";
import { SVG_FUNCTIONS } from "../../../../dist/src/baby/graphics/svg.js";
import { ANIMATION_FUNCTIONS } from "../../../../dist/src/baby/graphics/animation.js";
import { EYES_FUNCTIONS } from "../../../../dist/src/baby/graphics/eyes.js";
import { NOISE_FUNCTIONS } from "../../../../dist/src/baby/graphics/noise.js";
import { createBabyGraphicsPreviewHost } from "../../../../dist/src/host/baby-graphics-preview.js";

const ALL = [...INK_FUNCTIONS, ...GEOMETRY_FUNCTIONS, ...SVG_FUNCTIONS, ...ANIMATION_FUNCTIONS, ...EYES_FUNCTIONS, ...NOISE_FUNCTIONS];
const call = (name, args) => ALL.find((f) => f.name === name).impl(args, {});

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(here, "data");
const outDir = path.join(here, "..", "out", "collection");
const frameDir = path.join(outDir, "spiral-frames");
fs.mkdirSync(frameDir, { recursive: true });

const fold = JSON.parse(fs.readFileSync(path.join(dataDir, "velvet_funk.fold.json"), "utf8"));
const cart = JSON.parse(fs.readFileSync(path.join(dataDir, "velvet_cartridge.json"), "utf8"));
const E = cart.evidence;
const pairs = E.spiralPolyline.pairs;             // 513 [x,y]
const S = E.signals;                              // breathe / spiralDrawOn / tileRotation
const TB = E.timebase;                            // dt, 2880 steps, 36 beats

/* ---- tiny evaluator for the frozen field tree (verified below) ---- */
function evalNode(node, x, y) {
  const v = (a) => (typeof a === "number" ? a : evalNode(a, x, y));
  switch (node.op) {
    case "const": return node.args[0];
    case "coord": return node.args[0] === 0 ? x : y;
    case "add": return node.args.reduce((s, a) => s + v(a), 0);
    case "mul": return node.args.reduce((s, a) => s * v(a), 1);
    case "sin": return Math.sin(v(node.args[0]));
    case "sqrt": return Math.sqrt(v(node.args[0]));
    case "div": return v(node.args[0]) / v(node.args[1]);
    default: throw new Error(`unknown field op ${node.op}`);
  }
}
function grad(x, y) {
  const h = 1e-5;
  return [
    (evalNode(E.stippleField.tree, x + h, y) - evalNode(E.stippleField.tree, x - h, y)) / (2 * h),
    (evalNode(E.stippleField.tree, x, y + h) - evalNode(E.stippleField.tree, x, y - h)) / (2 * h),
  ];
}
// build-time interop check against the cartridge's hand-checked probe
{
  const probe = E.stippleField.gradientProbe;
  const [gx, gy] = grad(probe.point[0], probe.point[1]);
  const ok = Math.abs(gx - probe.gradient[0]) < 1e-3 && Math.abs(gy - probe.gradient[1]) < 1e-3;
  if (!ok) throw new Error(`field evaluator disagrees with handCheck: got (${gx}, ${gy})`);
  console.log(`field evaluator verified against cartridge probe (${probe.point})`);
}

/* ---- signal sampling: nearest frozen sample at t = beats * 60/98 ---- */
function sampleAt(sig, beatNum) {
  const idx = Math.max(0, Math.min(sig.control.length - 1, Math.round((beatNum * 60) / 98 / TB.dt)));
  return sig.control[idx];
}

const W = 1600, H = 900;
const PAPER = "#f2ece0";
const INK = "#1a1410";
const RUST = "#c24a22";
const OCHRE = "#d98e32";
const el = (fields) => ({
  shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0,
  width: 0, height: 0, strokeWidth: 1.5, size: 14, opacity: 1,
  fill: "none", stroke: "none", content: "", transform: "", points: [],
  ...fields,
});

// spiral -> canvas (hero, centre-left)
const SC = 380, CX = 640, CY = 430;
const toCanvas = ([x, y]) => ({ x: CX + x * SC, y: CY - y * SC });
const spiralPts = pairs.map(toCanvas);
function spiralPolylines(uptoIndex) {
  const visible = spiralPts.slice(0, Math.max(2, uptoIndex));
  const chunks = [];
  for (let i = 0; i < visible.length; i += 250) {
    chunks.push(visible.slice(i, Math.min(visible.length, i + 256)));
  }
  return chunks;
}

// stipple particles displaced along the frozen field gradient
const rng = call("gfx.rand_seq", [20261219, 360]);
const particles = [];
for (let i = 0; i < 120; i++) {
  const a = rng[i * 3] * Math.PI * 2;
  const r = 0.2 + rng[i * 3 + 1] * 1.15;
  const px = Math.cos(a) * r, py = Math.sin(a) * r;
  const [gx, gy] = grad(px, py);
  const mag = Math.hypot(gx, gy) || 1;
  const f = evalNode(E.stippleField.tree, px, py);
  const disp = f * 16;
  const placed = toCanvas([px + (gx / mag) * disp * 0.01, py + (gy / mag) * disp * 0.01]);
  if (placed.y > 210) particles.push(placed); // keep the title band clear
}

const tile = call("gfx.geometry_wallpaper", [
  [{ x: 22, y: 0 }, { x: 37, y: 25 }, { x: 7, y: 25 }],
  "p6m", 54, 3, OCHRE, 777,
]);

const X0 = 90, PXB = (W - 200) / 36, BASE = 830;
const beatX = (b) => X0 + (b.n / b.d) * PXB;

function frameScene(beatNum) {
  const drawIdx = Math.max(2, Math.round((Math.min(beatNum, 24) / 24) * spiralPts.length));
  const draw = sampleAt(S.spiralDrawOn, beatNum);
  const breathe = sampleAt(S.breathe, beatNum);
  const rot = sampleAt(S.tileRotation, beatNum);
  const weight = 1.6 + Math.abs(draw.x) * 2.2 + breathe.x * 1.4;
  const spiralEls = spiralPolylines(drawIdx).map((chunk) => el({
    shape: "polyline", points: chunk, stroke: INK,
    strokeWidth: Math.max(0.6, weight), opacity: 0.55 + 0.45 * (breathe.envelope ?? 1),
  }));
  const rad = ((rot.x * 45) * Math.PI) / 180;
  const a = Math.cos(rad), b = Math.sin(rad);
  const tilePlaced = call("gfx.transform_scene", [tile, {
    a, b, c: -b, d: a,
    tx: 1330 - (a * 81 - b * 25), ty: 320 - (b * 81 + a * 25),
  }]);
  // groove strip: Sound's marks printed to the playhead
  const groove = [];
  for (const e of fold.velocity) {
    if (e.n !== undefined) break;
    const x = beatX(e.beat);
    if (e.beat.n / e.beat.d > beatNum + 1e-9) continue;
    groove.push(el({ shape: "line", x1: x, y1: BASE, x2: x, y2: BASE - (12 + e.value * 60), strokeWidth: 1.8, stroke: INK, opacity: 0.4 + e.value * 0.5 }));
    if (groove.length > 330) break;
  }
  for (const e of fold.accent) {
    const x = beatX(e.beat);
    if (e.beat.n / e.beat.d > beatNum + 1e-9) continue;
    groove.push(el({ shape: "line", x1: x, y1: BASE, x2: x, y2: BASE - 92, strokeWidth: 3.5, stroke: RUST, opacity: 0.85 }));
    groove.push(el({ shape: "polygon", points: [{ x, y: BASE - 102 }, { x: x + 6, y: BASE - 94 }, { x, y: BASE - 86 }, { x: x - 6, y: BASE - 94 }], fill: RUST }));
    if (groove.length > 340) break;
  }
  return {
    kind: "scene", background: PAPER,
    elements: [
      ...particles.map((p) => el({ shape: "circle", cx: p.x, cy: p.y, r: 1.6, fill: "#6b5d4d", opacity: 0.5 })),
      ...tilePlaced.elements,
      ...spiralEls,
      ...groove,
      el({ shape: "line", x1: X0, y1: BASE + 6, x2: X0 + 36 * PXB, y2: BASE + 6, strokeWidth: 1.5, stroke: INK }),
      el({ shape: "line", x1: X0 + beatNum * PXB, y1: 210, x2: X0 + beatNum * PXB, y2: BASE + 12, strokeWidth: 1.5, stroke: RUST, opacity: 0.7 }),
      el({ shape: "text", x: 90, y: 110, size: 52, content: "VELVET SPIRAL", fill: INK }),
      el({ shape: "text", x: 92, y: 152, size: 21, content: "three lanes, one groove — sound · maths · graphics", fill: "#57493a" }),
      el({ shape: "line", x1: 92, y1: 176, x2: 640, y2: 176, strokeWidth: 3, stroke: RUST }),
      el({ shape: "text", x: X0 + beatNum * PXB + 10, y: 196, size: 17, content: `beat ${beatNum}`, fill: "#a33a1c" }),
    ],
  };
}

const host = createBabyGraphicsPreviewHost();
const frames = [];
for (let i = 0; i < 12; i++) {
  const beatNum = i * 3;
  const scene = frameScene(beatNum);
  const svg = call("gfx.scene_svg", [scene, W, H]);
  fs.writeFileSync(path.join(frameDir, `spiral-${String(i).padStart(2, "0")}.svg`), svg, "utf8");
  frames.push({
    frame: i, beat: beatNum,
    tileRotationX: sampleAt(S.tileRotation, beatNum).x.toFixed(4),
    breathe: sampleAt(S.breathe, beatNum).x.toFixed(4),
    drawOn: sampleAt(S.spiralDrawOn, beatNum).x.toFixed(4),
    stats: call("gfx.scene_stats", [scene]),
  });
}
const hero = frameScene(24);
fs.writeFileSync(path.join(outDir, "velvet-spiral-hero.svg"), call("gfx.scene_svg", [hero, W, H]), "utf8");
// PNG preview for the review guide (0.3 scale: 1600x900 -> 480x270, within 512)
{
  const scaled = call("gfx.transform_scene", [hero, { a: 0.3, b: 0, c: 0, d: 0.3, tx: 0, ty: 0 }]);
  const art = { kind: "art", width: 480, height: 270, background: "#f2ece0", layers: [{ name: "hero", scene: scaled }] };
  const png = host.executors["gfx.render_art_preview_png"](["velvet-spiral-hero", art, 480, 270]);
  fs.writeFileSync(path.join(outDir, "velvet-spiral-hero.png"), png.png);
}

fs.writeFileSync(path.join(outDir, "velvet-spiral-analysis.json"), JSON.stringify({
  lanes: {
    sound: { track: fold.id, velocity: fold.velocity.length, accent: fold.accent.length, push: "1/80 preserved" },
    maths: { cartridge: cart.kind, fingerprint: cart.fingerprint, signals: Object.keys(S), spiralPairs: pairs.length, fieldVerified: true },
    graphics: { piece: "velvet-spiral", frames: 12 },
  },
  timebase: TB,
  frames,
  analysis: call("gfx.analyse_scene", [hero, "velvet-spiral-hero"]),
  clipped: call("gfx.clipped_indices", [hero, W, H]),
}, null, 2) + "\n", "utf8");
console.log("wrote spiral-frames/ (12), velvet-spiral-hero.svg, velvet-spiral-analysis.json");
