import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  admitBabyWorkload,
  assertNoTransientHandles,
  barBeatToQuarterBeats,
  checkPortCompatibility,
  compareTimedEvents,
  computeCreativeComponentDigest,
  createBabyComponentPin,
  CreativeComponentContract,
  DEFAULT_BABY_RESOURCE_LIMITS,
  frameCountForHalfOpenWindow,
  MediaHandleRegistry,
  PortSpec,
  quarterBeatsToSeconds,
  quarterBeatsToTicks,
  secondsToFrameIndex,
  secondsToSampleIndex,
  validateCreativeComponentContract,
  validatePatchGraphTopology,
  validateTimebase,
  verifyComponentPins,
} from "../src/baby/shared/index.js";
import { exportCartridge, importCartridge, inspectCartridge, loadCartridge } from "../src/cartridge/index.js";
import { CARTRIDGE_SCHEMA_VERSION, SimonCartridge } from "../src/cartridge/schema.js";
import { check } from "../src/core/checker.js";
import { plan } from "../src/core/eval.js";
import { sha256Hex } from "../src/core/hash.js";
import { makeRat } from "../src/core/rational.js";
import { TYPE_HOLE, TYPE_NUM, TYPE_TEXT, typeList } from "../src/core/types.js";
import { AUDIO_RENDER_MANIFEST, createAudioRenderHost } from "../src/host/audio-capabilities.js";
import { CONSOLE_MANIFEST, createConsoleHost } from "../src/host/console-capabilities.js";
import { createCombinedReferenceHost, REFERENCE_MANIFEST } from "../src/host/reference-capabilities.js";
import { run } from "../src/host/runner.js";
import {
  createDefaultEcosystem,
  projectPureLibraryModule,
  validateLibraryEcosystem,
} from "../src/library/index.js";
import {
  ALL_STD_LIBRARIES,
  STD_GFX,
  STD_MATH,
  STD_MUSIC,
  STD_PATTERN,
  STD_RAND,
  STD_SCENE,
  STD_TIME,
} from "../src/stdlib/index.js";

function makePort(overrides: Partial<PortSpec> & { name: string; direction: "in" | "out" }): PortSpec {
  return {
    simonType: TYPE_NUM,
    signalKind: "control",
    rate: "control",
    unit: "norm",
    cardinality: "single",
    required: true,
    ...overrides,
  };
}

test("Step 0: Port compatibility checks type, holes, cardinality, unit, rate, and range containment", () => {
  const outNorm = makePort({ name: "x", direction: "out", numericRateHz: 24, range: { min: 0, max: 1 } });
  const inNorm = makePort({ name: "brightness", direction: "in", numericRateHz: 24, range: { min: 0, max: 1 } });
  assert.deepEqual(checkPortCompatibility(outNorm, inNorm), { ok: true });

  const holeOut = makePort({ name: "hole_out", direction: "out", simonType: TYPE_HOLE });
  const rHole = checkPortCompatibility(holeOut, inNorm);
  assert.equal(rHole.ok, false);
  if (!rHole.ok) assert.equal(rHole.code, "UNRESOLVED_TYPE");

  const listIn = makePort({ name: "xs", direction: "in", simonType: typeList(TYPE_NUM), cardinality: "list" });
  const rCard = checkPortCompatibility(outNorm, listIn);
  assert.equal(rCard.ok, false);
  if (!rCard.ok) assert.equal(rCard.code, "TYPE_MISMATCH");

  const midiOut = makePort({ name: "note", direction: "out", signalKind: "scalar", unit: "midi" });
  const hzIn = makePort({ name: "freq", direction: "in", signalKind: "scalar", unit: "hz" });
  const rUnit = checkPortCompatibility(midiOut, hzIn);
  assert.equal(rUnit.ok, false);
  if (!rUnit.ok) {
    assert.equal(rUnit.code, "UNIT_MISMATCH");
    assert.ok(rUnit.suggestedAdapters.includes("midi_to_hz"));
  }

  const out48k = makePort({ name: "fast", direction: "out", numericRateHz: 48000 });
  const rRate = checkPortCompatibility(out48k, inNorm);
  assert.equal(rRate.ok, false);
  if (!rRate.ok) assert.equal(rRate.code, "RATE_MISMATCH");

  const wideOut = makePort({ name: "wide", direction: "out", numericRateHz: 24, range: { min: -2, max: 2 } });
  const rRange = checkPortCompatibility(wideOut, inNorm);
  assert.equal(rRange.ok, false);
  if (!rRange.ok) assert.equal(rRange.code, "RANGE_MISMATCH");
});

