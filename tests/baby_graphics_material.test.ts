/*
 * SIMON-GRAPHICS-PREFREEZE-001 regression: bounded explicit-state 2D material
 * field, persistent trails/history temporal seam, checkpoints, semantic
 * controls, liquid-light recipe and deterministic rendering.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import type { PureFnContext, PureFnContract, SimonValue } from "../src/core/types.js";
import { DEFAULT_LIMITS } from "../src/core/types.js";
import { DataBoundaryError } from "../src/core/data.js";
import {
  MAX_MATERIAL_CELLS,
  MAX_MATERIAL_GESTURES,
  MAX_MATERIAL_HISTORY_FRAMES,
  MATERIAL_CONTROL_DESCRIPTORS,
  MATERIAL_FUNCTIONS,
  materialCheckpointCreate,
  materialCheckpointExport,
  materialCheckpointImport,
  materialControls,
  materialFieldCreate,
  materialHistoryCreate,
  materialHistoryPush,
  materialHistoryReset,
  materialLiquidLight,
  materialStep,
  materialTrailsCreate,
  materialTrailsReset,
  materialTrailsScene,
  materialTrailsStep,
} from "../src/baby/graphics/material.js";
import { SVG_FUNCTIONS } from "../src/baby/graphics/svg.js";
import { exportCartridge, importCartridge, inspectCartridge, CARTRIDGE_SCHEMA_VERSION } from "../src/cartridge/index.js";
import { assertNoTransientHandles } from "../src/baby/shared/index.js";
import { COMPOSITION_FUNCTIONS } from "../src/baby/graphics/composition.js";
import {
  BABY_GRAPHICS_DOCS,
  BABY_GRAPHICS_EXAMPLES,
  BABY_GRAPHICS_LIBRARY,
  BABY_GRAPHICS_OVERLAYS,
} from "../src/baby/graphics/index.js";
import { projectPureLibraryModule } from "../src/library/registry.js";

const ctx = {} as PureFnContext;
const call = (fn: PureFnContract, args: readonly SimonValue[]): SimonValue => fn.impl(args, ctx);
const named = (fns: readonly PureFnContract[], name: string): PureFnContract => {
  const fn = fns.find((candidate) => candidate.name === name);
  assert.ok(fn, `missing ${name}`);
  return fn;
};

const controls = (over: Partial<Record<"heat" | "viscosity" | "diffusion" | "agitation" | "flow", number>> = {}) => ({
  heat: 0.35, viscosity: 0.45, diffusion: 0.45, agitation: 0.25, flow: 0.25, ...over,
});

const sceneSvg = (scene: unknown, width = 320, height = 240): string =>
  call(named(SVG_FUNCTIONS, "gfx.scene_svg"), [scene as SimonValue, width, height]) as string;

function plainField(field: unknown): {
  contract: string; version: number; width: number; height: number; step: number; seed: number;
  density: number[]; heat: number[]; flowX: number[]; flowY: number[];
} {
  return field as unknown as {
    contract: string; version: number; width: number; height: number; step: number; seed: number;
    density: number[]; heat: number[]; flowX: number[]; flowY: number[];
  };
}

test("material surface registers 14 bounded ops while preserving all 118 prior operations", () => {
  const names = BABY_GRAPHICS_LIBRARY.functions.map((fn) => fn.name);
  assert.equal(names.length, 132, "118 prior operations + 14 material operations");
  assert.equal(new Set(names).size, names.length);
  for (const name of [
    "gfx.get_element", "gfx.edit_element", "gfx.visual_performance_frame", "gfx.live_frame",
    "gfx.material_controls", "gfx.material_field_create", "gfx.material_step",
    "gfx.material_liquid_light", "gfx.material_trails_create", "gfx.material_trails_step",
    "gfx.material_trails_reset", "gfx.material_history_create", "gfx.material_history_push",
    "gfx.material_history_reset", "gfx.material_trails_scene", "gfx.material_checkpoint_create",
    "gfx.material_checkpoint_export", "gfx.material_checkpoint_import",
  ]) {
    assert.ok(names.includes(name), `${name} must be registered`);
  }
  for (const fn of MATERIAL_FUNCTIONS) {
    assert.equal(fn.library, "baby.graphics");
    assert.ok(fn.summary.length > 25);
  }
});

test("material_controls exposes exact semantic mappings for Heat/Viscosity/Diffusion/Agitation/Flow", () => {
  const list = materialControls();
  assert.equal(list.length, 5);
  assert.equal(Array.isArray(MATERIAL_CONTROL_DESCRIPTORS), true);
  assert.deepEqual(list.map((d) => d.name), ["Heat", "Viscosity", "Diffusion", "Agitation", "Flow"]);
  assert.deepEqual(list.map((d) => d.field), ["heat", "viscosity", "diffusion", "agitation", "flow"]);
  const byField = new Map(list.map((d) => [d.field, d]));
  assert.equal(byField.get("heat")!.outputMax, 1.2);
  assert.equal(byField.get("heat")!.outputUnit, "cells/step^2");
  assert.equal(byField.get("viscosity")!.outputMin, 0.02);
  assert.equal(byField.get("viscosity")!.outputMax, 0.26);
  assert.equal(byField.get("viscosity")!.outputUnit, "damping/step");
  assert.equal(byField.get("diffusion")!.outputMax, 0.18);
  assert.match(byField.get("diffusion")!.description, /stability limit 0\.25/);
  assert.equal(byField.get("agitation")!.outputMax, 1.2);
  assert.equal(byField.get("flow")!.outputMax, 0.8);
  assert.equal(byField.get("flow")!.outputUnit, "cells/step");
  for (const d of list) {
    assert.equal(d.contract, "baby.graphics.material_controls.v1");
    assert.equal(d.unit, "normalized");
    assert.equal(d.min, 0);
    assert.equal(d.max, 1);
    assert.ok(d.defaultValue >= 0 && d.defaultValue <= 1);
    assert.ok(d.outputMax > d.outputMin);
    assert.ok(d.description.length > 30);
  }
  // all-neutral no-arg call is valid via the real contract entry
  const viaContract = call(named(MATERIAL_FUNCTIONS, "gfx.material_controls"), []);
  assert.equal((viaContract as unknown as unknown[]).length, 5);
});

test("material_field_create is deterministic, seeded and rejects invalid/oversize grids", () => {
  const a = materialFieldCreate(12, 9, 101, 0.5);
  const b = materialFieldCreate(12, 9, 101, 0.5);
  const c = materialFieldCreate(12, 9, 102, 0.5);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.equal(a.contract, "baby.graphics.material_field.v1");
  assert.equal(a.version, 1);
  assert.equal(a.width, 12);
  assert.equal(a.height, 9);
  assert.equal(a.step, 0);
  assert.equal(a.seed, 101);
  assert.equal(a.density.length, 108);
  assert.equal(a.heat.length, 108);
  assert.equal(a.flowX.length, 108);
  assert.equal(a.flowY.length, 108);
  assert.ok(a.density.some((v) => v > 0));
  assert.ok(a.heat.some((v) => v > 0));
  const noHeat = materialFieldCreate(12, 9, 101, 0);
  assert.ok(noHeat.heat.every((v) => v === 0));

  const max = materialFieldCreate(32, 32, 5, 1);
  assert.equal(max.density.length, MAX_MATERIAL_CELLS);

  assert.throws(() => materialFieldCreate(3, 8, 1, 0.5), (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT");
  assert.throws(() => materialFieldCreate(41, 8, 1, 0.5), (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT");
  assert.throws(() => materialFieldCreate(4.5, 8, 1, 0.5), (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT");
  assert.throws(
    () => materialFieldCreate(40, 40, 1, 0.5),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "SIZE_LIMIT",
  );
  assert.throws(() => materialFieldCreate(8, 8, -1, 0.5), (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT");
  assert.throws(() => materialFieldCreate(8, 8, 1, 1.1), (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT");
  assert.throws(() => materialFieldCreate(8, 8, 1, Number.NaN), (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT");
});

test("material_step is deterministic explicit state, bounded and gesture-injectable", () => {
  const base = materialFieldCreate(10, 8, 77, 0.6);
  const gesture = [{ x: 0.4, y: 0.6, radius: 0.22, ink: 0.9, heat: 0.5, force: 0.7 }];
  const s1 = materialStep(base, controls(), gesture);
  const s2 = materialStep(base, controls(), gesture);
  assert.deepEqual(s1, s2, "identical inputs replay byte-identically");
  assert.equal(s1.step, 1);
  assert.equal(base.step, 0, "input field is not mutated");
  assert.notEqual(s1, base);
  assert.equal(base.density[0], base.density[0]);

  // gesture source injection increases density/heat relative to no gesture
  const sNo = materialStep(base, controls(), []);
  const sum = (arr: readonly number[]): number => arr.reduce((a, b) => a + b, 0);
  assert.ok(sum(s1.density) > sum(sNo.density));
  assert.ok(sum(s1.heat) > sum(sNo.heat));

  // repeated bounded steps stay finite and within declared bounds
  let cur = base;
  for (let i = 0; i < 25; i++) {
    cur = materialStep(cur, controls({ heat: 1, viscosity: 0, diffusion: 1, agitation: 1, flow: 1 }), gesture);
  }
  assert.equal(cur.step, 25);
  for (const arr of [cur.density, cur.heat, cur.flowX, cur.flowY]) {
    assert.ok(arr.every((v) => Number.isFinite(v)));
  }
  assert.ok(cur.density.every((v) => v >= 0 && v <= 2));
  assert.ok(cur.heat.every((v) => v >= 0 && v <= 2));
  assert.ok(cur.flowX.every((v) => v >= -4 && v <= 4));
  assert.ok(cur.flowY.every((v) => v >= -4 && v <= 4));
  // state memory/JSON shape does not grow with step count
  assert.equal(cur.density.length, base.density.length);
  assert.ok(JSON.stringify(cur).length < 40000);
});

test("material controls actually drive viscosity, diffusion, heat and flow without changing shape", () => {
  const base = materialFieldCreate(12, 9, 303, 0.8);
  const run = (over: Parameters<typeof controls>[0]) => {
    let cur = base;
    for (let i = 0; i < 8; i++) cur = materialStep(cur, controls(over), []);
    return cur;
  };
  const maxAbs = (arr: readonly number[]): number => Math.max(...arr.map((v) => Math.abs(v)));
  const slow = run({ viscosity: 1 });
  const loose = run({ viscosity: 0 });
  assert.ok(maxAbs(slow.flowX) + maxAbs(slow.flowY) <= maxAbs(loose.flowX) + maxAbs(loose.flowY));

  const diffLow = run({ diffusion: 0 });
  const diffHigh = run({ diffusion: 1 });
  assert.ok(Math.max(...diffHigh.density) <= Math.max(...diffLow.density) + 1e-9);

  const noHeat = run({ heat: 0 });
  const hot = run({ heat: 1 });
  const minFlowY = (f: ReturnType<typeof run>): number => Math.min(...f.flowY);
  assert.ok(minFlowY(hot) <= minFlowY(noHeat) + 1e-9, "heat adds upward (negative y) buoyancy");

  const calm = run({ agitation: 0 });
  const stirred = run({ agitation: 1 });
  assert.notDeepEqual(calm.flowX, stirred.flowX);

  // flow bias drifts density toward the positive-x direction over a step
  const centroidX = (f: ReturnType<typeof run>): number => {
    let num = 0, den = 0;
    for (let gy = 0; gy < f.height; gy++) for (let gx = 0; gx < f.width; gx++) {
      const d = f.density[gy * f.width + gx]!;
      num += d * gx; den += d;
    }
    return num / den;
  };
  const drift0 = centroidX(run({ flow: 0 }));
  const drift1 = centroidX(run({ flow: 1 }));
  assert.ok(drift1 > drift0);
});

test("material rejects malformed fields, controls and gestures with structured errors", () => {
  const base = materialFieldCreate(8, 6, 9, 0.4);
  assert.throws(
    () => materialStep({ ...plainField(base), density: base.density.slice(0, -1) }, controls(), []),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
  assert.throws(
    () => materialStep({ ...plainField(base), density: [...base.density.slice(0, -1), Number.NaN] }, controls(), []),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
  assert.throws(
    () => materialStep({ ...plainField(base), contract: "wrong" }, controls(), []),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
  assert.throws(
    () => materialStep(base, { ...controls(), heat: 1.5 }, []),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
  assert.throws(
    () => materialStep(base, controls(), [{ x: 2, y: 0.5, radius: 0.2, ink: 0.5, heat: 0.5, force: 0.5 }]),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
  assert.throws(
    () => materialStep(base, controls(), [{ x: 0.5, y: 0.5, radius: 0, ink: 0.5, heat: 0.5, force: 0.5 }]),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
  const tooMany = Array.from({ length: MAX_MATERIAL_GESTURES + 1 }, () => ({
    x: 0.5, y: 0.5, radius: 0.2, ink: 0.5, heat: 0.5, force: 0.5,
  }));
  assert.throws(
    () => materialStep(base, controls(), tooMany),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "SIZE_LIMIT",
  );
});

test("liquid_light renders three distinct deterministic states with bounded smooth output", () => {
  const styles = ["laminar", "plume", "caustic"] as const;
  const frames = styles.map((style, i) => {
    let f = materialFieldCreate(14, 10, 1000 + i * 37, 0.5 + i * 0.2);
    const c = controls({ heat: 0.25 + i * 0.2, agitation: 0.1 + i * 0.3, flow: 0.1 + i * 0.2 });
    const g = [{ x: 0.3 + i * 0.2, y: 0.5, radius: 0.22, ink: 0.8, heat: 0.4, force: 0.4 + i * 0.1 }];
    for (let step = 0; step < 6; step++) f = materialStep(f, c, g);
    const scene = materialLiquidLight(f, style, 480, 320);
    return { style, scene: scene as unknown as { background: string; elements: Array<Record<string, unknown>> } };
  });
  const svgs = frames.map(({ scene }) => sceneSvg(scene));
  assert.equal(new Set(svgs).size, 3, "three liquid states/styles render distinctly");
  frames.forEach(({ style, scene }, i) => {
    assert.equal(scene.background, ["#041f26", "#130f2b", "#051a2d"][i]);
    assert.ok(scene.elements.length > 0 && scene.elements.length <= 400);
    for (const el of scene.elements) {
      assert.equal(el.shape, "circle");
      assert.match(String(el.fill), /^#[0-9a-f]{6}$/i);
      assert.ok(Number(el.r) > 0 && Number.isFinite(el.r));
      assert.ok(Number(el.opacity) >= 0 && Number(el.opacity) <= 0.86, "smooth opacity cap, no strobe default");
    }
    assert.ok(sceneSvg(scene) === svgs[i], "render is deterministic");
    assert.ok(svgs[i]!.startsWith("<svg"));
  });
  // max grid renders within 400-element cap
  const maxField = materialFieldCreate(32, 32, 7, 0.5);
  const maxScene = materialLiquidLight(maxField, "plume", 512, 512) as unknown as { elements: unknown[] };
  assert.ok(maxScene.elements.length <= 400);

  const validField = materialFieldCreate(8, 6, 1, 0.4);
  assert.throws(
    () => materialLiquidLight(validField, "unknown", 320, 240),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT" && /style/.test(e.message),
  );
  assert.throws(
    () => materialLiquidLight(materialFieldCreate(8, 6, 1, 0.4), "laminar", 0, 240),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
});

test("trails feedback decays by exact one-pole law, resets, and respects bounds", () => {
  const field = materialFieldCreate(8, 6, 55, 0.4);
  const zero = materialTrailsCreate(field);
  assert.equal(zero.values.length, 48);
  assert.ok(zero.values.every((v) => v === 0));
  const first = materialTrailsStep(zero, field, 0.75);
  // next = 0.75 * prev + 0.25 * density
  first.values.forEach((v, i) => {
    assert.ok(Math.abs(v - 0.25 * field.density[i]!) < 1e-12);
  });
  // zero-density field decays by persistence^n
  const zeroDensityField = { ...plainField(field), density: field.density.map(() => 0), heat: field.heat.map(() => 0) };
  let decayed = first;
  for (let i = 0; i < 4; i++) decayed = materialTrailsStep(decayed, zeroDensityField as unknown as typeof field, 0.75);
  decayed.values.forEach((v, i) => {
    assert.ok(Math.abs(v - first.values[i]! * Math.pow(0.75, 4)) < 1e-12);
  });
  const reset = materialTrailsReset(decayed);
  assert.ok(reset.values.every((v) => v === 0));
  assert.equal(reset.width, field.width);
  assert.equal(reset.height, field.height);

  assert.throws(
    () => materialTrailsStep(zero, field, 1),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
  const other = materialFieldCreate(10, 6, 55, 0.4);
  assert.throws(
    () => materialTrailsStep(zero, other, 0.5),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
});

test("history is explicitly bounded, evicts oldest, resets, and keeps count monotonic", () => {
  const field0 = materialFieldCreate(8, 6, 12, 0.4);
  const history = materialHistoryCreate(field0, 2);
  assert.equal(history.count, 0);
  assert.equal(history.frames.length, 0);
  const fields = [field0];
  for (let i = 1; i < 5; i++) fields.push(materialStep(fields[i - 1]!, controls(), []));
  let h = history;
  for (const f of fields) h = materialHistoryPush(h, f);
  assert.equal(h.count, 5);
  assert.equal(h.frames.length, 2);
  assert.ok(h.frames.length <= MAX_MATERIAL_HISTORY_FRAMES);
  assert.equal(h.frames[0]!.step, 3);
  assert.equal(h.frames[1]!.step, 4);
  assert.deepEqual(h.frames[1], fields[4], "latest snapshot retained");
  const cleared = materialHistoryReset(h);
  assert.equal(cleared.count, 0);
  assert.equal(cleared.frames.length, 0);
  assert.equal(cleared.maxFrames, 2);

  assert.throws(
    () => materialHistoryCreate(field0, 0),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
  assert.throws(
    () => materialHistoryCreate(field0, 5),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
  const otherGrid = materialFieldCreate(10, 6, 12, 0.4);
  assert.throws(
    () => materialHistoryPush(history, otherGrid),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
});

test("checkpoint export/import round-trips field+trails+history and rejects malformed/oversize state", () => {
  let field = materialFieldCreate(10, 8, 404, 0.5);
  let trails = materialTrailsCreate(field);
  let history = materialHistoryCreate(field, 3);
  for (let i = 0; i < 3; i++) {
    field = materialStep(field, controls(), [{ x: 0.5, y: 0.5, radius: 0.2, ink: 0.6, heat: 0.3, force: 0.4 }]);
    trails = materialTrailsStep(trails, field, 0.7);
    history = materialHistoryPush(history, field);
  }
  const cp = materialCheckpointCreate(field, trails, history);
  const exported = materialCheckpointExport(cp);
  const exported2 = materialCheckpointExport(cp);
  assert.equal(exported, exported2, "checkpoint export deterministic");
  assert.ok(exported.length < 200_000, "bounded checkpoint text at stated grid");
  const restored = materialCheckpointImport(exported) as unknown as typeof cp;
  assert.deepEqual(restored, cp);
  assert.equal(materialCheckpointExport(restored), exported);
  assert.equal(sceneSvg(materialLiquidLight(restored.field, "laminar", 320, 240)), sceneSvg(materialLiquidLight(field, "laminar", 320, 240)));
  // reset + restore deterministic
  const resetTrails = materialTrailsReset(restored.trails);
  assert.ok(resetTrails.values.every((v) => v === 0));
  const resetHistory = materialHistoryReset(restored.history);
  assert.equal(resetHistory.count, 0);
  const restoredAgain = materialCheckpointImport(materialCheckpointExport(cp)) as unknown as typeof cp;
  assert.deepEqual(restoredAgain.trails, cp.trails);
  assert.deepEqual(restoredAgain.history, cp.history);

  assert.throws(
    () => materialCheckpointImport("not json"),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_JSON",
  );
  assert.throws(
    () => materialCheckpointImport(JSON.stringify({ ...cp, contract: "wrong" })),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
  assert.throws(
    () => materialCheckpointImport(JSON.stringify({ ...cp, trails: { ...cp.trails, width: 4, height: 4 } })),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
  assert.throws(
    () => materialCheckpointImport("x".repeat(4_000_001)),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "SIZE_LIMIT",
  );
  const badField = { ...plainField(cp.field), density: cp.field.density.map(() => Number.POSITIVE_INFINITY) };
  assert.throws(
    () => materialCheckpointImport(JSON.stringify({ ...cp, field: badField })),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
  assert.throws(
    () => materialCheckpointCreate(field, materialTrailsCreate(materialFieldCreate(12, 8, 1, 0.4)), history),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
});

test("trails scene composes with existing layer/opacity APIs and material discovery is complete", () => {
  let field = materialFieldCreate(12, 9, 808, 0.5);
  let trails = materialTrailsCreate(field);
  for (let i = 0; i < 5; i++) {
    field = materialStep(field, controls(), [{ x: 0.45, y: 0.5, radius: 0.25, ink: 0.7, heat: 0.4, force: 0.5 }]);
    trails = materialTrailsStep(trails, field, 0.8);
  }
  const liquid = materialLiquidLight(field, "plume", 320, 240);
  const trailLayer = materialTrailsScene(trails, field, "plume", 320, 240) as unknown as {
    background: string; elements: unknown[];
  };
  assert.equal(trailLayer.background, "none");
  assert.ok(trailLayer.elements.length > 0 && trailLayer.elements.length <= 400);
  const composite = call(named(COMPOSITION_FUNCTIONS, "gfx.svg_composite"), [
    320, 240, "#130f2b",
    [
      { name: "trails", scene: trailLayer as unknown as SimonValue, opacity: 0.75, matrix: { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 } },
      { name: "liquid", scene: liquid, opacity: 0.9, matrix: { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 } },
    ] as unknown as SimonValue,
  ]) as string;
  assert.ok(composite.startsWith("<svg"));
  assert.match(composite, /data-layer="trails"/);
  assert.match(composite, /data-layer="liquid"/);
  assert.ok(composite.length < 200_000);

  const proj = projectPureLibraryModule(
    BABY_GRAPHICS_LIBRARY,
    { domains: ["graphics"] },
    BABY_GRAPHICS_OVERLAYS,
  );
  for (const fn of MATERIAL_FUNCTIONS) {
    const symbolId = `baby.graphics#${fn.name}`;
    const entry = proj.entries.find((candidate) => candidate.symbolId === symbolId);
    assert.ok(entry, `${symbolId} catalogue entry`);
    assert.deepEqual(entry!.domains, ["graphics"]);
    assert.ok(entry!.roles.includes("material"));
    assert.equal(entry!.authority.kind, "pure");
    assert.equal(entry!.authority.requiresGrant, false);
    const contract = proj.contracts.get(symbolId);
    assert.ok(contract);
    for (const param of contract!.params) {
      assert.ok(param.meaning.length > 0 && param.meaning !== `${param.name} input`, `${fn.name}.${param.name} meaning`);
      assert.ok(param.constraints.length > 0, `${fn.name}.${param.name} constraints`);
    }
    assert.ok(contract!.failureCodes.includes("INVALID_ARGUMENT"));
    const doc = BABY_GRAPHICS_DOCS.find((candidate) => candidate.symbolId === symbolId);
    assert.ok(doc, `${symbolId} doc`);
    assert.ok(doc!.examples.length >= 1, `${symbolId} paired example`);
    for (const ex of doc!.examples) assert.ok(BABY_GRAPHICS_EXAMPLES.includes(ex));
  }
});

test("committed material evidence records 3 states, feedback, checkpoint and timing/memory", () => {
  const report = JSON.parse(readFileSync(
    "examples/baby/graphics/out/material/material-evidence.json", "utf8",
  )) as {
    contract: string;
    silent: boolean;
    controls: unknown[];
    states: Array<{ name: string; elements: number; svgSha256: string; stateJsonBytes: number }>;
    distinctStateSvgHashes: number;
    feedback: {
      steps: number; historyCount: number; historyFrames: number;
      checkpointRoundtripIdentical: boolean; restoredRenderIdentical: boolean; resetTrailsZero: boolean;
      compositeBytes: number; checkpointChars: number; liquidElements: number; trailElements: number;
    };
    measurements: Array<{ grid: string; cells: number; steps: number; stepMsTotal: number; stateJsonBytes: number; renderElements: number }>;
  };
  assert.equal(report.contract, "baby.graphics.material_liquid_light_evidence.v1");
  assert.equal(report.silent, true);
  assert.equal(report.controls.length, 5);
  assert.equal(report.states.length, 3);
  assert.equal(report.distinctStateSvgHashes, 3);
  for (const s of report.states) {
    assert.ok(s.elements > 0 && s.elements <= 400);
    assert.ok(s.svgSha256.startsWith("sha256:"));
    assert.ok(s.stateJsonBytes > 0 && s.stateJsonBytes < 100000);
    assert.ok(existsSync(`examples/baby/graphics/out/material/state-${s.name}.svg`));
  }
  assert.equal(report.feedback.steps, 15);
  assert.equal(report.feedback.historyFrames, 4);
  assert.equal(report.feedback.checkpointRoundtripIdentical, true);
  assert.equal(report.feedback.restoredRenderIdentical, true);
  assert.equal(report.feedback.resetTrailsZero, true);
  assert.ok(report.feedback.compositeBytes > 0 && report.feedback.compositeBytes < 400000);
  assert.ok(report.feedback.checkpointChars > 0 && report.feedback.checkpointChars < 500000);
  assert.ok(existsSync("examples/baby/graphics/out/material/feedback.svg"));
  assert.ok(existsSync("examples/baby/graphics/out/material/material-checkpoint.json"));
  assert.deepEqual(report.measurements.map((m) => m.grid), ["24x16", "32x32"]);
  for (const m of report.measurements) {
    assert.equal(m.steps, 20);
    assert.ok(m.stepMsTotal > 0 && Number.isFinite(m.stepMsTotal));
    assert.ok(m.stateJsonBytes > 0 && m.stateJsonBytes < 100000);
    assert.ok(m.renderElements <= 400);
  }
});
test("material checkpoint is portable through the accepted cartridge schema", () => {
  let field = materialFieldCreate(8, 6, 606, 0.5);
  let trails = materialTrailsCreate(field);
  let history = materialHistoryCreate(field, 2);
  field = materialStep(field, controls(), [{ x: 0.5, y: 0.5, radius: 0.2, ink: 0.6, heat: 0.3, force: 0.4 }]);
  trails = materialTrailsStep(trails, field, 0.75);
  history = materialHistoryPush(history, field);
  const cp = materialCheckpointCreate(field, trails, history);
  assertNoTransientHandles(cp);
  const cart = {
    schema: CARTRIDGE_SCHEMA_VERSION,
    metadata: { title: "Material checkpoint", author: "Graphics", license: "MIT", version: "0.1.0", frameworks: ["baby.graphics"] },
    source: "on go() -> num { 1 }",
    modules: [],
    libraries: [],
    capabilities: { required: [] as string[] },
    presentation: { entryEvent: "go", role: "pure" as const, canvas: { width: 64, height: 64 } },
    seed: cp.field.seed,
    initialState: cp,
    assets: {},
  };
  const exported = exportCartridge(cart);
  assert.equal(exported.ok, true);
  if (!exported.ok) return;
  const reparsed = importCartridge(exported.json);
  assert.equal(reparsed.ok, true);
  if (!reparsed.ok) return;
  const inspected = inspectCartridge(exported.json);
  assert.equal(inspected.ok, true);
  const restored = materialCheckpointImport(JSON.stringify(reparsed.cartridge.initialState)) as unknown as typeof cp;
  assert.deepEqual(restored, cp);
  assert.equal(materialCheckpointExport(restored), materialCheckpointExport(cp));
});
test("F01 style gate rejects inherited object names with structured errors for both renderers", () => {
  const field = materialFieldCreate(8, 6, 7, 0.4);
  const trails = materialTrailsCreate(field);
  for (const style of ["constructor", "toString", "__proto__"]) {
    assert.throws(
      () => materialLiquidLight(field, style, 320, 240),
      (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT" && /style/.test(e.message),
      `liquid_light style ${style} must fail closed`,
    );
    assert.throws(
      () => materialTrailsScene(trails, field, style, 320, 240),
      (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT" && /style/.test(e.message),
      `trails_scene style ${style} must fail closed`,
    );
  }
});

test("F02 sparse gesture and history arrays reject holes with structured errors", () => {
  const field = materialFieldCreate(8, 6, 7, 0.4);
  const target = field.density.length;
  assert.equal(target, 48);
  const gesture = { x: 0.5, y: 0.5, radius: 0.2, ink: 0.5, heat: 0.5, force: 0.5 };
  const sparseGestures: unknown[] = new Array(2);
  sparseGestures[0] = gesture;
  assert.throws(
    () => materialStep(field, controls(), sparseGestures as unknown as SimonValue),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT" && /sparse hole/.test(e.message),
  );
  const sparseSingle: unknown[] = new Array(1);
  assert.throws(
    () => materialStep(field, controls(), sparseSingle as unknown as SimonValue),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT" && /sparse hole/.test(e.message),
  );

  const trails = materialTrailsCreate(field);
  const history = materialHistoryCreate(field, 2);
  const sparseFrames: unknown[] = new Array(2);
  sparseFrames[0] = field;
  const sparseHistory = { ...(history as unknown as Record<string, unknown>), frames: sparseFrames };
  assert.throws(
    () => materialHistoryPush(sparseHistory, field),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT" && /sparse hole/.test(e.message),
  );
  assert.throws(
    () => materialHistoryReset(sparseHistory),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT" && /sparse hole/.test(e.message),
  );
  assert.throws(
    () => materialCheckpointCreate(field, trails, sparseHistory),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT" && /sparse hole/.test(e.message),
  );
  const nullHistory = { ...(history as unknown as Record<string, unknown>), frames: [null] };
  assert.throws(
    () => materialCheckpointImport(JSON.stringify({
      contract: "baby.graphics.material_checkpoint.v1", field, trails, history: nullHistory,
    })),
    (e: unknown) => e instanceof DataBoundaryError && e.code === "INVALID_ARGUMENT",
  );
});

test("F03 material ops meter work proportionately when evaluator supplies fuel/alloc", () => {
  let fuel = 0;
  let allocations = 0;
  const meterCtx = {
    burnFuel: (n = 1) => { fuel += n; },
    alloc: (n = 1) => { allocations += n; },
    limits: DEFAULT_LIMITS,
  } as PureFnContext;
  const fieldFn = named(MATERIAL_FUNCTIONS, "gfx.material_field_create");
  const field = fieldFn.impl([8, 8, 5, 0.4], meterCtx) as unknown as {
    density: number[];
  };
  assert.ok(fuel > 0 && allocations > 0, "field create meters work");
  const createFuel = fuel;
  const createAlloc = allocations;
  assert.ok(createFuel >= field.density.length);
  assert.ok(createAlloc >= field.density.length);

  fuel = 0;
  allocations = 0;
  const stepFn = named(MATERIAL_FUNCTIONS, "gfx.material_step");
  stepFn.impl([field as unknown as SimonValue, controls() as unknown as SimonValue, [] as unknown as SimonValue], meterCtx);
  assert.ok(fuel >= field.density.length * 6, `step fuel ${fuel} proportional to cells`);
  assert.ok(allocations >= field.density.length * 4, `step alloc ${allocations} proportional to cells`);

  const controlsFn = named(MATERIAL_FUNCTIONS, "gfx.material_controls");
  fuel = 0;
  allocations = 0;
  const list = controlsFn.impl([], meterCtx) as unknown as unknown[];
  assert.equal(list.length, 5);
  assert.ok(fuel >= 5 && allocations >= 5, "descriptor emission metered");

  // lightweight empty context (unit-test legacy stub) remains safe
  const ctl = named(MATERIAL_FUNCTIONS, "gfx.material_controls");
  assert.equal((ctl.impl([], ctx) as unknown as unknown[]).length, 5);
});
