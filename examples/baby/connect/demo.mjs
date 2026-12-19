// baby.connect demo — deterministic patch lifecycle (run: node examples/baby/connect/demo.mjs)
// Pure data + local API only: no host authority, no network, no runtime dependencies.

import {
  analysePatch,
  connectRegistry,
  createPatchGraph,
  explainConnection,
  executePatch,
  exportBabyProject,
  importBabyProject,
  insertAdapter,
  inspectPatch,
  recordExecution,
  runBabyProject,
  runConnectDemo,
  verifyReplay,
} from "../../../dist/src/baby/connect/index.js";
import { TYPE_NUM } from "../../../dist/src/core/types.js";

const TIMEBASE = {
  tempoBpm: { n: 120, d: 1 },
  meter: { num: 4, den: 4, beatUnit: "quarter" },
  ppq: 960,
  sampleRate: 48000,
  fps: 24,
};

const port = (spec) => ({
  simonType: TYPE_NUM,
  signalKind: "control",
  rate: "control",
  unit: "none",
  cardinality: "single",
  required: false,
  ...spec,
});

// Two small test components standing in for baby.maths / baby.sound outputs.
const components = [
  {
    componentId: "demo.tuner",
    version: "0.1.0",
    implementationDigest: "sha256:0000000000000000000000000000000000000000000000000000000000000000",
    framework: "connect",
    purpose: "emits a midi note number per step",
    status: "experimental",
    inputs: [],
    outputs: [port({ name: "out", direction: "out", unit: "midi", range: { min: 0, max: 127 } })],
    semanticControls: [],
    stateful: false,
    seedPolicy: "none",
  },
  {
    componentId: "demo.voice",
    version: "0.1.0",
    implementationDigest: "sha256:0000000000000000000000000000000000000000000000000000000000000000",
    framework: "connect",
    purpose: "consumes a frequency control plus a modulatable cv",
    status: "experimental",
    inputs: [
      port({ name: "in", direction: "in", unit: "hz", range: { min: 0, max: 20000, clamp: true }, required: true }),
      port({ name: "cv", direction: "in", unit: "none", modulatable: true }),
    ],
    outputs: [port({ name: "out", direction: "out" })],
    semanticControls: [],
    stateful: false,
    seedPolicy: "none",
  },
];

const registry = connectRegistry(components);
const node = (id, componentId, extra = {}) => ({ id, componentId, kind: "processor", params: {}, ...extra });

const nodes = [
  node("tuner", "demo.tuner"),
  node("voice", "demo.voice"),
  node("fb", "baby.connect.delay", {
    kind: "delay",
    delay: { delaySteps: 2, initialValue: 0, outRange: { min: -1, max: 1 }, clamp: true },
  }),
];

// 1. Implicit wire-stacking is refused (two sources on one input need a combiner).
const stacked = createPatchGraph(
  {
    nodes,
    wires: [
      { id: "s1", fromNode: "tuner", fromPort: "out", toNode: "voice", toPort: "cv" },
      { id: "s2", fromNode: "fb", fromPort: "out", toNode: "voice", toPort: "cv" },
    ],
    modulations: [],
    timebase: TIMEBASE,
    seed: 11,
  },
  registry
);
console.log("stacked wires refused:", stacked.ok === false && stacked.diagnostics.some((d) => d.code === "DUPLICATE_INPUT_WIRE"));

// 2. The bare tuner -> voice.in wire is a unit mismatch (midi -> hz): refused with a suggestion.
const base = {
  nodes,
  wires: [
    { id: "w1", fromNode: "tuner", fromPort: "out", toNode: "voice", toPort: "in" },
    { id: "w2", fromNode: "voice", fromPort: "out", toNode: "fb", toPort: "in" },
    { id: "w3", fromNode: "fb", fromPort: "out", toNode: "voice", toPort: "cv" },
  ],
  modulations: [
    {
      id: "m1",
      source: { nodeId: "tuner", port: "out" },
      target: { nodeId: "voice", port: "cv" },
      mode: "bipolar_scale",
      depth: 0.5,
      outRange: { min: -1, max: 1 },
      clamp: true,
    },
  ],
  timebase: TIMEBASE,
  seed: 11,
};
const validated = createPatchGraph(base, registry);
if (validated.ok !== false) throw new Error("expected UNIT_MISMATCH refusal");
console.log(
  "unit mismatch diagnostics:",
  validated.diagnostics.map((d) => `${d.code}:${d.suggestedAdapters.join(",")}`).join(" ")
);
const wireId = validated.diagnostics.find((d) => d.code === "UNIT_MISMATCH").wireId;

