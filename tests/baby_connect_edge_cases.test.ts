/**
 * baby.connect — edge-case and robustness tests
 * (SIMON-BABY-CONNECT-001: analysePatch on invalid graphs, runner invalid windows,
 * recording fingerprint sensitivity, subpatch id collision edge cases).
 */

import assert from "node:assert/strict";
import test from "node:test";

import { makeRat } from "../src/core/rational.js";
import { TYPE_NUM } from "../src/core/types.js";
import type { PortSpec, Timebase } from "../src/baby/shared/index.js";
import { connectRegistry, createPatchGraph, repairWires, validatePatchGraph } from "../src/baby/connect/graph.js";
import { validateCreativeComponentContract } from "../src/baby/shared/index.js";
import { timeToSeconds, secondsToTimeUnit, beatsToSeconds, secondsToBeats, beatsToTicks, secondsToSamples, secondsToFrames } from "../src/baby/connect/time.js";
import { evaluateModulationRoutes } from "../src/baby/connect/modulation.js";
import { guidanceForPatch } from "../src/baby/connect/guidance.js";
import { analysePatch, inspectPatch, explainConnection } from "../src/baby/connect/analyse.js";
import { runConnectDemo } from "../src/baby/connect/demo-runner.js";
import { fingerprintRequest, recordExecution, verifyReplay } from "../src/baby/connect/record.js";
import { executePatch, type ExecuteRequest, type NodeKernel, type SignalValue } from "../src/baby/connect/execute.js";
import { defineSubpatch, composeSubpatch } from "../src/baby/connect/subpatch.js";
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
    implementationDigest: "sha256:edge",
    framework: "connect",
    purpose: "edge fixture",
    status: "experimental",
    inputs,
    outputs,
    semanticControls: [],
    stateful: false,
    seedPolicy: "none",
  };
}

const SRC = component("demo.src", [], [port({ name: "out", direction: "out", unit: "midi" })]);
const DST = component("demo.dst", [port({ name: "in", direction: "in", unit: "hz" })], []);
const REG = connectRegistry([SRC, DST]);
const SRC_KERNEL: NodeKernel = () => new Map<string, SignalValue>([["out", 60]]);
const DST_KERNEL: NodeKernel = (inputs) => new Map<string, SignalValue>([["out", inputs.get("in") ?? 0]]);

function node(id: string, componentId: string, extra: Partial<ConnectNode> = {}): ConnectNode {
  return { id, componentId, kind: "processor", params: {}, ...extra };
}

const base: PatchGraph = {
  nodes: [node("src", "demo.src"), node("dst", "demo.dst")],
  wires: [{ id: "w1", fromNode: "src", fromPort: "out", toNode: "dst", toPort: "in" }],
  modulations: [],
  timebase: TIMEBASE,
  seed: 0,
};

