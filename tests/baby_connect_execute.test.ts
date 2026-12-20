/**
 * baby.connect — execution engine, timebase, queue and modulation tests
 * (SIMON-BABY-CONNECT-001 first development milestone: deterministic routing and
 * adapter execution, universal modulation, shared time, queue overflow,
 * cancellation, feedback bounds, deterministic scheduling).
 */

import assert from "node:assert/strict";
import test from "node:test";

import { makeRat, type RatValue } from "../src/core/rational.js";
import { TYPE_NUM } from "../src/core/types.js";
import { DEFAULT_BABY_RESOURCE_LIMITS, type PortSpec, type Timebase } from "../src/baby/shared/index.js";
import {
  barsBeatsToBeats,
  beatsToSeconds,
  beatsToTicks,
  frameCountForWindow,
  secondsToBeats,
  secondsToFrames,
  secondsToSamples,
  secondsToSteps,
  timeToSeconds,
} from "../src/baby/connect/time.js";
import { BoundedEventQueue } from "../src/baby/connect/queue.js";
import { evaluateModulationRoutes } from "../src/baby/connect/modulation.js";
import { connectRegistry } from "../src/baby/connect/graph.js";
import {
  executePatch,
  replayEquals,
  type ExecuteRequest,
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
    implementationDigest: "sha256:1111111111111111111111111111111111111111111111111111111111111111",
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

const GEN = component(
  "baby.connect.test_gen",
  [],
  [port({ name: "out", direction: "out" })]
);
const CAPTURE = component(
  "baby.connect.test_capture",
  [port({ name: "in", direction: "in", required: true, modulatable: true })],
  [port({ name: "out", direction: "out" })]
);
const HOST_PROC = component(
  "baby.connect.test_host_proc",
  [port({ name: "in", direction: "in" })],
  [port({ name: "out", direction: "out" })],
  { requiredCapability: "audio.render_wav" }
);
const REG = connectRegistry([GEN, CAPTURE, HOST_PROC]);

const genKernel: NodeKernel = (inputs, ctx) =>
  new Map<string, SignalValue>([["out", ctx.step]]);
const captureKernel: NodeKernel = (inputs, _ctx) =>
  new Map<string, SignalValue>([["out", inputs.get("in") ?? null]]);

function graphOf(nodes: ConnectNode[], wires: PatchGraph["wires"], extra: Partial<PatchGraph> = {}): PatchGraph {
  return {
    nodes,
    wires,
    modulations: [],
    timebase: TIMEBASE,
    seed: 1,
    ...extra,
  };
}

// ---------------------------------------------------------------------------
// Timebase conversions
// ---------------------------------------------------------------------------

test("timebase: exact rational conversions and explicit rounding", () => {
  // 8 s on [start, end) at 24 fps = 192 frames (0..191)
  assert.equal(frameCountForWindow(makeRat(8, 1), TIMEBASE), 192);

  // 4 quarter-beats at 120 bpm = exactly 2 s
  const beats4 = makeRat(4, 1);
  const sec = beatsToSeconds(beats4, TIMEBASE);
  assert.equal(sec.n, 2);
  assert.equal(sec.d, 1);
  const back = secondsToBeats(sec, TIMEBASE);
  assert.equal(back.n, 4);
  assert.equal(back.d, 1);

  // ticks: 1 beat at ppq 960 = 960 ticks exactly
  assert.equal(beatsToTicks(makeRat(1, 1), TIMEBASE), 960);

  // samples/frames/steps: floor default, round opt-in
  assert.equal(secondsToSamples(makeRat(1, 3), TIMEBASE), 16000); // 16000.0000..
  assert.equal(secondsToSamples(makeRat(1, 2), TIMEBASE), 24000);
  assert.equal(secondsToFrames(makeRat(1, 2), TIMEBASE), 12);
  assert.equal(secondsToFrames(makeRat(3, 2), TIMEBASE, "round"), 36);
  assert.equal(secondsToSteps(makeRat(1, 2), 120), 60);

  // 6/8 with meter_denominator beats: bar 2 beat 1 = 3 quarter-beats (3/2 quarters? no: 6/8 bar = 3 quarter-beats)
  const sixEight: Timebase["meter"] = { num: 6, den: 8, beatUnit: "meter_denominator" };
  const b = barsBeatsToBeats(2, 1, sixEight);
  assert.equal(b.n, 3);
  assert.equal(b.d, 1);

  // generic unit conversion stays exact in rational domains
  const fromBeat = timeToSeconds(makeRat(3, 2), "beat", TIMEBASE);
  assert.equal(fromBeat.n, 3); // 3/2 beats * 1/2 s/beat = 3/4 s (canonical)
  assert.equal(fromBeat.d, 4);
  const secHalf = beatsToSeconds(makeRat(3, 2), TIMEBASE);
  assert.equal(fromBeat.n * secHalf.d, secHalf.n * fromBeat.d);
});

// ---------------------------------------------------------------------------
// Bounded event queues
// ---------------------------------------------------------------------------

test("queues: capacity bounds, explicit overflow policies, deterministic tie-break order", () => {
  const key = (t: number, priority = 0, source = "n", idx = 0) => ({
    time: makeRat(t, 1),
    priority,
    sourceNodeId: source,
    eventIndex: idx,
  });

  const rejectQueue = new BoundedEventQueue<number>({ capacity: 2, overflowPolicy: "reject" });
  assert.equal(rejectQueue.push(key(1), 1), "accepted");
  assert.equal(rejectQueue.push(key(2), 2), "accepted");
  assert.equal(rejectQueue.push(key(3), 3), "rejected");
  assert.equal(rejectQueue.size, 2);
  assert.equal(rejectQueue.stats.overflow, 1);
  assert.equal(rejectQueue.stats.rejected, 1);

  const dropNewest = new BoundedEventQueue<number>({ capacity: 2, overflowPolicy: "drop_newest" });
  dropNewest.push(key(3), 3);
  dropNewest.push(key(1), 1);
  assert.equal(dropNewest.push(key(2), 2), "dropped_newest");
  assert.deepEqual(dropNewest.drain().map((e) => e.payload), [1, 3]);

  const dropOldest = new BoundedEventQueue<number>({ capacity: 2, overflowPolicy: "drop_oldest" });
  dropOldest.push(key(3), 3);
  dropOldest.push(key(1), 1);
  assert.equal(dropOldest.push(key(2), 2), "dropped_oldest");
  assert.deepEqual(dropOldest.drain().map((e) => e.payload), [2, 3]);
  assert.equal(dropOldest.stats.dropped, 1);

  // Deterministic order: (timeRat, priority, sourceNodeId, eventIndex)
  const ordered = new BoundedEventQueue<string>({ capacity: 16 });
  ordered.push(key(2, 0, "b", 0), "t2-b");
  ordered.push(key(2, 0, "a", 1), "t2-a-1");
  ordered.push(key(1, 5, "z", 0), "t1-z-p5");
  ordered.push(key(2, 0, "a", 0), "t2-a-0");
  ordered.push(key(1, 1, "y", 0), "t1-y-p1");
  assert.deepEqual(ordered.drain().map((e) => e.payload), ["t1-y-p1", "t1-z-p5", "t2-a-0", "t2-a-1", "t2-b"]);

  assert.throws(() => new BoundedEventQueue({ capacity: 0 }), /INVALID_QUEUE_CAPACITY/);
  assert.throws(
    () => new BoundedEventQueue({ capacity: 2, overflowPolicy: "explode" as never }),
    /INVALID_OVERFLOW_POLICY/
  );
});

// ---------------------------------------------------------------------------
// Modulation
// ---------------------------------------------------------------------------

test("modulation: add/mul/replace/bipolar_scale, mandatory clamp, bounded smoothing", () => {
  const order = ["src", "dst"];
  const route = (mode: "add" | "mul" | "replace" | "bipolar_scale", extra: Record<string, unknown> = {}) => ({
    id: `m_${mode}`,
    source: { nodeId: "src", port: "out" },
    target: { nodeId: "dst", port: "cv" },
    mode,
    depth: 0.5,
    outRange: { min: 0, max: 1 },
    clamp: true as const,
    ...extra,
  });

  const baseValues = new Map<string, number>([["dst.cv", 0.2]]);
  const run = (modes: ReturnType<typeof route>[], sourceValue: number, smoothing?: ReadonlyMap<string, number>) =>
    evaluateModulationRoutes({
      routes: modes,
      baseValues,
      sourceValues: new Map<string, number>([["src.out", sourceValue]]),
      order,
      dtMs: 1,
      smoothing,
    });

  const added = run([route("add")], 1);
  assert.ok(added.ok);
  if (added.ok) assert.equal(added.values.get("dst.cv"), 0.7); // 0.2 + 0.5*1

  const multiplied = run([route("mul")], 1);
  assert.ok(multiplied.ok);
  if (multiplied.ok) assert.equal(multiplied.values.get("dst.cv"), 0.2 * (1 + 0.5)); // 0.3

  const replaced = run([route("replace")], 1);
  assert.ok(replaced.ok);
  if (replaced.ok) assert.equal(replaced.values.get("dst.cv"), 0.5); // depth * src

  const bipolar = run([route("bipolar_scale")], 1);
  assert.ok(bipolar.ok);
  if (bipolar.ok) assert.equal(bipolar.values.get("dst.cv"), 0.75); // mid 0.5 + depth 0.5 * src 1 * span/2 0.5

  // clamp is mandatory: huge add clamps into outRange
  const clamped = run([route("add", { depth: 1e9 })], 1);
  assert.ok(clamped.ok);
  if (clamped.ok) assert.equal(clamped.values.get("dst.cv"), 1);

  // smoothing stays bounded and is deterministic
  const s1 = run([route("add", { id: "smooth", smoothingMs: 50 })], 1);
  assert.ok(s1.ok);
  if (s1.ok) {
    const v = s1.values.get("dst.cv")!;
    assert.ok(v >= 0 && v <= 1);
    const s2 = run([route("add", { id: "smooth", smoothingMs: 50 })], 1);
    assert.ok(s2.ok);
    if (s2.ok) assert.equal(s2.values.get("dst.cv"), v);
  }

  // non-finite source refused
  const bad = run([route("add")], NaN);
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.equal(bad.code, "NON_FINITE_SOURCE");
});

// ---------------------------------------------------------------------------
// Execution engine
// ---------------------------------------------------------------------------

test("execution: multi-node graph with adapter and fan-out runs deterministically", () => {
  const graph = graphOf(
    [
      node("gen", "baby.connect.test_gen"),
      node("conv", "baby.connect.adapter.midi_to_hz"),
      node("cap", "baby.connect.test_capture"),
      node("cap2", "baby.connect.test_capture"),
    ],
    [
      { id: "w1", fromNode: "gen", fromPort: "out", toNode: "conv", toPort: "in" },
      { id: "w2", fromNode: "conv", fromPort: "out", toNode: "cap", toPort: "in" },
      { id: "w3", fromNode: "conv", fromPort: "out", toNode: "cap2", toPort: "in" }, // fan-out
    ]
  );
  const request: ExecuteRequest = {
    graph,
    registry: REG,
    kernels: new Map<string, NodeKernel>([
      ["baby.connect.test_gen", genKernel],
      ["baby.connect.test_capture", captureKernel],
    ]),
    steps: 3,
  };
  const a = executePatch(request);
  const b = executePatch(request);
  assert.ok(a.ok, JSON.stringify(a));
  assert.ok(b.ok);
  assert.ok(replayEquals(a, b), "identical requests must replay identically");
  if (a.ok) {
    assert.equal(a.steps, 3);
    assert.equal(a.outputs["cap2.in"], a.outputs["cap.in"], "fan-out delivers independent equal copies");
    assert.equal(a.outputs["conv.out"], 440 * Math.pow(2, (2 - 69) / 12));
    assert.ok(a.workUnits > 0);
  }

  // Reordered wire declaration order must not change results (deterministic scheduling).
  const reordered: ExecuteRequest = {
    ...request,
    graph: graphOf(
      [...graph.nodes].reverse(),
      [...graph.wires].reverse()
    ),
  };
  const c = executePatch(reordered);
  assert.ok(c.ok);
  assert.ok(replayEquals(a, c), "wire/node declaration order must not affect execution");
});

test("execution: bounded feedback across delay nodes with clamped output", () => {
  // Genuine cycle: cap -> fb -> cap, broken only by the explicit bounded delay.
  const stepKernel: NodeKernel = (_inputs, ctx) => new Map<string, SignalValue>([["out", ctx.step]]);
  const wires = [
    { id: "w1", fromNode: "fb", fromPort: "out", toNode: "cap", toPort: "in" },
    { id: "w2", fromNode: "cap", fromPort: "out", toNode: "fb", toPort: "in" },
  ];
  const graph = graphOf(
    [
      node("cap", "baby.connect.test_capture"),
      node("fb", "baby.connect.delay", {
        kind: "delay",
        delay: { delaySteps: 2, initialValue: 0.25, outRange: { min: -10, max: 10 }, clamp: true },
      }),
    ],
    wires
  );
  const result = executePatch({
    graph,
    registry: REG,
    kernels: new Map<string, NodeKernel>([["baby.connect.test_capture", stepKernel]]),
    steps: 5,
  });
  assert.ok(result.ok, JSON.stringify(result));
  if (result.ok) {
    // delaySteps 2 over steps 0..4: fb.out = 0.25, 0.25, 0, 1, 2 (lagging ctx.step)
    assert.equal(result.outputs["fb.out"], 2); // lag of exactly delaySteps
  }

  // Clamping: a delay with a tiny outRange must clamp its feedback output.
  const clamped = executePatch({
    graph: graphOf(
      [
        node("cap", "baby.connect.test_capture"),
        node("fb", "baby.connect.delay", {
          kind: "delay",
          delay: { delaySteps: 2, initialValue: 0, outRange: { min: -0.5, max: 0.5 }, clamp: true },
        }),
      ],
      wires
    ),
    registry: REG,
    kernels: new Map<string, NodeKernel>([["baby.connect.test_capture", stepKernel]]),
    steps: 5,
  });
  assert.ok(clamped.ok);
  if (clamped.ok) {
    for (const [key, value] of Object.entries(clamped.outputs)) {
      if (key.startsWith("fb.") && typeof value === "number") {
        assert.ok(value >= -0.5 && value <= 0.5, `${key}=${value} escaped the clamp`);
      }
    }
    assert.equal(clamped.outputs["fb.out"], 0.5);
  }
});

test("execution: queue overflow policies — reject refuses before effects, drop policies proceed with counts", () => {
  const graph = graphOf(
    [node("cap", "baby.connect.test_capture")],
    []
  );
  const events = new Map<string, { time: RatValue; priority?: number; value: SignalValue }[]>([
    [
      "cap.in",
      Array.from({ length: 5 }, (_, i) => ({ time: makeRat(i, 1), value: i })),
    ],
  ]);
  const base: ExecuteRequest = {
    graph,
    registry: REG,
    kernels: new Map<string, NodeKernel>([["baby.connect.test_capture", captureKernel]]),
    events,
    steps: 2,
    queue: { capacity: 3 },
  };

  const rejected = executePatch({ ...base, queue: { capacity: 3, overflowPolicy: "reject" } });
  assert.equal(rejected.ok, false);
  if (!rejected.ok) {
    assert.equal(rejected.code, "BUFFER_OVERFLOW");
    assert.equal(rejected.steps, 0, "denial happens before any node executes");
  }

  const dropped = executePatch({ ...base, queue: { capacity: 3, overflowPolicy: "drop_oldest" } });
  assert.ok(dropped.ok);
  if (dropped.ok) {
    assert.equal(dropped.overflowCount, 2);
    assert.equal(dropped.eventsDropped, 2);
  }
});

test("execution: cancellation at bounded checkpoints", () => {
  const controller = new AbortController();
  let stepSeen = 0;
  const abortingKernel: NodeKernel = (_inputs, ctx) => {
    stepSeen = ctx.step;
    if (ctx.step >= 2) controller.abort();
    return new Map<string, SignalValue>([["out", 0]]);
  };
  const graph = graphOf([node("gen", "baby.connect.test_gen")], []);
  const cancelled = executePatch({
    graph,
    registry: REG,
    kernels: new Map<string, NodeKernel>([["baby.connect.test_gen", abortingKernel]]),
    steps: 10,
    signal: controller.signal,
  });
  assert.equal(cancelled.ok, false);
  if (!cancelled.ok) {
    assert.equal(cancelled.code, "CANCELLED");
    assert.ok(cancelled.steps <= stepSeen + 1);
    assert.ok(cancelled.steps < 10);
  }

  const preAborted = new AbortController();
  preAborted.abort();
  const never = executePatch({
    graph,
    registry: REG,
    kernels: new Map<string, NodeKernel>([["baby.connect.test_gen", genKernel]]),
    steps: 3,
    signal: preAborted.signal,
  });
  assert.equal(never.ok, false);
  if (!never.ok) assert.equal(never.code, "CANCELLED");
});

test("execution: workload budget refusals (derived, not caller-claimed)", () => {
  const graph = graphOf([node("gen", "baby.connect.test_gen")], []);
  const request: ExecuteRequest = {
    graph,
    registry: REG,
    kernels: new Map<string, NodeKernel>([["baby.connect.test_gen", genKernel]]),
    steps: 5,
    maxWorkUnits: 3,
  };
  const overBudget = executePatch(request);
  assert.equal(overBudget.ok, false);
  if (!overBudget.ok) assert.equal(overBudget.code, "WORK_BUDGET_EXCEEDED");

  const overIterations = executePatch({
    ...request,
    steps: 1_000_000,
    limits: { ...DEFAULT_BABY_RESOURCE_LIMITS, maxIterations: 10 },
  });
  assert.equal(overIterations.ok, false);
  if (!overIterations.ok) assert.match(overIterations.message, /derived workload/);
});

test("execution: unauthorised host connections are denied before effects", () => {
  const graph = graphOf(
    [node("h", "baby.connect.test_host_proc")],
    []
  );
  const hostKernel: NodeKernel = (_inputs, _ctx) => new Map<string, SignalValue>([["out", 1]]);
  const kernels = new Map<string, NodeKernel>([]);
  const hostKernels = new Map<string, NodeKernel>([["baby.connect.test_host_proc", hostKernel]]);

  const denied = executePatch({ graph, registry: REG, kernels, hostKernels, steps: 2, grants: [] });
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.code, "UNAUTHORIZED_CAPABILITY");

  const granted = executePatch({ graph, registry: REG, kernels, hostKernels, steps: 2, grants: ["audio.render_wav"] });
  assert.ok(granted.ok, JSON.stringify(granted));
});

