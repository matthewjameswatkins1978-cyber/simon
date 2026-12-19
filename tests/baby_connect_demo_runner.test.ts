/**
 * baby.connect — integrated demonstration runner tests
 * (SIMON-BABY-CONNECT-001: connect runner for the Stage B audiovisual demonstration).
 */

import assert from "node:assert/strict";
import test from "node:test";

import { makeRat } from "../src/core/rational.js";
import { TYPE_NUM } from "../src/core/types.js";
import type { PortSpec, Timebase } from "../src/baby/shared/index.js";
import { connectRegistry } from "../src/baby/connect/graph.js";
import { runConnectDemo, type ConnectDemoPlan } from "../src/baby/connect/demo-runner.js";
import type { NodeKernel, SignalValue } from "../src/baby/connect/execute.js";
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
    implementationDigest: "sha256:runner",
    framework: "connect",
    purpose: "demo runner fixture",
    status: "experimental",
    inputs,
    outputs,
    semanticControls: [],
    stateful: false,
    seedPolicy: "none",
  };
}

const OSC = component(
  "demo.osc",
  [],
  [port({ name: "x", direction: "out", unit: "bipolar", range: { min: -1, max: 1 }, numericRateHz: 24 })]
);
const VOICE = component("demo.voice", [
  port({ name: "brightness", direction: "in", unit: "norm", range: { min: 0, max: 1 }, modulatable: true }),
], [port({ name: "audio", direction: "out" })]);
const REG = connectRegistry([OSC, VOICE]);

const node = (id: string, componentId: string, extra: Partial<ConnectNode> = {}): ConnectNode => ({
  id,
  componentId,
  kind: "processor",
  params: {},
  ...extra,
});

function demoPlan(extra: Partial<ConnectDemoPlan> = {}): ConnectDemoPlan {
  const graph: PatchGraph = {
    nodes: [node("osc", "demo.osc"), node("voice", "demo.voice")],
    wires: [{ id: "w1", fromNode: "osc", fromPort: "x", toNode: "voice", toPort: "brightness" }],
    modulations: [
      {
        id: "m1",
        source: { nodeId: "osc", port: "x" },
        target: { nodeId: "voice", port: "brightness" },
        mode: "bipolar_scale",
        depth: 0.5,
        outRange: { min: 0, max: 1 },
        clamp: true,
      },
    ],
    timebase: TIMEBASE,
    seed: 42,
  };
  return {
    title: "Runner Demo",
    registry: REG,
    graph,
    kernels: new Map<string, NodeKernel>([
      ["demo.osc", (_inputs, ctx) => new Map<string, SignalValue>([["x", 2 * Math.abs(((ctx.step / 24) % 2) - 1) - 1]])],
      ["demo.voice", (inputs) => new Map<string, SignalValue>([["audio", inputs.get("brightness") ?? 0]])],
    ]),
    repairs: [{ wireId: "w1", adapterIds: ["bipolar_to_norm"] }],
    window: { durationSec: makeRat(8, 1) },
    ...extra,
  };
}

test("runConnectDemo: 8 s window frames exactly and the whole lifecycle is deterministic", () => {
  const a = runConnectDemo(demoPlan());
  const b = runConnectDemo(demoPlan());
  assert.ok(a.ok, JSON.stringify(a));
  assert.ok(b.ok);
  if (!a.ok || !b.ok) return;
  assert.equal(a.frames, 192); // half-open [0, 8) at 24 fps
  assert.equal(a.steps, 192);
  assert.equal(a.traceHash, b.traceHash, "identical plans must produce identical traces");
  assert.ok(a.recording);
  assert.equal(a.replayVerified, true);
  assert.equal(a.reloadTraceMatches, true);
  assert.equal(a.analysis.kind, "routing");
  assert.ok(a.workUnits > 0);
});

test("runConnectDemo: repair refusal happens before any kernel runs", () => {
  let calls = 0;
  const spy: NodeKernel = (inputs, ctx) => {
    calls += 1;
    return new Map<string, SignalValue>([["x", 0]]);
  };
  const plan = demoPlan({
    repairs: [{ wireId: "w1", adapterIds: ["time_machine"] }],
    kernels: new Map<string, NodeKernel>([
      ["demo.osc", spy],
      ["demo.voice", spy],
    ]),
  });
  const result = runConnectDemo(plan);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.code, "REPAIR_REFUSED");
  assert.equal(calls, 0, "no effects may run before denial");
});

test("runConnectDemo: unrepairable graphs and missing kernels are refused before effects", () => {
  const cycle: PatchGraph = {
    nodes: [node("a", "demo.voice"), node("b", "demo.voice")],
    wires: [
      { id: "w1", fromNode: "a", fromPort: "audio", toNode: "b", toPort: "brightness" },
      { id: "w2", fromNode: "b", fromPort: "audio", toNode: "a", toPort: "brightness" },
    ],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const refused = runConnectDemo(demoPlan({ graph: cycle, repairs: undefined }));
  assert.equal(refused.ok, false);
  if (!refused.ok) assert.equal(refused.code, "GRAPH_REFUSED");

  const noKernel = runConnectDemo(demoPlan({ kernels: new Map<string, NodeKernel>() }));
  assert.equal(noKernel.ok, false);
  if (!noKernel.ok) assert.equal(noKernel.code, "EXECUTION_REFUSED");
});

test("runConnectDemo: transient handles in project state are refused before effects", () => {
  const graph: PatchGraph = {
    nodes: [
      node("osc", "demo.osc"),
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
    wires: [{ id: "w1", fromNode: "osc", fromPort: "x", toNode: "fb", toPort: "in" }],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const result = runConnectDemo(demoPlan({ graph, repairs: undefined }));
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, "GRAPH_REFUSED");
    assert.ok(result.diagnostics?.some((d) => d.code === "TRANSIENT_HANDLE_IN_GRAPH"));
  }
});
test("runConnectDemo: host kernels require real grants — denial before effects, then granted execution", () => {
  const HOST: ConnectComponentContract = {
    ...component("demo.host_proc", [port({ name: "in", direction: "in" })], [port({ name: "out", direction: "out" })]),
    requiredCapability: "audio.render_wav",
  };
  const reg = connectRegistry([OSC, VOICE, HOST]);
  let hostCalls = 0;
  const hostKernels = new Map<string, NodeKernel>([
    ["demo.host_proc", () => {
      hostCalls += 1;
      return new Map<string, SignalValue>([["out", 1]]);
    }],
  ]);
  const plan: ConnectDemoPlan = {
    title: "Host Kernel",
    registry: reg,
    graph: {
      nodes: [node("h", "demo.host_proc")],
      wires: [],
      modulations: [],
      timebase: TIMEBASE,
      seed: 0,
    },
    kernels: new Map<string, NodeKernel>(),
    hostKernels,
    window: { durationSec: makeRat(8, 1) },
  };

  // Without grants: refused before effects.
  const denied = runConnectDemo({ ...plan, grants: [] });
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.code, "GRAPH_REFUSED");
  assert.equal(hostCalls, 0, "host kernel must not run without grants");

  // With real host grants: admitted and executed.
  const granted = runConnectDemo({ ...plan, grants: ["audio.render_wav"] });
  assert.ok(granted.ok, JSON.stringify(granted));
  if (granted.ok) {
    assert.equal(granted.frames, 192);
    assert.ok(hostCalls > 0);
  }
});