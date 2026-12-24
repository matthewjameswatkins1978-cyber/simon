/*
 * Connect PERFORMANCE-002 structural interoperability: visual freeze/blackout
 * and exact-beat sampled pose controls. No Connect import or live clock.
 */
import assert from "node:assert/strict";
import test from "node:test";
import type { PureFnContext, PureFnContract, SimonValue } from "../src/core/types.js";
import { DataBoundaryError } from "../src/core/data.js";
import { makeRat } from "../src/core/rational.js";
import {
  CONNECT_PARAM_REGISTRY_SCHEMA,
  GRAPHICS_PERFORMANCE_CONTRACT,
  PERFORMANCE_FUNCTIONS,
  blackoutSvg,
  importPerformanceControls,
  normalizePoseCommands,
  poseParamRegistrySnapshot,
  poseParamSpecs,
  poseParamValues,
  posePhaseValue,
  resolveVisualFrame,
  samplePoseCommands,
} from "../src/baby/graphics/performance.js";

const ctx = {} as PureFnContext;
const call = (fn: PureFnContract, args: readonly SimonValue[]): SimonValue => fn.impl(args, ctx);
const named = (name: string): PureFnContract => {
  const fn = PERFORMANCE_FUNCTIONS.find((candidate) => candidate.name === name);
  assert.ok(fn, `missing ${name}`);
  return fn;
};

const liveA = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle id="a" cx="5" cy="5" r="4"/></svg>';
const liveB = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect id="b" width="10" height="10"/></svg>';
const liveC = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path id="c" d="M0 0L10 10"/></svg>';

const controls = (visualFrozen: boolean, blackoutLevel: number) =>
  importPerformanceControls({
    visualFrozen,
    blackoutLevel,
    stopAllMediaIssued: 0,
    holding: false,
  });

const commands = [
  { id: "scene1", beat: makeRat(1, 1), x: 0.1, y: 0.2, pressure: 0.3, phase: "start" },
  { id: "scene1", beat: makeRat(2, 1), x: 0.4, y: 0.5, pressure: 0.6, phase: "move" },
  { id: "scene1", beat: makeRat(3, 1), x: 0.7, y: 0.8, pressure: 0.9, phase: "end" },
  { id: "other", beat: makeRat(2, 1), x: 0.25, y: 0.75, pressure: 0.5, phase: "move" },
];

test("performance controls are structurally validated and preserve Connect intent", () => {
  const parsed = importPerformanceControls(
    JSON.stringify({ visualFrozen: true, blackoutLevel: 0.4, stopAllMediaIssued: 2, holding: true }),
  );
  assert.deepEqual(parsed, {
    contract: GRAPHICS_PERFORMANCE_CONTRACT,
    visualFrozen: true,
    blackoutLevel: 0.4,
    stopAllMediaIssued: 2,
    holding: true,
  });
  assert.throws(() => importPerformanceControls({ visualFrozen: false, blackoutLevel: 1.1 }), DataBoundaryError);
  assert.throws(() => importPerformanceControls({ visualFrozen: "yes", blackoutLevel: 0 }), DataBoundaryError);
});

test("visual freeze holds the raw frame while blackout is output-only", () => {
  assert.equal(blackoutSvg(liveA, 0), liveA);
  const dimmed = blackoutSvg(liveA, 0.25);
  assert.match(dimmed, /data-visual-blackout="0\.25"/);
  assert.match(dimmed, /opacity="0\.75"/);
  assert.match(dimmed, /<circle id="a"/);

  const frozen = resolveVisualFrame(liveB, liveA, controls(true, 0.25));
  assert.equal(frozen.heldSvg, liveA);
  assert.match(frozen.svg, /id="a"/);
  assert.doesNotMatch(frozen.svg, /id="b"/);
  assert.match(frozen.svg, /opacity="0\.75"/);

  // The clock may have advanced to C, but only the retained raw frame is shown.
  const stillFrozen = resolveVisualFrame(liveC, frozen.heldSvg, controls(true, 0));
  assert.equal(stillFrozen.heldSvg, liveA);
  assert.match(stillFrozen.svg, /id="a"/);
  assert.doesNotMatch(stillFrozen.svg, /id="c"/);

  const released = resolveVisualFrame(liveC, stillFrozen.heldSvg, controls(false, 0));
  assert.equal(released.heldSvg, liveC);
  assert.match(released.svg, /id="c"/);
  assert.doesNotMatch(released.svg, /id="a"/);
});

test("performance contracts expose freeze and blackout without Connect imports", () => {
  const parsed = call(named("gfx.performance_controls_from_json"), [
    JSON.stringify({ visualFrozen: true, blackoutLevel: 0.5, stopAllMediaIssued: 0, holding: false }),
  ]) as unknown as { visualFrozen: boolean; blackoutLevel: number };
  assert.equal(parsed.visualFrozen, true);
  assert.equal(parsed.blackoutLevel, 0.5);

  const frame = call(named("gfx.visual_performance_frame"), [
    liveB,
    liveA,
    JSON.stringify({ visualFrozen: true, blackoutLevel: 1, stopAllMediaIssued: 0, holding: false }),
  ]) as unknown as { svg: string; heldSvg: string };
  assert.equal(frame.heldSvg, liveA);
  assert.match(frame.svg, /opacity="0"/);
  assert.doesNotMatch(frame.svg, /id="b"/);
});

