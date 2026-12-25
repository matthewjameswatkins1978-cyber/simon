/*
 * TerraBat release-blocker regression:
 * - bounded hatchPolygon scan budget / explicit degenerate geometry refusal
 * - real SIMON call cannot hang on collinear or subnormal/tiny spacing
 * - normal deterministic hatch output unchanged
 * - checkpoint history count invariant count >= frames.length
 */
import assert from "node:assert/strict";
import test from "node:test";
import type { PureFnContext, PureFnContract, SimonValue } from "../src/core/types.js";
import { DEFAULT_LIMITS } from "../src/core/types.js";
import { DataBoundaryError } from "../src/core/data.js";
import { check, plan } from "../src/core/index.js";
import { createManifest } from "../src/host/minimal.js";
import { MAX_HATCH_SCANS, hatchPolygon } from "../src/baby/graphics/element.js";
import { INK_FUNCTIONS } from "../src/baby/graphics/ink.js";
import { PRESS_FUNCTIONS } from "../src/baby/graphics/press.js";
import { PIGMENT_FUNCTIONS } from "../src/baby/graphics/pigment.js";
import { BABY_GRAPHICS_LIBRARY } from "../src/baby/graphics/index.js";
import {
  materialCheckpointCreate,
  materialCheckpointExport,
  materialCheckpointImport,
  materialFieldCreate,
  materialHistoryCreate,
  materialHistoryPush,
  materialTrailsCreate,
} from "../src/baby/graphics/material.js";

const ctx = { manifest: createManifest([]), libraries: [BABY_GRAPHICS_LIBRARY] };
const named = (fns: readonly PureFnContract[], name: string): PureFnContract => {
  const fn = fns.find((candidate) => candidate.name === name);
  assert.ok(fn, `missing ${name}`);
  return fn;
};

const collinear = [{ x: 0, y: 0 }, { x: 0, y: 50 }, { x: 0, y: 100 }];
const triangle = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 80 }];
const rect = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];

test("real SIMON degenerate/tiny hatch calls terminate with structured refusals", () => {
  const degenerateSrc = `on go() -> { state: num, actions: list<action> } {
  let v = gfx.ink_hatch([{x:0,y:0},{x:0,y:50},{x:0,y:100}],0,0,0.000001,1,1)
  { state: len(v.elements), actions: [] }
}`;
  const degenerateCheck = check(degenerateSrc, ctx);
  assert.equal(degenerateCheck.status, "valid");
  const degeneratePlan = plan(degenerateCheck, "go", null, null);
  assert.equal(degeneratePlan.ok, false);
  if (!degeneratePlan.ok) {
    assert.equal(degeneratePlan.error.code, "INVALID_ARGUMENT");
    assert.match(degeneratePlan.error.message, /non-degenerate/);
  }

  const tinySrc = `on go() -> { state: num, actions: list<action> } {
  let v = gfx.ink_hatch([{x:0,y:0},{x:100,y:0},{x:50,y:80}],0.5,0,0.000001,1,1)
  { state: len(v.elements), actions: [] }
}`;
  const tinyCheck = check(tinySrc, ctx);
  assert.equal(tinyCheck.status, "valid");
  const tinyPlan = plan(tinyCheck, "go", null, null);
  assert.equal(tinyPlan.ok, false);
  if (!tinyPlan.ok) {
    assert.equal(tinyPlan.error.code, "SIZE_LIMIT");
    assert.match(tinyPlan.error.message, /scan budget/);
  }
});

test("hatchPolygon bounds scans before looping and refuses degenerate/subnormal/tiny spacing", () => {
  assert.equal(MAX_HATCH_SCANS, 4096);
  for (const poly of [
    collinear,
    [{ x: 0, y: 10 }, { x: 50, y: 10 }, { x: 100, y: 10 }],
  ]) {
    assert.throws(
      () => hatchPolygon(poly, 1, 0),
      (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT" && /non-degenerate/.test(e.message),
    );
  }
  assert.throws(
    () => hatchPolygon(triangle, 1e-6, 0),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "SIZE_LIMIT" && /scan budget/.test(e.message),
  );
  assert.throws(
    () => hatchPolygon(triangle, 5e-324, 0),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "SIZE_LIMIT" && /scan budget/.test(e.message),
  );
  for (const spacing of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(
      () => hatchPolygon(triangle, spacing, 0),
      (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
    );
  }
  // exact scan budget boundary: height 4095 / spacing 1 -> 4096 lines accepted (output capped 500)
  const big = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 4095 }, { x: 0, y: 4095 }];
  const capped = hatchPolygon(big, 1, 0);
  assert.ok(capped.length > 0 && capped.length <= 500);
  const tooBig = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 4096 }, { x: 0, y: 4096 }];
  assert.throws(
    () => hatchPolygon(tooBig, 1, 0),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "SIZE_LIMIT",
  );
});