test("execution: missing kernels are refused deterministically", () => {
  const graph = graphOf([node("gen", "baby.connect.test_gen")], []);
  const missing = executePatch({ graph, registry: REG, steps: 1 });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.code, "KERNEL_MISSING");
});

test("execution: events flow through the engine in deterministic order", () => {
  const events = new Map([
    [
      "cap.in",
      [
        { time: makeRat(2, 1), value: 2 },
        { time: makeRat(1, 1), value: 1 },
        { time: makeRat(1, 1), value: 1.5, priority: -1 },
      ],
    ],
  ]);
  const run = () =>
    executePatch({
      graph: graphOf([node("cap", "baby.connect.test_capture")], []),
      registry: REG,
      kernels: new Map<string, NodeKernel>([["baby.connect.test_capture", captureKernel]]),
      events,
      steps: 3,
    });
  const a = run();
  const b = run();
  assert.ok(a.ok, JSON.stringify(a));
  assert.ok(b.ok);
  assert.ok(replayEquals(a, b));
  if (a.ok) {
    assert.equal(a.eventsAccepted, 3);
    // canonical order: (t=1, priority=-1), (t=1, priority=0), (t=2, priority=0)
    assert.equal(typeof a.traceHash, "string");
  }
});

test("execution: universal modulation drives a target port each step", () => {
  const graph = graphOf(
    [
      node("gen", "baby.connect.test_gen"),
      node("cap", "baby.connect.test_capture"),
    ],
    [{ id: "w1", fromNode: "gen", fromPort: "out", toNode: "cap", toPort: "in" }],
    {
      modulations: [
        {
          id: "m1",
          source: { nodeId: "gen", port: "out" },
          target: { nodeId: "cap", port: "in" },
          mode: "mul",
          depth: 1,
          outRange: { min: 0, max: 100 },
          clamp: true,
        },
      ],
    }
  );
  const result = executePatch({
    graph,
    registry: REG,
    kernels: new Map<string, NodeKernel>([
      ["baby.connect.test_gen", genKernel],
      ["baby.connect.test_capture", captureKernel],
    ]),
    steps: 3,
  });
  assert.ok(result.ok, JSON.stringify(result));
  if (result.ok) {
    const final = result.outputs["cap.out"];
    assert.equal(typeof final, "number");
  }
});
