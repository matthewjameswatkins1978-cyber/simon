/*
 * Simon Baby Graphics — deterministic seeded noise and random streams.
 *
 * Adapted from research/graphics R1 prototypes/lib/geom.js (8c0d1dc, MIT):
 * integer hash2, smooth value noise; mulberry32 stream from R7 measurements.
 * Every function is pure and deterministic: identical (inputs, seed) always
 * produce identical output. All sequences are explicitly bounded.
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

export const TYPE_PT = typeRecord({ x: TYPE_NUM, y: TYPE_NUM });

function assertSeed(v: unknown, label: string): number {
  // seeds are non-negative safe integers, NOT coordinates: the 1e5 coordinate
  // cap does not apply (found by the Stage B example generator).
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be a non-negative safe integer, got ${String(v)}`);
  }
  return v;
}

function assertCount(v: unknown, label: string, max: number): number {
  const n = Math.round(assertFinite(v, label));
  if (!Number.isSafeInteger(n) || n < 0 || n > max) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be an integer in [0,${max}], got ${String(v)}`);
  }
  return n;
}

/** Integer hash of lattice cell (x, y) with seed -> [0, 1). */
export function hash2(x: number, y: number, seed: number): number {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

/** Smooth value noise on a unit lattice, output [0, 1]. */
export function valueNoise2(x: number, y: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
  const n00 = hash2(xi, yi, seed), n10 = hash2(xi + 1, yi, seed);
  const n01 = hash2(xi, yi + 1, seed), n11 = hash2(xi + 1, yi + 1, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/** mulberry32 seeded stream factory (used internally; exposed as gfx.rand_seq). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAX_SEQ = 4096;

export const NOISE_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.hash2",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "x", type: TYPE_NUM },
      { name: "y", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_NUM,
    summary: "Deterministic integer lattice hash in [0,1) for cell (x, y)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const x = Math.round(assertFinite(args[0], "gfx.hash2.x"));
      const y = Math.round(assertFinite(args[1], "gfx.hash2.y"));
      const seed = assertSeed(args[2], "gfx.hash2.seed");
      return hash2(x, y, seed);
    },
  },
  {
    name: "gfx.noise2",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "x", type: TYPE_NUM },
      { name: "y", type: TYPE_NUM },
      { name: "seed", type: TYPE_NUM },
    ],
    returnType: TYPE_NUM,
    summary: "Smooth deterministic value noise in [0,1] at (x, y)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const x = assertFinite(args[0], "gfx.noise2.x");
      const y = assertFinite(args[1], "gfx.noise2.y");
      const seed = assertSeed(args[2], "gfx.noise2.seed");
      return valueNoise2(x, y, seed);
    },
  },
  {
    name: "gfx.rand_seq",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "seed", type: TYPE_NUM },
      { name: "n", type: TYPE_NUM },
    ],
    returnType: typeList(TYPE_NUM),
    summary: "Bounded deterministic random sequence of n values in [0,1) (n <= 4096)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const seed = assertSeed(args[0], "gfx.rand_seq.seed");
      const n = assertCount(args[1], "gfx.rand_seq.n", MAX_SEQ);
      const rng = mulberry32(seed);
      const out: number[] = new Array(n);
      for (let i = 0; i < n; i++) out[i] = rng();
      return Object.freeze(out);
    },
  },
]);

export { assertSeed, assertCount };
