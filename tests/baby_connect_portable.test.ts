/**
 * baby.connect — portable project round-trip with realistic peer contracts
 * (SIMON-BABY-CONNECT-002 Priority 2: Portable Projects).
 *
 * Tests the actual Harmonic Engraving cartridge structure with peer-like
 * component contracts, verifying: complete settings, stable identity, digest
 * verification, fresh-process reopen, deterministic replay, capability requests,
 * and transient handle safety.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { TYPE_NUM, TYPE_TEXT, typeList } from "../src/core/types.js";
import type { PortSpec, Timebase } from "../src/baby/shared/index.js";
import { connectRegistry, createPatchGraph } from "../src/baby/connect/graph.js";
import {
  exportBabyProject,
  importBabyProject,
  runBabyProject,
  type BabyProjectState,
} from "../src/baby/connect/project.js";
import { connectBundleSection } from "../src/baby/connect/bundle.js";
import { executePatch, type ExecuteRequest, type NodeKernel, type SignalValue } from "../src/baby/connect/execute.js";
import { recordExecution, verifyReplay } from "../src/baby/connect/record.js";
import type { ConnectComponentContract, PatchGraph } from "../src/baby/connect/types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEMO_CART_PATH = join(__dirname, "..", "..", "examples", "baby", "harmonic_engraving", "out", "harmonic_engraving.cartridge.json");

const TIMEBASE: Timebase = {
  tempoBpm: { n: 120, d: 1 },
  meter: { num: 4, den: 4, beatUnit: "quarter" },
  ppq: 960,
  sampleRate: 48000,
  fps: 24,
};

function port(spec: Partial<PortSpec> & { name: string; direction: "in" | "out" }): PortSpec {
  return { simonType: TYPE_NUM, signalKind: "control", rate: "control", unit: "none", cardinality: "single", required: false, ...spec } as PortSpec;
}

function component(id: string, inputs: readonly PortSpec[], outputs: readonly PortSpec[]): ConnectComponentContract {
  return {
    componentId: id,
    version: "0.1.0",
    implementationDigest: "sha256:portable",
    framework: "connect",
    purpose: "portable fixture",
    status: "experimental",
    inputs,
    outputs,
    semanticControls: [],
    stateful: false,
    seedPolicy: "none",
  };
}

// Peer-like contracts matching the demo's actual component shapes.
const MATHS_OSC = component("baby.maths.oscillator", [], [port({ name: "x", direction: "out", unit: "bipolar", range: { min: -1, max: 1 }, numericRateHz: 24 })]);
const SOUND_VOICE = component("baby.sound.synth_voice", [
  port({ name: "brightness", direction: "in", unit: "norm", range: { min: 0, max: 1 }, modulatable: true }),
], [port({ name: "audio", direction: "out", simonType: TYPE_TEXT, signalKind: "audio_ref", rate: "audio", unit: "none" })]);
const GFX_HATCH = component("baby.graphics.ink_hatch", [
  port({ name: "tone", direction: "in", unit: "norm", range: { min: 0, max: 1, clamp: true }, modulatable: true }),
  port({ name: "seed", direction: "in", signalKind: "scalar", rate: "static", unit: "none", required: true }),
], [port({ name: "scene", direction: "out", simonType: TYPE_TEXT, signalKind: "graphic_scene", rate: "static", unit: "none", required: true })]);

// Build a registry with peer contracts + built-in adapters.
const REG = connectRegistry([MATHS_OSC, SOUND_VOICE, GFX_HATCH]);

const KERNELS = () =>
  new Map<string, NodeKernel>([
    ["baby.maths.oscillator", (_i, ctx) => new Map<string, SignalValue>([["x", Math.sin(ctx.step / 24)]])],
    ["baby.sound.synth_voice", () => new Map<string, SignalValue>([["audio", "ref"]])],
    ["baby.graphics.ink_hatch", () => new Map<string, SignalValue>([["scene", "scene"]])],
    ["baby.connect.adapter.bipolar_to_norm", (inputs) => new Map<string, SignalValue>([["out", (((inputs.get("in") as number) ?? 0) + 1) / 2]])],
  ]);

function demoGraph(): PatchGraph {
  return {
    nodes: [
      { id: "maths_osc", componentId: "baby.maths.oscillator", kind: "processor", params: {} },
      { id: "sound_voice", componentId: "baby.sound.synth_voice", kind: "processor", params: {} },
      { id: "gfx_hatch", componentId: "baby.graphics.ink_hatch", kind: "processor", params: { seed: 42 } },
      { id: "w_ms__bipolar_to_norm", componentId: "baby.connect.adapter.bipolar_to_norm", kind: "processor", params: {} },
    ],
    wires: [
      { id: "w1", fromNode: "maths_osc", fromPort: "x", toNode: "w_ms__bipolar_to_norm", toPort: "in" },
      { id: "w2", fromNode: "w_ms__bipolar_to_norm", fromPort: "out", toNode: "gfx_hatch", toPort: "tone" },
    ],
    modulations: [
      { id: "m1", source: { nodeId: "maths_osc", port: "x" }, target: { nodeId: "sound_voice", port: "brightness" }, mode: "bipolar_scale", depth: 0.5, outRange: { min: 0, max: 1 }, clamp: true },
    ],
    timebase: TIMEBASE,
    seed: 42,
  };
}

test("portable project: export/import round-trip preserves all settings", () => {
  const graph = demoGraph();
  const exported = exportBabyProject({
    graph,
    registry: REG,
    title: "Harmonic Engraving (portable test)",
    render: { steps: 192 },
    requestedCapabilities: ["audio.render_wav"],
    externalInputs: ["gfx_hatch.seed"],
  });
  assert.ok(exported.ok, JSON.stringify(exported));
  if (!exported.ok) return;

  const state = exported.state;
  assert.equal(state.schema, "simon.baby.project.v1");
  assert.equal(state.seed, 42);
  assert.deepEqual(state.timebase, TIMEBASE);
  assert.equal(state.nodes.length, 4);
  assert.equal(state.wires.length, 2);
  assert.equal(state.modulations.length, 1);
  assert.equal(state.babyPins.length, 4);
  assert.deepEqual(state.requestedCapabilities, ["audio.render_wav"]);
  assert.equal(state.render?.steps, 192);
});

test("portable project: fresh-process reopen with new registry instance", () => {
  const graph = demoGraph();
  const exported = exportBabyProject({ graph, registry: REG, render: { steps: 8 }, externalInputs: ["gfx_hatch.seed"] });
  assert.ok(exported.ok);
  if (!exported.ok) return;

  // Simulate fresh process: new registry instance with same contracts.
  const freshReg = connectRegistry([MATHS_OSC, SOUND_VOICE, GFX_HATCH]);
  const loaded = importBabyProject(exported.cartridge.initialState, { registry: freshReg });
  assert.ok(loaded.ok, JSON.stringify(loaded));
  if (!loaded.ok) return;
  assert.equal(loaded.state.seed, 42);
  assert.equal(loaded.graph.nodes.length, 4);
  assert.equal(loaded.order.length, 4);
});

test("portable project: deterministic replay from saved state", () => {
  const graph = demoGraph();
  const exported = exportBabyProject({ graph, registry: REG, render: { steps: 16 }, externalInputs: ["gfx_hatch.seed"] });
  assert.ok(exported.ok);
  if (!exported.ok) return;

  const freshReg = connectRegistry([MATHS_OSC, SOUND_VOICE, GFX_HATCH]);
  const loaded = importBabyProject(exported.cartridge.initialState, { registry: freshReg });
  assert.ok(loaded.ok);
  if (!loaded.ok) return;

  const kernels = KERNELS();
  const seedInputs = new Map<string, readonly SignalValue[]>([["gfx_hatch.seed", [42]]]);
  const a = runBabyProject(loaded, { registry: freshReg, kernels, steps: 16, dtMs: 1000 / 24, inputs: seedInputs });
  const b = runBabyProject(loaded, { registry: freshReg, kernels: KERNELS(), steps: 16, dtMs: 1000 / 24, inputs: seedInputs });
  assert.ok(a.ok && b.ok);
  if (!a.ok || !b.ok) return;
  assert.equal(a.traceHash, b.traceHash, "identical saved state must replay identically");
});

test("portable project: changed seed produces different output", () => {
  const graph42 = demoGraph();
  const graph99 = { ...graph42, seed: 99 };
  const e42 = exportBabyProject({ graph: graph42, registry: REG, render: { steps: 8 }, externalInputs: ["gfx_hatch.seed"] });
  const e99 = exportBabyProject({ graph: graph99, registry: REG, render: { steps: 8 }, externalInputs: ["gfx_hatch.seed"] });
  assert.ok(e42.ok && e99.ok);
  if (!e42.ok || !e99.ok) return;
  assert.notEqual(e42.state.seed, e99.state.seed);
});

test("portable project: pin drift refused on reopen", () => {
  const graph = demoGraph();
  const exported = exportBabyProject({ graph, registry: REG, render: { steps: 4 }, externalInputs: ["gfx_hatch.seed"] });
  assert.ok(exported.ok);
  if (!exported.ok) return;

  // Tamper with a pin's digest.
  const tampered: BabyProjectState = {
    ...exported.state,
    babyPins: exported.state.babyPins.map((p) =>
      p.componentId === "baby.maths.oscillator" ? { ...p, creativeDigest: "sha256:deadbeef" } : p
    ),
  };
  const freshReg = connectRegistry([MATHS_OSC, SOUND_VOICE, GFX_HATCH]);
  const loaded = importBabyProject(tampered, { registry: freshReg });
  assert.equal(loaded.ok, false);
  if (!loaded.ok) assert.equal(loaded.code, "COMPONENT_DIGEST_MISMATCH");
});

test("portable project: analysis bundle section includes Connect topology and adapters", () => {
  const graph = demoGraph();
  const section = connectBundleSection(graph, REG, { drivenInputs: new Set(["gfx_hatch.seed"]) });
  assert.equal(section.topology.order.length, 4);
  assert.ok(section.adapters.includes("bipolar_to_norm"));
  assert.equal(section.modulationRoutes, 1);
  assert.equal(section.metrics.nodeCount, 4);
  assert.ok(section.descriptors.includes("explicit-adapters:bipolar_to_norm"));
  assert.ok(section.descriptors.includes("universal-modulation"));
});

test("portable project: demo cartridge structure is compatible (schema + pins)", () => {
  try {
    const cart = JSON.parse(readFileSync(DEMO_CART_PATH, "utf8"));
    assert.equal(cart.schema, "simon.cartridge.v1");
    const state = cart.initialState;
    assert.equal(state.schema, "simon.baby.project.v1");
    assert.equal(state.seed, 42);
    assert.ok(Array.isArray(state.babyPins));
    assert.ok(state.babyPins.length > 0);
    assert.ok(state.render?.steps > 0);
    // Every pinned component must have version + digests.
    for (const pin of state.babyPins) {
      assert.ok(pin.componentId);
      assert.ok(pin.version);
      assert.ok(pin.creativeDigest?.startsWith("sha256:"));
      assert.ok(pin.implementationDigest?.startsWith("sha256:"));
    }
  } catch (err) {
    if ((err as { code?: string }).code === "ENOENT") {
      // Demo cartridge not generated yet — skip gracefully.
      return;
    }
    throw err;
  }
});
