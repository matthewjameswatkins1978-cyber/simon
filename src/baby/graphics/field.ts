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
]);
