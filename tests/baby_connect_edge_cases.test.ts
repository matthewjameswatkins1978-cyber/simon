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