test("Step 0: Patch topology rejects combinational wire and modulation cycles, allows bounded delay feedback", () => {
  const nodes = [{ id: "a" }, { id: "b" }];
  const modCycle = [
    {
      id: "m1",
      source: { nodeId: "a", port: "x" },
      target: { nodeId: "b", port: "p" },
      mode: "add" as const,
      depth: 0.5,
      outRange: { min: 0, max: 1 },
      clamp: true as const,
    },
    {
      id: "m2",
      source: { nodeId: "b", port: "y" },
      target: { nodeId: "a", port: "q" },
      mode: "add" as const,
      depth: 0.5,
      outRange: { min: 0, max: 1 },
      clamp: true as const,
    },
  ];
  const cyc = validatePatchGraphTopology(nodes, [], modCycle);
  assert.equal(cyc.ok, false);
  if (!cyc.ok) assert.equal(cyc.code, "CYCLE_WITHOUT_DELAY");

  const withDelay = validatePatchGraphTopology(
    [
      { id: "a" },
      { id: "b" },
      {
        id: "d1",
        kind: "delay",
        delay: { delaySteps: 1, initialValue: 0, outRange: { min: 0, max: 1 }, clamp: true },
      },
    ],
    [
      { id: "w1", fromNode: "a", fromPort: "out", toNode: "b", toPort: "in" },
      { id: "w2", fromNode: "b", fromPort: "out", toNode: "d1", toPort: "in" },
      { id: "w3", fromNode: "d1", fromPort: "out", toNode: "a", toPort: "fb" },
    ]
  );
  assert.equal(withDelay.ok, true);
  if (withDelay.ok) {
    assert.deepEqual(withDelay.delayFeedbackNodes, ["d1"]);
    assert.deepEqual(withDelay.order, ["a", "b", "d1"]);
  }
});

test("Step 0: Rational Timebase, 6/8 meter, INEXACT_TICK_CONVERSION, 8s@24fps=192 frames, and tie-breaking", () => {
  const tb = validateTimebase({
    tempoBpm: makeRat(120, 1),
    meter: { num: 6, den: 8, beatUnit: "meter_denominator" },
    ppq: 960,
    sampleRate: 48000,
    fps: 24,
  });

  // In 6/8 with meter_denominator: bar 2 beat 1 = 3 quarter-beats
  const qBar2 = barBeatToQuarterBeats(2, 1, tb.meter);
  assert.deepEqual(qBar2, makeRat(3, 1));
  const secBar2 = quarterBeatsToSeconds(qBar2, tb.tempoBpm);
  assert.deepEqual(secBar2, makeRat(3, 2)); // 1.5 s at 120 BPM
  assert.equal(secondsToSampleIndex(secBar2, tb.sampleRate), 72_000);
  assert.equal(secondsToFrameIndex(secBar2, tb.fps), 36);

  // 8s @ 24fps half-open [0, 8) = 192 frames (0..191)
  assert.equal(frameCountForHalfOpenWindow(makeRat(8, 1), 24), 192);

  // Preserve exact core/rational error code INEXACT_TICK_CONVERSION
  assert.throws(
    () => quarterBeatsToTicks(makeRat(1, 7), 960),
    (err: unknown) => typeof err === "object" && err !== null && (err as { code?: string }).code === "INEXACT_TICK_CONVERSION"
  );

  // Deterministic event tie-breaking
  const evs = [
    { time: makeRat(1, 2), priority: 1, sourceNodeId: "b", eventIndex: 0 },
    { time: makeRat(1, 2), priority: 0, sourceNodeId: "b", eventIndex: 1 },
    { time: makeRat(1, 2), priority: 0, sourceNodeId: "a", eventIndex: 2 },
    { time: makeRat(1, 4), priority: 9, sourceNodeId: "z", eventIndex: 0 },
  ].sort(compareTimedEvents);
  assert.deepEqual(
    evs.map((e) => `${e.sourceNodeId}:${e.priority}:${e.eventIndex}`),
    ["z:9:0", "a:0:2", "b:0:1", "b:1:0"]
  );
});