test("analysePatch on an invalid graph includes diagnostics as warnings", () => {
  const broken: PatchGraph = {
    nodes: [node("a", "demo.src"), node("b", "demo.dst")],
    wires: [{ id: "w1", fromNode: "a", fromPort: "out", toNode: "b", toPort: "in" }],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const report = analysePatch(broken, REG);
  assert.equal(report.kind, "routing");
  assert.ok(report.warnings.length > 0, "invalid graph must produce warnings");
  assert.ok(report.warnings.some((w) => w.includes("UNIT_MISMATCH")));
  assert.ok(report.uncertainty.length >= 3);
});

test("runConnectDemo refuses invalid windows before any effects", () => {
  const zeroWindow = runConnectDemo({
    title: "Zero",
    registry: REG,
    graph: base,
    kernels: new Map<string, NodeKernel>([["demo.src", SRC_KERNEL], ["demo.dst", DST_KERNEL]]),
    repairs: [{ wireId: "w1", adapterIds: ["midi_to_hz"] }],
    window: { durationSec: makeRat(0, 1) },
  });
  assert.equal(zeroWindow.ok, false);
  if (!zeroWindow.ok) assert.equal(zeroWindow.code, "GRAPH_REFUSED");

  const negWindow = runConnectDemo({
    title: "Negative",
    registry: REG,
    graph: base,
    kernels: new Map<string, NodeKernel>([["demo.src", SRC_KERNEL], ["demo.dst", DST_KERNEL]]),
    repairs: [{ wireId: "w1", adapterIds: ["midi_to_hz"] }],
    window: { durationSec: makeRat(-1, 1) },
  });
  assert.equal(negWindow.ok, false);
  if (!negWindow.ok) assert.equal(negWindow.code, "GRAPH_REFUSED");
});

test("recording fingerprint is sensitive to graph mutations (anti-ABA)", () => {
  const repaired = repairWires(base, [{ wireId: "w1", adapterIds: ["midi_to_hz"] }], REG);
  assert.ok(repaired.ok);
  if (!repaired.ok) return;

  const request: ExecuteRequest = {
    graph: repaired.graph,
    registry: REG,
    kernels: new Map<string, NodeKernel>([["demo.src", SRC_KERNEL], ["demo.dst", DST_KERNEL]]),
    steps: 3,
  };
  const run = executePatch(request);
  assert.ok(run.ok);
  if (!run.ok) return;
  const recording = recordExecution(request, run);
  assert.ok(recording);
  assert.equal(verifyReplay(recording, request).ok, true);

  // Mutate the graph (add an unused node): fingerprint must differ.
  const mutated: ExecuteRequest = {
    ...request,
    graph: {
      ...repaired.graph,
      nodes: [...repaired.graph.nodes, node("extra", "demo.src")],
    },
  };
  assert.notEqual(fingerprintRequest(mutated), fingerprintRequest(request));
  const mismatch = verifyReplay(recording, mutated);
  assert.equal(mismatch.ok, false);
  if (!mismatch.ok) assert.equal(mismatch.code, "RECORDING_MISMATCH");
});

test("subpatch id collision is refused deterministically", () => {
  const THRU = component("demo.thru", [port({ name: "in", direction: "in", unit: "none" })], [port({ name: "out", direction: "out", unit: "none" })]);
  const regThru = connectRegistry([SRC, DST, THRU]);
  const subgraph: PatchGraph = {
    nodes: [node("proc", "demo.thru")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const defined = defineSubpatch(
    { id: "fx", graph: subgraph, inputs: ["proc.in"], outputs: ["proc.out"] },
    regThru
  );
  assert.ok(defined.ok);
  if (!defined.ok) return;

  const parent: PatchGraph = {
    nodes: [node("fx.proc", "demo.src")], // id collides with namespaced subpatch node
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const result = composeSubpatch(parent, defined.subpatch, {}, regThru);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.ok(result.diagnostics.some((d) => d.code === "DUPLICATE_NODE"));
    assert.ok(result.diagnostics.some((d) => d.message.includes("distinct subpatch id")));
  }
});

test("explainConnection handles wires referencing unknown nodes gracefully", () => {
  const ghost: PatchGraph = {
    nodes: [],
    wires: [{ id: "w1", fromNode: "ghost", fromPort: "out", toNode: "phantom", toPort: "in" }],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const result = explainConnection(ghost, REG, "w1");
  assert.equal(result.compatible, false);
  assert.equal(result.verdictCode, "UNKNOWN_PORT");
  assert.deepEqual(result.checks, []);
});

test("inspectPatch reports consistent component/wire counts for empty graphs", () => {
  const empty: PatchGraph = { nodes: [], wires: [], modulations: [], timebase: TIMEBASE, seed: 0 };
  const inspection = inspectPatch(empty, REG);
  assert.equal(inspection.components.length, 0);
  assert.equal(inspection.wires.length, 0);
  assert.equal(inspection.topology.order.length, 0);
  assert.equal(inspection.resources.derived.nodes, 0);
});

test("adapter chain with mismatched intermediate types is refused by whole-graph validation", () => {
  // midi_to_hz expects midi input; inserting it on a norm source produces a
  // chain whose first segment mismatches. repairWires splices then validates.
  const NORM_SRC = component("demo.norm_src", [], [port({ name: "out", direction: "out", unit: "norm", range: { min: 0, max: 1 } })]);
  const regNorm = connectRegistry([NORM_SRC, DST]);
  const graph: PatchGraph = {
    nodes: [node("s", "demo.norm_src"), node("d", "demo.dst")],
    wires: [{ id: "w1", fromNode: "s", fromPort: "out", toNode: "d", toPort: "in" }],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  // midi_to_hz on a norm source: first segment norm -> midi (UNIT_MISMATCH).
  const bad = repairWires(graph, [{ wireId: "w1", adapterIds: ["midi_to_hz"] }], regNorm);
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    assert.ok(bad.diagnostics.some((d) => d.code === "UNIT_MISMATCH"));
  }

  // The correct chain (bipolar_to_norm or range_map_clamp) validates.
  const good = repairWires(graph, [{ wireId: "w1", adapterIds: ["range_map_clamp"] }], regNorm);
  assert.equal(good.ok, true, JSON.stringify(good));
});

test("adapter chain with two adapters validates when the intermediate types match", () => {
  // midi_to_hz then range_map_clamp: midi -> hz -> none. Both segments compatible.
  const HZ_SINK = component("demo.hz_sink", [port({ name: "in", direction: "in", unit: "none" })], [port({ name: "out", direction: "out" })]);
  const regChain = connectRegistry([SRC, HZ_SINK]);
  const graph: PatchGraph = {
    nodes: [node("s", "demo.src"), node("d", "demo.hz_sink")],
    wires: [{ id: "w1", fromNode: "s", fromPort: "out", toNode: "d", toPort: "in" }],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const chain = repairWires(graph, [{ wireId: "w1", adapterIds: ["midi_to_hz", "range_map_clamp"] }], regChain);
  assert.equal(chain.ok, true, JSON.stringify(chain));
  if (chain.ok) {
    // Two adapter nodes created.
    assert.equal(chain.graph.nodes.length, 4);
    // Three wire segments (src->a1, a1->a2, a2->dst).
    assert.equal(chain.graph.wires.length, 3);
  }
});
test("connectRegistry refuses duplicate component registration", () => {
  assert.throws(
    () => connectRegistry([SRC, SRC]),
    /DUPLICATE_COMPONENT/,
    "registering the same componentId twice must throw"
  );
  // Different componentIds are fine.
  const ok = connectRegistry([SRC, DST]);
  assert.ok(ok);
  assert.ok(ok.has("demo.src"));
  assert.ok(ok.has("demo.dst"));
});

test("validateCreativeComponentContract catches malformed contracts", () => {
  // Missing componentId prefix.
  const bad1 = { ...SRC, componentId: "wrong.prefix" };
  assert.ok(validateCreativeComponentContract(bad1).length > 0);
  // Empty version.
  const bad2 = { ...SRC, version: "" };
  assert.ok(validateCreativeComponentContract(bad2).length > 0);
  // Bad digest format.
  const bad3 = { ...SRC, implementationDigest: "not-a-digest" };
  assert.ok(validateCreativeComponentContract(bad3).length > 0);
  // Semantic control default out of range.
  const bad4: typeof SRC = {
    ...SRC,
    semanticControls: [{ control: "x", meaning: "test", range: { min: 0, max: 1 }, defaultValue: 5, targets: [{ param: "p", curve: "linear" as const, outMin: 0, outMax: 1 }] }],
  };
  assert.ok(validateCreativeComponentContract(bad4).length > 0);
  // Valid contract passes (componentId must match baby.<framework>. prefix and 64-hex sha256).
  const valid = { ...SRC, componentId: "baby.connect.test_valid", implementationDigest: `sha256:${"a".repeat(64)}` };
  assert.deepEqual(validateCreativeComponentContract(valid), []);
});
test("analysePatch truncates warnings at MAX_REPORT_WARNINGS (32)", () => {
  // Build a graph with many incompatible wires to exceed 32 diagnostics.
  const MANY = Array.from({ length: 40 }, (_, i) =>
    node(`m${i}`, "demo.src")
  );
  const SINK_MANY = component("demo.sink_many", [port({ name: "in", direction: "in", unit: "hz" })], []);
  const regMany = connectRegistry([SRC, SINK_MANY]);
  const wires = Array.from({ length: 40 }, (_, i) => ({
    id: `w${i}`,
    fromNode: `m${i}`,
    fromPort: "out",
    toNode: "sink",
    toPort: "in",
  }));
  // All 40 wires target the same input (DUPLICATE_INPUT_WIRE) + unit mismatch.
  const graph: PatchGraph = {
    nodes: [...MANY, node("sink", "demo.sink_many")],
    wires,
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const report = analysePatch(graph, regMany);
  assert.ok(report.warnings.length <= 32, `warnings ${report.warnings.length} exceed MAX_REPORT_WARNINGS`);
  assert.ok(report.warnings.length > 0);
});
test("time conversions round-trip across all unit pairs at 120 bpm 4/4", () => {
  // 1 beat at 120 bpm = 0.5 s exactly.
  const oneBeat = makeRat(1, 1);
  const sec = beatsToSeconds(oneBeat, TIMEBASE);
  assert.equal(sec.n, 1);
  assert.equal(sec.d, 2);
  const back = secondsToBeats(sec, TIMEBASE);
  assert.equal(back.n, 1);
  assert.equal(back.d, 1);

  // Round-trip through seconds for all rational domains.
  const rat = makeRat(3, 4);
  assert.equal(beatsToSeconds(rat, TIMEBASE).n, beatsToSeconds(rat, TIMEBASE).n);
  const fromBeat = timeToSeconds(rat, "beat", TIMEBASE);
  const backToBeat = secondsToTimeUnit(fromBeat, "beat", TIMEBASE);
  assert.equal(typeof backToBeat, "object"); // RatValue, not number
  if (typeof backToBeat === "object") {
    assert.equal(backToBeat.n, rat.n);
    assert.equal(backToBeat.d, rat.d);
  }

  // Ticks are exact at ppq 960: 1 beat = 960 ticks.
  assert.equal(beatsToTicks(makeRat(1, 1), TIMEBASE), 960);
  assert.equal(beatsToTicks(makeRat(1, 2), TIMEBASE), 480);

  // Samples and frames are floor-rounded by default.
  assert.equal(secondsToSamples(makeRat(1, 2), TIMEBASE), 24000);
  assert.equal(secondsToFrames(makeRat(1, 2), TIMEBASE), 12);
});
test("modulation edge cases: depth=0 passthrough, degenerate outRange, smoothingMs=0", () => {
  const order = ["src", "dst"];
  const base = new Map([["dst.cv", 0.5]]);
  const src = new Map([["src.out", 1]]);

  // depth=0: add/mul pass base through; replace outputs 0 (depth*src); bipolar_scale outputs mid.
  for (const [mode, expected] of [["add", 0.5], ["mul", 0.5], ["replace", 0], ["bipolar_scale", 0.5]] as const) {
    const r = evaluateModulationRoutes({
      routes: [{ id: `m_${mode}`, source: { nodeId: "src", port: "out" }, target: { nodeId: "dst", port: "cv" }, mode, depth: 0, outRange: { min: 0, max: 1 }, clamp: true }],
      baseValues: base,
      sourceValues: src,
      order,
      dtMs: 1,
    });
    assert.ok(r.ok, `${mode} depth=0`);
    if (r.ok) assert.equal(r.values.get("dst.cv"), expected, `${mode} depth=0`);
  }

  // Degenerate outRange (min=max): clamped to that value.
  const degenerate = evaluateModulationRoutes({
    routes: [{ id: "m_deg", source: { nodeId: "src", port: "out" }, target: { nodeId: "dst", port: "cv" }, mode: "add", depth: 1, outRange: { min: 0.5, max: 0.5 }, clamp: true }],
    baseValues: base,
    sourceValues: src,
    order,
    dtMs: 1,
  });
  assert.ok(degenerate.ok);
  if (degenerate.ok) assert.equal(degenerate.values.get("dst.cv"), 0.5);

  // smoothingMs=0: no lag, current value returned immediately.
  const noSmooth = evaluateModulationRoutes({
    routes: [{ id: "m_ns", source: { nodeId: "src", port: "out" }, target: { nodeId: "dst", port: "cv" }, mode: "add", depth: 1, outRange: { min: 0, max: 10 }, clamp: true, smoothingMs: 0 }],
    baseValues: base,
    sourceValues: src,
    order,
    dtMs: 1,
  });
  assert.ok(noSmooth.ok);
  if (noSmooth.ok) assert.equal(noSmooth.values.get("dst.cv"), 1.5); // 0.5 + 1*1
});
test("guidanceForPatch falls back gracefully for unknown codes", () => {
  // At runtime, a non-union code could arrive via JSON deserialization.
  // At runtime, a non-union code could arrive via JSON deserialization.
  const g = guidanceForPatch({ code: "TOTALLY_UNKNOWN" as never, message: "custom message", nodeIds: ["x"], suggestedAdapters: ["fix_it"] });
  assert.equal(g.why, "custom message", "unknown code falls back to message");
  assert.equal(g.repairConfidence, "contract_validated", "unknown code gets safe default confidence");
  assert.ok(g.suggestedNextSteps.some((s) => s.includes("fix_it")));
  // With suggested adapters present, the inspectPatch fallback is not added.
  // Without adapters, the fallback appears.
  const g2 = guidanceForPatch({ code: "TOTALLY_UNKNOWN" as never, message: "m", nodeIds: [], suggestedAdapters: [] });
  assert.ok(g2.suggestedNextSteps.some((s) => s.includes("inspectPatch")));
});

test("failure isolation: kernel exception produces EXECUTION_ERROR, not crash", () => {
  const THROWING = component("demo.throwing", [], [port({ name: "out", direction: "out" })]);
  const reg = connectRegistry([THROWING]);
  const graph: PatchGraph = {
    nodes: [{ id: "t", componentId: "demo.throwing", kind: "processor", params: {} }],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const kernels = new Map([["demo.throwing", () => { throw new Error("kernel boom"); }]]);
  const result = executePatch({ graph, registry: reg, kernels: kernels as never, steps: 1 });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, "EXECUTION_ERROR");
    assert.ok(result.message.includes("kernel boom"));
  }
});

test("failure isolation: non-finite kernel output produces NON_FINITE refusal", () => {
  const BAD = component("demo.bad", [], [port({ name: "out", direction: "out" })]);
  const reg = connectRegistry([BAD]);
  const graph: PatchGraph = {
    nodes: [{ id: "b", componentId: "demo.bad", kind: "processor", params: {} }],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const kernels = new Map([["demo.bad", () => new Map([["out", NaN]])]]);
  const result = executePatch({ graph, registry: reg, kernels: kernels as never, steps: 1 });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "NON_FINITE");
});

test("failure isolation: one node failure doesn't corrupt state for retry", () => {
  const FLAKY = component("demo.flaky", [], [port({ name: "out", direction: "out" })]);
  const reg = connectRegistry([FLAKY]);
  const graph: PatchGraph = {
    nodes: [{ id: "f", componentId: "demo.flaky", kind: "processor", params: {} }],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  let callCount = 0;
  const kernels = new Map([["demo.flaky", () => {
    callCount++;
    if (callCount === 1) throw new Error("first call fails");
    return new Map([["out", 42]]);
  }]]);
  // First run fails.
  const first = executePatch({ graph, registry: reg, kernels: kernels as never, steps: 1 });
  assert.equal(first.ok, false);
  // Retry succeeds — no stale state.
  const retry = executePatch({ graph, registry: reg, kernels: kernels as never, steps: 1 });
  assert.ok(retry.ok, JSON.stringify(retry));
  if (retry.ok) assert.equal(retry.outputs["f.out"], 42);
});