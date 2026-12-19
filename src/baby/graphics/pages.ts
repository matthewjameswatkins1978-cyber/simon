/*
 * Simon Baby Graphics — page recipes: editorial plate and record sleeve.
 *
 * Stage C Batch 1 (SIMON-BABY-INTEGRATE-003): "distinctive editable
 * record-sleeve / editorial illustration recipe". These generalise the
 * collection pieces (The Printed Garden, The Quiet Machine, the Harmonic
 * Engraving sleeve) into reusable, seeded, adjustable processes —
 * the artwork identity lives in the composition ratios and the
 * imperfection machinery, not in hard-coded pixels.
 *
 * Output is layered art (TYPE_ART / TYPE_SLEEVE): editable groups, fully
 * deterministic per (inputs, seed). Clean-room MIT.
 */
import { DataBoundaryError } from "../../core/data.js";
import {
  PureFnContract,
  SimonValue,
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
  typeRecord,
} from "../../core/types.js";
import { assertHex, assertFinite, freezeRec } from "./color.js";
import { assertSeed, assertCount, hash2, mulberry32 } from "./noise.js";
import { INK_FUNCTIONS } from "./ink.js";
import { GEOMETRY_FUNCTIONS } from "./geometry.js";
import { TYPE_ART } from "./svg.js";
import { TYPE_SCENE, mkEl, mkScene } from "./element.js";

export const TYPE_SLEEVE = typeRecord({ front: TYPE_ART, back: TYPE_ART });

const MAX_TRACKS = 12;

function call(table: readonly PureFnContract[], name: string, args: SimonValue[]): SimonValue {
  const f = table.find((x) => x.name === name);
  if (!f) throw new Error(`baby.graphics: missing ${name}`);
  return f.impl(args, {} as never);
}

function assertText(v: unknown, label: string, max: number): string {
  if (typeof v !== "string" || v.length === 0 || v.length > max) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be 1..${max} chars`);
  }
  return v;
}

function assertDim(v: unknown, label: string): number {
  const n = assertFinite(v, label);
  if (n < 100 || n > 10000) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be in [100,10000], got ${n}`);
  }
  return n;
}

