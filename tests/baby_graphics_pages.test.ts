/*
 * SIMON-BABY-GRAPHICS-002 Stage C Batch 1 — page recipe tests:
 * gfx.editorial_plate and gfx.sleeve_spread (reusable, seeded, editable).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { DataBoundaryError } from "../src/core/data.js";
import type { SimonValue, PureFnContext } from "../src/core/types.js";
import { PAGES_FUNCTIONS } from "../src/baby/graphics/pages.js";

const ctx = {} as PureFnContext;
function call(name: string, args: SimonValue[]): SimonValue {
  const f = PAGES_FUNCTIONS.find((x) => x.name === name);
  assert.ok(f, `missing ${name}`);
  return f!.impl(args, ctx);
}

interface ElRec { shape: string; points?: ReadonlyArray<{ x: number; y: number }> }
interface ArtRec { kind: string; width: number; height: number; layers: ReadonlyArray<{ name: string; scene: { elements: ReadonlyArray<ElRec> } }> }

function assertArt(a: SimonValue, label: string): ArtRec {
  const art = a as unknown as ArtRec;
  assert.equal(art.kind, "art", label);
  assert.ok(art.layers.length >= 2, `${label}: expected multiple layers`);
  for (const layer of art.layers) {
    assert.ok(layer.name.length > 0, label);
    assert.ok(Array.isArray(layer.scene.elements), label);
  }
  return art;
}

test("baby.graphics pages: editorial_plate is deterministic, seeded and layered", () => {
  const args = [800, 1000, "The Quiet Machine", "how the press learned to hold still", "#c24a22", "#191410", "#f6f1e7", 42] as unknown as SimonValue[];
  const a1 = call("gfx.editorial_plate", args);
  const art = assertArt(a1, "editorial_plate");
  assert.deepEqual(a1, call("gfx.editorial_plate", args), "replay must be byte-stable");
  assert.notDeepEqual(a1, call("gfx.editorial_plate", [...args.slice(0, 7), 43] as unknown as SimonValue[]), "seeds must diverge");
  assert.equal(art.width, 800);
  assert.equal(art.layers.map((l) => l.name).join(","), "figure,typography");
  const figure = art.layers[0]!.scene.elements;
  assert.ok(figure.length > 3, "figure carries hatched panel + form");
  // refusals
  assert.throws(() => call("gfx.editorial_plate", [50, 1000, "t", "d", "#c24a22", "#191410", "#f6f1e7", 1] as unknown as SimonValue[]), DataBoundaryError);
  assert.throws(() => call("gfx.editorial_plate", [800, 1000, "", "d", "#c24a22", "#191410", "#f6f1e7", 1] as unknown as SimonValue[]), DataBoundaryError);
  assert.throws(() => call("gfx.editorial_plate", [800, 1000, "t", "d", "red", "#191410", "#f6f1e7", 1] as unknown as SimonValue[]), DataBoundaryError);
});

test("baby.graphics pages: sleeve_spread builds front and back with translated motif points", () => {
  const tracks = Object.freeze(["I · Seed · 4:12", "II · Plate · 5:03", "III · Press · 3:48", "IV · Print · 6:21"]);
  const args = ["HARMONIC ENGRAVING", "an engraving in four stages", tracks, "#d98e32", "#191410", "#f4efe4", 20261219] as unknown as SimonValue[];
  const s1 = call("gfx.sleeve_spread", args) as unknown as { front: ArtRec; back: ArtRec };
  assertArt(s1.front as unknown as SimonValue, "sleeve.front");
  assertArt(s1.back as unknown as SimonValue, "sleeve.back");
  assert.deepEqual(s1, call("gfx.sleeve_spread", args), "replay must be byte-stable");
  // motif polygons are TRANSLATED into the focal position (points, not x/y)
  const motif = s1.front.layers.find((l) => l.name === "motif")!;
  for (const el of motif.scene.elements) {
    assert.ok(el.points && el.points.length >= 3, "motif elements are polygons");
    for (const p of el.points) {
      assert.ok(p.x > 450 && p.y > 400, `motif point (${p.x},${p.y}) should sit in the lower-right focal area`);
    }
  }
  // tracklist rows present on the back
  const back = s1.back.layers.find((l) => l.name === "typography")!;
  assert.ok(back.scene.elements.length >= 10, "tracklist rows + rules");
  // refusals
  assert.throws(() => call("gfx.sleeve_spread", ["T", "s", [], "#d98e32", "#191410", "#f4efe4", 1] as unknown as SimonValue[]), DataBoundaryError);
  const many = Array.from({ length: 13 }, (_, i) => `track ${i}`);
  assert.throws(() => call("gfx.sleeve_spread", ["T", "s", many, "#d98e32", "#191410", "#f4efe4", 1] as unknown as SimonValue[]), DataBoundaryError);
  assert.throws(() => call("gfx.sleeve_spread", ["T", "s", ["a"], "#d98e32", "#191410", "#f4efe4", -1] as unknown as SimonValue[]), DataBoundaryError);
});
