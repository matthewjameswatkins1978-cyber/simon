/**
 * THE EXPRESSIVE MACHINE (P1 artwork, three-lane collaboration)
 * -------------------------------------------------------------
 * Pi Music's MIDI2-001 §7 piece (8 bars @ 108bpm: microtonal lead bends,
 * articulated polyphonic chords, dynamic bass, drum groove) rendered as
 * the lane's visual half. The machine bed is geometry from their score
 * structure (32 beats -> 8 bar columns); expressive layers read
 * data/expressive_machine.fold.json (velocity 144 / accent 9 /
 * bends 16 / articulations 144 — their file, copied here like the
 * velvet-funk fold). Deterministic, data-as-JSON only (no cross-repo
 * imports). Machine bed renders even if the fold is absent.
 *
 *   node examples/baby/graphics/collection/expressive.mjs
 *   out: examples/baby/graphics/out/collection/expressive-machine.svg + analysis
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { INK_FUNCTIONS } from "../../../../dist/src/baby/graphics/ink.js";
import { PRESS_FUNCTIONS } from "../../../../dist/src/baby/graphics/press.js";
import { VECTOR_FUNCTIONS } from "../../../../dist/src/baby/graphics/vector.js";
import { GEOMETRY_FUNCTIONS } from "../../../../dist/src/baby/graphics/geometry.js";
import { SVG_FUNCTIONS } from "../../../../dist/src/baby/graphics/svg.js";
import { ANIMATION_FUNCTIONS } from "../../../../dist/src/baby/graphics/animation.js";
import { EYES_FUNCTIONS } from "../../../../dist/src/baby/graphics/eyes.js";

const ALL = [...INK_FUNCTIONS, ...PRESS_FUNCTIONS, ...VECTOR_FUNCTIONS, ...GEOMETRY_FUNCTIONS, ...SVG_FUNCTIONS, ...ANIMATION_FUNCTIONS, ...EYES_FUNCTIONS];
const call = (name, args) => ALL.find((f) => f.name === name).impl(args, {});

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "../out/collection");
const FOLD_PATH = path.join(here, "data/expressive_machine.fold.json");

const W = 1600;
const H = 1150; // groove strip needs its own real estate (v2)
const INK = "#141312";
const PAPER = "#e8e0cc";
const HAIRLINE = "#3a3631";
const RUST = "#a8412a";
const BRASS = "#c9a227";
const LEAD = "#e0603a";
const BASS = "#3f5f8a";

let fold = null;
if (fs.existsSync(FOLD_PATH)) fold = JSON.parse(fs.readFileSync(FOLD_PATH, "utf8"));
const has = (k) => Array.isArray(fold?.[k]) && fold[k].length > 0;
const beatNum = (b) => (typeof b === "number" ? b : Number(b.n) / Number(b.d));

const el = (fields) => ({
  shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0,
  width: 0, height: 0, strokeWidth: 1.5, size: 14, opacity: 1,
  fill: "none", stroke: "none", content: "", transform: "", points: [],
  ...fields,
});
const text = (x, y, content, size, fill, opacity = 1) =>
  el({ shape: "text", x, y, content, size, fill, opacity });
const centerText = (y, content, size, fill, opacity = 1) =>
  text(Math.round((W - size * 0.56 * content.length) / 2), y, content, size, fill, opacity);

/* ---------- machine bed: 8 bar columns over 32 beats (their structure) ---------- */
const marginX = 90;
const bedTop = 150;
const bedBottom = H - 170;
const colW = (W - 2 * marginX) / 8;
const bedEls = [];
for (let y = bedTop; y <= bedBottom; y += 28) {
  bedEls.push(el({ shape: "line", x1: marginX, y1: y, x2: W - marginX, y2: y, stroke: HAIRLINE, strokeWidth: 0.6, opacity: 0.8 }));
}
for (let i = 0; i <= 8; i++) {
  const x = marginX + i * colW;
  bedEls.push(el({ shape: "line", x1: x, y1: bedTop - 24, x2: x, y2: bedBottom + 24, stroke: PAPER, strokeWidth: i % 4 === 0 ? 2 : 1, opacity: i % 4 === 0 ? 0.85 : 0.45 }));
}

