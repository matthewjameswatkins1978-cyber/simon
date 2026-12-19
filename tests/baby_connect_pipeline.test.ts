/**
 * baby.connect — engine pipeline: fan-out, explicit merge/mix, event routing
 * (SIMON-BABY-CONNECT-001 acceptance: fan-out, explicit merging and mixing,
 * scheduling and event routing — exercised end-to-end through the engine).
 */

import assert from "node:assert/strict";
import test from "node:test";

import { makeRat } from "../src/core/rational.js";
import { TYPE_NUM, typeRecord, TYPE_TEXT, typeList } from "../src/core/types.js";
import { TYPE_RAT } from "../src/baby/shared/index.js";
import type { PortSpec, Timebase } from "../src/baby/shared/index.js";
import { connectRegistry, createPatchGraph, validatePatchGraph } from "../src/baby/connect/graph.js";
import {
  executePatch,
  type ExecuteRequest,
  type EventValue,
  type NodeKernel,
  type SignalValue,
} from "../src/baby/connect/execute.js";
import type { ConnectComponentContract, ConnectNode, PatchGraph } from "../src/baby/connect/types.js";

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

function component(
  componentId: string,
  inputs: readonly PortSpec[],
  outputs: readonly PortSpec[]
): ConnectComponentContract {
  return {
    componentId,
    version: "0.1.0",
    implementationDigest: "sha256:pipeline",
    framework: "connect",
    purpose: "pipeline fixture",
    status: "experimental",
    inputs,
    outputs,
    semanticControls: [],
    stateful: false,
    seedPolicy: "none",
  };
}

const EVT_REC = typeRecord({ time: TYPE_RAT, kind: TYPE_TEXT, value: TYPE_NUM, priority: TYPE_NUM });
const EVT_LIST = typeList(EVT_REC);

const SRC_A = component(
  "demo.src_a",
  [],
  [port({ name: "out", direction: "out", signalKind: "event", rate: "event", unit: "none", cardinality: "single", simonType: EVT_REC })]
);
const SRC_B = component(
  "demo.src_b",
  [],
  [port({ name: "out", direction: "out", signalKind: "event", rate: "event", unit: "none", cardinality: "single", simonType: EVT_REC })]
);
const CONSUMER = component(
  "demo.consumer",
  [port({ name: "in", direction: "in", signalKind: "event", rate: "event", unit: "none", cardinality: "list", simonType: EVT_LIST })],
  [port({ name: "out", direction: "out" })]
);
const SCALAR_A = component(
  "demo.scalar_a",
  [],
  [port({ name: "out", direction: "out", signalKind: "scalar", rate: "control", unit: "bipolar", range: { min: -1, max: 1 } })]
);
const SCALAR_B = component(
  "demo.scalar_b",
  [],
  [port({ name: "out", direction: "out", signalKind: "scalar", rate: "control", unit: "bipolar", range: { min: -1, max: 1 } })]
);
const SINK = component(
  "demo.sink",
  [port({ name: "in", direction: "in", signalKind: "scalar", rate: "control", unit: "bipolar", range: { min: -1, max: 1 } })],
  [port({ name: "out", direction: "out" })]
);
const FANOUT = component(
  "demo.fanout_consumer",
  [port({ name: "in", direction: "in", signalKind: "scalar", rate: "control", unit: "bipolar", range: { min: -1, max: 1 } })],
  [port({ name: "out", direction: "out" })]
);

const REG = connectRegistry([SRC_A, SRC_B, CONSUMER, SCALAR_A, SCALAR_B, SINK, FANOUT]);
const node = (id: string, componentId: string, extra: Partial<ConnectNode> = {}): ConnectNode => ({
  id,
  componentId,
  kind: "processor",
  params: {},
  ...extra,
});

function evt(t: number, value: number, priority = 0): EventValue {
  return { time: makeRat(t, 1), kind: "event", value, priority };
}

const KERNELS = () =>
  new Map<string, NodeKernel>([
    // src_a emits 3 events per step window
    ["demo.src_a", (_i, ctx) => new Map<string, SignalValue>([
      ["out", evt(ctx.step * 2, 1)],
    ])],
    ["demo.src_b", (_i, ctx) => new Map<string, SignalValue>([
      ["out", evt(ctx.step * 2, 10, 1)],
    ])],
    ["demo.consumer", (inputs) => new Map<string, SignalValue>([["out", inputs.get("in") ?? []]])],
    ["demo.scalar_a", (_i, ctx) => new Map<string, SignalValue>([["out", Math.sin(ctx.step / 10)]])],
    ["demo.scalar_b", (_i, ctx) => new Map<string, SignalValue>([["out", Math.cos(ctx.step / 10)]])],
    ["demo.sink", (inputs) => new Map<string, SignalValue>([["out", inputs.get("in") ?? 0]])],
    ["demo.fanout_consumer", (inputs) => new Map<string, SignalValue>([["out", (inputs.get("in") as number) * 2]])],
  ]);

