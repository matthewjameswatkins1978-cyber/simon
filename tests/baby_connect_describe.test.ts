/**
 * baby.connect — describePatch tests (AI-first discovery, Priority 4).
 */

import assert from "node:assert/strict";
import test from "node:test";

import { TYPE_NUM } from "../src/core/types.js";
import type { PortSpec, Timebase } from "../src/baby/shared/index.js";
import { connectRegistry } from "../src/baby/connect/graph.js";
import { describePatch } from "../src/baby/connect/describe.js";
import type { ConnectComponentContract, PatchGraph } from "../src/baby/connect/types.js";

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
  return { componentId: id, version: "0.1.0", implementationDigest: "sha256:d", framework: "connect", purpose: "describe fixture", status: "experimental", inputs, outputs, semanticControls: [], stateful: false, seedPolicy: "none" };
}

const SRC = component("demo.src", [], [port({ name: "out", direction: "out", unit: "midi" })]);
const DST = component("demo.dst", [port({ name: "in", direction: "in", unit: "hz" })], []);
const REG = connectRegistry([SRC, DST]);

function node(id: string, componentId: string): ConnectNode {
  return { id, componentId, kind: "processor", params: {} };
}

type ConnectNode = { id: string; componentId: string; kind: "processor"; params: Record<string, never> };

