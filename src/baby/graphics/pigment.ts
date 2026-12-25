/*
 * Simon Baby Graphics — PIGMENT personality: charcoal, graphite, gouache,
 * dry brush and watercolour approximations.
 *
 * gfx.pigment_charcoal: charcoal tone is BUILT from layered broken strokes
 * (the real technique): passes of short jittered marks with smooth
 * line-weight variation and low per-pass opacity, direction loosely
 * aligned, density following tone. Reuses the structured-imperfection
 * primitives (jitter_pts, line_weight_profile) so the material character
 * is one mechanism across media.
 *
 * Pure, deterministic, bounded. Clean-room MIT.
 */
import { DataBoundaryError } from "../../core/data.js";
import {
  PureFnContext,
  PureFnContract,
  SimonValue,
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
} from "../../core/types.js";
import { assertFinite, assertHex, clamp01, freezeRec } from "./color.js";
import { COLOR_FUNCTIONS } from "./color.js";
import { assertSeed, mulberry32, hash2, assertCount, valueNoise2 } from "./noise.js";
import { IMPERFECTION_FUNCTIONS } from "./imperfection.js";
import {
  TYPE_PT,
  TYPE_SCENE,
  mkEl,
  mkScene,
  assertElementCount,
  ptsFrom,
} from "./element.js";
import { hatchPolygon } from "./element.js";

function call(table: readonly PureFnContract[], name: string, args: SimonValue[]): SimonValue {
  const f = table.find((x) => x.name === name);
  if (!f) throw new Error(`baby.graphics: missing ${name}`);
  return f.impl(args, {} as never);
}

