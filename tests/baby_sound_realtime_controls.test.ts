import assert from "node:assert/strict";
import test from "node:test";

import { createRealtimeEngine } from "../src/host/baby-sound-realtime-engine.js";
import {
  REALTIME_CONTROL_CAPABILITIES,
  REALTIME_CONTROL_CAPABILITY_NAMES,
  REALTIME_CONTROL_MANIFEST,
  createRealtimeCapabilityExecutors,
  createRealtimeControlHost,
} from "../src/host/baby-sound-realtime-controls.js";

function makeEngine() {
  return createRealtimeEngine({
    sampleRate: 16_000, maxBlockFrames: 128, maxVoices: 4, patchId: "house_synth",
    sampleAssets: { keys: { samples: new Float32Array(256).fill(0.1), sampleRate: 16_000, rootNote: 60 } },
    effects: {
      inserts: [{ type: "svf", id: "ins" }],
      sends: { hall: { chain: [{ type: "reverb", id: "rev" }] } },
      master: [{ type: "dynamics", id: "dyn" }, { type: "tape", id: "tape" }],
    },
  });
}

test("realtime controls: machine-readable discovery covers master, instrument, synth slots, granular, effects and status", () => {
  const engine = makeEngine();
  const controls = engine.listControls();
  assert.ok(controls.length > 80, `control count ${controls.length}`);
  const paths = new Set(controls.map((c) => c.path));
  for (const p of [
    "master.gain", "master.mute", "engine.sustain", "engine.expression", "engine.modulation", "engine.pitchBend",
    "engine.pitchBendRange", "engine.tuningCents", "instrument.patch", "instrument.gain", "instrument.pan",
    "instrument.tuningCents", "instrument.brightness", "instrument.attackMs", "instrument.decayMs",
    "instrument.sustainLevel", "instrument.releaseMs", "instrument.filterCutoffHz", "instrument.filterResonance",
    "instrument.filterDrive", "instrument.filterMode", "instrument.drawbar0", "instrument.drawbar8",
    "instrument.sampleAsset", "synth.slot0.enabled", "synth.slot0.level", "synth.slot0.timbre", "synth.slot0.morph",
    "synth.slot0.detuneCents", "synth.slot0.phaseOffset", "synth.slot0.phaseOffsetRight", "synth.slot0.fmIndex",
    "synth.slot2.path", "granular.enabled", "granular.freeze", "granular.position", "granular.sizeMs",
    "granular.density", "granular.pitchSemitones", "granular.mix", "engine.fxPatch",
    "fx.insert.0.svf.freqHz", "fx.insert.0.svf.mode", "fx.insert.0.svf.mix", "fx.insert.0.svf.bypass",
    "fx.send.hall.0.reverb.decay", "fx.send.hall.0.reverb.mix", "fx.master.0.dynamics.threshold",
    "fx.master.1.tape.drive", "status.sampleRate", "status.activeVoices",
  ]) {
    assert.ok(paths.has(p), `missing control ${p}`);
  }
  for (const c of controls) {
    assert.ok(c.path.length > 0 && c.group.length > 0 && c.label.length > 0);
    assert.ok(["continuous", "integer", "boolean", "enum"].includes(c.kind));
    assert.ok(c.unit.length > 0);
    if (c.kind === "continuous" || c.kind === "integer") {
      assert.equal(typeof c.value, "number");
      assert.equal(typeof c.smoothingMs, "number");
      if (!c.readOnly) {
        assert.equal(typeof c.min, "number", `${c.path} min`);
        assert.equal(typeof c.max, "number", `${c.path} max`);
        assert.ok(c.max! >= c.min!);
        const numVal = Number(c.value);
        assert.ok(numVal >= c.min! && numVal <= c.max!, `${c.path} value ${c.value} in [${c.min},${c.max}]`);
      }
    }
    if (c.kind === "boolean") assert.equal(typeof c.value, "boolean");
    if (c.kind === "enum") {
      assert.equal(typeof c.value, "string");
      if (c.options) assert.ok(c.options.includes(String(c.value)), `${c.path} value in options`);
    }
  }
  const desc = engine.describeControl("fx.insert.0.svf.freqHz");
  assert.equal(desc.kind, "continuous");
  assert.equal(desc.unit, "Hz");
  assert.equal(desc.min, 20);
  assert.ok(desc.description.includes("State-variable") || desc.description.includes("filter"));
});