test("fan-out: one source drives multiple consumers with independent copies", () => {
  const graph: PatchGraph = {
    nodes: [node("src", "demo.scalar_a"), node("c1", "demo.fanout_consumer"), node("c2", "demo.fanout_consumer")],
    wires: [
      { id: "w1", fromNode: "src", fromPort: "out", toNode: "c1", toPort: "in" },
      { id: "w2", fromNode: "src", fromPort: "out", toNode: "c2", toPort: "in" },
    ],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const result = executePatch({ graph, registry: REG, kernels: KERNELS(), steps: 5 });
  assert.ok(result.ok, JSON.stringify(result));
  if (!result.ok) return;
  // Both consumers see the same value from the shared source.
  assert.equal(result.outputs["c1.out"], result.outputs["c2.out"]);
  assert.equal(result.outputs["c1.out"], (result.outputs["src.out"] as number) * 2);
});

test("explicit merge: merge_events combines two event sources in canonical order", () => {
  const graph: PatchGraph = {
    nodes: [
      node("a", "demo.src_a"),
      node("b", "demo.src_b"),
      node("merge", "baby.connect.merge_events"),
      node("sink", "demo.consumer"),
    ],
    wires: [
      { id: "w1", fromNode: "a", fromPort: "out", toNode: "merge", toPort: "a" },
      { id: "w2", fromNode: "b", fromPort: "out", toNode: "merge", toPort: "b" },
      { id: "w3", fromNode: "merge", fromPort: "out", toNode: "sink", toPort: "in" },
    ],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const validated = validatePatchGraph(graph, REG);
  assert.ok(validated.ok, JSON.stringify(validated));
  const result = executePatch({ graph, registry: REG, kernels: KERNELS(), steps: 3 });
  assert.ok(result.ok, JSON.stringify(result));
  if (!result.ok) return;
  // merge_events output is a list of EventValues sorted by (timeRat, priority).
  const merged = result.outputs["sink.out"];
  assert.ok(Array.isArray(merged), "merge_events output must be a list");
  const events = merged as readonly EventValue[];
  // Check canonical ordering: non-decreasing time, then priority within same time.
  for (let i = 1; i < events.length; i++) {
    const prev = events[i - 1]!;
    const curr = events[i]!;
    const tPrev = prev.time.n / prev.time.d;
    const tCurr = curr.time.n / curr.time.d;
    if (tPrev === tCurr) {
      assert.ok(prev.priority <= curr.priority, `priority ordering broken at ${i}`);
    } else {
      assert.ok(tPrev < tCurr, `time ordering broken at ${i}`);
    }
  }
});

test("explicit mix: mix_scalar combines scalar sources with clamped output", () => {
  const graph: PatchGraph = {
    nodes: [
      node("a", "demo.scalar_a"),
      node("b", "demo.scalar_b"),
      node("mix", "baby.connect.mix_scalar"),
      node("sink", "demo.sink"),
    ],
    wires: [
      { id: "w1", fromNode: "a", fromPort: "out", toNode: "mix", toPort: "a" },
      { id: "w2", fromNode: "b", fromPort: "out", toNode: "mix", toPort: "b" },
      { id: "w3", fromNode: "mix", fromPort: "out", toNode: "sink", toPort: "in" },
    ],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const result = executePatch({ graph, registry: REG, kernels: KERNELS(), steps: 10, dtMs: 100 });
  assert.ok(result.ok, JSON.stringify(result));
  if (!result.ok) return;
  // Output is within the clamped bipolar range [-1, 1].
  const out = result.outputs["sink.out"];
  assert.equal(typeof out, "number");
  assert.ok((out as number) >= -1 && (out as number) <= 1, `mix output ${String(out)} escaped [-1,1]`);
});

test("wire-stacking into merge_events inputs is not implicit — explicit combiner required", () => {
  // Attempting to drive merge.a from both src_a and src_b is refused.
  const stacked: PatchGraph = {
    nodes: [node("a", "demo.src_a"), node("b", "demo.src_b"), node("merge", "baby.connect.merge_events")],
    wires: [
      { id: "w1", fromNode: "a", fromPort: "out", toNode: "merge", toPort: "a" },
      { id: "w2", fromNode: "b", fromPort: "out", toNode: "merge", toPort: "a" },
    ],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const result = validatePatchGraph(stacked, REG);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.ok(result.diagnostics.some((d) => d.code === "DUPLICATE_INPUT_WIRE"));
  }
});
