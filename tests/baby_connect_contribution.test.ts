/**
 * baby.connect — framework contribution, subpatch reuse and
 * recording/replay tests (SIMON-BABY-CONNECT-001 increment 4).
 */

import assert from "node:assert/strict";
import test from "node:test";

import { check } from "../src/core/checker.js";
import { plan } from "../src/core/eval.js";
import { TYPE_NUM } from "../src/core/types.js";
import { REFERENCE_MANIFEST } from "../src/host/reference-capabilities.js";
import { STD_TIME } from "../src/stdlib/time.js";
import {
  validateCreativeComponentContract,
  type PortSpec,
  type Timebase,
} from "../src/baby/shared/index.js";
import {
  BABY_CONNECT_CONTRIBUTION,
  BABY_CONNECT_MANIFEST_DIGEST,
  ALL_BUILTIN_COMPONENTS,
  connectRegistry,
} from "../src/baby/connect/index.js";
import { defineSubpatch, composeSubpatch } from "../src/baby/connect/subpatch.js";
import {
  fingerprintRequest,
  recordExecution,
  verifyReplay,
  RECORDING_SCHEMA,
} from "../src/baby/connect/record.js";
import { executePatch, type ExecuteRequest, type NodeKernel, type SignalValue } from "../src/baby/connect/execute.js";
import type {
  ConnectComponentContract,
  ConnectNode,
  PatchGraph,
} from "../src/baby/connect/types.js";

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
  outputs: readonly PortSpec[],
  extra: Partial<ConnectComponentContract> = {}
): ConnectComponentContract {
  return {
    componentId,
    version: "0.1.0",
    implementationDigest: "sha256:3333333333333333333333333333333333333333333333333333333333333333",
    framework: "connect",
    purpose: "test fixture",
    status: "experimental",
    inputs,
    outputs,
    semanticControls: [],
    stateful: false,
    seedPolicy: "none",
    ...extra,
  };
}

function node(id: string, componentId: string, extra: Partial<ConnectNode> = {}): ConnectNode {
  return { id, componentId, kind: "processor", params: {}, ...extra };
}

const SRC = component("baby.connect.test_src", [], [port({ name: "out", direction: "out", unit: "none" })]);
const DST = component("baby.connect.test_dst", [port({ name: "in", direction: "in", unit: "none" })], []);
const REG = connectRegistry([SRC, DST]);
const SRC_KERNEL: NodeKernel = () => new Map<string, SignalValue>([["out", 60]]);
const DST_KERNEL: NodeKernel = (inputs) => new Map<string, SignalValue>([["out", inputs.get("in") ?? null]]);

// ---------------------------------------------------------------------------
// Framework contribution
// ---------------------------------------------------------------------------

test("BABY_CONNECT_CONTRIBUTION registers every built-in as a validated overlay", () => {
  const contribution = BABY_CONNECT_CONTRIBUTION;
  assert.equal(contribution.framework, "connect");
  assert.equal(contribution.pureLibraries.length, 0, "no competing registry: facade wiring is Antigravity's");
  assert.equal(Object.keys(contribution.overlays).length, ALL_BUILTIN_COMPONENTS.length);
  assert.equal(ALL_BUILTIN_COMPONENTS.length, 25, "5 graph components + 20 adapters");
  assert.equal(typeof BABY_CONNECT_MANIFEST_DIGEST, "string");
  assert.match(BABY_CONNECT_MANIFEST_DIGEST, /^sha256:[0-9a-f]{64}$/);

  for (const contract of ALL_BUILTIN_COMPONENTS) {
    const overlay = contribution.overlays[contract.componentId];
    assert.ok(overlay, `missing overlay for ${contract.componentId}`);
    assert.deepEqual(overlay.creative, contract);
    const errors = validateCreativeComponentContract(contract);
    assert.deepEqual(errors, [], `contract ${contract.componentId} invalid: ${errors.join("; ")}`);
    assert.ok(overlay.failureCodes && overlay.failureCodes.length > 10);
  }
});

test("contribution Layer C examples are executable Simon sources, not concepts", () => {
  const stdById = new Map([[STD_TIME.id, STD_TIME]]);
  for (const example of BABY_CONNECT_CONTRIBUTION.examples) {
    const libraries = example.libraries.map((id) => {
      const lib = stdById.get(id);
      assert.ok(lib, `example declares unknown library '${id}'`);
      return lib!;
    });
    const result = check(example.source, { manifest: REFERENCE_MANIFEST, libraries });
    assert.equal(result.status, example.expectedStatus, `example '${example.title}' status ${result.status}`);
    assert.equal(typeof example.event, "string");
  }
  assert.equal(STD_TIME.id, "std.time");

  for (const doc of BABY_CONNECT_CONTRIBUTION.docs) {
    assert.ok(doc.explanation.length > 40);
    assert.ok(doc.examples.length >= 1);
    assert.ok(doc.diagnosticsHints && doc.diagnosticsHints.length >= 1);
  }
});

