/**
 * baby.connect — adapter and combiner kernel conformance
 * (SIMON-BABY-CONNECT-001: systematic "adapter behaviour" coverage).
 *
 * Every built-in adapter/combiner kernel is checked against its documented
 * conversion formula with an independent expectation. Also probes the
 * deterministic event ordering: queue insertion order must not affect results.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { makeRat } from "../src/core/rational.js";
import type { Timebase } from "../src/baby/shared/index.js";
import {
  builtinKernelFor,
  type KernelContext,
  type KernelState,
  type SignalValue,
} from "../src/baby/connect/execute.js";
import { BoundedEventQueue } from "../src/baby/connect/queue.js";

const TIMEBASE: Timebase = {
  tempoBpm: { n: 120, d: 1 },
  meter: { num: 4, den: 4, beatUnit: "quarter" },
  ppq: 960,
  sampleRate: 48000,
  fps: 24,
};

function makeCtx(step = 0, params: Record<string, number | string | boolean> = {}, history: SignalValue[] = []): KernelContext {
  const state: KernelState = {
    history,
    push(value: SignalValue) {
      history.unshift(value);
    },
  };
  return { step, timebase: TIMEBASE, params, state };
}

function run(
  adapterId: string,
  inputs: Record<string, SignalValue | undefined>,
  step = 0,
  params: Record<string, number | string | boolean> = {},
  history: SignalValue[] = []
): SignalValue {
  const kernel = builtinKernelFor(`baby.connect.adapter.${adapterId}`) ?? builtinKernelFor(`baby.connect.${adapterId}`);
  assert.ok(kernel, `no built-in kernel for '${adapterId}'`);
  const result = kernel(new Map(Object.entries(inputs)), makeCtx(step, params, history));
  return result.get("out")!;
}

function approx(actual: SignalValue, expected: number): void {
  assert.equal(typeof actual, "number");
  assert.ok(Math.abs((actual as number) - expected) < 1e-9, `expected ~${expected}, got ${String(actual)}`);
}

// ---------------------------------------------------------------------------
// Unit / pitch / time conversions (documented formulas)
// ---------------------------------------------------------------------------

test("adapter conformance: midi<->hz (A4=440)", () => {
  approx(run("midi_to_hz", { in: 69 }), 440);
  approx(run("midi_to_hz", { in: 81 }), 880);
  approx(run("midi_to_hz", { in: 57 }), 220);
  approx(run("hz_to_midi", { in: 440 }), 69);
  approx(run("hz_to_midi", { in: 880 }), 81);
  approx(run("hz_to_midi", { in: 220 }), 57);
  // Round-trip identity within float tolerance.
  approx(run("hz_to_midi", { in: run("midi_to_hz", { in: 63.5 }) }), 63.5);
});

test("adapter conformance: deg<->rad", () => {
  approx(run("deg_to_rad", { in: 180 }), Math.PI);
  approx(run("deg_to_rad", { in: 90 }), Math.PI / 2);
  approx(run("rad_to_deg", { in: Math.PI }), 180);
  approx(run("rad_to_deg", { in: run("deg_to_rad", { in: 37 }) }), 37);
});

test("adapter conformance: beat<->sec at the patch tempo (120 bpm)", () => {
  approx(run("beat_to_sec", { in: 2 }), 1);
  approx(run("beat_to_sec", { in: 1 }), 0.5);
  approx(run("sec_to_beat", { in: 1 }), 2);
  approx(run("sec_to_beat", { in: run("beat_to_sec", { in: 3.5 }) }), 3.5);
});

// ---------------------------------------------------------------------------
// Range / unit mapping
// ---------------------------------------------------------------------------

test("adapter conformance: bipolar_to_norm, range_map_clamp, wrap_list, identities", () => {
  approx(run("bipolar_to_norm", { in: -1 }), 0);
  approx(run("bipolar_to_norm", { in: 0 }), 0.5);
  approx(run("bipolar_to_norm", { in: 1 }), 1);

  const params = { inMin: 0, inMax: 10, outMin: 0, outMax: 100 };
  approx(run("range_map_clamp", { in: 5 }, 0, params), 50);
  approx(run("range_map_clamp", { in: 15 }, 0, params), 100, );
  approx(run("range_map_clamp", { in: -2 }, 0, params), 0);

  approx(run("scalar_to_control", { in: 0.25 }), 0.25);
  assert.deepEqual(run("wrap_list", { in: 5 }), [5]);
  assert.equal(run("sanitize_data", { in: "payload" }), "payload");
  assert.equal(run("resample_control", { in: 0.8 }, 0, { alpha: 1 }), 0.8);
});

// ---------------------------------------------------------------------------
// Rate adapters and stateful bridges
// ---------------------------------------------------------------------------

test("adapter conformance: sample_and_hold, linear_interp, quantize_to_frame", () => {
  const heldHistory: SignalValue[] = [];
  approx(run("sample_and_hold", { in: 0.7 }, 0, {}, heldHistory), 0.7);
  approx(run("sample_and_hold", { in: undefined }, 1, {}, heldHistory), 0.7);

  const interpHistory: SignalValue[] = [];
  // First sample passes through (no history), then lerp toward the target.
  approx(run("linear_interp", { in: 1 }, 0, { alpha: 0.5 }, interpHistory), 1);
  approx(run("linear_interp", { in: 0 }, 1, { alpha: 0.5 }, interpHistory), 0.5);

  const quantHistory: SignalValue[] = [];
  approx(run("quantize_to_frame", { in: 0.4 }, 0, { frameSteps: 2 }, quantHistory), 0.4);
  approx(run("quantize_to_frame", { in: 0.9 }, 1, { frameSteps: 2 }, quantHistory), 0.4);
  approx(run("quantize_to_frame", { in: 0.9 }, 2, { frameSteps: 2 }, quantHistory), 0.9);
});

test("adapter conformance: event bridges and envelopes", () => {
  const event = { time: makeRat(1, 4), kind: "event", value: 1, priority: 0 };
  assert.equal(run("event_to_trigger", { in: event }), 1);
  assert.equal(run("event_to_trigger", { in: undefined }), 0);

  // Beat timestamps at beatsPerStep 0.5 fire exactly once, in the right window.
  const times = [1, 3];
  assert.equal(run("event_times_to_trigger", { in: times }, 0, { beatsPerStep: 0.5 }), 0);
  assert.equal(run("event_times_to_trigger", { in: times }, 2, { beatsPerStep: 0.5 }), 1); // [1.0, 1.5)
  assert.equal(run("event_times_to_trigger", { in: times }, 6, { beatsPerStep: 0.5 }), 1); // [3.0, 3.5)
  assert.equal(run("event_times_to_trigger", { in: times }, 3, { beatsPerStep: 0.5 }), 0);

  // Bounded envelope: decay 0.5 per step after an impulse.
  const envHistory: SignalValue[] = [];
  approx(run("trigger_to_envelope", { in: 1 }, 0, { decay: 0.5 }, envHistory), 1);
  approx(run("trigger_to_envelope", { in: 0 }, 1, { decay: 0.5 }, envHistory), 0.5);
  approx(run("trigger_to_envelope", { in: 0 }, 2, { decay: 0.5 }, envHistory), 0.25);
});

// ---------------------------------------------------------------------------
// Combiners
// ---------------------------------------------------------------------------

test("combiner conformance: merge_events, mix_scalar, compose_scene", () => {
  const merge = builtinKernelFor("baby.connect.merge_events")!;
  const e = (t: [number, number], value: number, priority = 0) => ({
    time: makeRat(t[0], t[1]),
    kind: "event",
    value,
    priority,
  });
  const merged = merge(
    new Map<string, SignalValue | undefined>([
      ["a", e([1, 1], 1)],
      ["b", [e([1, 2], 2), e([1, 4], 4)]],
    ]),
    makeCtx()
  ).get("out") as readonly { value: number }[];
  assert.deepEqual(merged.map((m) => m.value), [4, 2, 1], "canonical (timeRat, priority) ordering");

  const mix = builtinKernelFor("baby.connect.mix_scalar")!;
  const mixed = mix(
    new Map<string, SignalValue | undefined>([
      ["a", 1],
      ["b", -1],
    ]),
    makeCtx(0, { gainA: 0.5, gainB: 0.5 })
  ).get("out");
  approx(mixed!, 0);
  const clamped = mix(
    new Map<string, SignalValue | undefined>([
      ["a", 1],
      ["b", 1],
    ]),
    makeCtx(0, { gainA: 1, gainB: 1 })
  ).get("out");
  approx(clamped!, 1);

  const compose = builtinKernelFor("baby.connect.compose_scene")!;
  const scene = compose(
    new Map<string, SignalValue | undefined>([
      ["under", { kind: "scene", background: "#fff", elements: [] }],
      ["over", { kind: "scene", background: "#000", elements: [] }],
    ]),
    makeCtx()
  ).get("out") as { kind: string; under: SignalValue; over: SignalValue };
  assert.equal(scene.kind, "scene_compose");
  assert.deepEqual(scene.under, { kind: "scene", background: "#fff", elements: [] });
});

// ---------------------------------------------------------------------------
// Deterministic scheduling: queue insertion order must not matter
// ---------------------------------------------------------------------------

test("event queue: insertion order cannot affect drain order (deterministic scheduling)", () => {
  const events = [
    { key: { time: makeRat(2, 1), priority: 0, sourceNodeId: "n", eventIndex: 0 }, payload: "t2" },
    { key: { time: makeRat(1, 1), priority: 5, sourceNodeId: "z", eventIndex: 1 }, payload: "t1p5" },
    { key: { time: makeRat(1, 1), priority: 1, sourceNodeId: "a", eventIndex: 0 }, payload: "t1p1" },
    { key: { time: makeRat(1, 1), priority: 1, sourceNodeId: "a", eventIndex: 2 }, payload: "t1p1b" },
    { key: { time: makeRat(3, 2), priority: 0, sourceNodeId: "m", eventIndex: 0 }, payload: "t1.5" },
  ];
  const expected = ["t1p1", "t1p1b", "t1p5", "t1.5", "t2"];

  const orders = [events, [...events].reverse(), [events[2]!, events[0]!, events[4]!, events[1]!, events[3]!]];
  for (const [i, order] of orders.entries()) {
    const queue = new BoundedEventQueue<string>({ capacity: 16 });
    for (const e of order) queue.push(e.key, e.payload);
    assert.deepEqual(queue.drain().map((e) => e.payload), expected, `insertion order ${i}`);
  }
});

test("adapter conformance: control_signal_to_control bridges Maths control-signal.v1", () => {
  const signal = {
    carrierHz: 0.5,
    control: [
      { t: 0, x: 0.8, envelope: 1 },
      { t: 1, x: -0.3, envelope: 0.5 },
      { t: 2, x: 0.6, envelope: 0.8 },
    ],
  };
  // Step 0: x=0.8 * env=1 * gain=1 = 0.8
  approx(run("control_signal_to_control", { in: signal }, 0), 0.8);
  // Step 1: x=-0.3 * env=0.5 * gain=1 = -0.15
  approx(run("control_signal_to_control", { in: signal }, 1), -0.15);
  // Step 2: x=0.6 * env=0.8 * gain=1 = 0.48
  approx(run("control_signal_to_control", { in: signal }, 2), 0.48);
  // With gain=2, output scales (clamped to [-1, 1]).
  approx(run("control_signal_to_control", { in: signal }, 0, { gain: 2 }), 1);
  // Out-of-range values are clamped.
  const hot = { carrierHz: 0.5, control: [{ t: 0, x: 5, envelope: 1 }] };
  approx(run("control_signal_to_control", { in: hot }, 0), 1);
  // Empty control array falls back to 0.
  approx(run("control_signal_to_control", { in: { carrierHz: 0, control: [] } }, 0), 0);
});