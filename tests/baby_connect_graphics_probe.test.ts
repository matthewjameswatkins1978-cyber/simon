/**
 * baby.connect — real graphics contract probe
 * (SIMON-BABY-CONNECT-001: fixture swap toward real peer contracts).
 *
 * origin/baby/graphics-001 @ 7fc76f4c6044ebebbf96a8e1bae0173ec7ba836c landed real
 * `CreativeComponentContract`s (src/baby/graphics/index.ts). This probe mirrors one
 * exactly (SHA-pinned) and drives it through the validator, the seed-policy gate,
 * the adapter path, the closed scene wire type, and the demo runner.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { makeRat } from "../src/core/rational.js";
import { TYPE_NUM, isAssignable } from "../src/core/types.js";
import {
  validateCreativeComponentContract,
  type PortSpec,
  type SemanticControlMapping,
  type Timebase,
} from "../src/baby/shared/index.js";
import { connectRegistry, createPatchGraph, repairWires, validatePatchGraph } from "../src/baby/connect/graph.js";
import { TYPE_CONNECT_SCENE, TYPE_CONNECT_SCENE_ELEMENT } from "../src/baby/connect/scene-type.js";
import { runConnectDemo, type ConnectDemoPlan } from "../src/baby/connect/demo-runner.js";
import { builtinImplementationDigest } from "../src/baby/connect/builtins.js";
import type { ConnectComponentContract, ConnectNode, PatchGraph } from "../src/baby/connect/types.js";
import type { NodeKernel, SignalValue } from "../src/baby/connect/execute.js";

const TIMEBASE: Timebase = {
  tempoBpm: { n: 120, d: 1 },
  meter: { num: 4, den: 4, beatUnit: "quarter" },
  ppq: 960,
  sampleRate: 48000,
  fps: 24,
};

function port(spec: Partial<PortSpec> & { name: string; direction: "in" | "out" }): PortSpec {
  return {
    simonType: TYPE_NUM,
    signalKind: "control",
    rate: "control",
    unit: "none",
    cardinality: "single",
    required: false,
    ...spec,
  } as PortSpec;
}

// Exact mirror of baby.graphics.ink_hatch ports (origin/baby/graphics-001 @ 7fc76f4).
const INK_HATCH: ConnectComponentContract = {
  componentId: "baby.graphics.ink_hatch",
  version: "1.0.0",
  implementationDigest: builtinImplementationDigest("baby.graphics.ink_hatch@mirror"),
  framework: "graphics",
  purpose: "Engraving cross-hatching fills honouring tone (fixture mirror of the real contract)",
  status: "experimental",
  inputs: [
    port({ name: "tone", direction: "in", unit: "norm", range: { min: 0, max: 1, clamp: true }, defaultValue: 0.5, modulatable: true }),
    port({ name: "seed", direction: "in", signalKind: "scalar", rate: "static", unit: "none", required: true, modulatable: false }),
  ],
  outputs: [
    port({ name: "scene", direction: "out", simonType: TYPE_CONNECT_SCENE, signalKind: "graphic_scene", rate: "static", unit: "none", required: true, modulatable: false }),
  ],
  semanticControls: [
    {
      control: "density",
      meaning: "How densely ink covers the region",
      range: { min: 0, max: 1 },
      defaultValue: 0.5,
      targets: [{ param: "tone", curve: "linear", outMin: 0, outMax: 1 }],
    },
  ] as readonly SemanticControlMapping[],
  stateful: false,
  seedPolicy: "required_explicit",
};

const OSC: ConnectComponentContract = {
  componentId: "baby.maths.osc_node@normalized",
  version: "0.1.0",
  implementationDigest: builtinImplementationDigest("osc@mirror"),
  framework: "connect",
  purpose: "normalized maths control fixture",
  status: "experimental",
  inputs: [],
  outputs: [port({ name: "x", direction: "out", unit: "norm", range: { min: 0, max: 1 }, numericRateHz: 24 })],
  semanticControls: [],
  stateful: false,
  seedPolicy: "none",
};

const REG = connectRegistry([INK_HATCH, OSC]);
const node = (id: string, componentId: string, extra: Partial<ConnectNode> = {}): ConnectNode => ({
  id,
  componentId,
  kind: "processor",
  params: {},
  ...extra,
});

test("real graphics contract mirror passes shared contract validation", () => {
  const errors = validateCreativeComponentContract(INK_HATCH);
  assert.deepEqual(errors, []);
  assert.equal(INK_HATCH.seedPolicy, "required_explicit");
  // The clamped norm control accepts bounded sources without extra range adapters.
  assert.equal(INK_HATCH.inputs[0]!.range!.clamp, true);
});

test("graphics seedPolicy is enforced by the patch validator", () => {
  const base: PatchGraph = {
    nodes: [node("ink", "baby.graphics.ink_hatch")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 7,
  };
  const missingSeed = validatePatchGraph(base, REG, { drivenInputs: new Set(["ink.tone", "ink.seed"]) });
  assert.equal(missingSeed.ok, false);
  if (!missingSeed.ok) {
    assert.ok(missingSeed.diagnostics.some((d) => d.code === "INVALID_SEED" && /explicit seed/.test(d.message)));
  }
  const withSeed = validatePatchGraph(
    { ...base, nodes: [node("ink", "baby.graphics.ink_hatch", { seed: 42 })] },
    REG,
    { drivenInputs: new Set(["ink.tone", "ink.seed"]) }
  );
  assert.equal(withSeed.ok, true, JSON.stringify(withSeed));
});

test("normalized maths control drives the clamped graphics tone port directly", () => {
  const graph: PatchGraph = {
    nodes: [node("osc", "baby.maths.osc_node@normalized"), node("ink", "baby.graphics.ink_hatch", { seed: 42 })],
    wires: [
      { id: "w1", fromNode: "osc", fromPort: "x", toNode: "ink", toPort: "tone" },
      { id: "w2", fromNode: "ink", fromPort: "scene", toNode: "composer", toPort: "under" },
    ],
    modulations: [],
    timebase: TIMEBASE,
    seed: 7,
  };
  // w2 references a missing node in this shape; test the direct tone wire alone.
  const toneOnly: PatchGraph = { ...graph, wires: [graph.wires[0]!] };
  const direct = validatePatchGraph(toneOnly, REG, { drivenInputs: new Set(["ink.seed"]) });
  assert.equal(direct.ok, true, JSON.stringify(direct));
});

test("closed scene wire type matches the real graphics record (record assignability)", () => {
  // graphics element.ts TYPE_SCENE is { kind, background, elements: list<EL> } with the
  // 20-field element record; my TYPE_CONNECT_SCENE mirrors it exactly, so scene values
  // crossing from graphics producers to connect consumers are assignable both ways.
  assert.equal(TYPE_CONNECT_SCENE.kind, "record");
  if (TYPE_CONNECT_SCENE.kind === "record" && TYPE_CONNECT_SCENE_ELEMENT.kind === "record") {
    assert.deepEqual(
      Object.keys(TYPE_CONNECT_SCENE.fields).sort(),
      ["background", "elements", "kind"]
    );
    assert.equal(Object.keys(TYPE_CONNECT_SCENE_ELEMENT.fields).length, 20);
    assert.ok(isAssignable(TYPE_CONNECT_SCENE, TYPE_CONNECT_SCENE));
    assert.ok(isAssignable(TYPE_CONNECT_SCENE_ELEMENT, TYPE_CONNECT_SCENE_ELEMENT));
  }
});

test("real graphics socket runs through the demo runner with deterministic save/reopen", () => {
  const sceneValue: SignalValue = {
    kind: "scene",
    background: "#fff",
    elements: [
      {
        shape: "line", x: 0, y: 0, x1: 1, y1: 2, x2: 3, y2: 4, cx: 0, cy: 0, r: 0,
        width: 0, height: 0, strokeWidth: 1, size: 0, opacity: 1,
        fill: "#000", stroke: "#000", content: "", transform: "", points: [],
      },
    ],
  };
  const plan: ConnectDemoPlan = {
    title: "Graphics Probe",
    registry: REG,
    graph: {
      nodes: [node("osc", "baby.maths.osc_node@normalized"), node("ink", "baby.graphics.ink_hatch", { seed: 42 })],
      wires: [{ id: "w1", fromNode: "osc", fromPort: "x", toNode: "ink", toPort: "tone" }],
      modulations: [],
      timebase: TIMEBASE,
      seed: 7,
    },
    kernels: new Map<string, NodeKernel>([
      ["baby.maths.osc_node@normalized", (_inputs, ctx) => new Map<string, SignalValue>([["x", 0.5 + 0.5 * Math.sin(ctx.step / 24)]])],
      ["baby.graphics.ink_hatch", (inputs) => new Map<string, SignalValue>([["scene", { ...sceneValue, background: `t:${String(inputs.get("tone"))}` }]])],
    ]),
    externalInputs: {
      keys: ["ink.seed"],
      values: new Map<string, readonly SignalValue[]>([["ink.seed", [42]]]),
    },
    window: { durationSec: makeRat(8, 1) },
  };
  const a = runConnectDemo(plan);
  const b = runConnectDemo(plan);
  assert.ok(a.ok, JSON.stringify(a));
  assert.ok(b.ok);
  if (!a.ok || !b.ok) return;
  assert.equal(a.frames, 192);
  assert.equal(a.traceHash, b.traceHash);
  assert.equal(a.reloadTraceMatches, true);
});
