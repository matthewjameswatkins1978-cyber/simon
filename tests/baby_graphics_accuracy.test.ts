/*
 * SIMON-BABY-GRAPHICS-001 — accuracy and property-sweep tests.
 *
 * 1. Colour accuracy: hex->OKLab pinned against INDEPENDENT published
 *    reference values (svgeesus OKLab-notes "Standard values" and
 *    colorjs.io conversion tests, both derived from Ottosson's updated
 *    2021-01-02 matrices) — quoted to six decimals, checked at 1e-6.
 * 2. Seeded property sweeps across the eight recipes. The property is
 *    fail-closed honesty: for every parameter draw a recipe EITHER emits a
 *    valid bounded scene (finite values, element cap, structural
 *    invariants, byte-exact replay) OR refuses with INVALID_ARGUMENT and
 *    refuses identically on replay. Never garbage, never overflow.
 *    All sweeps are themselves seeded and reproducible.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { DataBoundaryError } from "../src/core/data.js";
import type { SimonValue, PureFnContext } from "../src/core/types.js";
import { COLOR_FUNCTIONS } from "../src/baby/graphics/color.js";
import { mulberry32 } from "../src/baby/graphics/noise.js";
import { INK_FUNCTIONS } from "../src/baby/graphics/ink.js";
import { PRESS_FUNCTIONS } from "../src/baby/graphics/press.js";
import { VECTOR_FUNCTIONS } from "../src/baby/graphics/vector.js";
import { GEOMETRY_FUNCTIONS } from "../src/baby/graphics/geometry.js";

const ctx = {} as PureFnContext;
const ALL = [...COLOR_FUNCTIONS, ...INK_FUNCTIONS, ...PRESS_FUNCTIONS, ...VECTOR_FUNCTIONS, ...GEOMETRY_FUNCTIONS];

function call(name: string, args: SimonValue[]): SimonValue {
  const f = ALL.find((x) => x.name === name);
  assert.ok(f, `missing ${name}`);
  return f!.impl(args, ctx);
}

interface ElRec { shape: string; strokeWidth: number; points?: ReadonlyArray<{ x: number; y: number }> }
interface SceneRec { kind: string; background: string; elements: ReadonlyArray<ElRec & Record<string, unknown>> }

function assertScene(sc: SimonValue, label: string): SceneRec {
  const s = sc as unknown as SceneRec;
  assert.equal(s.kind, "scene", label);
  assert.ok(s.elements.length <= 500, `${label}: ${s.elements.length} elements`);
  for (const el of s.elements) {
    for (const [k, v] of Object.entries(el)) {
      if (typeof v === "number") assert.ok(Number.isFinite(v), `${label}.${k} not finite`);
      if (Array.isArray(v)) for (const p of v) {
        assert.ok(Number.isFinite((p as { x: number }).x) && Number.isFinite((p as { y: number }).y), `${label}.points not finite`);
      }
    }
    assert.ok(el.strokeWidth > 0 || el.stroke === "none", `${label}: non-positive stroke width`);
  }
  return s;
}

/**
 * The core property: emit-or-refuse, deterministically.
 * Returns the scene when emitted, null when refused (and then the refusal
 * must replay identically as a clean INVALID_ARGUMENT).
 */
function emitOrRefuse(name: string, args: SimonValue[], label: string): SceneRec | null {
  let first: { scene?: SceneRec; code?: string } = {};
  try {
    first.scene = assertScene(call(name, args), label);
  } catch (e) {
    assert.ok(e instanceof DataBoundaryError, `${label}: unexpected error kind ${String(e)}`);
    assert.equal((e as { code: string }).code, "INVALID_ARGUMENT", `${label}: refusal code`);
    first.code = "INVALID_ARGUMENT";
  }
  // replay: the same inputs must behave identically
  try {
    const again = assertScene(call(name, args), `${label} (replay)`);
    assert.ok(first.scene, `${label}: first refused but replay emitted`);
    assert.deepEqual(again, first.scene, `${label}: replay not byte-stable`);
  } catch (e) {
    assert.ok(!first.scene, `${label}: first emitted but replay refused`);
    assert.equal((e as { code: string }).code, "INVALID_ARGUMENT", `${label}: replay refusal code`);
  }
  return first.scene ?? null;
}

test("baby.graphics accuracy: hex->OKLab matches published reference values within 1e-6", () => {
  // svgeesus OKLab-notes "Standard values" + colorjs.io tests (2021 matrices)
  const refs: Array<[string, number, number, number]> = [
    ["#ffffff", 1.000000, 0.000000, 0.000000],
    ["#ff0000", 0.627955, 0.224863, 0.125846],
    ["#00ff00", 0.866440, -0.233888, 0.179498],
    ["#0000ff", 0.452014, -0.032457, -0.311528],
    ["#00ffff", 0.905399, -0.149444, -0.039398],
    ["#ff00ff", 0.701674, 0.274566, -0.169156],
    ["#ffff00", 0.967983, -0.071369, 0.198570],
    ["#000000", 0.000000, 0.000000, 0.000000],
  ];
  for (const [hex, L, a, b] of refs) {
    const lab = call("gfx.hex_oklab", [hex]) as { L: number; a: number; b: number };
    assert.ok(Math.abs(lab.L - L) < 1e-6, `${hex} L: got ${lab.L}, ref ${L}`);
    assert.ok(Math.abs(lab.a - a) < 1e-6, `${hex} a: got ${lab.a}, ref ${a}`);
    assert.ok(Math.abs(lab.b - b) < 1e-6, `${hex} b: got ${lab.b}, ref ${b}`);
    // forward/inverse agreement at hex quantisation
    const back = call("gfx.oklab_hex", [lab.L, lab.a, lab.b]) as string;
    assert.equal(back, hex);
  }
});