test("normal deterministic hatch output is unchanged and other hatchPolygon consumers refuse the same defects", () => {
  const normal = hatchPolygon(rect, 10, 0);
  assert.equal(normal.length, 10);
  for (let i = 0; i < normal.length; i++) {
    const [a, b] = normal[i]!;
    assert.ok(Math.abs(a.x - 0) < 1e-9);
    assert.ok(Math.abs(b.x - 100) < 1e-9);
    assert.ok(Math.abs(a.y - (5 + i * 10)) < 1e-9);
    assert.ok(Math.abs(b.y - (5 + i * 10)) < 1e-9);
  }
  assert.deepEqual(hatchPolygon(rect, 10, 0), normal);

  const cases: Array<[readonly PureFnContract[], string, readonly unknown[], readonly unknown[]]> = [
    [INK_FUNCTIONS, "gfx.ink_hatch", [collinear, 0, 0, 0.000001, 1, 1], [triangle, 0.5, 0, 1e-6, 1, 1]],
    [INK_FUNCTIONS, "gfx.ink_engrave", [collinear, 0.2, 0.8, 0, 1, 1], [triangle, 0.2, 0.8, 0, 1e-6, 1]],
    [INK_FUNCTIONS, "gfx.ink_mesh", [collinear, 1, 30, 1], [triangle, 1e-6, 30, 1]],
    [PIGMENT_FUNCTIONS, "gfx.pigment_graphite", [collinear, 0.5, 30, 1, 1], [triangle, 0.5, 30, 1e-6, 1]],
  ];
  for (const [fns, name, degenerateArgs, tinyArgs] of cases) {
    const fn = named(fns, name);
    assert.throws(
      () => fn.impl(degenerateArgs as unknown as SimonValue[], {} as PureFnContext),
      (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
      `${name} degenerate refusal`,
    );
    assert.throws(
      () => fn.impl(tinyArgs as unknown as SimonValue[], {} as PureFnContext),
      (e: unknown) => e instanceof DataBoundaryError && e.code === "SIZE_LIMIT",
      `${name} tiny spacing SIZE_LIMIT`,
    );
  }
  // press_woodcut derives spacing from bands, so only degenerate geometry triggers helper refusal.
  const woodcut = named(PRESS_FUNCTIONS, "gfx.press_woodcut");
  assert.throws(
    () => woodcut.impl([collinear, 0.6, 8, 30, 1.5, 1] as unknown as SimonValue[], {} as PureFnContext),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
  // normal deterministic outputs still emit for all consumers
  for (const [fns, name, args] of [
    [INK_FUNCTIONS, "gfx.ink_hatch", [triangle, 0.7, 30, 5, 1.2, 42]],
    [INK_FUNCTIONS, "gfx.ink_engrave", [triangle, 0.2, 0.8, 25, 10, 3]],
    [INK_FUNCTIONS, "gfx.ink_mesh", [triangle, 14, 30, 3]],
    [PIGMENT_FUNCTIONS, "gfx.pigment_graphite", [triangle, 0.5, 25, 8, 3]],
    [PRESS_FUNCTIONS, "gfx.press_woodcut", [triangle, 0.6, 8, 30, 1.5, 1]],
  ] as Array<[readonly PureFnContract[], string, unknown[]]>) {
    const fn = named(fns, name);
    const a = fn.impl(args as unknown as SimonValue[], {} as PureFnContext) as unknown as { elements: unknown[] };
    const b = fn.impl(args as unknown as SimonValue[], {} as PureFnContext) as unknown as { elements: unknown[] };
    assert.ok(a.elements.length > 0 && a.elements.length <= 500, `${name} normal elements`);
    assert.deepEqual(a, b, `${name} deterministic normal output`);
  }
});

test("hatchPolygon meters scan/edge work through existing evaluator hooks", () => {
  let fuel = 0;
  let allocations = 0;
  const meterCtx = {
    burnFuel: (n = 1) => { fuel += n; },
    alloc: (n = 1) => { allocations += n; },
    limits: DEFAULT_LIMITS,
  } as PureFnContext;
  const fn = named(INK_FUNCTIONS, "gfx.ink_hatch");
  const scene = fn.impl([triangle, 0.7, 30, 5, 1.2, 42] as unknown as SimonValue[], meterCtx) as unknown as { elements: unknown[] };
  assert.ok(scene.elements.length > 0 && scene.elements.length <= 500);
  assert.ok(fuel > 0, "hatch work burns evaluator fuel");
  assert.ok(allocations > 0, "hatch output allocates through evaluator hooks");
});

test("material checkpoint import rejects history.count < frames.length while valid replay is unchanged", () => {
  const field = materialFieldCreate(4, 4, 7, 0.4);
  const trails = materialTrailsCreate(field);
  let history = materialHistoryCreate(field, 2);
  history = materialHistoryPush(history, field);
  const cp = materialCheckpointCreate(field, trails, history);
  const validText = materialCheckpointExport(cp);
  const parsed = JSON.parse(validText) as { history: { count: number; frames: unknown[] } };
  parsed.history.count = 0;
  assert.equal(parsed.history.frames.length, 1);
  assert.throws(
    () => materialCheckpointImport(JSON.stringify(parsed)),
    (e: unknown) => e instanceof DataBoundaryError
      && e.code === "INVALID_ARGUMENT"
      && /count must be >= frames\.length/.test(e.message),
  );
  // valid checkpoint roundtrip unchanged
  const restored = materialCheckpointImport(validText);
  assert.deepEqual(restored, cp);
  assert.equal(materialCheckpointExport(restored), validText);

  // actual SIMON import call refuses the tampered checkpoint
  const tamperedText = JSON.stringify(parsed);
  const src = `on go() -> { state: num, actions: list<action> } {
  let cp = gfx.material_checkpoint_import(${JSON.stringify(tamperedText)})
  { state: 1, actions: [] }
}`;
  const checked = check(src, ctx);
  assert.equal(checked.status, "valid");
  const p = plan(checked, "go", null, null);
  assert.equal(p.ok, false);
  if (!p.ok) {
    assert.equal(p.error.code, "INVALID_ARGUMENT");
    assert.match(p.error.message, /count must be >= frames\.length/);
  }
});
