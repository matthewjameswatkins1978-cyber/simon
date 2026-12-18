import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { build as esbuild } from "esbuild";
import {
  CARTRIDGE_SCHEMA_VERSION,
  createCartridgeAsset,
  createCartridgeModule,
  exportCartridge,
  exportSessionToCartridge,
  importCartridge,
  inspectCartridge,
  loadCartridge,
  loadCartridgeIntoSession,
  SimonCartridge,
  validateCartridge,
} from "../src/cartridge/index.js";
import { DEFAULT_LIMITS } from "../src/core/index.js";
import { CONSOLE_MANIFEST, createConsoleHost } from "../src/host/console-capabilities.js";
import { createSessionManager } from "../src/repl/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";

const ORBIT_PATH = path.resolve("examples/cartridges/harmonic_orbit.cartridge.json");

test("harmonic_orbit cartridge imports, exports, and inspects deterministically without executing effects", () => {
  const rawJson = fs.readFileSync(ORBIT_PATH, "utf8");
  const imp1 = importCartridge(rawJson);
  assert.equal(imp1.ok, true);
  if (!imp1.ok) return;

  const exp = exportCartridge(imp1.cartridge);
  assert.equal(exp.ok, true);
  if (!exp.ok) return;

  const imp2 = importCartridge(exp.json);
  assert.equal(imp2.ok, true);
  if (!imp2.ok) return;
  assert.equal(imp1.digest, imp2.digest);
  assert.equal(imp1.digest, exp.digest);

  const insp = inspectCartridge(rawJson);
  assert.equal(insp.ok, true);
  if (!insp.ok) return;
  assert.equal(insp.inspection.metadata.title, "Harmonic Orbit");
  assert.equal(insp.inspection.presentation.entryEvent, "frame");
  assert.equal(insp.inspection.modules.length, 1);
  assert.equal(insp.inspection.modules[0]!.moduleId, "orbit.palette");
  assert.equal(insp.inspection.assets.length, 1);
  assert.equal(insp.inspection.assets[0]!.name, "scale_preset");
  assert.equal(insp.inspection.seed, 42);
});

test("portable cartridge moves between standalone Creative Console host and REPL Session host reproducibly", () => {
  const rawJson = fs.readFileSync(ORBIT_PATH, "utf8");

  // Host 1: Standalone Creative Console host
  const consoleHost = createConsoleHost();
  const loadRes = loadCartridge(rawJson, {
    manifest: consoleHost.manifest,
    grants: consoleHost.grants,
    executors: consoleHost.executors,
    libraries: ALL_STD_LIBRARIES,
  });
  assert.equal(loadRes.ok, true);
  if (!loadRes.ok) return;

  // Loading must execute ZERO host effects
  assert.equal(consoleHost.shapes.length, 0);
  assert.equal(consoleHost.tones.length, 0);

  // Run 2 frames on Console host
  const f1 = loadRes.loaded.runEvent("frame", { degree: 0 }, loadRes.loaded.initialState);
  assert.equal(f1.plan.ok, true);
  assert.equal(f1.outcome?.status, "ok");
  if (!f1.plan.ok) return;
  const f2 = loadRes.loaded.runEvent("frame", { degree: 2 }, f1.plan.state);
  assert.equal(f2.plan.ok, true);
  assert.equal(f2.outcome?.status, "ok");
  assert.equal(consoleHost.shapes.length, 2); // console.clear resets shapes, leaving line+circle from frame 2
  assert.equal(consoleHost.tones.length, 2);

  // Host 2: REPL SessionManager (console profile)
  const replConsole = createConsoleHost();
  const manager = createSessionManager({
    grants: replConsole.grants,
    executors: replConsole.executors,
  });
  const loadedSess = loadCartridgeIntoSession(manager, rawJson, {
    manifest: CONSOLE_MANIFEST,
    grants: replConsole.grants,
    executors: replConsole.executors,
    libraries: ALL_STD_LIBRARIES,
  });
  assert.equal(loadedSess.ok, true);
  if (!loadedSess.ok) return;

  // Loading into REPL executes ZERO host effects
  assert.equal(replConsole.shapes.length, 0);
  assert.equal(replConsole.tones.length, 0);

  // Execute frame 1 & frame 2 in REPL
  const r1 = manager.handle({
    requestId: "r-frame-1",
    sessionId: loadedSess.sessionId,
    expectedRevision: loadedSess.revision,
    operation: "plan",
    arguments: { event: "frame", payload: { degree: 0 }, state: loadRes.loaded.initialState, execute: true },
  });
  assert.equal(r1.status, "ok");
  const r2 = manager.handle({
    requestId: "r-frame-2",
    sessionId: loadedSess.sessionId,
    expectedRevision: loadedSess.revision,
    operation: "plan",
    arguments: { event: "frame", payload: { degree: 2 }, state: r1.value, execute: true },
  });
  assert.equal(r2.status, "ok");

  // Reproducible behaviour across both hosts
  assert.deepEqual(r1.actions, f1.plan.actions);
  assert.deepEqual(replConsole.shapes, consoleHost.shapes);
  assert.deepEqual(replConsole.tones, consoleHost.tones);

  // Export back from REPL session to a valid cartridge
  const reExported = exportSessionToCartridge(manager, loadedSess.sessionId, {
    metadata: loadRes.loaded.cartridge.metadata,
    presentation: loadRes.loaded.cartridge.presentation,
    capabilities: loadRes.loaded.cartridge.capabilities,
    seed: loadRes.loaded.seed,
    initialState: loadRes.loaded.initialState,
    assets: loadRes.loaded.assets,
    modules: loadRes.loaded.cartridge.modules,
  });
  assert.equal(reExported.ok, true);
  if (reExported.ok) {
    const reLoaded = loadCartridge(reExported.json, {
      manifest: consoleHost.manifest,
      grants: consoleHost.grants,
      libraries: ALL_STD_LIBRARIES,
    });
    assert.equal(reLoaded.ok, true);
  }
});

