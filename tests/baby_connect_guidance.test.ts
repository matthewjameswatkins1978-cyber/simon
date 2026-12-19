/**
 * baby.connect — diagnostic guidance shape tests
 * (SIMON-BABY-CONNECT-001: actionable diagnostics on the diagnoseWithContract shape).
 */

import assert from "node:assert/strict";
import test from "node:test";

import { TYPE_NUM } from "../src/core/types.js";
import type { PortSpec, Timebase } from "../src/baby/shared/index.js";
import { connectRegistry, createPatchGraph, validatePatchGraph } from "../src/baby/connect/graph.js";
import { guidanceForPatch, guidanceForPatchAll } from "../src/baby/connect/guidance.js";
import type { ConnectComponentContract, PatchGraph } from "../src/baby/connect/types.js";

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

const SRC: ConnectComponentContract = {
  componentId: "baby.connect.test_src",
  version: "0.1.0",
  implementationDigest: "sha256:g",
  framework: "connect",
  purpose: "fixture",
  status: "experimental",
  inputs: [],
  outputs: [port({ name: "out", direction: "out", unit: "midi" })],
  semanticControls: [],
  stateful: false,
  seedPolicy: "none",
};
const DST: ConnectComponentContract = {
  componentId: "baby.connect.test_dst",
  version: "0.1.0",
  implementationDigest: "sha256:g",
  framework: "connect",
  purpose: "fixture",
  status: "experimental",
  inputs: [port({ name: "in", direction: "in", unit: "hz", range: { min: 0, max: 20000, clamp: true } })],
  outputs: [],
  semanticControls: [],
  stateful: false,
  seedPolicy: "none",
};
const REG = connectRegistry([SRC, DST]);

test("guidanceForPatch produces the diagnoseWithContract shape with actionable steps", () => {
  const graph: PatchGraph = {
    nodes: [
      { id: "src", componentId: "baby.connect.test_src", kind: "processor", params: {} },
      { id: "dst", componentId: "baby.connect.test_dst", kind: "processor", params: {} },
    ],
    wires: [{ id: "w1", fromNode: "src", fromPort: "out", toNode: "dst", toPort: "in" }],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const result = validatePatchGraph(graph, REG);
  assert.equal(result.ok, false);
  if (result.ok) return;

  const all = guidanceForPatchAll(result.diagnostics);
  assert.equal(all.length, result.diagnostics.length);

  const unitGuidance = all.find((g) => g.code === "UNIT_MISMATCH")!;
  assert.ok(unitGuidance);
  // Shape: code, message, where, why, relatedSymbolIds, suggestedNextSteps, repairConfidence.
  assert.equal(typeof unitGuidance.message, "string");
  assert.ok(unitGuidance.where.line >= 0 && unitGuidance.where.end >= unitGuidance.where.start);
  assert.ok(unitGuidance.why.length > 10);
  assert.deepEqual(unitGuidance.relatedSymbolIds, ["src", "dst"]);
  assert.ok(unitGuidance.suggestedNextSteps.some((s) => s.includes("midi_to_hz")));
  assert.ok(unitGuidance.suggestedNextSteps.some((s) => s.includes("explainConnection")));
  assert.equal(unitGuidance.repairConfidence, "contract_validated");

  // Deterministic: same input, same output.
  assert.deepEqual(guidanceForPatch(result.diagnostics.find((d) => d.code === "UNIT_MISMATCH")!, 0), unitGuidance);

  // Syntactic codes get syntactic repair confidence.
  const unknown = guidanceForPatch(
    { code: "UNKNOWN_NODE", message: "ghost", nodeIds: ["ghost"], suggestedAdapters: [] },
    3
  );
  assert.equal(unknown.repairConfidence, "syntactic");
  assert.equal(unknown.where.line, 3);
});

test("every PatchDiagnostic code has a why and a repair confidence", () => {
  const codes = [
    "DIRECTION_MISMATCH", "UNRESOLVED_TYPE", "TYPE_MISMATCH", "CARDINALITY_MISMATCH",
    "SIGNAL_MISMATCH", "UNIT_MISMATCH", "RATE_MISMATCH", "RANGE_MISMATCH",
    "UNKNOWN_COMPONENT", "UNKNOWN_NODE", "UNKNOWN_WIRE", "UNKNOWN_PORT",
    "DUPLICATE_NODE", "DUPLICATE_WIRE", "DUPLICATE_INPUT_WIRE", "MISSING_REQUIRED_INPUT",
    "INVALID_PARAM", "INVALID_SEED", "INVALID_TIMEBASE", "INVALID_MODULATION",
    "MODULATION_NOT_MODULATABLE", "MODULATION_INCOMPATIBLE", "CYCLE_WITHOUT_DELAY",
    "INVALID_DELAY_BOUNDS", "DELAY_BUDGET_EXCEEDED", "TAINTED_INPUT_REFUSED",
    "UNAUTHORIZED_CAPABILITY", "TRANSIENT_HANDLE_IN_GRAPH", "CANCELLED",
    "INVALID_LIMITS", "INVALID_REQUEST", "GRAPH_TOO_LARGE", "EVENT_LIMIT",
    "SAMPLE_MEMORY_LIMIT", "DURATION_LIMIT", "PIXEL_LIMIT", "ITERATION_LIMIT", "DELAY_LIMIT",
  ] as const;
  for (const code of codes) {
    const g = guidanceForPatch({ code, message: "m", nodeIds: [], suggestedAdapters: [] });
    assert.ok(g.why.length > 5, `missing why for ${code}`);
    assert.ok(
      g.repairConfidence === "syntactic" || g.repairConfidence === "type_valid" || g.repairConfidence === "contract_validated",
      `bad confidence for ${code}`
    );
    assert.ok(g.suggestedNextSteps.length >= 1);
  }
});
