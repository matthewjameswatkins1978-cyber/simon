/*
 * SIMON-BABY-GRAPHICS-002 Stage C media expansion — OPTICS and FIELD
 * family tests: duotone ramp, film grain, flow-field particle traces.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { DataBoundaryError } from "../src/core/data.js";
import type { SimonValue, PureFnContext } from "../src/core/types.js";
import { COLOR_FUNCTIONS } from "../src/baby/graphics/color.js";
import { OPTICS_FUNCTIONS } from "../src/baby/graphics/optics.js";
import { FIELD_FUNCTIONS } from "../src/baby/graphics/field.js";

const ctx = {} as PureFnContext;
const ALL = [...COLOR_FUNCTIONS, ...OPTICS_FUNCTIONS, ...FIELD_FUNCTIONS];
function call(name: string, args: SimonValue[]): SimonValue {
  const f = ALL.find((x) => x.name === name);
  assert.ok(f, `missing ${name}`);
  return f!.impl(args, ctx);
}

interface ElRec { shape: string; fill: string; opacity: number; cx: number; points?: ReadonlyArray<{ x: number; y: number }> }
interface SceneRec { kind: string; elements: ReadonlyArray<ElRec> }

const square = [
  { x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 200 }, { x: 0, y: 200 },
];

test("baby.graphics optics: duotone ramp terminates at the inks and travels between", () => {
  // tone 1 everywhere -> every cell lands at/near hexB (the seeded nudge is
  // +/-0.02 so terminal tones are 0.98..1.0: assert near-ink-B in OKLab)
  const full = call("gfx.optics_duotone", [square, 1, 1, "#102030", "#c0d0e0", 10, 3]) as unknown as SceneRec;
  assert.equal(full.elements.length, 400);
  const labB = call("gfx.hex_oklab", ["#c0d0e0"]) as { L: number; a: number; b: number };
  for (const el of full.elements) {
    const lab = call("gfx.hex_oklab", [el.fill]) as { L: number; a: number; b: number };
    const dist = Math.hypot(lab.L - labB.L, lab.a - labB.a, lab.b - labB.b);
    assert.ok(dist < 0.03, `terminal tone cells must sit at ink B, got ${el.fill} at distance ${dist}`);
  }
  // tone 0 -> no cells (threshold floor), like ordered dithering
  const none = call("gfx.optics_duotone", [square, 0, 0, "#102030", "#c0d0e0", 10, 3]) as unknown as SceneRec;
  assert.equal(none.elements.length, 0);
  // gradient -> multiple distinct ramp colours (duotone travels the ramp)
  const ramp = call("gfx.optics_duotone", [square, 0.1, 1, "#102030", "#c0d0e0", 10, 3]) as unknown as SceneRec;
  const colours = new Set(ramp.elements.map((e) => e.fill));
  assert.ok(colours.size > 3, `ramp should show several inks, got ${colours.size}`);
  // determinism + seed sensitivity at threshold boundaries
  assert.deepEqual(call("gfx.optics_duotone", [square, 0.53, 0.53, "#102030", "#c0d0e0", 10, 3]), call("gfx.optics_duotone", [square, 0.53, 0.53, "#102030", "#c0d0e0", 10, 3]));
  assert.notDeepEqual(call("gfx.optics_duotone", [square, 0.53, 0.53, "#102030", "#c0d0e0", 10, 3]), call("gfx.optics_duotone", [square, 0.53, 0.53, "#102030", "#c0d0e0", 10, 4]));
  // refusals
  assert.throws(() => call("gfx.optics_duotone", [square, 0.5, 0.5, "red", "#c0d0e0", 10, 3]), DataBoundaryError);
  assert.throws(() => call("gfx.optics_duotone", [square, 0.5, 0.5, "#102030", "#c0d0e0", 0, 3]), DataBoundaryError);
});

test("baby.graphics optics: film grain modulates ink opacity reproducibly", () => {
  const base = {
    kind: "scene", background: "#ffffff",
    elements: Array.from({ length: 40 }, (_, i) => ({
      shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: i * 3, cy: 0, r: 1,
      width: 0, height: 0, strokeWidth: 1, size: 10, opacity: 0.8,
      fill: "#123456", stroke: "none", content: "", transform: "", points: [],
    })),
  } as unknown as SimonValue;
  const g0 = call("gfx.optics_grain", [base, 0, 5]) as unknown as SceneRec;
  // structural equality via JSON: outputs are null-prototype records
  assert.equal(JSON.stringify(g0), JSON.stringify(base), "zero grain changes nothing");
  const g1 = call("gfx.optics_grain", [base, 0.6, 5]) as unknown as SceneRec;
  assert.deepEqual(g1, call("gfx.optics_grain", [base, 0.6, 5]));
  let changed = 0;
  for (let i = 0; i < 40; i++) {
    const o: number = g1.elements[i]!.opacity;
    assert.ok(o >= 0 && o <= 1, `opacity in range, got ${o}`);
    if (Math.abs(o - 0.8) > 1e-9) changed += 1;
  }
  assert.ok(changed > 20, `grain should modulate most inks, changed ${changed}`);
  assert.notDeepEqual(g1, call("gfx.optics_grain", [base, 0.6, 6]));
  // refusals
  assert.throws(() => call("gfx.optics_grain", [{ kind: "nope" } as unknown as SimonValue, 0.5, 1]), DataBoundaryError);
});
test("baby.graphics optics: bloom halates bright fills only", () => {
  const mk = (fields: Record<string, unknown>) => ({
    shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0,
    width: 0, height: 0, strokeWidth: 1.5, size: 14, opacity: 1,
    fill: "none", stroke: "none", content: "", transform: "", points: [],
    ...fields,
  });
  const base = {
    kind: "scene", background: "#ffffff",
    elements: [
      mk({ shape: "circle", cx: 50, cy: 50, r: 10, fill: "#ffe9a8" }), // bright -> halo
      mk({ shape: "rect", x: 100, y: 40, width: 30, height: 30, fill: "#fff6d8" }), // bright -> halo
      mk({ shape: "circle", cx: 200, cy: 50, r: 10, fill: "#20140c" }), // dark -> none
    ],
  } as unknown as SimonValue;
  const b0 = call("gfx.optics_bloom", [base, 0, 3]) as unknown as SceneRec;
  assert.equal(b0.elements.length, 3, "zero bloom changes nothing");
  assert.equal(JSON.stringify(b0), JSON.stringify(base), "zero bloom is identity");
  const b1 = call("gfx.optics_bloom", [base, 0.8, 3]) as unknown as SceneRec;
  assert.equal(b1.elements.length, 5, "two bright shapes get two halos");
  // halos come BEFORE their shapes and are translucent
  assert.ok(b1.elements[0]!.opacity < 0.5, "halo is soft");
  assert.ok(b1.elements[1]!.fill === "#ffe9a8");
  // dark fill produced no halo (find the dark circle; predecessor must not be its halo)
  const darkIdx = b1.elements.findIndex((e) => e.shape === "circle" && e.cx === 200);
  assert.ok(darkIdx > 0);
  assert.deepEqual(b1, call("gfx.optics_bloom", [base, 0.8, 3]));
  assert.notDeepEqual(b1, call("gfx.optics_bloom", [base, 0.8, 4]));
  assert.throws(() => call("gfx.optics_bloom", [{ kind: "nope" } as unknown as SimonValue, 0.5, 1]), DataBoundaryError);
});

test("baby.graphics field: flow traces integrate the noise field deterministically", () => {
  const f1 = call("gfx.field_flow", [square, 60, 12, 40, 9]) as unknown as SceneRec;
  assert.equal(f1.kind, "scene");
  assert.ok(f1.elements.length >= 30 && f1.elements.length <= 40, `expected ~40 traces, got ${f1.elements.length}`);
  for (const el of f1.elements) {
    assert.equal(el.shape, "polyline");
    assert.ok(el.points && el.points.length >= 2 && el.points.length <= 13, "steps bound respected");
  }
  assert.deepEqual(f1, call("gfx.field_flow", [square, 60, 12, 40, 9]), "replay must be byte-stable");
  assert.notDeepEqual(f1, call("gfx.field_flow", [square, 60, 12, 40, 10]), "seeds must diverge");
  // denser fields: more steps -> longer traces
  const long = call("gfx.field_flow", [square, 60, 20, 40, 9]) as unknown as SceneRec;
  const total = (s: SceneRec) => s.elements.reduce((n, e) => n + (e.points?.length ?? 0), 0);
  assert.ok(total(long) > total(f1), "more steps integrates longer traces");
  // refusals
  assert.throws(() => call("gfx.field_flow", [square, 60, 1, 40, 9]), DataBoundaryError);
  assert.throws(() => call("gfx.field_flow", [square, 60, 12, 0, 9]), DataBoundaryError);
  assert.throws(() => call("gfx.field_flow", [square, 0, 12, 40, 9]), DataBoundaryError);
});