test("rejects malformed JSON, unsupported versions, forbidden keys, hash mismatches, and oversized assets", () => {
  const base = importCartridge(fs.readFileSync(ORBIT_PATH, "utf8"));
  assert.equal(base.ok, true);
  if (!base.ok) return;
  const valid = base.cartridge;

  // Malformed JSON
  const badJson = importCartridge("{not valid json");
  assert.equal(badJson.ok, false);
  if (!badJson.ok) assert.equal(badJson.code, "INVALID_JSON");

  // Prototype pollution key
  const protoJson = '{"schema":"simon.cartridge.v1","__proto__":{"polluted":true}}';
  const badProto = importCartridge(protoJson);
  assert.equal(badProto.ok, false);
  if (!badProto.ok) assert.equal(badProto.code, "FORBIDDEN_KEY");

  // Unsupported version
  const badVer = validateCartridge({ ...valid, schema: "simon.cartridge.v99" });
  assert.equal(badVer.ok, false);
  if (!badVer.ok) assert.equal(badVer.code, "UNSUPPORTED_VERSION");

  // Mismatched module hash
  const badMod = validateCartridge({
    ...valid,
    modules: [{ ...valid.modules[0]!, sourceDigest: "sha256:0000" }],
  });
  assert.equal(badMod.ok, false);
  if (!badMod.ok) assert.equal(badMod.code, "MODULE_HASH_MISMATCH");

  // Mismatched asset hash
  const badAssetHash = validateCartridge({
    ...valid,
    assets: {
      ...valid.assets,
      scale_preset: { ...valid.assets.scale_preset!, sha256: "sha256:deadbeef" },
    },
  });
  assert.equal(badAssetHash.ok, false);
  if (!badAssetHash.ok) assert.equal(badAssetHash.code, "ASSET_HASH_MISMATCH");

  // Oversized asset
  const bigAsset = createCartridgeAsset("text/plain", "utf8", "x".repeat(40_000));
  const badAssetSize = validateCartridge({
    ...valid,
    assets: { big: bigAsset },
  });
  assert.equal(badAssetSize.ok, false);
  if (!badAssetSize.ok) assert.equal(badAssetSize.code, "ASSET_TOO_LARGE");

  // Oversized raw cartridge before JSON.parse
  const hugeRaw = importCartridge(" ".repeat(300_000));
  assert.equal(hugeRaw.ok, false);
  if (!hugeRaw.ok) assert.equal(hugeRaw.code, "CARTRIDGE_TOO_LARGE");
});

