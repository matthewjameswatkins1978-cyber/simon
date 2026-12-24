/* GRAPHICS-004 §5 regression: named-part edits — inspect, select, edit,
 * insert, remove individual elements without regenerating the artwork.
 * Edits must be pure (input unchanged), bounded, fail closed with structured
 * refusals, and keep SVG export byte-stability only where geometry is kept. */
import test from "node:test";
import assert from "node:assert/strict";

import { EDIT_FUNCTIONS } from "../src/baby/graphics/edit.js";
import { SVG_FUNCTIONS } from "../src/baby/graphics/svg.js";
import { mkEl, mkScene, TYPE_SCENE } from "../src/baby/graphics/element.js";
import { PureFnContext, SimonValue } from "../src/core/types.js";

type Contractish = { name: string; impl: (args: readonly SimonValue[], ctx: PureFnContext) => SimonValue };
const ctx = {} as PureFnContext;
const call = (fns: readonly Contractish[], name: string, args: readonly SimonValue[]): SimonValue => {
  const fn = fns.find((f) => f.name === name);
  if (!fn) throw new Error(`missing ${name}`);
  return fn.impl(args, ctx);
};
const callEdit = (name: string, args: readonly SimonValue[]): SimonValue => call(EDIT_FUNCTIONS, name, args);
const sceneSvg = (args: readonly SimonValue[]): string => call(SVG_FUNCTIONS, "gfx.scene_svg", args) as string;

const base = mkScene("#f3eddf", [
  mkEl({ shape: "circle", cx: 200, cy: 300, r: 40, fill: "#244d68", opacity: 0.9 }),
  mkEl({ shape: "rect", x: 100, y: 500, width: 220, height: 80, fill: "#a9432d", opacity: 0.6 }),
  mkEl({ shape: "text", x: 60, y: 120, content: "LINGER, THEN LEAVE", size: 42, fill: "#182b3a", opacity: 1 }),
  mkEl({ shape: "line", x1: 0, y1: 600, x2: 800, y2: 600, stroke: "#59645f", strokeWidth: 2, opacity: 0.4 }),
]) as unknown as Parameters<typeof callEdit>[1];

test("inspect: get_element returns an exact copied element by stable index", () => {
  const el = callEdit("gfx.get_element", [base as unknown as SimonValue, 0]) as Record<string, unknown>;
  assert.equal(el.shape, "circle");
  assert.equal(el.cx, 200);
  assert.equal(el.opacity, 0.9);
  // pure: the copy is not the stored record
  assert.notEqual(el, (base as unknown as { elements: unknown[] }).elements[0]);
});

test("edit: one named element changes without rebuilding the scene", () => {
  const moved = callEdit("gfx.edit_element", [
    base as unknown as SimonValue,
    0,
    { cx: 520, cy: 180, opacity: 0.5 } as unknown as SimonValue,
  ]) as unknown as { elements: Array<Record<string, unknown>> };
  assert.equal(moved.elements[0]!.cx, 520);
  assert.equal(moved.elements[0]!.cy, 180);
  assert.equal(moved.elements[0]!.opacity, 0.5);
  // untouched neighbours keep identity of value (and order)
  assert.equal(moved.elements[1]!.x, 100);
  assert.equal(moved.elements[2]!.content, "LINGER, THEN LEAVE");
  assert.equal(moved.elements.length, 4);
  // input scene is never mutated
  assert.equal(((base as unknown as { elements: unknown[] }).elements[0] as Record<string, unknown>).cx, 200);
  // deterministic: same edit twice, byte-identical SVG
  const moved2 = callEdit("gfx.edit_element", [base as unknown as SimonValue, 0, { cx: 520, cy: 180, opacity: 0.5 } as unknown as SimonValue]);
  assert.equal(sceneSvg([moved as unknown as SimonValue, 800, 600]), sceneSvg([moved2 as unknown as SimonValue, 800, 600]));
});

