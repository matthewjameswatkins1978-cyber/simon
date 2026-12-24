import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { check } from "../src/core/checker.js";
import { plan } from "../src/core/eval.js";
import { DataBoundaryError } from "../src/core/data.js";
import { DEFAULT_LIMITS, type PureFnContext, type SimonValue } from "../src/core/types.js";
import { REFERENCE_MANIFEST } from "../src/host/reference-capabilities.js";
import { run } from "../src/host/minimal.js";
import { createIntegratedBabyEcosystem } from "../src/baby/registry.js";
import { createLibraryIndex, validateLibraryEcosystem } from "../src/library/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";

import { BABY_MATHS_LIBRARY } from "../src/baby/maths/index.js";
import { BABY_CONNECT_LIBRARY } from "../src/baby/connect/index.js";
import { ParamRegistry } from "../src/baby/connect/live/params.js";
import { STD_BABY_SOUND, BABY_SOUND_CONTRIBUTION } from "../src/baby/sound/index.js";
import { BABY_GRAPHICS_LIBRARY } from "../src/baby/graphics/index.js";
import { mkEl, mkScene } from "../src/baby/graphics/element.js";
import { liveBindings, liveEnvelopeValues, liveParamSnapshot } from "../src/baby/graphics/live.js";
import { createRealtimeEngine } from "../src/host/baby-sound-realtime-engine.js";
import {
  REALTIME_CONTROL_CAPABILITIES,
  REALTIME_CONTROL_CAPABILITY_NAMES,
  createRealtimeCapabilityExecutors,
  createRealtimeControlHost,
} from "../src/host/baby-sound-realtime-controls.js";

const ctx = (): PureFnContext => ({ burnFuel: () => {}, alloc: () => {}, limits: DEFAULT_LIMITS });
const fn = (library: { functions: readonly { name: string; impl: (args: readonly SimonValue[], c: PureFnContext) => SimonValue }[] }, name: string) => {
  const found = library.functions.find((f) => f.name === name);
  assert.ok(found, `missing callable ${name}`);
  return found!;
};

test("AI-first integrated: fresh client discovers all four frameworks through one shared catalogue", () => {
  const reg = createIntegratedBabyEcosystem();
  const report = validateLibraryEcosystem(reg.ecosystem, {
    pureLibraries: [...ALL_STD_LIBRARIES, ...reg.pureLibraries],
    manifests: reg.manifests,
    docs: reg.docs,
    executeExamples: true,
  });
  assert.equal(report.ok, true, JSON.stringify(report.issues));
  assert.equal(report.issues.filter((issue) => issue.severity === "error").length, 0);

  const index = createLibraryIndex(reg.ecosystem);
  const modules = index.listModules().map((m) => m.moduleId);
  for (const id of ["baby.maths", "baby.connect", "cap.baby.connect", "baby.sound", "cap.baby.sound", "baby.graphics"]) {
    assert.ok(modules.includes(id), `${id} module discoverable`);
  }

  const expected: readonly [string, string, boolean][] = [
    ["baby.maths", "maths.stats_quantile", false],
    ["baby.connect", "connect.envelope_priority", false],
    ["baby.graphics", "gfx.live_frame", false],
    ["baby.sound", "sound.preset_count", false],
    ["cap.baby.connect", "connect.midi.open", true],
    ["cap.baby.sound", "realtime.set_number", true],
  ];
  for (const [moduleId, name, requiresGrant] of expected) {
    const entry = reg.ecosystem.entries.find((e) => e.moduleId === moduleId && e.name === name);
    assert.ok(entry, `${moduleId}#${name} present in catalogue`);
    assert.match(entry.signature, /->/);
    assert.equal(entry.authority.requiresGrant, requiresGrant, `${moduleId}#${name} authority`);
    const hits = index.searchSymbols({ text: name, limit: 10 });
    assert.ok(hits.some((hit) => hit.entry.symbolId === entry.symbolId), `${name} searchable`);
  }
  assert.equal(reg.ecosystem.entries.filter((e) => e.moduleId === "cap.baby.connect").length, 7);
  assert.equal(
    reg.ecosystem.entries.filter((e) => e.moduleId === "cap.baby.sound").length,
    REALTIME_CONTROL_CAPABILITIES.length
  );
  assert.ok(reg.docs.has("baby.maths#maths.stats_quantile"));
  assert.ok(reg.docs.size >= 24);
});