function assertPos(v: unknown, label: string, max: number): number {
  const n = assertFinite(v, label);
  if (n <= 0 || n > max) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be in (0,${max}], got ${n}`);
  }
  return n;
}

export const PIGMENT_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.pigment_charcoal",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "tone", type: TYPE_NUM },
      { name: "scale", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Charcoal tone built from layered broken strokes: jittered short marks with smooth weight variation and low per-pass opacity, density following tone in [0,1], scale is the stroke length in px",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.pigment_charcoal.region", 3);
      const tone = clamp01(assertFinite(args[1], "gfx.pigment_charcoal.tone"));
      const scale = assertFinite(args[2], "gfx.pigment_charcoal.scale");
      const seed = assertSeed(args[3], "gfx.pigment_charcoal.seed");
      if (scale <= 0 || scale > 500) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.pigment_charcoal.scale must be in (0,500], got ${scale}`);
      }

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of poly) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const inside = (x: number, y: number): boolean => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const a = poly[i]!, b = poly[j]!;
          if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
        }
        return c;
      };

      // passes: charcoal builds tone by layering (1..3 passes by tone)
      const passes = tone <= 0.34 ? 1 : tone <= 0.7 ? 2 : 3;
      const perPass = Math.max(8, Math.round(40 + tone * 220));
      const rng = mulberry32(seed);
      const marks: Array<{ x1: number; y1: number; x2: number; y2: number; weight: number }> = [];
      for (let pass = 0; pass < passes; pass++) {
        const placed = call(IMPERFECTION_FUNCTIONS, "gfx.line_weight_profile", [perPass, scale * 0.08, scale * 0.03, seed + pass * 101]) as unknown as number[];
        for (let i = 0; i < perPass && marks.length < 460; i++) {
          // candidate mark centre inside the region (bounded rejection)
          let x = 0, y = 0, ok = false;
          for (let tries = 0; tries < 24 && !ok; tries++) {
            x = minX + rng() * (maxX - minX);
            y = minY + rng() * (maxY - minY);
            ok = inside(x, y);
          }
          if (!ok) continue;
          // loosely aligned broken stroke (charcoal grain: near-vertical drift)
          const ang = -Math.PI / 2 + (rng() - 0.5) * 1.1 + pass * 0.35;
          const len = scale * (0.35 + rng() * 0.5);
          const pts = call(IMPERFECTION_FUNCTIONS, "gfx.jitter_pts", [
            Object.freeze([
              freezeRec({ x: x - (Math.cos(ang) * len) / 2, y: y - (Math.sin(ang) * len) / 2 }),
              freezeRec({ x, y }),
              freezeRec({ x: x + (Math.cos(ang) * len) / 2, y: y + (Math.sin(ang) * len) / 2 }),
            ]),
            scale * 0.06, seed + i,
          ]) as unknown as Array<{ x: number; y: number }>;
          marks.push({ x1: pts[0]!.x, y1: pts[0]!.y, x2: pts[2]!.x, y2: pts[2]!.y, weight: placed[i] ?? scale * 0.07 });
        }
      }
      const elements = marks.map((mk, i) => mkEl({
        shape: "line",
        x1: mk.x1, y1: mk.y1, x2: mk.x2, y2: mk.y2,
        strokeWidth: Math.max(0.3, mk.weight * (0.7 + hashLike(i) * 0.6)),
        opacity: 0.16 + 0.3 * hashLike(i + 7),
        stroke: "#241c14",
      }));
      assertElementCount(elements.length, "gfx.pigment_charcoal");
      return mkScene("#f2ede2", elements);
    },
  },
  {
    name: "gfx.pigment_wash",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "tone", type: TYPE_NUM },
      { name: "layers", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Watercolour wash with wet-edge darkening: nested jittered insets of the region at falling opacity (uneven absorption), plus a darker pigment edge on the outer boundary — the material character of a drying wash",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.pigment_wash.region", 3);
      const tone = clamp01(assertFinite(args[1], "gfx.pigment_wash.tone"));
      const layers = assertCount(args[2], "gfx.pigment_wash.layers", 8);
      const seed = assertSeed(args[3], "gfx.pigment_wash.seed");
      if (layers < 1) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.pigment_wash.layers must be >= 1");
      }
      // centroid for inset scaling
      let cx = 0, cy = 0;
      for (const p of poly) { cx += p.x; cy += p.y; }
      cx /= poly.length; cy /= poly.length;
      const elements: unknown[] = [];
      for (let l = 0; l < layers; l++) {
        const shrink = 1 - (l / layers) * 0.55;
        const inset = poly.map((p, i) => freezeRec({
          x: cx + (p.x - cx) * shrink + (hash2(i, l, seed) - 0.5) * (1 - shrink) * 30,
          y: cy + (p.y - cy) * shrink + (hash2(i, l + 7, seed) - 0.5) * (1 - shrink) * 30,
        }));
        elements.push(mkEl({
          shape: "polygon",
          points: Object.freeze(inset),
          fill: "#3b2f7a",
          opacity: tone * 0.22,
        }));
      }
      // wet edge: the drying wash darkens at its boundary
      elements.push(mkEl({
        shape: "polygon",
        points: Object.freeze(poly.map((p) => freezeRec({ x: p.x, y: p.y }))),
        fill: "none",
        stroke: "#2a2060",
        strokeWidth: 2.2,
        opacity: 0.35 + tone * 0.5,
      }));
      assertElementCount(elements.length, "gfx.pigment_wash");
      return mkScene("#f6f1e7", elements);
    },
  },
  {
    name: "gfx.pigment_drybrush",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "tone", type: TYPE_NUM },
      { name: "scale", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Dry brush: dragged strokes that skip - each stroke is a chain of bristle segments with seeded gaps where the brush lost contact, tone in [0,1] sets how much ink the bristles carry",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.pigment_drybrush.region", 3);
      const tone = clamp01(assertFinite(args[1], "gfx.pigment_drybrush.tone"));
      const scale = assertFinite(args[2], "gfx.pigment_drybrush.scale");
      const seed = assertSeed(args[3], "gfx.pigment_drybrush.seed");
      if (scale <= 0 || scale > 500) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.pigment_drybrush.scale must be in (0,500], got ${scale}`);
      }
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of poly) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const inside = (x: number, y: number): boolean => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const a = poly[i]!, b = poly[j]!;
          if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
        }
        return c;
      };
      const rng = mulberry32(seed);
      const elements: unknown[] = [];
      const strokes = Math.max(4, Math.round(12 + tone * 30));
      for (let s = 0; s < strokes && elements.length < 470; s++) {
        // drag start inside the region
        let x = 0, y = 0, ok = false;
        for (let tries = 0; tries < 24 && !ok; tries++) {
          x = minX + rng() * (maxX - minX);
          y = minY + rng() * (maxY - minY);
          ok = inside(x, y);
        }
        if (!ok) continue;
        const ang = -0.45 + (rng() - 0.5) * 0.5; // loose drag direction
        const total = scale * (0.9 + rng() * 0.8);
        const pieces = 5;
        for (let p = 0; p < pieces; p++) {
          // bristle gaps: the brush skips where contact is lost
          const gapChance = 1 - tone * 0.75;
          if (hash2(s, p, seed) < gapChance) continue;
          const t0 = p / pieces, t1 = (p + 0.85) / pieces;
          elements.push(mkEl({
            shape: "line",
            x1: x + Math.cos(ang) * total * t0, y1: y + Math.sin(ang) * total * t0,
            x2: x + Math.cos(ang) * total * t1, y2: y + Math.sin(ang) * total * t1,
            strokeWidth: Math.max(0.4, scale * 0.12),
            opacity: 0.3 + tone * 0.5 + hash2(s, p + 3, seed) * 0.15,
            stroke: "#241c14",
          }));
        }
      }
      assertElementCount(elements.length, "gfx.pigment_drybrush");
      return mkScene("#f2ede2", elements);
    },
  },
  {
    name: "gfx.pigment_smudge",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "amount", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Wet smudge: the whole image drags softly along a smooth noise flow - fingers through wet pigment (amount in [0,1]; zero is identity; displacements are smooth so forms bend rather than break)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = args[0] as unknown as { kind: string; background: string; elements: ReadonlyArray<Record<string, unknown>> };
      if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.pigment_smudge.scene must be a graphic_scene");
      }
      const amount = clamp01(assertFinite(args[1], "gfx.pigment_smudge.amount"));
      const seed = assertSeed(args[2], "gfx.pigment_smudge.seed");
      if (amount === 0) {
        return mkScene(scene.background, scene.elements.map((e) => freezeRec({ ...e })));
      }
      const amp = amount * 28;
      const warp = (x: number, y: number) => {
        const ang = valueNoise2(x * 0.012, y * 0.012, seed) * Math.PI * 4;
        return { dx: Math.cos(ang) * amp, dy: Math.sin(ang) * amp };
      };
      const elements = scene.elements.map((e) => {
        const px = (e.cx as number) || (e.x as number) || ((e.x1 as number) + (e.x2 as number)) / 2;
        const py = (e.cy as number) || (e.y as number) || ((e.y1 as number) + (e.y2 as number)) / 2;
        const { dx, dy } = warp(px, py);
        return freezeRec({
          ...e,
          x: (e.x as number) + dx, y: (e.y as number) + dy,
          x1: (e.x1 as number) + dx, y1: (e.y1 as number) + dy,
          x2: (e.x2 as number) + dx, y2: (e.y2 as number) + dy,
          cx: (e.cx as number) + dx, cy: (e.cy as number) + dy,
          points: (e.points as ReadonlyArray<{ x: number; y: number }>).map((p) => {
            const w = warp(p.x, p.y);
            return freezeRec({ x: p.x + w.dx, y: p.y + w.dy });
          }),
        });
      });
      return mkScene(scene.background, elements);
    },
  },
  {
    name: "gfx.pigment_glaze",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "hexA", type: TYPE_TEXT },
      { name: "hexB", type: TYPE_TEXT },
      { name: "layers", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Painter's glazing: translucent layers of DIFFERENT pigments laid over each other - each inset layer travels the OKLab ramp so the colours mix where they overlap (the oil-glazing technique)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.pigment_glaze.region", 3);
      const hexA = assertHex(args[1], "gfx.pigment_glaze.hexA");
      const hexB = assertHex(args[2], "gfx.pigment_glaze.hexB");
      const layers = assertCount(args[3], "gfx.pigment_glaze.layers", 6);
      const seed = assertSeed(args[4], "gfx.pigment_glaze.seed");
      if (layers < 2) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.pigment_glaze.layers must be >= 2");
      }
      let cx = 0, cy = 0;
      for (const p of poly) { cx += p.x; cy += p.y; }
      cx /= poly.length; cy /= poly.length;
      const elements: unknown[] = [];
      for (let l = 0; l < layers; l++) {
        const shrink = 1 - (l / layers) * 0.5;
        const ink = call(COLOR_FUNCTIONS, "gfx.mix_oklch", [hexA, hexB, l / Math.max(1, layers - 1)]) as string;
        const inset = poly.map((p, i) => freezeRec({
          x: cx + (p.x - cx) * shrink + (hash2(i, l, seed) - 0.5) * (1 - shrink) * 26,
          y: cy + (p.y - cy) * shrink + (hash2(i, l + 7, seed) - 0.5) * (1 - shrink) * 26,
        }));
        elements.push(mkEl({
          shape: "polygon", points: Object.freeze(inset),
          fill: ink, opacity: 0.26,
        }));
      }
      assertElementCount(elements.length, "gfx.pigment_glaze");
      return mkScene("#f6f1e7", elements);
    },
  },
  {
    name: "gfx.pigment_graphite",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "tone", type: TYPE_NUM },
      { name: "angleDeg", type: TYPE_NUM },
      { name: "spacing", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Graphite pencil tone: fine parallel strokes whose weight and opacity are modulated by the paper tooth (smooth tonal ramps of pencil work, distinct from hatching's structural lines)",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.pigment_graphite.region", 3);
      const tone = clamp01(assertFinite(args[1], "gfx.pigment_graphite.tone"));
      const angleDeg = assertFinite(args[2], "gfx.pigment_graphite.angleDeg");
      const spacing = assertPos(args[3], "gfx.pigment_graphite.spacing", 60);
      const seed = assertSeed(args[4], "gfx.pigment_graphite.seed");
      const segs = hatchPolygon(poly, spacing, angleDeg, ctx);
      const elements: unknown[] = [];
      for (const [a, b] of segs) {
        const K = 4; // tooth grain travels along each stroke
        for (let k = 0; k < K; k++) {
          const t0 = k / K, t1 = (k + 0.92) / K;
          const x1 = a.x + (b.x - a.x) * t0, y1 = a.y + (b.y - a.y) * t0;
          const x2 = a.x + (b.x - a.x) * t1, y2 = a.y + (b.y - a.y) * t1;
          // the paper tooth bites: stroke weight and opacity grain with the grain
          const tooth = hash2(Math.round(x1), Math.round(y1), seed);
          elements.push(mkEl({
            shape: "line", x1, y1, x2, y2,
            strokeWidth: Math.max(0.15, spacing * (0.06 + tone * 0.14) * (0.75 + tooth * 0.5)),
            stroke: "#3a3a3c",
            opacity: (0.25 + tone * 0.6) * (0.7 + tooth * 0.45),
          }));
          if (elements.length > 490) break;
        }
        if (elements.length > 490) break;
      }
      assertElementCount(elements.length, "gfx.pigment_graphite");
      return mkScene("#f2ede2", elements);
    },
  },
  {
    name: "gfx.pigment_gouache",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "hex", type: TYPE_TEXT },
      { name: "tone", type: TYPE_NUM },
      { name: "layers", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Gouache: OPAQUE irregular wash - single pigment laid in 1..3 crisp-edged patches (high opacity, dry-edged jitter), the opposite physics of translucent watercolour",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.pigment_gouache.region", 3);
      const hex = assertHex(args[1], "gfx.pigment_gouache.hex");
      const tone = clamp01(assertFinite(args[2], "gfx.pigment_gouache.tone"));
      const layers = assertCount(args[3], "gfx.pigment_gouache.layers", 3);
      const seed = assertSeed(args[4], "gfx.pigment_gouache.seed");
      if (layers < 1) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.pigment_gouache.layers must be >= 1");
      }
      let cx = 0, cy = 0;
      for (const p of poly) { cx += p.x; cy += p.y; }
      cx /= poly.length; cy /= poly.length;
      const elements: unknown[] = [];
      for (let l = 0; l < layers; l++) {
        // opaque patches: slight offsets, dry-edged jitter (crisp, not fading)
        const ox = (hash2(l, 11, seed) - 0.5) * 14;
        const oy = (hash2(l, 13, seed) - 0.5) * 14;
        const inset = 1 - l * 0.14;
        const patch = poly.map((p, i) => freezeRec({
          x: cx + (p.x - cx) * inset + ox + (hash2(i, l * 7 + 3, seed) - 0.5) * 9,
          y: cy + (p.y - cy) * inset + oy + (hash2(i, l * 7 + 9, seed) - 0.5) * 9,
        }));
        elements.push(mkEl({
          shape: "polygon", points: Object.freeze(patch),
          fill: hex,
          opacity: Math.min(1, (0.55 + tone * 0.45) * (1 - l * 0.12)),
        }));
      }
      assertElementCount(elements.length, "gfx.pigment_gouache");
      return mkScene("#f2ede2", elements);
    },
  },
]);






function hashLike(i: number): number {
  let h = Math.imul(i + 1, 0x9e3779b1) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
