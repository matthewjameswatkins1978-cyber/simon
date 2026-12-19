/*
 * Simon Baby Graphics — VECTOR personality: precise illustration, typography,
 * page composition, turtle graphics.
 *
 * Two curated recipes:
 *   gfx.vector_lsystem   — parallel-rewriting L-system + turtle interpreter:
 *                          botanical/architectural linework with seeded growth
 *                          irregularity (step and angle micro-variation).
 *   gfx.vector_editorial — typographic/grid editorial layout: columns, rules,
 *                          headline and placeholder text massing on a
 *                          proportioned grid with intentional negative space.
 *
 * Pure, deterministic, bounded. Clean-room MIT (L-systems: Lindenmayer 1968,
 * formalism only).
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
import { hash2, mulberry32, assertSeed, assertCount } from "./noise.js";
import {
  TYPE_PT,
  TYPE_SCENE,
  mkEl,
  mkScene,
  assertElementCount,
} from "./element.js";
import { TYPE_ART } from "./svg.js";

export const TYPE_RULE = typeRecord({ from: TYPE_TEXT, to: TYPE_TEXT });

function assertText(v: unknown, label: string, max: number): string {
  if (typeof v !== "string" || v.length === 0 || v.length > max) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be 1..${max} chars`);
  }
  return v;
}

function assertPos(v: unknown, label: string, max: number): number {
  const n = assertFinite(v, label);
  if (n <= 0 || n > max) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be in (0,${max}], got ${n}`);
  }
  return n;
}

const MAX_REWRITE = 4096;

export const VECTOR_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.vector_lsystem",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "axiom", type: TYPE_TEXT },
      { name: "rules", type: typeList(TYPE_RULE) },
      { name: "iters", type: TYPE_NUM },
      { name: "angleDeg", type: TYPE_NUM },
      { name: "stepLen", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "L-system turtle drawing: F draws, f moves, +/- turns, [ ] branches; iters in [0,5], rewrite capped at 4096 chars; seeded step/angle irregularity gives organic line character",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const axiom = args[0];
      if (typeof axiom !== "string" || axiom.length === 0 || axiom.length > 16) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.vector_lsystem.axiom must be 1..16 chars");
      }
      const rulesRaw = args[1];
      if (!Array.isArray(rulesRaw) || rulesRaw.length > 8) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.vector_lsystem.rules must be a list of at most 8 rules");
      }
      const rules = new Map<string, string>();
      for (const rRaw of rulesRaw) {
        const r = rRaw as { from: string; to: string };
        if (typeof r.from !== "string" || r.from.length !== 1 || typeof r.to !== "string" || r.to.length > 32) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.vector_lsystem rules must be single-char 'from' and 'to' of at most 32 chars");
        }
        rules.set(r.from, r.to);
      }
      const iters = assertCount(args[2], "gfx.vector_lsystem.iters", 5);
      const angleDeg = assertFinite(args[3], "gfx.vector_lsystem.angleDeg");
      const stepLen = assertPos(args[4], "gfx.vector_lsystem.stepLen", 10000);
      const seed = assertSeed(args[5], "gfx.vector_lsystem.seed");

      // deterministic bounded rewriting
      let text = axiom;
      let truncated = false;
      for (let i = 0; i < iters && !truncated; i++) {
        let next = "";
        for (const ch of text) {
          next += rules.get(ch) ?? ch;
          if (next.length >= MAX_REWRITE) {
            next = next.slice(0, MAX_REWRITE);
            truncated = true;
            break;
          }
        }
        text = next;
      }

      // turtle with branching stack
      const rng = mulberry32(seed);
      let x = 0, y = 0, heading = -90;
      const stack: Array<{ x: number; y: number; h: number }> = [];
      const elements: unknown[] = [];
      for (const ch of text) {
        if (ch === "F") {
          const step = stepLen * (0.88 + rng() * 0.24);
          const h = heading + (rng() - 0.5) * 4;
          const rad = (h * Math.PI) / 180;
          const nx = x + Math.cos(rad) * step;
          const ny = y + Math.sin(rad) * step;
          elements.push(mkEl({
            shape: "line",
            x1: x, y1: y, x2: nx, y2: ny,
            strokeWidth: Math.max(0.02, stepLen * 0.06 * (0.7 + rng() * 0.6)),
            stroke: "#2c3d2f",
            opacity: 0.9,
          }));
          x = nx; y = ny;
          if (elements.length > 500) break;
        } else if (ch === "f") {
          const rad = (heading * Math.PI) / 180;
          x += Math.cos(rad) * stepLen;
          y += Math.sin(rad) * stepLen;
        } else if (ch === "+") heading += angleDeg * (0.95 + rng() * 0.1);
        else if (ch === "-") heading -= angleDeg * (0.95 + rng() * 0.1);
        else if (ch === "[") stack.push({ x, y, h: heading });
        else if (ch === "]") {
          const top = stack.pop();
          if (top) { x = top.x; y = top.y; heading = top.h; }
        }
      }
      assertElementCount(elements.length, "gfx.vector_lsystem");
      return mkScene("#fbf7ee", elements);
    },
  },
  {
    name: "gfx.vector_editorial",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "width", type: TYPE_NUM },
      { name: "height", type: TYPE_NUM },
      { name: "columns", type: TYPE_NUM },
      { name: "margin", type: TYPE_NUM },
      { name: "title", type: TYPE_TEXT },
      { name: "accentHex", type: TYPE_TEXT },
      { name: "inkHex", type: TYPE_TEXT },
      { name: "paperHex", type: TYPE_TEXT },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Editorial grid layout: headline, accent rule, column text massing (body rules with ragged right edges) and a figure block on a proportioned page; negative space is deliberate",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const width = assertPos(args[0], "gfx.vector_editorial.width", 10000);
      const height = assertPos(args[1], "gfx.vector_editorial.height", 10000);
      const columns = assertCount(args[2], "gfx.vector_editorial.columns", 8);
      const margin = assertFinite(args[3], "gfx.vector_editorial.margin");
      const title = args[4];
      if (typeof title !== "string" || title.length === 0 || title.length > 64) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.vector_editorial.title must be 1..64 chars");
      }
      const accent = assertHex(args[5], "gfx.vector_editorial.accentHex");
      const ink = assertHex(args[6], "gfx.vector_editorial.inkHex");
      const paper = assertHex(args[7], "gfx.vector_editorial.paperHex");
      const seed = assertSeed(args[8], "gfx.vector_editorial.seed");
      if (columns < 1) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.vector_editorial.columns must be >= 1");
      }
      if (margin < 0 || margin * 2 >= Math.min(width, height)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.vector_editorial.margin must leave a positive live area");
      }

      const rng = mulberry32(seed);
      const elements: unknown[] = [];
      const liveX = margin, liveY = margin, liveW = width - margin * 2, liveH = height - margin * 2;

      // headline block (top ~22% of live area) — hierarchy first
      const titleSize = Math.min(liveH * 0.12, liveW * 0.09);
      elements.push(mkEl({
        shape: "text", x: liveX, y: liveY + titleSize,
        size: titleSize, content: title, fill: ink,
      }));
      // accent rule under headline
      elements.push(mkEl({
        shape: "line", x1: liveX, y1: liveY + titleSize * 1.6, x2: liveX + liveW, y2: liveY + titleSize * 1.6,
        strokeWidth: Math.max(1, titleSize * 0.08), stroke: accent,
      }));

      // column text massing with ragged right edge; one column reserved for a figure
      const gutter = liveW * 0.02;
      const colW = (liveW - gutter * (columns - 1)) / columns;
      const bodyTop = liveY + titleSize * 2.1;
      const lineHeight = Math.max(2, liveH * 0.022);
      const figureCol = Math.floor(hash2(1, 1, seed) * columns);
      for (let c = 0; c < columns; c++) {
        const cx = liveX + c * (colW + gutter);
        if (c === figureCol) {
          // figure block: accent-tinted panel with caption rule (visual weight anchor)
          const fh = liveH * (0.34 + hash2(c, 5, seed) * 0.12);
          elements.push(mkEl({
            shape: "rect", x: cx, y: bodyTop, width: colW, height: fh,
            fill: accent, opacity: 0.85,
          }));
          elements.push(mkEl({
            shape: "line", x1: cx, y1: bodyTop + fh + lineHeight * 0.8, x2: cx + colW * 0.55, y2: bodyTop + fh + lineHeight * 0.8,
            strokeWidth: Math.max(1, lineHeight * 0.12), stroke: ink, opacity: 0.6,
          }));
          continue;
        }
        // ragged body lines
        let y = bodyTop;
        while (y < liveY + liveH - lineHeight) {
          const ragged = colW * (0.62 + hash2(c, Math.round(y), seed) * 0.38);
          elements.push(mkEl({
            shape: "line", x1: cx, y1: y, x2: cx + ragged, y2: y,
            strokeWidth: Math.max(0.5, lineHeight * 0.14), stroke: ink, opacity: 0.55 + rng() * 0.25,
          }));
          y += lineHeight * (1.6 + rng() * 0.2);
          if (elements.length > 460) break;
        }
      }
      assertElementCount(elements.length, "gfx.vector_editorial");
      return mkScene(paper, elements);
    },
  },
  {
    name: "gfx.vector_specimen",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "letter", type: TYPE_TEXT },
      { name: "name", type: TYPE_TEXT },
      { name: "accentHex", type: TYPE_TEXT },
      { name: "inkHex", type: TYPE_TEXT },
      { name: "paperHex", type: TYPE_TEXT },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_ART,
    summary:
      "Type-specimen sheet: hero letterform, a descending size ladder with tracking labels, and density rows — the typographic specimen as layered editable art",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const letter = assertText(args[0], "gfx.vector_specimen.letter", 2);
      const name = assertText(args[1], "gfx.vector_specimen.name", 48);
      const accent = assertHex(args[2], "gfx.vector_specimen.accentHex");
      const ink = assertHex(args[3], "gfx.vector_specimen.inkHex");
      const paper = assertHex(args[4], "gfx.vector_specimen.paperHex");
      const seed = assertSeed(args[5], "gfx.vector_specimen.seed");
      const W = 1000, H = 1250;
      const els: unknown[] = [];
      // hero letterform
      els.push(mkEl({ shape: "text", x: 90, y: 520, size: 430, content: letter, fill: ink }));
      els.push(mkEl({ shape: "text", x: 640, y: 300, size: 30, content: name, fill: ink }));
      els.push(mkEl({ shape: "line", x1: 642, y1: 330, x2: 940, y2: 330, strokeWidth: 3, stroke: accent }));
      els.push(mkEl({ shape: "text", x: 642, y: 372, size: 18, content: "a specimen in one letter", fill: "#57493a" }));
      // descending size ladder with labels
      let y = 640;
      for (const size of [96, 72, 54, 40, 30, 22, 16]) {
        els.push(mkEl({ shape: "text", x: 90, y, size, content: `${letter}${letter}${letter}`, fill: ink }));
        els.push(mkEl({ shape: "text", x: 320, y, size: 15, content: `${size}px · tracking ${Math.round(size / 8)}`, fill: "#57493a" }));
        els.push(mkEl({ shape: "line", x1: 90, y1: y + size * 0.35, x2: 940, y2: y + size * 0.35, strokeWidth: 0.8, stroke: ink, opacity: 0.35 }));
        y += size * 1.32;
      }
      // density rows: repetition at falling opacity (weight emulation)
      for (let r = 0; r < 3; r++) {
        els.push(mkEl({
          shape: "text", x: 90, y: 1130 + r * 34, size: 24,
          content: Array.from({ length: 18 }, () => letter).join(""),
          fill: ink, opacity: 0.85 - r * 0.25,
        }));
      }
      els.push(mkEl({ shape: "text", x: 90, y: 1230, size: 15, content: `set in the machine's hand · seed ${seed}`, fill: "#57493a" }));
      return freezeRec({
        kind: "art", width: W, height: H, background: paper,
        layers: Object.freeze([
          freezeRec({ name: "specimen", scene: mkScene(paper, els) }),
        ]),
      }) as unknown as SimonValue;
    },
  },
  {
    name: "gfx.vector_poster",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "title", type: TYPE_TEXT },
      { name: "subtitle", type: TYPE_TEXT },
      { name: "accentHex", type: TYPE_TEXT },
      { name: "inkHex", type: TYPE_TEXT },
      { name: "paperHex", type: TYPE_TEXT },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_ART,
    summary:
      "Poster composition: one dominant seeded geometric form, bold title lockup, accent bar and footer - the printed poster as layered editable art (the print-object set: sleeve, editorial, specimen, poster)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const title = assertText(args[0], "gfx.vector_poster.title", 40);
      const subtitle = assertText(args[1], "gfx.vector_poster.subtitle", 72);
      const accent = assertHex(args[2], "gfx.vector_poster.accentHex");
      const ink = assertHex(args[3], "gfx.vector_poster.inkHex");
      const paper = assertHex(args[4], "gfx.vector_poster.paperHex");
      const seed = assertSeed(args[5], "gfx.vector_poster.seed");
      const W = 900, H = 1200;
      const rng = mulberry32(seed);
      // dominant form: seeded choice among three geometric families
      const kind = hash2(1, 2, seed);
      const cx = W * (0.5 + (rng() - 0.5) * 0.16), cy = H * 0.42;
      const size = Math.min(W, H) * (0.34 + hash2(3, 4, seed) * 0.12);
      const form =
        kind < 0.34 ? mkEl({ shape: "circle", cx, cy, r: size * 0.62, fill: accent, opacity: 0.94 })
        : kind < 0.67 ? mkEl({
            shape: "polygon",
            points: Object.freeze([
              freezeRec({ x: cx, y: cy - size * 0.7 }),
              freezeRec({ x: cx + size * 0.62, y: cy + size * 0.5 }),
              freezeRec({ x: cx - size * 0.62, y: cy + size * 0.5 }),
            ]),
            fill: accent, opacity: 0.94,
          })
        : mkEl({ shape: "rect", x: cx - size * 0.55, y: cy - size * 0.4, width: size * 1.1, height: size * 0.8, fill: accent, opacity: 0.94 });
      // one thin orbit line for tension
      const orbit = mkEl({ shape: "circle", cx, cy, r: size * 0.86, stroke: ink, strokeWidth: 1.6, opacity: 0.7 });
      return freezeRec({
        kind: "art", width: W, height: H, background: paper,
        layers: Object.freeze([
          freezeRec({ name: "form", scene: mkScene(paper, Object.freeze([form, orbit])) }),
          freezeRec({ name: "typography", scene: mkScene(paper, Object.freeze([
            mkEl({ shape: "text", x: W * 0.08, y: H * 0.82, size: H * 0.085, content: title, fill: ink }),
            mkEl({ shape: "line", x1: W * 0.082, y1: H * 0.85, x2: W * 0.78, y2: H * 0.85, strokeWidth: 6, stroke: accent }),
            mkEl({ shape: "text", x: W * 0.082, y: H * 0.895, size: H * 0.026, content: subtitle, fill: ink, opacity: 0.8 }),
            mkEl({ shape: "text", x: W * 0.082, y: H * 0.965, size: H * 0.017, content: "printed in the machine's hand", fill: ink, opacity: 0.6 }),
          ])) }),
        ]),
      }) as unknown as SimonValue;
    },
  },
]);