test("rejects unauthorized capabilities, authority smuggling, missing dependencies, and limit escalation", () => {
  const base = importCartridge(fs.readFileSync(ORBIT_PATH, "utf8"));
  assert.equal(base.ok, true);
  if (!base.ok) return;
  const valid = base.cartridge;
  const consoleHost = createConsoleHost();

  // Unauthorized capability: grant only console.clear, withhold console.play_tone
  const denied = loadCartridge(valid, {
    manifest: consoleHost.manifest,
    grants: {
      allowedCapabilities: new Set(["console.clear", "console.draw_line", "console.draw_circle"]),
      maxActions: 64,
      maxPayloadBytes: 65536,
    },
    libraries: ALL_STD_LIBRARIES,
  });
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.code, "UNAUTHORIZED_CAPABILITY");

  // Authority smuggling: program calls console.play_tone without declaring it in capabilities
  const smuggled: SimonCartridge = {
    ...valid,
    capabilities: { required: ["console.clear", "console.draw_line", "console.draw_circle"] },
  };
  const smuggleRes = loadCartridge(smuggled, {
    manifest: consoleHost.manifest,
    grants: consoleHost.grants,
    libraries: ALL_STD_LIBRARIES,
  });
  assert.equal(smuggleRes.ok, false);
  if (!smuggleRes.ok) assert.equal(smuggleRes.code, "AUTHORITY_SMUGGLING");

  // Missing module dependency
  const missingDep: SimonCartridge = {
    ...valid,
    modules: [],
  };
  const depRes = loadCartridge(missingDep, {
    manifest: consoleHost.manifest,
    grants: consoleHost.grants,
    libraries: ALL_STD_LIBRARIES,
  });
  assert.equal(depRes.ok, false);
  if (!depRes.ok) assert.equal(depRes.code, "MISSING_DEPENDENCY");

  // Missing optional library
  const missingLib: SimonCartridge = {
    ...valid,
    libraries: ["std.music_voicing"],
  };
  const libRes = loadCartridge(missingLib, {
    manifest: consoleHost.manifest,
    grants: consoleHost.grants,
    libraries: ALL_STD_LIBRARIES,
  });
  assert.equal(libRes.ok, false);
  if (!libRes.ok) assert.equal(libRes.code, "MISSING_LIBRARY");

  // Resource limit non-escalation: requesting maxFuel: 999999999 is clamped to host DEFAULT_LIMITS.maxFuel
  const escalated: SimonCartridge = {
    ...valid,
    resources: { maxFuel: 999_999_999, maxAllocations: 999_999_999 },
    modules: [createCartridgeModule("orbit.palette", "1.0.0", valid.modules[0]!.source)],
  };
  const clampedLoad = loadCartridge(escalated, {
    manifest: consoleHost.manifest,
    grants: consoleHost.grants,
    libraries: ALL_STD_LIBRARIES,
  });
  assert.equal(clampedLoad.ok, true);
  if (clampedLoad.ok) {
    assert.equal(clampedLoad.loaded.effectiveLimits.maxFuel, DEFAULT_LIMITS.maxFuel);
    assert.equal(clampedLoad.loaded.effectiveLimits.maxAllocations, DEFAULT_LIMITS.maxAllocations);
  }
});

test("cartridge module preserves browser+Node purity and stays excluded from core/stdlib bundles", async () => {
  for (const file of fs.readdirSync("src/cartridge").filter((f) => f.endsWith(".ts"))) {
    const content = fs.readFileSync(path.join("src/cartridge", file), "utf8");
    assert.equal(/from\s+["']node:/.test(content), false, `${file} must not import node:*`);
    assert.equal(/\beval\s*\(/.test(content), false, `${file} must not call eval()`);
    assert.equal(/\bnew\s+Function\b/.test(content), false, `${file} must not use new Function`);
  }

  for (const entryPoint of ["src/embedded.ts", "src/runtime.ts", "src/core-host.ts", "src/stdlib/index.ts"]) {
    const res = await esbuild({
      entryPoints: [entryPoint],
      bundle: true,
      minify: true,
      format: "esm",
      platform: "browser",
      write: false,
    });
    assert.equal(res.outputFiles[0]!.text.includes("simon.cartridge.v1"), false, `${entryPoint} must not bundle cartridge`);
  }
});
