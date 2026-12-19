/*
 * SIMON-BABY-GRAPHICS-002 — render-time bench (bounded render workloads).
 *
 * Element bounds are tested everywhere; this closes the TIME dimension of
 * the commission's "bounded render workloads" obligation: every recipe
 * renders its representative scene well inside a generous bound, and the
 * whole vocabulary renders in bounded total. Times are machine-local;
 * the assertion bounds are deliberately loose (200ms/call, 5s total) so
 * the check is stability evidence, not a performance claim.
 */
import assert from "node:assert/strict";
import test from "node:test";
import type { SimonValue, PureFnContext } from "../src/core/types.js";
import { INK_FUNCTIONS } from "../src/baby/graphics/ink.js";
import { PRESS_FUNCTIONS } from "../src/baby/graphics/press.js";
import { PIGMENT_FUNCTIONS } from "../src/baby/graphics/pigment.js";
import { PIXEL_FUNCTIONS } from "../src/baby/graphics/pixel.js";
import { OPTICS_FUNCTIONS } from "../src/baby/graphics/optics.js";
import { FIELD_FUNCTIONS } from "../src/baby/graphics/field.js";
import { VECTOR_FUNCTIONS } from "../src/baby/graphics/vector.js";
import { GEOMETRY_FUNCTIONS } from "../src/baby/graphics/geometry.js";
import { PAGES_FUNCTIONS } from "../src/baby/graphics/pages.js";
import { EYES_FUNCTIONS } from "../src/baby/graphics/eyes.js";
import { SVG_FUNCTIONS } from "../src/baby/graphics/svg.js";

const ctx = {} as PureFnContext;
const ALL = [
  ...INK_FUNCTIONS, ...PRESS_FUNCTIONS, ...PIGMENT_FUNCTIONS, ...PIXEL_FUNCTIONS,
  ...OPTICS_FUNCTIONS, ...FIELD_FUNCTIONS, ...VECTOR_FUNCTIONS, ...GEOMETRY_FUNCTIONS,
  ...PAGES_FUNCTIONS, ...EYES_FUNCTIONS, ...SVG_FUNCTIONS,
];
const call = (name: string, args: SimonValue[]): SimonValue => {
  const f = ALL.find((x) => x.name === name);
  assert.ok(f, `missing ${name}`);
  return f!.impl(args, ctx);
};

const region = [{ x: 10, y: 10 }, { x: 290, y: 30 }, { x: 260, y: 210 }, { x: 30, y: 190 }] as unknown as SimonValue;
const baseScene = {
  kind: "scene", background: "#ffffff",
  elements: [
    { shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 40, cy: 40, r: 12, width: 0, height: 0, strokeWidth: 1, size: 10, opacity: 0.9, fill: "#c24a22", stroke: "none", content: "", transform: "", points: [] },
    { shape: "rect", x: 90, y: 30, width: 60, height: 50, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0, strokeWidth: 1, size: 10, opacity: 0.8, fill: "#1c3f6e", stroke: "none", content: "", transform: "", points: [] },
    { shape: "text", x: 30, y: 140, size: 24, content: "bench", x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0, width: 0, height: 0, strokeWidth: 1, opacity: 1, fill: "#191410", stroke: "none", transform: "", points: [] },
  ],
} as unknown as SimonValue;
const palette = ["#c24a22", "#1c3f6e", "#e8b83a"] as unknown as SimonValue;

