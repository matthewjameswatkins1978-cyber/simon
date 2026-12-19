/**
 * SIMON-BABY-INTEGRATE-001 — Harmonic Engraving (Integrated 4-Framework Demo)
 *
 * Combines actual components from all four Simon Baby frameworks:
 *   1. Baby Maths    — damped harmonic spiral trajectory + R2 low-discrepancy SDF sampling
 *   2. Baby Connect  — typed patchbay, shared rational Timebase (120 BPM, 4/4, 48 kHz, 24 fps),
 *                      universal modulation, deterministic replay, simon.cartridge.v1 persistence
 *   3. Baby Sound    — 4-bar groovebox (global voicing + 12-bit sampler) + WAV/MIDI + Artificial Ears
 *   4. Baby Graphics — Ink/Press/Geometry editorial engraving driven by Maths + Sound + Artificial Eyes
 *
 * Deterministic (seed = 42). Run after `npm run build`:
 *   node examples/baby/harmonic_engraving/generate.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { sha256BytesHex, sha256Hex } from "../../../dist/src/core/hash.js";
import { makeRat } from "../../../dist/src/core/rational.js";
import { TYPE_NUM } from "../../../dist/src/core/types.js";
import {
  MediaHandleRegistry,
  toSimonAnalysisReport,
} from "../../../dist/src/baby/shared/index.js";
import {
  explainTrajectory,
  oscControlSignal,
  phasePlanePoints,
  runOscillator,
  sampleFieldLowDisc,
} from "../../../dist/src/baby/maths/index.js";
import {
  connectRegistry,
  createPatchGraph,
  runConnectDemo,
} from "../../../dist/src/baby/connect/index.js";
import {
  analyseScore,
  buildFourBarDemo,
  encodeMidi,
  eventsForGraphicsFold,
} from "../../../dist/src/baby/sound/index.js";
import {
  analyseSamples,
  BABY_RENDER_CAPABILITY,
  renderBabyScore,
} from "../../../dist/src/host/baby-sound-render.js";
import {
  createSamplerBank,
  factoryDrumSamples,
} from "../../../dist/src/host/baby-sound-sampler.js";
import { INK_FUNCTIONS } from "../../../dist/src/baby/graphics/ink.js";
import { PRESS_FUNCTIONS } from "../../../dist/src/baby/graphics/press.js";
import { GEOMETRY_FUNCTIONS } from "../../../dist/src/baby/graphics/geometry.js";
import { SVG_FUNCTIONS } from "../../../dist/src/baby/graphics/svg.js";
import { ANIMATION_FUNCTIONS } from "../../../dist/src/baby/graphics/animation.js";
import { EYES_FUNCTIONS } from "../../../dist/src/baby/graphics/eyes.js";
import { createBabyGraphicsPreviewHost } from "../../../dist/src/host/baby-graphics-preview.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "out");
fs.mkdirSync(outDir, { recursive: true });

const SEED = 42;
const TIMEBASE = {
  tempoBpm: makeRat(120, 1),
  meter: { num: 4, den: 4, beatUnit: "quarter" },
  ppq: 960,
  sampleRate: 48000,
  fps: 24,
};

// ---------------------------------------------------------------------------
// 1. Baby Maths: Damped harmonic spiral + R2 low-discrepancy field samples
// ---------------------------------------------------------------------------
const traj = runOscillator(
  { omega0: 2.4, gamma: 0.06, dt: 1 / 24, x0: 1.0, v0: 0.0 },
  192
);
const mathsSignal = oscControlSignal(traj);
const spiralPoints = phasePlanePoints(traj);
const field = {
  op: "add",
  args: [
    { op: "mul", args: [{ op: "coord", args: [0] }, { op: "coord", args: [0] }] },
    { op: "mul", args: [{ op: "coord", args: [1] }, { op: "coord", args: [1] }] },
  ],
};
const fieldSamples = sampleFieldLowDisc(field, 2, {
  count: 64,
  domain: { lo: [-1, -1], hi: [1, 1] },
  indexBase: SEED,
});
const mathsReport = explainTrajectory(traj);

// ---------------------------------------------------------------------------
// 2. Baby Sound: 4-bar groovebox + 12-bit sampler + Artificial Ears
// ---------------------------------------------------------------------------
const demoMusic = buildFourBarDemo();
const foldEvents = eventsForGraphicsFold(demoMusic.score.events, "velocity");
const scoreEars = analyseScore(demoMusic.score);
const midiBytes = encodeMidi(demoMusic.score, TIMEBASE.ppq);

const { bank, addSlot } = createSamplerBank();
const drumSamples = factoryDrumSamples(TIMEBASE.sampleRate);
for (const [slotId, pcm] of drumSamples.entries()) {
  addSlot({ id: slotId, sampleRate: TIMEBASE.sampleRate, channels: 1, rootMidi: 60, samples: pcm });
}

const soundGrants = {
  allowedCapabilities: new Set([BABY_RENDER_CAPABILITY]),
  allowedEffects: new Set(["audio_render"]),
  maxActions: 16,
  maxPayloadBytes: 64 * 1024 * 1024,
};
const renderedSound = renderBabyScore(demoMusic.score, soundGrants, {
  sampleRate: TIMEBASE.sampleRate,
  samplerBank: bank,
  seed: SEED,
});
const audioEars = analyseSamples(
  renderedSound.samples,
  renderedSound.sampleRate,
  renderedSound.clippedSamples
);

// ---------------------------------------------------------------------------
// 3. Baby Connect: Typed 4-framework patch, adapters, modulation & cartridge
// ---------------------------------------------------------------------------
const makePort = (spec) => ({
  simonType: TYPE_NUM,
  signalKind: "control",
  rate: "control",
  unit: "none",
  cardinality: "single",
  required: false,
  ...spec,
});
const makeContract = (framework, componentId, inputs, outputs) => ({
  componentId,
  version: "1.0.0",
  implementationDigest: `sha256:${sha256Hex(componentId)}`,
  framework,
  purpose: `Harmonic Engraving component ${componentId}`,
  status: "experimental",
  inputs,
  outputs,
  semanticControls: [],
  stateful: false,
  seedPolicy: "none",
});

const components = [
  makeContract(
    "maths",
    "baby.maths.spiral_lfo",
    [],
    [makePort({ name: "x", direction: "out", unit: "bipolar", range: { min: -1, max: 1 } })]
  ),
  makeContract(
    "sound",
    "baby.sound.groove_voice",
    [makePort({ name: "brightness", direction: "in", unit: "norm", range: { min: 0, max: 1, clamp: true }, modulatable: true })],
    [makePort({ name: "accent", direction: "out", unit: "norm", range: { min: 0, max: 1 } })]
  ),
  makeContract(
    "graphics",
    "baby.graphics.engraving_plate",
    [makePort({ name: "tone", direction: "in", unit: "norm", range: { min: 0, max: 1, clamp: true }, modulatable: true })],
    [makePort({ name: "out", direction: "out", unit: "norm", range: { min: 0, max: 1 } })]
  ),
];

const reg = connectRegistry(components);
const rawGraph = {
  nodes: [
    { id: "maths_osc", componentId: "baby.maths.spiral_lfo", kind: "processor", params: {} },
    { id: "sound_vox", componentId: "baby.sound.groove_voice", kind: "processor", params: { brightness: 0.48 } },
    { id: "gfx_plate", componentId: "baby.graphics.engraving_plate", kind: "processor", params: { tone: 0.5 } },
  ],
  wires: [
    { id: "w_ms", fromNode: "maths_osc", fromPort: "x", toNode: "sound_vox", toPort: "brightness" },
    { id: "w_sg", fromNode: "sound_vox", fromPort: "accent", toNode: "gfx_plate", toPort: "tone" },
  ],
  modulations: [
    {
      id: "mod_spiral_to_tone",
      source: { nodeId: "maths_osc", port: "x" },
      target: { nodeId: "gfx_plate", port: "tone" },
      mode: "bipolar_scale",
      depth: 0.25,
      outRange: { min: 0.15, max: 0.85 },
      clamp: true,
    },
  ],
  timebase: TIMEBASE,
  seed: SEED,
};

const kernels = new Map([
  [
    "baby.maths.spiral_lfo",
    (_inputs, ctx) => {
      const idx = Math.min(ctx.step, mathsSignal.samples.length - 1);
      return new Map([["x", Math.max(-1, Math.min(1, mathsSignal.samples[idx] ?? 0))]]);
    },
  ],
  [
    "baby.sound.groove_voice",
    (inputs, ctx) => {
      const b = Number(inputs.get("brightness") ?? 0.5);
      const ev = foldEvents[ctx.step % foldEvents.length];
      return new Map([["accent", Math.max(0, Math.min(1, 0.5 * b + 0.5 * (ev?.value ?? 0.5)))]]);
    },
  ],
  [
    "baby.graphics.engraving_plate",
    (inputs) => new Map([["out", Number(inputs.get("tone") ?? 0.5)]]),
  ],
]);

const connectResult = runConnectDemo({
  title: "Harmonic Engraving",
  registry: reg,
  graph: rawGraph,
  kernels,
  repairs: [{ wireId: "w_ms", adapterIds: ["bipolar_to_norm"] }],
  window: { durationSec: makeRat(8, 1) },
});
if (!connectResult.ok) {
  throw new Error(`Baby Connect failed: ${connectResult.code} ${connectResult.message}`);
}

// ---------------------------------------------------------------------------
// 4. Baby Graphics: Ink + Press + Geometry + SVG + PNG + Artificial Eyes
// ---------------------------------------------------------------------------
const GFX_ALL = [
  ...INK_FUNCTIONS,
  ...PRESS_FUNCTIONS,
  ...GEOMETRY_FUNCTIONS,
  ...SVG_FUNCTIONS,
  ...ANIMATION_FUNCTIONS,
  ...EYES_FUNCTIONS,
];
const gfxCall = (name, args) => {
  const fn = GFX_ALL.find((f) => f.name === name);
  if (!fn) throw new Error(`Missing graphics fn: ${name}`);
  return fn.impl(args, {});
};

// Build spiral curve points in 512x512 canvas
const cx = 256;
const cy = 256;
const orbitPts = spiralPoints.slice(0, 144).map(([x, v]) => ({
  x: Number((cx + x * 140).toFixed(2)),
  y: Number((cy + v * 62).toFixed(2)),
}));

const inkHatch = gfxCall("gfx.ink_hatch", [
  [{ x: 48, y: 76 }, { x: 464, y: 76 }, { x: 464, y: 436 }, { x: 48, y: 436 }],
  0.32,
  18,
  10,
  1.1,
  SEED,
]);
const woodcut = gfxCall("gfx.press_woodcut", [
  [{ x: 64, y: 376 }, { x: 448, y: 376 }, { x: 448, y: 424 }, { x: 64, y: 424 }],
  0.55,
  4,
  -12,
  1.4,
  SEED + 3,
]);
const mandala = gfxCall("gfx.geometry_wallpaper", [
  [{ x: 24, y: 0 }, { x: 42, y: 30 }, { x: 6, y: 30 }],
  "p6m",
  52,
  3,
  "#b45309",
  SEED + 1,
]);

// Spiral ribbon polyline driven by Baby Maths damped harmonic oscillator
const orbitRibbon = {
  shape: "polyline",
  points: orbitPts,
  stroke: "#0f172a",
  strokeWidth: 2.2,
  fill: "none",
  opacity: 0.9,
  x: 0,
  y: 0,
  x1: 0,
  y1: 0,
  x2: 0,
  y2: 0,
  cx: 0,
  cy: 0,
  r: 0,
  width: 0,
  height: 0,
  size: 0,
  content: "",
  transform: "",
};

// Overlay R2 field sample marks modulated by SDF radius
const sampleList = fieldSamples.samples ?? [];
const sampleDots = sampleList.slice(0, 32).map((s, i) => {
  const pt = s.point ?? [0.5, 0.5];
  const val = typeof s.value === "number" ? s.value : 0;
  return {
    shape: "circle",
    cx: Number((256 + pt[0] * 170).toFixed(2)),
    cy: Number((256 + pt[1] * 150).toFixed(2)),
    r: Number((1.8 + Math.max(0, 1 - Math.abs(val)) * 3.2).toFixed(2)),
    fill: i % 3 === 0 ? "#b45309" : "#334155",
    stroke: "none",
    strokeWidth: 0,
    opacity: 0.72,
    x: 0,
    y: 0,
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 0,
    width: 0,
    height: 0,
    content: "",
    transform: "",
    points: [],
  };
});

const baseScene = {
  kind: "scene",
  background: "#f6f1e7",
  elements: [
    ...inkHatch.elements,
    ...woodcut.elements,
    ...mandala.elements,
    orbitRibbon,
    ...sampleDots,
    {
      shape: "text",
      x: 48,
      y: 48,
      content: "HARMONIC ENGRAVING // SIMON BABY COLLECTION",
      fill: "#0f172a",
      stroke: "none",
      size: 14,
      strokeWidth: 0,
      opacity: 0.92,
      cx: 0,
      cy: 0,
      r: 0,
      width: 0,
      height: 0,
      transform: "",
      points: [],
    },
  ],
};

const art = {
  kind: "art",
  width: 512,
  height: 512,
  background: "#f6f1e7",
  layers: [
    { name: "engraving_plate", scene: baseScene },
  ],
};
const svgText = gfxCall("gfx.art_svg", [art]);
const eyesReport = gfxCall("gfx.analyse_scene", [baseScene, "harmonic_engraving"]);

const previewHost = createBabyGraphicsPreviewHost();
previewHost.executors["gfx.render_art_preview_png"](["harmonic_engraving", art, 512, 512]);
const pngArtifact = previewHost.artifacts.get("harmonic_engraving");
if (!pngArtifact) throw new Error("Missing rendered PNG artifact");
const pngBytes = pngArtifact.png;

// Register trusted host media handle (host-side only; never persisted in cartridge)
const handleRegistry = new MediaHandleRegistry();
const wavHandle = handleRegistry.register("audio", "harmonic-engraving-session", renderedSound.wav.length, {
  sampleRate: renderedSound.sampleRate,
  frames: renderedSound.totalFrames,
});
const pngHandle = handleRegistry.register("raster", "harmonic-engraving-session", pngBytes.length, {
  width: 512,
  height: 512,
});

// ---------------------------------------------------------------------------
// 5. Write Matthew-facing artifacts + analysis bundle
// ---------------------------------------------------------------------------
const wavPath = path.join(outDir, "harmonic_engraving.wav");
const midiPath = path.join(outDir, "harmonic_engraving.mid");
const svgPath = path.join(outDir, "harmonic_engraving.svg");
const pngPath = path.join(outDir, "harmonic_engraving.png");
const cartPath = path.join(outDir, "harmonic_engraving.cartridge.json");
const analysisPath = path.join(outDir, "analysis_bundle.json");

fs.writeFileSync(wavPath, renderedSound.wav);
fs.writeFileSync(midiPath, midiBytes);
fs.writeFileSync(svgPath, svgText, "utf8");
fs.writeFileSync(pngPath, pngBytes);
fs.writeFileSync(cartPath, JSON.stringify(connectResult.project.cartridge, null, 2), "utf8");

const bundle = {
  title: "Harmonic Engraving",
  seed: SEED,
  timebase: {
    tempoBpm: "120/1",
    meter: "4/4",
    sampleRate: TIMEBASE.sampleRate,
    fps: TIMEBASE.fps,
    frames: connectResult.frames,
    steps: connectResult.steps,
  },
  artifacts: {
    wav: { file: "out/harmonic_engraving.wav", bytes: renderedSound.wav.length, sha256: sha256BytesHex(renderedSound.wav) },
    midi: { file: "out/harmonic_engraving.mid", bytes: midiBytes.length, sha256: sha256BytesHex(midiBytes) },
    svg: { file: "out/harmonic_engraving.svg", bytes: Buffer.byteLength(svgText, "utf8"), sha256: sha256Hex(svgText) },
    png: { file: "out/harmonic_engraving.png", bytes: pngBytes.length, sha256: sha256BytesHex(pngBytes) },
    cartridge: {
      file: "out/harmonic_engraving.cartridge.json",
      reloadTraceMatches: connectResult.reloadTraceMatches,
      replayVerified: connectResult.replayVerified,
      connectTraceHash: connectResult.traceHash,
    },
  },
  hostHandles: {
    wavHandleId: wavHandle.id,
    pngHandleId: pngHandle.id,
    totalRegistryBytes: handleRegistry.totalBytes(),
  },
  reports: {
    maths: toSimonAnalysisReport(mathsReport),
    soundScore: toSimonAnalysisReport(scoreEars),
    soundAudio: toSimonAnalysisReport(audioEars),
    graphicsEyes: eyesReport,
    connectRouting: toSimonAnalysisReport(connectResult.analysis),
  },
};
fs.writeFileSync(analysisPath, JSON.stringify(bundle, null, 2), "utf8");

console.log(JSON.stringify({ ok: true, artifacts: bundle.artifacts }, null, 2));