/* tempo tape: 64 eighth-note ticks along the bottom */
const tapeY = bedBottom + 66;
for (let t = 0; t < 64; t++) {
  const x = marginX + (t / 64) * (W - 2 * marginX);
  const eighth = t % 2 === 0;
  bedEls.push(el({ shape: "line", x1: x, y1: tapeY - (eighth ? 16 : 8), x2: x, y2: tapeY + (eighth ? 16 : 8), stroke: PAPER, strokeWidth: eighth ? 1.6 : 0.8, opacity: eighth ? 0.8 : 0.4 }));
}
bedEls.push(el({ shape: "line", x1: marginX, y1: tapeY, x2: W - marginX, y2: tapeY, stroke: PAPER, strokeWidth: 1, opacity: 0.6 }));

/* gear discs: the machine at both flanks */
function gear(cx, cy, r, teeth, color, opacity) {
  const out = [
    el({ shape: "circle", cx, cy, r, stroke: color, strokeWidth: 2, fill: "none", opacity }),
    el({ shape: "circle", cx, cy, r: r * 0.55, stroke: color, strokeWidth: 1, fill: "none", opacity }),
    el({ shape: "circle", cx, cy, r: r * 0.18, stroke: color, strokeWidth: 1.5, fill: "none", opacity }),
  ];
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    out.push(el({ shape: "line", x1: cx + Math.cos(a) * r, y1: cy + Math.sin(a) * r, x2: cx + Math.cos(a) * (r + 13), y2: cy + Math.sin(a) * (r + 13), stroke: color, strokeWidth: 3, opacity }));
  }
  return out;
}
bedEls.push(...gear(marginX + 46, bedTop + 60, 44, 12, BRASS, 0.8));
bedEls.push(...gear(W - marginX - 46, bedTop + 60, 44, 12, BRASS, 0.8));

/* title block */
bedEls.push(centerText(74, "THE EXPRESSIVE MACHINE", 44, PAPER, 1));
bedEls.push(centerText(112, "8 BARS AT 108 - MICROTONAL LEAD / ARTICULATED CHORDS / DYNAMIC BASS", 15, BRASS, 0.9));
bedEls.push(centerText(H - 28, "PI MUSIC x PI GRAPHICS - MIDI2-001 section 7", 13, PAPER, 0.6));

/* ---------- expressive layers (data-gated) ---------- */
// groove push rendering: unit/direction confirmed against Pi Music source (addRat = rational beats) + their reply
const PUSH_UNIT_BEATS = true; // "1/80" read as beats (their addRat(offset, onset) convention)
const PUSH_SIGN = 1; // +push = later than grid (addRat adds); flip to -1 if they confirm "ahead"
const beatAt = (b) => marginX + (beatNum(b) / 32) * (W - 2 * marginX);
const bassEls = [];
const grooveEls = [];
const contourEls = [];
const drumEls = [];
const bendEls = [];
const articEls = [];
let dataNote = "fold not loaded - machine bed only";

/* groove band: section x-ranges + ghost/pushed downbeat ticks on the tape */
const parseRat = (s) => { const [n, d] = String(s).split("/").map(Number); return n / (d || 1); };
const grooveSections = Array.isArray(fold?.groove) ? fold.groove : [];
const pxPerBeat = (W - 2 * marginX) / 32;
const groovePushPx = (bar) => {
  const g = grooveSections.find((s) => bar >= Number(s.fromBar) && bar <= Number(s.toBar));
  if (!g || !PUSH_UNIT_BEATS) return 0;
  return PUSH_SIGN * parseRat(g.push) * pxPerBeat * GROOVE_MAG;
};
const GROOVE_MAG = 45; // magnification: max push (1/30) -> ~66px; true offsets are sub-pixel at this scale (labeled)

