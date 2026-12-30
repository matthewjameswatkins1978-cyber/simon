import { screenGrid } from "./screen-grid.js";
/*
 * Simon Baby Graphics — PIXEL personality: dithering, limited palettes,
 * early computer art, retro digital textures.
 *
 * gfx.pixel_dither: ordered (Bayer 4x4) dithering of a tone gradient into
 * square raster cells inside a polygon — the classic 1973 ordered-dither
 * threshold, rendered as the square-cell marks of early computer art and
 * pen-plotter raster shading (Nees/Nake era). Meaningful process: tone is
 * quantised by the threshold matrix, not painted with a noise filter.
 *
 * Pure, deterministic, bounded. Clean-room MIT (Bayer's published matrix
 * values; no code copied).
 */
import { DataBoundaryError } from "../../core/data.js";
import {
  PureFnContract,
  SimonValue,
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
} from "../../core/types.js";
import { assertFinite, assertHex, clamp01, freezeRec } from "./color.js";
import { COLOR_FUNCTIONS } from "./color.js";
import { assertSeed, hash2, assertCount, valueNoise2, mulberry32 } from "./noise.js";
import {
  TYPE_PT,
  TYPE_SCENE,
  mkEl,
  mkScene,
  assertElementCount,
  ptsFrom,
} from "./element.js";

// Bayer 4x4 ordered-dither threshold matrix (values / 16)
const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function call(table: readonly PureFnContract[], name: string, args: SimonValue[]): SimonValue {
  const f = table.find((x) => x.name === name);
  if (!f) throw new Error(`baby.graphics: missing ${name}`);
  return f.impl(args, {} as never);
}

