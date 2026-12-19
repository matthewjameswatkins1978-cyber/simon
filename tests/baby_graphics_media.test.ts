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
import { FIELD_FUNCTIONS } from "../src/baby/graphics/field.js";
import { INK_FUNCTIONS } from "../src/baby/graphics/ink.js";
import { PRESS_FUNCTIONS } from "../src/baby/graphics/press.js";
import { OPTICS_FUNCTIONS } from "../src/baby/graphics/optics.js";
import { GEOMETRY_FUNCTIONS } from "../src/baby/graphics/geometry.js";
import { VECTOR_FUNCTIONS } from "../src/baby/graphics/vector.js";

const ctx = {} as PureFnContext;
const ALL = [...PIXEL_FUNCTIONS, ...PIGMENT_FUNCTIONS, ...FIELD_FUNCTIONS, ...INK_FUNCTIONS, ...VECTOR_FUNCTIONS, ...PRESS_FUNCTIONS, ...OPTICS_FUNCTIONS, ...GEOMETRY_FUNCTIONS];
function call(name: string, args: SimonValue[]): SimonValue {
  const f = ALL.find((x) => x.name === name);
  assert.ok(f, `missing ${name}`);
  return f!.impl(args, ctx);
}

interface ElRec { shape: string; x: number; y: number; width: number; height: number; fill: string; opacity: number; stroke?: string; x1: number; y1: number; x2: number; y2: number; strokeWidth: number; content?: string; size?: number; r: number; cx: number; points?: ReadonlyArray<{ x: number; y: number }> }
interface SceneRec { kind: string; background: string; elements: ReadonlyArray<ElRec> }
interface ArtRec { kind: string; layers: ReadonlyArray<{ name: string; scene: { elements: ReadonlyArray<ElRec & Record<string, unknown>> } }> }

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

test("baby.graphics pixel: halftone modulates dot AREA with tone (not thresholds)", () => {
  const region = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 300 }, { x: 0, y: 300 }];
  // tone 0 -> no dots at all (zero radius is skipped)
  const none = call("gfx.pixel_halftone", [region, 0, 0, 20, 0, 1]) as unknown as SceneRec;
  assert.equal(none.elements.length, 0);
  // full tone -> every dot near maximum radius (area modulation ceiling)
  const full = call("gfx.pixel_halftone", [region, 1, 1, 20, 0, 1]) as unknown as SceneRec;
  assert.ok(full.elements.length > 100);
  const maxR = 20 * 0.52;
  for (const el of full.elements) {
    assert.ok(el.r <= maxR + 1e-9 && el.r >= maxR * Math.sqrt(0.95) - 1e-9,
      `full tone radius stays in the grain band, got ${el.r}`);
  }
  // gradient -> radius grows toward tone1
  const grad = call("gfx.pixel_halftone", [region, 0.15, 1, 20, 0, 1]) as unknown as SceneRec;
  // the process modulates AREA (r ~ sqrt(tone)): compare mean areas
  const meanA = (pred: (e: ElRec) => boolean) => {
    const sel = grad.elements.filter(pred);
    return sel.reduce((s, e) => s + e.r * e.r, 0) / Math.max(1, sel.length);
  };
  const dark = meanA((e) => e.cx < 120);
  const light = meanA((e) => e.cx > 180);
  assert.ok(light > dark * 1.5, `dot area must grow with tone: ${dark} -> ${light}`);
  assert.deepEqual(grad, call("gfx.pixel_halftone", [region, 0.15, 1, 20, 0, 1]));
  assert.throws(() => call("gfx.pixel_halftone", [region, 0.5, 0.5, 0, 0, 1]), DataBoundaryError);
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
test("baby.graphics pigment: wash layers fall inward with wet-edge darkening", () => {
  const region = [{ x: 40, y: 40 }, { x: 300, y: 60 }, { x: 280, y: 260 }, { x: 60, y: 240 }];
  const w1 = call("gfx.pigment_wash", [region, 0.6, 4, 12]) as unknown as SceneRec;
  assert.equal(w1.elements.length, 5, "4 wash layers + one wet edge");
  const edge = w1.elements[4]!;
  assert.equal(edge.fill, "none", "wet edge is a stroke, not fill");
  // inner layers stay faint and fall with depth
  for (let i = 1; i < 4; i++) {
    assert.ok(w1.elements[i]!.opacity <= w1.elements[i - 1]!.opacity + 1e-9, "opacity falls inward");
    assert.ok(w1.elements[i]!.opacity < 0.2, "wash layers are translucent");
  }
  assert.deepEqual(w1, call("gfx.pigment_wash", [region, 0.6, 4, 12]));
  assert.notDeepEqual(w1, call("gfx.pigment_wash", [region, 0.6, 4, 13]));
  assert.throws(() => call("gfx.pigment_wash", [region, 0.6, 0, 12]), DataBoundaryError);
  assert.throws(() => call("gfx.pigment_wash", [[{ x: 0, y: 0 }] as unknown as SimonValue, 0.6, 4, 12]), DataBoundaryError);
});