test("select: plain-data criteria find indices without code predicates", () => {
  const circles = callEdit("gfx.select_elements", [base as unknown as SimonValue, { shape: ["circle"] } as unknown as SimonValue]);
  assert.deepEqual(circles, [0]);
  const warm = callEdit("gfx.select_elements", [base as unknown as SimonValue, { fill: "#a9432d" } as unknown as SimonValue]);
  assert.deepEqual(warm, [1]);
  const title = callEdit("gfx.select_elements", [base as unknown as SimonValue, { shape: ["text"], contentIncludes: "LEAVE" } as unknown as SimonValue]);
  assert.deepEqual(title, [2]);
  const faint = callEdit("gfx.select_elements", [base as unknown as SimonValue, { maxOpacity: 0.5 } as unknown as SimonValue]);
  assert.deepEqual(faint, [3]);
  const leftBand = callEdit("gfx.select_elements", [base as unknown as SimonValue, { withinX: { from: 0, to: 300 } } as unknown as SimonValue]);
  assert.deepEqual(leftBand, [0, 1, 2]);
  const none = callEdit("gfx.select_elements", [base as unknown as SimonValue, { fill: "#00ff00" } as unknown as SimonValue]);
  assert.deepEqual(none, []);
});

test("insert + remove: population edits keep paint order honest", () => {
  const added = callEdit("gfx.insert_element", [
    base as unknown as SimonValue,
    2,
    mkEl({ shape: "circle", cx: 700, cy: 80, r: 18, fill: "#d2a23a", opacity: 1 }) as unknown as SimonValue,
  ]) as unknown as { elements: Array<Record<string, unknown>> };
  assert.equal(added.elements.length, 5);
  assert.equal((added.elements[2] as Record<string, unknown>).fill, "#d2a23a");
  assert.equal((added.elements[3] as Record<string, unknown>).content, "LINGER, THEN LEAVE");

  const removed = callEdit("gfx.remove_element", [added as unknown as SimonValue, 2]) as unknown as { elements: unknown[] };
  assert.equal(removed.elements.length, 4);
  assert.equal((removed.elements[2] as Record<string, unknown>).content, "LINGER, THEN LEAVE");
  // cap is enforced at insert
  const big = mkScene("none", Array.from({ length: 500 }, (_, i) =>
    mkEl({ shape: "circle", cx: i, cy: 0, r: 1, fill: "#182b3a", opacity: 1 })));
  assert.throws(() => callEdit("gfx.insert_element", [big as unknown as SimonValue, 500, mkEl({ shape: "circle", cx: 0, cy: 0, r: 1, fill: "#182b3a", opacity: 1 }) as unknown as SimonValue]),
    /exceed the 500 element cap/);
});

test("refusals are structured and name the offender", () => {
  assert.throws(() => callEdit("gfx.edit_element", [base as unknown as SimonValue, 9, {} as unknown as SimonValue]), /must be an integer index 0..3/);
  assert.throws(() => callEdit("gfx.edit_element", [base as unknown as SimonValue, 0, { notAField: 1 } as unknown as SimonValue]), /notAField is not an editable/);
  assert.throws(() => callEdit("gfx.edit_element", [base as unknown as SimonValue, 0, { opacity: 2 } as unknown as SimonValue]), /opacity must be in \[0,1\]/);
  assert.throws(() => callEdit("gfx.edit_element", [base as unknown as SimonValue, 0, { shape: "rect" } as unknown as SimonValue]), /cannot change an element's shape/);
  assert.throws(() => callEdit("gfx.get_element", [base as unknown as SimonValue, -1]), /must be an integer index/);
  assert.throws(() => callEdit("gfx.select_elements", [base as unknown as SimonValue, { shape: ["blob"] } as unknown as SimonValue]), /is not a scene shape/);
});

test("registered: edit surfaces appear in the library contract table", async () => {
  const mod = await import("../src/baby/graphics/index.js");
  const names = (mod.BABY_GRAPHICS_LIBRARY.functions as unknown as { name: string }[]).map((f) => f.name);
  for (const fn of ["gfx.get_element", "gfx.edit_element", "gfx.remove_element", "gfx.insert_element", "gfx.select_elements"]) {
    assert.ok(names.includes(fn), `${fn} must be registered`);
  }
});
