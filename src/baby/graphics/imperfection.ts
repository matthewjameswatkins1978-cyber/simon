/*
 * Simon Baby Graphics — structured imperfection primitives.
 *
 * "Fingerprints, not sterile filters": these are the adjustable, seed-
 * reproducible imperfection mechanisms the media recipes compose:
 *   - natural line-weight variation (gfx.line_weight_profile)
 *   - controlled irregular repetition (gfx.jitter_pts)
 *   - paper texture / uneven absorption (gfx.paper_grain)
 *   - printing misregistration (gfx.misregister_offsets)
 *
 * Pure and deterministic; every mechanism takes an explicit non-negative
 * integer seed and stays within explicit bounds. Clean-room MIT.
 */
import { DataBoundaryError } from "../../core/data.js";
import {
  PureFnContract,
  SimonValue,
  TYPE_NUM,
  typeList,
  typeRecord,
} from "../../core/types.js";
import { assertFinite, freezeRec } from "./color.js";
import { hash2, valueNoise2, assertSeed, assertCount } from "./noise.js";

export const TYPE_PT = typeRecord({ x: TYPE_NUM, y: TYPE_NUM });
export const TYPE_PLATE_OFFSET = typeRecord({ dx: TYPE_NUM, dy: TYPE_NUM, rot: TYPE_NUM });

const MAX_PROFILE = 1024;
const MAX_GRAIN_CELLS = 16384;
const MAX_PLATES = 32;
const MAX_COORD = 100000;

function ptsFrom(raw: unknown, label: string): Array<{ x: number; y: number }> {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 256) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be a list of 1..256 points`);
  }
  return raw.map((pRaw, i) => {
    const p = pRaw as { x: number; y: number };
    const x = assertFinite(p.x, `${label}[${i}].x`);
    const y = assertFinite(p.y, `${label}[${i}].y`);
    if (Math.abs(x) > MAX_COORD || Math.abs(y) > MAX_COORD) {
      throw new DataBoundaryError("INVALID_ARGUMENT", `${label}[${i}] exceeds ${MAX_COORD}`);
    }
    return { x, y };
  });
}

export const IMPERFECTION_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.line_weight_profile",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "n", type: TYPE_NUM },
      { name: "base", type: TYPE_NUM },
      { name: "variation", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: typeList(TYPE_NUM),
    summary:
      "Natural line-weight variation: n stroke widths around base, deviation up to variation (both px, n <= 1024), smooth 1D noise so neighbouring strokes co-vary",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const n = assertCount(args[0], "gfx.line_weight_profile.n", MAX_PROFILE);
      const base = assertFinite(args[1], "gfx.line_weight_profile.base");
      const variation = assertFinite(args[2], "gfx.line_weight_profile.variation");
      const seed = assertSeed(args[3], "gfx.line_weight_profile.seed");
      if (base <= 0 || base > 1000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.line_weight_profile.base must be in (0,1000], got ${base}`);
      }
      if (variation < 0 || variation > base) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.line_weight_profile.variation must be in [0,base], got ${variation}`);
      }
      const out: number[] = new Array(n);
      for (let i = 0; i < n; i++) {
        // smooth noise at half-wavelength ~4 strokes + tiny per-stroke grain
        const smooth = valueNoise2(i * 0.25, 0.5, seed) - 0.5;
        const grain = hash2(i, 17, seed) - 0.5;
        out[i] = Math.max(0.01, base + smooth * 2 * variation * 0.8 + grain * variation * 0.4);
      }
      return Object.freeze(out);
    },
  },
  {
    name: "gfx.jitter_pts",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "pts", type: typeList(TYPE_PT) },
      { name: "amp", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: typeList(TYPE_PT),
    summary:
      "Controlled irregular repetition: displace each point up to amp px with smooth correlated noise (endpoints anchor-free; amp in [0,1000])",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const pts = ptsFrom(args[0], "gfx.jitter_pts.pts");
      const amp = assertFinite(args[1], "gfx.jitter_pts.amp");
      const seed = assertSeed(args[2], "gfx.jitter_pts.seed");
      if (amp < 0 || amp > 1000) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.jitter_pts.amp must be in [0,1000], got ${amp}`);
      }
      const out = pts.map((p, i) => {
        const nx = valueNoise2(i * 0.7, 3.1, seed) - 0.5;
        const ny = valueNoise2(i * 0.7, 9.7, seed + 1) - 0.5;
        return freezeRec({ x: p.x + nx * 2 * amp, y: p.y + ny * 2 * amp });
      });
      return Object.freeze(out);
    },
  },
  {
    name: "gfx.paper_grain",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "width", type: TYPE_NUM },
      { name: "height", type: TYPE_NUM },
      { name: "scale", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: typeList(typeList(TYPE_NUM)),
    summary:
      "Paper texture / uneven absorption field: height x width grid of [0,1] smooth noise (<= 16384 cells), scale = noise cells across the width",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const width = assertCount(args[0], "gfx.paper_grain.width", 128);
      const height = assertCount(args[1], "gfx.paper_grain.height", 128);
      const scale = assertFinite(args[2], "gfx.paper_grain.scale");
      const seed = assertSeed(args[3], "gfx.paper_grain.seed");
      if (width < 1 || height < 1) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.paper_grain dimensions must be >= 1`);
      }
      if (width * height > MAX_GRAIN_CELLS) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.paper_grain cells must be <= ${MAX_GRAIN_CELLS}, got ${width * height}`);
      }
      if (scale < 1 || scale > 64) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.paper_grain.scale must be in [1,64], got ${scale}`);
      }
      const rows: number[][] = [];
      for (let y = 0; y < height; y++) {
        const row: number[] = new Array(width);
        for (let x = 0; x < width; x++) {
          row[x] = valueNoise2((x * scale) / width, (y * scale) / height, seed);
        }
        rows.push(row);
      }
      return Object.freeze(rows.map((r) => Object.freeze(r)));
    },
  },
  {
    name: "gfx.misregister_offsets",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "plates", type: TYPE_NUM },
      { name: "spread", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: typeList(TYPE_PLATE_OFFSET),
    summary:
      "Printing misregistration: per-plate {dx,dy} offsets up to spread px and rotation up to spread/100 degrees (plates <= 32); plate 0 is the anchored key plate",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const plates = assertCount(args[0], "gfx.misregister_offsets.plates", MAX_PLATES);
      const spread = assertFinite(args[1], "gfx.misregister_offsets.spread");
      const seed = assertSeed(args[2], "gfx.misregister_offsets.seed");
      if (plates < 1) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.misregister_offsets.plates must be >= 1`);
      }
      if (spread < 0 || spread > 100) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.misregister_offsets.spread must be in [0,100], got ${spread}`);
      }
      const out: Array<{ dx: number; dy: number; rot: number }> = [];
      for (let i = 0; i < plates; i++) {
        if (i === 0) {
          out.push(freezeRec({ dx: 0, dy: 0, rot: 0 }));
        } else {
          out.push(freezeRec({
            dx: (hash2(i, 1, seed) - 0.5) * 2 * spread,
            dy: (hash2(i, 2, seed) - 0.5) * 2 * spread,
            rot: (hash2(i, 3, seed) - 0.5) * 2 * (spread / 100),
          }));
        }
      }
      return Object.freeze(out);
    },
  },
]);
