/*
 * Simon Baby Graphics — OPTICS personality: grain, bloom, duotone,
 * photographic processes and tonal treatments.
 *
 * gfx.optics_duotone: photographic duotone plate — a tone gradient
 * dithered into raster cells whose COLOUR travels a two-ink ramp in OKLab
 * (the real duotone process: luminance mapped between two inks, not a
 * decorative tint).
 *
 * gfx.optics_grain: film-grain tonal treatment — seeded luminance
 * modulation of scene ink opacities (grain lives in the emulsion, per
 * medium, not a global filter).
 *
 * Pure, deterministic, bounded. Clean-room MIT.
 */
import { DataBoundaryError } from "../../core/data.js";
import {
  PureFnContract,
  SimonValue,
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
} from "../../core/types.js";
import { assertHex, assertFinite, clamp01, freezeRec, relativeLuminance } from "./color.js";
import { COLOR_FUNCTIONS } from "./color.js";
import { assertSeed, hash2 } from "./noise.js";
import {
  TYPE_PT,
  TYPE_SCENE,
  mkEl,
  mkScene,
  assertElementCount,
  ptsFrom,
} from "./element.js";

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function call(table: readonly PureFnContract[], name: string, args: SimonValue[]): SimonValue {
  const f = table.find((x) => x.name === name);
  if (!f) throw new Error(`baby.graphics: missing ${name}`);
  return f.impl(args, {} as never);
}

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

