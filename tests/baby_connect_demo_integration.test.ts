/**
 * baby.connect — "Harmonic Engraving" connect-side integration fixture
 * (SIMON-BABY-CONNECT-001: integrated audiovisual demonstration, Connect role).
 *
 * Peer socket shapes are SHA-pinned snapshots used as fixtures until Antigravity
 * wires the real components (packet: "small test fixtures before those components
 * exist"). Snapshot provenance:
 *   - baby.sound contracts: origin/baby/sound-001 @ 135d01dc9208a2692d2f431188afb2154da8d80f
 *     (src/baby/sound/contracts.ts: groovebox/synth_voice/sampler_12bit ports)
 *   - baby.maths control signal: origin/baby/maths-001 @ 1f4b66710a20ac189a0a4b902efaf81dbf8091bd
 *     (oscControlSignal -> bipolar control), plus docs/baby/ARCHITECTURE.md Example 2
 *     (maths.osc_node out "x", control 24 Hz, bipolar [-1,1])
 *   - baby.graphics keyframe port: docs/baby/ARCHITECTURE.md Example 3
 *     (gfx.keyframe_scale_node trigger_in, frame rate 24 fps)
 *
 * The demo specification (docs/baby/ARCHITECTURE.md §8): 4 bars = 8.0 s at
 * 120 bpm 4/4, 48 kHz, 24 fps -> 192 frames [0..191] on [0, 8); seed 42.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { makeRat } from "../src/core/rational.js";
import { TYPE_NUM, TYPE_TEXT, typeList } from "../src/core/types.js";
import { type PortSpec, type Timebase } from "../src/baby/shared/index.js";
import { frameCountForWindow } from "../src/baby/connect/time.js";
import { connectRegistry, createPatchGraph, repairWires } from "../src/baby/connect/graph.js";
import { analysePatch, inspectPatch } from "../src/baby/connect/analyse.js";
import { executePatch, type NodeKernel, type SignalValue } from "../src/baby/connect/execute.js";
import {
  exportBabyProject,
  importBabyProject,
  runBabyProject,
} from "../src/baby/connect/project.js";
import type {
  ConnectComponentContract,
  ConnectNode,
  PatchGraph,
} from "../src/baby/connect/types.js";

// --- demo specification -----------------------------------------------------
const TIMEBASE: Timebase = {
  tempoBpm: { n: 120, d: 1 },
  meter: { num: 4, den: 4, beatUnit: "quarter" },
  ppq: 960,
  sampleRate: 48000,
  fps: 24,
};
const WINDOW_SEC = makeRat(8, 1); // 4 bars
const FRAMES = 192; // [0..191] on [0, 8)
const SEED = 42;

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
  purpose: string
): ConnectComponentContract {
  return {
    componentId,
    version: "0.1.0",
    implementationDigest: "sha256:fixture",
    framework: "connect",
    purpose,
    status: "experimental",
    inputs,
    outputs,
    semanticControls: [],
    stateful: false,
    seedPolicy: "none",
  };
}

// --- SHA-pinned peer socket fixtures ----------------------------------------

// baby.maths: oscControlSignal -> "x" (ARCHITECTURE Example 2: control 24 Hz, bipolar).
const OSC = component(
  "baby.maths.osc_node",
  [],
  [
    port({
      name: "x",
      direction: "out",
      signalKind: "control",
      rate: "control",
      numericRateHz: 24,
      unit: "bipolar",
      range: { min: -1, max: 1 },
    }),
  ],
  "fixture: maths osc_node control output (origin/baby/maths-001 @ 1f4b667)"
);

// baby.sound: groovebox ports copied from origin/baby/sound-001 @ 135d01d contracts.ts.
const GROOVEBOX = component(
  "baby.sound.groovebox",
  [
    port({ name: "tuning", direction: "in", simonType: TYPE_TEXT, signalKind: "scalar", rate: "static", unit: "none", required: true }),
    port({ name: "brightness", direction: "in", signalKind: "control", rate: "control", unit: "norm", range: { min: 0, max: 1 }, modulatable: true }),
    port({ name: "decay", direction: "in", signalKind: "control", rate: "control", unit: "norm", range: { min: 0, max: 1 }, modulatable: true }),
  ],
  [
    port({
      name: "events",
      direction: "out",
      simonType: typeList(TYPE_NUM),
      signalKind: "event",
      rate: "event",
      unit: "beat",
      cardinality: "list",
      required: true,
    }),
  ],
  "fixture: baby.sound.groovebox ports (origin/baby/sound-001 @ 135d01d)"
);

// baby.sound: synth_voice audio out (provisional wire shape: TYPE_TEXT audio_ref — shared delta owns it).
const SYNTH_VOICE = component(
  "baby.sound.synth_voice",
  [
    port({ name: "tuning", direction: "in", simonType: TYPE_TEXT, signalKind: "scalar", rate: "static", unit: "none", required: true }),
    port({ name: "brightness", direction: "in", signalKind: "control", rate: "control", unit: "norm", range: { min: 0, max: 1 }, modulatable: true }),
    port({ name: "decay", direction: "in", signalKind: "control", rate: "control", unit: "norm", range: { min: 0, max: 1 }, modulatable: true }),
  ],
  [port({ name: "audio", direction: "out", simonType: TYPE_TEXT, signalKind: "audio_ref", rate: "audio", unit: "none", required: true })],
  "fixture: baby.sound.synth_voice ports (origin/baby/sound-001 @ 135d01d)"
);

// baby.graphics: keyframe_scale_node trigger (ARCHITECTURE Example 3: frame rate 24 fps).
const PLATE = component(
  "baby.graphics.keyframe_scale_node",
  [
    // Frame-rate envelope control input (ARCHITECTURE Example 3 names it trigger_in;
    // declared as control@frame to match trigger_to_envelope envelope semantics —
    // flagged for Antigravity in the cross-review note).
    port({
      name: "trigger_in",
      direction: "in",
      signalKind: "control",
      rate: "frame",
      numericRateHz: 24,
      unit: "norm",
      range: { min: 0, max: 1 },
      required: true,
    }),
  ],
  [port({ name: "scale", direction: "out", signalKind: "scalar", rate: "frame", unit: "ratio" })],
  "fixture: graphics keyframe_scale_node socket (docs/baby/ARCHITECTURE.md Example 3)"
);

const REG = connectRegistry([OSC, GROOVEBOX, SYNTH_VOICE, PLATE]);
const node = (id: string, componentId: string, extra: Partial<ConnectNode> = {}): ConnectNode => ({
  id,
  componentId,
  kind: "processor",
  params: {},
  ...extra,
});

function demoGraph(): PatchGraph {
  return {
    nodes: [
      node("osc", "baby.maths.osc_node"),
      node("drums", "baby.sound.groovebox"),
      node("bass", "baby.sound.synth_voice"),
      node("plate", "baby.graphics.keyframe_scale_node"),
    ],
    wires: [
      // osc.x -> bass.brightness is a unit/rate mismatch until an explicit adapter is inserted.
      { id: "w_mod", fromNode: "osc", fromPort: "x", toNode: "bass", toPort: "brightness" },
      // drums.events -> plate.trigger_in needs the explicit event/rate adapter chain.
      { id: "w_evt", fromNode: "drums", fromPort: "events", toNode: "plate", toPort: "trigger_in" },
    ],
    modulations: [],
    timebase: TIMEBASE,
    seed: SEED,
  };
}

// --- deterministic fixture kernels -----------------------------------------

const fixtureKernels = () =>
  new Map<string, NodeKernel>([
    // Maths trajectory: deterministic bipolar triangle over the window.
    ["baby.maths.osc_node", (_inputs, ctx) => new Map<string, SignalValue>([["x", 2 * Math.abs(((ctx.step / 24) % 2) - 1) - 1]])],
    // Groovebox: eight beat-time events across 4 bars (0, 1, 2, ... 7 beats).
    ["baby.sound.groovebox", () => new Map<string, SignalValue>([["events", [0, 1, 2, 3, 4, 5, 6, 7]]])],
    // Synth voice fixture: reports its brightness input as the output value.
    ["baby.sound.synth_voice", (inputs) => new Map<string, SignalValue>([["audio", `mix:${String(inputs.get("brightness"))}`]])],
    // Graphics fixture: scale follows the trigger envelope.
    ["baby.graphics.keyframe_scale_node", (inputs) => new Map<string, SignalValue>([["scale", 1 + 0.28 * Number(inputs.get("trigger_in") ?? 0)]])],
  ]);

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test("Harmonic Engraving window: exact shared timebase framing", () => {
  assert.equal(frameCountForWindow(WINDOW_SEC, TIMEBASE), FRAMES); // 8 s @ 24 fps = 192 frames [0..191]
});

test("cross-domain sockets: mismatches are refused with explicit adapter paths", () => {
  const bare = createPatchGraph(demoGraph(), REG);
  assert.equal(bare.ok, false);
  if (bare.ok) return;
  const byCode = new Map(bare.diagnostics.map((d) => [d.code, d]));

  // osc.x (bipolar) -> bass.brightness (norm): unit mismatch with a suggestion.
  const unit = byCode.get("UNIT_MISMATCH")!;
  assert.ok(unit);
  assert.deepEqual(unit.suggestedAdapters, ["bipolar_to_norm"]);

  // drums.events (list<num>, event, beat, list) -> plate.trigger_in (num, trigger, frame):
  // type/cardinality mismatch; the event bridge is the documented first step.
  const type = byCode.get("TYPE_MISMATCH")!;
  assert.ok(type, "event list -> trigger value must be refused without an adapter");

  // Modulation route with declared outRange is an explicit bounded adaptation for
  // dimensionless units (ARCHITECTURE Example 2), while semantic unit conversions
  // (midi -> hz) still require an adapter.
  const graph = demoGraph();
  const driven = { drivenInputs: new Set(["drums.tuning", "bass.tuning", "plate.trigger_in"]) };
  const modOk = createPatchGraph(
    {
      ...graph,
      wires: [],
      modulations: [
        {
          id: "m_cut",
          source: { nodeId: "osc", port: "x" },
          target: { nodeId: "bass", port: "brightness" },
          mode: "bipolar_scale",
          depth: 0.3,
          outRange: { min: 0.1, max: 0.9 },
          clamp: true,
        },
      ],
    },
    REG,
    driven
  );
  assert.equal(modOk.ok, true, JSON.stringify(modOk));

  // Semantic unit conversions (bipolar -> hz) stay refused even inside a route.
  const filterFixture = component(
    "baby.connect.test_filter",
    [port({ name: "cutoff", direction: "in", unit: "hz", modulatable: true })],
    [],
    "fixture: semantic-unit modulation target"
  );
  const regWithFilter = connectRegistry([OSC, GROOVEBOX, SYNTH_VOICE, PLATE, filterFixture]);
  const semanticRefused = createPatchGraph(
    {
      nodes: [...graph.nodes, node("filter", "baby.connect.test_filter")],
      wires: [],
      modulations: [
        {
          id: "m_hz",
          source: { nodeId: "osc", port: "x" },
          target: { nodeId: "filter", port: "cutoff" },
          mode: "mul",
          depth: 1,
          outRange: { min: 0, max: 20000 },
          clamp: true,
        },
      ],
      timebase: TIMEBASE,
      seed: SEED,
    },
    regWithFilter,
    driven
  );
  assert.equal(semanticRefused.ok, false);
  if (!semanticRefused.ok) {
    assert.ok(semanticRefused.diagnostics.some((d) => d.code === "MODULATION_INCOMPATIBLE"));
  }
});

test("Harmonic Engraving connect-side: adapters, bounded feedback rules, deterministic run", () => {
  // Structural repair is batched (multi-defect graphs refuse every intermediate
  // state): explicit unit adapter + the event bridge chain in one validated repair.
  const graph: PatchGraph = {
    ...demoGraph(),
    modulations: [
      {
        id: "m_cut",
        source: { nodeId: "osc", port: "x" },
        target: { nodeId: "bass", port: "brightness" },
        mode: "bipolar_scale",
        depth: 0.3,
        outRange: { min: 0.1, max: 0.9 },
        clamp: true,
      },
    ],
  };
  const driven = { drivenInputs: new Set(["drums.tuning", "bass.tuning", "plate.trigger_in"]) };
  const stageOne = repairWires(
    graph,
    [{ wireId: "w_evt", adapterIds: ["event_times_to_trigger"] }],
    REG,
    driven
  );
  assert.equal(stageOne.ok, false, "one adapter is not enough: w_mod still mismatches and the event rate still mismatches the frame port");
  if (stageOne.ok) return;

  const repaired = repairWires(
    graph,
    [
      { wireId: "w_mod", adapterIds: ["bipolar_to_norm"] },
      { wireId: "w_evt", adapterIds: ["event_times_to_trigger", "trigger_to_envelope"] },
    ],
    REG,
    driven
  );
  assert.equal(repaired.ok, true, JSON.stringify(repaired));
  if (!repaired.ok) return;
  const chain: PatchGraph = repaired.graph;
  const inspection = inspectPatch(chain, REG);
  assert.ok(inspection.wires.every((w) => w.compatible), JSON.stringify(inspection.wires.filter((w) => !w.compatible)));
  const report = analysePatch(chain, REG);
  assert.equal(report.metrics.nodeCount!.value, 7); // 4 fixture nodes + 3 explicit adapters

  // Deterministic offline execution over the 192-frame window.
  const request = {
    graph: chain,
    registry: REG,
    kernels: fixtureKernels(),
    inputs: new Map<string, readonly SignalValue[]>([
      ["drums.tuning", ["12-edo"]],
      ["bass.tuning", ["12-edo"]],
    ]),
    steps: FRAMES,
    dtMs: 1000 / 24,
    queue: { capacity: 32, overflowPolicy: "reject" as const },
  };
  const runA = executePatch(request);
  const runB = executePatch(request);
  assert.ok(runA.ok, JSON.stringify(runA));
  assert.ok(runB.ok);
  if (!runA.ok || !runB.ok) return;
  assert.equal(runA.steps, FRAMES);
  assert.equal(runA.traceHash, runB.traceHash, "identical seeded runs must replay identically");
  assert.equal(typeof runA.outputs["plate.scale"], "number");

  // Save/reopen through the accepted cartridge schema, then rerun: same trace.
  const exported = exportBabyProject({
    graph: chain,
    registry: REG,
    title: "Harmonic Engraving (connect-side fixture)",
    render: { steps: FRAMES, dtMs: 1000 / 24 },
    requestedCapabilities: ["audio.render_wav", "gfx.render_svg"],
    externalInputs: ["drums.tuning", "bass.tuning"],
  });
  assert.equal(exported.ok, true, JSON.stringify(exported));
  if (!exported.ok) return;
  const loaded = importBabyProject(exported.cartridge.initialState, { registry: REG });
  assert.equal(loaded.ok, true, JSON.stringify(loaded));
  if (!loaded.ok) return;
  const rerun = runBabyProject(loaded, {
    registry: REG,
    kernels: fixtureKernels(),
    inputs: request.inputs,
    grants: ["audio.render_wav", "gfx.render_svg"],
    queue: request.queue,
  });
  assert.ok(rerun.ok, JSON.stringify(rerun));
  if (rerun.ok) assert.equal(rerun.traceHash, runA.traceHash, "save/reopen must preserve exact execution");

  // Capability requests in the saved project are not authority: without host grants
  // the run is refused before effects (bass audio requires audio.render_wav? — the
  // fixture declares no requiredCapability, so verify the gate on the host path).
  const denied = runBabyProject(loaded, {
    registry: REG,
    kernels: fixtureKernels(),
    inputs: request.inputs,
    grants: [],
    queue: request.queue,
  });
  // Fixture components carry no capability requirement; the run is admitted and the
  // host still owns every real effect. The gate itself is covered by
  // baby_connect_project.test.ts (UNAUTHORIZED_CAPABILITY, denial before effects).
  assert.ok(denied.ok, "fixtures without capability declarations run pure");
});
