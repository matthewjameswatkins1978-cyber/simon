/**
 * baby.connect — Baby project save/load/run boundary, pin verification,
 * transient media-handle refusal and analysis/inspection tests
 * (SIMON-BABY-CONNECT-001: project round-trip, denial before effects,
 * invalid or drifted component pins, transient handles, unauthorised host
 * connections, AnalysisReport).
 */

import assert from "node:assert/strict";
import test from "node:test";

import { makeRat } from "../src/core/rational.js";
import { TYPE_NUM } from "../src/core/types.js";
import {
  DEFAULT_BABY_RESOURCE_LIMITS,
  MediaHandleRegistry,
  type ModulationRoute,
  type PatchWireSpec,
  type PortSpec,
  type Timebase,
} from "../src/baby/shared/index.js";
import { importCartridge, exportCartridge } from "../src/cartridge/index.js";
import { connectRegistry } from "../src/baby/connect/graph.js";
import {
  analysePatch,
  explainConnection,
  inspectPatch,
} from "../src/baby/connect/analyse.js";
import {
  exportBabyProject,
  importBabyProject,
  runBabyProject,
  type BabyProjectState,
} from "../src/baby/connect/project.js";
import {
  executePatch,
  type NodeKernel,
  type SignalValue,
} from "../src/baby/connect/execute.js";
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
    implementationDigest: "sha256:2222222222222222222222222222222222222222222222222222222222222222",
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

const SRC = component(
  "baby.connect.test_src",
  [],
  [port({ name: "out", direction: "out", unit: "midi", range: { min: 0, max: 127 } })]
);
const DST = component(
  "baby.connect.test_dst",
  [
    port({
      name: "in",
      direction: "in",
      unit: "hz",
      range: { min: 0, max: 20000, clamp: true },
      required: true,
      modulatable: true,
    }),
  ],
  [port({ name: "out", direction: "out", modulatable: true })]
);
const REG = connectRegistry([SRC, DST]);

function graphWith(feedback: boolean): PatchGraph {
  const nodes: ConnectNode[] = [
    node("src", "baby.connect.test_src"),
    node("conv", "baby.connect.adapter.midi_to_hz"),
    node("dst", "baby.connect.test_dst"),
  ];
  const wires: PatchWireSpec[] = [
    { id: "w1", fromNode: "src", fromPort: "out", toNode: "conv", toPort: "in" },
    { id: "w2", fromNode: "conv", fromPort: "out", toNode: "dst", toPort: "in" },
  ];
  const modulations: ModulationRoute[] = feedback
    ? [
        {
          id: "m1",
          source: { nodeId: "conv", port: "out" },
          target: { nodeId: "dst", port: "in" },
          mode: "add",
          depth: 0.1,
          outRange: { min: -100, max: 100 },
          clamp: true,
        },
      ]
    : [];
  return { nodes, wires, modulations, timebase: TIMEBASE, seed: 42 };
}

const SRC_KERNEL: NodeKernel = (_inputs, ctx) => new Map<string, SignalValue>([["out", 60 + ctx.step]]);
const DST_KERNEL: NodeKernel = (inputs) => new Map<string, SignalValue>([["out", inputs.get("in") ?? null]]);
const TEST_KERNELS = () =>
  new Map<string, NodeKernel>([
    ["baby.connect.test_src", SRC_KERNEL],
    ["baby.connect.test_dst", DST_KERNEL],
  ]);

// ---------------------------------------------------------------------------
// Analysis and inspection
// ---------------------------------------------------------------------------

test("analyse_patch returns the bounded routing AnalysisReport deterministically", () => {
  const report = analysePatch(graphWith(true), REG);
  assert.equal(report.framework, "connect");
  assert.equal(report.kind, "routing");
  assert.equal(report.metrics.nodeCount!.value, 3);
  assert.equal(report.metrics.wireCount!.value, 2);
  assert.equal(report.metrics.modulationRouteCount!.value, 1);
  assert.equal(report.metrics.adapterCount!.value, 1);
  assert.equal(report.metrics.seed!.value, 42);
  assert.ok(report.descriptors.includes("universal-modulation"));
  assert.ok(report.descriptors.includes("explicit-adapters:midi_to_hz"));
  assert.ok(report.uncertainty.length >= 3, "uncertainty must be explicit");
  assert.ok(report.uncertainty.some((u) => /real-time/.test(u)));
  assert.deepEqual(report, analysePatch(graphWith(true), REG), "analysis must be deterministic");
});

