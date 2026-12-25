/* SIMON-02-GRAPHICS-FINAL targeted regression: continuous per-frame typed
 * named parameter binding from Connect-shaped values/envelopes, with visual
 * freeze/blackout, deterministic replay/restore, explicit descriptors, and
 * separation from static named-part edits. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { PureFnContext, PureFnContract, SimonValue } from "../src/core/types.js";
import { DataBoundaryError } from "../src/core/data.js";
import { mkEl, mkScene } from "../src/baby/graphics/element.js";
import {
  GRAPHICS_LIVE_BINDINGS_CONTRACT,
  GRAPHICS_LIVE_FRAME_CONTRACT,
  LIVE_ENVELOPE_SCHEMA,
  LIVE_FUNCTIONS,
  MAX_LIVE_VALUES,
  applyLiveScene,
  liveBindings,
  liveEnvelopeValues,
  liveFrame,
  liveParamSnapshot,
} from "../src/baby/graphics/live.js";
import { EDIT_FUNCTIONS } from "../src/baby/graphics/edit.js";
import { SVG_FUNCTIONS } from "../src/baby/graphics/svg.js";
import { CONNECT_PARAM_REGISTRY_SCHEMA } from "../src/baby/graphics/performance.js";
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

const base = mkScene("#f3eddf", [
  mkEl({ shape: "circle", cx: 200, cy: 300, r: 40, fill: "#244d68", opacity: 0.9 }),
  mkEl({ shape: "rect", x: 100, y: 500, width: 220, height: 80, fill: "#a9432d", opacity: 0.6 }),
  mkEl({ shape: "text", x: 60, y: 120, content: "LIVE BINDING", size: 42, fill: "#182b3a", opacity: 1 }),
]) as unknown as SimonValue;

const sceneSvg = (scene: SimonValue): string =>
  call(named(SVG_FUNCTIONS, "gfx.scene_svg"), [scene, 800, 600]) as string;

const controlsJson = (visualFrozen: boolean, blackoutLevel: number): string =>
  JSON.stringify({ visualFrozen, blackoutLevel, stopAllMediaIssued: 0, holding: false });

const envelopeEvent = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  schema: LIVE_ENVELOPE_SCHEMA,
  seq: 1,
  onsetSample: 0,
  kind: "parameter",
  channel: 0,
  target: "graphics.element.0.opacity",
  value: 0.5,
  sourceId: "connect-test",
  priority: 1,
  ...overrides,
});

test("live surface is registered while all 113 prior operations remain discoverable", () => {
  const names = BABY_GRAPHICS_LIBRARY.functions.map((fn) => fn.name);
  assert.equal(names.length, 132, "113 prior operations + 5 live + 14 material operations");
  assert.equal(new Set(names).size, names.length, "operation names must stay unique");
  for (const name of [
    "gfx.get_element", "gfx.edit_element", "gfx.remove_element", "gfx.insert_element", "gfx.select_elements",
    "gfx.visual_performance_frame", "gfx.pose_param_values", "gfx.visual_blackout", "gfx.ink_hatch",
    "gfx.live_bindings", "gfx.live_param_snapshot", "gfx.live_scene_apply",
    "gfx.live_envelope_values", "gfx.live_frame",
  ]) {
    assert.ok(names.includes(name), `${name} must remain discoverable`);
  }
  for (const fn of LIVE_FUNCTIONS) {
    assert.equal(fn.library, "baby.graphics");
    assert.ok(fn.summary.length > 30, `${fn.name} needs an explicit summary`);
  }
});

test("live bindings catalogue exposes typed normalized descriptors and output ranges", () => {
  const bindings = liveBindings(base);
  assert.deepEqual(bindings.map((b) => b.id), [
    "graphics.element.0.opacity",
    "graphics.element.0.radius",
    "graphics.element.1.opacity",
    "graphics.element.2.opacity",
  ]);
  for (const binding of bindings) {
    assert.equal(binding.contract, GRAPHICS_LIVE_BINDINGS_CONTRACT);
    assert.equal(binding.kind, "continuous");
    assert.equal(binding.unit, "normalized");
    assert.equal(binding.min, 0);
    assert.equal(binding.max, 1);
    assert.equal(binding.mode, "live");
    assert.equal(binding.disconnectPolicy, "safe-default");
    assert.equal(binding.staticEditOp, "gfx.edit_element");
    assert.ok(binding.label.length > 0 && binding.label.length <= 120);
    assert.ok(binding.description.length > 20 && binding.description.length <= 400);
    assert.ok(binding.defaultValue >= 0 && binding.defaultValue <= 1);
    assert.ok(binding.baseValue >= 0);
  }
  const radius = bindings.find((b) => b.id === "graphics.element.0.radius")!;
  assert.deepEqual(radius.target, { kind: "element", index: 0, field: "radius" });
  assert.deepEqual(radius.outputRange, { min: 0, max: 1000, unit: "px" });
  assert.equal(radius.baseValue, 40);
  assert.equal(radius.defaultValue, 0.04);

  const opacity = bindings.find((b) => b.id === "graphics.element.0.opacity")!;
  assert.deepEqual(opacity.target, { kind: "element", index: 0, field: "opacity" });
  assert.deepEqual(opacity.outputRange, { min: 0, max: 1, unit: "normalized" });
  assert.equal(opacity.defaultValue, 0.9);
});

test("live param snapshot uses Connect param-registry.v1 ParamSpec shape", () => {
  const snapshot = liveParamSnapshot(base);
  assert.equal(snapshot.schema, CONNECT_PARAM_REGISTRY_SCHEMA);
  assert.deepEqual(snapshot.controls, []);
  assert.deepEqual(snapshot.params.map((p) => p.id), liveBindings(base).map((b) => b.id));
  for (const spec of snapshot.params) {
    assert.ok(/^[\w.:-]+$/.test(spec.id));
    assert.ok(spec.label.length > 0 && spec.label.length <= 120);
    assert.equal(spec.kind, "continuous");
    assert.equal(spec.unit, "normalized");
    assert.equal(spec.min, 0);
    assert.equal(spec.max, 1);
    assert.ok(spec.defaultValue >= 0 && spec.defaultValue <= 1);
    assert.equal(spec.disconnectPolicy, "safe-default");
    assert.ok(spec.description.length > 0 && spec.description.length <= 400);
    assert.equal(spec.suggestedCurve, "linear");
  }
});

test("live_scene_apply binds radius and opacity on a copied scene without rebuilding", () => {
  const values = [
    { id: "graphics.element.0.radius", value: 0.25 },
    { id: "graphics.element.0.opacity", value: 0.4 },
    { id: "graphics.element.2.opacity", value: 0 },
  ];
  const live = applyLiveScene(base, values) as unknown as {
    kind: string; background: string; elements: Array<Record<string, unknown>>;
  };
  assert.equal(live.elements[0]!.r, 250);
  assert.equal(live.elements[0]!.opacity, 0.4);
  assert.equal(live.elements[0]!.fill, "#244d68", "unbound fields stay untouched");
  assert.equal(live.elements[1]!.opacity, 0.6, "unbound element stays untouched");
  assert.equal(live.elements[1]!.x, 100);
  assert.equal(live.elements[2]!.opacity, 0);
  assert.equal(live.elements[2]!.content, "LIVE BINDING");

  // pure: input scene is not mutated
  const baseElements = (base as unknown as { elements: Array<Record<string, unknown>> }).elements;
  assert.equal(baseElements[0]!.r, 40);
  assert.equal(baseElements[0]!.opacity, 0.9);
  assert.equal(baseElements[2]!.opacity, 1);

  // repeated id: later entry wins, applied list is deduplicated and sorted
  const repeated = applyLiveScene(base, [
    { id: "graphics.element.0.opacity", value: 0.2 },
    { id: "graphics.element.0.opacity", value: 0.7 },
  ]) as unknown as { elements: Array<Record<string, unknown>> };
  assert.equal(repeated.elements[0]!.opacity, 0.7);

  // deterministic replay: same inputs produce byte-identical SVG
  const live2 = applyLiveScene(base, values) as unknown as SimonValue;
  assert.equal(sceneSvg(live as unknown as SimonValue), sceneSvg(live2));

  // restore baseline: empty values -> byte-identical original SVG; default reproduces base field
  const restored = applyLiveScene(base, []) as unknown as SimonValue;
  assert.equal(sceneSvg(restored), sceneSvg(base));
  const defaulted = applyLiveScene(base, liveBindings(base).map((b) => ({
    id: b.id, value: b.defaultValue,
  }))) as unknown as SimonValue;
  assert.equal(sceneSvg(defaulted), sceneSvg(base));
});

test("live_scene_apply refuses unknown ids, out-of-range values and oversized lists informatively", () => {
  assert.throws(
    () => applyLiveScene(base, [{ id: "graphics.element.9.opacity", value: 0.5 }]),
    (error: unknown) => error instanceof DataBoundaryError
      && error.code === "INVALID_ARGUMENT"
      && /not a live binding/.test(error.message),
  );
  assert.throws(
    () => applyLiveScene(base, [{ id: "graphics.element.0.radius", value: 1.5 }]),
    (error: unknown) => error instanceof DataBoundaryError
      && error.code === "INVALID_ARGUMENT"
      && /finite number in \[0,1\]/.test(error.message),
  );
  assert.throws(
    () => applyLiveScene(base, "not a list" as unknown as SimonValue),
    (error: unknown) => error instanceof DataBoundaryError && error.code === "INVALID_ARGUMENT",
  );
  const tooMany = Array.from({ length: MAX_LIVE_VALUES + 1 }, () => ({
    id: "graphics.element.0.opacity", value: 0.5,
  }));
  assert.throws(
    () => applyLiveScene(base, tooMany),
    (error: unknown) => error instanceof DataBoundaryError && error.code === "SIZE_LIMIT",
  );
});

test("live_envelope_values validates Connect live-envelope v1 and applies latest named values", () => {
  const events = [
    envelopeEvent({ seq: 1, target: "graphics.element.0.opacity", value: 0.1 }),
    envelopeEvent({ seq: 2, target: "graphics.element.0.opacity", value: 0.8 }),
    envelopeEvent({ seq: 3, target: "graphics.element.0.radius", value: 0.5 }),
    // non-parameter kinds are ignored
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 4, onsetSample: 10, kind: "noteOn", channel: 0, key: 60, value: 100, sourceId: "connect-test" },
    // key-addressed parameter events are not named bindings and are ignored
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 5, onsetSample: 10, kind: "parameter", channel: 0, key: 7, value: 0.3, sourceId: "connect-test" },
    // Connect comparator: priority sorts before seq, so priority 2 lands after priority 1
    envelopeEvent({ seq: 6, target: "graphics.element.0.opacity", value: 0.25, priority: 2 }),
  ];
  const values = liveEnvelopeValues(JSON.stringify(events));
  assert.deepEqual(values, [
    { id: "graphics.element.0.opacity", value: 0.25 },
    { id: "graphics.element.0.radius", value: 0.5 },
  ]);
  const live = applyLiveScene(base, values as unknown as SimonValue) as unknown as {
    elements: Array<Record<string, unknown>>;
  };
  assert.equal(live.elements[0]!.opacity, 0.25);
  assert.equal(live.elements[0]!.r, 500);

  // offsetInBlock sorts ahead of priority and seq
  const ordered = liveEnvelopeValues(JSON.stringify([
    envelopeEvent({ seq: 10, offsetInBlock: 1, target: "graphics.element.0.opacity", value: 0.9 }),
    envelopeEvent({ seq: 11, offsetInBlock: 0, target: "graphics.element.0.opacity", value: 0.2, priority: 5 }),
  ]));
  assert.deepEqual(ordered, [{ id: "graphics.element.0.opacity", value: 0.9 }]);

  // structured refusals
  assert.throws(
    () => liveEnvelopeValues("not json"),
    (error: unknown) => error instanceof DataBoundaryError && error.code === "INVALID_JSON",
  );
  assert.throws(
    () => liveEnvelopeValues(JSON.stringify([{ ...envelopeEvent(), schema: "wrong" }])),
    (error: unknown) => error instanceof DataBoundaryError
      && error.code === "INVALID_ARGUMENT"
      && /schema/.test(error.message),
  );
  assert.throws(
    () => liveEnvelopeValues(JSON.stringify([envelopeEvent({ target: undefined })])),
    (error: unknown) => error instanceof DataBoundaryError && error.code === "INVALID_ARGUMENT",
  );
  assert.throws(
    () => liveEnvelopeValues(JSON.stringify([envelopeEvent({ value: "loud" })])),
    (error: unknown) => error instanceof DataBoundaryError
      && error.code === "INVALID_ARGUMENT"
      && /finite/.test(error.message),
  );
  assert.throws(
    () => applyLiveScene(base, liveEnvelopeValues(JSON.stringify([
      envelopeEvent({ target: "sound.cutoff", value: 0.5 }),
    ])) as unknown as SimonValue),
    (error: unknown) => error instanceof DataBoundaryError && error.code === "INVALID_ARGUMENT",
  );
});

test("live_frame binds per frame with visual freeze, blackout, deterministic replay and restore", () => {
  const valuesA = [
    { id: "graphics.element.0.radius", value: 0.25 },
    { id: "graphics.element.0.opacity", value: 0.5 },
  ];
  const valuesB = [
    { id: "graphics.element.0.radius", value: 0.1 },
    { id: "graphics.element.0.opacity", value: 0.2 },
  ];

  const frameA = liveFrame(base, valuesA, 800, 600, "", controlsJson(false, 0));
  assert.equal(frameA.contract, GRAPHICS_LIVE_FRAME_CONTRACT);
  assert.equal(frameA.frozen, false);
  assert.equal(frameA.blackoutLevel, 0);
  assert.equal(frameA.svg, frameA.heldSvg);
  assert.match(frameA.svg, /<circle data-el="0"[^>]*r="250"[^>]*opacity="0\.5"/);
  assert.deepEqual(frameA.applied, [
    { id: "graphics.element.0.opacity", value: 0.5 },
    { id: "graphics.element.0.radius", value: 0.25 },
  ]);
  assert.equal((frameA.liveScene as unknown as { elements: Array<Record<string, unknown>> }).elements[0]!.r, 250);

  // frozen: new live values still update liveScene, but display holds raw frame A
  const frameB = liveFrame(base, valuesB, 800, 600, frameA.heldSvg, controlsJson(true, 0.5));
  assert.equal(frameB.frozen, true);
  assert.equal(frameB.blackoutLevel, 0.5);
  assert.equal(frameB.heldSvg, frameA.heldSvg);
  assert.match(frameB.svg, /data-visual-blackout="0\.5"/);
  assert.match(frameB.svg, /opacity="0\.5">/);
  assert.doesNotMatch(frameB.svg, /r="100"/);
  assert.equal((frameB.liveScene as unknown as { elements: Array<Record<string, unknown>> }).elements[0]!.r, 100);

  // unfreeze: frame B live view appears, deterministically equal to a direct render
  const unfrozenB = liveFrame(base, valuesB, 800, 600, frameB.heldSvg, controlsJson(false, 0));
  const directB = liveFrame(base, valuesB, 800, 600, "", controlsJson(false, 0));
  assert.equal(unfrozenB.svg, directB.svg);
  assert.match(unfrozenB.svg, /<circle data-el="0"[^>]*r="100"[^>]*opacity="0\.2"/);

  // blackout level 1 is safe display black, level 0 preserves bytes
  const black = liveFrame(base, valuesA, 800, 600, "", controlsJson(false, 1));
  assert.match(black.svg, /data-visual-blackout="1"/);
  assert.match(black.svg, /opacity="0"/);
  const clear = liveFrame(base, valuesA, 800, 600, "", controlsJson(false, 0));
  assert.equal(clear.svg, frameA.svg);

  // deterministic replay
  const replayA = liveFrame(base, valuesA, 800, 600, "", controlsJson(false, 0));
  assert.equal(replayA.svg, frameA.svg);
  assert.equal(replayA.heldSvg, frameA.heldSvg);
  assert.deepEqual(replayA.applied, frameA.applied);

  // restore baseline with empty values and no held frame
  const restored = liveFrame(base, [], 800, 600, "", controlsJson(false, 0));
  assert.equal(sceneSvg(restored.liveScene), sceneSvg(base));
  assert.equal(restored.svg, sceneSvg(base).replace(/\n$/, ""));
});

test("live_frame refuses malformed frames and controls with structured errors", () => {
  assert.throws(
    () => liveFrame(base, [], 0, 600, "", controlsJson(false, 0)),
    (error: unknown) => error instanceof DataBoundaryError
      && error.code === "INVALID_ARGUMENT"
      && /width/.test(error.message),
  );
  assert.throws(
    () => liveFrame(base, [], 800, 600, "", "{"),
    (error: unknown) => error instanceof DataBoundaryError && error.code === "INVALID_JSON",
  );
  assert.throws(
    () => liveFrame(base, [], 800, 600, "not svg", controlsJson(false, 0)),
    (error: unknown) => error instanceof DataBoundaryError && error.code === "INVALID_ARGUMENT",
  );
  assert.throws(
    () => liveFrame(base, [{ id: "unknown.opacity", value: 0.2 }], 800, 600, "", controlsJson(false, 0)),
    (error: unknown) => error instanceof DataBoundaryError && error.code === "INVALID_ARGUMENT",
  );
});

test("static named edits and live modulation stay separate entry points", () => {
  const edited = call(named(EDIT_FUNCTIONS, "gfx.edit_element"), [
    base, 0, { cx: 250, opacity: 0.35 } as unknown as SimonValue,
  ]) as unknown as SimonValue;
  const live = applyLiveScene(edited, [
    { id: "graphics.element.0.opacity", value: 0.8 },
    { id: "graphics.element.0.radius", value: 0.2 },
  ] as unknown as SimonValue) as unknown as {
    elements: Array<Record<string, unknown>>;
  };
  assert.equal(live.elements[0]!.cx, 250, "static edit geometry preserved");
  assert.equal(live.elements[0]!.opacity, 0.8, "live value wins for this frame only");
  assert.equal(live.elements[0]!.r, 200);
  const editedEl = (edited as unknown as { elements: Array<Record<string, unknown>> }).elements[0]!;
  assert.equal(editedEl.opacity, 0.35, "base static edit is untouched by live apply");
  assert.equal(editedEl.r, 40);

  // static edit entry remains the explicit op for persistent changes
  const liveBindingNames = new Set(LIVE_FUNCTIONS.map((fn) => fn.name));
  assert.ok(liveBindingNames.has("gfx.live_scene_apply"));
  assert.ok(!liveBindingNames.has("gfx.edit_element"), "static edit stays in edit.ts");
});

test("live overlays expose discovery descriptors through the shared catalogue projection", () => {
  const proj = projectPureLibraryModule(
    BABY_GRAPHICS_LIBRARY,
    { domains: ["graphics"] },
    BABY_GRAPHICS_OVERLAYS,
  );
  for (const fn of LIVE_FUNCTIONS) {
    const symbolId = `baby.graphics#${fn.name}`;
    const entry = proj.entries.find((candidate) => candidate.symbolId === symbolId);
    assert.ok(entry, `${symbolId} entry must project`);
    assert.deepEqual(entry!.domains, ["graphics"]);
    assert.ok(entry!.roles.includes("live"));
    assert.equal(entry!.authority.kind, "pure");
    assert.equal(entry!.authority.requiresGrant, false);
    const contract = proj.contracts.get(symbolId);
    assert.ok(contract, `${symbolId} contract must project`);
    assert.ok(contract!.guarantees.some((g) => /identical inputs/.test(g)));
    assert.ok(contract!.failureCodes.includes("INVALID_ARGUMENT"));
    assert.equal(contract!.composition.deterministic, true);
    assert.equal(contract!.composition.pure, true);
  }
});

test("committed live-binding evidence records freeze, blackout, replay and restore", () => {
  const report = JSON.parse(readFileSync(
    "examples/baby/graphics/out/live/live-bindings-evidence.json", "utf8",
  )) as {
    contract: string;
    bindings: unknown[];
    registry: { params: unknown[] };
    frameA: { circleRadius: number; circleOpacity: number; textOpacity: number };
    frameFrozen: {
      frozen: boolean; blackoutLevel: number; liveSceneCircleRadius: number;
      heldFrameUnchanged: boolean; displayMatchesHeldWithBlackout: boolean;
    };
    deterministicReplay: { frameASvgIdentical: boolean; frameAHeldIdentical: boolean; appliedIdentical: boolean };
    restore: { liveSceneBaselineSvgIdentical: boolean };
  };
  assert.equal(report.contract, "baby.graphics.live_bindings_evidence.v1");
  assert.equal(report.bindings.length, 4);
  assert.equal(report.registry.params.length, 4);
  assert.equal(report.frameA.circleRadius, 100);
  assert.equal(report.frameA.circleOpacity, 0.5);
  assert.equal(report.frameA.textOpacity, 0.75);
  assert.equal(report.frameFrozen.frozen, true);
  assert.equal(report.frameFrozen.blackoutLevel, 0.5);
  assert.equal(report.frameFrozen.liveSceneCircleRadius, 450);
  assert.equal(report.frameFrozen.heldFrameUnchanged, true);
  assert.equal(report.frameFrozen.displayMatchesHeldWithBlackout, true);
  assert.equal(report.deterministicReplay.frameASvgIdentical, true);
  assert.equal(report.deterministicReplay.frameAHeldIdentical, true);
  assert.equal(report.deterministicReplay.appliedIdentical, true);
  assert.equal(report.restore.liveSceneBaselineSvgIdentical, true);
  for (const file of ["frame-a.svg", "frame-frozen.svg", "frame-unfrozen.svg", "frame-restored.svg"]) {
    assert.ok(readFileSync(`examples/baby/graphics/out/live/${file}`, "utf8").startsWith("<svg"));
  }
});
test("live_envelope_values handles Connect canonical v1 fixture cases", () => {
  const canonical = [
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 0, onsetSample: 24000, offsetInBlock: 0, kind: "noteOn", channel: 0, key: 60, value: 100, id: "fx.noteOn.1", sourceId: "connect.virtual.source", staleAfterFrames: 4800, priority: 2, epoch: 1 },
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 2, onsetSample: 96000, offsetInBlock: 0, kind: "controlChange", channel: 0, key: 74, value: 90, id: "fx.cc.74", sourceId: "connect.virtual.source", priority: 3, epoch: 1 },
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 3, onsetSample: 96001, offsetInBlock: 1, kind: "pitchBend", channel: 0, value: 8192, id: "fx.bend.center", sourceId: "connect.virtual.source", priority: 3, epoch: 1 },
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 7, onsetSample: 96005, offsetInBlock: 5, kind: "programChange", channel: 0, value: 41, id: "fx.program.bass", sourceId: "connect.virtual.source", priority: 4, epoch: 1 },
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 8, onsetSample: 96006, offsetInBlock: 6, kind: "parameter", channel: 0, target: "sound.cutoff", value: 0.75, id: "fx.param.target", sourceId: "connect.console", priority: 1, epoch: 1 },
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 9, onsetSample: 96007, offsetInBlock: 7, kind: "parameter", channel: 0, key: 74, value: 0.25, id: "fx.param.key", sourceId: "connect.console", priority: 1, epoch: 1 },
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 10, onsetSample: 96008, offsetInBlock: 8, kind: "patchChange", channel: 0, target: "sound.patch.bass.12", id: "fx.patch.1", sourceId: "connect.console", priority: 1, epoch: 1 },
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 11, onsetSample: 96009, offsetInBlock: 9, kind: "mute", channel: 0, value: 1, id: "fx.mute.on", sourceId: "connect.console", priority: 0, epoch: 1 },
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 12, onsetSample: 192000, offsetInBlock: 0, kind: "mute", channel: 0, value: 0, id: "fx.mute.off", sourceId: "connect.console", priority: 0, epoch: 1 },
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 13, onsetSample: 192001, offsetInBlock: 1, kind: "mute", channel: 3, value: 1, target: "sound.rack.2", id: "fx.mute.target", sourceId: "connect.console", priority: 0, epoch: 1 },
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 14, onsetSample: 192002, offsetInBlock: 2, kind: "suspend", channel: 0, id: "fx.suspend.1", sourceId: "connect.console", priority: 0, epoch: 1 },
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 15, onsetSample: 240000, offsetInBlock: 0, kind: "resume", channel: 0, id: "fx.resume.1", sourceId: "connect.console", priority: 0, epoch: 2 },
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 0, onsetSample: 240000, offsetInBlock: 1, kind: "noteOn", channel: 1, key: 48, value: 96, id: "fx.epoch2.noteOn", sourceId: "connect.virtual.source", priority: 2, epoch: 2 },
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 16, onsetSample: 240001, offsetInBlock: 3, kind: "panic", channel: 0, id: "fx.panic.1", sourceId: "connect.console", priority: 0, arrivalOrder: 41, epoch: 1 },
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 17, onsetSample: 240002, offsetInBlock: 0, kind: "noteOn", channel: 2, key: 72, value: 127, id: "fx.legacy.noepoch", sourceId: "connect.virtual.source", priority: 2 },
    // staleness remains host/Connect-owned: a parameter event over 4800 frames is still structurally extracted
    { schema: LIVE_ENVELOPE_SCHEMA, seq: 18, onsetSample: 1, offsetInBlock: 0, kind: "parameter", channel: 0, target: "sound.resonance", value: 0.4, id: "fx.param.stale", sourceId: "connect.console", priority: 1, epoch: 1, staleAfterFrames: 4801 },
  ];
  assert.deepEqual(liveEnvelopeValues(JSON.stringify(canonical)), [
    { id: "sound.cutoff", value: 0.75 },
    { id: "sound.resonance", value: 0.4 },
  ]);
});

test("live_envelope_values mirrors epoch-bound seq reset and refuses ambiguous or invalid epochs", () => {
  const epochEvent = (seq: number, epoch: number, value: number) => envelopeEvent({
    seq, epoch, value, target: "graphics.element.0.opacity", priority: 1, offsetInBlock: 0,
  });
  // Epoch 2 seq reset to 0 is newer than epoch 1 seq 50; lower epoch is stale regardless of array order.
  assert.deepEqual(liveEnvelopeValues(JSON.stringify([
    epochEvent(50, 1, 0.3), epochEvent(0, 2, 0.9),
  ])), [{ id: "graphics.element.0.opacity", value: 0.9 }]);
  assert.deepEqual(liveEnvelopeValues(JSON.stringify([
    epochEvent(0, 2, 0.9), epochEvent(50, 1, 0.3),
  ])), [{ id: "graphics.element.0.opacity", value: 0.9 }]);

  // legacy (epoch-absent) and explicit-epoch parameter events must not be mixed
  assert.throws(
    () => liveEnvelopeValues(JSON.stringify([
      envelopeEvent({ seq: 1, value: 0.2 }),
      envelopeEvent({ seq: 2, epoch: 1, value: 0.8 }),
    ])),
    (error: unknown) => error instanceof DataBoundaryError
      && error.code === "INVALID_ARGUMENT"
      && /legacy epoch-absent/.test(error.message),
  );
  assert.throws(
    () => liveEnvelopeValues(JSON.stringify([epochEvent(1, -1, 0.5)])),
    (error: unknown) => error instanceof DataBoundaryError
      && error.code === "INVALID_ARGUMENT"
      && /epoch/.test(error.message),
  );
  assert.throws(
    () => liveEnvelopeValues(JSON.stringify([envelopeEvent({ sourceId: "" })])),
    (error: unknown) => error instanceof DataBoundaryError
      && error.code === "INVALID_ARGUMENT"
      && /sourceId/.test(error.message),
  );
});

test("live discovery descriptors carry param meanings, bounds/limits and paired executable examples", () => {
  const proj = projectPureLibraryModule(
    BABY_GRAPHICS_LIBRARY,
    { domains: ["graphics"] },
    BABY_GRAPHICS_OVERLAYS,
  );
  for (const fn of LIVE_FUNCTIONS) {
    const symbolId = `baby.graphics#${fn.name}`;
    const contract = proj.contracts.get(symbolId);
    assert.ok(contract, `${symbolId} contract`);
    for (const param of contract!.params) {
      assert.ok(param.meaning.length > 0 && param.meaning !== `${param.name} input`, `${fn.name}.${param.name} meaning`);
      assert.ok(param.constraints.length > 0, `${fn.name}.${param.name} constraints`);
    }
    const doc = BABY_GRAPHICS_DOCS.find((candidate) => candidate.symbolId === symbolId);
    assert.ok(doc, `${symbolId} extended doc`);
    assert.ok(doc!.examples.length >= 1, `${symbolId} needs paired example`);
    for (const example of doc!.examples) {
      assert.ok(BABY_GRAPHICS_EXAMPLES.includes(example), `${symbolId} example must be executable`);
    }
  }
  const applyContract = proj.contracts.get("baby.graphics#gfx.live_scene_apply")!;
  assert.match(applyContract.params.find((p) => p.name === "values")!.constraints.join(" "), /\[0,1\]/);
  const envelopeContract = proj.contracts.get("baby.graphics#gfx.live_envelope_values")!;
  const envelopeText = envelopeContract.params[0]!.constraints.join(" ");
  assert.match(envelopeText, /simon\.connect\.live-envelope\.v1/);
  assert.match(envelopeText, /epoch/);
  assert.match(envelopeText, /4800/);
  const frameContract = proj.contracts.get("baby.graphics#gfx.live_frame")!;
  const frameText = frameContract.params.map((p) => `${p.name}: ${p.constraints.join(" ")}`).join(" | ");
  assert.match(frameText, /visualFrozen/);
  assert.match(frameText, /100000/);
});
test("R1-F02/F03: Graphics envelope adapter mirrors canonical admission limits and preserves signed values", () => {
  const envBase = {
    schema: LIVE_ENVELOPE_SCHEMA, seq: 1, onsetSample: 0, kind: "parameter", channel: 0,
    sourceId: "review", target: "sound.pan", value: -1,
  };
  // F03 lossless signed value and signed priority/arrivalOrder
  assert.deepEqual(liveEnvelopeValues(JSON.stringify([envBase])), [{ id: "sound.pan", value: -1 }]);
  assert.deepEqual(liveEnvelopeValues(JSON.stringify([
    { ...envBase, priority: -1, arrivalOrder: -1 },
  ])), [{ id: "sound.pan", value: -1 }]);
  // signed priority participates in Connect order (-1 sorts before 0)
  assert.deepEqual(liveEnvelopeValues(JSON.stringify([
    { ...envBase, value: 0.1, priority: -1 },
    { ...envBase, value: 0.9, priority: 0 },
  ])), [{ id: "sound.pan", value: 0.9 }]);
  // signed arrivalOrder tiebreak for equal offset/priority/seq (-1 before 1)
  assert.deepEqual(liveEnvelopeValues(JSON.stringify([
    { ...envBase, value: 0.2, arrivalOrder: -1 },
    { ...envBase, value: 0.8, arrivalOrder: 1 },
  ])), [{ id: "sound.pan", value: 0.8 }]);

  // valid admission boundaries accepted and preserved
  const boundary = {
    ...envBase,
    id: "i".repeat(128), sourceId: "s".repeat(128), offsetInBlock: 8192,
    staleAfterFrames: 480000, priority: 1e6, arrivalOrder: -5, value: -1.5,
  };
  assert.deepEqual(liveEnvelopeValues(JSON.stringify([boundary])), [{ id: "sound.pan", value: -1.5 }]);

  // R1-F02 adversarial malformed witnesses refused with structured errors
  const malformed: Array<Record<string, unknown>> = [
    { ...envBase, sourceId: "" },
    { ...envBase, sourceId: "s".repeat(129) },
    { ...envBase, id: "x".repeat(1024) },
    { ...envBase, id: 7 },
    { ...envBase, staleAfterFrames: -1 },
    { ...envBase, staleAfterFrames: 480001 },
    { ...envBase, staleAfterFrames: 1.5 },
    { ...envBase, priority: 1e12 },
    { ...envBase, priority: -1e12 },
    { ...envBase, offsetInBlock: 8193 },
    { ...envBase, offsetInBlock: -1 },
    { ...envBase, offsetInBlock: 1.5 },
    { ...envBase, arrivalOrder: 1.5 },
    { ...envBase, target: "" },
    { ...envBase, target: "t".repeat(257) },
    { ...envBase, value: "loud" },
  ];
  for (const event of malformed) {
    assert.throws(
      () => liveEnvelopeValues(JSON.stringify([event])),
      (error: unknown) => error instanceof DataBoundaryError && error.code === "INVALID_ARGUMENT",
      `malformed event must be refused: ${JSON.stringify(event).slice(0, 120)}`,
    );
  }

  // signed negative value remains lossless through extraction; normalized Graphics binding
  // refuses it at apply time rather than silently clamping or dropping it
  const negativeGraphics = { ...envBase, target: "graphics.element.0.opacity", value: -1 };
  assert.deepEqual(liveEnvelopeValues(JSON.stringify([negativeGraphics])), [
    { id: "graphics.element.0.opacity", value: -1 },
  ]);
  assert.throws(
    () => applyLiveScene(base, liveEnvelopeValues(JSON.stringify([negativeGraphics])) as unknown as SimonValue),
    (error: unknown) => error instanceof DataBoundaryError
      && error.code === "INVALID_ARGUMENT"
      && /finite number in \[0,1\]/.test(error.message),
  );
});