test("AI-first Maths: SIMON callable invocation, inspect, structured refusal and deterministic replay", () => {
  const source = `on go() -> { state: num, actions: list<action> } {
    let q = maths.stats_quantile([12, 18, 21, 30, 36], 0.5)
    { state: q, actions: [] }
  }`;
  const checked = check(source, { manifest: REFERENCE_MANIFEST, libraries: [BABY_MATHS_LIBRARY] });
  assert.equal(checked.status, "valid");
  const p1 = plan(checked, "go", null, null);
  const p2 = plan(checked, "go", null, null);
  assert.equal(p1.ok, true);
  assert.equal(p2.ok, true);
  if (p1.ok && p2.ok) {
    assert.equal(p1.state, 21);
    assert.equal(p2.state, 21);
    assert.equal(p1.revision, p2.revision, "deterministic replay revision");
  }

  const wrongType = check(
    `on go() -> { state: num, actions: list<action> } { { state: maths.stats_quantile("oops", 0.5), actions: [] } }`,
    { manifest: REFERENCE_MANIFEST, libraries: [BABY_MATHS_LIBRARY] }
  );
  assert.notEqual(wrongType.status, "valid");
  const unknownOp = check(
    `on go() -> { state: num, actions: list<action> } { { state: maths.nonexistent_op(1), actions: [] } }`,
    { manifest: REFERENCE_MANIFEST, libraries: [BABY_MATHS_LIBRARY] }
  );
  assert.notEqual(unknownOp.status, "valid");
  assert.throws(
    () => fn(BABY_MATHS_LIBRARY, "maths.stats_quantile").impl([[1, 2, 3], 1.5], ctx()),
    (error: unknown) => error instanceof DataBoundaryError && error.code === "RANGE"
  );
});

test("AI-first Sound: real pure callable + grant-refused and accepted SIMON host action + inspect/change/restore", () => {
  const soundSource = `on go() -> { state: num, actions: list<action> } {
    { state: sound.preset_count(), actions: [] }
  }`;
  const soundChecked = check(soundSource, { manifest: REFERENCE_MANIFEST, libraries: [STD_BABY_SOUND] });
  assert.equal(soundChecked.status, "valid");
  const soundPlanned = plan(soundChecked, "go", null, null);
  assert.equal(soundPlanned.ok, true);
  if (soundPlanned.ok) assert.equal(soundPlanned.state, 48);

  const soundManifest = BABY_SOUND_CONTRIBUTION.capabilities!;
  const engine = createRealtimeEngine({
    sampleRate: 16_000,
    maxBlockFrames: 128,
    maxVoices: 4,
    patchId: "house_synth",
    sampleAssets: { keys: { samples: new Float32Array(256).fill(0.1), sampleRate: 16_000, rootNote: 60 } },
    effects: {
      inserts: [{ type: "svf", id: "ins" }],
      sends: { hall: { chain: [{ type: "reverb", id: "rev" }] } },
      master: [{ type: "dynamics", id: "dyn" }, { type: "tape", id: "tape" }],
    },
  });
  const executors = createRealtimeCapabilityExecutors(engine);
  const emptyGrants = { allowedCapabilities: new Set<string>(), allowedEffects: new Set<string>(), maxActions: 8, maxPayloadBytes: 4096 };
  const fullGrants = {
    allowedCapabilities: new Set(soundManifest.capabilities.keys()),
    allowedEffects: new Set(["sound_realtime", "control"]),
    maxActions: 16,
    maxPayloadBytes: 8192,
  };
  const actionSource = `on go() -> list<action> {
    [realtime.set_number("master.gain", 0.5), realtime.get_control("master.gain")]
  }`;
  const actionChecked = check(actionSource, { manifest: soundManifest });
  assert.equal(actionChecked.status, "valid");
  const actionPlanned = plan(actionChecked, "go", null, null);
  assert.equal(actionPlanned.ok, true);
  const denied = run(actionPlanned, soundManifest, { ...emptyGrants }, executors);
  assert.equal(denied.status, "denied");
  assert.equal(denied.executedCount, 0);
  assert.equal(engine.getControl("master.gain"), 1, "grant refusal leaves engine unchanged");
  const accepted = run(actionPlanned, soundManifest, { ...fullGrants }, executors);
  assert.equal(accepted.status, "ok");
  assert.equal(accepted.executedCount, 2);
  assert.equal(engine.getControl("master.gain"), 0.5);

  const host = createRealtimeControlHost(engine, fullGrants);
  assert.ok(host.listControls().length > 80);
  assert.equal(host.getControl("master.gain"), 0.5);
  assert.equal(host.setControl("master.gain", 1).after, 1, "restore original value");
  assert.throws(() => host.getControl("nope.control"), /unknown control/);
  const limited = createRealtimeControlHost(engine, {
    allowedCapabilities: new Set([REALTIME_CONTROL_CAPABILITY_NAMES.get]),
    allowedEffects: new Set(["sound_realtime"]),
    maxActions: 5,
    maxPayloadBytes: 4096,
  });
  assert.equal(limited.getControl("master.gain"), 1);
  assert.throws(() => limited.setControl("master.gain", 0.25), /not granted/);
  assert.throws(() => limited.getEngineState(), /not granted/);
});