export const PIXEL_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.pixel_dither",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "tone0", type: TYPE_NUM },
      { name: "tone1", type: TYPE_NUM },
      { name: "cell", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Ordered-dither raster shading: a tone gradient quantised by the Bayer 4x4 threshold matrix into square cells inside a polygon (early-computer-art raster); tone0/tone1 are the gradient ends, cell is the raster cell size",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.pixel_dither.region", 3);
      const tone0 = clamp01(assertFinite(args[1], "gfx.pixel_dither.tone0"));
      const tone1 = clamp01(assertFinite(args[2], "gfx.pixel_dither.tone1"));
      const cell = assertFinite(args[3], "gfx.pixel_dither.cell");
      const seed = assertSeed(args[4], "gfx.pixel_dither.seed");
      if (cell <= 0 || cell > 1000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.pixel_dither.cell must be in (0,1000], got ${cell}`);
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
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.pixel_dither grid too fine (${cols * rows} cells > 20000); raise cell`);
      }
      const diag = Math.max(1e-9, (maxX - minX) + (maxY - minY));
      const elements: unknown[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = minX + (c + 0.5) * cell;
          const y = minY + (r + 0.5) * cell;
          if (!inside(x, y)) continue;
          // gradient tone across the region + tiny seeded texture nudge
          const g = ((x - minX) + (y - minY)) / diag;
          const tone = clamp01(tone0 + (tone1 - tone0) * g + (hash2(c, r, seed) - 0.5) * 0.04);
          // ordered dither: ink the cell iff tone beats the threshold
          const threshold = (BAYER4[r % 4]![c % 4]! + 0.5) / 16;
          if (tone <= threshold) continue;
          elements.push(mkEl({
            shape: "rect",
            x: x - cell * 0.45, y: y - cell * 0.45,
            width: cell * 0.9, height: cell * 0.9,
            fill: "#1a1410", opacity: 0.92,
          }));
          if (elements.length > 500) break;
        }
        if (elements.length > 500) break;
      }
      assertElementCount(elements.length, "gfx.pixel_dither");
      return mkScene("#f2ede2", elements);
    },
  },
  halftoneContract("1"),
  {
    name: "gfx.pixel_posterize",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "tone0", type: TYPE_NUM },
      { name: "tone1", type: TYPE_NUM },
      { name: "bands", type: TYPE_NUM },
      { name: "hexA", type: TYPE_TEXT },
      { name: "hexB", type: TYPE_TEXT },
      { name: "cell", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Limited-palette posterize (reduction printing): the tone gradient quantised into flat bands of the two-ink OKLab ramp - screen-print reduction with hard band edges, no gradients",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.pixel_posterize.region", 3);
      const tone0 = clamp01(assertFinite(args[1], "gfx.pixel_posterize.tone0"));
      const tone1 = clamp01(assertFinite(args[2], "gfx.pixel_posterize.tone1"));
      const bands = assertCount(args[3], "gfx.pixel_posterize.bands", 8);
      const hexA = assertHex(args[4], "gfx.pixel_posterize.hexA");
      const hexB = assertHex(args[5], "gfx.pixel_posterize.hexB");
      const cell = assertFinite(args[6], "gfx.pixel_posterize.cell");
      const seed = assertSeed(args[7], "gfx.pixel_posterize.seed");
      if (bands < 2) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.pixel_posterize.bands must be >= 2");
      }
      if (cell <= 0 || cell > 1000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.pixel_posterize.cell must be in (0,1000], got ${cell}`);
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
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.pixel_posterize grid too fine (${cols * rows} cells > 20000); raise cell`);
      }
      const diag = Math.max(1e-9, (maxX - minX) + (maxY - minY));
      const elements: unknown[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = minX + (c + 0.5) * cell;
          const y = minY + (r + 0.5) * cell;
          if (!inside(x, y)) continue;
          const g = ((x - minX) + (y - minY)) / diag;
          const tone = clamp01(tone0 + (tone1 - tone0) * g);
          // hard quantisation into bands (reduction printing)
          const level = Math.min(bands - 1, Math.floor(tone * bands));
          const ink = call(COLOR_FUNCTIONS, "gfx.mix_oklch", [hexA, hexB, (level + 0.5) / bands]) as string;
          elements.push(mkEl({
            shape: "rect",
            x: x - cell * 0.5, y: y - cell * 0.5,
            width: cell, height: cell,
            fill: ink, opacity: 1,
          }));
          if (elements.length > 500) break;
        }
        if (elements.length > 500) break;
      }
      assertElementCount(elements.length, "gfx.pixel_posterize");
      return mkScene("#f2ede2", elements);
    },
  },
  {
    name: "gfx.pixel_charset",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "tone0", type: TYPE_NUM },
      { name: "tone1", type: TYPE_NUM },
      { name: "cell", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Character-matrix rendering (line-printer/teletype art, 1960s-70s): the tone gradient printed as density characters from the classic ramp ' .:-=+*#%@' at a grid inside the region",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.pixel_charset.region", 3);
      const tone0 = clamp01(assertFinite(args[1], "gfx.pixel_charset.tone0"));
      const tone1 = clamp01(assertFinite(args[2], "gfx.pixel_charset.tone1"));
      const cell = assertFinite(args[3], "gfx.pixel_charset.cell");
      const seed = assertSeed(args[4], "gfx.pixel_charset.seed");
      if (cell <= 0 || cell > 1000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.pixel_charset.cell must be in (0,1000], got ${cell}`);
      }
      const RAMP = " .:-=+*#%@";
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
      if (cols * rows > 1200) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.pixel_charset grid too fine (${cols * rows} cells > 1200); raise cell`);
      }
      const diag = Math.max(1e-9, (maxX - minX) + (maxY - minY));
      const elements: unknown[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = minX + (c + 0.5) * cell;
          const y = minY + (r + 0.5) * cell;
          if (!inside(x, y)) continue;
          const g = ((x - minX) + (y - minY)) / diag;
          const tone = clamp01(tone0 + (tone1 - tone0) * g + (hash2(c, r, seed) - 0.5) * 0.06);
          const ch = RAMP[Math.min(9, Math.floor(tone * 9.999))];
          if (ch === " ") continue;
          elements.push(mkEl({
            shape: "text", x: x - cell * 0.3, y: y + cell * 0.35,
            size: cell * 0.9, content: ch, fill: "#1a1410",
          }));
          if (elements.length > 500) break;
        }
        if (elements.length > 500) break;
      }
      assertElementCount(elements.length, "gfx.pixel_charset");
      return mkScene("#f2ede2", elements);
    },
  },
  {
    name: "gfx.pixel_plasma",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "scale", type: TYPE_NUM },
      { name: "cell", type: TYPE_NUM },
      { name: "hexA", type: TYPE_TEXT },
      { name: "hexB", type: TYPE_TEXT },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Plasma field (the early-computer-art demo): a smooth value-noise field quantised to cells coloured on the two-ink OKLab ramp - retro digital texture as a genuine noise-field process",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.pixel_plasma.region", 3);
      const scale = assertFinite(args[1], "gfx.pixel_plasma.scale");
      const cell = assertFinite(args[2], "gfx.pixel_plasma.cell");
      const hexA = assertHex(args[3], "gfx.pixel_plasma.hexA");
      const hexB = assertHex(args[4], "gfx.pixel_plasma.hexB");
      const seed = assertSeed(args[5], "gfx.pixel_plasma.seed");
      if (scale < 1 || scale > 64) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.pixel_plasma.scale must be in [1,64], got ${scale}`);
      }
      if (cell <= 0 || cell > 1000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.pixel_plasma.cell must be in (0,1000], got ${cell}`);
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
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.pixel_plasma grid too fine (${cols * rows} cells > 20000); raise cell`);
      }
      const elements: unknown[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = minX + (c + 0.5) * cell;
          const y = minY + (r + 0.5) * cell;
          if (!inside(x, y)) continue;
          const n = valueNoise2((x - minX) / (maxX - minX) * scale, (y - minY) / Math.max(1, maxY - minY) * scale, seed);
          const ink = call(COLOR_FUNCTIONS, "gfx.mix_oklch", [hexA, hexB, n]) as string;
          elements.push(mkEl({
            shape: "rect", x: x - cell * 0.5, y: y - cell * 0.5,
            width: cell, height: cell, fill: ink, opacity: 1,
          }));
          if (elements.length > 500) break;
        }
        if (elements.length > 500) break;
      }
      assertElementCount(elements.length, "gfx.pixel_plasma");
      return mkScene("#f2ede2", elements);
    },
  },
  {
    name: "gfx.pixel_maze",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "size", type: TYPE_NUM },
      { name: "cell", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Computer-art maze (the 1-bit classics): a perfect maze grown by randomised depth-first search, walls printed as line segments - the 'Amazing' era of maze art as a genuine process",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const size = assertCount(args[0], "gfx.pixel_maze.size", 22);
      const cell = assertFinite(args[1], "gfx.pixel_maze.cell");
      const seed = assertSeed(args[2], "gfx.pixel_maze.seed");
      if (size < 2) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.pixel_maze.size must be >= 2");
      }
      if (cell <= 0 || cell > 1000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.pixel_maze.cell must be in (0,1000], got ${cell}`);
      }
      const rng = mulberry32(seed);
      // randomised DFS: wall[x][y] bit 1 = right wall, bit 2 = bottom wall
      const wall = new Uint8Array(size * size);
      wall.fill(3);
      const seen = new Uint8Array(size * size);
      const stack: Array<[number, number]> = [[0, 0]];
      seen[0] = 1;
      while (stack.length > 0) {
        const [cx, cy] = stack[stack.length - 1]!;
        const nbrs: Array<[number, number, number]> = [];
        if (cx + 1 < size && !seen[cy * size + cx + 1]!) nbrs.push([cx + 1, cy, 0]);
        if (cx - 1 >= 0 && !seen[cy * size + cx - 1]!) nbrs.push([cx - 1, cy, 0]);
        if (cy + 1 < size && !seen[(cy + 1) * size + cx]!) nbrs.push([cx, cy + 1, 1]);
        if (cy - 1 >= 0 && !seen[(cy - 1) * size + cx]!) nbrs.push([cx, cy - 1, 1]);
        if (nbrs.length === 0) { stack.pop(); continue; }
        const [nx, ny, dir] = nbrs[Math.floor(rng() * nbrs.length)]!;
        // carve the shared wall
        if (dir === 0) {
          if (nx > cx) wall[cy * size + cx]! &= ~1; else wall[cy * size + nx]! &= ~1;
        } else {
          if (ny > cy) wall[cy * size + cx]! &= ~2; else wall[ny * size + cx]! &= ~2;
        }
        seen[ny * size + nx] = 1;
        stack.push([nx, ny]);
      }
      const elements: unknown[] = [];
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const w = wall[y * size + x]!;
          if ((w & 1) === 1) elements.push(mkEl({ shape: "line", x1: (x + 1) * cell, y1: y * cell, x2: (x + 1) * cell, y2: (y + 1) * cell, strokeWidth: 1.6, stroke: "#1a1410" }));
          if ((w & 2) === 2) elements.push(mkEl({ shape: "line", x1: x * cell, y1: (y + 1) * cell, x2: (x + 1) * cell, y2: (y + 1) * cell, strokeWidth: 1.6, stroke: "#1a1410" }));
          if (elements.length > 480) break;
        }
        if (elements.length > 480) break;
      }
      assertElementCount(elements.length, "gfx.pixel_maze");
      return mkScene("#f2ede2", elements);
    },
  },
]);