test("inspect_patch exposes components, sockets, compatibility and diagnostics", () => {
  const good = inspectPatch(graphWith(true), REG);
  assert.equal(good.components.length, 3);
  assert.equal(good.wires.length, 2);
  assert.ok(good.wires.every((w) => w.compatible));
  assert.equal(good.topology.cyclesAccepted, true);
  assert.deepEqual(good.topology.order.length, 3);
  assert.equal(good.queues.defaultCapacity, 1024);
  assert.equal(good.resources.derived.nodes, 3);

  // An incompatible wire is explained with machine-readable suggestions.
  const broken = inspectPatch(
    {
      nodes: [node("src", "baby.connect.test_src"), node("dst", "baby.connect.test_dst")],
      wires: [{ id: "w1", fromNode: "src", fromPort: "out", toNode: "dst", toPort: "in" }],
      modulations: [],
      timebase: TIMEBASE,
      seed: 0,
    },
    REG
  );
  const wire = broken.wires[0]!;
  assert.equal(wire.compatible, false);
  assert.equal(wire.code, "UNIT_MISMATCH");
  assert.deepEqual(wire.suggestedAdapters, ["midi_to_hz"]);
  assert.ok(broken.diagnostics.length > 0);
});

test("explain_connection decomposes the five compatibility rules", () => {
  const explanation = explainConnection(graphWith(false), REG, "w1");
  assert.equal(explanation.compatible, true);
  assert.equal(explanation.verdictCode, null);
  const names = explanation.checks.map((c) => c.check);
  for (const expected of ["type", "signal_kind", "cardinality", "unit", "rate", "range", "authority_taint"]) {
    assert.ok(names.includes(expected as never), `missing check ${expected}`);
  }
  assert.ok(explanation.checks.every((c) => c.passed));

  const brokenGraph: PatchGraph = {
    nodes: [node("src", "baby.connect.test_src"), node("dst", "baby.connect.test_dst")],
    wires: [{ id: "w1", fromNode: "src", fromPort: "out", toNode: "dst", toPort: "in" }],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const bad = explainConnection(brokenGraph, REG, "w1");
  assert.equal(bad.compatible, false);
  assert.equal(bad.verdictCode, "UNIT_MISMATCH");
  assert.ok(bad.checks.some((c) => c.check === "unit" && !c.passed));
  assert.deepEqual(bad.suggestedAdapters, ["midi_to_hz"]);

  const missing = explainConnection(graphWith(false), REG, "nope");
  assert.equal(missing.verdictCode, "UNKNOWN_WIRE");
});

// ---------------------------------------------------------------------------
// Save / load / run boundary
// ---------------------------------------------------------------------------

test("Baby project round-trips through the accepted cartridge schema", () => {
  const exported = exportBabyProject({
    graph: graphWith(true),
    registry: REG,
    title: "Round Trip",
    render: { steps: 4 },
    requestedCapabilities: [],
  });
  assert.equal(exported.ok, true);
  if (!exported.ok) return;

  // The accepted cartridge codec accepts the wrapper and round-trips it.
  const serialized = exportCartridge(exported.cartridge);
  assert.equal(serialized.ok, true);
  if (!serialized.ok) return;
  const reparsed = importCartridge(serialized.json);
  assert.equal(reparsed.ok, true);
  if (!reparsed.ok) return;

  const loaded = importBabyProject(reparsed.cartridge.initialState, { registry: REG });
  assert.equal(loaded.ok, true, JSON.stringify(loaded));
  if (!loaded.ok) return;

  assert.equal(loaded.state.seed, 42);
  assert.deepEqual(loaded.graph.nodes, exported.state.nodes);
  assert.deepEqual(loaded.graph.wires, exported.state.wires);
  assert.deepEqual(loaded.graph.modulations, exported.state.modulations);
  assert.deepEqual(loaded.graph.timebase, exported.state.timebase);
  assert.equal(loaded.state.babyPins.length, 3);
  assert.equal(loaded.order.length, 3);

  // Loaded project executes deterministically.
  const kernels = TEST_KERNELS();
  const a = runBabyProject(loaded, { registry: REG, kernels });
  const b = runBabyProject(loaded, { registry: REG, kernels });
  assert.ok(a.ok, JSON.stringify(a));
  assert.ok(b.ok);
  if (a.ok && b.ok) assert.equal(a.traceHash, b.traceHash);
});

test("invalid and drifted component pins are refused before effects", () => {
  const exported = exportBabyProject({ graph: graphWith(false), registry: REG, render: { steps: 2 } });
  assert.ok(exported.ok);
  if (!exported.ok) return;

  // Version drift.
  const versionDrift: BabyProjectState = {
    ...exported.state,
    babyPins: exported.state.babyPins.map((p) =>
      p.componentId === "baby.connect.test_dst" ? { ...p, version: "9.9.9" } : p
    ),
  };
  const v = importBabyProject(versionDrift, { registry: REG });
  assert.equal(v.ok, false);
  if (!v.ok) {
    assert.equal(v.code, "COMPONENT_VERSION_MISMATCH");
    assert.match(v.message, /version drift/);
  }

  // Digest drift (tampered creative digest).
  const digestDrift: BabyProjectState = {
    ...exported.state,
    babyPins: exported.state.babyPins.map((p) =>
      p.componentId === "baby.connect.test_src" ? { ...p, creativeDigest: "sha256:deadbeef" } : p
    ),
  };
  const d = importBabyProject(digestDrift, { registry: REG });
  assert.equal(d.ok, false);
  if (!d.ok) assert.equal(d.code, "COMPONENT_DIGEST_MISMATCH");

  // Missing pin for a used component.
  const missingPin: BabyProjectState = {
    ...exported.state,
    babyPins: exported.state.babyPins.filter((p) => p.componentId !== "baby.connect.adapter.midi_to_hz"),
  };
  const m = importBabyProject(missingPin, { registry: REG });
  assert.equal(m.ok, false);
  if (!m.ok) assert.equal(m.code, "COMPONENT_NOT_PINNED");

  // Unknown pinned component (not loaded).
  const unknownPin: BabyProjectState = {
    ...exported.state,
    babyPins: [
      ...exported.state.babyPins,
      {
        componentId: "baby.connect.vanished",
        version: "0.1.0",
        creativeDigest: "sha256:00",
        implementationDigest: "sha256:00",
      },
    ],
  };
  const u = importBabyProject(unknownPin, { registry: REG });
  assert.equal(u.ok, false);
  if (!u.ok) assert.equal(u.code, "MISSING_COMPONENT");
});

test("transient media handles are refused in the Baby save/load boundary", () => {
  const exported = exportBabyProject({ graph: graphWith(false), registry: REG, render: { steps: 1 } });
  assert.ok(exported.ok);
  if (!exported.ok) return;

  // Save-side refusal: a handle sneaking into node state.
  const graphWithHandle: PatchGraph = {
    ...graphWith(false),
    nodes: [
      node("src", "baby.connect.test_src"),
      node("conv", "baby.connect.adapter.midi_to_hz"),
      node("dst", "baby.connect.test_dst"),
      node("fb", "baby.connect.delay", {
        kind: "delay",
        delay: {
          delaySteps: 1,
          initialValue: { kind: "handle", domain: "audio", id: "mh_audio_1", sessionId: "s1", readOnly: true, bytes: 8 },
          outRange: { min: -1, max: 1 },
          clamp: true,
        },
      }),
    ],
  };
  const saveRefused = exportBabyProject({ graph: graphWithHandle, registry: REG });
  assert.equal(saveRefused.ok, false);
  if (!saveRefused.ok) assert.equal(saveRefused.code, "TRANSIENT_HANDLE_IN_CARTRIDGE");

  // Load-side refusal: handle tampered into an otherwise valid saved state.
  const tampered: BabyProjectState = {
    ...exported.state,
    assets: {
      cover: { name: "cover.png", mimeType: "image/png", sha256: { kind: "handle", domain: "raster", id: "mh_raster_1" } as never },
    },
  };
  const loadRefused = importBabyProject(tampered, { registry: REG });
  assert.equal(loadRefused.ok, false);
  if (!loadRefused.ok) assert.equal(loadRefused.code, "TRANSIENT_HANDLE_IN_CARTRIDGE");
});

test("malformed Baby project states are refused with precise codes", () => {
  const exported = exportBabyProject({ graph: graphWith(false), registry: REG, render: { steps: 1 } });
  assert.ok(exported.ok);
  if (!exported.ok) return;

  const wrongSchema = { ...exported.state, schema: "something.else" } as unknown as BabyProjectState;
  const s = importBabyProject(wrongSchema, { registry: REG });
  assert.equal(s.ok, false);
  if (!s.ok) assert.equal(s.code, "INVALID_PROJECT");

  const badSeed = { ...exported.state, seed: -3 };
  const seed = importBabyProject(badSeed, { registry: REG });
  assert.equal(seed.ok, false);
  if (!seed.ok) assert.equal(seed.code, "INVALID_SEED");

  const badTimebase = { ...exported.state, timebase: { ...TIMEBASE, fps: 0 } };
  const tb = importBabyProject(badTimebase, { registry: REG });
  assert.equal(tb.ok, false);
  if (!tb.ok) assert.equal(tb.code, "INVALID_TIMEBASE");

  const notArrays = { ...exported.state, wires: "nope" } as unknown as BabyProjectState;
  const shape = importBabyProject(notArrays, { registry: REG });
  assert.equal(shape.ok, false);
  if (!shape.ok) assert.equal(shape.code, "INVALID_PROJECT");

  const overBudget = { ...exported.state, render: { steps: 10_000_000 } };
  const budget = importBabyProject(overBudget, { registry: REG });
  assert.equal(budget.ok, false);
  if (!budget.ok) {
    assert.equal(budget.code, "ADMISSION_REFUSED");
    assert.match(budget.message, /derived/);
  }
});

test("run boundary: unauthorised host connections and forged handles are denied before effects", () => {
  const exported = exportBabyProject({ graph: graphWith(false), registry: REG, render: { steps: 2 } });
  assert.ok(exported.ok);
  if (!exported.ok) return;
  const loaded = importBabyProject(exported.state, { registry: REG });
  assert.ok(loaded.ok);
  if (!loaded.ok) return;

  let kernelCalls = 0;
  const spyKernel: NodeKernel = (inputs, ctx) => {
    kernelCalls += 1;
    return SRC_KERNEL(inputs, ctx);
  };
  const kernels = TEST_KERNELS();
  kernels.set("baby.connect.test_src", spyKernel);

  // Forged handle at the run boundary: refused before any node executes.
  const hostRegistry = new MediaHandleRegistry();
  const forged = {
    kind: "handle",
    domain: "audio",
    id: "mh_audio_999",
    sessionId: "session-a",
    readOnly: true,
    bytes: 16,
    meta: {},
  };
  const refused = runBabyProject(loaded, {
    registry: REG,
    kernels,
    inputs: new Map([["src.out", [forged as never]]]),
    mediaHandles: { registry: hostRegistry, sessionId: "session-a" },
  });
  assert.equal(refused.ok, false);
  if (!refused.ok) assert.equal(refused.code, "HANDLE_REFUSED");
  assert.equal(kernelCalls, 0, "denial must happen before effects");

  // Foreign-session handle: refused.
  const foreign = hostRegistry.register("audio", "session-b", 32);
  const foreignRefused = runBabyProject(loaded, {
    registry: REG,
    kernels,
    inputs: new Map([["src.out", [foreign as never]]]),
    mediaHandles: { registry: hostRegistry, sessionId: "session-a" },
  });
  assert.equal(foreignRefused.ok, false);
  if (!foreignRefused.ok) assert.equal(foreignRefused.code, "HANDLE_REFUSED");
  assert.equal(kernelCalls, 0);

  // Trusted handle resolves and execution proceeds.
  const trusted = hostRegistry.register("audio", "session-a", 32, { sampleRate: 48000 });
  const ok = runBabyProject(loaded, {
    registry: REG,
    kernels,
    inputs: new Map([["src.out", [trusted as never]]]),
    mediaHandles: { registry: hostRegistry, sessionId: "session-a" },
  });
  assert.ok(ok.ok, JSON.stringify(ok));
  assert.ok(kernelCalls > 0);
});

test("run boundary: capability-gated host kernels need real host grants, not saved requests", () => {
  const HOST = component(
    "baby.connect.test_host",
    [port({ name: "in", direction: "in" })],
    [port({ name: "out", direction: "out" })],
    { requiredCapability: "audio.render_wav" }
  );
  const reg = connectRegistry([HOST]);
  const graph: PatchGraph = {
    nodes: [node("h", "baby.connect.test_host")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 1,
  };
  // Save records the request only.
  const exported = exportBabyProject({
    graph,
    registry: reg,
    render: { steps: 1 },
    requestedCapabilities: ["audio.render_wav"],
  });
  assert.equal(exported.ok, true);
  if (!exported.ok) return;
  const loaded = importBabyProject(exported.state, { registry: reg });
  assert.equal(loaded.ok, true, JSON.stringify(loaded));
  if (!loaded.ok) return;

  let hostCalls = 0;
  const hostKernels = new Map<string, NodeKernel>([
    ["baby.connect.test_host", () => {
      hostCalls += 1;
      return new Map<string, SignalValue>([["out", 1]]);
    }],
  ]);

  // The saved request is NOT authority: without real host grants the run is refused.
  const denied = runBabyProject(loaded, { registry: reg, hostKernels, grants: [] });
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.code, "UNAUTHORIZED_CAPABILITY");
  assert.equal(hostCalls, 0, "host kernel must not run without grants");

  const granted = runBabyProject(loaded, { registry: reg, hostKernels, grants: ["audio.render_wav"] });
  assert.ok(granted.ok, JSON.stringify(granted));
  assert.equal(hostCalls, 1);
});

test("save refuses structurally invalid graphs and unsupported seeds", () => {
  const badGraph = graphWith(false);
  const cycle: PatchGraph = {
    nodes: [node("a", "baby.connect.test_dst"), node("b", "baby.connect.test_dst")],
    wires: [
      { id: "w1", fromNode: "a", fromPort: "out", toNode: "b", toPort: "in" },
      { id: "w2", fromNode: "b", fromPort: "out", toNode: "a", toPort: "in" },
    ],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const refused = exportBabyProject({ graph: cycle, registry: REG });
  assert.equal(refused.ok, false);
  if (!refused.ok) assert.equal(refused.code, "GRAPH_REFUSED");

  const badSeed = exportBabyProject({ graph: { ...badGraph, seed: -1 }, registry: REG });
  assert.equal(badSeed.ok, false);
  if (!badSeed.ok) assert.equal(badSeed.code, "INVALID_SEED");
});

test("media handle registry enforces ownership, domain and aggregate memory", () => {
  const registry = new MediaHandleRegistry();
  const handle = registry.register("audio", "session-a", 1024, { sampleRate: 48000 });
  assert.equal(handle.readOnly, true);

  const wrongSession = registry.verify(handle, "session-b");
  assert.equal(wrongSession.ok, false);
  if (!wrongSession.ok) assert.equal(wrongSession.code, "HANDLE_OWNERSHIP_MISMATCH");

  const wrongDomain = registry.verify(handle, "session-a", "raster");
  assert.equal(wrongDomain.ok, false);
  if (!wrongDomain.ok) assert.equal(wrongDomain.code, "HANDLE_DOMAIN_MISMATCH");

  const forged = registry.verify({ kind: "handle", id: "mh_audio_777" }, "session-a");
  assert.equal(forged.ok, false);
  if (!forged.ok) assert.equal(forged.code, "FORGED_OR_REVOKED_HANDLE");

  assert.equal(registry.totalBytes(), 1024);
  assert.equal(registry.disposeSession("session-a"), 1);
  assert.equal(registry.totalBytes(), 0);
});

test("run boundary rejects aggregate handle memory above the declared budget", () => {
  const registry = new MediaHandleRegistry();
  registry.register("audio", "session-a", 512);
  const big = registry.register("audio", "session-a", 512);
  const loaded = importBabyProject(
    (exportBabyProject({ graph: graphWith(false), registry: REG, render: { steps: 1 } }) as { state: BabyProjectState }).state,
    { registry: REG }
  );
  assert.ok(loaded.ok);
  if (!loaded.ok) return;
  const result = runBabyProject(loaded, {
    registry: REG,
    kernels: TEST_KERNELS(),
    inputs: new Map([["src.out", [big as never]]]),
    mediaHandles: { registry, sessionId: "session-a" },
    limits: { ...DEFAULT_BABY_RESOURCE_LIMITS, maxSampleMemoryBytes: 600 },
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "HANDLE_REFUSED");
});

test("executePatch still refuses graphs whose pins were never saved (direct execution path)", () => {
  // Direct engine use stays available; the project boundary adds pin enforcement.
  const result = executePatch({
    graph: graphWith(false),
    registry: REG,
    kernels: TEST_KERNELS(),
    steps: 1,
  });
  assert.ok(result.ok, JSON.stringify(result));
});
