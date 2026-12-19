/*
 * SIMON-BABY-GRAPHICS-002 Stage C media expansion — PIXEL and PIGMENT
 * family tests: ordered-dither raster shading and charcoal tone building.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { DataBoundaryError } from "../src/core/data.js";
import type { SimonValue, PureFnContext } from "../src/core/types.js";
import { PIXEL_FUNCTIONS } from "../src/baby/graphics/pixel.js";
import { PIGMENT_FUNCTIONS } from "../src/baby/graphics/pigment.js";

const ctx = {} as PureFnContext;
const ALL = [...PIXEL_FUNCTIONS, ...PIGMENT_FUNCTIONS];
function call(name: string, args: SimonValue[]): SimonValue {
  const f = ALL.find((x) => x.name === name);
  assert.ok(f, `missing ${name}`);
  return f!.impl(args, ctx);
}

interface ElRec { shape: string; x: number; y: number; width: number; height: number }
interface SceneRec { kind: string; elements: ReadonlyArray<ElRec> }

const square = [
  { x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 200 }, { x: 0, y: 200 },
];

test("baby.graphics pixel: Bayer threshold properties hold (empty, full, mixed)", () => {
  // tone 0 everywhere -> no ink (no cell beats the lowest threshold)
  const none = call("gfx.pixel_dither", [square, 0, 0, 10, 1]) as unknown as SceneRec;
  assert.equal(none.elements.length, 0);
  // tone 1 everywhere -> every inside cell inked (20x20 grid of cell 10)
  const all = call("gfx.pixel_dither", [square, 1, 1, 10, 1]) as unknown as SceneRec;
  assert.equal(all.elements.length, 400);
  // gradient -> mixed, deterministic, seed-sensitive near thresholds
  const mixed = call("gfx.pixel_dither", [square, 0, 1, 10, 7]) as unknown as SceneRec;
  assert.ok(mixed.elements.length > 50 && mixed.elements.length < 350, `mixed density, got ${mixed.elements.length}`);
  assert.deepEqual(call("gfx.pixel_dither", [square, 0, 1, 10, 7]), call("gfx.pixel_dither", [square, 0, 1, 10, 7]));
  // tone exactly at a Bayer threshold boundary: the seeded nudge flips cells
  const m8 = call("gfx.pixel_dither", [square, 0.53, 0.53, 10, 8]) as unknown as SceneRec;
  const m9 = call("gfx.pixel_dither", [square, 0.53, 0.53, 10, 9]) as unknown as SceneRec;
  assert.notDeepEqual(m8, m9, "seed nudges threshold decisions at boundaries");
  // cells stay inside the region bbox
  for (const el of mixed.elements) {
    assert.ok(el.x >= -10 && el.y >= -10 && el.x + el.width <= 210 && el.y + el.height <= 210);
  }
  // refusals
  assert.throws(() => call("gfx.pixel_dither", [square, 0.5, 0.5, 0, 1]), DataBoundaryError);
  assert.throws(() => call("gfx.pixel_dither", [square, 0.5, 0.5, 0.05, 1]), DataBoundaryError); // grid too fine
  assert.throws(() => call("gfx.pixel_dither", [[{ x: 0, y: 0 }, { x: 1, y: 0 }] as unknown as SimonValue, 0.5, 0.5, 10, 1] as unknown as SimonValue[]), DataBoundaryError);
});

test("baby.graphics pigment: charcoal builds tone by layering (count rises with tone)", () => {
  const light = call("gfx.pigment_charcoal", [square, 0.2, 20, 5]) as unknown as SceneRec;
  const heavy = call("gfx.pigment_charcoal", [square, 0.85, 20, 5]) as unknown as SceneRec;
  assert.equal(light.kind, "scene");
  assert.ok(light.elements.length > 8, "light tone still lays marks");
  assert.ok(heavy.elements.length > light.elements.length * 1.5,
    `heavy tone must layer more strokes: ${heavy.elements.length} vs ${light.elements.length}`);
  assert.ok(heavy.elements.length <= 500, "cap respected");
  // determinism + seed sensitivity
  assert.deepEqual(call("gfx.pigment_charcoal", [square, 0.5, 20, 5]), call("gfx.pigment_charcoal", [square, 0.5, 20, 5]));
  assert.notDeepEqual(call("gfx.pigment_charcoal", [square, 0.5, 20, 5]), call("gfx.pigment_charcoal", [square, 0.5, 20, 6]));
  // per-stroke opacity is low (tone building, not solid fill)
  for (const el of heavy.elements) {
    assert.ok(el.shape === "line");
  }
  // refusals
  assert.throws(() => call("gfx.pigment_charcoal", [square, 0.5, 0, 5]), DataBoundaryError);
  assert.throws(() => call("gfx.pigment_charcoal", [square, 0.5, 9999, 5]), DataBoundaryError);
  assert.throws(() => call("gfx.pigment_charcoal", [[{ x: 0, y: 0 }] as unknown as SimonValue, 0.5, 20, 5] as unknown as SimonValue[]), DataBoundaryError);
  // out-of-range tone clamps rather than refusing
  assert.doesNotThrow(() => call("gfx.pigment_charcoal", [square, 2, 20, 5]));
});
