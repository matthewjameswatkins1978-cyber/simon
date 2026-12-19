/*
 * Simon Baby Graphics — FIELD personality: particles, flow fields,
 * organic growth and mathematical forms.
 *
 * gfx.field_flow: flow-field particle traces — seeded particles advected
 * along a smooth value-noise direction field and integrated forward a
 * bounded number of steps, printed as polylines. The generative flow-field
 * technique as a genuine process (numerical integration along a vector
 * field), not a texture.
 *
 * Pure, deterministic, bounded. Clean-room MIT.
 */
import { DataBoundaryError } from "../../core/data.js";
import {
  PureFnContract,
  SimonValue,
  TYPE_NUM,
  typeList,
} from "../../core/types.js";
import { assertFinite, freezeRec } from "./color.js";
import { assertSeed, mulberry32, valueNoise2, hash2, assertCount } from "./noise.js";
import {
  TYPE_PT,
  TYPE_SCENE,
  mkEl,
  mkScene,
  assertElementCount,
  ptsFrom,
} from "./element.js";

function assertPos(v: unknown, label: string, max: number): number {
  const n = assertFinite(v, label);
  if (n <= 0 || n > max) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be in (0,${max}], got ${n}`);
  }
  return n;
}

export const FIELD_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.field_flow",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "region", type: typeList(TYPE_PT) },
      { name: "scale", type: TYPE_NUM },
      { name: "steps", type: TYPE_NUM },
      { name: "count", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Flow-field particle traces: count particles advected along a smooth value-noise direction field (scale = field wavelength in px), integrated for steps steps and printed as polylines",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const poly = ptsFrom(args[0], "gfx.field_flow.region", 3);
      const scale = assertFinite(args[1], "gfx.field_flow.scale");
      const steps = assertCount(args[2], "gfx.field_flow.steps", 24);
      const count = assertCount(args[3], "gfx.field_flow.count", 120);
      const seed = assertSeed(args[4], "gfx.field_flow.seed");
      if (scale < 1 || scale > 10000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.field_flow.scale must be in [1,10000], got ${scale}`);
      }
      if (steps < 2) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.field_flow.steps must be >= 2");
      }
      if (count < 1) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.field_flow.count must be >= 1");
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
      const stepLen = Math.max(1, Math.min(scale * 0.22, (maxX - minX) / 12));
      const elements: unknown[] = [];
      for (let n = 0; n < count; n++) {
        // particle birth inside the region (bounded rejection)
        let x = 0, y = 0, born = false;
        for (let tries = 0; tries < 24 && !born; tries++) {
          x = minX + rng() * (maxX - minX);
          y = minY + rng() * (maxY - minY);
          born = inside(x, y);
        }
        if (!born) continue;
        const pts: Array<{ x: number; y: number }> = [{ x, y }];
        for (let s = 0; s < steps; s++) {
          // direction from the smooth noise field (deterministic)
          const ang = valueNoise2(x / scale, y / scale, seed) * Math.PI * 4;
          x += Math.cos(ang) * stepLen;
          y += Math.sin(ang) * stepLen;
          pts.push({ x, y });
          if (!inside(x, y)) break;
        }
        if (pts.length < 2) continue;
        elements.push(mkEl({
          shape: "polyline",
          points: Object.freeze(pts.map((p) => freezeRec({ x: p.x, y: p.y }))),
          stroke: "#22331f",
          strokeWidth: 1.4,
          opacity: 0.45 + hash2(n, 5, seed) * 0.4,
        }));
        if (elements.length >= 500) break;
      }
      assertElementCount(elements.length, "gfx.field_flow");
      return mkScene("#f6f1e7", elements);
    },
  },
  {
    name: "gfx.field_dla",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "size", type: TYPE_NUM },
      { name: "particles", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Diffusion-limited aggregation (Witten-Sander 1981): particles random-walk until they touch the growing cluster — the classic dendritic generative form, integrated cell by cell on a size x size grid (size <= 96, particles <= 480)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const size = assertCount(args[0], "gfx.field_dla.size", 96);
      const particles = assertCount(args[1], "gfx.field_dla.particles", 480);
      const seed = assertSeed(args[2], "gfx.field_dla.seed");
      if (size < 8) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.field_dla.size must be >= 8");
      }
      if (particles < 1) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.field_dla.particles must be >= 1");
      }
      const rng = mulberry32(seed);
      const grid = new Uint8Array(size * size);
      const at = (x: number, y: number): number =>
        x < 0 || y < 0 || x >= size || y >= size ? 0 : grid[y * size + x]!;
      const mid = Math.floor(size / 2);
      grid[mid * size + mid] = 1;
      const cells: Array<{ x: number; y: number }> = [{ x: mid, y: mid }];
      const touches = (x: number, y: number): boolean =>
        at(x + 1, y) === 1 || at(x - 1, y) === 1 || at(x, y + 1) === 1 || at(x, y - 1) === 1;
      for (let p = 0; p < particles; p++) {
        // birth on a random ring far from the cluster (bounded walk budget)
        const angle = rng() * Math.PI * 2;
        const radius = mid - 1;
        let x = Math.max(0, Math.min(size - 1, Math.round(mid + Math.cos(angle) * radius)));
        let y = Math.max(0, Math.min(size - 1, Math.round(mid + Math.sin(angle) * radius)));
        let stuck = false;
        for (let step = 0; step < 4000 && !stuck; step++) {
          const dir = Math.floor(rng() * 4);
          x += dir === 0 ? 1 : dir === 1 ? -1 : 0;
          y += dir === 2 ? 1 : dir === 3 ? -1 : 0;
          if (x < 0 || y < 0 || x >= size || y >= size) {
            // respawn on the ring
            const a2 = rng() * Math.PI * 2;
            x = Math.max(0, Math.min(size - 1, Math.round(mid + Math.cos(a2) * radius)));
            y = Math.max(0, Math.min(size - 1, Math.round(mid + Math.sin(a2) * radius)));
            continue;
          }
          if (touches(x, y)) {
            grid[y * size + x] = 1;
            cells.push({ x, y });
            stuck = true;
          }
        }
        if (cells.length > 480) break;
      }
      const cell = Math.max(1, Math.min(10, 900 / size));
      const elements = cells.map((c, i) => mkEl({
        shape: "rect",
        x: c.x * cell, y: c.y * cell,
        width: cell, height: cell,
        fill: "#22331f",
        opacity: 0.55 + hash2(i, 3, seed) * 0.45,
      }));
      assertElementCount(elements.length, "gfx.field_dla");
      return mkScene("#f6f1e7", elements);
    },
  },
  {
    name: "gfx.field_phyllotaxis",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "cx", type: TYPE_NUM },
      { name: "cy", type: TYPE_NUM },
      { name: "count", type: TYPE_NUM },
      { name: "spread", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_SCENE,
    summary:
      "Phyllotaxis spiral (Vogel's model of sunflower heads): n-th seed at angle n x 137.5 degrees and radius sqrt(n) - the plant growth law as generative art, with seeded organic variation",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const cx = assertFinite(args[0], "gfx.field_phyllotaxis.cx");
      const cy = assertFinite(args[1], "gfx.field_phyllotaxis.cy");
      const count = assertCount(args[2], "gfx.field_phyllotaxis.count", 600);
      const spread = assertPos(args[3], "gfx.field_phyllotaxis.spread", 10000);
      const seed = assertSeed(args[4], "gfx.field_phyllotaxis.seed");
      if (count < 1) {
        throw new DataBoundaryError("INVALID_ARGUMENT", "gfx.field_phyllotaxis.count must be >= 1");
      }
      const GOLDEN = 137.50776405003785; // degrees (Vogel)
      const elements: unknown[] = [];
      for (let n = 1; n <= count && elements.length < 500; n++) {
        const ang = (n * GOLDEN * Math.PI) / 180;
        const r = spread * 0.11 * Math.sqrt(n) * (1 + (hash2(n, 3, seed) - 0.5) * 0.06);
        const size = spread * 0.028 * (1.25 - Math.sqrt(n) / Math.sqrt(count)) * (1 + (hash2(n, 7, seed) - 0.5) * 0.25);
        elements.push(mkEl({
          shape: "circle",
          cx: cx + Math.cos(ang) * r * (1 + (hash2(n, 11, seed) - 0.5) * 0.04),
          cy: cy + Math.sin(ang) * r * (1 + (hash2(n, 13, seed) - 0.5) * 0.04),
          r: Math.max(0.4, size),
          fill: "#4a5d3a", opacity: 0.62 + hash2(n, 17, seed) * 0.35,
        }));
      }
      assertElementCount(elements.length, "gfx.field_phyllotaxis");
      return mkScene("#f6f1e7", elements);
    },
  },
]);