// The authoring host opts in to complete rotated screen coverage.
export function halftoneContract(version:"1"|"2"): PureFnContract {
  return {
    name: "gfx.pixel_halftone",
    library: "baby.graphics",
    version,
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "tone0", type: TYPE_NUM },
      { name: "tone1", type: TYPE_NUM },
      { name: "cell", type: TYPE_NUM },
      { name: "angleDeg", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Amplitude-modulated halftone (the newspaper process): rotated dot grid inside a polygon with dot RADIUS following the tone gradient — tone lives in dot size, distinct from ordered dithering's threshold marks",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.pixel_halftone.region", 3);
      const tone0 = clamp01(assertFinite(args[1], "gfx.pixel_halftone.tone0"));
      const tone1 = clamp01(assertFinite(args[2], "gfx.pixel_halftone.tone1"));
      const cell = assertFinite(args[3], "gfx.pixel_halftone.cell");
      const angleDeg = assertFinite(args[4], "gfx.pixel_halftone.angleDeg");
      const seed = assertSeed(args[5], "gfx.pixel_halftone.seed");
      if (cell <= 0 || cell > 1000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.pixel_halftone.cell must be in (0,1000], got ${cell}`);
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
      const rad = (angleDeg * Math.PI) / 180;
      const cos = Math.cos(rad), sin = Math.sin(rad);
      const diag = Math.max(1e-9, (maxX - minX) + (maxY - minY));
      const elements: unknown[] = [];
      const {c0,r0,cols,rows} = version==="2"
        ? screenGrid(poly,minX,minY,cos,sin,cell,20000,"gfx.pixel_halftone")
        : {c0:0,r0:0,cols:Math.max(1,Math.ceil((maxX-minX)/cell)),rows:Math.max(1,Math.ceil((maxY-minY)/cell))};
      if (cols * rows > 20000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.pixel_halftone grid too fine (${cols * rows} cells > 20000); raise cell`);
      }
      for (let r = r0; r < r0+rows; r++) {
        for (let c = c0; c < c0+cols; c++) {
          // grid point in rotated space, rotated back into the region
          const gx = minX + (c + 0.5) * cell, gy = minY + (r + 0.5) * cell;
          const x = minX + (gx - minX) * cos - (gy - minY) * sin;
          const y = minY + (gx - minX) * sin + (gy - minY) * cos;
          if (!inside(x, y)) continue;
          const g = ((x - minX) + (y - minY)) / diag;
          // multiplicative grain: texture scales with ink, zero tone stays zero
          const tone = clamp01((tone0 + (tone1 - tone0) * g) * (1 + (hash2(c, r, seed) - 0.5) * 0.1));
          const radius = cell * 0.52 * Math.sqrt(tone); // area modulation
          if (radius < 0.15) continue;
          elements.push(mkEl({
            shape: "circle", cx: x, cy: y, r: radius,
            fill: "#1a1410", opacity: 0.92,
          }));
          if (elements.length > 500) break;
        }
        if (elements.length > 500) break;
      }
      assertElementCount(elements.length, "gfx.pixel_halftone");
      return mkScene("#f2ede2", elements);
    },
  };
}
