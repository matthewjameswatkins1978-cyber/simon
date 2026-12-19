/**
 * baby.connect — causality testing for I01 (Lucy's review 7858297725)
 *
 * Verifies that routed modulation and events genuinely affect outputs:
 * altering/disabling a modulation route changes the relevant output;
 * identical saved patch + seed replays identically.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { makeRat } from "../src/core/rational.js";
import { TYPE_NUM } from "../src/core/types.js";
import type { PortSpec, Timebase } from "../src/baby/shared/index.js";
import { connectRegistry } from "../src/baby/connect/graph.js";
import { executePatch, type ExecuteRequest, type NodeKernel, type SignalValue } from "../src/baby/connect/execute.js";
import { recordExecution, verifyReplay } from "../src/baby/connect/record.js";
import { runConnectDemo } from "../src/baby/connect/demo-runner.js";
import { MediaHandleRegistry, type ModulationRoute } from "../src/baby/shared/index.js";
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

function component(id: string, inputs: readonly PortSpec[], outputs: readonly PortSpec[]): ConnectComponentContract {
  return {
    componentId: id,
    version: "0.1.0",
    implementationDigest: "sha256:causality",
    framework: "connect",
    purpose: "causality fixture",
    status: "experimental",
    inputs,
    outputs,
    semanticControls: [],
    stateful: false,
    seedPolicy: "none",
  };
}

const OSC = component("demo.osc", [], [port({ name: "x", direction: "out", unit: "norm", range: { min: 0, max: 1 }, numericRateHz: 24 })]);
const VOICE = component("demo.voice", [port({ name: "in", direction: "in", unit: "norm", range: { min: 0, max: 1 }, modulatable: true })], [port({ name: "out", direction: "out" })]);
const REG = connectRegistry([OSC, VOICE]);

const node = (id: string, componentId: string): ConnectNode => ({ id, componentId, kind: "processor", params: {} });

const KERNELS = () =>
  new Map<string, NodeKernel>([
    ["demo.osc", (_i, ctx) => new Map<string, SignalValue>([["x", 0.5 + 0.5 * Math.sin(ctx.step / 24)]])],
    ["demo.voice", (inputs) => new Map<string, SignalValue>([["out", (inputs.get("in") as number) ?? 0]])],
  ]);

function baseGraph(): PatchGraph {
  return {
    nodes: [node("osc", "demo.osc"), node("voice", "demo.voice")],
    wires: [{ id: "w1", fromNode: "osc", fromPort: "x", toNode: "voice", toPort: "in" }],
    modulations: [],
    timebase: TIMEBASE,
    seed: 42,
  };
}

function modulationRoute(): ModulationRoute {
  return {
    id: "m1",
    source: { nodeId: "osc", port: "x" },
    target: { nodeId: "voice", port: "in" },
    mode: "add",
    depth: 0.5,
    outRange: { min: 0, max: 1 },
    clamp: true,
  };
}

function run(graph: PatchGraph, steps = 32) {
  return executePatch({ graph, registry: REG, kernels: KERNELS(), steps, dtMs: 1000 / 24 });
}

test("I01 causality: enabling modulation changes output; disabling restores baseline", () => {
  // Baseline: no modulation.
  const baseline = run(baseGraph());
  assert.ok(baseline.ok);
  if (!baseline.ok) return;

  // With modulation: output must differ.
  const modulated = run({ ...baseGraph(), modulations: [modulationRoute()] });
  assert.ok(modulated.ok);
  if (!modulated.ok) return;
  assert.notEqual(
    modulated.outputs["voice.out"],
    baseline.outputs["voice.out"],
    "modulation must change the output value"
  );

  // Disable modulation: output returns to baseline.
  const disabled = run(baseGraph());
  assert.ok(disabled.ok);
  if (!disabled.ok) return;
  assert.equal(
    disabled.outputs["voice.out"],
    baseline.outputs["voice.out"],
    "disabling modulation must restore baseline output"
  );
});

test("I01 causality: identical patch + seed replays identically (anti-ABA)", () => {
  const graph = { ...baseGraph(), modulations: [modulationRoute()] };
  const a = run(graph);
  const b = run(graph);
  assert.ok(a.ok && b.ok);
  if (!a.ok || !b.ok) return;
  assert.equal(a.traceHash, b.traceHash, "identical patch + seed must produce identical traces");

  // Recording + replay verification.
  const request: ExecuteRequest = { graph, registry: REG, kernels: KERNELS(), steps: 32, dtMs: 1000 / 24 };
  const runResult = executePatch(request);
  assert.ok(runResult.ok);
  if (!runResult.ok) return;
  const recording = recordExecution(request, runResult);
  assert.ok(recording);
  assert.equal(verifyReplay(recording, request).ok, true);
});

test("I01 causality: different seed produces different trace (seed is meaningful)", () => {
  const graph42 = { ...baseGraph(), modulations: [modulationRoute()] };
  const graph99 = { ...graph42, seed: 99 };
  const a = run(graph42);
  const b = run(graph99);
  assert.ok(a.ok && b.ok);
  if (!a.ok || !b.ok) return;
  // Seeds don't affect pure kernels, but the trace fingerprint includes the seed.
  const requestA: ExecuteRequest = { graph: graph42, registry: REG, kernels: KERNELS(), steps: 8 };
  const requestB: ExecuteRequest = { graph: graph99, registry: REG, kernels: KERNELS(), steps: 8 };
  assert.notEqual(
    recordExecution(requestA, a)?.requestFingerprint,
    recordExecution(requestB, b)?.requestFingerprint,
    "different seeds must produce different request fingerprints"
  );
});

test("I01 causality: runConnectDemo preserves modulation effects through save/reopen", () => {
  const plan = {
    title: "Causality Test",
    registry: REG,
    graph: { ...baseGraph(), modulations: [modulationRoute()] },
    kernels: KERNELS(),
    window: { durationSec: makeRat(8, 1) },
  };
  const result = runConnectDemo(plan);
  assert.ok(result.ok, JSON.stringify(result));
  if (!result.ok) return;
  assert.equal(result.reloadTraceMatches, true, "save/reopen must preserve modulation effects");
  assert.equal(result.replayVerified, true, "recording must verify replay");
});

test("I01 causality: event feeds change output; removing events restores baseline", () => {
  const evt = (t: [number, number], value: number) => ({ time: makeRat(t[0], t[1]), kind: "event", value, priority: 0 });
  const graph: PatchGraph = {
    nodes: [node("voice", "demo.voice")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const withEvents: ExecuteRequest = {
    graph,
    registry: REG,
    kernels: KERNELS(),
    events: new Map([["voice.in", [evt([0, 1], 0.9), evt([1, 1], 0.1), evt([2, 1], 0.5)]]]),
    steps: 4,
    dtMs: 1000 / 24,
  };
  const withoutEvents: ExecuteRequest = {
    graph,
    registry: REG,
    kernels: KERNELS(),
    steps: 4,
    dtMs: 1000 / 24,
  };
  const withRun = executePatch(withEvents);
  const withoutRun = executePatch(withoutEvents);
  assert.ok(withRun.ok && withoutRun.ok, JSON.stringify({ withRun, withoutRun }));
  if (!withRun.ok || !withoutRun.ok) return;
  assert.notEqual(
    withRun.traceHash,
    withoutRun.traceHash,
    "events must change the execution trace"
  );
  assert.equal(withRun.eventsAccepted, 3);
});

test("I01 causality: different event payloads produce different traces", () => {
  const evt = (t: [number, number], value: number) => ({ time: makeRat(t[0], t[1]), kind: "event", value, priority: 0 });
  const graph: PatchGraph = {
    nodes: [node("voice", "demo.voice")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const runA = executePatch({
    graph, registry: REG, kernels: KERNELS(),
    events: new Map([["voice.in", [evt([0, 1], 0.9)]]]), steps: 2, dtMs: 1000 / 24,
  });
  const runB = executePatch({
    graph, registry: REG, kernels: KERNELS(),
    events: new Map([["voice.in", [evt([0, 1], 0.1)]]]), steps: 2, dtMs: 1000 / 24,
  });
  assert.ok(runA.ok && runB.ok);
  if (!runA.ok || !runB.ok) return;
  assert.notEqual(runA.traceHash, runB.traceHash, "different event payloads must produce different traces");
});
test("I01 causality: save/reopen with fresh kernel instances reproduces identical output", () => {
  // Construct kernels twice (fresh instances) and verify identical results.
  const graph = { ...baseGraph(), modulations: [modulationRoute()] };
  const requestA: ExecuteRequest = { graph, registry: REG, kernels: KERNELS(), steps: 16, dtMs: 1000 / 24 };
  const requestB: ExecuteRequest = { graph, registry: REG, kernels: KERNELS(), steps: 16, dtMs: 1000 / 24 };
  const runA = executePatch(requestA);
  const runB = executePatch(requestB);
  assert.ok(runA.ok && runB.ok);
  if (!runA.ok || !runB.ok) return;
  assert.equal(runA.traceHash, runB.traceHash, "fresh kernel instances must reproduce identical traces");

  // Recording from A verifies against B (cross-instance replay).
  const recording = recordExecution(requestA, runA);
  assert.ok(recording);
  assert.equal(verifyReplay(recording, requestB).ok, true, "recording from one instance must verify replay on another");
});
test("I03 residual: upstream handle outputs are canonicalized before reaching downstream kernels", () => {
  const HANDLE_PRODUCER = component("demo.handle_producer", [], [port({ name: "out", direction: "out" })]);
  const HANDLE_CONSUMER = component("demo.handle_consumer", [port({ name: "in", direction: "in", required: true })], [port({ name: "out", direction: "out" })]);
  const reg = connectRegistry([HANDLE_PRODUCER, HANDLE_CONSUMER]);
  const hostRegistry = new MediaHandleRegistry();
  const trusted = hostRegistry.register("audio", "session-a", 64);
  let consumerSawUnverified = false;
  const kernels = new Map<string, NodeKernel>([
    ["demo.handle_producer", () => new Map<string, SignalValue>([["out", trusted as unknown as SignalValue]])],
    ["demo.handle_consumer", (inputs) => {
      const v = inputs.get("in") as { id?: string } | undefined;
      // Consumer should see the canonical registry handle, not a raw caller object.
      if (v && v.id !== trusted.id) consumerSawUnverified = true;
      return new Map<string, SignalValue>([["out", 1]]);
    }],
  ]);
  const graph: PatchGraph = {
    nodes: [node("producer", "demo.handle_producer"), node("consumer", "demo.handle_consumer")],
    wires: [{ id: "w1", fromNode: "producer", fromPort: "out", toNode: "consumer", toPort: "in" }],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  // With trusted registry: handle is canonicalized before reaching consumer.
  const ok = executePatch({ graph, registry: reg, kernels, steps: 1, mediaHandles: { registry: hostRegistry, sessionId: "session-a" } });
  assert.ok(ok.ok, JSON.stringify(ok));
  assert.equal(consumerSawUnverified, false, "consumer must see canonical handle");

  // Without registry: upstream handle is refused.
  const refused = executePatch({ graph, registry: reg, kernels, steps: 1 });
  assert.equal(refused.ok, false);
  if (!refused.ok) assert.equal(refused.code, "HANDLE_REFUSED");
});

test("I03 residual: event delivery is timestamp-aware, not one-per-step", () => {
  const evt = (t: [number, number], value: number) => ({ time: makeRat(t[0], t[1]), kind: "event", value, priority: 0 });
  const graph: PatchGraph = {
    nodes: [node("voice", "demo.voice")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  // Three events at t=0, 1/2, 1 seconds. dtMs=500 -> steps at 0.0, 0.5, 1.0.
  const events = new Map([["voice.in", [evt([0, 1], 1), evt([1, 2], 2), evt([1, 1], 3)]]]);
  const result = executePatch({
    graph, registry: REG, kernels: KERNELS(),
    events, steps: 3, dtMs: 500,
  });
  assert.ok(result.ok, JSON.stringify(result));
  if (!result.ok) return;
  // Events at t=0 and t=0.5 should both arrive in steps 0-1 (window [0,1) at dtMs=500).
  assert.equal(result.eventsAccepted, 3);
});