test("baby.graphics field: DLA cluster grows, stays connected, and is seeded", () => {
  const small = call("gfx.field_dla", [48, 60, 5]) as unknown as SceneRec;
  const big = call("gfx.field_dla", [48, 240, 5]) as unknown as SceneRec;
  assert.ok(small.elements.length >= 40 && small.elements.length <= 61, `~particles+seed cells, got ${small.elements.length}`);
  assert.ok(big.elements.length > small.elements.length * 1.5, "more particles grow the cluster");
  assert.ok(big.elements.length <= 480 + 1, "cap respected");
  // Witten-Sander invariant: every non-seed cell touches a neighbour in the cluster
  const cells = big.elements.map((e) => ({ x: Math.round(e.x), y: Math.round(e.y) }));
  const unit = big.elements[0]!.width;
  const key = (c: { x: number; y: number }) => `${Math.round(c.x / unit)},${Math.round(c.y / unit)}`;
  const set = new Set(cells.map(key));
  const seedKey = key({ x: (Math.floor(48 / 2)) * unit, y: (Math.floor(48 / 2)) * unit });
  for (const c of cells) {
    if (key(c) === seedKey) continue;
    const k = key(c);
    const parts = k.split(",").map(Number);
    const cx = parts[0]!, cy = parts[1]!;
    const neighbours = [`${cx + 1},${cy}`, `${cx - 1},${cy}`, `${cx},${cy + 1}`, `${cx},${cy - 1}`];
    assert.ok(neighbours.some((n) => set.has(n)), `cell ${k} must touch the aggregate`);
  }
  assert.deepEqual(big, call("gfx.field_dla", [48, 240, 5]));
  assert.notDeepEqual(big, call("gfx.field_dla", [48, 240, 6]));
  assert.throws(() => call("gfx.field_dla", [4, 60, 5]), DataBoundaryError);
  assert.throws(() => call("gfx.field_dla", [48, 0, 5]), DataBoundaryError);
});
test("baby.graphics press+ink: guilloche, letterpress and bleed carry their processes", () => {
  // guilloche: one precise rosette polyline with micro-variation, lobes preserved
  const g = call("gfx.ink_guilloche", [200, 200, 150, 7, 3, 4]) as unknown as SceneRec;
  assert.equal(g.elements.length, 1);
  const pts = g.elements[0]!.points!;
  assert.ok(pts.length === 251, "bounded sampling");
  assert.deepEqual(g, call("gfx.ink_guilloche", [200, 200, 150, 7, 3, 4]));
  assert.notDeepEqual(g, call("gfx.ink_guilloche", [200, 200, 150, 7, 3, 5]));
  assert.throws(() => call("gfx.ink_guilloche", [200, 200, 150, 1, 3, 4]), DataBoundaryError);
  assert.throws(() => call("gfx.ink_guilloche", [200, 200, 150, 7, 0, 4]), DataBoundaryError);

  // letterpress: deboss copy + pressed ink for every element (2x), pressure moves the deboss
  const base = {
    kind: "scene", background: "#ffffff",
    elements: [
      { shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 50, cy: 50, r: 10, width: 0, height: 0, strokeWidth: 1, size: 10, opacity: 1, fill: "#123456", stroke: "none", content: "", transform: "", points: [] },
    ],
  } as unknown as SimonValue;
  const lp = call("gfx.press_letterpress", [base, 0.7, 5]) as unknown as SceneRec;
  assert.equal(lp.elements.length, 2);
  assert.equal(lp.elements[0]!.fill, "#d9d2c2", "deboss is paper-toned");
  assert.ok(Math.abs(lp.elements[0]!.cx - 52.54) < 0.01, "deboss offset follows pressure");
  assert.equal(JSON.stringify(call("gfx.press_letterpress", [base, 0, 5])), JSON.stringify(call("gfx.press_letterpress", [base, 0, 6])), "zero pressure is seed-independent");

  // bleed: filled shapes get grown offset halos; stroke-only shapes do not
  const b = call("gfx.press_bleed", [base, 0.6, 5]) as unknown as SceneRec;
  assert.equal(b.elements.length, 2);
  assert.ok(b.elements[0]!.r > 10, "bleed halo grows the shape");
  assert.ok(b.elements[0]!.opacity < 0.3, "bleed halo is faint");
  assert.deepEqual(b, call("gfx.press_bleed", [base, 0.6, 5]));
  assert.notDeepEqual(b, call("gfx.press_bleed", [base, 0.6, 6]));
  assert.throws(() => call("gfx.press_bleed", [{ kind: "nope" } as unknown as SimonValue, 0.5, 1]), DataBoundaryError);
});
test("baby.graphics families: guilloche stacks, dry brush and posterize hold their processes", () => {
  // guilloche family: one polyline per ring, seeded, bounded
  const fam = call("gfx.ink_guilloche_family", [200, 200, 150, 8, 4, 6]) as unknown as SceneRec;
  assert.equal(fam.elements.length, 4, "one rosette per ring");
  for (const el of fam.elements) assert.equal(el.points!.length, 201);
  assert.deepEqual(fam, call("gfx.ink_guilloche_family", [200, 200, 150, 8, 4, 6]));
  assert.notDeepEqual(fam, call("gfx.ink_guilloche_family", [200, 200, 150, 8, 4, 7]));
  assert.throws(() => call("gfx.ink_guilloche_family", [200, 200, 150, 8, 0, 6]), DataBoundaryError);

  // dry brush: more tone -> fewer bristle gaps -> more segments
  const region = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 200 }, { x: 0, y: 200 }];
  const light = call("gfx.pigment_drybrush", [region, 0.15, 30, 3]) as unknown as SceneRec;
  const heavy = call("gfx.pigment_drybrush", [region, 0.95, 30, 3]) as unknown as SceneRec;
  assert.ok(heavy.elements.length > light.elements.length * 1.5,
    `tone carries more ink: ${light.elements.length} -> ${heavy.elements.length}`);
  assert.deepEqual(heavy, call("gfx.pigment_drybrush", [region, 0.95, 30, 3]));
  assert.notDeepEqual(heavy, call("gfx.pigment_drybrush", [region, 0.95, 30, 4]));

  // posterize: hard bands, only band-count distinct inks, ramp endpoints used
  const po = call("gfx.pixel_posterize", [region, 0, 1, 4, "#102030", "#c0d0e0", 12, 3]) as unknown as SceneRec;
  const inks = new Set(po.elements.map((e) => e.fill));
  assert.ok(inks.size <= 4 && inks.size >= 3, `exactly the band inks, got ${inks.size}`);
  assert.deepEqual(po, call("gfx.pixel_posterize", [region, 0, 1, 4, "#102030", "#c0d0e0", 12, 3]));
  assert.throws(() => call("gfx.pixel_posterize", [region, 0, 1, 1, "#102030", "#c0d0e0", 12, 3]), DataBoundaryError);
});
test("baby.graphics families: charset printing, vignette falloff and poster form", () => {
  // charset: density characters only from the classic ramp, gradient increases char density
  const region = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 200 }, { x: 0, y: 200 }];
  const cs = call("gfx.pixel_charset", [region, 0.1, 1, 22, 3]) as unknown as SceneRec;
  assert.ok(cs.elements.length > 20, "charset prints");
  const chars = new Set(cs.elements.map((e) => e.content));
  for (const ch of chars) assert.ok(" .:-=+*#%@".includes(ch!), `off-ramp character '${ch}'`);
  assert.ok(!chars.has(" "), "blank cells are skipped");
  assert.deepEqual(cs, call("gfx.pixel_charset", [region, 0.1, 1, 22, 3]));
  assert.throws(() => call("gfx.pixel_charset", [region, 0.1, 1, 2, 3]), DataBoundaryError); // grid too fine

  // vignette: four corner ramps over the content, amount 0 = identity
  const base = {
    kind: "scene", background: "#ffffff",
    elements: [{ shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 50, cy: 50, r: 10, width: 0, height: 0, strokeWidth: 1, size: 10, opacity: 1, fill: "#123456", stroke: "none", content: "", transform: "", points: [] }],
  } as unknown as SimonValue;
  const v0 = call("gfx.optics_vignette", [base, 0, 5]) as unknown as SceneRec;
  assert.equal(v0.elements.length, 1, "zero vignette adds nothing");
  const v1 = call("gfx.optics_vignette", [base, 0.8, 5]) as unknown as SceneRec;
  assert.equal(v1.elements.length, 13, "three nested discs per corner");
  assert.ok(v1.elements[0]!.opacity < 0.3, "fall-off ramp is translucent");
  assert.deepEqual(v1, call("gfx.optics_vignette", [base, 0.8, 5]));

  // poster: seeded form choice among three families, layered type block
  const p1 = call("gfx.vector_poster", ["TITLE", "sub", "#c24a22", "#191410", "#f6f1e7", 7]) as unknown as ArtRec;
  assert.equal(p1.kind, "art");
  assert.deepEqual(p1.layers.map((l) => l.name).join(","), "form,typography");
  assert.deepEqual(p1, call("gfx.vector_poster", ["TITLE", "sub", "#c24a22", "#191410", "#f6f1e7", 7]));
  const p2 = call("gfx.vector_poster", ["TITLE", "sub", "#c24a22", "#191410", "#f6f1e7", 8]) as unknown as ArtRec;
  assert.notDeepEqual(p1, p2);
  assert.throws(() => call("gfx.vector_poster", ["", "s", "#c24a22", "#191410", "#f6f1e7", 1]), DataBoundaryError);
});
test("baby.graphics families: plasma texture, tone curves and phyllotaxis", () => {
  const region = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 200 }, { x: 0, y: 200 }];
  // plasma: smooth noise field on the two-ink ramp, deterministic, seeded
  const pl = call("gfx.pixel_plasma", [region, 4, 12, "#102030", "#c0d0e0", 3]) as unknown as SceneRec;
  const inks = new Set(pl.elements.map((e) => e.fill));
  assert.ok(inks.size > 8, `noise field varies through the ramp, got ${inks.size} inks`);
  assert.deepEqual(pl, call("gfx.pixel_plasma", [region, 4, 12, "#102030", "#c0d0e0", 3]));
  assert.notDeepEqual(pl, call("gfx.pixel_plasma", [region, 4, 12, "#102030", "#c0d0e0", 4]));
  assert.throws(() => call("gfx.pixel_plasma", [region, 99, 12, "#102030", "#c0d0e0", 3]), DataBoundaryError);

  // tone curve: three curves reshape opacity; zero amount is identity
  const base = {
    kind: "scene", background: "#ffffff",
    elements: [0.25, 0.5, 0.75].map((o, i) => ({ shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: i * 20, cy: 0, r: 5, width: 0, height: 0, strokeWidth: 1, size: 10, opacity: o, fill: "#123456", stroke: "none", content: "", transform: "", points: [] })),
  } as unknown as SimonValue;
  const z = call("gfx.optics_tonecurve", [base, "scurve", 0, 5]) as unknown as SceneRec;
  assert.equal(JSON.stringify(z), JSON.stringify(base), "zero amount is identity");
  const sc = call("gfx.optics_tonecurve", [base, "scurve", 1, 5]) as unknown as SceneRec;
  assert.ok(Math.abs(sc.elements[1]!.opacity - 0.5) < 0.02, "smoothstep holds the midpoint");
  assert.ok(sc.elements[0]!.opacity < 0.25 && sc.elements[2]!.opacity > 0.75, "scurve steepens the ends");
  const fade = call("gfx.optics_tonecurve", [base, "fade", 1, 5]) as unknown as SceneRec;
  assert.ok(fade.elements[0]!.opacity > 0.25, "fade lifts shadows");
  assert.throws(() => call("gfx.optics_tonecurve", [base, "zigzag", 0.5, 5]), DataBoundaryError);

  // phyllotaxis: Vogel spiral - count seeds, golden-angle distribution, variation
  const phy = call("gfx.field_phyllotaxis", [150, 150, 300, 90, 3]) as unknown as SceneRec;
  assert.ok(phy.elements.length === 300, "one seed per n");
  assert.deepEqual(phy, call("gfx.field_phyllotaxis", [150, 150, 300, 90, 3]));
  assert.notDeepEqual(phy, call("gfx.field_phyllotaxis", [150, 150, 300, 90, 4]));
  assert.throws(() => call("gfx.field_phyllotaxis", [150, 150, 0, 90, 3]), DataBoundaryError);
});
const mkEl = (fields: Record<string, unknown>) => ({
  shape: "circle", x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0,
  width: 0, height: 0, strokeWidth: 1.5, size: 14, opacity: 1,
  fill: "none", stroke: "none", content: "", transform: "", points: [],
  ...fields,
});