if (fold) {
  dataNote = "fold loaded";
  if (grooveSections.length > 0) {
    // ghost grid vs pushed timing: each bar downbeat drawn at grid (faint) and pushed (solid)
    for (let bar = 1; bar <= 8; bar++) {
      const xGrid = marginX + ((bar - 1) * 4 * pxPerBeat);
      const xPush = xGrid + groovePushPx(bar);
      grooveEls.push(el({ shape: "line", x1: xGrid, y1: tapeY - 26, x2: xGrid, y2: tapeY + 26, stroke: PAPER, strokeWidth: 1, opacity: 0.3 })); // ghost = grid
      grooveEls.push(el({ shape: "line", x1: xPush, y1: tapeY - 34, x2: xPush, y2: tapeY + 34, stroke: BRASS, strokeWidth: 2.5, opacity: 0.95 })); // pushed
    }
    // section step-band: push magnitude per section (magnified, labeled)
    const bandY = bedBottom - 130;
    grooveEls.push(el({ shape: "line", x1: marginX, y1: bandY, x2: W - marginX, y2: bandY, stroke: BRASS, strokeWidth: 0.5, opacity: 0.4 }));
    for (const g of grooveSections) {
      const x1 = marginX + (Number(g.fromBar) - 1) * 4 * pxPerBeat;
      const x2 = marginX + (Number(g.toBar)) * 4 * pxPerBeat;
      const off = PUSH_SIGN * parseRat(g.push) * pxPerBeat * GROOVE_MAG;
      grooveEls.push(el({ shape: "line", x1, y1: bandY - off, x2, y2: bandY - off, stroke: BRASS, strokeWidth: 3, opacity: 0.9 }));
      grooveEls.push(el({ shape: "line", x1: x2, y1: bandY, x2: x2, y2: bandY - off, stroke: BRASS, strokeWidth: 1, opacity: 0.5 }));
      grooveEls.push(el({ shape: "text", x: x1 + 6, y: bandY - off - 8, content: `push ${g.push}`, size: 12, fill: BRASS, opacity: 0.85 }));
    }
    grooveEls.push(el({ shape: "text", x: marginX + 6, y: bandY + 26, content: `INTENDED GROOVE PUSH - ${grooveSections.length} sections, x${GROOVE_MAG} (metadata: +push = later than grid; event onsets not yet shifted)`, size: 13, fill: BRASS, opacity: 0.75 }));
    dataNote += ` / groove(${grooveSections.length})`;
  }
  if (has("velocity")) {
    // bass band: heavy strokes (velocity-driven weight) at the bed's foot
    for (const e of fold.velocity) {
      const wgt = Math.max(0.1, Math.min(1, Number(e.value)));
      if (wgt < 0.55) continue;
      const x = beatAt(e.beat);
      const len = 26 + wgt * 44;
      bassEls.push(el({ shape: "line", x1: x, y1: bedBottom - 8, x2: x, y2: bedBottom - 8 - len, stroke: BASS, strokeWidth: 5 + wgt * 7, opacity: 0.5 + wgt * 0.45 }));
    }
    // dynamic contour: every velocity event as one polyline across the bed (real data fills the mid band)
    const contourY = (v) => bedTop + 560 - Math.max(0, Math.min(1, Number(v))) * 190;
    const pts = fold.velocity.map((e) => ({ x: beatAt(e.beat), y: contourY(e.value), b: beatNum(e.beat) })).sort((p, q) => p.b - q.b);
    if (pts.length >= 2) {
      contourEls.push(el({ shape: "polyline", points: pts, stroke: BRASS, strokeWidth: 2, fill: "none", opacity: 0.85 }));
      contourEls.push(el({ shape: "text", x: marginX + 6, y: contourY(1) - 12, content: "DYNAMIC CONTOUR - EVERY VELOCITY EVENT", size: 13, fill: BRASS, opacity: 0.75 }));
      contourEls.push(el({ shape: "line", x1: marginX, y1: contourY(1), x2: W - marginX, y2: contourY(1), stroke: BRASS, strokeWidth: 0.5, opacity: 0.3 }));
      contourEls.push(el({ shape: "line", x1: marginX, y1: contourY(0), x2: W - marginX, y2: contourY(0), stroke: BRASS, strokeWidth: 0.5, opacity: 0.3 }));
    }
    dataNote += ` / velocity(${fold.velocity.length})`;
  }
  if (has("accent")) {
    // drum punch dots on the tape (accent-driven)
    for (const e of fold.accent) {
      const acc = Math.max(0, Math.min(1, Number(e.value)));
      if (acc < 0.7) continue;
      drumEls.push(el({ shape: "circle", cx: beatAt(e.beat), cy: tapeY, r: 4 + acc * 6, fill: RUST, opacity: 0.55 + acc * 0.4 }));
    }
    dataNote += ` / accent(${fold.accent.length})`;
  }
  if (has("bends")) {
    // lead warp: markers displaced from the pitch reference (deviation from grid = microtonal thesis)
    const baseY = bedTop + 260;
    bendEls.push(el({ shape: "line", x1: marginX, y1: baseY, x2: W - marginX, y2: baseY, stroke: BRASS, strokeWidth: 1, opacity: 0.55 }));
    bendEls.push(el({ shape: "text", x: marginX + 6, y: baseY - 66, content: "MICROTONAL BENDS - DEVIATION FROM THE PITCH REFERENCE (SEMITONES x130)", size: 13, fill: BRASS, opacity: 0.75 }));
    for (const b of fold.bends) {
      const semi = Number(b.semitones);
      const y = baseY - semi * 130;
      const t = Math.max(-1, Math.min(1, semi / 2));
      // hue: warm brass -> cool violet as the bend climbs
      const mixR = Math.round(201 + (140 - 201) * Math.max(0, t));
      const mixG = Math.round(162 + (120 - 162) * Math.max(0, t));
      const mixB = Math.round(39 + (200 - 39) * Math.max(0, t));
      const color = `#${[mixR, mixG, mixB].map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, "0")).join("")}`;
      const x = beatAt(b.beat);
      bendEls.push(el({ shape: "line", x1: x, y1: baseY, x2: x, y2: y, stroke: color, strokeWidth: 1.5, opacity: 0.7 })); // stem = deviation
      bendEls.push(el({ shape: "line", x1: x - 34, y1: y, x2: x + 34, y2: y, stroke: color, strokeWidth: 3.5, opacity: 0.95 }));
      bendEls.push(el({ shape: "circle", cx: x, cy: y, r: 4.5, fill: color, opacity: 0.95 }));
    }
    dataNote += ` / bends(${fold.bends.length})`;
  }
  if (has("articulations")) {
    // articulation marks along the upper-mid band: kind -> character
    const markFor = (kind, x) => {
      const y = bedTop + 150;
      if (/staccato|sfz|percussive/.test(kind)) return [el({ shape: "circle", cx: x, cy: y, r: 4, fill: LEAD, opacity: 0.9 })];
      if (/legato|portato|tenuto/.test(kind)) return [el({ shape: "line", x1: x - 14, y1: y, x2: x + 14, y2: y, stroke: LEAD, strokeWidth: 3, opacity: 0.9 })];
      if (/vibrato|tremolo/.test(kind)) return [el({ shape: "polyline", points: [{ x: x - 14, y: y - 6 }, { x: x - 7, y: y + 6 }, { x: x, y: y - 6 }, { x: x + 7, y: y + 6 }, { x: x + 14, y: y - 6 }], stroke: LEAD, strokeWidth: 2.5, fill: "none", opacity: 0.9 })];
      if (/bend|marcato/.test(kind)) return [el({ shape: "line", x1: x - 10, y1: y, x2: x + 10, y2: y, stroke: LEAD, strokeWidth: 5, opacity: 0.9 })];
      return [el({ shape: "line", x1: x - 8, y1: y - 5, x2: x + 8, y2: y + 5, stroke: LEAD, strokeWidth: 2, opacity: 0.8 })];
    };
    articEls.push(el({ shape: "line", x1: marginX, y1: bedTop + 150, x2: W - marginX, y2: bedTop + 150, stroke: LEAD, strokeWidth: 0.5, opacity: 0.35 }));
    articEls.push(el({ shape: "text", x: marginX + 6, y: bedTop + 136, content: "ARTICULATION - 11 KINDS AS MARK CHARACTER", size: 13, fill: LEAD, opacity: 0.75 }));
    for (const a of fold.articulations) articEls.push(...markFor(String(a.kind), beatAt(a.beat)));
    dataNote += ` / articulations(${fold.articulations.length})`;
  }
}