test("realtime controls: inspect, clamp, validate, read-only and unknown paths", () => {
  const engine = makeEngine();
  assert.equal(engine.getControl("master.gain"), 1);
  const set = engine.setControl("master.gain", 1.5);
  assert.equal(set.ok, true);
  assert.equal(set.before, 1);
  assert.equal(set.after, 1.5);
  assert.equal(set.clamped, false);
  const clamped = engine.setControl("master.gain", 99);
  assert.equal(clamped.after, 2);
  assert.equal(clamped.clamped, true);
  assert.equal(engine.getControl("master.gain"), 2);
  assert.throws(() => engine.setControl("master.gain", Number.NaN), /finite|value/);
  assert.throws(() => engine.setControl("nope.control", 1), /unknown control/);
  assert.throws(() => engine.getControl("nope.control"), /unknown control/);
  assert.throws(() => engine.setControl("status.sampleRate", 1), /read-only/);
  assert.equal(engine.getControl("status.sampleRate"), 16_000);
  // boolean coercion and enum validation
  assert.equal(engine.setControl("master.mute", true).after, true);
  assert.equal(engine.getControl("master.mute"), true);
  assert.throws(() => engine.setControl("master.mute", "maybe"), /boolean/);
  assert.equal(engine.setControl("instrument.patch", "fm_synth").after, "fm_synth");
  assert.throws(() => engine.setControl("instrument.patch", "not_a_patch"), /expects one of/);
  assert.equal(engine.getControl("instrument.patch"), "fm_synth");
  // integer rounding & enum path
  assert.equal(engine.setControl("instrument.filterMode", 2.6).after, 3);
  assert.equal(engine.getControl("instrument.filterMode"), 3);
  assert.equal(engine.setControl("synth.slot0.path", "aux").after, "aux");
  assert.throws(() => engine.setControl("synth.slot0.path", "sideways"), /expects one of main, aux, both|main, aux or both/);
});

test("realtime controls: every writable numeric/boolean/enum control can be set safely at boundaries", () => {
  const engine = makeEngine();
  for (const c of engine.listControls()) {
    if (c.readOnly) continue;
    if (c.kind === "continuous" || c.kind === "integer") {
      const lo = engine.setControl(c.path, c.min!);
      assert.ok(lo.ok);
      assert.ok(Number(lo.after) >= c.min! && Number(lo.after) <= c.max!);
      const hi = engine.setControl(c.path, c.max!);
      assert.ok(hi.ok);
      assert.ok(Number(hi.after) >= c.min! && Number(hi.after) <= c.max!);
      const mid = engine.setControl(c.path, (c.min! + c.max!) / 2);
      assert.ok(mid.ok);
    } else if (c.kind === "boolean") {
      assert.equal(engine.setControl(c.path, true).after, true);
      assert.equal(engine.setControl(c.path, false).after, false);
    } else {
      for (const option of c.options ?? []) {
        const r = engine.setControl(c.path, option);
        assert.equal(r.after, option);
      }
    }
  }
  // after mutating all controls, process stays finite
  engine.enqueueEvent({ kind: "noteOn", seq: 1, channel: 0, key: 60, value: 100, onsetSample: 0, sourceId: "c" });
  const l = new Float32Array(512), r = new Float32Array(512);
  for (let pos = 0; pos < 512; pos += 128) engine.process(l.subarray(pos, pos + 128), r.subarray(pos, pos + 128), 128);
  assert.ok(l.every((x) => Number.isFinite(x)) && r.every((x) => Number.isFinite(x)));
});

