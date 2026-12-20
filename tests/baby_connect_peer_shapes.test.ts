/**
 * baby.connect — peer execution-shape probe
 * (SIMON-BABY-CONNECT-001: cross-review of maths/graphics execution contracts).
 *
 * SHA-pinned real peer data shapes used as fixtures (no peer code imported):
 *   - baby.maths `ControlSignal` { kind: "baby.maths.control", unit: "normalized",
 *     gain, dt, samples[] } — origin/baby/maths-001 @ 828360eaeceef64853fe62e84eed0d02f9bc5707
 *     (src/baby/maths/motion.ts). NOTE: docs/baby/ARCHITECTURE.md Example 2 shows the
 *     osc output as *bipolar* [-1,1]; the real API says *normalized* + gain. Both are
 *     probed below so the integration decision is evidence-based.
 *   - baby.graphics `gfx.keyframe_value` key records { frame, value, ease } over
 *     24 fps tracks — origin/baby/graphics-001 @ a57eb06f63eba76afae095203665f2f81d458056
 *     (src/baby/graphics/animation.ts). Frame domain is what my window framing must match.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { makeRat } from "../src/core/rational.js";
import { TYPE_NUM } from "../src/core/types.js";
import type { PortSpec, Timebase } from "../src/baby/shared/index.js";
import { connectRegistry, createPatchGraph, insertAdapter, validatePatchGraph } from "../src/baby/connect/graph.js";
import { frameCountForWindow, secondsToFrames } from "../src/baby/connect/time.js";
import type { ConnectComponentContract, PatchGraph } from "../src/baby/connect/types.js";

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
    implementationDigest: "sha256:peerprobe",
    framework: "connect",
    purpose: "peer shape probe fixture",
    status: "experimental",
    inputs,
    outputs,
    semanticControls: [],
    stateful: false,
    seedPolicy: "none",
  };
}

// Sound brightness socket (parity-verified at 2477a35).
const VOICE = component(
  "baby.sound.synth_voice",
  [port({ name: "brightness", direction: "in", unit: "norm", range: { min: 0, max: 1 }, modulatable: true })],
  [port({ name: "audio", direction: "out" })],
);

// Maths control source, two candidate declarations (the open integration question).
const MATHS_NORMALIZED = component(
  "baby.maths.osc_node@normalized",
  [],
  [port({ name: "x", direction: "out", unit: "norm", range: { min: 0, max: 1 }, numericRateHz: 24 })]
);
const MATHS_BIPOLAR = component(
  "baby.maths.osc_node@bipolar",
  [],
  [port({ name: "x", direction: "out", unit: "bipolar", range: { min: -1, max: 1 }, numericRateHz: 24 })]
);
// The real ControlSignal allows gain > 1; then the samples exceed [0,1].
const MATHS_GAINED = component(
  "baby.maths.osc_node@normalized-gain-2",
  [],
  [port({ name: "x", direction: "out", unit: "norm", range: { min: 0, max: 1 }, numericRateHz: 24 })]
);

function wire2(src: ConnectComponentContract, dst: ConnectComponentContract): PatchGraph {
  return {
    nodes: [
      { id: "src", componentId: src.componentId, kind: "processor", params: {} },
      { id: "dst", componentId: dst.componentId, kind: "processor", params: {} },
    ],
    wires: [{ id: "w1", fromNode: "src", fromPort: "x", toNode: "dst", toPort: "brightness" }],
    modulations: [],
    timebase: TIMEBASE,
    seed: 1,
  };
}

test("peer shape probe: normalized maths control connects to sound brightness directly", () => {
  const reg = connectRegistry([VOICE, MATHS_NORMALIZED, MATHS_BIPOLAR, MATHS_GAINED]);
  const direct = validatePatchGraph(wire2(MATHS_NORMALIZED, VOICE), reg);
  assert.equal(direct.ok, true, "unit 'normalized' as norm [0,1] needs no adapter");
});

test("peer shape probe: bipolar maths control needs the explicit unit adapter", () => {
  const reg = connectRegistry([VOICE, MATHS_NORMALIZED, MATHS_BIPOLAR, MATHS_GAINED]);
  const bare = validatePatchGraph(wire2(MATHS_BIPOLAR, VOICE), reg);
  assert.equal(bare.ok, false);
  if (!bare.ok) {
    const unit = bare.diagnostics.find((d) => d.code === "UNIT_MISMATCH")!;
    assert.ok(unit);
    assert.deepEqual(unit.suggestedAdapters, ["bipolar_to_norm"]);
  }
  const repaired = insertAdapter(wire2(MATHS_BIPOLAR, VOICE), { wireId: "w1", adapterId: "bipolar_to_norm" }, reg);
  assert.equal(repaired.ok, true, JSON.stringify(repaired));
});

test("peer shape probe: ControlSignal gain must be reflected in declared ranges", () => {
  // The real maths ControlSignal scales samples by `gain`; a gain of 2 yields values
  // in [0,2] against a declared [0,1] port. The contract must declare the true range
  // (or clamp), otherwise downstream range admission is unsound.
  const reg = connectRegistry([VOICE, MATHS_NORMALIZED, MATHS_BIPOLAR, MATHS_GAINED]);
  const samples = [0.25, 1.0, 1.75]; // scaled by gain 2 -> [0.5, 2.0, 3.5]
  const scaled = samples.map((s) => s * 2);
  assert.ok(scaled.some((v) => v > 1), "gain > 1 leaves the declared [0,1] range");

  const unsound = validatePatchGraph(wire2(MATHS_GAINED, VOICE), reg);
  // The wire itself is structurally fine (same declared range); the probe records the
  // runtime hazard: declared [0,1] + gain 2 is a contract lie. Range honesty is a
  // contract requirement for maths' real osc_node declaration (reported on issue #4).
  assert.equal(unsound.ok, true, "declared ranges match; runtime gain is the contract obligation");

  // With a truthful range declaration the validator's containment rule would refuse:
  const truthfullyGained = component(
    "baby.maths.osc_node@normalized-gain-2-declared",
    [],
    [port({ name: "x", direction: "out", unit: "norm", range: { min: 0, max: 2 }, numericRateHz: 24 })]
  );
  const regTruth = connectRegistry([VOICE, truthfullyGained]);
  const refused = validatePatchGraph(wire2(truthfullyGained, VOICE), regTruth);
  assert.equal(refused.ok, false);
  if (!refused.ok) {
    const range = refused.diagnostics.find((d) => d.code === "RANGE_MISMATCH")!;
    assert.ok(range, "source range [0,2] must exceed unclamped destination [0,1]");
    assert.deepEqual(range.suggestedAdapters, ["range_map_clamp"]);
  }
});

test("peer shape probe: graphics keyframe frame domain matches the shared window framing", () => {
  // gfx.keyframe_value keys use integer frames on 24 fps tracks; the demo window is
  // [0, 8) s -> frames [0..191]. Both peers must share this half-open domain.
  const frames = frameCountForWindow(makeRat(8, 1), TIMEBASE);
  assert.equal(frames, 192);
  const keyFrames = Array.from({ length: 6 }, (_, i) => i * 32); // demo key track inside [0, 192)
  for (const f of keyFrames) {
    assert.ok(f >= 0 && f < frames, `keyframe ${f} lies inside [0, ${frames})`);
    assert.equal(secondsToFrames(makeRat(f, TIMEBASE.fps), TIMEBASE), f);
  }
  // 8 s at 48 kHz is 384,000 audio frames (demo spec §8).
  assert.equal(8 * TIMEBASE.sampleRate, 384_000);
});