// ---------------------------------------------------------------------------
// Reusable subpatches
// ---------------------------------------------------------------------------

test("subpatches compose into parent patches with deterministic namespaced ids", () => {
  const subgraph: PatchGraph = {
    nodes: [node("conv", "baby.connect.adapter.midi_to_hz")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const defined = defineSubpatch(
    { id: "gain", graph: subgraph, inputs: ["conv.in"], outputs: ["conv.out"] },
    REG
  );
  assert.equal(defined.ok, true, JSON.stringify(defined));
  if (!defined.ok) return;

  const parent: PatchGraph = {
    nodes: [node("src", "baby.connect.test_src"), node("dst", "baby.connect.test_dst")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 5,
  };
  const composed = composeSubpatch(
    parent,
    defined.subpatch,
    {
      inputs: { "conv.in": { fromNode: "src", fromPort: "out" } },
      outputs: { "conv.out": { toNode: "dst", toPort: "in" } },
    },
    REG
  );
  assert.equal(composed.ok, true, JSON.stringify(composed));
  if (!composed.ok) return;
  assert.ok(composed.graph.nodes.some((n) => n.id === "gain.conv"));
  assert.ok(composed.graph.wires.some((w) => w.id === "gain.in_conv_in"));

  // The composed graph executes deterministically with the adapter semantics.
  const request: ExecuteRequest = {
    graph: composed.graph,
    registry: REG,
    kernels: new Map<string, NodeKernel>([
      ["baby.connect.test_src", SRC_KERNEL],
      ["baby.connect.test_dst", DST_KERNEL],
    ]),
    steps: 1,
  };
  const run = executePatch(request);
  assert.ok(run.ok, JSON.stringify(run));
  if (run.ok) {
    const hz = run.outputs["dst.out"];
    assert.ok(typeof hz === "number");
    assert.ok(Math.abs((hz as number) - 440 * Math.pow(2, (60 - 69) / 12)) < 1e-9);
  }

  // A second instance needs a distinct id; the same id collides deterministically.
  const again = composeSubpatch(
    parent,
    defined.subpatch,
    {
      inputs: { "conv.in": { fromNode: "src", fromPort: "out" } },
      outputs: { "conv.out": { toNode: "dst", toPort: "in" } },
    },
    REG
  );
  assert.deepEqual(again, composed, "composition must be deterministic");

  const parentWithInstance = composed.ok ? composed.graph : parent;
  const collision = composeSubpatch(
    parentWithInstance,
    defined.subpatch,
    {
      inputs: { "conv.in": { fromNode: "src", fromPort: "out" } },
      outputs: { "conv.out": { toNode: "dst", toPort: "in" } },
    },
    REG
  );
  assert.equal(collision.ok, false);
  if (!collision.ok) {
    assert.ok(collision.diagnostics.some((d) => d.code === "DUPLICATE_NODE"));
  }
});

test("subpatch definition and composition refuse malformed boundaries", () => {
  const subgraph: PatchGraph = {
    nodes: [node("conv", "baby.connect.adapter.midi_to_hz")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const badKey = defineSubpatch({ id: "gain", graph: subgraph, inputs: ["conv.nope"], outputs: ["conv.out"] }, REG);
  assert.equal(badKey.ok, false);
  if (!badKey.ok) assert.ok(badKey.diagnostics.some((d) => d.code === "UNKNOWN_PORT"));

  const overlapping = defineSubpatch({ id: "gain", graph: subgraph, inputs: ["conv.out"], outputs: ["conv.out"] }, REG);
  assert.equal(overlapping.ok, false);
  if (!overlapping.ok) assert.ok(overlapping.diagnostics.some((d) => d.code === "INVALID_REQUEST"));

  const dottedId = defineSubpatch({ id: "ga.in", graph: subgraph, inputs: ["conv.in"], outputs: ["conv.out"] }, REG);
  assert.equal(dottedId.ok, false);
  if (!dottedId.ok) assert.ok(dottedId.diagnostics.some((d) => d.code === "INVALID_REQUEST"));

  const defined = defineSubpatch({ id: "gain", graph: subgraph, inputs: ["conv.in"], outputs: ["conv.out"] }, REG);
  assert.ok(defined.ok);
  if (!defined.ok) return;
  const parent: PatchGraph = {
    nodes: [node("src", "baby.connect.test_src"), node("dst", "baby.connect.test_dst")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const unknownBoundary = composeSubpatch(
    parent,
    defined.subpatch,
    { inputs: { "conv.nope": { fromNode: "src", fromPort: "out" } } },
    REG
  );
  assert.equal(unknownBoundary.ok, false);
  if (!unknownBoundary.ok) assert.ok(unknownBoundary.diagnostics.some((d) => d.code === "UNKNOWN_PORT"));
});

// ---------------------------------------------------------------------------
// Recording and deterministic replay
// ---------------------------------------------------------------------------

test("recordings capture outcomes and replay verification is anti-ABA", () => {
  const graph: PatchGraph = {
    nodes: [node("src", "baby.connect.test_src"), node("dst", "baby.connect.test_dst")],
    wires: [{ id: "w1", fromNode: "src", fromPort: "out", toNode: "dst", toPort: "in" }],
    modulations: [],
    timebase: TIMEBASE,
    seed: 7,
  };
  const request: ExecuteRequest = {
    graph,
    registry: REG,
    kernels: new Map<string, NodeKernel>([
      ["baby.connect.test_src", SRC_KERNEL],
      ["baby.connect.test_dst", DST_KERNEL],
    ]),
    steps: 3,
  };
  const result = executePatch(request);
  assert.ok(result.ok);
  if (!result.ok) return;

  const recording = recordExecution(request, result);
  assert.ok(recording);
  assert.equal(recording.schema, RECORDING_SCHEMA);
  assert.equal(recording.traceHash, result.traceHash);
  assert.equal(recording.requestFingerprint, fingerprintRequest(request));

  // Exact replay verifies.
  assert.deepEqual(verifyReplay(recording, request), { ok: true });

  // A different request is refused as a mismatch (not silently compared).
  const different: ExecuteRequest = { ...request, steps: 4 };
  const mismatch = verifyReplay(recording, different);
  assert.equal(mismatch.ok, false);
  if (!mismatch.ok) assert.equal(mismatch.code, "RECORDING_MISMATCH");

  // Tampered recorded trace cannot verify against the real execution.
  const tampered = { ...recording, traceHash: "sha256:0000000000000000000000000000000000000000000000000000000000000000" };
  const drift = verifyReplay(tampered, request);
  assert.equal(drift.ok, false);
  if (!drift.ok) assert.equal(drift.code, "REPLAY_FAILED");

  // Failed executions are never recorded as successes.
  const failed: ExecuteRequest = { ...request, steps: -1 };
  const failedResult = executePatch(failed);
  assert.equal(failedResult.ok, false);
  assert.equal(recordExecution(failed, failedResult), null);
});

test("recordings never carry authority: grants and host kernels are outside the fingerprint", () => {
  const graph: PatchGraph = {
    nodes: [node("src", "baby.connect.test_src"), node("dst", "baby.connect.test_dst")],
    wires: [{ id: "w1", fromNode: "src", fromPort: "out", toNode: "dst", toPort: "in" }],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const kernels = new Map<string, NodeKernel>([
    ["baby.connect.test_src", SRC_KERNEL],
    ["baby.connect.test_dst", DST_KERNEL],
  ]);
  const a: ExecuteRequest = { graph, registry: REG, kernels, steps: 1, grants: [] };
  const b: ExecuteRequest = { graph, registry: REG, kernels, steps: 1, grants: ["audio.render_wav"] };
  assert.equal(fingerprintRequest(a), fingerprintRequest(b), "grants must not affect the data fingerprint");
  const runA = executePatch(a);
  const runB = executePatch(b);
  assert.ok(runA.ok && runB.ok);
  if (runA.ok && runB.ok) assert.equal(runA.traceHash, runB.traceHash);
});

test("contribution Layer C examples execute with expected results", () => {
  const stdById = new Map([[STD_TIME.id, STD_TIME]]);
  for (const example of BABY_CONNECT_CONTRIBUTION.examples) {
    const libraries = example.libraries.map((id) => stdById.get(id)!);
    const checked = check(example.source, { manifest: REFERENCE_MANIFEST, libraries });
    assert.equal(checked.status, "valid", `example '${example.title}' must compile`);
    const planResult = plan(checked, example.event!, null, 0);
    assert.equal(planResult.ok, true, `example '${example.title}' must plan`);
    if (planResult.ok) {
      assert.equal(typeof planResult.state, "number", `example '${example.title}' must return a numeric state`);
    }
  }
});