/*
 * Simon Baby Graphics — INK personality: engraving, etching, pen drawing.
 *
 * Two curated recipes:
 *   gfx.ink_hatch   — cross-hatching fills honouring tone via layered line
 *                     directions (engraving/etching), with natural line-weight
 *                     variation and seeded endpoint irregularity (ink bleed).
 *   gfx.ink_stipple — stipple/etching linework: seeded dots and short strokes
 *                     whose density follows tone.
 *
 * Both are adjustable procedural processes (tone, spacing, weight, seed),
 * pure and deterministic. Output is std.scene-compatible graphic_scene.
 * Clean-room MIT.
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
import { assertFinite, freezeRec } from "./color.js";
import { hash2, mulberry32, assertSeed, assertCount, valueNoise2 } from "./noise.js";
import {
  TYPE_PT,
  TYPE_SCENE,
  hatchPolygon,
  mkEl,
  mkScene,
  assertElementCount,
  ptsFrom,
} from "./element.js";

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function assertTone(v: unknown, label: string): number {
  return clamp01(assertFinite(v, label));
}

function assertPos(v: unknown, label: string, max: number): number {
  const n = assertFinite(v, label);
  if (n <= 0 || n > max) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be in (0,${max}], got ${n}`);
  }
  return n;
}

export const INK_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.ink_hatch",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "tone", type: TYPE_NUM },
      { name: "angleDeg", type: TYPE_NUM },
      { name: "spacing", type: TYPE_NUM },
      { name: "weight", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Engraving cross-hatching: hatch a polygon at tone in [0,1]; tone adds cross-hatch layers at rotating angles; natural line weights and ink-bleed endpoint jitter from the seed",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.ink_hatch.region", 3);
      const tone = assertTone(args[1], "gfx.ink_hatch.tone");
      const angleDeg = assertFinite(args[2], "gfx.ink_hatch.angleDeg");
      const spacing = assertPos(args[3], "gfx.ink_hatch.spacing", 500);
      const weight = assertPos(args[4], "gfx.ink_hatch.weight", 100);
      const seed = assertSeed(args[5], "gfx.ink_hatch.seed");

      // Tone 0 -> one loose layer; tone 1 -> three tight crossing layers.
      const layers = tone <= 0.33 ? 1 : tone <= 0.66 ? 2 : 3;
      const effSpacing = spacing / (1 + tone * 1.5);
      const segs: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
      for (let l = 0; l < layers; l++) {
        const angle = angleDeg + l * (45 + (hash2(l, 9, seed) * 2 - 1) * 6);
        for (const [a, b] of hatchPolygon(poly, effSpacing, angle, ctx)) {
          segs.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
        }
      }
      assertElementCount(segs.length, "gfx.ink_hatch");

      const rng = mulberry32(seed);
      const elements = segs.map((s, i) => {
        // natural line weight: smooth variation around the nominal weight
        const wVar = weight * (0.75 + rng() * 0.5);
        // ink bleed: tiny endpoint displacement
        const j = weight * 0.12;
        return mkEl({
          shape: "line",
          x1: s.x1 + (rng() - 0.5) * j,
          y1: s.y1 + (rng() - 0.5) * j,
          x2: s.x2 + (rng() - 0.5) * j,
          y2: s.y2 + (rng() - 0.5) * j,
          strokeWidth: Math.max(0.01, wVar),
          opacity: 0.85 + rng() * 0.15,
          stroke: "#1a1410",
          fill: "none",
        });
      });
      return mkScene("#f6f1e7", elements);
    },
  },
  {
    name: "gfx.ink_stipple",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "tone", type: TYPE_NUM },
      { name: "dotSize", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Etching/stipple linework: seeded dots and short strokes at density following tone in [0,1]; bounding grid is deterministic from the seed",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.ink_stipple.region", 3);
      const tone = assertTone(args[1], "gfx.ink_stipple.tone");
      const dotSize = assertPos(args[2], "gfx.ink_stipple.dotSize", 50);
      const seed = assertSeed(args[3], "gfx.ink_stipple.seed");

      // deterministic bounding box of the region
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of poly) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      // even-odd point-in-polygon
      const inside = (x: number, y: number): boolean => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const a = poly[i]!, b = poly[j]!;
          if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
        }
        return c;
      };

      const cell = dotSize * (1.6 - tone * 0.9); // denser with tone
      const cols = Math.max(1, Math.ceil((maxX - minX) / cell));
      const rows = Math.max(1, Math.ceil((maxY - minY) / cell));
      if (cols * rows > 20000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.ink_stipple grid too fine (${cols * rows} candidate cells > 20000); raise dotSize`);
      }

      const rng = mulberry32(seed);
      const elements: unknown[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const jx = (hash2(c, r, seed) - 0.5) * cell * 0.9;
          const jy = (hash2(c, r, seed + 7) - 0.5) * cell * 0.9;
          const x = minX + (c + 0.5) * cell + jx;
          const y = minY + (r + 0.5) * cell + jy;
          if (!inside(x, y)) continue;
          // tone-scaled keep probability, streak-like along a preferred direction
          const keep = hash2(c, r, seed + 13);
          if (keep > 0.15 + tone * 0.8) continue;
          const streak = hash2(c, r, seed + 29);
          if (streak < 0.5 + tone * 0.2) {
            // short etched stroke
            const len = dotSize * (0.5 + streak);
            const ang = (hash2(c, r, seed + 31) * 2 - 1) * 0.5 + -0.7;
            elements.push(mkEl({
              shape: "line",
              x1: x - (Math.cos(ang) * len) / 2,
              y1: y - (Math.sin(ang) * len) / 2,
              x2: x + (Math.cos(ang) * len) / 2,
              y2: y + (Math.sin(ang) * len) / 2,
              strokeWidth: Math.max(0.02, dotSize * 0.12 * (0.6 + rng() * 0.8)),
              opacity: 0.7 + rng() * 0.3,
              stroke: "#221b12",
            }));
          } else {
            elements.push(mkEl({
              shape: "circle",
              cx: x,
              cy: y,
              r: Math.max(0.02, dotSize * 0.16 * (0.6 + rng() * 0.8)),
              fill: "#221b12",
              opacity: 0.6 + rng() * 0.4,
            }));
          }
        }
      }
      assertElementCount(elements.length, "gfx.ink_stipple");
      return mkScene("#f6f1e7", elements);
    },
  },
  {
    name: "gfx.ink_engrave",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "tone0", type: TYPE_NUM },
      { name: "tone1", type: TYPE_NUM },
      { name: "angleDeg", type: TYPE_NUM },
      { name: "spacing", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Line-engraving shading (bank-note/plate engraving): contour lines whose WEIGHT follows the tone gradient — tone is built by engraved line thickness, the way a burin shades; segments split per line for smooth weight travel",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.ink_engrave.region", 3);
      const tone0 = clamp01(assertFinite(args[1], "gfx.ink_engrave.tone0"));
      const tone1 = clamp01(assertFinite(args[2], "gfx.ink_engrave.tone1"));
      const angleDeg = assertFinite(args[3], "gfx.ink_engrave.angleDeg");
      const spacing = assertPos(args[4], "gfx.ink_engrave.spacing", 500);
      const seed = assertSeed(args[5], "gfx.ink_engrave.seed");

      const segs = hatchPolygon(poly, spacing, angleDeg, ctx);
      const elements: unknown[] = [];
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of poly) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const diag = Math.max(1e-9, (maxX - minX) + (maxY - minY));
      for (const [a, b] of segs) {
        const K = 5; // weight travels along each contour in segments
        for (let k = 0; k < K; k++) {
          const t0 = k / K, t1 = (k + 1) / K;
          const x1 = a.x + (b.x - a.x) * t0, y1 = a.y + (b.y - a.y) * t0;
          const x2 = a.x + (b.x - a.x) * t1, y2 = a.y + (b.y - a.y) * t1;
          const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
          const g = ((mx - minX) + (my - minY)) / diag;
          const tone = clamp01(tone0 + (tone1 - tone0) * g + (hash2(k, Math.round(my), seed) - 0.5) * 0.06);
          elements.push(mkEl({
            shape: "line", x1, y1, x2, y2,
            strokeWidth: Math.max(0.08, 0.1 + tone * 3.2),
            stroke: "#1a1410", opacity: 0.95,
          }));
          if (elements.length > 500) break;
        }
        if (elements.length > 500) break;
      }
      assertElementCount(elements.length, "gfx.ink_engrave");
      return mkScene("#f6f1e7", elements);
    },
  },
  {
    name: "gfx.ink_guilloche",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "cx", type: TYPE_NUM },
      { name: "cy", type: TYPE_NUM },
      { name: "radius", type: TYPE_NUM },
      { name: "lobes", type: TYPE_NUM },
      { name: "turns", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Guilloche rosette (engine-turned security printing, 18th century): an epitrochoid polyline whose precision carries a seeded hand-engraved micro-variation; lobes sets the petal count, turns the winding",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const cx = assertFinite(args[0], "gfx.ink_guilloche.cx");
      const cy = assertFinite(args[1], "gfx.ink_guilloche.cy");
      const radius = assertPos(args[2], "gfx.ink_guilloche.radius", 10000);
      const lobes = assertCount(args[3], "gfx.ink_guilloche.lobes", 24);
      const turns = assertFinite(args[4], "gfx.ink_guilloche.turns");
      const seed = assertSeed(args[5], "gfx.ink_guilloche.seed");
      if (lobes < 2) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.ink_guilloche.lobes must be >= 2");
      }
      if (turns <= 0 || turns > 24) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.ink_guilloche.turns must be in (0,24], got ${turns}`);
      }
      // epitrochoid: rolling circle radius derived from the lobe count
      const R = radius, r = radius / lobes;
      // classic guilloche keeps d near r: d > R/2 tangles the rosette
      const d = r * (0.35 + hash2(1, 2, seed) * 1.1);
      const points: Array<{ x: number; y: number }> = [];
      const N = 250;
      for (let i = 0; i <= N; i++) {
        const t = (i / N) * turns * 2 * Math.PI;
        const k = (R + r) / r;
        const x = cx + (R + r) * Math.cos(t) - d * Math.cos(k * t);
        const y = cy + (R + r) * Math.sin(t) - d * Math.sin(k * t);
        // hand-engraved micro-variation (0.3% — guilloche is precise)
        points.push(freezeRec({
          x: x + (hash2(i, 5, seed) - 0.5) * radius * 0.006,
          y: y + (hash2(i, 9, seed) - 0.5) * radius * 0.006,
        }));
      }
      return mkScene("#f6f1e7", Object.freeze([
        mkEl({
          shape: "polyline", points: Object.freeze(points),
          stroke: "#1a2a52", strokeWidth: 1.1, opacity: 0.85,
        }),
      ]));
    },
  },
  {
    name: "gfx.ink_guilloche_family",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "cx", type: TYPE_NUM },
      { name: "cy", type: TYPE_NUM },
      { name: "radius", type: TYPE_NUM },
      { name: "lobes", type: TYPE_NUM },
      { name: "rings", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Guilloche family stack (bank-note ornament): nested rosettes at shrinking radii with per-ring engraved variation - the security-printing plate of interlocking engine-turned rings",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const cx = assertFinite(args[0], "gfx.ink_guilloche_family.cx");
      const cy = assertFinite(args[1], "gfx.ink_guilloche_family.cy");
      const radius = assertPos(args[2], "gfx.ink_guilloche_family.radius", 10000);
      const lobes = assertCount(args[3], "gfx.ink_guilloche_family.lobes", 24);
      const rings = assertCount(args[4], "gfx.ink_guilloche_family.rings", 6);
      const seed = assertSeed(args[5], "gfx.ink_guilloche_family.seed");
      if (lobes < 2) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.ink_guilloche_family.lobes must be >= 2");
      }
      if (rings < 1) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.ink_guilloche_family.rings must be >= 1");
      }
      const elements: unknown[] = [];
      for (let ring = 0; ring < rings; ring++) {
        const R = radius * (1 - ring * 0.155);
        const r = R / lobes;
        const d = r * (0.35 + hash2(ring, 2, seed) * 1.1);
        const k = (R + r) / r;
        const points: Array<{ x: number; y: number }> = [];
        const N = 200;
        for (let i = 0; i <= N; i++) {
          const t = (i / N) * 2 * Math.PI;
          const x = cx + (R + r) * Math.cos(t) - d * Math.cos(k * t);
          const y = cy + (R + r) * Math.sin(t) - d * Math.sin(k * t);
          points.push(freezeRec({
            x: x + (hash2(i, ring + 5, seed) - 0.5) * radius * 0.005,
            y: y + (hash2(i, ring + 9, seed) - 0.5) * radius * 0.005,
          }));
        }
        elements.push(mkEl({
          shape: "polyline", points: Object.freeze(points),
          stroke: "#1a2a52", strokeWidth: 1.0, opacity: 0.8,
        }));
      }
      assertElementCount(elements.length, "gfx.ink_guilloche_family");
      return mkScene("#f6f1e7", elements);
    },
  },
  {
    name: "gfx.ink_scribble",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "energy", type: TYPE_NUM },
      { name: "steps", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Automatic drawing (surrealist automatism): one continuous scribble that wanders on momentum-carrying noise inside the region - energy in [0,1] sets how wildly the hand travels",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.ink_scribble.region", 3);
      const energy = clamp01(assertFinite(args[1], "gfx.ink_scribble.energy"));
      const steps = assertCount(args[2], "gfx.ink_scribble.steps", 240);
      const seed = assertSeed(args[3], "gfx.ink_scribble.seed");
      if (steps < 2) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.ink_scribble.steps must be >= 2");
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
      let x = minX + (maxX - minX) * (0.3 + rng() * 0.4);
      let y = minY + (maxY - minY) * (0.3 + rng() * 0.4);
      let heading = rng() * Math.PI * 2;
      const stepLen = Math.max(1, Math.min(maxX - minX, maxY - minY) * (0.02 + energy * 0.06));
      const points: Array<{ x: number; y: number }> = [{ x, y }];
      for (let s = 0; s < steps; s++) {
        // momentum + noise: the hand curves, it does not teleport
        const turn = (valueNoise2(s * 0.14, 3.7, seed) - 0.5) * (0.5 + energy * 2.6);
        heading += turn;
        const nx = x + Math.cos(heading) * stepLen;
        const ny = y + Math.sin(heading) * stepLen;
        if (!inside(nx, ny)) {
          heading += Math.PI * (0.6 + rng() * 0.8); // bounce back inside
          continue;
        }
        x = nx; y = ny;
        points.push(freezeRec({ x, y }));
      }
      return mkScene("#f6f1e7", Object.freeze([
        mkEl({
          shape: "polyline", points: Object.freeze(points),
          stroke: "#1a1410", strokeWidth: 1.6, opacity: 0.85,
        }),
      ]));
    },
  },
  {
    name: "gfx.ink_stipple_flow",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "scale", type: TYPE_NUM },
      { name: "dotSize", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Flow-density stipple: dot density follows a smooth noise field - tone varies through the drawing itself (the pointillist technique of shading by dot clustering)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.ink_stipple_flow.region", 3);
      const scale = assertFinite(args[1], "gfx.ink_stipple_flow.scale");
      const dotSize = assertPos(args[2], "gfx.ink_stipple_flow.dotSize", 50);
      const seed = assertSeed(args[3], "gfx.ink_stipple_flow.seed");
      if (scale < 1 || scale > 64) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.ink_stipple_flow.scale must be in [1,64], got ${scale}`);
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
      const cell = dotSize * 1.15;
      const cols = Math.max(1, Math.ceil((maxX - minX) / cell));
      const rows = Math.max(1, Math.ceil((maxY - minY) / cell));
      if (cols * rows > 16000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.ink_stipple_flow grid too fine (${cols * rows} cells > 16000); raise dotSize`);
      }
      const elements: unknown[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = minX + (c + 0.5) * cell + (hash2(c, r, seed) - 0.5) * cell * 0.9;
          const y = minY + (r + 0.5) * cell + (hash2(c, r, seed + 7) - 0.5) * cell * 0.9;
          if (!inside(x, y)) continue;
          // density follows the noise field: clusters form where the field is high
          const field = valueNoise2((x - minX) / (maxX - minX) * scale, (y - minY) / Math.max(1, maxY - minY) * scale, seed);
          if (hash2(c, r, seed + 13) > field * 1.15) continue;
          elements.push(mkEl({
            shape: "circle", cx: x, cy: y,
            r: dotSize * 0.2 * (0.6 + hash2(c, r, seed + 17) * 0.8),
            fill: "#221b12", opacity: 0.55 + hash2(c, r, seed + 19) * 0.4,
          }));
          if (elements.length > 500) break;
        }
        if (elements.length > 500) break;
      }
      assertElementCount(elements.length, "gfx.ink_stipple_flow");
      return mkScene("#f6f1e7", elements);
    },
  },
  {
    name: "gfx.ink_mesh",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "spacing", type: TYPE_NUM },
      { name: "angleDeg", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Engraver's mesh: two interlaced hatch families crossed at +-angle - the woven screen tint of plate engraving (weave alternates segments where the families cross)",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.ink_mesh.region", 3);
      const spacing = assertPos(args[1], "gfx.ink_mesh.spacing", 500);
      const angleDeg = assertFinite(args[2], "gfx.ink_mesh.angleDeg");
      const seed = assertSeed(args[3], "gfx.ink_mesh.seed");
      const elements: unknown[] = [];
      for (const [family, angle] of [[0, angleDeg], [1, -angleDeg]] as Array<[number, number]>) {
        for (const [a, b] of hatchPolygon(poly, spacing, angle, ctx)) {
          // weave: the family alternates which segments sit on top
          const K = 6;
          for (let k = 0; k < K; k++) {
            const t0 = k / K, t1 = (k + 1) / K;
            const x1 = a.x + (b.x - a.x) * t0, y1 = a.y + (b.y - a.y) * t0;
            const x2 = a.x + (b.x - a.x) * t1, y2 = a.y + (b.y - a.y) * t1;
            const over = (k + family) % 2 === 0;
            elements.push(mkEl({
              shape: "line", x1, y1, x2, y2,
              strokeWidth: over ? 1.5 : 1.0,
              stroke: "#1a2a52",
              opacity: over ? 0.92 : 0.55,
            }));
            if (elements.length > 490) break;
          }
          if (elements.length > 490) break;
        }
      }
      assertElementCount(elements.length, "gfx.ink_mesh");
      return mkScene("#f6f1e7", elements);
    },
  },
  {
    name: "gfx.ink_spatter",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "density", type: TYPE_NUM },
      { name: "size", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Ink spatter (the flicked-pen/etched-plate technique): seeded droplets with power-distributed sizes and occasional flick tails - controlled accident as a drawing process",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.ink_spatter.region", 3);
      const density = clamp01(assertFinite(args[1], "gfx.ink_spatter.density"));
      const size = assertPos(args[2], "gfx.ink_spatter.size", 100);
      const seed = assertSeed(args[3], "gfx.ink_spatter.seed");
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
      const drops = Math.max(8, Math.round(30 + density * 320));
      for (let i = 0; i < drops && elements.length < 490; i++) {
        const x = minX + rng() * (maxX - minX);
        const y = minY + rng() * (maxY - minY);
        if (!inside(x, y)) continue;
        // power-distributed droplet sizes: mostly specks, occasional splats
        const u = rng();
        const r = size * 0.05 * (0.35 + u * u * 2.2) * (0.6 + density * 0.7);
        if (u < 0.22) {
          // flick tail: a short streak in the flick direction
          const ang = -0.5 + (rng() - 0.5) * 1.2;
          const len = r * (2 + rng() * 3);
          elements.push(mkEl({
            shape: "line",
            x1: x, y1: y, x2: x + Math.cos(ang) * len, y2: y + Math.sin(ang) * len,
            strokeWidth: Math.max(0.3, r * 0.5), stroke: "#1a1410", opacity: 0.6 + rng() * 0.35,
          }));
        } else {
          elements.push(mkEl({
            shape: "circle", cx: x, cy: y, r: Math.max(0.25, r),
            fill: "#1a1410", opacity: 0.55 + rng() * 0.4,
          }));
        }
      }
      assertElementCount(elements.length, "gfx.ink_spatter");
      return mkScene("none", elements);
    },
  },
]);