test("Step 0: Trusted MediaHandleRegistry, non-persistence in cartridges, and component pin verification", () => {
  const reg = new MediaHandleRegistry();
  const h = reg.register("audio", "sess-1", 1024, { sampleRate: 48000 });
  assert.equal(reg.verify(h, "sess-1", "audio").ok, true);
  assert.equal(reg.verify(h, "sess-2", "audio").ok, false);
  assert.equal(reg.verify(h, "sess-1", "raster").ok, false);
  assert.equal(reg.verify({ ...h, id: "forged" }, "sess-1", "audio").ok, false);

  assert.throws(() => assertNoTransientHandles({ patch: { audioOut: h } }), /TRANSIENT_HANDLE_IN_CARTRIDGE/);

  reg.disposeSession("sess-1");
  assert.equal(reg.verify(h, "sess-1", "audio").ok, false);
  assert.equal(reg.totalBytes(), 0);

  const contract: CreativeComponentContract = {
    componentId: "baby.maths.osc_test",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex("baby.maths.osc_test@1.0.0")}`,
    framework: "maths",
    purpose: "Test oscillator component",
    status: "experimental",
    inputs: [],
    outputs: [makePort({ name: "x", direction: "out" })],
    semanticControls: [],
    stateful: false,
    seedPolicy: "none",
  };
  assert.deepEqual(validateCreativeComponentContract(contract), []);
  const pin = createBabyComponentPin(contract);
  const map = new Map([[contract.componentId, contract]]);
  assert.equal(verifyComponentPins([pin], map).ok, true);
  const drifted: CreativeComponentContract = { ...contract, version: "1.0.1" };
  assert.equal(verifyComponentPins([pin], new Map([[contract.componentId, drifted]])).ok, false);
  assert.equal(computeCreativeComponentDigest(contract).startsWith("sha256:"), true);

  // Integration check with src/library/validate.ts
  const base = createDefaultEcosystem();
  const proj = projectPureLibraryModule(STD_MATH, { domains: ["maths"] }, {
    "math.osc_bake": { creative: contract },
  });
  // Verify creative overlay survives projection
  const oscContract = proj.contracts.get("std.math#math.osc_bake");
  assert.equal(oscContract?.creative?.componentId, "baby.maths.osc_test");
  const ecoReport = validateLibraryEcosystem(base);
  assert.equal(ecoReport.ok, true);
});

test("Step 0: Resource admission and cancellation", () => {
  assert.equal(admitBabyWorkload({ nodes: 4, wires: 6, events: 64, durationSec: 8 }).ok, true);
  const over = admitBabyWorkload({ durationSec: 999 });
  assert.equal(over.ok, false);
  if (!over.ok) assert.equal(over.code, "DURATION_LIMIT");

  const ac = new AbortController();
  ac.abort();
  const cancelled = admitBabyWorkload({ nodes: 1 }, undefined, ac.signal);
  assert.equal(cancelled.ok, false);
  if (!cancelled.ok) assert.equal(cancelled.code, "CANCELLED");
});

test("SIMON-BABY-001C F01: Resource admission rejects malformed quantities and limits, preserves boundaries", () => {
  const invalidReqs: readonly unknown[] = [
    { nodes: Number.NaN },
    { durationSec: -1 },
    { events: 0.5 },
    { sampleMemoryBytes: -100 },
    { durationSec: Number.POSITIVE_INFINITY },
    { pixels: -1 },
    { iterations: 1.5 },
    { delaySteps: -2 },
  ];
  for (const r of invalidReqs) {
    const res = admitBabyWorkload(r as Record<string, number>);
    assert.equal(res.ok, false, `Expected refusal for ${JSON.stringify(r)}`);
    if (!res.ok) assert.equal(res.code, "INVALID_REQUEST");
  }

  const invalidLimits = [
    { ...DEFAULT_BABY_RESOURCE_LIMITS, maxNodes: -1 },
    { ...DEFAULT_BABY_RESOURCE_LIMITS, maxDurationSec: Number.NaN },
    { ...DEFAULT_BABY_RESOURCE_LIMITS, maxEvents: 0.5 },
  ];
  for (const l of invalidLimits) {
    const res = admitBabyWorkload({ nodes: 1 }, l);
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.code, "INVALID_LIMITS");
  }

  // Zero and exact upper-bound boundaries pass
  assert.equal(
    admitBabyWorkload({
      nodes: 0,
      wires: 0,
      events: 0,
      sampleMemoryBytes: 0,
      durationSec: 0,
      pixels: 0,
      iterations: 0,
      delaySteps: 0,
    }).ok,
    true
  );
  assert.equal(
    admitBabyWorkload({
      nodes: DEFAULT_BABY_RESOURCE_LIMITS.maxNodes,
      wires: DEFAULT_BABY_RESOURCE_LIMITS.maxWires,
      events: DEFAULT_BABY_RESOURCE_LIMITS.maxEvents,
      sampleMemoryBytes: DEFAULT_BABY_RESOURCE_LIMITS.maxSampleMemoryBytes,
      durationSec: DEFAULT_BABY_RESOURCE_LIMITS.maxDurationSec,
      pixels: DEFAULT_BABY_RESOURCE_LIMITS.maxPixels,
      iterations: DEFAULT_BABY_RESOURCE_LIMITS.maxIterations,
      delaySteps: DEFAULT_BABY_RESOURCE_LIMITS.maxDelaySteps,
    }).ok,
    true
  );

  const delayOver = admitBabyWorkload({ delaySteps: DEFAULT_BABY_RESOURCE_LIMITS.maxDelaySteps + 1 });
  assert.equal(delayOver.ok, false);
  if (!delayOver.ok) assert.equal(delayOver.code, "DELAY_LIMIT");
});

test("SIMON-BABY-001C F02: Delay/state feedback bounds and explicit bounded-port compatibility", () => {
  // Oversized delaySteps
  const bigDelay = validatePatchGraphTopology(
    [
      {
        id: "d1",
        kind: "delay",
        delay: { delaySteps: 1_000_000, initialValue: 0, outRange: { min: 0, max: 1 }, clamp: true },
      },
    ],
    []
  );
  assert.equal(bigDelay.ok, false);
  if (!bigDelay.ok) assert.equal(bigDelay.code, "INVALID_DELAY_BOUNDS");

  // Total delay budget exceeded across multiple nodes
  const totalBudget = validatePatchGraphTopology(
    [
      { id: "d1", kind: "delay", delay: { delaySteps: 3000, initialValue: 0, outRange: { min: 0, max: 1 }, clamp: true } },
      { id: "d2", kind: "delay", delay: { delaySteps: 3000, initialValue: 0, outRange: { min: 0, max: 1 }, clamp: true } },
    ],
    [],
    [],
    { maxDelaySteps: 4096, maxTotalDelaySteps: 5000 }
  );
  assert.equal(totalBudget.ok, false);
  if (!totalBudget.ok) assert.equal(totalBudget.code, "DELAY_BUDGET_EXCEEDED");

  // Nonfinite and out-of-range numeric initial values refused
  for (const badInit of [Number.NaN, Number.POSITIVE_INFINITY, -0.1, 1.1]) {
    const res = validatePatchGraphTopology(
      [
        {
          id: "d1",
          kind: "delay",
          delay: { delaySteps: 4, initialValue: badInit, outRange: { min: 0, max: 1 }, clamp: true },
        },
      ],
      []
    );
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.code, "INVALID_DELAY_BOUNDS");
  }

  // Boundary initial values (min/max) pass
  assert.equal(
    validatePatchGraphTopology(
      [{ id: "d1", kind: "delay", delay: { delaySteps: 4, initialValue: 1, outRange: { min: 0, max: 1 }, clamp: true } }],
      []
    ).ok,
    true
  );

  // Port compatibility: destination requires range/numericRateHz -> undeclared source refused
  const unboundedSrc = makePort({ name: "raw", direction: "out", rate: "control" });
  const boundedDst = makePort({ name: "cutoff", direction: "in", rate: "control", numericRateHz: 24, range: { min: 0, max: 1 } });
  const missingRate = checkPortCompatibility(unboundedSrc, boundedDst);
  assert.equal(missingRate.ok, false);
  if (!missingRate.ok) assert.equal(missingRate.code, "RATE_MISMATCH");

  const ratedUnboundedSrc = makePort({ name: "raw", direction: "out", rate: "control", numericRateHz: 24 });
  const missingRange = checkPortCompatibility(ratedUnboundedSrc, boundedDst);
  assert.equal(missingRange.ok, false);
  if (!missingRange.ok) {
    assert.equal(missingRange.code, "RANGE_MISMATCH");
    assert.ok(missingRange.suggestedAdapters.includes("range_map_clamp"));
  }

  // Static rate without numericRateHz + unit none remain valid when range is satisfied
  const staticBounded = makePort({ name: "const", direction: "out", rate: "static", unit: "none", range: { min: 0, max: 1 } });
  assert.equal(checkPortCompatibility(staticBounded, boundedDst).ok, true);
});

test("Step 0: Executable Simon smoke examples (Maths, Sound, Graphics, Connect/Time, and Cross-Domain Cartridge)", () => {
  // 1. Maths standalone
  const mathsSrc = `
    on go() -> { state: num, actions: list<action> } {
      let s = math.osc_bake(1.0, 0.05, 1/24, 1.0, 0.0)
      let s1 = math.osc_step(s)
      let pt = rand.lowdisc_2d(3)
      { state: math.sum_compensated([s1.x, pt.x, pt.y]), actions: [] }
    }
  `;
  const mChecked = check(mathsSrc, { manifest: REFERENCE_MANIFEST, libraries: [STD_MATH, STD_RAND] });
  assert.equal(mChecked.status, "valid");
  const mPlan = plan(mChecked, "go", null, 0);
  assert.equal(mPlan.ok, true);

  // 2. Sound standalone (music + pattern + audio.render_wav plan)
  const soundSrc = `
    on go() -> { state: num, actions: list<action> } {
      let deg = music.scale_degree(60, [0, 2, 4, 5, 7, 9, 11], 2)
      let pat = pattern.euclid(3, 8, 2/1r, [deg, deg, deg])
      let evs = [{ track: "lead", wave: "pd", param: 0.35, ratio: 1, step: deg, startSec: 0, durSec: 0.25, gain: 0.5 }]
      { state: len(pat), actions: [audio.render_wav("smoke", "adaa2-lut", "12-edo", 48000, 0.5, evs)] }
    }
  `;
  const sChecked = check(soundSrc, { manifest: AUDIO_RENDER_MANIFEST, libraries: [STD_MUSIC, STD_PATTERN] });
  assert.equal(sChecked.status, "valid");
  const audioHost = createAudioRenderHost();
  const sPlan = plan(sChecked, "go", null, 0);
  assert.equal(sPlan.ok, true);
  if (sPlan.ok) {
    const res = run(sPlan, audioHost.manifest, audioHost.grants, audioHost.executors);
    assert.equal(res.status, "ok");
    assert.equal(audioHost.artifacts.get("smoke")?.clippedSamples, 0);
  }

  // 3. Graphics standalone (gfx + scene)
  const gfxSrc = `
    on go() -> { state: num, actions: list<action> } {
      let d = gfx.sd_circle(0.5, 0.5, 0.3)
      let pts = gfx.bezier_path({ x: 0, y: 0 }, { x: 10, y: 20 }, { x: 30, y: 20 }, { x: 40, y: 0 }, 0.5)
      let sc = scene.empty("#ffffff") |> scene.add(scene.circle(20, 20, 10, "#111111", "#000000"))
      { state: len(pts) + d + len(sc.elements), actions: [] }
    }
  `;
  const gChecked = check(gfxSrc, { manifest: REFERENCE_MANIFEST, libraries: [STD_GFX, STD_SCENE] });
  assert.equal(gChecked.status, "valid");
  const gPlan = plan(gChecked, "go", null, 0);
  assert.equal(gPlan.ok, true);

  // 4. Connect / Time standalone
  const timeSrc = `
    on go() -> { state: num, actions: list<action> } {
      let t = time.add(time.rat(1, 4), time.rat(1, 4))
      let ok = time.in_window(t, time.rat(0, 1), time.rat(1, 1))
      { state: if ok { time.to_ticks(t, 960) } else { 0 }, actions: [] }
    }
  `;
  const tChecked = check(timeSrc, { manifest: REFERENCE_MANIFEST, libraries: [STD_TIME] });
  assert.equal(tChecked.status, "valid");
  const tPlan = plan(tChecked, "go", null, 0);
  assert.equal(tPlan.ok, true);
  if (tPlan.ok) assert.equal(tPlan.state, 480);

  // 5. Cross-domain typed patch smoke packed in simon.cartridge.v1
  const crossSrc = `
    type SmokeState = { frame: num }

    on render(s: SmokeState, step_idx: num) -> { state: SmokeState, actions: list<action> } {
      let osc0 = math.osc_bake(2.0, 0.05, 1/24, 1.0, 0.0)
      let next_osc = math.osc_step(osc0)
      let deg = music.scale_degree(60, [0, 2, 4, 7, 9], step_idx % 5)
      let hz = clamp(music.step_to_hz(deg, "12-edo"), 80, 4000)
      let radius = clamp(round(12 + abs(next_osc.x) * 28), 6, 48)
      let acts = [
        console.clear(),
        console.draw_circle(160, 120, radius, "#38bdf8"),
        console.play_tone(hz, 1, 4, "triangle", 0.2)
      ]
      { state: { frame: s.frame + 1 }, actions: acts }
    }
  `;
  const initialState = { frame: 0 };
  assertNoTransientHandles(initialState);
  const cart: SimonCartridge = {
    schema: CARTRIDGE_SCHEMA_VERSION,
    metadata: {
      title: "Step 0 Cross-Domain Smoke",
      author: "Antigravity",
      license: "MIT",
      version: "0.1.0",
      frameworks: ["baby.maths", "baby.sound", "baby.graphics", "baby.connect"],
    },
    source: crossSrc,
    modules: [],
    libraries: ["std.math", "std.music"],
    capabilities: { required: ["console.clear", "console.draw_circle", "console.play_tone"] },
    presentation: { entryEvent: "render", role: "console", canvas: { width: 320, height: 240 } },
    seed: 42,
    initialState,
    assets: {},
  };
  const exp = exportCartridge(cart);
  assert.equal(exp.ok, true);
  if (exp.ok) {
    const imp = importCartridge(exp.json);
    assert.equal(imp.ok, true);
    const insp = inspectCartridge(exp.json);
    assert.equal(insp.ok, true);

    const host = createConsoleHost();
    const loaded = loadCartridge(exp.json, {
      manifest: CONSOLE_MANIFEST,
      grants: host.grants,
      executors: host.executors,
      libraries: ALL_STD_LIBRARIES,
    });
    assert.equal(loaded.ok, true);
    if (loaded.ok) {
      const r1 = loaded.loaded.runEvent("render", 2);
      const r2 = loaded.loaded.runEvent("render", 2);
      assert.equal(r1.plan.ok, true);
      assert.equal(r2.plan.ok, true);
      assert.equal(r1.outcome?.status, "ok");
      if (r1.plan.ok && r2.plan.ok) {
        assert.deepEqual(r1.plan.actions, r2.plan.actions);
      }
    }
  }
});

test("Step 0: src/baby/shared/*.ts preserves browser + Node purity", () => {
  for (const file of ["src/baby/shared/contracts.ts", "src/baby/shared/index.ts"]) {
    const src = readFileSync(file, "utf8");
    assert.equal(/from\s+["']node:|import\s*\(\s*["']node:|\beval\s*\(|new\s+Function\b/.test(src), false, `Purity violation in ${file}`);
  }
});
