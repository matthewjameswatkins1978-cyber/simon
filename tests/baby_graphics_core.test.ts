/*
 * SIMON-BABY-GRAPHICS-001 — core mechanisms tests:
 * perceptual colour, seeded noise, structured imperfection.
 * Seeded reproducibility and refusal paths are first-class here.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { DataBoundaryError } from "../src/core/data.js";
import {
  oklabToOklch,
  oklchToOklab,
  relativeLuminance,
} from "../src/baby/graphics/color.js";
import { COLOR_FUNCTIONS } from "../src/baby/graphics/color.js";
import { NOISE_FUNCTIONS, hash2, valueNoise2, mulberry32 } from "../src/baby/graphics/noise.js";
import { IMPERFECTION_FUNCTIONS } from "../src/baby/graphics/imperfection.js";
import type { SimonValue, PureFnContext } from "../src/core/types.js";

const ctx = {} as PureFnContext;

function fn(table: ReadonlyArray<{ name: string; impl: (a: readonly SimonValue[], c: PureFnContext) => SimonValue }>, name: string) {
  const f = table.find((x) => x.name === name);
  assert.ok(f, `missing ${name}`);
  return (args: SimonValue[]): SimonValue => f!.impl(args, ctx);
}

const call = (name: string, args: SimonValue[]): SimonValue => {
  const all = [...COLOR_FUNCTIONS, ...NOISE_FUNCTIONS, ...IMPERFECTION_FUNCTIONS];
  return fn(all, name)(args);
};

test("baby.graphics color: OKLab/OKLCH round-trip stays in bounds for 64 seeded colours", () => {
  for (let i = 0; i < 64; i++) {
    const hex = `#${((i * 2654435761) >>> 0).toString(16).padStart(8, "0").slice(0, 6)}`;
    const lab = call("gfx.hex_oklab", [hex]) as { L: number; a: number; b: number };
    assert.ok(lab.L >= 0 && lab.L <= 1.05, `L out of range: ${lab.L}`);
    const lch = oklabToOklch(lab);
    assert.ok(lch.C >= 0 && lch.h >= 0 && lch.h < 360);
    const back = oklchToOklab(lch);
    assert.ok(Math.abs(back.L - lab.L) < 1e-9);
    assert.ok(Math.abs(back.a - lab.a) < 1e-9);
    assert.ok(Math.abs(back.b - lab.b) < 1e-9);
    // hex round-trip is quantisation-exact
    const hex2 = call("gfx.oklab_hex", [lab.L, lab.a, lab.b]) as string;
    assert.equal(hex2, hex);
  }
});

test("baby.graphics color: WCAG contrast is symmetric, 21:1 black/white, 1:1 identical", () => {
  const bw = call("gfx.contrast_wcag", ["#000000", "#ffffff"]) as number;
  assert.ok(Math.abs(bw - 21) < 0.01, `got ${bw}`);
  const wb = call("gfx.contrast_wcag", ["#ffffff", "#000000"]) as number;
  assert.ok(Math.abs(wb - bw) < 1e-9);
  const same = call("gfx.contrast_wcag", ["#123456", "#123456"]) as number;
  assert.ok(Math.abs(same - 1) < 1e-9);
  const lum = call("gfx.luminance", ["#ffffff"]) as number;
  assert.ok(Math.abs(lum - 1) < 1e-9);
});

test("baby.graphics color: palette harmony is deterministic, bounded count, valid hex", () => {
  for (const scheme of ["analogous", "complementary", "triadic", "split", "monochrome"]) {
    const a = call("gfx.palette_harmony", ["#c23a22", scheme, 5]) as string[];
    const b = call("gfx.palette_harmony", ["#c23a22", scheme, 5]) as string[];
    assert.deepEqual(a, b);
    assert.equal(a.length, 5);
    for (const hex of a) assert.match(hex, /^#[0-9a-f]{6}$/);
  }
  assert.throws(() => call("gfx.palette_harmony", ["#c23a22", "rainbow", 5]), DataBoundaryError);
  assert.throws(() => call("gfx.palette_harmony", ["#c23a22", "triadic", 99]), DataBoundaryError);
});

test("baby.graphics color: mix_oklch endpoints and midpoint determinism", () => {
  assert.equal(call("gfx.mix_oklch", ["#102030", "#c0d0e0", 0]), "#102030");
  assert.equal(call("gfx.mix_oklch", ["#102030", "#c0d0e0", 1]), "#c0d0e0");
  const mid1 = call("gfx.mix_oklch", ["#102030", "#c0d0e0", 0.5]);
  const mid2 = call("gfx.mix_oklch", ["#102030", "#c0d0e0", 0.5]);
  assert.equal(mid1, mid2);
});

test("baby.graphics noise: hash/value noise and streams are deterministic and bounded; seeds are validated", () => {
  for (let i = 0; i < 200; i++) {
    const x = (i % 17) - 8;
    const y = (i % 13) - 6;
    const h1 = hash2(x, y, i);
    const h2 = hash2(x, y, i);
    assert.equal(h1, h2);
    assert.ok(h1 >= 0 && h1 < 1);
    const n = valueNoise2(x * 0.31, y * 0.17, i);
    assert.ok(n >= 0 && n <= 1);
  }
  const s1 = call("gfx.rand_seq", [42, 10]) as number[];
  const s2 = call("gfx.rand_seq", [42, 10]) as number[];
  assert.deepEqual(s1, s2);
  assert.equal(s1.length, 10);
  const r = mulberry32(7);
  const vals = Array.from({ length: 100 }, () => r());
  assert.ok(vals.every((v) => v >= 0 && v < 1));
  // different seeds diverge
  const s3 = call("gfx.rand_seq", [43, 10]) as number[];
  assert.notDeepEqual(s1, s3);
  // large seeds are admitted (safe integers, not coordinates)
  const big = call("gfx.rand_seq", [20261218, 3]) as number[];
  assert.equal(big.length, 3);
  // refusal: bad seeds and counts
  assert.throws(() => call("gfx.rand_seq", [-1, 10]), DataBoundaryError);
  assert.throws(() => call("gfx.rand_seq", [1.5, 10]), DataBoundaryError);
  assert.throws(() => call("gfx.rand_seq", [1, 999999]), DataBoundaryError);
});

test("baby.graphics imperfection: line weights vary smoothly around base and refuse invalid bounds", () => {
  const w = call("gfx.line_weight_profile", [64, 2, 0.5, 11]) as number[];
  assert.equal(w.length, 64);
  assert.ok(w.every((x) => x > 0 && Math.abs(x - 2) <= 0.5 + 1e-9), `weights ${w.slice(0, 5)}`);
  const w2 = call("gfx.line_weight_profile", [64, 2, 0.5, 11]) as number[];
  assert.deepEqual(w, w2);
  assert.throws(() => call("gfx.line_weight_profile", [64, 2, 3, 11]), DataBoundaryError);
  assert.throws(() => call("gfx.line_weight_profile", [64, -1, 0.5, 11]), DataBoundaryError);
});

test("baby.graphics imperfection: jitter is bounded by amp, seeded, and preserves point count", () => {
  const pts = Array.from({ length: 32 }, (_, i) => ({ x: i * 10, y: 50 }));
  const j = call("gfx.jitter_pts", [pts, 4, 3]) as Array<{ x: number; y: number }>;
  assert.equal(j.length, 32);
  for (let i = 0; i < 32; i++) {
    assert.ok(Math.abs(j[i]!.x - pts[i]!.x) <= 4 + 1e-9);
    assert.ok(Math.abs(j[i]!.y - pts[i]!.y) <= 4 + 1e-9);
  }
  assert.deepEqual(j, call("gfx.jitter_pts", [pts, 4, 3]));
  assert.throws(() => call("gfx.jitter_pts", [pts, 2000, 3]), DataBoundaryError);
});

test("baby.graphics imperfection: paper grain grid bounds and misregistration plate 0 anchored", () => {
  const g = call("gfx.paper_grain", [16, 8, 4, 21]) as number[][];
  assert.equal(g.length, 8);
  assert.equal(g[0]!.length, 16);
  for (const row of g) for (const v of row) assert.ok(v >= 0 && v <= 1);
  assert.deepEqual(g, call("gfx.paper_grain", [16, 8, 4, 21]));
  assert.doesNotThrow(() => call("gfx.paper_grain", [128, 128, 4, 21])); // exactly at the 16384-cell boundary is admitted
  assert.throws(() => call("gfx.paper_grain", [129, 129, 4, 21]), DataBoundaryError);
  const offs = call("gfx.misregister_offsets", [4, 2, 5]) as Array<{ dx: number; dy: number; rot: number }>;
  assert.equal(offs.length, 4);
  assert.deepEqual({ ...offs[0] }, { dx: 0, dy: 0, rot: 0 });
  for (const o of offs.slice(1)) {
    assert.ok(Math.abs(o.dx) <= 2 && Math.abs(o.dy) <= 2);
  }
  assert.deepEqual(offs, call("gfx.misregister_offsets", [4, 2, 5]));
});