export const PAGES_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.editorial_plate",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "width", type: TYPE_NUM },
      { name: "height", type: TYPE_NUM },
      { name: "headline", type: TYPE_TEXT },
      { name: "deck", type: TYPE_TEXT },
      { name: "accentHex", type: TYPE_TEXT },
      { name: "inkHex", type: TYPE_TEXT },
      { name: "paperHex", type: TYPE_TEXT },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_ART,
    summary:
      "Reusable editorial illustration plate: headline/deck hierarchy, accent rule, ragged body massing, a seeded hatched figure panel with a geometric form — layered editable art with deliberate negative space",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const w = assertDim(args[0], "gfx.editorial_plate.width");
      const h = assertDim(args[1], "gfx.editorial_plate.height");
      const headline = assertText(args[2], "gfx.editorial_plate.headline", 64);
      const deck = assertText(args[3], "gfx.editorial_plate.deck", 96);
      const accent = assertHex(args[4], "gfx.editorial_plate.accentHex");
      const ink = assertHex(args[5], "gfx.editorial_plate.inkHex");
      const paper = assertHex(args[6], "gfx.editorial_plate.paperHex");
      const seed = assertSeed(args[7], "gfx.editorial_plate.seed");

      const rng = mulberry32(seed);
      const m = w * 0.07; // margin ratio (composition proportion)
      // figure panel: hatched field + one geometric form, right of centre
      const fx = w * 0.46, fy = h * 0.30, fw = w * 0.46, fh = h * 0.52;
      const hatch = call(INK_FUNCTIONS, "gfx.ink_hatch", [
        Object.freeze([
          freezeRec({ x: fx, y: fy }),
          freezeRec({ x: fx + fw, y: fy + fh * 0.12 }),
          freezeRec({ x: fx + fw, y: fy + fh }),
          freezeRec({ x: fx, y: fy + fh * 0.92 }),
        ]),
        0.32 + rng() * 0.2, 14 + rng() * 26, Math.max(4, fw / 26), 1.1, seed,
      ]) as unknown as { elements: ReadonlyArray<unknown> };
      const formR = Math.min(fw, fh) * (0.18 + hash2(1, 2, seed) * 0.1);
      const figure = [
        ...hatch.elements,
        mkEl({ shape: "circle", cx: fx + fw * (0.35 + hash2(3, 4, seed) * 0.3), cy: fy + fh * 0.45, r: formR, fill: accent, opacity: 0.92 }),
      ];
      // ragged body massing (placeholder text weight), left column below deck
      const lines = Math.floor((h * 0.42) / (h * 0.036));
      const body: unknown[] = [];
      for (let i = 0; i < lines; i++) {
        body.push(mkEl({
          shape: "line",
          x1: m, y1: h * 0.34 + i * h * 0.036,
          x2: m + w * 0.32 * (0.62 + hash2(i, 7, seed) * 0.38), y2: h * 0.34 + i * h * 0.036,
          strokeWidth: Math.max(1, h * 0.004), stroke: ink, opacity: 0.55,
        }));
      }
      return freezeRec({
        kind: "art",
        width: w,
        height: h,
        background: paper,
        layers: Object.freeze([
          freezeRec({ name: "figure", scene: mkScene(paper, figure) }),
          freezeRec({ name: "typography", scene: mkScene(paper, Object.freeze([
            mkEl({ shape: "text", x: m, y: h * 0.14, size: Math.min(h * 0.09, w * 0.075), content: headline, fill: ink }),
            mkEl({ shape: "text", x: m, y: h * 0.19, size: h * 0.028, content: deck, fill: ink, opacity: 0.75 }),
            mkEl({ shape: "line", x1: m, y1: h * 0.215, x2: m + w * 0.42, y2: h * 0.215, strokeWidth: Math.max(2, h * 0.005), stroke: accent }),
            ...body,
          ])) }),
        ]),
      }) as unknown as SimonValue;
    },
  },
  {
    name: "gfx.sleeve_spread",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "title", type: TYPE_TEXT },
      { name: "subtitle", type: TYPE_TEXT },
      { name: "tracks", type: typeList(TYPE_TEXT) },
      { name: "accentHex", type: TYPE_TEXT },
      { name: "inkHex", type: TYPE_TEXT },
      { name: "paperHex", type: TYPE_TEXT },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SLEEVE,
    summary:
      "Reusable record-sleeve spread: front (title lockup, seeded p6m lattice focal mass with deliberate bleed, harmonic halo, hatch band) and back (tracklist typography, credits, stipple panel) — layered editable art",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const title = assertText(args[0], "gfx.sleeve_spread.title", 40);
      const subtitle = assertText(args[1], "gfx.sleeve_spread.subtitle", 72);
      const tracksRaw = args[2];
      if (!Array.isArray(tracksRaw) || tracksRaw.length < 1 || tracksRaw.length > MAX_TRACKS) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.sleeve_spread.tracks must be 1..${MAX_TRACKS} lines`);
      }
      const tracks = tracksRaw.map((t, i) => assertText(t, `gfx.sleeve_spread.tracks[${i}]`, 32));
      const accent = assertHex(args[3], "gfx.sleeve_spread.accentHex");
      const ink = assertHex(args[4], "gfx.sleeve_spread.inkHex");
      const paper = assertHex(args[5], "gfx.sleeve_spread.paperHex");
      const seed = assertSeed(args[6], "gfx.sleeve_spread.seed");
      const S = 1200;

      // FRONT: hatch band low-right, p6m lattice focal mass with edge bleed,
      // halo rings, title lockup upper-left over deliberate negative space
      const band = call(INK_FUNCTIONS, "gfx.ink_hatch", [
        Object.freeze([
          freezeRec({ x: S * 0.28, y: S }), freezeRec({ x: S, y: S * 0.35 }),
          freezeRec({ x: S, y: S }), freezeRec({ x: S * 0.28, y: S }),
        ]),
        0.42, 24, 10, 1.1, seed,
      ]) as unknown as { elements: ReadonlyArray<unknown> };
      const motif = call(GEOMETRY_FUNCTIONS, "gfx.geometry_wallpaper", [
        Object.freeze([
          freezeRec({ x: 46, y: 0 }), freezeRec({ x: 78, y: 54 }), freezeRec({ x: 14, y: 54 }),
        ]),
        "p6m", 150, 4, accent, seed,
      ]) as unknown as { elements: ReadonlyArray<unknown> };
      const front = freezeRec({
        kind: "art", width: S, height: S, background: paper,
        layers: Object.freeze([
          freezeRec({ name: "hatch-band", scene: mkScene(paper, band.elements) }),
          freezeRec({ name: "motif", scene: mkScene(paper, Object.freeze(motif.elements.map((e) => {
            // polygon points must be translated, not x/y fields
            const elRec = e as Record<string, unknown>;
            const pts = (elRec.points as ReadonlyArray<{ x: number; y: number }>).map((p) =>
              freezeRec({ x: p.x + S * 0.55, y: p.y + S * 0.42 }));
            return freezeRec({ ...elRec, points: Object.freeze(pts) });
          }))) }),
          freezeRec({ name: "halo", scene: mkScene(paper, Object.freeze([
            mkEl({ shape: "circle", cx: S * 0.72, cy: S * 0.68, r: S * 0.26, stroke: ink, strokeWidth: 2.5, opacity: 0.85 }),
            mkEl({ shape: "circle", cx: S * 0.72, cy: S * 0.68, r: S * 0.21, stroke: accent, strokeWidth: 1.8, opacity: 0.8 }),
          ])) }),
          freezeRec({ name: "typography", scene: mkScene(paper, Object.freeze([
            mkEl({ shape: "text", x: S * 0.07, y: S * 0.145, size: S * 0.086, content: title, fill: ink }),
            mkEl({ shape: "line", x1: S * 0.072, y1: S * 0.185, x2: S * 0.47, y2: S * 0.185, strokeWidth: 5, stroke: accent }),
            mkEl({ shape: "text", x: S * 0.072, y: S * 0.23, size: S * 0.025, content: subtitle, fill: ink, opacity: 0.8 }),
          ])) }),
        ]),
      });

      // BACK: tracklist typography + stipple panel
      const backType: unknown[] = [
        mkEl({ shape: "text", x: S * 0.07, y: S * 0.11, size: S * 0.037, content: title, fill: ink }),
        mkEl({ shape: "line", x1: S * 0.072, y1: S * 0.14, x2: S * 0.55, y2: S * 0.14, strokeWidth: 3, stroke: accent }),
      ];
      const rowH = Math.min(0.07, 0.62 / tracks.length);
      for (let i = 0; i < tracks.length; i++) {
        backType.push(mkEl({ shape: "text", x: S * 0.072, y: S * (0.22 + i * rowH), size: S * 0.025, content: tracks[i]!, fill: ink }));
        backType.push(mkEl({
          shape: "line", x1: S * 0.072, y1: S * (0.235 + i * rowH), x2: S * 0.55, y2: S * (0.235 + i * rowH),
          strokeWidth: 1, stroke: ink, opacity: 0.5,
        }));
      }
      const panel = call(INK_FUNCTIONS, "gfx.ink_stipple", [
        Object.freeze([
          freezeRec({ x: S * 0.63, y: S * 0.2 }), freezeRec({ x: S * 0.93, y: S * 0.2 }),
          freezeRec({ x: S * 0.93, y: S * 0.7 }), freezeRec({ x: S * 0.63, y: S * 0.7 }),
        ]),
        0.28, 11, seed,
      ]) as unknown as { elements: ReadonlyArray<unknown> };
      const back = freezeRec({
        kind: "art", width: S, height: S, background: paper,
        layers: Object.freeze([
          freezeRec({ name: "texture", scene: mkScene(paper, panel.elements) }),
          freezeRec({ name: "typography", scene: mkScene(paper, Object.freeze(backType)) }),
        ]),
      });

      return freezeRec({ front, back }) as unknown as SimonValue;
    },
  },
]);
