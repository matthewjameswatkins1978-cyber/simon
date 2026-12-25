import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { check } from "../src/core/checker.js";
import { plan } from "../src/core/eval.js";
import { REFERENCE_MANIFEST, createCombinedReferenceHost } from "../src/host/reference-capabilities.js";
import { run } from "../src/host/minimal.js";
import { importCartridge, validateCartridge } from "../src/cartridge/index.js";

test("TerraBat core: snapshot boundary refuses hidden accessors/reserved keys before tag lookup with zero getter effects", () => {
  const checked = check(
    `on go(e: { x: num }) -> { state: num, actions: list<action> } { { state: e.x, actions: [] } }`,
    { manifest: REFERENCE_MANIFEST }
  );
  assert.equal(checked.status, "valid");

  // Hidden non-enumerable __simon getter on event payload used to be invoked by
  // isActionValue before plain-data checks; it must be refused untouched.
  let getterCalls = 0;
  const eventWithHiddenGetter: Record<string, unknown> = { x: 1 };
  Object.defineProperty(eventWithHiddenGetter, "__simon", {
    enumerable: false,
    get() {
      getterCalls++;
      return "unit";
    },
  });
  const pGetter = plan(checked, "go", eventWithHiddenGetter, null);
  assert.equal(pGetter.ok, false);
  if (!pGetter.ok) {
    assert.equal(pGetter.error.code, "ACCESSOR_FORBIDDEN");
    assert.match(pGetter.error.message, /__simon/);
  }
  assert.equal(getterCalls, 0, "hidden getter must never be invoked");

  // Hidden non-enumerable data property is not silently ignored.
  const hiddenData: Record<string, unknown> = { x: 1 };
  Object.defineProperty(hiddenData, "hidden", { enumerable: false, value: 1 });
  const pHidden = plan(checked, "go", hiddenData, null);
  assert.equal(pHidden.ok, false);
  if (!pHidden.ok) {
    assert.equal(pHidden.error.code, "INVALID_INPUT");
    assert.match(pHidden.error.message, /hidden non-enumerable/);
  }

  // Hidden reserved key (data) fails closed as a forbidden key.
  const hiddenReserved: Record<string, unknown> = { x: 1 };
  Object.defineProperty(hiddenReserved, "__simon", { enumerable: false, value: "unit" });
  const pReserved = plan(checked, "go", hiddenReserved, null);
  assert.equal(pReserved.ok, false);
  if (!pReserved.ok) assert.equal(pReserved.error.code, "FORBIDDEN_KEY");

  // Host run() path: data.emit argument with a hidden __simon getter must be
  // refused before the getter runs and produce invalid_plan with zero effects.
  const host = createCombinedReferenceHost();
  let argGetterCalls = 0;
  const payload: Record<string, unknown> = { label: "x", value: 1 };
  Object.defineProperty(payload, "__simon", {
    enumerable: false,
    get() {
      argGetterCalls++;
      return "unit";
    },
  });
  const outcome = run(
    { ok: true, actions: [{ capability: "data.emit", version: "1", args: ["ch", payload] }] },
    host.manifest,
    host.grants,
    host.executors
  );
  assert.equal(outcome.status, "invalid_plan");
  assert.equal(outcome.executedCount, 0);
  assert.equal(argGetterCalls, 0, "data.emit hidden getter must never be invoked");
  assert.ok(outcome.violations.some((v) => /accessor/i.test(v)), JSON.stringify(outcome.violations));

  // Hidden accessor on an expected field also never runs through the host path.
  let fieldGetterCalls = 0;
  const payload2: Record<string, unknown> = { value: 1 };
  Object.defineProperty(payload2, "label", {
    enumerable: false,
    get() {
      fieldGetterCalls++;
      return "x";
    },
  });
  const outcome2 = run(
    { ok: true, actions: [{ capability: "data.emit", version: "1", args: ["ch", payload2] }] },
    host.manifest,
    host.grants,
    host.executors
  );
  assert.equal(outcome2.status, "invalid_plan");
  assert.equal(fieldGetterCalls, 0);
});

test("TerraBat core: validateCartridge/importCartridge fail closed on cyclic/deep invalid graphs without throwing RangeError", () => {
  const orbitPath = "examples/cartridges/harmonic_orbit.cartridge.json";
  const base = JSON.parse(fs.readFileSync(orbitPath, "utf8")) as Record<string, unknown>;

  // ~10 KB serialized initialState with 5000 nested arrays: previously
  // validateCartridge proceeded to canonicalJsonString and threw RangeError.
  const deepJson = "[".repeat(5000) + "0" + "]".repeat(5000);
  const rawText = JSON.stringify({ ...base, initialState: "__DEEP_PLACEHOLDER__" }).replace(
    '"__DEEP_PLACEHOLDER__"',
    deepJson
  );
  assert.ok(rawText.length >= 10_000);
  const imported = importCartridge(rawText);
  assert.equal(imported.ok, false);
  if (!imported.ok) {
    assert.equal(imported.code, "INVALID_SCHEMA");
    assert.match(imported.message, /depth/i);
  }

  let deep: unknown = 0;
  for (let i = 0; i < 5000; i++) deep = [deep];
  const deepResult = validateCartridge({ ...base, initialState: deep });
  assert.equal(deepResult.ok, false);
  if (!deepResult.ok) {
    assert.equal(deepResult.code, "INVALID_SCHEMA");
    assert.match(deepResult.message, /depth/i);
  }

  const cyclic: Record<string, unknown> = {};
  cyclic.self = cyclic;
  const cyclicResult = validateCartridge({ ...base, initialState: cyclic });
  assert.equal(cyclicResult.ok, false);
  if (!cyclicResult.ok) {
    assert.equal(cyclicResult.code, "INVALID_SCHEMA");
    assert.match(cyclicResult.message, /Cyclic/i);
  }

  // Accessor in initialState is rejected without invoking it.
  let getterCalls = 0;
  const getterState: Record<string, unknown> = {};
  Object.defineProperty(getterState, "x", {
    enumerable: true,
    get() {
      getterCalls++;
      return 1;
    },
  });
  const getterResult = validateCartridge({ ...base, initialState: getterState });
  assert.equal(getterResult.ok, false);
  assert.equal(getterCalls, 0);
  if (!getterResult.ok) assert.equal(getterResult.code, "INVALID_SCHEMA");
});