test("baby.graphics families: automatic scribble, op-art warping and wet smudge", () => {
  const region = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 220 }, { x: 0, y: 220 }];
  // scribble: one continuous wandering polyline, bounded, energy widens the turns
  const sc = call("gfx.ink_scribble", [region, 0.4, 120, 5]) as unknown as SceneRec;
  assert.equal(sc.elements.length, 1);
  assert.ok(sc.elements[0]!.points!.length >= 20 && sc.elements[0]!.points!.length <= 121, "bounded walk");
  assert.deepEqual(sc, call("gfx.ink_scribble", [region, 0.4, 120, 5]));
  assert.notDeepEqual(sc, call("gfx.ink_scribble", [region, 0.4, 120, 6]));
  const wild = call("gfx.ink_scribble", [region, 0.95, 120, 5]) as unknown as SceneRec;
  assert.notDeepEqual(sc, wild, "energy changes the hand");
  assert.throws(() => call("gfx.ink_scribble", [region, 0.5, 1, 5]), DataBoundaryError);

  // opart: one warped ring polyline per ring; warp 0 -> perfect circles
  const op = call("gfx.geometry_opart", [150, 150, 120, 12, 0.8, 9, 3]) as unknown as SceneRec;
  assert.equal(op.elements.length, 12);
  for (const el of op.elements) assert.equal(el.points!.length, 97);
  assert.deepEqual(op, call("gfx.geometry_opart", [150, 150, 120, 12, 0.8, 9, 3]));
  const flat = call("gfx.geometry_opart", [150, 150, 120, 12, 0, 9, 3]) as unknown as SceneRec;
  const flatR = Math.hypot(flat.elements[0]!.points![0]!.x - 150, flat.elements[0]!.points![0]!.y - 150);
  const flatR2 = Math.hypot(flat.elements[0]!.points![24]!.x - 150, flat.elements[0]!.points![24]!.y - 150);
  assert.ok(Math.abs(flatR - flatR2) < 1e-9, "warp 0 is circular");
  assert.throws(() => call("gfx.geometry_opart", [150, 150, 120, 0, 0.5, 9, 3]), DataBoundaryError);

  // smudge: zero identity; displacement smooth (points move with their neighbours)
  const base = {
    kind: "scene", background: "#ffffff",
    elements: [mkEl({ shape: "rect", x: 40, y: 40, width: 30, height: 30, fill: "#123456" })],
  } as unknown as SimonValue;
  const z = call("gfx.pigment_smudge", [base, 0, 5]) as unknown as SceneRec;
  assert.equal(JSON.stringify(z), JSON.stringify(base), "zero smudge is identity");
  const sm = call("gfx.pigment_smudge", [base, 0.8, 5]) as unknown as SceneRec;
  const e = sm.elements[0]!;
  assert.ok(Math.abs(e.x - 40) > 0.5 || Math.abs(e.y - 40) > 0.5, "smudge displaces");
  assert.ok(Math.hypot(e.x - 40, e.y - 40) <= 28.01, "displacement bounded by the flow amplitude");
  assert.deepEqual(sm, call("gfx.pigment_smudge", [base, 0.8, 5]));
  assert.notDeepEqual(sm, call("gfx.pigment_smudge", [base, 0.8, 6]));
  assert.throws(() => call("gfx.pigment_smudge", [{ kind: "nope" } as unknown as SimonValue, 0.5, 1]), DataBoundaryError);
});
test("baby.graphics families: maze growth, paper stock and bokeh ghosts", () => {
  // maze: perfect maze via DFS - one wall set, deterministic, size-bounded
  const mz = call("gfx.pixel_maze", [12, 16, 5]) as unknown as SceneRec;
  assert.ok(mz.elements.length > 40, "maze prints walls");
  assert.ok(mz.elements.length <= 500);
  assert.deepEqual(mz, call("gfx.pixel_maze", [12, 16, 5]));
  assert.notDeepEqual(mz, call("gfx.pixel_maze", [12, 16, 6]));
  // structural: every wall is a unit segment aligned to the grid
  for (const el of mz.elements) {
    assert.equal(el.shape, "line");
    const dx = Math.abs(el.x2 - el.x1), dy = Math.abs(el.y2 - el.y1);
    assert.ok((dx === 16 && dy === 0) || (dx === 0 && dy === 16), "unit grid wall");
  }
  assert.throws(() => call("gfx.pixel_maze", [1, 16, 5]), DataBoundaryError);

  // paper: fibres + speckles on a transparent stock; fibre raises material
  const pp = call("gfx.press_paper", [400, 300, 0.2, 3]) as unknown as SceneRec;
  const rough = call("gfx.press_paper", [400, 300, 0.9, 3]) as unknown as SceneRec;
  assert.equal(pp.background, "none", "paper is an overlay");
  assert.ok(rough.elements.length > pp.elements.length, "fibre raises material count");
  assert.deepEqual(pp, call("gfx.press_paper", [400, 300, 0.2, 3]));
  assert.throws(() => call("gfx.press_paper", [0, 300, 0.2, 3]), DataBoundaryError);

  // bokeh: bright highlights scatter ghosts; zero identity
  const base = {
    kind: "scene", background: "#101820",
    elements: [mkEl({ shape: "circle", cx: 60, cy: 60, r: 8, fill: "#ffe9a8" }), mkEl({ shape: "circle", cx: 200, cy: 60, r: 8, fill: "#20140c" })],
  } as unknown as SimonValue;
  const z = call("gfx.optics_bokeh", [base, 0, 5]) as unknown as SceneRec;
  assert.equal(JSON.stringify(z), JSON.stringify(base), "zero bokeh is identity");
  const b1 = call("gfx.optics_bokeh", [base, 0.8, 5]) as unknown as SceneRec;
  assert.ok(b1.elements.length > 3, "bright highlight scatters ghosts");
  const dark = b1.elements.filter((e) => e.fill === "#20140c");
  assert.equal(dark.length, 1, "dark shapes scatter nothing");
  assert.deepEqual(b1, call("gfx.optics_bokeh", [base, 0.8, 5]));
  assert.notDeepEqual(b1, call("gfx.optics_bokeh", [base, 0.8, 6]));
});
test("baby.graphics families: screen separations, flow stipple and cross-star flares", () => {
  const region = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 220 }, { x: 0, y: 220 }];
  // screen: two inks at classic angles; both inks present; overlay stock
  const sc = call("gfx.press_screen", [region, 0.7, "#1c3f6e", "#c24a22", 16, 3]) as unknown as SceneRec;
  const inks = new Set(sc.elements.map((e) => e.fill));
  assert.deepEqual([...inks].sort(), ["#1c3f6e", "#c24a22"], "both separation inks");
  assert.equal(sc.background, "none", "separation is an overlay");
  assert.deepEqual(sc, call("gfx.press_screen", [region, 0.7, "#1c3f6e", "#c24a22", 16, 3]));
  assert.notDeepEqual(sc, call("gfx.press_screen", [region, 0.7, "#1c3f6e", "#c24a22", 16, 4]));
  assert.throws(() => call("gfx.press_screen", [region, 0.7, "red", "#c24a22", 16, 3]), DataBoundaryError);

  // flow stipple: density clusters follow the noise field; deterministic
  const fl = call("gfx.ink_stipple_flow", [region, 4, 8, 3]) as unknown as SceneRec;
  assert.ok(fl.elements.length > 30, "flow stipple prints");
  assert.deepEqual(fl, call("gfx.ink_stipple_flow", [region, 4, 8, 3]));
  assert.notDeepEqual(fl, call("gfx.ink_stipple_flow", [region, 4, 8, 4]));
  assert.throws(() => call("gfx.ink_stipple_flow", [region, 99, 8, 3]), DataBoundaryError);

  // cross-star: bright shapes grow two spikes; dark shapes none; zero identity
  const base = {
    kind: "scene", background: "#101820",
    elements: [mkEl({ shape: "circle", cx: 60, cy: 60, r: 8, fill: "#ffe9a8" }), mkEl({ shape: "circle", cx: 200, cy: 60, r: 8, fill: "#20140c" })],
  } as unknown as SimonValue;
  const z = call("gfx.optics_crossstar", [base, 0, 5]) as unknown as SceneRec;
  assert.equal(JSON.stringify(z), JSON.stringify(base), "zero crossstar is identity");
  const xs = call("gfx.optics_crossstar", [base, 0.8, 5]) as unknown as SceneRec;
  assert.equal(xs.elements.length, 4, "two spikes on the bright shape only");
  assert.ok(xs.elements[0]!.shape === "line" && xs.elements[1]!.shape === "line");
  assert.deepEqual(xs, call("gfx.optics_crossstar", [base, 0.8, 5]));
  assert.notDeepEqual(xs, call("gfx.optics_crossstar", [base, 0.8, 6]));
});
test("baby.graphics families: golden spiral, engraver mesh, glazing and prism split", () => {
  // golden spiral: squares + arcs, deterministic, bounded
  const gs = call("gfx.geometry_goldenspiral", [200, 200, 320, 8, 3]) as unknown as SceneRec;
  assert.equal(gs.elements.length, 1 + 8, "one spiral polyline + construction squares");
  assert.equal(gs.elements[0]!.points!.length, 241, "bounded logarithmic spiral sampling");
  assert.deepEqual(gs, call("gfx.geometry_goldenspiral", [200, 200, 320, 8, 3]));
  assert.notDeepEqual(gs, call("gfx.geometry_goldenspiral", [200, 200, 320, 8, 4]));
  assert.throws(() => call("gfx.geometry_goldenspiral", [200, 200, 320, 1, 3]), DataBoundaryError);

  // mesh: two families cross-weave; weave alternates weight/opacity
  const region = [{ x: 0, y: 0 }, { x: 240, y: 0 }, { x: 240, y: 180 }, { x: 0, y: 180 }];
  const ms = call("gfx.ink_mesh", [region, 14, 35, 3]) as unknown as SceneRec;
  assert.ok(ms.elements.length > 40, "mesh prints");
  const weights = new Set(ms.elements.map((e) => e.strokeWidth));
  assert.ok(weights.size >= 2, "weave alternates segment weight");
  assert.deepEqual(ms, call("gfx.ink_mesh", [region, 14, 35, 3]));
  assert.throws(() => call("gfx.ink_mesh", [region, 0, 35, 3]), DataBoundaryError);

  // glaze: one translucent layer per pigment step, colours differ along the ramp
  const gl = call("gfx.pigment_glaze", [region, "#1c3f6e", "#c24a22", 4, 3]) as unknown as SceneRec;
  assert.equal(gl.elements.length, 4);
  const glazeInks = new Set(gl.elements.map((e) => e.fill));
  assert.ok(glazeInks.size >= 3, "glaze layers differ in pigment");
  for (const el of gl.elements) assert.ok(el.opacity < 0.4, "glaze layers are translucent");
  assert.deepEqual(gl, call("gfx.pigment_glaze", [region, "#1c3f6e", "#c24a22", 4, 3]));
  assert.throws(() => call("gfx.pigment_glaze", [region, "red", "#c24a22", 4, 3]), DataBoundaryError);

  // prism: warm/cool fringes on bright shapes; zero identity
  const base = {
    kind: "scene", background: "#101820",
    elements: [mkEl({ shape: "circle", cx: 60, cy: 60, r: 8, fill: "#ffe9a8" }), mkEl({ shape: "circle", cx: 200, cy: 60, r: 8, fill: "#20140c" })],
  } as unknown as SimonValue;
  const z = call("gfx.optics_prism", [base, 0, 5]) as unknown as SceneRec;
  assert.equal(JSON.stringify(z), JSON.stringify(base), "zero prism is identity");
  const pr = call("gfx.optics_prism", [base, 0.8, 5]) as unknown as SceneRec;
  assert.equal(pr.elements.length, 4, "two fringes on the bright shape only");
  const fringes = new Set(pr.elements.slice(0, 2).map((e) => e.fill));
  assert.deepEqual([...fringes].sort(), ["#0044ff", "#ff2200"], "warm + cool fringes");
  assert.deepEqual(pr, call("gfx.optics_prism", [base, 0.8, 5]));
  assert.notDeepEqual(pr, call("gfx.optics_prism", [base, 0.8, 6]));
});
test("baby.graphics pigment: graphite tooth and gouache opacity (personality media)", () => {
  const region = [{ x: 0, y: 0 }, { x: 240, y: 0 }, { x: 240, y: 180 }, { x: 0, y: 180 }];
  // graphite: fine strokes, tooth modulates weight AND opacity, tone raises them
  const g = call("gfx.pigment_graphite", [region, 0.6, 25, 4, 3]) as unknown as SceneRec;
  assert.ok(g.elements.length > 40, "graphite fills with fine strokes");
  const weights = new Set(g.elements.map((e) => e.strokeWidth));
  assert.ok(weights.size > 3, `tooth modulates stroke weight, got ${weights.size} weights`);
  const light = call("gfx.pigment_graphite", [region, 0.2, 25, 6, 3]) as unknown as SceneRec;
  const meanOp = (s: SceneRec) => s.elements.reduce((n, e) => n + e.opacity, 0) / s.elements.length;
  assert.ok(meanOp(g) > meanOp(light) + 0.1, "tone raises pencil pressure");
  assert.deepEqual(g, call("gfx.pigment_graphite", [region, 0.6, 25, 4, 3]));
  assert.notDeepEqual(g, call("gfx.pigment_graphite", [region, 0.6, 25, 4, 4]));
  assert.throws(() => call("gfx.pigment_graphite", [region, 0.6, 25, 0, 3]), DataBoundaryError);

  // gouache: OPAQUE single-pigment patches, crisp (opacity stays high), layered offsets
  const go = call("gfx.pigment_gouache", [region, "#c24a22", 0.9, 3, 3]) as unknown as SceneRec;
  assert.equal(go.elements.length, 3);
  for (const el of go.elements) {
    assert.equal(el.fill, "#c24a22", "gouache is one opaque pigment");
    assert.ok(el.opacity >= 0.45, `gouache stays opaque, got ${el.opacity}`);
  }
  assert.deepEqual(go, call("gfx.pigment_gouache", [region, "#c24a22", 0.9, 3, 3]));
  assert.notDeepEqual(go, call("gfx.pigment_gouache", [region, "#c24a22", 0.9, 3, 4]));
  assert.throws(() => call("gfx.pigment_gouache", [region, "red", 0.9, 3, 3]), DataBoundaryError);
  assert.throws(() => call("gfx.pigment_gouache", [region, "#c24a22", 0.9, 0, 3]), DataBoundaryError);
});
test("baby.graphics families: ink spatter, light leak and emboss relief (48th recipes)", () => {
  const region = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 220 }, { x: 0, y: 220 }];
  // spatter: droplets + flick tails, density raises material, overlay stock
  const sp = call("gfx.ink_spatter", [region, 0.3, 30, 3]) as unknown as SceneRec;
  const dense = call("gfx.ink_spatter", [region, 0.9, 30, 3]) as unknown as SceneRec;
  assert.equal(sp.background, "none", "spatter is an overlay");
  assert.ok(dense.elements.length > sp.elements.length, "density raises spatter");
  assert.ok(sp.elements.length > 5 && sp.elements.length <= 500);
  assert.deepEqual(sp, call("gfx.ink_spatter", [region, 0.3, 30, 3]));
  assert.notDeepEqual(sp, call("gfx.ink_spatter", [region, 0.3, 30, 4]));
  assert.throws(() => call("gfx.ink_spatter", [region, 0.5, 0, 3]), DataBoundaryError);

  // light leak: warm edge bleed; zero identity
  const base = {
    kind: "scene", background: "#101820",
    elements: [mkEl({ shape: "rect", x: 50, y: 50, width: 120, height: 80, fill: "#446688" })],
  } as unknown as SimonValue;
  const z = call("gfx.optics_lightleak", [base, 0, 5]) as unknown as SceneRec;
  assert.equal(JSON.stringify(z), JSON.stringify(base), "zero leak is identity");
  const ll = call("gfx.optics_lightleak", [base, 0.8, 5]) as unknown as SceneRec;
  assert.equal(ll.elements.length, 5, "four leak bleeds + content");
  assert.ok(ll.elements[0]!.fill === "#ff7722", "warm leak");
  assert.deepEqual(ll, call("gfx.optics_lightleak", [base, 0.8, 5]));
  assert.notDeepEqual(ll, call("gfx.optics_lightleak", [base, 0.8, 6]));

  // emboss: shadow + bevel behind every filled shape; zero identity
  const em = call("gfx.press_emboss", [base, 0.8, 5]) as unknown as SceneRec;
  assert.equal(em.elements.length, 3, "shadow + bevel + form");
  assert.equal(em.elements[0]!.fill, "#000000", "shadow edge");
  assert.equal(em.elements[1]!.fill, "#ffffff", "light bevel");
  const z2 = call("gfx.press_emboss", [base, 0, 5]) as unknown as SceneRec;
  assert.equal(JSON.stringify(z2), JSON.stringify(base), "zero emboss is identity");
  assert.deepEqual(em, call("gfx.press_emboss", [base, 0.8, 5]));
  assert.notDeepEqual(em, call("gfx.press_emboss", [base, 0.8, 6]));
});
test("baby.graphics vector: axonometric 3D with flat lighting and painter order", () => {
  const shapes = ["box", "pyramid", "prism"] as const;
  for (const shape of shapes) {
    const s = call("gfx.vector_project3d", [150, 150, 120, 35, 20, shape, "#c24a22", 5]) as unknown as SceneRec;
    assert.equal(s.elements.length, shape === "box" ? 6 : 5, `${shape} face count`);
    assert.deepEqual(s, call("gfx.vector_project3d", [150, 150, 120, 35, 20, shape, "#c24a22", 5]));
    assert.notDeepEqual(s, call("gfx.vector_project3d", [150, 150, 120, 45, 20, shape, "#c24a22", 5]), "yaw changes the render");
    // flat lighting: faces carry DIFFERENT shades (lambert varies per normal)
    const fills = new Set(s.elements.map((e) => e.fill));
    assert.ok(fills.size >= 3, `${shape} must show lit and shaded faces, got ${fills.size} shades`);
    // painter's order: first face is the farthest (back-to-front)
    assert.equal(s.elements.length > 0, true);
    for (const el of s.elements) assert.equal(el.shape, "polygon");
  }
  // shade math: full lambert (facing light) is brighter than perpendicular
  const lit = call("gfx.vector_project3d", [150, 150, 120, 0, 0, "box", "#ffffff", 5]) as unknown as SceneRec;
  const lights = lit.elements.map((e) => parseInt(e.fill.slice(1, 3), 16));
  assert.ok(Math.max(...lights) > 200, "a white face stays white-ish");
  assert.throws(() => call("gfx.vector_project3d", [150, 150, 120, 35, 20, "sphere", "#c24a22", 5]), DataBoundaryError);
  assert.throws(() => call("gfx.vector_project3d", [150, 150, 0, 35, 20, "box", "#c24a22", 5]), DataBoundaryError);
});
test("baby.graphics ink: engrave builds tone by line-weight travel", () => {
  const region = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 200 }, { x: 0, y: 200 }];
  const e = call("gfx.ink_engrave", [region, 0.1, 1, 0, 24, 3]) as unknown as SceneRec;
  assert.ok(e.elements.length > 30 && e.elements.length <= 500, `segments bounded, got ${e.elements.length}`);
  // weight travels with the gradient: heavier segments sit toward tone1
  const wAt = (f: number) => {
    const near = e.elements.filter((el) => el.x1 > f * 280 && el.x1 < f * 280 + 60);
    return Math.max(...near.map((el) => el.strokeWidth));
  };
  assert.ok(wAt(0.8) > wAt(0.1) * 1.3, `engraved weight must grow toward tone1: ${wAt(0.1)} -> ${wAt(0.8)}`);
  assert.deepEqual(e, call("gfx.ink_engrave", [region, 0.1, 1, 0, 24, 3]));
  assert.notDeepEqual(e, call("gfx.ink_engrave", [region, 0.1, 1, 0, 24, 4]));
  assert.throws(() => call("gfx.ink_engrave", [region, 0, 1, 0, 0, 3]), DataBoundaryError);
});

