import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import { createIntegratedBabyEcosystem } from "../src/baby/registry.js";
import { MediaHandleRegistry } from "../src/baby/shared/index.js";
import {
  connectRegistry,
  describePatch,
  executePatch,
  FileConnector,
  type EngineEvent,
  type FileOperations,
  type NodeKernel,
  type PatchGraph,
} from "../src/baby/connect/index.js";
import {
  analyzeSpectrum,
  lfoControl,
  sampleAtBeats,
} from "../src/baby/maths/index.js";
import {
  analyseHarmony,
  analyseScore,
  buildVelvetFunk,
  buildVelvetFunkRevB,
  decodeMcf,
  encodeMcf,
  eventsForGraphicsFold,
  summarizeSpectrum,
  velvetFunkRevBScore,
} from "../src/baby/sound/index.js";
import {
  analyseSamples,
  BABY_RENDER_CAPABILITY,
  renderBabyScore,
} from "../src/host/baby-sound-render.js";
import {
  decodeUmpStream,
  encodeUmpStream,
  type UmpMessage,
} from "../src/host/baby-sound-midi2.js";
import { buildExpressiveMachine } from "../src/baby/sound/expressive-machine.js";
import { ANIMATION_FUNCTIONS } from "../src/baby/graphics/animation.js";
import { INK_FUNCTIONS } from "../src/baby/graphics/ink.js";
import { EYES_FUNCTIONS } from "../src/baby/graphics/eyes.js";
import { DEFAULT_LIMITS, type PureFnContext, type PureFnContract, type SimonValue } from "../src/core/types.js";

const DUMMY_CTX: PureFnContext = {
  burnFuel: () => {},
  alloc: () => {},
  limits: DEFAULT_LIMITS,
};

const gfxCall = (
  fns: readonly PureFnContract[],
  name: string,
  args: readonly SimonValue[],
): SimonValue => {
  const fn = fns.find((f) => f.name === name);
  if (!fn) throw new Error(`Missing graphics function ${name}`);
  return fn.impl(args, DUMMY_CTX);
};

const TIMEBASE = {
  tempoBpm: { n: 120, d: 1 },
  meter: { num: 4, den: 4, beatUnit: "quarter" as const },
  ppq: 480,
  sampleRate: 48000,
  fps: 24,
};

// ---------------------------------------------------------------------------
// 1. Connect timestamp_gated_burst delivery
// ---------------------------------------------------------------------------

test("Connect timestamp_gated_burst delivers simultaneous chord bursts in canonical order", () => {
  const baseReg = connectRegistry();
  const reg = new Map(baseReg);
  reg.set("test.burst_sink", {
    ...baseReg.get("baby.connect.merge_events")!,
    componentId: "test.burst_sink",
  });
  const graph: PatchGraph = {
    timebase: TIMEBASE,
    nodes: [
      { id: "m", kind: "processor", componentId: "test.burst_sink", params: {} },
    ],
    wires: [],
    modulations: [],
    seed: 1,
  };

  const captured: unknown[] = [];
  const kernels = new Map<string, NodeKernel>([
    [
      "test.burst_sink",
      (inputs) => {
        captured.push(inputs.get("a") ?? null);
        return new Map([["out", inputs.get("a") ?? []]]);
      },
    ],
  ]);

  // Step 0 = 0.00s, Step 1 = 0.10s, Step 2 = 0.20s, Step 3 = 0.30s
  // 3 simultaneous events at t = 0.10s (1/10) + 1 event at t = 0.25s (1/4)
  const feedA: EngineEvent[] = [
    { time: { n: 1, d: 10 }, priority: 2, value: 64 },
    { time: { n: 1, d: 10 }, priority: 0, value: 60 },
    { time: { n: 1, d: 10 }, priority: 1, value: 67 },
    { time: { n: 1, d: 4 }, priority: 0, value: 72 },
  ];

  const res = executePatch({
    graph,
    registry: reg,
    kernels,
    steps: 4,
    dtMs: 100,
    inputs: new Map([["m.b", [[], [], [], []]]]),
    events: new Map([["m.a", feedA]]),
    eventDelivery: "timestamp_gated_burst",
  });

  assert.equal(res.ok, true);
  // Step 0: nothing due
  assert.equal(captured[0], null);
  // Step 1 (0.10s): all 3 simultaneous events delivered as an array sorted by priority (60, 67, 64)
  assert.ok(Array.isArray(captured[1]));
  assert.deepEqual(
    (captured[1] as { value: number }[]).map((e) => e.value),
    [60, 67, 64],
  );
  // Step 2 (0.20s): nothing due
  assert.equal(captured[2], null);
  // Step 3 (0.30s): single event at 0.25s delivered as single EventValue
  assert.ok(!Array.isArray(captured[3]) && typeof captured[3] === "object" && captured[3] !== null);
  assert.equal((captured[3] as { value: number }).value, 72);

  // Determinism check
  const res2 = executePatch({
    graph,
    registry: reg,
    kernels,
    steps: 4,
    dtMs: 100,
    inputs: new Map([["m.b", [[], [], [], []]]]),
    events: new Map([["m.a", feedA]]),
    eventDelivery: "timestamp_gated_burst",
  });
  assert.equal(res2.ok, true);
  if (res.ok && res2.ok) assert.equal(res.traceHash, res2.traceHash);
});