const BENCH: Array<[string, SimonValue[]]> = [
  ["gfx.ink_hatch", [region, 0.6, 30, 8, 1.2, 1]],
  ["gfx.ink_stipple", [region, 0.5, 8, 2]],
  ["gfx.ink_engrave", [region, 0.2, 1, 25, 10, 3]],
  ["gfx.ink_guilloche", [150, 150, 120, 9, 4, 3]],
  ["gfx.ink_guilloche_family", [150, 150, 120, 9, 4, 3]],
  ["gfx.ink_scribble", [region, 0.5, 120, 3]],
  ["gfx.ink_stipple_flow", [region, 4, 10, 3]],
  ["gfx.ink_mesh", [region, 14, 30, 3]],
  ["gfx.ink_spatter", [region, 0.5, 26, 3]],
  ["gfx.press_woodcut", [region, 0.6, 8, 30, 1.5, 1]],
  ["gfx.press_riso", [[{ scene: { kind: "scene", background: "#fff", elements: [] }, hex: "#123456" }, { scene: { kind: "scene", background: "#fff", elements: [] }, hex: "#654321" }], 3, 0.5, 1]],
  ["gfx.press_letterpress", [baseScene, 0.6, 3]],
  ["gfx.press_bleed", [baseScene, 0.5, 3]],
  ["gfx.press_paper", [400, 300, 0.5, 3]],
  ["gfx.press_screen", [region, 0.7, "#1c3f6e", "#c24a22", 16, 3]],
  ["gfx.press_emboss", [baseScene, 0.6, 3]],
  ["gfx.pigment_charcoal", [region, 0.6, 24, 3]],
  ["gfx.pigment_wash", [region, 0.6, 5, 3]],
  ["gfx.pigment_drybrush", [region, 0.5, 30, 3]],
  ["gfx.pigment_smudge", [baseScene, 0.6, 3]],
  ["gfx.pigment_glaze", [region, "#1c3f6e", "#c24a22", 4, 3]],
  ["gfx.pixel_dither", [region, 0.2, 1, 14, 3]],
  ["gfx.pixel_halftone", [region, 0.2, 1, 16, 15, 3]],
  ["gfx.pixel_posterize", [region, 0.1, 1, 4, "#102030", "#c0d0e0", 14, 3]],
  ["gfx.pixel_charset", [region, 0.2, 1, 24, 3]],
  ["gfx.pixel_plasma", [region, 4, 16, "#102030", "#c0d0e0", 3]],
  ["gfx.pixel_maze", [14, 18, 3]],
  ["gfx.optics_duotone", [region, 0.2, 1, "#102030", "#c0d0e0", 16, 3]],
  ["gfx.optics_grain", [baseScene, 0.5, 3]],
  ["gfx.optics_bloom", [baseScene, 0.6, 3]],
  ["gfx.optics_vignette", [baseScene, 0.6, 3]],
  ["gfx.optics_tonecurve", [baseScene, "scurve", 0.6, 3]],
  ["gfx.optics_bokeh", [baseScene, 0.6, 3]],
  ["gfx.optics_crossstar", [baseScene, 0.6, 3]],
  ["gfx.optics_prism", [baseScene, 0.6, 3]],
  ["gfx.optics_lightleak", [baseScene, 0.6, 3]],
  ["gfx.field_flow", [region, 60, 14, 60, 3]],
  ["gfx.field_dla", [40, 180, 3]],
  ["gfx.field_phyllotaxis", [150, 150, 300, 120, 3]],
  ["gfx.vector_lsystem", ["F", [{ from: "F", to: "F[+F]F[-F]F" }], 3, 25, 10, 3]],
  ["gfx.vector_editorial", [640, 480, 3, 60, "Bench Title", "#c24a22", "#191410", "#f6f1e7", 3]],
  ["gfx.vector_specimen", ["R", "The Roman", "#c24a22", "#191410", "#f6f1e7", 3]],
  ["gfx.vector_poster", ["POSTER", "subtitle", "#c24a22", "#191410", "#f6f1e7", 3]],
  ["gfx.vector_project3d", [150, 150, 120, 35, 20, "box", "#c24a22", 3]],
  ["gfx.geometry_bauhaus", [400, 300, palette, 0.5, 3]],
  ["gfx.geometry_wallpaper", [[{ x: 20, y: 0 }, { x: 34, y: 24 }, { x: 6, y: 24 }], "p4m", 60, 3, "#c24a22", 3]],
  ["gfx.geometry_opart", [150, 150, 120, 14, 0.8, 9, 3]],
  ["gfx.geometry_goldenspiral", [150, 150, 260, 8, 3]],
  ["gfx.editorial_plate", [800, 1000, "Bench", "deck", "#c24a22", "#191410", "#f6f1e7", 3]],
  ["gfx.sleeve_spread", ["TITLE", "sub", Object.freeze(["I A", "II B"]), "#d98e32", "#191410", "#f4efe4", 3]],
  ["gfx.analyse_scene", [baseScene, "bench"]],
  ["gfx.clipped_indices", [baseScene, 200, 200]],
  ["gfx.scene_stats", [baseScene]],
  ["gfx.scene_svg", [baseScene, 300, 300]],
];

test("baby.graphics bench: every recipe renders inside bounded time", () => {
  const times: Array<[string, number]> = [];
  const t0 = process.hrtime.bigint();
  for (const [name, args] of BENCH) {
    const s = process.hrtime.bigint();
    call(name, args);
    const ms = Number(process.hrtime.bigint() - s) / 1e6;
    times.push([name, ms]);
    assert.ok(ms < 200, `${name} took ${ms.toFixed(1)}ms (bound 200ms)`);
  }
  const totalMs = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.ok(totalMs < 5000, `full vocabulary took ${totalMs.toFixed(0)}ms (bound 5000ms)`);
  times.sort((a, b) => b[1] - a[1]);
  const slowest = times.slice(0, 3).map(([n, m]) => `${n}=${m.toFixed(1)}ms`).join(", ");
  // eslint-disable-next-line no-console -- evidence line
  console.log(`bench: ${times.length} calls, total ${totalMs.toFixed(0)}ms, slowest: ${slowest}`);
});