test("realtime controls: AI workflow discover -> inspect -> change -> verify audio effect (same contract as human)", () => {
  const engine = makeEngine();
  const controls = engine.listControls();
  const cutoff = controls.find((c) => c.path === "instrument.filterCutoffHz")!;
  assert.ok(cutoff);
  const before = engine.getControl("instrument.filterCutoffHz");
  const res = engine.setControl(cutoff.path, 400);
  assert.equal(res.before, before);
  assert.equal(res.after, 400);
  // audio renders with same control contract
  engine.enqueueEvent({ kind: "noteOn", seq: 1, channel: 0, key: 60, value: 110, onsetSample: 0, sourceId: "c" });
  const l = new Float32Array(2048), r = new Float32Array(2048);
  for (let pos = 0; pos < 2048; pos += 128) engine.process(l.subarray(pos, pos + 128), r.subarray(pos, pos + 128), 128);
  assert.ok(l.some((x) => Math.abs(x) > 1e-4));
  assert.equal(engine.describeControl(cutoff.path).value, 400);
});

test("realtime controls: authorized host API enforces grants/actions and exposes manifest/executors", () => {
  const engine = makeEngine();
  assert.equal(REALTIME_CONTROL_CAPABILITIES.length, 13);
  assert.equal(REALTIME_CONTROL_MANIFEST.capabilities.size, REALTIME_CONTROL_CAPABILITIES.length);
  for (const cap of REALTIME_CONTROL_CAPABILITIES) {
    assert.ok(REALTIME_CONTROL_MANIFEST.capabilities.has(cap.name));
  }
  const executors = createRealtimeCapabilityExecutors(engine);
  assert.equal(typeof executors[REALTIME_CONTROL_CAPABILITY_NAMES.get], "function");
  const listed = executors[REALTIME_CONTROL_CAPABILITY_NAMES.list]!([]) as { controls: unknown[] };
  assert.ok(listed.controls.length > 80);
  const getOut = executors[REALTIME_CONTROL_CAPABILITY_NAMES.get]!(["master.gain"]) as { value: number };
  assert.equal(getOut.value, 1);
  const setOut = executors[REALTIME_CONTROL_CAPABILITY_NAMES.setNumber]!(["master.gain", 0.7]) as { after: number };
  assert.equal(setOut.after, 0.7);
  // full grants
  const grants = {
    allowedCapabilities: new Set(REALTIME_CONTROL_CAPABILITIES.map((c) => c.name)),
    allowedEffects: new Set(["sound_realtime", "control"]),
    maxActions: 20, maxPayloadBytes: 4096,
  };
  const host = createRealtimeControlHost(engine, grants);
  const list = host.listControls();
  assert.ok(list.length > 80);
  assert.equal(host.getControl("master.gain"), 0.7);
  assert.equal(host.setControl("master.gain", 0.5).after, 0.5);
  host.panic();
  host.setMuted(true);
  host.applyPatch("organ");
  host.applyFxPatch("warm_room");
  assert.equal(host.getEngineState().muted, true);
  assert.equal(host.getEngineState().activePatchId, "organ");
  assert.ok(host.actionsUsed <= 20);
  // denied capability
  const limited = createRealtimeControlHost(engine, {
    allowedCapabilities: new Set([REALTIME_CONTROL_CAPABILITY_NAMES.get]),
    allowedEffects: new Set(["sound_realtime"]), maxActions: 2, maxPayloadBytes: 1024,
  });
  assert.equal(limited.getControl("master.gain"), 0.5);
  assert.throws(() => limited.setControl("master.gain", 0.3), /not granted/);
  // action limit
  const limited2 = createRealtimeControlHost(engine, {
    allowedCapabilities: new Set([REALTIME_CONTROL_CAPABILITY_NAMES.get]), allowedEffects: new Set(["sound_realtime"]),
    maxActions: 1, maxPayloadBytes: 1024,
  });
  limited2.getControl("master.gain");
  assert.throws(() => limited2.getControl("master.gain"), /maxActions/);
  // effects grant denial
  assert.throws(() => createRealtimeControlHost(engine, {
    allowedCapabilities: new Set([REALTIME_CONTROL_CAPABILITY_NAMES.get]), allowedEffects: new Set(["graphics"]),
    maxActions: 1, maxPayloadBytes: 1024,
  }), /allowedEffects/);
});