test("AI-first Connect: SIMON pure ops, structured refusals, shared ParamRegistry inspect/change/restore", () => {
  const source = `on go() -> { state: { ok: bool, priority: num, error: text }, actions: list<action> } {
    { state: connect.envelope_priority("mute"), actions: [] }
  }`;
  const checked = check(source, { manifest: REFERENCE_MANIFEST, libraries: [BABY_CONNECT_LIBRARY] });
  assert.equal(checked.status, "valid");
  const planned = plan(checked, "go", null, null);
  assert.equal(planned.ok, true);
  if (planned.ok) assert.deepEqual(planned.state, { ok: true, priority: 0, error: "" });

  const priority = fn(BABY_CONNECT_LIBRARY, "connect.envelope_priority").impl(["wobble"], ctx()) as {
    ok: boolean;
    error: string;
  };
  assert.equal(priority.ok, false);
  assert.match(priority.error, /unknown kind 'wobble'/);
  const mask = fn(BABY_CONNECT_LIBRARY, "connect.mask_frame").impl([128, 128], ctx()) as { ok: boolean; error: string };
  assert.equal(mask.ok, false);

  const spec = {
    id: "sound.cutoff",
    label: "Cutoff",
    kind: "continuous" as const,
    unit: "Hz",
    min: 20,
    max: 20000,
    defaultValue: 1200,
    disconnectPolicy: "safe-default" as const,
  };
  const registry = new ParamRegistry();
  registry.register(spec);
  assert.equal(registry.discover("cutoff").length, 1);
  assert.equal(registry.require("sound.cutoff").value, 1200);
  assert.equal(registry.apply("sound.cutoff", 2000), 2000);
  assert.equal(registry.require("sound.cutoff").value, 2000);

  const snapshot = registry.exportSnapshot();
  const rebuilt = ParamRegistry.fromSnapshot(snapshot);
  assert.equal(rebuilt.ok, true);
  if (rebuilt.ok) {
    assert.equal(rebuilt.registry.require("sound.cutoff").value, 1200, "snapshot preserves spec defaults");
    assert.equal(rebuilt.registry.apply("sound.cutoff", 2000), 2000);
    assert.equal(rebuilt.registry.apply("sound.cutoff", 1200), 1200, "restore baseline value");
  }
  assert.equal(registry.apply("sound.cutoff", 1200), 1200, "restore live registry baseline");
  assert.throws(() => registry.require("missing.param"), /no registered parameter/);
  assert.throws(() => registry.register({ ...spec, id: "bad.range", min: 10, max: 5 }), /min\/max|INVALID_PARAM/);
});

test("AI-first Graphics: live params through Connect registry, apply/refuse/restore, canonical envelope fixture", () => {
  const base = mkScene("#f3eddf", [
    mkEl({ shape: "circle", cx: 200, cy: 300, r: 40, fill: "#244d68", opacity: 0.9 }),
    mkEl({ shape: "rect", x: 100, y: 500, width: 220, height: 80, fill: "#a9432d", opacity: 0.6 }),
  ]) as unknown as SimonValue;

  const bindings = liveBindings(base);
  assert.deepEqual(bindings.map((b) => b.id), [
    "graphics.element.0.opacity",
    "graphics.element.0.radius",
    "graphics.element.1.opacity",
  ]);
  const snapshot = liveParamSnapshot(base);
  const asConnectRegistry = ParamRegistry.fromSnapshot(snapshot);
  assert.equal(asConnectRegistry.ok, true, "Graphics live params validate as Connect ParamRegistry snapshot");

  const applyFn = fn(BABY_GRAPHICS_LIBRARY, "gfx.live_scene_apply");
  const applied = applyFn.impl(
    [base, [{ id: "graphics.element.0.radius", value: 0.25 }, { id: "graphics.element.0.opacity", value: 0.5 }] as unknown as SimonValue],
    ctx()
  ) as unknown as { elements: Array<Record<string, unknown>> };
  assert.equal(applied.elements[0]!.r, 250);
  assert.equal(applied.elements[0]!.opacity, 0.5);
  assert.throws(
    () => applyFn.impl([base, [{ id: "graphics.element.0.radius", value: 1.5 }] as unknown as SimonValue], ctx()),
    (error: unknown) => error instanceof DataBoundaryError && error.code === "INVALID_ARGUMENT"
  );
  const restored = applyFn.impl([base, [] as unknown as SimonValue], ctx()) as unknown as {
    elements: Array<Record<string, unknown>>;
  };
  assert.equal(restored.elements[0]!.r, 40);
  assert.equal(restored.elements[0]!.opacity, 0.9);

  const fixture = JSON.parse(fs.readFileSync(path.join(process.cwd(), "tests", "fixtures", "live-envelope-v1-fixture.json"), "utf8")) as {
    envelopes: unknown[];
  };
  const values = liveEnvelopeValues(JSON.stringify(fixture.envelopes));
  assert.ok(values.some((value) => value.id === "sound.cutoff" && value.value === 0.75));
  assert.throws(
    () => liveEnvelopeValues("not json"),
    (error: unknown) => error instanceof DataBoundaryError && error.code === "INVALID_JSON"
  );
});