export const OPTICS_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.optics_duotone",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "tone0", type: TYPE_NUM },
      { name: "tone1", type: TYPE_NUM },
      { name: "hexA", type: TYPE_TEXT },
      { name: "hexB", type: TYPE_TEXT },
      { name: "cell", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Photographic duotone plate: tone gradient dithered (Bayer 4x4) into raster cells whose colour travels the hexA->hexB ramp in OKLab — luminance mapped between two inks",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.optics_duotone.region", 3);
      const tone0 = clamp01(assertFinite(args[1], "gfx.optics_duotone.tone0"));
      const tone1 = clamp01(assertFinite(args[2], "gfx.optics_duotone.tone1"));
      const hexA = assertHex(args[3], "gfx.optics_duotone.hexA");
      const hexB = assertHex(args[4], "gfx.optics_duotone.hexB");
      const cell = assertFinite(args[5], "gfx.optics_duotone.cell");
      const seed = assertSeed(args[6], "gfx.optics_duotone.seed");
      if (cell <= 0 || cell > 1000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.optics_duotone.cell must be in (0,1000], got ${cell}`);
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
      const cols = Math.max(1, Math.ceil((maxX - minX) / cell));
      const rows = Math.max(1, Math.ceil((maxY - minY) / cell));
      if (cols * rows > 20000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.optics_duotone grid too fine (${cols * rows} cells > 20000); raise cell`);
      }
      const diag = Math.max(1e-9, (maxX - minX) + (maxY - minY));
      const elements: unknown[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = minX + (c + 0.5) * cell;
          const y = minY + (r + 0.5) * cell;
          if (!inside(x, y)) continue;
          const g = ((x - minX) + (y - minY)) / diag;
          const tone = clamp01(tone0 + (tone1 - tone0) * g + (hash2(c, r, seed) - 0.5) * 0.04);
          const threshold = (BAYER4[r % 4]![c % 4]! + 0.5) / 16;
          if (tone <= threshold) continue;
          // duotone: the ink colour travels the OKLab ramp with the tone
          const ink = call(COLOR_FUNCTIONS, "gfx.mix_oklch", [hexA, hexB, tone]) as string;
          elements.push(mkEl({
            shape: "rect",
            x: x - cell * 0.45, y: y - cell * 0.45,
            width: cell * 0.9, height: cell * 0.9,
            fill: ink, opacity: 0.92,
          }));
          if (elements.length > 500) break;
        }
        if (elements.length > 500) break;
      }
      assertElementCount(elements.length, "gfx.optics_duotone");
      return mkScene("#f2ede2", elements);
    },
  },
  {
    name: "gfx.optics_grain",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "amount", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Film-grain tonal treatment: seeded luminance modulation of every ink opacity (amount in [0,1]); grain lives in the emulsion — per element, reproducible, never a global filter",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = args[0] as unknown as { kind: string; background: string; elements: ReadonlyArray<Record<string, unknown>> };
      if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.optics_grain.scene must be a graphic_scene");
      }
      const amount = clamp01(assertFinite(args[1], "gfx.optics_grain.amount"));
      const seed = assertSeed(args[2], "gfx.optics_grain.seed");
      const elements = scene.elements.map((e, i) => {
        const grain = (hash2(i, 91, seed) - 0.5) * 2 * amount;
        return freezeRec({
          ...e,
          opacity: clamp01((e.opacity as number) * (1 - amount * 0.5 + grain * 0.5)),
        });
      });
      return mkScene(scene.background, elements);
    },
  },
  {
    name: "gfx.optics_bloom",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "amount", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Photographic bloom/halation: bright filled shapes bleed light — a soft translucent halo is laid behind each high-luminance fill (amount in [0,1]); the emulsion glow of overexposed highlights",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = args[0] as unknown as { kind: string; background: string; elements: ReadonlyArray<Record<string, unknown>> };
      if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.optics_bloom.scene must be a graphic_scene");
      }
      const amount = clamp01(assertFinite(args[1], "gfx.optics_bloom.amount"));
      const seed = assertSeed(args[2], "gfx.optics_bloom.seed");
      const out: unknown[] = [];
      for (const e of scene.elements) {
        const fill = e.fill as string;
        const bright = fill !== "none" && HEX_RE.test(fill) && relativeLuminance(fill) > 0.5;
        if (bright && amount > 0) {
          const g = (hash2(out.length, 71, seed) - 0.5) * 0.3;
          if (e.shape === "circle") {
            out.push(mkEl({
              shape: "circle",
              cx: e.cx as number, cy: e.cy as number,
              r: (e.r as number) * (1.5 + amount * 1.6),
              fill, opacity: (0.12 + amount * 0.22) * (1 + g),
            }));
          } else if (e.shape === "rect") {
            const grow = Math.min(e.width as number, e.height as number) * amount * 0.8;
            out.push(mkEl({
              shape: "rect",
              x: (e.x as number) - grow, y: (e.y as number) - grow,
              width: (e.width as number) + grow * 2, height: (e.height as number) + grow * 2,
              fill, opacity: (0.1 + amount * 0.18) * (1 + g),
            }));
          }
        }
        out.push(freezeRec({ ...e }));
      }
      assertElementCount(out.length, "gfx.optics_bloom");
      return mkScene(scene.background, out);
    },
  },
  {
    name: "gfx.optics_vignette",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "amount", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Photographic vignette: the frame corners fall off - nested translucent corner shapes darken the edges the way a lens does (amount in [0,1]; seeded corner asymmetry like real optics)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = args[0] as unknown as { kind: string; background: string; elements: ReadonlyArray<Record<string, unknown>> };
      if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.optics_vignette.scene must be a graphic_scene");
      }
      const amount = clamp01(assertFinite(args[1], "gfx.optics_vignette.amount"));
      const seed = assertSeed(args[2], "gfx.optics_vignette.seed");
      // find the scene extent to place the corners
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const e of scene.elements) {
        const b = e.shape === "line"
          ? [Math.min(e.x1 as number, e.x2 as number), Math.min(e.y1 as number, e.y2 as number), Math.max(e.x1 as number, e.x2 as number), Math.max(e.y1 as number, e.y2 as number)]
          : [e.x as number, e.y as number, (e.x as number) + Math.max(e.width as number, e.r as number), (e.y as number) + Math.max(e.height as number, e.r as number)];
        minX = Math.min(minX, b[0]!); minY = Math.min(minY, b[1]!);
        maxX = Math.max(maxX, b[2]!); maxY = Math.max(maxY, b[3]!);
      }
      if (!Number.isFinite(minX)) { minX = 0; minY = 0; maxX = 1; maxY = 1; }
      const w = maxX - minX, h = maxY - minY;
      const corners: Array<[number, number]> = [[minX, minY], [maxX, minY], [minX, maxY], [maxX, maxY]];
      const out: unknown[] = [];
      for (let ci = 0; amount > 0 && ci < 4; ci++) {
        const [kx, ky] = corners[ci]!;
        // nested translucent corner discs (fall-off ramp)
        for (let step = 0; step < 3; step++) {
          const rr = Math.max(w, h) * (0.55 - step * 0.14) * (1 + (hash2(ci, step, seed) - 0.5) * 0.12);
          out.push(mkEl({
            shape: "circle", cx: kx, cy: ky, r: rr,
            fill: "#1a1410", opacity: amount * (0.05 + step * 0.035),
          }));
        }
      }
      out.push(...scene.elements.map((e) => freezeRec({ ...e })));
      assertElementCount(out.length, "gfx.optics_vignette");
      return mkScene(scene.background, out);
    },
  },
  {
    name: "gfx.optics_tonecurve",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "curve", type: TYPE_TEXT },
      { name: "amount", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Darkroom tone curve: element opacities are re-exposed through a print curve - 'scurve' (contrast), 'fade' (lifted blacks) or 'crush' (deep shadows); amount in [0,1], zero is identity",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = args[0] as unknown as { kind: string; background: string; elements: ReadonlyArray<Record<string, unknown>> };
      if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.optics_tonecurve.scene must be a graphic_scene");
      }
      const curve = args[1];
      const amount = clamp01(assertFinite(args[2], "gfx.optics_tonecurve.amount"));
      const seed = assertSeed(args[3], "gfx.optics_tonecurve.seed");
      if (curve !== "scurve" && curve !== "fade" && curve !== "crush") {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.optics_tonecurve.curve must be scurve|fade|crush, got '${String(curve)}'`);
      }
      const apply = (o: number): number => {
        if (amount === 0) return o;
        const v = clamp01(o);
        const out =
          curve === "scurve" ? v * v * (3 - 2 * v)          // smoothstep contrast
          : curve === "fade" ? Math.sqrt(v)                  // lifted midtones
          : v * v;                                           // crushed shadows
        return clamp01(v + (out - v) * amount);
      };
      if (amount === 0) {
        return mkScene(scene.background, scene.elements.map((e) => freezeRec({ ...e })));
      }
      const elements = scene.elements.map((e, i) => freezeRec({
        ...e,
        opacity: apply((e.opacity as number) * (1 + (hash2(i, 61, seed) - 0.5) * 0.04 * amount)),
      }));
      return mkScene(scene.background, elements);
    },
  },
  {
    name: "gfx.optics_bokeh",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "amount", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Bokeh defocus: bright highlights scatter into soft-edged discs at seeded offsets - the out-of-focus highlight ghosts of fast lenses (amount in [0,1]; zero is identity)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = args[0] as unknown as { kind: string; background: string; elements: ReadonlyArray<Record<string, unknown>> };
      if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.optics_bokeh.scene must be a graphic_scene");
      }
      const amount = clamp01(assertFinite(args[1], "gfx.optics_bokeh.amount"));
      const seed = assertSeed(args[2], "gfx.optics_bokeh.seed");
      if (amount === 0) {
        return mkScene(scene.background, scene.elements.map((e) => freezeRec({ ...e })));
      }
      const out: unknown[] = [];
      for (const e of scene.elements) {
        const fill = e.fill as string;
        const bright = fill !== "none" && HEX_RE.test(fill) && relativeLuminance(fill) > 0.6;
        if (bright) {
          const base = (e.r as number) || Math.max(e.width as number, e.height as number) || 10;
          const ghosts = 1 + Math.floor(hash2(out.length, 37, seed) * 3);
          for (let g = 0; g < ghosts; g++) {
            const ang = hash2(out.length, 41 + g, seed) * Math.PI * 2;
            const dist = base * (1.6 + hash2(out.length, 47 + g, seed) * 3.2) * (0.5 + amount);
            out.push(mkEl({
              shape: "circle",
              cx: ((e.cx as number) || (e.x as number)) + Math.cos(ang) * dist,
              cy: ((e.cy as number) || (e.y as number)) + Math.sin(ang) * dist,
              r: base * (0.45 + amount * 0.75),
              fill, opacity: 0.14 + amount * 0.2,
            }));
          }
        }
        out.push(freezeRec({ ...e }));
        if (out.length > 480) break;
      }
      assertElementCount(out.length, "gfx.optics_bokeh");
      return mkScene(scene.background, out);
    },
  },
  {
    name: "gfx.optics_crossstar",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "amount", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Cross-star diffraction flare: bright highlights grow four-point star spikes - the stopped-lens flare of night photography (amount in [0,1]; zero is identity)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = args[0] as unknown as { kind: string; background: string; elements: ReadonlyArray<Record<string, unknown>> };
      if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.optics_crossstar.scene must be a graphic_scene");
      }
      const amount = clamp01(assertFinite(args[1], "gfx.optics_crossstar.amount"));
      const seed = assertSeed(args[2], "gfx.optics_crossstar.seed");
      if (amount === 0) {
        return mkScene(scene.background, scene.elements.map((e) => freezeRec({ ...e })));
      }
      const out: unknown[] = [];
      for (const e of scene.elements) {
        const fill = e.fill as string;
        const bright = fill !== "none" && HEX_RE.test(fill) && relativeLuminance(fill) > 0.6;
        if (bright) {
          const base = (e.r as number) || Math.max(e.width as number, e.height as number) || 10;
          const cx = (e.cx as number) || (e.x as number);
          const cy = (e.cy as number) || (e.y as number);
          const len = base * (2.2 + amount * 3.5) * (0.8 + hash2(out.length, 53, seed) * 0.5);
          for (const [dx, dy] of [[1, 0], [0, 1]] as Array<[number, number]>) {
            out.push(mkEl({
              shape: "line",
              x1: cx - dx * len, y1: cy - dy * len,
              x2: cx + dx * len, y2: cy + dy * len,
              strokeWidth: 0.6 + amount * 1.2,
              stroke: fill, opacity: 0.3 + amount * 0.3,
            }));
          }
        }
        out.push(freezeRec({ ...e }));
        if (out.length > 480) break;
      }
      assertElementCount(out.length, "gfx.optics_crossstar");
      return mkScene(scene.background, out);
    },
  },
  {
    name: "gfx.optics_prism",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "amount", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Chromatic aberration (prism split): bright shapes leave warm and cool fringes at small opposing offsets - the colour fringing of light through glass (amount in [0,1]; zero is identity)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = args[0] as unknown as { kind: string; background: string; elements: ReadonlyArray<Record<string, unknown>> };
      if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.optics_prism.scene must be a graphic_scene");
      }
      const amount = clamp01(assertFinite(args[1], "gfx.optics_prism.amount"));
      const seed = assertSeed(args[2], "gfx.optics_prism.seed");
      if (amount === 0) {
        return mkScene(scene.background, scene.elements.map((e) => freezeRec({ ...e })));
      }
      const out: unknown[] = [];
      const shift = amount * 5;
      for (const e of scene.elements) {
        const fill = e.fill as string;
        const bright = fill !== "none" && HEX_RE.test(fill) && relativeLuminance(fill) > 0.5;
        if (bright) {
          const dx = shift * (0.7 + hash2(out.length, 67, seed) * 0.6);
          for (const [dir, tint] of [[-1, "#ff2200"], [1, "#0044ff"]] as Array<[number, string]>) {
            out.push(freezeRec({
              ...e,
              x: (e.x as number) + dir * dx, x1: (e.x1 as number) + dir * dx, x2: (e.x2 as number) + dir * dx,
              cx: (e.cx as number) + dir * dx,
              fill: tint,
              opacity: 0.22 + amount * 0.2,
            }));
          }
        }
        out.push(freezeRec({ ...e }));
        if (out.length > 480) break;
      }
      assertElementCount(out.length, "gfx.optics_prism");
      return mkScene(scene.background, out);
    },
  },
  {
    name: "gfx.optics_lightleak",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "scene", type: TYPE_SCENE },
      { name: "amount", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Film light leak: warm halation bleeds in from a seeded frame edge - the accidental exposure of analogue photography as a tonal treatment (amount in [0,1]; zero is identity)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const scene = args[0] as unknown as { kind: string; background: string; elements: ReadonlyArray<Record<string, unknown>> };
      if (!scene || scene.kind !== "scene" || !Array.isArray(scene.elements)) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.optics_lightleak.scene must be a graphic_scene");
      }
      const amount = clamp01(assertFinite(args[1], "gfx.optics_lightleak.amount"));
      const seed = assertSeed(args[2], "gfx.optics_lightleak.seed");
      if (amount === 0) {
        return mkScene(scene.background, scene.elements.map((e) => freezeRec({ ...e })));
      }
      // find the frame extent
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const e of scene.elements) {
        const px = (e.cx as number) ?? (e.x as number) ?? 0;
        const py = (e.cy as number) ?? (e.y as number) ?? 0;
        minX = Math.min(minX, px); minY = Math.min(minY, py);
        maxX = Math.max(maxX, px); maxY = Math.max(maxY, py);
      }
      if (!Number.isFinite(minX)) { minX = 0; minY = 0; maxX = 1; maxY = 1; }
      const w = maxX - minX, h = maxY - minY;
      const edge = Math.floor(hash2(1, 2, seed) * 2); // 0 = left/top, 1 = right
      const out: unknown[] = [];
      for (let i = 0; i < 4; i++) {
        const t = i / 3;
        const cy = minY + h * (0.15 + hash2(i, 7, seed) * 0.7);
        out.push(mkEl({
          shape: "circle",
          cx: edge === 0 ? minX + w * t * 0.25 : maxX - w * t * 0.25,
          cy,
          r: Math.max(w, h) * (0.18 + hash2(i, 11, seed) * 0.22),
          fill: "#ff7722",
          opacity: amount * (0.1 + hash2(i, 13, seed) * 0.12),
        }));
      }
      out.push(...scene.elements.map((e) => freezeRec({ ...e })));
      assertElementCount(out.length, "gfx.optics_lightleak");
      return mkScene(scene.background, out);
    },
  },
]);