test("baby.graphics sweep: ink recipes emit-or-refuse deterministically across 25 seeds", () => {
  const rng = mulberry32(20261218);
  let emitted = 0;
  for (let i = 0; i < 25; i++) {
    const tone = rng();
    const seed = Math.floor(rng() * 1e6);
    const region = [
      { x: rng() * 200, y: rng() * 200 },
      { x: 100 + rng() * 200, y: rng() * 200 },
      { x: 50 + rng() * 200, y: 100 + rng() * 200 },
    ];
    const hatchArgs = [region, tone, rng() * 180, 2 + rng() * 20, 0.2 + rng() * 4, seed] as unknown as SimonValue[];
    if (emitOrRefuse("gfx.ink_hatch", hatchArgs, `ink_hatch#${i}`)) emitted += 1;
    const stippleArgs = [region, tone, 1 + rng() * 20, seed] as unknown as SimonValue[];
    if (emitOrRefuse("gfx.ink_stipple", stippleArgs, `ink_stipple#${i}`)) emitted += 1;
  }
  assert.ok(emitted > 30, `sweep too refusal-heavy: only ${emitted} emissions`);
});

test("baby.graphics sweep: press recipes emit-or-refuse deterministically across 25 seeds", () => {
  const rng = mulberry32(31337);
  let emitted = 0;
  for (let i = 0; i < 25; i++) {
    const region = [
      { x: rng() * 100, y: rng() * 100 },
      { x: 80 + rng() * 100, y: rng() * 100 },
      { x: 40 + rng() * 100, y: 80 + rng() * 100 },
      { x: rng() * 100, y: 60 + rng() * 100 },
    ];
    const tone = rng();
    const seed = Math.floor(rng() * 1e6);
    const wArgs = [region, tone, 2 + Math.floor(rng() * 20), rng() * 180, 0.2 + rng() * 4, seed] as unknown as SimonValue[];
    const w = emitOrRefuse("gfx.press_woodcut", wArgs, `press_woodcut#${i}`);
    if (w) {
      emitted += 1;
      for (const el of w.elements) assert.equal(el.stroke, "#20140c", `woodcut#${i} single-ink`);
    }

    const plateA = call("gfx.ink_stipple", [region, 0.3, 6, seed] as unknown as SimonValue[]);
    const plateB = call("gfx.ink_stipple", [region, 0.25, 6, seed + 1] as unknown as SimonValue[]);
    const risoArgs = [[{ scene: plateA, hex: "#1c3f6e" }, { scene: plateB, hex: "#c23a22" }], rng() * 20, rng(), seed] as unknown as SimonValue[];
    const r = emitOrRefuse("gfx.press_riso", risoArgs, `press_riso#${i}`);
    if (r) {
      emitted += 1;
      for (const el of r.elements) {
        if (el.fill !== "none") assert.ok(["#1c3f6e", "#c23a22", "#000000"].includes(el.fill as string), `riso#${i} foreign fill`);
      }
    }
  }
  assert.ok(emitted > 30, `sweep too refusal-heavy: only ${emitted} emissions`);
});

test("baby.graphics sweep: vector and geometry recipes emit-or-refuse deterministically across 25 seeds", () => {
  const rng = mulberry32(4242);
  let emitted = 0;
  for (let i = 0; i < 25; i++) {
    const seed = Math.floor(rng() * 1e6);
    const iters = Math.floor(rng() * 5);
    const lsArgs = ["F", [{ from: "F", to: "F[+F]F[-F]F" }], iters, 5 + rng() * 50, 2 + rng() * 30, seed] as unknown as SimonValue[];
    if (emitOrRefuse("gfx.vector_lsystem", lsArgs, `vector_lsystem#${i}`)) emitted += 1;

    const pal = ["#c23a22", "#1c3f6e", "#e8b83a", "#2c3d2f"];
    const bArgs = [200 + rng() * 600, 200 + rng() * 600, pal, rng(), seed] as unknown as SimonValue[];
    const b = emitOrRefuse("gfx.geometry_bauhaus", bArgs, `geometry_bauhaus#${i}`);
    if (b) {
      emitted += 1;
      for (const el of b.elements) {
        if (el.fill !== "none") assert.ok(pal.includes(el.fill as string), `bauhaus#${i} foreign fill`);
        if (el.stroke !== "none") assert.ok(pal.includes(el.stroke as string), `bauhaus#${i} foreign stroke`);
      }
    }

    const motifLen = 3 + Math.floor(rng() * 6);
    const motif = Array.from({ length: motifLen }, (_, k) => ({ x: 10 + k * 3, y: (k % 2) * 9 }));
    for (const lattice of ["p4m", "p6m"] as const) {
      const wpArgs = [motif, lattice, 30 + rng() * 60, 1 + Math.floor(rng() * 5), "#336699", seed] as unknown as SimonValue[];
      const wp = emitOrRefuse("gfx.geometry_wallpaper", wpArgs, `wallpaper/${lattice}#${i}`);
      if (wp) {
        emitted += 1;
        for (const el of wp.elements) {
          assert.equal(el.points?.length, motifLen, `wallpaper#${i} motif shape preserved`);
        }
      }
    }
  }
  assert.ok(emitted > 50, `sweep too refusal-heavy: only ${emitted} emissions`);
});
