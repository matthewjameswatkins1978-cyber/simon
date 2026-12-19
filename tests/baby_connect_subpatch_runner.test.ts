/**
 * baby.connect — subpatch + runner + recording integration
 * (SIMON-BABY-CONNECT-001: reusable subpatches and deterministic replay combined).
 *
 * Exercises the interaction of subpatch composition, the demo runner,
 * recording/replay verification, and modulation routes that cross subpatch
 * boundaries — the composition surface the integrated demonstration will use.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { makeRat } from "../src/core/rational.js";
import { TYPE_NUM } from "../src/core/types.js";
import type { PortSpec, Timebase } from "../src/baby/shared/index.js";
import { connectRegistry } from "../src/baby/connect/graph.js";
import { defineSubpatch, composeSubpatch } from "../src/baby/connect/subpatch.js";
import { runConnectDemo, type ConnectDemoPlan } from "../src/baby/connect/demo-runner.js";
import { recordExecution, verifyReplay, fingerprintRequest } from "../src/baby/connect/record.js";
import { executePatch, type ExecuteRequest, type NodeKernel, type SignalValue } from "../src/baby/connect/execute.js";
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
    implementationDigest: "sha256:integration",
    framework: "connect",
    purpose: "integration fixture",
    status: "experimental",
    inputs,
    outputs,
    semanticControls: [],
    stateful: false,
    seedPolicy: "none",
  };
}

const SRC = component(
  "demo.src",
  [],
  [port({ name: "out", direction: "out", unit: "norm", range: { min: 0, max: 1 }, numericRateHz: 24 })]
);
const PROC = component(
  "demo.proc",
  [
    port({ name: "in", direction: "in", unit: "norm", range: { min: 0, max: 1 }, modulatable: true }),
    port({ name: "cv", direction: "in", unit: "norm", range: { min: 0, max: 1 }, modulatable: true }),
  ],
  [port({ name: "out", direction: "out", unit: "norm", range: { min: 0, max: 1 } })]
);
const SINK = component("demo.sink", [port({ name: "in", direction: "in", unit: "norm", range: { min: 0, max: 1 } })], [
  port({ name: "out", direction: "out" }),
]);
const REG = connectRegistry([SRC, PROC, SINK]);

const node = (id: string, componentId: string, extra: Partial<ConnectNode> = {}): ConnectNode => ({
  id,
  componentId,
  kind: "processor",
  params: {},
  ...extra,
});

const SRC_KERNEL: NodeKernel = (_inputs, ctx) =>
  new Map<string, SignalValue>([["out", 0.5 + 0.4 * Math.sin(ctx.step / 24)]]);
const PROC_KERNEL: NodeKernel = (inputs) =>
  new Map<string, SignalValue>([["out", ((inputs.get("in") as number) ?? 0) + ((inputs.get("cv") as number) ?? 0)]]);
const SINK_KERNEL: NodeKernel = (inputs) =>
  new Map<string, SignalValue>([["out", inputs.get("in") ?? 0]]);

const KERNELS = () =>
  new Map<string, NodeKernel>([
    ["demo.src", SRC_KERNEL],
    ["demo.proc", PROC_KERNEL],
    ["demo.sink", SINK_KERNEL],
  ]);

test("subpatch composition + demo runner + recording: full deterministic lifecycle", () => {
  // Subpatch: one processor with a modulation route inside.
  const subgraph: PatchGraph = {
    nodes: [node("proc", "demo.proc")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const defined = defineSubpatch(
    { id: "fx", graph: subgraph, inputs: ["proc.in", "proc.cv"], outputs: ["proc.out"] },
    REG
  );
  assert.ok(defined.ok, JSON.stringify(defined));
  if (!defined.ok) return;

  // Parent: src drives fx.in; a modulation route drives fx.cv from src.out (crosses the boundary).
  const parent: PatchGraph = {
    nodes: [node("src", "demo.src"), node("sink", "demo.sink")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 99,
  };
  const composed = composeSubpatch(
    parent,
    defined.subpatch,
    {
      inputs: {
        "proc.in": { fromNode: "src", fromPort: "out" },
        "proc.cv": { fromNode: "src", fromPort: "out" },
      },
      outputs: { "proc.out": { toNode: "sink", toPort: "in" } },
    },
    REG
  );
  assert.ok(composed.ok, JSON.stringify(composed));
  if (!composed.ok) return;

  const graph: PatchGraph = {
    ...composed.graph,
    modulations: [
      {
        id: "m_cross",
        source: { nodeId: "src", port: "out" },
        target: { nodeId: "fx.proc", port: "cv" },
        mode: "add",
        depth: 0.3,
        outRange: { min: 0, max: 1 },
        clamp: true,
      },
    ],
  };

  const plan: ConnectDemoPlan = {
    title: "Subpatch Integration",
    registry: REG,
    graph,
    kernels: KERNELS(),
    window: { durationSec: makeRat(8, 1) },
  };
  const a = runConnectDemo(plan);
  const b = runConnectDemo(plan);
  assert.ok(a.ok, JSON.stringify(a));
  assert.ok(b.ok);
  if (!a.ok || !b.ok) return;
  assert.equal(a.frames, 192);
  assert.equal(a.traceHash, b.traceHash, "subpatch composition must be deterministic");
  assert.equal(a.reloadTraceMatches, true, "save/reopen must preserve subpatch execution");
  assert.ok(a.recording);
  assert.equal(a.replayVerified, true);

  // Recording is anti-ABA: a different step count is refused as a mismatch.
  const request: ExecuteRequest = {
    graph,
    registry: REG,
    kernels: KERNELS(),
    steps: 192,
    dtMs: 1000 / 24,
  };
  const run = executePatch(request);
  assert.ok(run.ok);
  if (!run.ok) return;
  const recording = recordExecution(request, run);
  assert.ok(recording);
  assert.equal(verifyReplay(recording, request).ok, true);
  const different = verifyReplay(recording, { ...request, steps: 100 });
  assert.equal(different.ok, false);
  if (!different.ok) assert.equal(different.code, "RECORDING_MISMATCH");

  // Fingerprint ignores authority (grants and host kernels never leak into recordings).
  assert.equal(
    fingerprintRequest({ ...request, grants: ["audio.render_wav"] }),
    fingerprintRequest(request),
    "grants must not affect the data fingerprint"
  );
});

test("subpatch boundary wires are validated like any other wire (no bypass)", () => {
  // Subpatch with an incompatible boundary output.
  const subgraph: PatchGraph = {
    nodes: [node("proc", "demo.proc")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const defined = defineSubpatch(
    { id: "fx", graph: subgraph, inputs: ["proc.in"], outputs: ["proc.out"] },
    REG
  );
  assert.ok(defined.ok);
  if (!defined.ok) return;

  // Wire the subpatch output (norm [0,1]) into a sink expecting hz (mismatched).
  const BAD_SINK = component(
    "demo.bad_sink",
    [port({ name: "in", direction: "in", unit: "hz", range: { min: 0, max: 20000 } })],
    [port({ name: "out", direction: "out" })]
  );
  const reg = connectRegistry([SRC, PROC, BAD_SINK]);
  const parent: PatchGraph = {
    nodes: [node("src", "demo.src"), node("sink", "demo.bad_sink")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const composed = composeSubpatch(
    parent,
    defined.subpatch,
    {
      inputs: { "proc.in": { fromNode: "src", fromPort: "out" } },
      outputs: { "proc.out": { toNode: "sink", toPort: "in" } },
    },
    reg
  );
  assert.equal(composed.ok, false);
  if (!composed.ok) {
    assert.ok(composed.diagnostics.some((d) => d.code === "UNIT_MISMATCH"));
  }
});

test("modulation routes through subpatch boundaries are validated and executed", () => {
  const subgraph: PatchGraph = {
    nodes: [node("proc", "demo.proc")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const defined = defineSubpatch(
    { id: "fx", graph: subgraph, inputs: ["proc.in", "proc.cv"], outputs: ["proc.out"] },
    REG
  );
  assert.ok(defined.ok);
  if (!defined.ok) return;
  const parent: PatchGraph = {
    nodes: [node("src", "demo.src"), node("sink", "demo.sink")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 1,
  };
  const composed = composeSubpatch(
    parent,
    defined.subpatch,
    {
      inputs: {
        "proc.in": { fromNode: "src", fromPort: "out" },
        "proc.cv": { fromNode: "src", fromPort: "out" },
      },
      outputs: { "proc.out": { toNode: "sink", toPort: "in" } },
    },
    REG
  );
  assert.ok(composed.ok);
  if (!composed.ok) return;

  // Modulation targeting a namespaced subpatch port from a parent node.
  const graph: PatchGraph = {
    ...composed.graph,
    modulations: [
      {
        id: "m_ns",
        source: { nodeId: "src", port: "out" },
        target: { nodeId: "fx.proc", port: "cv" },
        mode: "mul",
        depth: 1,
        outRange: { min: 0, max: 1 },
        clamp: true,
      },
    ],
  };
  const request: ExecuteRequest = {
    graph,
    registry: REG,
    kernels: KERNELS(),
    steps: 10,
    dtMs: 1000 / 24,
  };
  const run = executePatch(request);
  assert.ok(run.ok, JSON.stringify(run));
  if (run.ok) {
    assert.equal(run.steps, 10);
  }
});