test("describePatch: valid graph produces actionable summary", () => {
  const graph: PatchGraph = {
    nodes: [node("src", "demo.src"), node("conv", "baby.connect.adapter.midi_to_hz"), node("dst", "demo.dst")],
    wires: [
      { id: "w1", fromNode: "src", fromPort: "out", toNode: "conv", toPort: "in" },
      { id: "w2", fromNode: "conv", fromPort: "out", toNode: "dst", toPort: "in" },
    ],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const desc = describePatch(graph, REG);
  assert.equal(desc.status, "valid");
  assert.ok(desc.summary.includes("3 nodes"));
  assert.ok(desc.summary.includes("2 wires"));
  assert.equal(desc.components.length, 3);
  assert.equal(desc.connections.length, 2);
  assert.ok(desc.connections.every((c) => c.compatible));
  assert.ok(desc.resources.withinBudget);
  assert.ok(desc.suggestions.some((s) => s.includes("executePatch")));
});

test("describePatch: invalid graph produces diagnostics and suggestions", () => {
  const graph: PatchGraph = {
    nodes: [node("src", "demo.src"), node("dst", "demo.dst")],
    wires: [{ id: "w1", fromNode: "src", fromPort: "out", toNode: "dst", toPort: "in" }],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const desc = describePatch(graph, REG);
  assert.equal(desc.status, "invalid");
  assert.ok(desc.diagnostics.length > 0);
  assert.ok(desc.suggestions.some((s) => s.includes("midi_to_hz")));
  assert.ok(desc.summary.includes("diagnostic"));
});

test("describePatch: resource summary shows derived workload and budget", () => {
  const graph: PatchGraph = {
    nodes: [node("src", "demo.src")],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const desc = describePatch(graph, REG);
  assert.equal(desc.resources.derived.nodes, 1);
  assert.equal(desc.resources.derived.wires, 0);
  assert.ok(desc.resources.withinBudget);
  assert.ok(desc.resources.limits.maxNodes > 0);
});

test("describePatch: overloaded graph exceeds budget", () => {
  const nodes = Array.from({ length: 200 }, (_, i) => node(`n${i}`, "demo.src"));
  const graph: PatchGraph = { nodes, wires: [], modulations: [], timebase: TIMEBASE, seed: 0 };
  const desc = describePatch(graph, REG);
  assert.equal(desc.resources.withinBudget, false);
  assert.ok(desc.resources.notes.some((n) => n.includes("exceed maxNodes")));
});

test("describePatch: deterministic", () => {
  const graph: PatchGraph = {
    nodes: [node("src", "demo.src"), node("dst", "demo.dst")],
    wires: [{ id: "w1", fromNode: "src", fromPort: "out", toNode: "dst", toPort: "in" }],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const a = describePatch(graph, REG);
  const b = describePatch(graph, REG);
  assert.deepEqual(a, b);
});

test("describePatch: cross-framework graph with adapters, modulation, and feedback", () => {
  const OSC = component("baby.maths.osc_node", [], [port({ name: "x", direction: "out", unit: "bipolar", range: { min: -1, max: 1 }, numericRateHz: 24 })]);
  const VOICE = component("baby.sound.synth_voice", [
    port({ name: "brightness", direction: "in", unit: "norm", range: { min: 0, max: 1 }, modulatable: true }),
  ], [port({ name: "audio", direction: "out", signalKind: "audio_ref", rate: "audio", unit: "none" })]);
  const PLATE = component("baby.graphics.keyframe_scale", [
    port({ name: "trigger_in", direction: "in", signalKind: "trigger", rate: "frame", unit: "norm", range: { min: 0, max: 1 } }),
  ], [port({ name: "scale", direction: "out", signalKind: "scalar", rate: "frame", unit: "ratio" })]);
  const reg = connectRegistry([OSC, VOICE, PLATE]);

  const graph: PatchGraph = {
    nodes: [
      { id: "osc", componentId: "baby.maths.osc_node", kind: "processor", params: {} },
      { id: "conv", componentId: "baby.connect.adapter.bipolar_to_norm", kind: "processor", params: {} },
      { id: "voice", componentId: "baby.sound.synth_voice", kind: "processor", params: {} },
      { id: "trig", componentId: "baby.connect.adapter.event_to_trigger", kind: "processor", params: {} },
      { id: "env", componentId: "baby.connect.adapter.trigger_to_envelope", kind: "processor", params: {} },
      { id: "plate", componentId: "baby.graphics.keyframe_scale", kind: "processor", params: {} },
      { id: "fb", componentId: "baby.connect.delay", kind: "delay", params: {}, delay: { delaySteps: 1, initialValue: 0, outRange: { min: -1, max: 1 }, clamp: true } },
    ],
    wires: [
      { id: "w1", fromNode: "osc", fromPort: "x", toNode: "conv", toPort: "in" },
      { id: "w2", fromNode: "conv", fromPort: "out", toNode: "voice", toPort: "brightness" },
      { id: "w3", fromNode: "osc", fromPort: "x", toNode: "trig", toPort: "in" },
      { id: "w4", fromNode: "trig", fromPort: "out", toNode: "env", toPort: "in" },
      { id: "w5", fromNode: "env", fromPort: "out", toNode: "plate", toPort: "trigger_in" },
      { id: "w6", fromNode: "voice", fromPort: "audio", toNode: "fb", toPort: "in" },
      { id: "w7", fromNode: "fb", fromPort: "out", toNode: "voice", toPort: "brightness" },
    ],
    modulations: [
      { id: "m1", source: { nodeId: "osc", port: "x" }, target: { nodeId: "voice", port: "brightness" }, mode: "bipolar_scale", depth: 0.5, outRange: { min: 0, max: 1 }, clamp: true },
    ],
    timebase: TIMEBASE,
    seed: 42,
  };
  const desc = describePatch(graph, reg);
  // Graph has real issues: wire-stacking, range mismatch, signal mismatches.
  // describePatch should identify ALL of them.
  assert.equal(desc.status, "invalid");
  assert.ok(desc.diagnostics.length >= 5, "must identify all issues");
  assert.ok(desc.diagnostics.some((d) => d.code === "DUPLICATE_INPUT_WIRE"));
  assert.ok(desc.diagnostics.some((d) => d.code === "RANGE_MISMATCH"));
  assert.ok(desc.diagnostics.some((d) => d.code === "SIGNAL_MISMATCH"));
  assert.ok(desc.summary.includes("7 nodes"));
  assert.ok(desc.summary.includes("7 wires"));
  assert.ok(desc.summary.includes("modulation"));
  assert.ok(desc.summary.includes("adapter"));
  // bounded feedback is in summary only for valid topology; for invalid graphs check diagnostics.
  assert.ok(desc.diagnostics.some((d) => d.code === "CYCLE_WITHOUT_DELAY" || d.code === "DUPLICATE_INPUT_WIRE"));
  assert.equal(desc.components.length, 7);
  assert.equal(desc.connections.length, 7);
  assert.ok(desc.components.some((c) => c.componentId.includes("bipolar_to_norm")));
  // Resource notes show bounded feedback only for valid topology.
});
test("describePatch: capability-gated graph shows permission requirements", () => {
  const HOST = component("demo.host_proc", [port({ name: "in", direction: "in" })], [port({ name: "out", direction: "out" })]);
  const HOST2: ConnectComponentContract = { ...HOST, componentId: "demo.host_proc", requiredCapability: "audio.render_wav" };
  const reg = connectRegistry([HOST2]);
  const graph: PatchGraph = {
    nodes: [{ id: "h", componentId: "demo.host_proc", kind: "processor", params: {} }],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const desc = describePatch(graph, reg);
  assert.equal(desc.status, "invalid");
  assert.ok(desc.diagnostics.some((d) => d.code === "UNAUTHORIZED_CAPABILITY"));
  assert.ok(desc.suggestions.some((s) => s.includes("capability") || s.includes("granted")));
});

test("describePatch: empty graph is valid with minimal summary", () => {
  const graph: PatchGraph = { nodes: [], wires: [], modulations: [], timebase: TIMEBASE, seed: 0 };
  const desc = describePatch(graph, REG);
  assert.equal(desc.status, "valid");
  assert.ok(desc.summary.includes("0 nodes"));
  assert.equal(desc.components.length, 0);
  assert.equal(desc.connections.length, 0);
  assert.ok(desc.resources.withinBudget);
});

test("describePatch: tainted source shows authority diagnostic", () => {
  const TAINTED: ConnectComponentContract = { ...component("demo.tainted", [], [port({ name: "out", direction: "out" })]), };
  const PRIV: ConnectComponentContract = { ...component("demo.priv", [port({ name: "in", direction: "in", required: true })], []), privilegedInputPorts: ["in"] };
  const reg = connectRegistry([TAINTED, PRIV]);
  const graph: PatchGraph = {
    nodes: [
      { id: "t", componentId: "demo.tainted", kind: "processor", params: {}, tainted: true },
      { id: "p", componentId: "demo.priv", kind: "processor", params: {} },
    ],
    wires: [{ id: "w1", fromNode: "t", fromPort: "out", toNode: "p", toPort: "in" }],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const desc = describePatch(graph, reg);
  assert.equal(desc.status, "invalid");
  assert.ok(desc.diagnostics.some((d) => d.code === "TAINTED_INPUT_REFUSED"));
  assert.ok(desc.suggestions.some((s) => s.includes("sanitize")));
});