/**
 * baby.connect — analysis bundle helper tests (I01 support).
 */

import assert from "node:assert/strict";
import test from "node:test";

import { TYPE_NUM } from "../src/core/types.js";
import type { PortSpec, Timebase } from "../src/baby/shared/index.js";
import { connectRegistry } from "../src/baby/connect/graph.js";
import { connectBundleSection } from "../src/baby/connect/bundle.js";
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
  return { componentId: id, version: "0.1.0", implementationDigest: "sha256:bundle", framework: "connect", purpose: "bundle fixture", status: "experimental", inputs, outputs, semanticControls: [], stateful: false, seedPolicy: "none" };
}

const SRC = component("demo.src", [], [port({ name: "out", direction: "out", unit: "midi" })]);
const DST = component("demo.dst", [port({ name: "in", direction: "in", unit: "hz" })], []);
const REG = connectRegistry([SRC, DST]);

test("connectBundleSection produces topology, adapters, metrics, descriptors", () => {
  const graph: PatchGraph = {
    nodes: [
      { id: "src", componentId: "demo.src", kind: "processor", params: {} },
      { id: "conv", componentId: "baby.connect.adapter.midi_to_hz", kind: "processor", params: {} },
      { id: "dst", componentId: "demo.dst", kind: "processor", params: {} },
    ],
    wires: [
      { id: "w1", fromNode: "src", fromPort: "out", toNode: "conv", toPort: "in" },
      { id: "w2", fromNode: "conv", fromPort: "out", toNode: "dst", toPort: "in" },
    ],
    modulations: [],
    timebase: TIMEBASE,
    seed: 42,
  };
  const section = connectBundleSection(graph, REG);
  assert.equal(section.topology.order.length, 3);
  assert.deepEqual(section.adapters, ["midi_to_hz"]);
  assert.equal(section.modulationRoutes, 0);
  assert.equal(section.metrics.nodeCount, 3);
  assert.equal(section.metrics.wireCount, 2);
  assert.ok(section.descriptors.includes("explicit-adapters:midi_to_hz"));
  assert.ok(section.uncertainty.length >= 3);
});

test("connectBundleSection is deterministic", () => {
  const graph: PatchGraph = {
    nodes: [{ id: "a", componentId: "demo.src", kind: "processor", params: {} }],
    wires: [],
    modulations: [],
    timebase: TIMEBASE,
    seed: 0,
  };
  const a = connectBundleSection(graph, REG);
  const b = connectBundleSection(graph, REG);
  assert.deepEqual(a, b);
});
