import test from "node:test";
import assert from "node:assert/strict";

import { check } from "../src/core/checker.js";
import { plan } from "../src/core/eval.js";
import { REFERENCE_MANIFEST } from "../src/host/reference-capabilities.js";
import { BABY_GRAPHICS_LIBRARY } from "../src/baby/graphics/index.js";
import { materialFieldCreate, materialStep } from "../src/baby/graphics/material.js";

const LIBRARIES = [BABY_GRAPHICS_LIBRARY];
const CONTROLS = { heat: 0.5, viscosity: 0.5, diffusion: 0.5, agitation: 0.5, flow: 0.5 };

const SINGLE_SOURCE = `on go() -> { state: list<num>, actions: list<action> } {
  let f = gfx.material_field_create(4, 4, 7, 0.5)
  let c = { heat: 0.5, viscosity: 0.5, diffusion: 0.5, agitation: 0.5, flow: 0.5 }
  let s = gfx.material_step(f, c, [])
  { state: s.density, actions: [] }
}`;

const REPEATED_SOURCE = `on go() -> { state: list<num>, actions: list<action> } {
  let f = gfx.material_field_create(4, 4, 7, 0.5)
  let c = { heat: 0.5, viscosity: 0.5, diffusion: 0.5, agitation: 0.5, flow: 0.5 }
  let s1 = gfx.material_step(f, c, [])
  let s2 = gfx.material_step(s1, c, [])
  let s3 = gfx.material_step(s2, c, [])
  let s4 = gfx.material_step(s3, c, [])
  { state: s4.density, actions: [] }
}`;

test("FINAL-MATERIAL-GATE: genuine SIMON source invokes material create/step deterministically with structured refusals", () => {
  const checked = check(SINGLE_SOURCE, { manifest: REFERENCE_MANIFEST, libraries: LIBRARIES });
  assert.equal(checked.status, "valid", `diagnostics: ${JSON.stringify(checked.diagnostics)}`);
  const p1 = plan(checked, "go", null, null);
  const p2 = plan(checked, "go", null, null);
  assert.equal(p1.ok, true);
  assert.equal(p2.ok, true);
  if (p1.ok && p2.ok) {
    assert.deepEqual(p1.state, p2.state, "real evaluator material output is deterministic across replays");
    const expected = materialStep(materialFieldCreate(4, 4, 7, 0.5), CONTROLS, []);
    assert.deepEqual(p1.state, expected.density, "SIMON evaluator state matches canonical material implementation");
    assert.equal((p1.state as number[]).length, 16);
    assert.ok(p1.metrics.fuelUsed > 0 && p1.metrics.allocationsUsed > 0, "material call meters real evaluator fuel/allocation");
  }

  const invalidWidth = check(
    `on go() -> { state: num, actions: list<action> } {
      let f = gfx.material_field_create(3, 4, 7, 0.5)
      { state: f.width, actions: [] }
    }`,
    { manifest: REFERENCE_MANIFEST, libraries: LIBRARIES }
  );
  assert.equal(invalidWidth.status, "valid");
  const invalidPlanned = plan(invalidWidth, "go", null, null);
  assert.equal(invalidPlanned.ok, false);
  if (!invalidPlanned.ok) {
    assert.equal(invalidPlanned.error.code, "INVALID_ARGUMENT");
    assert.match(invalidPlanned.error.message, /width must be an integer in \[4,40\]/);
  }

  const oversize = check(
    `on go() -> { state: num, actions: list<action> } {
      let f = gfx.material_field_create(40, 40, 7, 0.5)
      { state: f.width, actions: [] }
    }`,
    { manifest: REFERENCE_MANIFEST, libraries: LIBRARIES }
  );
  assert.equal(oversize.status, "valid");
  const oversizePlanned = plan(oversize, "go", null, null);
  assert.equal(oversizePlanned.ok, false);
  if (!oversizePlanned.ok) {
    assert.equal(oversizePlanned.error.code, "SIZE_LIMIT");
    assert.match(oversizePlanned.error.message, /above 1024/);
  }
});

test("FINAL-MATERIAL-GATE: cumulative repeated material calls exhaust actual maxFuel/maxAllocations (single allowed, repeated refused)", () => {
  const singleChecked = check(SINGLE_SOURCE, { manifest: REFERENCE_MANIFEST, libraries: LIBRARIES });
  const repeatedChecked = check(REPEATED_SOURCE, { manifest: REFERENCE_MANIFEST, libraries: LIBRARIES });
  assert.equal(singleChecked.status, "valid");
  assert.equal(repeatedChecked.status, "valid");

  const single = plan(singleChecked, "go", null, null);
  const repeated = plan(repeatedChecked, "go", null, null);
  assert.equal(single.ok, true);
  assert.equal(repeated.ok, true);
  if (!single.ok || !repeated.ok) return;
  assert.ok(repeated.metrics.fuelUsed > single.metrics.fuelUsed, "repeated material calls consume cumulative fuel");
  assert.ok(repeated.metrics.allocationsUsed > single.metrics.allocationsUsed, "repeated material calls consume cumulative allocations");

  // Budget between one material chain and the repeated chain; no generic range/loop overhead is involved.
  const fuelBudget = Math.floor((single.metrics.fuelUsed + repeated.metrics.fuelUsed) / 2);
  const allocBudget = Math.floor((single.metrics.allocationsUsed + repeated.metrics.allocationsUsed) / 2);
  assert.ok(fuelBudget > single.metrics.fuelUsed && fuelBudget < repeated.metrics.fuelUsed);
  assert.ok(allocBudget > single.metrics.allocationsUsed && allocBudget < repeated.metrics.allocationsUsed);

  const singleFuelOk = plan(singleChecked, "go", null, null, { maxFuel: fuelBudget });
  assert.equal(singleFuelOk.ok, true, "single material chain fits the fuel budget");
  const repeatedFuel = plan(repeatedChecked, "go", null, null, { maxFuel: fuelBudget });
  assert.equal(repeatedFuel.ok, false, "repeated material steps exhaust the real maxFuel budget");
  if (!repeatedFuel.ok) assert.equal(repeatedFuel.error.code, "FUEL_EXHAUSTED");

  const singleAllocOk = plan(singleChecked, "go", null, null, { maxAllocations: allocBudget });
  assert.equal(singleAllocOk.ok, true, "single material chain fits the allocation budget");
  const repeatedAlloc = plan(repeatedChecked, "go", null, null, { maxAllocations: allocBudget });
  assert.equal(repeatedAlloc.ok, false, "repeated material steps exhaust the real maxAllocations budget");
  if (!repeatedAlloc.ok) assert.equal(repeatedAlloc.error.code, "ALLOCATION_LIMIT");
});
