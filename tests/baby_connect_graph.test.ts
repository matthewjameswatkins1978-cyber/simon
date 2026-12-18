/**
 * baby.connect — patch graph construction and validation tests
 * (SIMON-BABY-CONNECT-001 first development milestone, item 1 + negative paths).
 */

import assert from "node:assert/strict";
import test from "node:test";

import { TYPE_HOLE, TYPE_NUM, typeList } from "../src/core/types.js";
import {
  DEFAULT_BABY_RESOURCE_LIMITS,
  TYPE_MEDIA_HANDLE_REF,
  type ModulationRoute,
  type PatchWireSpec,
  type PortSpec,
  type Timebase,
} from "../src/baby/shared/index.js";
import {
  ADAPTER_BY_ID,
  TYPE_CONNECT_EVENT,
} from "../src/baby/connect/builtins.js";
import {
  connectRegistry,
  createPatchGraph,
  deriveWorkload,
  findPort,
  insertAdapter,
  validatePatchGraph,
} from "../src/baby/connect/graph.js";
import type {
  ConnectComponentContract,
  ConnectNode,
  PatchDiagnostic,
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

function testComponent(
  componentId: string,
  inputs: readonly PortSpec[],
  outputs: readonly PortSpec[],
  extra: Partial<ConnectComponentContract> = {}
): ConnectComponentContract {
  return {
    componentId,
    version: "0.1.0",
    implementationDigest: "sha256:0000000000000000000000000000000000000000000000000000000000000000",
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

const SRC = testComponent("baby.connect.test_src", [], [
  port({ name: "out", direction: "out", unit: "midi", range: { min: 0, max: 127 } }),
]);
const DST = testComponent("baby.connect.test_dst", [
  port({ name: "in", direction: "in", unit: "hz", range: { min: 0, max: 20000, clamp: true } }),
], []);
const DST_MOD = testComponent("baby.connect.test_dst_mod", [
  port({ name: "in", direction: "in", unit: "none", required: true }),
  port({ name: "cv", direction: "in", modulatable: true }),
], [port({ name: "out", direction: "out" })]);
const HOLE = testComponent("baby.connect.test_hole", [
  port({ name: "in", direction: "in", simonType: typeList(TYPE_HOLE) }),
], []);
const SRC_PLAIN = testComponent("baby.connect.test_src_plain", [], [port({ name: "out", direction: "out" })]);
const TPROV = testComponent("baby.connect.test_tainted_src", [], [port({ name: "out", direction: "out" })]);
const PRIV = testComponent("baby.connect.test_priv", [
  port({ name: "in", direction: "in", required: true }),
], [], { privilegedInputPorts: ["in"] });

const REG = connectRegistry([SRC, DST, DST_MOD, HOLE, SRC_PLAIN, TPROV, PRIV]);

function wire(id: string, fromNode: string, fromPort: string, toNode: string, toPort: string): PatchWireSpec {
  return { id, fromNode, fromPort, toNode, toPort };
}

function node(id: string, componentId: string, extra: Partial<ConnectNode> = {}): ConnectNode {
  return { id, componentId, kind: "processor", params: {}, ...extra };
}

function codes(diagnostics: readonly PatchDiagnostic[]): string[] {
  return [...new Set(diagnostics.map((d) => d.code))].sort();
}

test("multi-node graph with fan-out, adapter, modulation and bounded feedback validates", () => {
  const nodes: ConnectNode[] = [
    node("src1", "baby.connect.test_src"),
    node("conv", "baby.connect.adapter.midi_to_hz", { kind: "processor" }),
    node("dst", "baby.connect.test_dst_mod"),
    node("lfo", "baby.connect.test_src_plain"),
    node("fb", "baby.connect.delay", {
      kind: "delay",
      delay: { delaySteps: 1, initialValue: 0, outRange: { min: -1, max: 1 }, clamp: true },
    }),
  ];
  const wires: PatchWireSpec[] = [
    wire("w1", "src1", "out", "conv", "in"),
    wire("w2", "conv", "out", "dst", "in"),
    wire("w3", "lfo", "out", "dst", "cv"), // fan-out target second consumer of lfo via modulation below
    wire("w4", "dst", "out", "fb", "in"),
    wire("w5", "fb", "out", "dst", "cv"), // feedback only crosses the bounded delay
  ];
  const modulations: ModulationRoute[] = [
    {
      id: "m1",
      source: { nodeId: "lfo", port: "out" },
      target: { nodeId: "dst", port: "cv" },
      mode: "add",
      depth: 0.5,
      outRange: { min: -1, max: 1 },
      clamp: true,
    },
  ];
  // Note: wires w3 and w5 both drive dst.cv -> implicit stacking must be refused.
  const refused = createPatchGraph({ nodes, wires, modulations, timebase: TIMEBASE, seed: 7 }, REG);
  assert.equal(refused.ok, false);
  if (!refused.ok) {
    assert.deepEqual(codes(refused.diagnostics).filter((c) => c === "DUPLICATE_INPUT_WIRE"), ["DUPLICATE_INPUT_WIRE"]);
    const stacking = refused.diagnostics.find((d) => d.code === "DUPLICATE_INPUT_WIRE")!;
    assert.deepEqual(stacking.suggestedAdapters, ["merge_events", "mix_scalar", "compose_scene"]);
  }

  // Without the stacked wire the same graph is admitted; the fan-out of src1 and
  // the delay-bounded feedback edge are both valid.
  const wires2 = wires.filter((w) => w.id !== "w3");
  const ok = createPatchGraph({ nodes, wires: wires2, modulations, timebase: TIMEBASE, seed: 7 }, REG);
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.deepEqual(ok.delayFeedbackNodes, ["fb"]);
    assert.equal(ok.order.length, nodes.length);
    assert.equal(ok.graph.seed, 7);
  }
});

test("unit mismatch is refused with actionable adapter suggestion (no silent coercion)", () => {
  const r = createPatchGraph(
    {
      nodes: [node("src1", "baby.connect.test_src"), node("dst", "baby.connect.test_dst")],
      wires: [wire("w1", "src1", "out", "dst", "in")],
      timebase: TIMEBASE,
      seed: 0,
    },
    REG
  );
  assert.equal(r.ok, false);
  if (!r.ok) {
    const d = r.diagnostics.find((x) => x.code === "UNIT_MISMATCH")!;
    assert.ok(d, "expected UNIT_MISMATCH");
    assert.deepEqual(d.suggestedAdapters, ["midi_to_hz"]);
    assert.match(d.message, /silent unit coercion is forbidden/);
  }
});

test("type mismatch and unresolved hole types are refused", () => {
  const typed = createPatchGraph(
    {
      nodes: [node("src1", "baby.connect.test_src_plain"), node("hole", "baby.connect.test_hole")],
      wires: [wire("w1", "src1", "out", "hole", "in")],
      timebase: TIMEBASE,
      seed: 0,
    },
    REG
  );
  assert.equal(typed.ok, false);
  if (!typed.ok) {
    assert.ok(typed.diagnostics.some((d) => d.code === "UNRESOLVED_TYPE"));
  }
});

test("rate mismatch is refused with rate adapter suggestions", () => {
  const rateDst = testComponent("baby.connect.test_rate_dst", [
    port({ name: "in", direction: "in", rate: "frame" }),
  ], []);
  const reg = connectRegistry([SRC_PLAIN, rateDst]);
  const r = createPatchGraph(
    {
      nodes: [node("a", "baby.connect.test_src_plain"), node("b", "baby.connect.test_rate_dst")],
      wires: [wire("w1", "a", "out", "b", "in")],
      timebase: TIMEBASE,
      seed: 0,
    },
    reg
  );
  assert.equal(r.ok, false);
  if (!r.ok) {
    const d = r.diagnostics.find((x) => x.code === "RATE_MISMATCH")!;
    assert.ok(d);
    assert.deepEqual(d.suggestedAdapters, ["quantize_to_frame"]);
  }
});

test("combinational cycles are refused; bounded delay feedback is admitted", () => {
  const nodes: ConnectNode[] = [
    node("a", "baby.connect.test_dst_mod"),
    node("b", "baby.connect.test_dst_mod"),
    node("fb", "baby.connect.delay", {
      kind: "delay",
      delay: { delaySteps: 2, initialValue: 0, outRange: { min: -1, max: 1 }, clamp: true },
    }),
  ];
  const cycle = createPatchGraph(
    {
      nodes,
      wires: [wire("w1", "a", "out", "b", "in"), wire("w2", "b", "out", "a", "in")],
      timebase: TIMEBASE,
      seed: 0,
    },
    REG
  );
  assert.equal(cycle.ok, false);
  if (!cycle.ok) {
    assert.ok(cycle.diagnostics.some((d) => d.code === "CYCLE_WITHOUT_DELAY"));
  }

  const withDelay = createPatchGraph(
    {
      nodes,
      wires: [
        wire("w1", "a", "out", "fb", "in"),
        wire("w2", "fb", "out", "b", "in"),
        wire("w3", "b", "out", "a", "in"),
      ],
      timebase: TIMEBASE,
      seed: 0,
    },
    REG
  );
  assert.equal(withDelay.ok, true);
});

test("invalid delay bounds and oversized delay budgets are refused", () => {
  const bad = createPatchGraph(
    {
      nodes: [
        node("a", "baby.connect.test_src_plain"),
        node("fb", "baby.connect.delay", {
          kind: "delay",
          delay: { delaySteps: 0, initialValue: 0, outRange: { min: -1, max: 1 }, clamp: true },
        }),
      ],
      wires: [wire("w1", "a", "out", "fb", "in")],
      timebase: TIMEBASE,
      seed: 0,
    },
    REG
  );
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.ok(bad.diagnostics.some((d) => d.code === "INVALID_DELAY_BOUNDS"));

  const outOfRange = createPatchGraph(
    {
      nodes: [
        node("a", "baby.connect.test_src_plain"),
        node("fb", "baby.connect.delay", {
          kind: "delay",
          delay: { delaySteps: 1, initialValue: 5, outRange: { min: -1, max: 1 }, clamp: true },
        }),
      ],
      wires: [wire("w1", "a", "out", "fb", "in")],
      timebase: TIMEBASE,
      seed: 0,
    },
    REG
  );
  assert.equal(outOfRange.ok, false);
  if (!outOfRange.ok) assert.ok(outOfRange.diagnostics.some((d) => d.code === "INVALID_DELAY_BOUNDS"));
});

test("unknown components, nodes, ports and duplicate ids are refused", () => {
  const r = createPatchGraph(
    {
      nodes: [
        node("a", "baby.connect.test_src_plain"),
        node("a", "baby.connect.test_src_plain"),
        node("b", "baby.connect.test_dst_mod"),
        node("mystery", "baby.connect.nope"),
      ],
      wires: [
        wire("w1", "a", "out", "mystery", "in"),
        wire("w2", "ghost", "out", "a", "in"),
        wire("w3", "a", "nope", "b", "in"),
      ],
      timebase: TIMEBASE,
      seed: -1,
    },
    REG
  );
  assert.equal(r.ok, false);
  if (!r.ok) {
    const c = codes(r.diagnostics);
    assert.ok(c.includes("DUPLICATE_NODE"));
    assert.ok(c.includes("UNKNOWN_COMPONENT"));
    assert.ok(c.includes("UNKNOWN_NODE"));
    assert.ok(c.includes("UNKNOWN_PORT"));
    assert.ok(c.includes("INVALID_SEED"));
  }
});

test("workload admission is derived from the actual graph, not caller claims", () => {
  const nodes: ConnectNode[] = [];
  const wires: PatchWireSpec[] = [];
  for (let i = 0; i < 20; i++) nodes.push(node(`n${i}`, "baby.connect.test_src_plain"));
  const graph = { nodes, wires, modulations: [], timebase: TIMEBASE, seed: 0 };
  const derived = deriveWorkload(graph as PatchGraph);
  assert.deepEqual(derived, { nodes: 20, wires: 0, delaySteps: 0 });

  const refused = validatePatchGraph(graph, REG, {
    limits: { ...DEFAULT_BABY_RESOURCE_LIMITS, maxNodes: 10 },
  });
  assert.equal(refused.ok, false);
  if (!refused.ok) {
    const d = refused.diagnostics.find((x) => x.code === "GRAPH_TOO_LARGE")!;
    assert.ok(d);
    assert.match(d.message, /derived workload/);
    assert.match(d.message, /"nodes":20/);
  }
});

test("modulation routes: non-modulatable targets and incompatible sources refused; cycles include modulation edges", () => {
  const nodes = [node("lfo", "baby.connect.test_src_plain"), node("dst", "baby.connect.test_dst_mod")];
  const notModulatable = createPatchGraph(
    {
      nodes: [node("lfo2", "baby.connect.test_src_plain"), node("dst2", "baby.connect.test_dst")],
      wires: [wire("w1", "lfo2", "out", "dst2", "in")],
      modulations: [
        { id: "m1", source: { nodeId: "lfo2", port: "out" }, target: { nodeId: "dst2", port: "in" }, mode: "add", depth: 1, outRange: { min: 0, max: 1 }, clamp: true },
      ],
      timebase: TIMEBASE,
      seed: 0,
    },
    REG
  );
  assert.equal(notModulatable.ok, false);
  if (!notModulatable.ok) {
    assert.ok(notModulatable.diagnostics.some((d) => d.code === "MODULATION_NOT_MODULATABLE"));
  }

  const badRoute = createPatchGraph(
    {
      nodes,
      wires: [wire("w1", "lfo", "out", "dst", "in")],
      modulations: [
        { id: "m1", source: { nodeId: "lfo", port: "out" }, target: { nodeId: "dst", port: "cv" }, mode: "add", depth: NaN, outRange: { min: 0, max: 1 }, clamp: true },
      ],
      timebase: TIMEBASE,
      seed: 0,
    },
    REG
  );
  assert.equal(badRoute.ok, false);
  if (!badRoute.ok) {
    assert.ok(badRoute.diagnostics.some((d) => d.code === "INVALID_MODULATION" && d.modulationId === "m1"));
  }

  const modCycle = createPatchGraph(
    {
      nodes: [node("a", "baby.connect.test_dst_mod"), node("b", "baby.connect.test_dst_mod")],
      wires: [wire("w1", "a", "out", "b", "in")],
      modulations: [
        { id: "m1", source: { nodeId: "b", port: "out" }, target: { nodeId: "a", port: "cv" }, mode: "add", depth: 1, outRange: { min: -1, max: 1 }, clamp: true },
      ],
      timebase: TIMEBASE,
      seed: 0,
    },
    REG
  );
  assert.equal(modCycle.ok, false);
  if (!modCycle.ok) {
    assert.ok(modCycle.diagnostics.some((d) => d.code === "CYCLE_WITHOUT_DELAY"));
  }
});

test("tainted content is refused at privileged sinks unless explicitly sanitised", () => {
  const tainted = createPatchGraph(
    {
      nodes: [node("t", "baby.connect.test_tainted_src", { tainted: true }), node("p", "baby.connect.test_priv")],
      wires: [wire("w1", "t", "out", "p", "in")],
      timebase: TIMEBASE,
      seed: 0,
    },
    REG
  );
  assert.equal(tainted.ok, false);
  if (!tainted.ok) {
    const d = tainted.diagnostics.find((x) => x.code === "TAINTED_INPUT_REFUSED")!;
    assert.ok(d);
    assert.deepEqual(d.suggestedAdapters, ["sanitize_data"]);
  }

  const clean = createPatchGraph(
    {
      nodes: [node("t", "baby.connect.test_tainted_src"), node("p", "baby.connect.test_priv")],
      wires: [wire("w1", "t", "out", "p", "in")],
      timebase: TIMEBASE,
      seed: 0,
    },
    REG
  );
  assert.equal(clean.ok, true);
});

test("host capability requirements fail closed without host grants", () => {
  // Isolate the capability check with a shape-matching audio source.
  const audioSrc = testComponent("baby.connect.test_audio_src", [], [
    port({ name: "out", direction: "out", simonType: TYPE_MEDIA_HANDLE_REF, signalKind: "audio_ref", rate: "audio" }),
  ]);
  const reg = connectRegistry([audioSrc]);
  const graph = {
    nodes: [node("aud", "baby.connect.test_audio_src"), node("env", "baby.connect.adapter.audio_envelope_follow")],
    wires: [wire("w1", "aud", "out", "env", "in")],
    timebase: TIMEBASE,
    seed: 0,
  };
  const denied = createPatchGraph(graph, reg, { grants: [] });
  assert.equal(denied.ok, false);
  if (!denied.ok) {
    assert.ok(denied.diagnostics.some((d) => d.code === "UNAUTHORIZED_CAPABILITY"));
  }
  const granted = createPatchGraph(graph, reg, { grants: ["audio.render_wav"] });
  assert.equal(granted.ok, true);
});

test("transient media handles are refused in patch state before any effects", () => {
  const r = createPatchGraph(
    {
      nodes: [
        node("a", "baby.connect.test_src_plain"),
        node("fb", "baby.connect.delay", {
          kind: "delay",
          delay: {
            delaySteps: 1,
            initialValue: { kind: "handle", domain: "audio", id: "mh_audio_1" },
            outRange: { min: -1, max: 1 },
            clamp: true,
          },
        }),
      ],
      wires: [wire("w1", "a", "out", "fb", "in")],
      timebase: TIMEBASE,
      seed: 0,
    },
    REG
  );
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.ok(r.diagnostics.some((d) => d.code === "TRANSIENT_HANDLE_IN_GRAPH"));
  }
});

test("explicit adapter insertion repairs a unit mismatch and is deterministic", () => {
  const bare = createPatchGraph(
    {
      nodes: [node("src1", "baby.connect.test_src"), node("dst", "baby.connect.test_dst")],
      wires: [wire("w1", "src1", "out", "dst", "in")],
      timebase: TIMEBASE,
      seed: 0,
    },
    REG
  );
  assert.equal(bare.ok, false);
  if (bare.ok) return;
  const graph: PatchGraph = {
    nodes: [node("src1", "baby.connect.test_src"), node("dst", "baby.connect.test_dst")],
    wires: [wire("w1", "src1", "out", "dst", "in")],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const repaired = insertAdapter(graph, { wireId: "w1", adapterId: "midi_to_hz" }, REG);
  assert.equal(repaired.ok, true);
  if (repaired.ok) {
    assert.equal(repaired.graph.nodes.length, 3);
    assert.equal(repaired.graph.wires.length, 2);
    assert.ok(repaired.graph.nodes.some((n) => n.id === "w1__midi_to_hz"));
  }

  const again = insertAdapter(graph, { wireId: "w1", adapterId: "midi_to_hz" }, REG);
  assert.deepEqual(repaired, again, "insertion must be deterministic");

  const missing = insertAdapter(graph, { wireId: "nope", adapterId: "midi_to_hz" }, REG);
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.ok(missing.diagnostics.some((d) => d.code === "UNKNOWN_WIRE"));

  const unknownAdapter = insertAdapter(graph, { wireId: "w1", adapterId: "time_machine" }, REG);
  assert.equal(unknownAdapter.ok, false);
  if (!unknownAdapter.ok) assert.ok(unknownAdapter.diagnostics.some((d) => d.code === "UNKNOWN_COMPONENT"));

  // Adapter id registry agrees with the catalog entry used above.
  assert.equal(ADAPTER_BY_ID.get("midi_to_hz")?.component.componentId, "baby.connect.adapter.midi_to_hz");
});

test("validation is deterministic and cancellation-safe", () => {
  const spec = {
    nodes: [node("src1", "baby.connect.test_src"), node("dst", "baby.connect.test_dst")],
    wires: [wire("w1", "src1", "out", "dst", "in")],
    timebase: TIMEBASE,
    seed: 0,
  };
  const a = validatePatchGraph(spec, REG);
  const b = validatePatchGraph(spec, REG);
  assert.deepEqual(a, b);

  const controller = new AbortController();
  controller.abort();
  const cancelled = validatePatchGraph(spec, REG, { signal: controller.signal });
  assert.equal(cancelled.ok, false);
  if (!cancelled.ok) {
    assert.ok(cancelled.diagnostics.some((d) => d.code === "CANCELLED"));
  }
});

test("required inputs without defaults are refused (missing required port)", () => {
  const r = createPatchGraph(
    {
      nodes: [node("dst", "baby.connect.test_dst_mod")],
      wires: [],
      timebase: TIMEBASE,
      seed: 0,
    },
    REG
  );
  assert.equal(r.ok, false);
  if (!r.ok) {
    const d = r.diagnostics.find((x) => x.code === "MISSING_REQUIRED_INPUT")!;
    assert.ok(d);
    assert.match(d.message, /dst\.in/);
  }
});

test("findPort resolves exact direction and names", () => {
  const c = REG.get("baby.connect.test_dst_mod")!;
  assert.equal(findPort(c, "cv", "in")?.modulatable, true);
  assert.equal(findPort(c, "cv", "out"), undefined);
  assert.equal(findPort(c, "nope", "in"), undefined);
});

test("event contract type is the documented closed record shape", () => {
  assert.equal(TYPE_CONNECT_EVENT.kind, "record");
  if (TYPE_CONNECT_EVENT.kind === "record") {
    assert.deepEqual(Object.keys(TYPE_CONNECT_EVENT.fields).sort(), ["kind", "priority", "time", "value"]);
  }
});