test("Connect timestamp_gated_burst enforces bounded queue overflow refusal", () => {
  const reg = connectRegistry();
  const graph: PatchGraph = {
    timebase: TIMEBASE,
    nodes: [{ id: "m", kind: "processor", componentId: "baby.connect.merge_events", params: {} }],
    wires: [],
    modulations: [],
    seed: 1,
  };
  const feedA: EngineEvent[] = [
    { time: { n: 0, d: 1 }, priority: 0, value: 1 },
    { time: { n: 0, d: 1 }, priority: 1, value: 2 },
    { time: { n: 0, d: 1 }, priority: 2, value: 3 },
  ];
  const res = executePatch({
    graph,
    registry: reg,
    steps: 2,
    dtMs: 100,
    inputs: new Map([["m.b", [[], []]]]),
    events: new Map([["m.a", feedA]]),
    eventDelivery: "timestamp_gated_burst",
    queue: { capacity: 2, overflowPolicy: "reject" },
  });
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.code, "BUFFER_OVERFLOW");
});

// ---------------------------------------------------------------------------
// 2. Beat-grid consumer validation (Maths sampleAtBeats + Sound fold + Graphics)
// ---------------------------------------------------------------------------

test("Beat-grid consumer validation: sampleAtBeats aligns with Velvet Funk Rev A & Rev B folds", () => {
  const revA = buildVelvetFunk();
  const revB = buildVelvetFunkRevB();
  const foldA = eventsForGraphicsFold(revA.chained.events, "velocity");
  const foldB = eventsForGraphicsFold(revB.chained.events, "velocity");

  assert.ok(foldA.length > 0 && foldB.length > 0);
  const tempoBpm = { n: 98, d: 1 };
  const beatSec = 60 / 98;
  const dt = beatSec / 80;
  const lfo = lfoControl({
    waveform: "triangle",
    freqHz: (3 / 36) / beatSec,
    amp: 1,
    dt,
    steps: 36 * 80,
    phaseTurns: 0.25,
  });

  const beatsA = foldA.map((e) => ({ n: Number(e.beat.n), d: Number(e.beat.d) }));
  const beatsB = foldB.map((e) => ({ n: Number(e.beat.n), d: Number(e.beat.d) }));

  const sampledALinear = sampleAtBeats(lfo, { tempoBpm, beats: beatsA, mode: "linear-interp" });
  const sampledBStep = sampleAtBeats(lfo, { tempoBpm, beats: beatsB, mode: "step-fold" });
  assert.equal(sampledALinear.probes.length, beatsA.length);
  assert.equal(sampledBStep.probes.length, beatsB.length);
  for (const p of sampledALinear.probes) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.t));
  for (const p of sampledBStep.probes) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.t));

  // Verify Graphics event_fold_value consumes Sound fold at rational beat
  const foldVal = gfxCall(ANIMATION_FUNCTIONS, "gfx.event_fold_value", [
    foldB.slice(0, 200) as unknown as SimonValue,
    { n: 98, d: 1 },
    10,
    { n: 1, d: 2 },
  ]) as number;
  assert.ok(Number.isFinite(foldVal) && foldVal >= 0 && foldVal <= 1);
});

