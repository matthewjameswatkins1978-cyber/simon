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
