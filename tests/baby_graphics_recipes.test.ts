/*
 * SIMON-BABY-GRAPHICS-001 — recipe tests: the 8 curated recipes across Ink,
 * Press, Vector/Turtle and Geometry; deterministic SVG export validity;
 * Artificial Eyes invariants. Seed replay is checked by exact equality.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { DataBoundaryError } from "../src/core/data.js";
import type { SimonValue, PureFnContext } from "../src/core/types.js";
import { INK_FUNCTIONS } from "../src/baby/graphics/ink.js";
import { PRESS_FUNCTIONS } from "../src/baby/graphics/press.js";
import { VECTOR_FUNCTIONS } from "../src/baby/graphics/vector.js";
import { GEOMETRY_FUNCTIONS } from "../src/baby/graphics/geometry.js";
import { SVG_FUNCTIONS } from "../src/baby/graphics/svg.js";
import { EYES_FUNCTIONS } from "../src/baby/graphics/eyes.js";

const ctx = {} as PureFnContext;
const ALL = [...INK_FUNCTIONS, ...PRESS_FUNCTIONS, ...VECTOR_FUNCTIONS, ...GEOMETRY_FUNCTIONS, ...SVG_FUNCTIONS, ...EYES_FUNCTIONS];

function call(name: string, args: SimonValue[]): SimonValue {
  const f = ALL.find((x) => x.name === name);
  assert.ok(f, `missing ${name}`);
  return f!.impl(args, ctx);
}

interface SceneRec {
  kind: string;
  background: string;
  elements: ReadonlyArray<Record<string, unknown>>;
}

const CANONICAL_FIELDS = [
  "shape", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "width", "height",
  "strokeWidth", "size", "opacity", "fill", "stroke", "content", "transform", "points",
];

function assertSceneShape(sc: SimonValue, label: string): SceneRec {
  const s = sc as unknown as SceneRec;
  assert.equal(s.kind, "scene", label);
  assert.ok(typeof s.background === "string", label);
  assert.ok(Array.isArray(s.elements), label);
  assert.ok(s.elements.length <= 500, `${label}: ${s.elements.length} elements exceeds 500`);
  for (const el of s.elements) {
    for (const f of CANONICAL_FIELDS) assert.ok(f in el, `${label}: element missing field ${f}`);
  }
  return s;
}

const tri = [{ x: 10, y: 10 }, { x: 130, y: 18 }, { x: 60, y: 110 }];
const quad = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }];

const mkEl = (fields: Record<string, unknown>) => ({
  shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0,
  width: 0, height: 0, strokeWidth: 1.5, size: 14, opacity: 1,
  fill: "none", stroke: "none", content: "", transform: "", points: [],
  ...fields,
});

test("baby.graphics ink: hatch and stipple are deterministic, seeded, and shape-valid", () => {
  const h1 = call("gfx.ink_hatch", [tri, 0.7, 30, 5, 1.2, 42]);
  const h2 = call("gfx.ink_hatch", [tri, 0.7, 30, 5, 1.2, 42]);
  const h3 = call("gfx.ink_hatch", [tri, 0.7, 30, 5, 1.2, 43]);
  assertSceneShape(h1, "ink_hatch");
  assert.deepEqual(h1, h2);
  assert.notDeepEqual(h1, h3, "different seeds must diverge");
  const hi = (h1 as unknown as SceneRec).elements;
  assert.ok(hi.length > 0, "hatching must produce lines");

  const s1 = call("gfx.ink_stipple", [tri, 0.6, 3, 7]);
  const s2 = call("gfx.ink_stipple", [tri, 0.6, 3, 7]);
  assertSceneShape(s1, "ink_stipple");
  assert.deepEqual(s1, s2);
  assert.notDeepEqual(s1, call("gfx.ink_stipple", [tri, 0.6, 3, 8]));

  // refusal paths
  assert.doesNotThrow(() => call("gfx.ink_hatch", [tri, 2, 30, 5, 1.2, 42])); // out-of-range tone is clamped, not refused
  assert.throws(() => call("gfx.ink_hatch", [tri, 0.5, 30, 0, 1.2, 42]), DataBoundaryError);
  assert.throws(() => call("gfx.ink_hatch", [[{ x: 0, y: 0 }], 0.5, 30, 5, 1.2, 42]), DataBoundaryError); // < 3 points
  assert.throws(() => call("gfx.ink_stipple", [tri, 0.5, -3, 7]), DataBoundaryError);
});

test("baby.graphics press: woodcut bands and riso misregistration are deterministic and shape-valid", () => {
  const w1 = call("gfx.press_woodcut", [tri, 0.6, 8, 20, 1.5, 31]);
  assertSceneShape(w1, "press_woodcut");
  assert.deepEqual(w1, call("gfx.press_woodcut", [tri, 0.6, 8, 20, 1.5, 31]));

  const plateA = call("gfx.ink_stipple", [quad, 0.4, 5, 5]);
  const plateB = call("gfx.ink_stipple", [quad, 0.35, 5, 6]);
  const r1 = call("gfx.press_riso", [[{ scene: plateA, hex: "#1c3f6e" }, { scene: plateB, hex: "#c23a22" }], 4, 0.5, 9]);
  const r2 = call("gfx.press_riso", [[{ scene: plateA, hex: "#1c3f6e" }, { scene: plateB, hex: "#c23a22" }], 4, 0.5, 9]);
  const rs = assertSceneShape(r1, "press_riso");
  assert.deepEqual(r1, r2);
  // all ink carries its plate colour
  for (const el of rs.elements) {
    if (el.fill !== "none") assert.ok(["#1c3f6e", "#c23a22", "#000000"].includes(el.fill as string));
    if (el.stroke !== "none") assert.ok(["#1c3f6e", "#c23a22"].includes(el.stroke as string));
  }
  assert.throws(() => call("gfx.press_woodcut", [tri, 0.5, 1, 20, 1.5, 31]), DataBoundaryError); // bands < 2
  assert.throws(() => call("gfx.press_riso", [[{ scene: plateA, hex: "#1c3f6e" }], 4, 0.5, 9]), DataBoundaryError); // < 2 plates
});

test("baby.graphics vector: L-system growth and editorial grid are deterministic and shape-valid", () => {
  const l1 = call("gfx.vector_lsystem", ["F", [{ from: "F", to: "F[+F]F[-F]F" }], 3, 25, 8, 12]);
  assertSceneShape(l1, "vector_lsystem");
  assert.deepEqual(l1, call("gfx.vector_lsystem", ["F", [{ from: "F", to: "F[+F]F[-F]F" }], 3, 25, 8, 12]));
  assert.notDeepEqual(l1, call("gfx.vector_lsystem", ["F", [{ from: "F", to: "F[+F]F[-F]F" }], 3, 25, 8, 13]));
  assert.ok((l1 as unknown as SceneRec).elements.length > 5, "a 3-iteration plant must branch");

  const e1 = call("gfx.vector_editorial", [640, 480, 3, 40, "The Quiet Grid", "#c23a22", "#191410", "#f6f1e7", 17]);
  const es = assertSceneShape(e1, "vector_editorial");
  assert.deepEqual(e1, call("gfx.vector_editorial", [640, 480, 3, 40, "The Quiet Grid", "#c23a22", "#191410", "#f6f1e7", 17]));
  // hierarchy: headline text exists
  assert.ok(es.elements.some((el) => el.shape === "text" && el.content === "The Quiet Grid"));
  assert.throws(() => call("gfx.vector_lsystem", ["F", [{ from: "FF", to: "F" }], 3, 25, 8, 12]), DataBoundaryError);
  assert.throws(() => call("gfx.vector_editorial", [640, 480, 3, 400, "T", "#c23a22", "#191410", "#f6f1e7", 17]), DataBoundaryError);
});

test("baby.graphics geometry: bauhaus tension and wallpaper p4m/p6m are deterministic and shape-valid", () => {
  const b1 = call("gfx.geometry_bauhaus", [400, 300, ["#c23a22", "#1c3f6e", "#e8b83a"], 0.6, 21]);
  assertSceneShape(b1, "geometry_bauhaus");
  assert.deepEqual(b1, call("gfx.geometry_bauhaus", [400, 300, ["#c23a22", "#1c3f6e", "#e8b83a"], 0.6, 21]));
  assert.notDeepEqual(b1, call("gfx.geometry_bauhaus", [400, 300, ["#c23a22", "#1c3f6e", "#e8b83a"], 0.6, 22]));

  for (const lattice of ["p4m", "p6m"]) {
    const w1 = call("gfx.geometry_wallpaper", [[{ x: 20, y: 0 }, { x: 34, y: 24 }, { x: 6, y: 24 }], lattice, 60, 3, "#c23a22", 11]);
    assertSceneShape(w1, `geometry_wallpaper/${lattice}`);
    assert.deepEqual(w1, call("gfx.geometry_wallpaper", [[{ x: 20, y: 0 }, { x: 34, y: 24 }, { x: 6, y: 24 }], lattice, 60, 3, "#c23a22", 11]));
  }
  assert.throws(() => call("gfx.geometry_wallpaper", [[{ x: 20, y: 0 }, { x: 34, y: 24 }, { x: 6, y: 24 }], "p3", 60, 3, "#c23a22", 11]), DataBoundaryError);
  assert.throws(() => call("gfx.geometry_bauhaus", [400, 300, ["#c23a22"], 0.6, 21]), DataBoundaryError); // palette < 2
});

test("baby.graphics svg: deterministic byte-identical export, escaping, and editability markers", () => {
  const sc = call("gfx.vector_editorial", [640, 480, 3, 40, "A&B <tag>", "#c23a22", "#191410", "#f6f1e7", 17]);
  const svg1 = call("gfx.scene_svg", [sc, 640, 480]) as string;
  const svg2 = call("gfx.scene_svg", [sc, 640, 480]) as string;
  assert.equal(svg1, svg2, "identical scenes must export byte-identically");
  assert.ok(svg1.startsWith("<svg xmlns=\"http://www.w3.org/2000/svg\""));
  assert.ok(svg1.includes("data-el=\"0\""));
  assert.ok(svg1.includes("A&amp;B &lt;tag&gt;"), "text content must be XML-escaped");
  assert.ok(svg1.trimEnd().endsWith("</svg>"));

  // layered art keeps named groups
  const plateA = call("gfx.ink_stipple", [quad, 0.4, 5, 5]);
  const plateB = call("gfx.ink_stipple", [quad, 0.35, 5, 6]);
  const art: SimonValue = {
    kind: "art", width: 200, height: 160, background: "#f4efe4",
    layers: [
      { name: "plate-blue", scene: plateA },
      { name: "plate-red", scene: plateB },
    ],
  } as unknown as SimonValue;
  const asvg = call("gfx.art_svg", [art]) as string;
  assert.ok(asvg.includes("data-layer=\"plate-blue\""));
  assert.ok(asvg.includes("data-layer=\"plate-red\""));
  assert.equal(asvg, call("gfx.art_svg", [art]), "art export must be deterministic");
  // layers are transparent groups: exactly one background rect (the art owns it)
  assert.equal((asvg.match(/data-background/g) ?? []).length, 1, "layer groups must not repaint the background");
});

test("baby.graphics eyes: analysis reports labelled metrics, never a single score", () => {
  const sc = call("gfx.geometry_bauhaus", [400, 300, ["#c23a22", "#1c3f6e", "#e8b83a"], 0.6, 21]);
  const rep = call("gfx.analyse_scene", [sc, "bauhaus-test"]) as unknown as {
    subjectId: string; framework: string; kind: string;
    metrics: ReadonlyArray<{ name: string; value: number; unit: string; precision: string }>;
    descriptors: string[]; warnings: string[]; uncertainty: string[];
  };
  assert.equal(rep.subjectId, "bauhaus-test");
  assert.equal(rep.framework, "graphics");
  const names = rep.metrics.map((m) => m.name);
  for (const expected of ["elementCount", "bboxWidth", "uniqueColours", "contrastMin", "negativeSpace", "symmetryScore", "focalQuadrant", "overlapPairs"]) {
    assert.ok(names.includes(expected), `metric ${expected} missing`);
  }
  assert.ok(rep.uncertainty.length > 0, "uncertainty must be explicit");
  const sym = rep.metrics.find((m) => m.name === "symmetryScore")!;
  assert.ok(sym.value >= -0.001 && sym.value <= 1.001);
  // weighted symmetry: one dominant off-centre mass must NOT read near-symmetric
  const lopsided = {
    kind: "scene", background: "#ffffff",
    elements: [
      mkEl({ shape: "rect", x: 0, y: 0, width: 300, height: 300, fill: "#123456" }),
      mkEl({ shape: "rect", x: 900, y: 400, width: 30, height: 30, fill: "#654321" }),
    ],
  } as unknown as SimonValue;
  const lopRep = call("gfx.analyse_scene", [lopsided, "lopsided"]) as unknown as { metrics: Array<{ name: string; value: number }> };
  const lopSym = lopRep.metrics.find((m) => m.name === "symmetryScore")!.value;
  assert.ok(lopSym < 0.5, `dominant off-centre mass must read asymmetric, got ${lopSym}`);
  const neg = rep.metrics.find((m) => m.name === "negativeSpace")!;
  assert.ok(neg.value >= -0.001 && neg.value <= 1.001);
  // there is deliberately NO aggregate quality score
  assert.ok(!names.includes("quality") && !names.includes("score"));

  // overlapping elements must not inflate coverage (grid metric; sleeve regression)\n  const dup = {\n    kind: "scene", background: "#ffffff",\n    elements: Array.from({ length: 50 }, () => mkEl({ shape: "rect", x: 0, y: 0, width: 50, height: 100, fill: "#123456" })),\n  } as unknown as SimonValue;\n  const dupRep = call("gfx.analyse_scene", [dup, "dup"]) as unknown as { metrics: Array<{ name: string; value: number }> };\n  const dupNeg = dupRep.metrics.find((m) => m.name === "negativeSpace")!.value;\n  assert.ok(dupNeg > 0.4 && dupNeg < 0.6, `half-covered canvas should read ~0.5 negative space, got ${dupNeg}`);\n\n  // empty scene is analysed safely
  const empty: SimonValue = { kind: "scene", background: "#ffffff", elements: [] } as unknown as SimonValue;
  const rep2 = call("gfx.analyse_scene", [empty, "empty"]) as unknown as { descriptors: string[] };
  assert.ok(rep2.descriptors.includes("empty-scene"));
});

test("baby.graphics eyes: text obstruction metrics catch collisions (quiet-machine regression)", () => {
  const mkEl = (fields: Record<string, unknown>) => ({
    shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0,
    width: 0, height: 0, strokeWidth: 1.5, size: 14, opacity: 1,
    fill: "none", stroke: "none", content: "", transform: "", points: [],
    ...fields,
  });
  // footer text sitting on body-copy rules (the quiet-machine collision)
  const scene = {
    kind: "scene", background: "#ffffff",
    elements: [
      mkEl({ shape: "text", x: 20, y: 200, size: 17, content: "footer caption" }),
      mkEl({ shape: "line", x1: 10, y1: 196, x2: 300, y2: 196, strokeWidth: 2 }),
      mkEl({ shape: "text", x: 20, y: 40, size: 30, content: "title" }),
      mkEl({ shape: "text", x: 22, y: 44, size: 30, content: "title2" }),
    ],
  } as unknown as SimonValue;
  const rep = call("gfx.analyse_scene", [scene, "collision"]) as unknown as {
    metrics: Array<{ name: string; value: number }>;
    warnings: string[];
  };
  const obstructions = rep.metrics.find((m) => m.name === "textObstructions")!.value;
  const textPairs = rep.metrics.find((m) => m.name === "textOverlapPairs")!.value;
  assert.ok(obstructions >= 1, `text crossed by rules must be flagged, got ${obstructions}`);
  assert.ok(textPairs >= 1, `colliding text pair must be flagged, got ${textPairs}`);
  assert.ok(rep.warnings.some((w) => w.includes("legibility")));
  assert.ok(rep.warnings.some((w) => w.includes("collide")));
  // clean text reports zero
  const clean = { kind: "scene", background: "#ffffff", elements: [
    mkEl({ shape: "text", x: 20, y: 40, size: 30, content: "title" }),
    mkEl({ shape: "text", x: 20, y: 200, size: 17, content: "footer" }),
  ] } as unknown as SimonValue;
  const rep2 = call("gfx.analyse_scene", [clean, "clean"]) as unknown as { metrics: Array<{ name: string; value: number }> };
  assert.equal(rep2.metrics.find((m) => m.name === "textObstructions")!.value, 0);
  assert.equal(rep2.metrics.find((m) => m.name === "textOverlapPairs")!.value, 0);
});

test("baby.graphics eyes: clipped_indices detects silent canvas crops (demo regression)", () => {
  const mkEl = (fields: Record<string, unknown>) => ({
    shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0,
    width: 0, height: 0, strokeWidth: 1.5, size: 14, opacity: 1,
    fill: "none", stroke: "none", content: "", transform: "", points: [],
    ...fields,
  });
  // the Harmonic Engraving demo clipped its hex motif at the canvas corner;
  // this detector is the Artificial Eyes response (commission: overlaps AND clipping)
  const scene = {
    kind: "scene", background: "#ffffff",
    elements: [
      mkEl({ shape: "rect", x: 10, y: 10, width: 20, height: 20, fill: "#123456" }), // inside
      mkEl({ shape: "circle", cx: -8, cy: 30, r: 10, fill: "#654321" }),             // pokes out left
      mkEl({ shape: "rect", x: 80, y: 80, width: 40, height: 40, fill: "#abcdef" }), // pokes out bottom-right
      mkEl({ shape: "line", x1: 0, y1: 0, x2: 100, y2: 100, stroke: "#000000" }),   // fits exactly: touching edges is NOT clipping
    ],
  } as unknown as SimonValue;
  const clipped = call("gfx.clipped_indices", [scene, 100, 100]) as number[];
  assert.deepEqual(clipped, [1, 2]);
  // off-canvas at the origin side stays clipped at any canvas size
  assert.deepEqual(call("gfx.clipped_indices", [scene, 1000, 1000]), [1]);
  // a fully in-bounds scene reports empty
  const inner = {
    kind: "scene", background: "#ffffff",
    elements: [mkEl({ shape: "rect", x: 10, y: 10, width: 20, height: 20, fill: "#123456" })],
  } as unknown as SimonValue;
  assert.deepEqual(call("gfx.clipped_indices", [inner, 100, 100]), []);
  // determinism + refusals
  assert.deepEqual(call("gfx.clipped_indices", [scene, 100, 100]), clipped);
  assert.throws(() => call("gfx.clipped_indices", [scene, 0, 100]), DataBoundaryError);
  assert.throws(() => call("gfx.clipped_indices", [scene, 100, -5]), DataBoundaryError);
});