// 3. Insert the explicit adapter (no silent coercion) and validate the whole patch.
const repaired = insertAdapter(base, { wireId, adapterId: "midi_to_hz" }, registry);
if (!repaired.ok) throw new Error(`adapter insertion failed: ${JSON.stringify(repaired.diagnostics)}`);
console.log("explicit adapter inserted:", repaired.graph.nodes.map((n) => n.id).join(", "));
console.log("bounded feedback nodes:", repaired.delayFeedbackNodes.join(", "), "| order:", repaired.order.join(" -> "));

// 4. Inspect + explain + analyse (machine-readable transparency, no execution).
const inspection = inspectPatch(repaired.graph, registry);
console.log("wire verdicts:", inspection.wires.map((w) => `${w.wireId}=${w.compatible ? "ok" : w.code}`).join(" "));
const explanation = explainConnection(repaired.graph, registry, "w1__seg0");
console.log("checks:", explanation.checks.map((c) => `${c.check}:${c.passed ? "ok" : "fail"}`).join(" "));
const report = analysePatch(repaired.graph, registry);
console.log("analysis:", report.descriptors.join(" | "), "| nodes:", report.metrics.nodeCount.value);

// 5. Deterministic execution with bounded feedback and universal modulation.
const kernels = new Map([
  ["demo.tuner", (_inputs, ctx) => new Map([["out", 60 + (ctx.step % 12)]])],
  ["demo.voice", (inputs) => new Map([["out", inputs.get("in") ?? 0]])],
]);
const request = { graph: repaired.graph, registry, kernels, steps: 6 };
const runA = executePatch(request);
const runB = executePatch(request);
if (!runA.ok || !runB.ok) throw new Error(`execution failed: ${JSON.stringify(runA)}`);
console.log("trace hashes equal:", runA.traceHash === runB.traceHash);

// 6. Record + verify deterministic replay.
const recording = recordExecution(request, runA);
const replay = verifyReplay(recording, request);
console.log("replay verified:", replay.ok === true);

// 7. Save/load/run round-trip through the accepted cartridge schema.
const exported = exportBabyProject({ graph: repaired.graph, registry, title: "Demo Patch", render: { steps: 6 } });
if (!exported.ok) throw new Error(`export refused: ${exported.message}`);
const loaded = importBabyProject(exported.cartridge.initialState, { registry });
if (!loaded.ok) throw new Error(`import refused: ${loaded.message}`);
const rerun = runBabyProject(loaded, { registry, kernels });
console.log("project round-trip trace matches:", rerun.ok && rerun.traceHash === runA.traceHash);

// 8. One-call integration path (what Antigravity wires into the demo).
const runnerResult = runConnectDemo({
  title: "Demo Patch (runner)",
  registry,
  graph: repaired.graph,
  kernels,
  repairs: [],
  window: { durationSec: { n: 8, d: 1 } },
});
const runnerResult2 = runConnectDemo({
  title: "Demo Patch (runner)",
  registry,
  graph: repaired.graph,
  kernels,
  repairs: [],
  window: { durationSec: { n: 8, d: 1 } },
});
console.log("runner lifecycle:", runnerResult.ok ? "ok" : runnerResult.code, "| frames:", runnerResult.ok ? runnerResult.frames : 0, "| deterministic:", runnerResult.ok && runnerResult2.ok ? runnerResult.traceHash === runnerResult2.traceHash : false, "| save/reopen:", runnerResult.ok ? runnerResult.reloadTraceMatches : false);
console.log("demo complete.");