// ---------------------------------------------------------------------------
// 3. Whole-system discovery, Ears + Eyes, and MIDI 2.0 UMP/MCF exports
// ---------------------------------------------------------------------------

test("Integrated ecosystem discovery, Artificial Ears + Eyes, and MIDI 2.0 UMP/MCF", () => {
  const eco = createIntegratedBabyEcosystem();
  assert.ok(eco.ecosystem.modules.some((m) => m.moduleId === "baby.sound"));
  assert.ok(eco.ecosystem.modules.some((m) => m.moduleId === "baby.graphics"));
  assert.ok(eco.ecosystem.entries.length >= 200);

  const reg = connectRegistry();
  const patchInfo = describePatch(
    {
      timebase: TIMEBASE,
      nodes: [
        { id: "a", kind: "processor", componentId: "baby.connect.adapter.midi_to_hz", params: {} },
        { id: "b", kind: "processor", componentId: "baby.connect.mix_scalar", params: {} },
      ],
      wires: [{ id: "w1", fromNode: "a", fromPort: "out", toNode: "b", toPort: "a" }],
      modulations: [],
      seed: 1,
    },
    reg,
  );
  assert.equal(patchInfo.components.length, 2);
  assert.equal(patchInfo.connections.length, 1);

  // Artificial Ears (score + harmony + rendered spectrum + Maths) + Artificial Eyes
  const { score } = velvetFunkRevBScore();
  const scoreReport = analyseScore(score);
  const harmonyReport = analyseHarmony(score);
  const rendered = renderBabyScore(
    score,
    {
      allowedCapabilities: new Set([BABY_RENDER_CAPABILITY]),
      allowedEffects: new Set(["audio_render"]),
      maxActions: 8,
      maxPayloadBytes: 64 * 1024 * 1024,
    },
    { sampleRate: 22050 },
  );
  const audioReport = analyseSamples(rendered.samples, rendered.sampleRate, rendered.clippedSamples);
  const spec = analyzeSpectrum(Array.from(rendered.samples.slice(0, 2048)), {
    sampleRateHz: rendered.sampleRate,
    windowSize: 1024,
    topK: 3,
  });
  const earsSummary = summarizeSpectrum(spec);

  assert.ok(Object.keys(scoreReport.metrics).length > 0);
  assert.ok(harmonyReport.tensionIndex >= 0);
  assert.ok(Object.keys(audioReport.metrics).length > 0);
  assert.ok(earsSummary.soundingFrames + earsSummary.silentFrames > 0);

  const scene = gfxCall(INK_FUNCTIONS, "gfx.ink_hatch", [
    [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 0, y: 300 }],
    0.5,
    45,
    12,
    1.5,
    42,
  ]);
  const eyesReport = gfxCall(EYES_FUNCTIONS, "gfx.analyse_scene", [scene, "consolidated_ink"]) as {
    subjectId: string;
    metrics: Record<string, unknown>;
  };
  assert.equal(eyesReport.subjectId, "consolidated_ink");
  assert.ok(Object.keys(eyesReport.metrics).length > 0);

  // MIDI 2.0 UMP + MCF round-trip on The Expressive Machine
  const piece = buildExpressiveMachine();
  assert.ok(piece.events.length > 0);
  const umpMsgs: UmpMessage[] = [
    { kind: "noteOn", group: 0, channel: 0, note: 60, velocity: 0xC000, attributeType: 0, attribute: 0 },
    { kind: "pitchBend", group: 0, channel: 0, value: 0x81000000 },
    { kind: "noteOff", group: 0, channel: 0, note: 60, velocity: 0x2000, attributeType: 0, attribute: 0 },
  ];
  const words = encodeUmpStream(umpMsgs);
  const decoded = decodeUmpStream(words);
  assert.equal(decoded.length, umpMsgs.length);

  const mcfBytes = encodeMcf(umpMsgs.map((m, i) => ({ deltaTicks: i === 0 ? 0 : 120, words: encodeUmpStream([m]) })));
  const decodedMcf = decodeMcf(mcfBytes);
  assert.equal(decodedMcf.events.length, umpMsgs.length);
});