test("sampled pose commands use exact beats and never raw pointer authority", () => {
  const normalized = normalizePoseCommands(commands);
  assert.equal(normalized.length, 4);
  assert.equal(normalized[0]!.contract, "baby.graphics.pose_command.v1");

  const atOneAndHalf = samplePoseCommands(commands, makeRat(3, 2));
  assert.equal(atOneAndHalf.length, 1);
  assert.equal(atOneAndHalf[0]!.id, "scene1");
  assert.equal(atOneAndHalf[0]!.phase, "start");
  assert.equal(atOneAndHalf[0]!.ageBeats, 0.5);
  assert.equal(atOneAndHalf[0]!.active, true);

  const atTwo = samplePoseCommands(commands, makeRat(2, 1));
  assert.deepEqual(atTwo.map((sample) => sample.id), ["other", "scene1"]);
  assert.equal(atTwo.find((sample) => sample.id === "scene1")!.phase, "move");

  const afterEnd = samplePoseCommands(commands, makeRat(7, 2));
  assert.equal(afterEnd.find((sample) => sample.id === "scene1")!.active, false);
});

test("pose ParamSpec discovery uses Connect snapshot v1 and exact namespaced entries", () => {
  const specs = poseParamSpecs("scene1");
  assert.deepEqual(specs.map((spec) => spec.id), [
    "pose.scene1.x",
    "pose.scene1.y",
    "pose.scene1.pressure",
    "pose.scene1.phase",
  ]);
  for (const spec of specs) {
    assert.equal(spec.unit, "normalized");
    assert.equal(spec.min, 0);
    assert.equal(spec.max, 1);
    assert.equal(spec.disconnectPolicy, "safe-default");
    assert.equal(typeof spec.defaultValue, "number");
    assert.ok(spec.description.length > 20);
  }
  assert.equal(specs[0]!.kind, "continuous");
  assert.equal(specs[1]!.kind, "continuous");
  assert.equal(specs[2]!.kind, "continuous");
  assert.equal(specs[3]!.kind, "momentary");
  assert.match(specs[3]!.description, /0=start, 0\.25=move, 0\.5=end, 0\.75=cancel/);
  assert.equal(specs[0]!.defaultValue, 0.5);
  assert.equal(specs[2]!.defaultValue, 0);

  const snapshot = poseParamRegistrySnapshot("scene1");
  assert.equal(snapshot.schema, CONNECT_PARAM_REGISTRY_SCHEMA);
  assert.deepEqual(snapshot.params, specs);
  assert.deepEqual(snapshot.controls, []);
});

test("pose parameter values hold sampled axes and pulse phase only on its beat", () => {
  const atMove = poseParamValues("scene1", commands, makeRat(2, 1));
  assert.deepEqual(atMove, [
    { id: "pose.scene1.pressure", value: 0.6 },
    { id: "pose.scene1.phase", value: 0.25 },
    { id: "pose.scene1.x", value: 0.4 },
    { id: "pose.scene1.y", value: 0.5 },
  ]);
  const between = poseParamValues("scene1", commands, makeRat(5, 2));
  assert.deepEqual(between, [
    { id: "pose.scene1.pressure", value: 0.6 },
    { id: "pose.scene1.phase", value: 0 },
    { id: "pose.scene1.x", value: 0.4 },
    { id: "pose.scene1.y", value: 0.5 },
  ]);
  assert.equal(posePhaseValue("start"), 0);
  assert.equal(posePhaseValue("move"), 0.25);
  assert.equal(posePhaseValue("end"), 0.5);
  assert.equal(posePhaseValue("cancel"), 0.75);
});

test("performance contracts are registered and reject unbounded or invalid pose input", () => {
  for (const fn of PERFORMANCE_FUNCTIONS) {
    assert.equal(typeof fn.name, "string");
    assert.equal(fn.library, "baby.graphics");
  }
  const specs = call(named("gfx.pose_param_specs"), ["scene1"]) as unknown as Array<{ id: string }>;
  assert.equal(specs.length, 4);
  const sampled = call(named("gfx.pose_commands_sample"), [
    commands as unknown as SimonValue,
    makeRat(2, 1),
  ]) as unknown as Array<{ id: string }>;
  assert.deepEqual(sampled.map((sample) => sample.id), ["other", "scene1"]);
  const values = call(named("gfx.pose_param_values"), [
    "scene1",
    commands as unknown as SimonValue,
    makeRat(3, 1),
  ]) as unknown as Array<{ id: string; value: number }>;
  assert.deepEqual(values.find((value) => value.id === "pose.scene1.phase"), {
    id: "pose.scene1.phase",
    value: 0.5,
  });

  assert.throws(
    () => normalizePoseCommands([{ ...commands[0], x: 2 }]),
    DataBoundaryError,
  );
  assert.throws(
    () => normalizePoseCommands([{ ...commands[0], beat: { n: 2, d: 2 } }]),
    DataBoundaryError,
  );
  assert.throws(
    () => normalizePoseCommands(Array.from({ length: 4097 }, () => commands[0])),
    DataBoundaryError,
  );
  assert.throws(() => poseParamSpecs("bad scene"), DataBoundaryError);
});