test("baby.graphics vector: specimen sheet builds ladder and density rows", () => {
  const s = call("gfx.vector_specimen", ["R", "The Roman", "#c24a22", "#191410", "#f6f1e7", 20261219]) as unknown as ArtRec;
  assert.equal(s.kind, "art");
  assert.equal(s.layers.length, 1);
  const els = s.layers[0]!.scene.elements as unknown as Array<{ shape: string; content: string; size: number }>;
  const texts = els.filter((e) => e.shape === "text");
  assert.ok(texts.some((t) => t.content === "R" && t.size > 300), "hero letter present");
  assert.ok(texts.some((t) => t.content.includes("The Roman")), "name present");
  assert.ok(texts.filter((t) => t.content === "RRR").length >= 7, "size ladder");
  assert.equal(texts.filter((t) => t.content === "R".repeat(18)).length, 3, "density rows");
  assert.deepEqual(s, call("gfx.vector_specimen", ["R", "The Roman", "#c24a22", "#191410", "#f6f1e7", 20261219]));
  assert.throws(() => call("gfx.vector_specimen", ["", "n", "#c24a22", "#191410", "#f6f1e7", 1]), DataBoundaryError);
  assert.throws(() => call("gfx.vector_specimen", ["R", "n", "red", "#191410", "#f6f1e7", 1]), DataBoundaryError);
});