/* ---------- composite ---------- */
const scene = { kind: "scene", background: INK, elements: [...bedEls, ...grooveEls, ...contourEls, ...bassEls, ...drumEls, ...bendEls, ...articEls] };
const art = {
  kind: "art", width: W, height: H, background: INK,
  layers: [
    { name: "machine-bed", scene: { kind: "scene", background: INK, elements: bedEls } },
    { name: "groove-push", scene: { kind: "scene", background: INK, elements: grooveEls } },
    { name: "dynamic-contour", scene: { kind: "scene", background: INK, elements: contourEls } },
    { name: "bass-dynamics", scene: { kind: "scene", background: INK, elements: bassEls } },
    { name: "drum-accents", scene: { kind: "scene", background: INK, elements: drumEls } },
    { name: "lead-bends", scene: { kind: "scene", background: INK, elements: bendEls } },
    { name: "articulations", scene: { kind: "scene", background: INK, elements: articEls } },
  ],
};

const report = call("gfx.analyse_scene", [scene, "expressive-machine"]);
const elementCount = report.metrics.find((m) => m.name === "elementCount")?.value;
if (typeof elementCount !== "number" || elementCount > 2500) throw new Error(`elements ${String(elementCount)} invalid or > 2500`);
const svg = call("gfx.art_svg", [art]);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "expressive-machine.svg"), svg, "utf8");
fs.writeFileSync(path.join(outDir, "expressive-machine-analysis.json"), JSON.stringify({ width: W, height: H, elements: elementCount, foldLoaded: fold !== null, dataNote, report }, null, 2) + "\n");
console.log(`expressive-machine.svg: ${elementCount} elements (${svg.length} chars) - ${dataNote}`);
