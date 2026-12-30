import { screenGrid } from "./screen-grid.js";
/*
 * Simon Baby Graphics — PRESS personality: woodcut, linocut, screenprint,
 * risograph.
 *
 * Two curated recipes:
 *   gfx.press_woodcut — block-print contrast: posterised tone bands cut across
 *                       the region at an angle; band weights carry the tone,
 *                       with gouge irregularity along band edges.
 *   gfx.press_riso    — multi-plate screenprint/riso: takes per-plate scene
 *                       layers, applies seeded printing misregistration and
 *                       uneven ink opacity (paper absorption), plus optional
 *                       paper-grain overlay dots.
 *
 * Adjustable procedural processes; pure and deterministic from seeds.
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
  typeRecord,
} from "../../core/types.js";
import { assertHex, assertFinite, freezeRec } from "./color.js";
import { hash2, mulberry32, assertSeed, assertCount } from "./noise.js";
import {
  TYPE_PT,
  TYPE_SCENE,
  hatchPolygon,
  mkEl,
  mkScene,
  assertElementCount,
  ptsFrom,
} from "./element.js";

export const TYPE_RISO_LAYER = typeRecord({
  scene: TYPE_SCENE,
  hex: TYPE_TEXT,
});

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function assertPos(v: unknown, label: string, max: number): number {
  const n = assertFinite(v, label);
  if (n <= 0 || n > max) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be in (0,${max}], got ${n}`);
  }
  return n;
}

interface SceneRec {
  kind: string;
  background: string;
  elements: ReadonlyArray<Record<string, unknown>>;
}

export const PRESS_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.press_woodcut",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "tone", type: TYPE_NUM },
      { name: "bands", type: TYPE_NUM },
      { name: "angleDeg", type: TYPE_NUM },
      { name: "weight", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Woodcut/linocut block contrast: tone bands across the polygon, stroke weight rising with darkness; seeded gouge irregularity on every band",
    impl: (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.press_woodcut.region", 3);
      const tone = clamp01(assertFinite(args[1], "gfx.press_woodcut.tone"));
      const bands = assertCount(args[2], "gfx.press_woodcut.bands", 24);
      const angleDeg = assertFinite(args[3], "gfx.press_woodcut.angleDeg");
      const weight = assertPos(args[4], "gfx.press_woodcut.weight", 100);
      const seed = assertSeed(args[5], "gfx.press_woodcut.seed");
      if (bands < 2) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.press_woodcut.bands must be in [2,24], got ${bands}`);
      }

      // derive region height to get band spacing; bands stack across tone
      let minY = Infinity, maxY = -Infinity;
      const rad = (-angleDeg * Math.PI) / 180;
      const cos = Math.cos(rad), sin = Math.sin(rad);
      for (const p of poly) {
        const y = p.x * sin + p.y * cos;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const spacing = Math.max(1e-3, (maxY - minY) / bands);

      // dark tones carve fewer (thicker) bands; light tones keep thin bands
      const segs = hatchPolygon(poly, spacing, angleDeg, ctx);
      assertElementCount(segs.length, "gfx.press_woodcut");
      const rng = mulberry32(seed);
      const elements = segs.map((s, i) => {
        const bandTone = clamp01(tone * (0.7 + hash2(i, 3, seed) * 0.6));
        const w = Math.max(0.01, weight * (0.15 + bandTone * 1.6));
        const j = weight * 0.18 * (1 - bandTone); // gouge: light bands wobble more
        return mkEl({
          shape: "line",
          x1: s[0].x + (rng() - 0.5) * j,
          y1: s[0].y + (rng() - 0.5) * j,
          x2: s[1].x + (rng() - 0.5) * j,
          y2: s[1].y + (rng() - 0.5) * j,
          strokeWidth: w,
          stroke: "#20140c",
          opacity: 1,
        });
      });
      return mkScene("#e8dcc2", elements);
    },
  },
  {
    name: "gfx.press_riso",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "plates", type: typeList(TYPE_RISO_LAYER) },
      { name: "spread", type: TYPE_NUM },
      { name: "grain", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Screenprint/riso multi-plate print: seeded misregistration offsets per plate, uneven ink opacity from paper absorption, and optional paper-grain dots (grain in [0,1]); plate 0 stays registered",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const raw = args[0];
      if (!Array.isArray(raw) || raw.length < 2 || raw.length > 8) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.press_riso.plates must be a list of 2..8 layers");
      }
      const spread = assertFinite(args[1], "gfx.press_riso.spread");
      const grain = clamp01(assertFinite(args[2], "gfx.press_riso.grain"));
      const seed = assertSeed(args[3], "gfx.press_riso.seed");
      if (spread < 0 || spread > 100) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.press_riso.spread must be in [0,100], got ${spread}`);
      }

      const elements: unknown[] = [];
      const rng = mulberry32(seed);
      for (let i = 0; i < raw.length; i++) {
        const layer = raw[i] as { scene: SceneRec; hex: string };
        const hex = assertHex(layer.hex, `gfx.press_riso.plates[${i}].hex`);
        const scene = layer.scene;
        if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.press_riso.plates[${i}].scene must be a graphic_scene`);
        }
        // plate 0 anchored; later plates misregister like real multi-pass printing
        const dx = i === 0 ? 0 : (hash2(i, 1, seed) - 0.5) * 2 * spread;
        const dy = i === 0 ? 0 : (hash2(i, 2, seed) - 0.5) * 2 * spread;
        for (const el of scene.elements) {
          const e = el as Record<string, unknown>;
          // uneven absorption: per-element ink opacity wobble
          const absorb = 0.82 + rng() * 0.18;
          elements.push(freezeRec({
            ...e,
            x1: (e.x1 as number) + dx, y1: (e.y1 as number) + dy,
            x2: (e.x2 as number) + dx, y2: (e.y2 as number) + dy,
            x: (e.x as number) + dx, y: (e.y as number) + dy,
            cx: (e.cx as number) + dx, cy: (e.cy as number) + dy,
            fill: e.fill !== "none" ? hex : "none",
            stroke: e.stroke !== "none" ? hex : "none",
            opacity: clamp01((e.opacity as number) * absorb),
            points: Object.freeze((e.points as ReadonlyArray<{ x: number; y: number }>).map((p) =>
              freezeRec({ x: p.x + dx, y: p.y + dy }))),
          }));
        }
      }
      assertElementCount(elements.length, "gfx.press_riso");

      // paper grain: sparse translucent fibre dots on top, bounded to 96
      const grainDots = Math.round(grain * 96);
      for (let g = 0; g < grainDots; g++) {
        elements.push(mkEl({
          shape: "circle",
          cx: hash2(g, 41, seed) * 400 - 200,
          cy: hash2(g, 43, seed) * 300 - 150,
          r: 0.4 + hash2(g, 47, seed) * 1.2,
          fill: "#000000",
          opacity: 0.03 + hash2(g, 53, seed) * 0.05,
        }));
      }
      return mkScene("#f4efe4", elements);
    },
  },
  {
    name: "gfx.press_letterpress",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "pressure", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Letterpress impression: each inked element presses into the paper - a paper-toned deboss copy sits behind it, and ink opacity varies with press pressure",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = args[0] as unknown as { kind: string; background: string; elements: ReadonlyArray<Record<string, unknown>> };
      if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.press_letterpress.scene must be a graphic_scene");
      }
      const pressure = clamp01(assertFinite(args[1], "gfx.press_letterpress.pressure"));
      const seed = assertSeed(args[2], "gfx.press_letterpress.seed");
      const out: unknown[] = [];
      for (const e of scene.elements) {
        const offset = 1 + pressure * 2.2;
        out.push(freezeRec({
          ...e,
          x: (e.x as number) + offset, y: (e.y as number) + offset,
          x1: (e.x1 as number) + offset, y1: (e.y1 as number) + offset,
          x2: (e.x2 as number) + offset, y2: (e.y2 as number) + offset,
          cx: (e.cx as number) + offset, cy: (e.cy as number) + offset,
          fill: e.fill !== "none" ? "#d9d2c2" : "none",
          stroke: e.stroke !== "none" ? "#d9d2c2" : "none",
          opacity: 0.55,
        }));
        const pull = -offset * 0.35;
        out.push(freezeRec({
          ...e,
          x: (e.x as number) + pull, y: (e.y as number) + pull,
          x1: (e.x1 as number) + pull, y1: (e.y1 as number) + pull,
          x2: (e.x2 as number) + pull, y2: (e.y2 as number) + pull,
          cx: (e.cx as number) + pull, cy: (e.cy as number) + pull,
          opacity: clamp01((e.opacity as number) * (1 - pressure * 0.15 + hash2(out.length, 17, seed) * pressure * 0.3)),
        }));
        if (out.length > 490) break;
      }
      assertElementCount(out.length, "gfx.press_letterpress");
      return mkScene(scene.background, out);
    },
  },
  {
    name: "gfx.press_bleed",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "amount", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Riso/screen ink bleed: every filled shape spreads into the stock - a grown, faintly offset halo of its own ink behind it (spread is uneven: offset is seeded)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = args[0] as unknown as { kind: string; background: string; elements: ReadonlyArray<Record<string, unknown>> };
      if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.press_bleed.scene must be a graphic_scene");
      }
      const amount = clamp01(assertFinite(args[1], "gfx.press_bleed.amount"));
      const seed = assertSeed(args[2], "gfx.press_bleed.seed");
      const out: unknown[] = [];
      for (const e of scene.elements) {
        const filled = e.fill !== "none";
        if (filled && amount > 0) {
          const dx = (hash2(out.length, 23, seed) - 0.5) * amount * 6;
          const dy = (hash2(out.length, 29, seed) - 0.5) * amount * 6;
          if (e.shape === "circle") {
            out.push(freezeRec({
              ...e,
              cx: (e.cx as number) + dx, cy: (e.cy as number) + dy,
              r: (e.r as number) * (1 + amount * 0.22),
              opacity: amount * 0.32,
            }));
          } else if (e.shape === "rect" || e.shape === "polygon") {
            out.push(freezeRec({
              ...e,
              x: (e.x as number) + dx - amount * 3, y: (e.y as number) + dy - amount * 3,
              width: (e.width as number) + amount * 6, height: (e.height as number) + amount * 6,
              opacity: amount * 0.32,
            }));
          }
        }
        out.push(freezeRec({ ...e }));
        if (out.length > 490) break;
      }
      assertElementCount(out.length, "gfx.press_bleed");
      return mkScene(scene.background, out);
    },
  },
  {
    name: "gfx.press_paper",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "width", type: TYPE_NUM },
      { name: "height", type: TYPE_NUM },
      { name: "fiber", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Paper material overlay: fibrous strokes and speckles across the sheet - the stock itself as texture (fiber in [0,1] sets how raw the paper feels); lay it over artwork as a top layer",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const width = assertFinite(args[0], "gfx.press_paper.width");
      const height = assertFinite(args[1], "gfx.press_paper.height");
      const fiber = clamp01(assertFinite(args[2], "gfx.press_paper.fiber"));
      const seed = assertSeed(args[3], "gfx.press_paper.seed");
      if (width <= 0 || width > 10000 || height <= 0 || height > 10000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.press_paper dimensions must be in (0,10000]");
      }
      const rng = mulberry32(seed);
      const elements: unknown[] = [];
      const fibers = Math.round(40 + fiber * 160);
      for (let i = 0; i < fibers && elements.length < 460; i++) {
        const x = rng() * width, y = rng() * height;
        const ang = rng() * Math.PI;
        const len = (2 + rng() * 10) * (0.5 + fiber);
        elements.push(mkEl({
          shape: "line",
          x1: x, y1: y, x2: x + Math.cos(ang) * len, y2: y + Math.sin(ang) * len,
          strokeWidth: 0.3 + rng() * 0.5,
          stroke: "#8a7d68", opacity: 0.12 + rng() * 0.22,
        }));
      }
      const speckles = Math.round(20 + fiber * 80);
      for (let i = 0; i < speckles && elements.length < 500; i++) {
        elements.push(mkEl({
          shape: "circle", cx: rng() * width, cy: rng() * height,
          r: 0.4 + rng() * 1.2,
          fill: "#6b5d4d", opacity: 0.1 + rng() * 0.25,
        }));
      }
      assertElementCount(elements.length, "gfx.press_paper");
      return mkScene("none", elements);
    },
  },
  screenContract("1"),
  {
    name: "gfx.press_emboss",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "amount", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Emboss relief: filled shapes press up out of the stock - a light bevel edge and a dark shadow edge offset behind each form (print finishing as tonal structure; amount in [0,1]; zero is identity)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = args[0] as unknown as { kind: string; background: string; elements: ReadonlyArray<Record<string, unknown>> };
      if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.press_emboss.scene must be a graphic_scene");
      }
      const amount = clamp01(assertFinite(args[1], "gfx.press_emboss.amount"));
      const seed = assertSeed(args[2], "gfx.press_emboss.seed");
      if (amount === 0) {
        return mkScene(scene.background, scene.elements.map((e) => freezeRec({ ...e })));
      }
      const out: unknown[] = [];
      const d = 1 + amount * 3;
      for (const e of scene.elements) {
        const filled = e.fill !== "none";
        if (filled) {
          // hand-press bevel: seeded per-form variation in the relief depth
          const dj = d * (0.8 + hash2(out.length, 71, seed) * 0.45);
          out.push(freezeRec({
            ...e,
            x: (e.x as number) + dj, y: (e.y as number) + dj,
            cx: (e.cx as number) + dj, cy: (e.cy as number) + dj,
            fill: "#000000", opacity: amount * 0.28,
          }));
          out.push(freezeRec({
            ...e,
            x: (e.x as number) - dj * 0.7, y: (e.y as number) - dj * 0.7,
            cx: (e.cx as number) - dj * 0.7, cy: (e.cy as number) - dj * 0.7,
            fill: "#ffffff", opacity: amount * 0.35,
          }));
        }
        out.push(freezeRec({ ...e }));
        if (out.length > 480) break;
      }
      assertElementCount(out.length, "gfx.press_emboss");
      return mkScene(scene.background, out);
    },
  },
]);




// The authoring host opts in to complete rotated screen coverage.
export function screenContract(version:"1"|"2"): PureFnContract {
  return {
    name: "gfx.press_screen",
    library: "baby.graphics",
    version,
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "tone", type: TYPE_NUM },
      { name: "hexA", type: TYPE_TEXT },
      { name: "hexB", type: TYPE_TEXT },
      { name: "cell", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Multi-ink screen separation (print-shop screen angles): two halftone layers at the classic 15 and 75 degree angles in two inks - the moire-disciplined overprint look of proper colour separation",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.press_screen.region", 3);
      const tone = clamp01(assertFinite(args[1], "gfx.press_screen.tone"));
      const hexA = assertHex(args[2], "gfx.press_screen.hexA");
      const hexB = assertHex(args[3], "gfx.press_screen.hexB");
      const cell = assertFinite(args[4], "gfx.press_screen.cell");
      const seed = assertSeed(args[5], "gfx.press_screen.seed");
      if (cell <= 0 || cell > 1000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.press_screen.cell must be in (0,1000], got ${cell}`);
      }
      const elements: unknown[] = [];
      for (const [angle, hex, phase] of [[15, hexA, 0], [75, hexB, 1]] as Array<[number, string, number]>) {
        const rad = (angle * Math.PI) / 180;
        const cos = Math.cos(rad), sin = Math.sin(rad);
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
        const {c0,r0,cols,rows} = version==="2"
          ? screenGrid(poly,minX,minY,cos,sin,cell,12000,"gfx.press_screen")
          : {c0:0,r0:0,cols:Math.max(1,Math.ceil((maxX-minX)/cell)),rows:Math.max(1,Math.ceil((maxY-minY)/cell))};
        if (cols * rows > 12000) {
          throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.press_screen grid too fine (${cols * rows} cells > 12000); raise cell`);
        }
        for (let r = r0; r < r0+rows; r++) {
          for (let c = c0; c < c0+cols; c++) {
            const gx = minX + (c + 0.5) * cell, gy = minY + (r + 0.5) * cell;
            const x = minX + (gx - minX) * cos - (gy - minY) * sin;
            const y = minY + (gx - minX) * sin + (gy - minY) * cos;
            if (!inside(x, y)) continue;
            const localTone = clamp01(tone * (0.85 + hash2(c + phase * 991, r, seed) * 0.3));
            const radius = cell * 0.5 * Math.sqrt(localTone);
            if (radius < 0.15) continue;
            elements.push(mkEl({ shape: "circle", cx: x, cy: y, r: radius, fill: hex, opacity: 0.75 }));
            if (version==="2" && elements.length>500) throw new DataBoundaryError("INVALID_ARGUMENT","gfx.press_screen exceeds 500 dots; raise cell");
            if (version==="1" && elements.length > 490) break;
          }
          if (version==="1" && elements.length > 490) break;
        }
      }
      assertElementCount(elements.length, "gfx.press_screen");
      return mkScene("none", elements);
    },
  };
}