// ---------------------------------------------------------------------------
// 4. Trust boundaries, permissions, cancellation, and Browser/Node purity
// ---------------------------------------------------------------------------

test("Trust boundaries: unauthorized capability, bad media handle, path traversal, and cancellation", async () => {
  const reg = connectRegistry();

  // Unauthorized capability
  const baseContract = reg.get("baby.connect.mix_scalar")!;
  const capReg = new Map(reg);
  capReg.set("test.host_cap", {
    ...baseContract,
    componentId: "test.host_cap",
    requiredCapability: "cap.audio.render",
  });
  const capGraph: PatchGraph = {
    timebase: TIMEBASE,
    nodes: [{ id: "m", kind: "processor", componentId: "test.host_cap", params: {} }],
    wires: [],
    modulations: [],
    seed: 1,
  };
  const capRes = executePatch({
    graph: capGraph,
    registry: capReg,
    grants: [],
    steps: 1,
    inputs: new Map([["m.a", [0]], ["m.b", [0]]]),
  });
  assert.equal(capRes.ok, false);
  if (!capRes.ok) assert.equal(capRes.code, "UNAUTHORIZED_CAPABILITY");

  // Forged media handle refused
  const mh = new MediaHandleRegistry();
  const forged = { kind: "handle", id: "forged", domain: "audio", byteLength: 16, digest: "sha256:0000", sessionId: "other" };
  const handleGraph: PatchGraph = {
    timebase: TIMEBASE,
    nodes: [{ id: "m", kind: "processor", componentId: "baby.connect.mix_scalar", params: {} }],
    wires: [],
    modulations: [],
    seed: 1,
  };
  const handleRes = executePatch({
    graph: handleGraph,
    registry: reg,
    steps: 1,
    inputs: new Map([["m.a", [forged as unknown as number]], ["m.b", [0]]]),
    mediaHandles: { registry: mh, sessionId: "s1" },
  });
  assert.equal(handleRes.ok, false);
  if (!handleRes.ok) assert.equal(handleRes.code, "HANDLE_REFUSED");

  // AbortSignal cancellation
  const ac = new AbortController();
  ac.abort();
  const cancelRes = executePatch({ graph: handleGraph, registry: reg, steps: 2, signal: ac.signal });
  assert.equal(cancelRes.ok, false);
  if (!cancelRes.ok) assert.equal(cancelRes.code, "CANCELLED");

  // FileConnector path traversal refusal
  const ops: FileOperations = {
    async read() { return null; },
    async write() { return true; },
    async exists() { return false; },
    async list() { return []; },
  };
  const fc = new FileConnector(ops, { allowedPaths: ["/sandbox/project/"] });
  await fc.connect({ token: "host-token-1" });
  const badRead = await fc.readFile("/sandbox/project/../etc/passwd");
  assert.equal(badRead.ok, false);
  assert.match(badRead.error ?? "", /allowlist/i);
});

test("Browser + Node purity across src/core, src/host, src/stdlib, and src/baby", () => {
  const dirs = ["src/core", "src/host", "src/stdlib", "src/baby"];
  const forbidden = /\bfrom\s+["']node:|require\(["']node:|(?<![a-zA-Z0-9_])eval\s*\((?!s\))|\bnew\s+Function\b/;
  for (const dir of dirs) {
    const absDir = path.resolve(dir);
    const stack = [absDir];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
        const full = path.join(cur, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (entry.name.endsWith(".ts")) {
          const text = fs.readFileSync(full, "utf8");
          assert.equal(forbidden.test(text), false, `Purity violation in ${full}`);
        }
      }
    }
  }
});
