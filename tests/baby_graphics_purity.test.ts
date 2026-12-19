/*
 * SIMON-BABY-GRAPHICS-001 — invariant tests: browser + Node purity and
 * resource bounds for the baby.graphics package (AGENTS.md invariants:
 * no node:*, no eval/Function/dynamic code generation in src/baby/).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DataBoundaryError } from "../src/core/data.js";
import type { SimonValue, PureFnContext } from "../src/core/types.js";
import { SVG_FUNCTIONS } from "../src/baby/graphics/svg.js";
import { ANIMATION_FUNCTIONS } from "../src/baby/graphics/animation.js";
import { GEOMETRY_FUNCTIONS } from "../src/baby/graphics/geometry.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(here, "..", "..", "src", "baby", "graphics");

test("baby.graphics purity: no node:*, eval, Function, or dynamic code generation in sources", () => {
  const files = readdirSync(srcDir).filter((f) => f.endsWith(".ts"));
  assert.ok(files.length >= 10, "expected the full package");
  for (const f of files) {
    const text = readFileSync(path.join(srcDir, f), "utf8");
    assert.ok(!/from\s+["']node:/.test(text), `${f} imports a node: module`);
    assert.ok(!/require\s*\(/.test(text), `${f} uses require()`);
    assert.ok(!/\beval\s*\(/.test(text), `${f} uses eval()`);
    assert.ok(!/new\s+Function\s*\(/.test(text), `${f} uses new Function()`);
    // eslint-disable-next-line no-new-func -- static pattern check only
    const stripped = text.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.ok(!/\bFunction\s*\(/.test(stripped), `${f} calls Function()`);
  }
});

test("baby.graphics export validity: SVG is structurally well-formed with escaped text", () => {
  const ctx = {} as PureFnContext;
  const call = (name: string, args: SimonValue[]): SimonValue =>
    GEOMETRY_FUNCTIONS.concat(SVG_FUNCTIONS, ANIMATION_FUNCTIONS).find((f) => f.name === name)!.impl(args, ctx);
  const mkEl = (fields: Record<string, unknown>) => ({
    shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0,
    width: 0, height: 0, strokeWidth: 1.5, size: 14, opacity: 1,
    fill: "none", stroke: "none", content: "", transform: "", points: [],
    ...fields,
  });
  const scene = {
    kind: "scene", background: "#ffffff",
    elements: [
      mkEl({ shape: "text", x: 10, y: 20, size: 12, content: "a<b>&\"quoted\"", fill: "#000000" }),
      mkEl({ shape: "circle", cx: 5, cy: 5, r: 2, fill: "#123456" }),
      mkEl({ shape: "polygon", points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 2, y: 3 }], fill: "#654321" }),
    ],
  } as unknown as SimonValue;
  const svg = call("gfx.scene_svg", [scene, 100, 100]) as string;
  // one balanced root
  assert.ok(svg.trimEnd().endsWith("</svg>"));
  assert.equal(svg.split("<svg").length, 2);
  assert.equal(svg.split("</svg>").length, 2);
  // angle brackets balance overall (well-formedness smoke)
  assert.equal(svg.split("<").length, svg.split(">").length, "unbalanced angle brackets");
  // text content is escaped exactly once
  assert.ok(svg.includes("a&lt;b&gt;&amp;&quot;quoted&quot;"));
  assert.ok(!svg.includes("a<b>"), "raw markup in text content");
  // every element carries its stable index and self/pair closes
  const elTags = svg.match(/data-el="\d+"/g) ?? [];
  assert.equal(elTags.length, 3);
});

test("baby.graphics bounds: SVG export, keyframes, and wallpaper respect their caps", () => {
  const ctx = {} as PureFnContext;
  const call = (name: string, args: SimonValue[]): SimonValue =>
    GEOMETRY_FUNCTIONS.concat(SVG_FUNCTIONS, ANIMATION_FUNCTIONS).find((f) => f.name === name)!.impl(args, ctx);

  // oversized scene export is refused, not silently truncated
  // (dense polygons: 200 x 256 points decisively exceed the 200000-char cap)
  const densePts = Array.from({ length: 256 }, (_, i) => ({ x: i, y: i }));
  const elements = Array.from({ length: 200 }, () => ({
    shape: "polygon", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0,
    width: 0, height: 0, strokeWidth: 1.5, size: 14, opacity: 1,
    fill: "#123456", stroke: "none", content: "", transform: "", points: densePts,
  }));
  const big = { kind: "scene", background: "#ffffff", elements } as unknown as SimonValue;
  assert.throws(() => call("gfx.scene_svg", [big, 100000, 100000]), DataBoundaryError);

  // keyframe tracks cap at 256 keys
  const keys = Array.from({ length: 257 }, (_, i) => ({ frame: i, value: i, ease: "linear" }));
  assert.throws(() => call("gfx.keyframe_value", [keys as unknown as SimonValue, 0]), DataBoundaryError);

  // wallpaper reps stay inside the element cap
  const sc = call("gfx.geometry_wallpaper", [[{ x: 20, y: 0 }, { x: 34, y: 24 }, { x: 6, y: 24 }], "p6m", 40, 6, "#123456", 5]);
  assert.ok((sc as unknown as { elements: unknown[] }).elements.length <= 500);

  // bad dimensions refused
  assert.throws(() => call("gfx.scene_svg", [big, -5, 100]), DataBoundaryError);
});
