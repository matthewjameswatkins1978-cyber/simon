/**
 * Reusable, genuinely patch-driven Harmonic Engraving 4-framework pipeline.
 *
 * Timeline: 120 BPM, 4/4 (quarter), 48 kHz audio, 24 fps video, 4 bars = 8.0 s = 192 frames [0..191].
 * Flow: Maths trajectory -> Connect patchbay (adapters + modulation) -> Sound & Graphics renderers -> Save/Reopen replay.
 */

import { sha256BytesHex, sha256Hex } from "../../../dist/src/core/hash.js";
import { makeRat } from "../../../dist/src/core/rational.js";
import { TYPE_NUM } from "../../../dist/src/core/types.js";
import {
  fromMathsAnalysisReport,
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
  executePatch,
  exportBabyProject,
  importBabyProject,
  repairWires,
  runBabyProject,
} from "../../../dist/src/baby/connect/index.js";
import {
  analyseScore,
  BABY_SOUND_CREATIVE_CONTRACTS,
  buildFourBarDemo,
  buildScore,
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
import { BABY_GRAPHICS_CONTRIBUTION } from "../../../dist/src/baby/graphics/index.js";
import { INK_FUNCTIONS } from "../../../dist/src/baby/graphics/ink.js";
import { PRESS_FUNCTIONS } from "../../../dist/src/baby/graphics/press.js";
import { GEOMETRY_FUNCTIONS } from "../../../dist/src/baby/graphics/geometry.js";
import { SVG_FUNCTIONS } from "../../../dist/src/baby/graphics/svg.js";
import { ANIMATION_FUNCTIONS } from "../../../dist/src/baby/graphics/animation.js";
import { EYES_FUNCTIONS } from "../../../dist/src/baby/graphics/eyes.js";
import { createBabyGraphicsPreviewHost } from "../../../dist/src/host/baby-graphics-preview.js";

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

function getRegisteredContract(list, componentId) {
  const found = list.find((c) => c.componentId === componentId);
  if (!found) throw new Error(`Missing registered component contract: ${componentId}`);
  return found;
}

function buildContracts() {
  const synthBase = getRegisteredContract(BABY_SOUND_CREATIVE_CONTRACTS, "baby.sound.synth_voice");
  const hatchBase = BABY_GRAPHICS_CONTRIBUTION.overlays["gfx.ink_hatch"]?.creative;
  if (!hatchBase) throw new Error("Missing registered baby.graphics.ink_hatch contract");

  const mathsOsc = {
    componentId: "baby.maths.oscillator",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex("1.0.0:baby.maths.oscillator")}`,
    framework: "maths",
    purpose: "Damped harmonic spiral oscillator stepped at patch fps",
    status: "experimental",
    inputs: [],
    outputs: [
      {
        name: "x",
        direction: "out",
        simonType: TYPE_NUM,
        signalKind: "control",
        rate: "control",
        unit: "bipolar",
        range: { min: -1, max: 1 },
        cardinality: "single",
        required: true,
      },
    ],
    semanticControls: [],
    stateful: false,
    seedPolicy: "none",
  };

  // Adapt registered synth_voice and ink_hatch ports cleanly for control-rate modulation
  const soundVoice = {
    ...synthBase,
    inputs: [
      {
        name: "brightness",
        direction: "in",
        simonType: TYPE_NUM,
        signalKind: "control",
        rate: "control",
        unit: "norm",
        range: { min: 0, max: 1, clamp: true },
        cardinality: "single",
        required: false,
        defaultValue: 0.5,
        modulatable: true,
      },
    ],
    outputs: [
      {
        name: "brightness_out",
        direction: "out",
        simonType: TYPE_NUM,
        signalKind: "control",
        rate: "control",
        unit: "norm",
        range: { min: 0, max: 1 },
        cardinality: "single",
        required: true,
      },
    ],
  };

  const gfxHatch = {
    ...hatchBase,
    inputs: [
      {
        name: "tone",
        direction: "in",
        simonType: TYPE_NUM,
        signalKind: "control",
        rate: "control",
        unit: "norm",
        range: { min: 0, max: 1, clamp: true },
        cardinality: "single",
        required: false,
        defaultValue: 0.35,
        modulatable: true,
      },
    ],
    outputs: [
      {
        name: "tone_out",
        direction: "out",
        simonType: TYPE_NUM,
        signalKind: "control",
        rate: "control",
        unit: "norm",
        range: { min: 0, max: 1 },
        cardinality: "single",
        required: true,
      },
    ],
  };

  return [mathsOsc, soundVoice, gfxHatch];
}

function makeKernels(mathsSamples, disableModulation) {
  return new Map([
    [
      "baby.maths.oscillator",
      (_inputs, ctx) => {
        const idx = Math.min(ctx.step, mathsSamples.length - 1);
        const val = disableModulation ? 0 : (mathsSamples[idx] ?? 0);
        return new Map([["x", Math.max(-1, Math.min(1, val))]]);
      },
    ],
    [
      "baby.sound.synth_voice",
      (inputs) => {
        const b = Number(inputs.get("brightness") ?? 0.5);
        return new Map([["brightness_out", Math.max(0, Math.min(1, b))]]);
      },
    ],
    [
      "baby.graphics.ink_hatch",
      (inputs) => {
        const t = Number(inputs.get("tone") ?? 0.35);
        return new Map([["tone_out", Math.max(0, Math.min(1, t))]]);
      },
    ],
  ]);
}

function renderMediaFromTraces({
  seed,
  timebase,
  traj,
  fieldSamples,
  brightnessTrace,
  toneTrace,
}) {
  // 1. Baby Sound at unified 120 BPM (4 bars = 16 quarter-beats = 8.0 s)
  const baseDemo = buildFourBarDemo();
  const score120 = buildScore(baseDemo.pattern, "12-edo", timebase.tempoBpm);

  // Modulate event velocity & timbre param from Connect-routed brightnessTrace by event timestamp
  const modulatedEvents = score120.events.map((ev) => {
    const startBeats = ev.onset.n / ev.onset.d;
    const startSec = startBeats * (60 / (timebase.tempoBpm.n / timebase.tempoBpm.d));
    const frameIdx = Math.min(brightnessTrace.length - 1, Math.max(0, Math.floor(startSec * timebase.fps)));
    const b = brightnessTrace[frameIdx] ?? 0.5;
    const scaledVel = Math.max(0.15, Math.min(1.0, ev.velocity * (0.65 + 0.7 * b)));
    return { ...ev, velocity: scaledVel, param: Math.max(0.05, Math.min(0.95, 0.2 + 0.6 * b)) };
  });
  const modulatedScore = { ...score120, events: modulatedEvents };

  const foldEvents = eventsForGraphicsFold(modulatedScore.events, "velocity");
  const scoreEars = analyseScore(modulatedScore);
  const midiBytes = encodeMidi(modulatedScore, timebase.ppq);

  const { bank, addSlot } = createSamplerBank();
  const drumSamples = factoryDrumSamples(timebase.sampleRate);
  for (const [slotId, pcm] of drumSamples.entries()) {
    addSlot({ id: slotId, sampleRate: timebase.sampleRate, channels: 1, rootMidi: 60, samples: pcm });
  }
  const soundGrants = {
    allowedCapabilities: new Set([BABY_RENDER_CAPABILITY]),
    allowedEffects: new Set(["audio_render"]),
    maxActions: 16,
    maxPayloadBytes: 64 * 1024 * 1024,
  };
  const renderedSound = renderBabyScore(modulatedScore, soundGrants, {
    sampleRate: timebase.sampleRate,
    samplerBank: bank,
  });
  const audioEars = analyseSamples(
    renderedSound.samples,
    renderedSound.sampleRate,
    renderedSound.clippedSamples
  );

  // 2. Baby Graphics animated frames + hero editorial engraving
  const spiralPoints = phasePlanePoints(traj);
  const orbitPts = spiralPoints.slice(0, 144).map(([x, v]) => ({
    x: Number((256 + x * 140).toFixed(2)),
    y: Number((256 + v * 62).toFixed(2)),
  }));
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
      x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, width: 0, height: 0, content: "", transform: "", points: [],
    };
  });

  const rotationTrack = [
    { beat: makeRat(0, 1), value: 0, ease: "cosine" },
    { beat: makeRat(16, 1), value: 180, ease: "linear" },
  ];
  const mandalaMotif = [{ x: 24, y: 0 }, { x: 42, y: 30 }, { x: 6, y: 30 }];
  const baseMandala = gfxCall("gfx.geometry_wallpaper", [mandalaMotif, "p6m", 52, 3, "#b45309", seed + 1]);

  const buildFrameScene = (frameIndex) => {
    const beat = makeRat(frameIndex * 16, 192);
    const rotDeg = gfxCall("gfx.beat_keyframe_value", [rotationTrack, timebase.tempoBpm, timebase.fps, beat]);
    const flash = gfxCall("gfx.event_fold_value", [foldEvents, timebase.tempoBpm, timebase.fps, beat]);
    const routedTone = toneTrace[Math.min(frameIndex, toneTrace.length - 1)] ?? 0.35;
    const hatchTone = Math.max(0.08, Math.min(0.88, routedTone * 0.7 + flash * 0.25));

    const rad = (rotDeg * Math.PI) / 180;
    const ca = Math.cos(rad);
    const sa = Math.sin(rad);
    const rotatedMandala = gfxCall("gfx.transform_scene", [
      baseMandala,
      {
        a: ca, b: sa, c: -sa, d: ca,
        tx: 256 - (ca * 130 - sa * 90),
        ty: 256 - (sa * 130 + ca * 90),
      },
    ]);

    const inkHatch = gfxCall("gfx.ink_hatch", [
      [{ x: 48, y: 76 }, { x: 464, y: 76 }, { x: 464, y: 436 }, { x: 48, y: 436 }],
      hatchTone,
      18,
      10,
      1.1,
      seed,
    ]);
    const woodcut = gfxCall("gfx.press_woodcut", [
      [{ x: 64, y: 376 }, { x: 448, y: 376 }, { x: 448, y: 424 }, { x: 64, y: 424 }],
      Math.max(0.15, Math.min(0.85, 0.3 + routedTone * 0.5)),
      4,
      -12,
      1.4,
      seed + 3,
    ]);
    const orbitRibbon = {
      shape: "polyline",
      points: orbitPts,
      stroke: "#0f172a",
      strokeWidth: Number((1.6 + routedTone * 1.4).toFixed(2)),
      fill: "none",
      opacity: 0.9,
      x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, r: 0, width: 0, height: 0, size: 0, content: "", transform: "",
    };

    return {
      kind: "scene",
      background: "#f6f1e7",
      elements: [
        ...inkHatch.elements,
        ...woodcut.elements,
        ...rotatedMandala.elements,
        orbitRibbon,
        ...sampleDots,
        {
          shape: "text",
          x: 48,
          y: 48,
          content: `HARMONIC ENGRAVING // FRAME ${String(frameIndex).padStart(3, "0")}`,
          fill: "#0f172a",
          stroke: "none",
          size: 14,
          strokeWidth: 0,
          opacity: 0.92,
          cx: 0, cy: 0, r: 0, width: 0, height: 0, transform: "", points: [],
        },
      ],
    };
  };

  const animFrameIndices = [0, 24, 48, 72, 96, 120, 144, 168];
  const frames = animFrameIndices.map((f) => {
    const sc = buildFrameScene(f);
    const svg = gfxCall("gfx.art_svg", [{ kind: "art", width: 512, height: 512, background: "#f6f1e7", layers: [{ name: "plate", scene: sc }] }]);
    return { frameIndex: f, svg, sha256: sha256Hex(svg) };
  });

  const heroScene = buildFrameScene(72);
  const heroArt = {
    kind: "art",
    width: 512,
    height: 512,
    background: "#f6f1e7",
    layers: [{ name: "engraving_plate", scene: heroScene }],
  };
  const heroSvg = gfxCall("gfx.art_svg", [heroArt]);
  const eyesReport = gfxCall("gfx.analyse_scene", [heroScene, "harmonic_engraving"]);
  const previewHost = createBabyGraphicsPreviewHost();
  previewHost.executors["gfx.render_art_preview_png"](["harmonic_engraving", heroArt, 512, 512]);
  const pngBytes = previewHost.artifacts.get("harmonic_engraving").png;

  return {
    wav: renderedSound.wav,
    wavSha256: sha256BytesHex(renderedSound.wav),
    midi: midiBytes,
    midiSha256: sha256BytesHex(midiBytes),
    heroSvg,
    heroSvgSha256: sha256Hex(heroSvg),
    png: pngBytes,
    pngSha256: sha256BytesHex(pngBytes),
    frames,
    scoreEars,
    audioEars,
    eyesReport,
    totalAudioFrames: renderedSound.totalFrames,
  };
}

function collectTraces(graph, registry, kernels, steps) {
  const brightnessTrace = [];
  const toneTrace = [];
  // Step-by-step capture via executePatch over prefixes [1..steps] would be O(N^2);
  // instead run single executePatch over full 192 steps AND capture per-step outputs via a small observer wrapper.
  const observedKernels = new Map(kernels);
  const origSound = kernels.get("baby.sound.synth_voice");
  const origGfx = kernels.get("baby.graphics.ink_hatch");
  observedKernels.set("baby.sound.synth_voice", (inputs, ctx) => {
    const out = origSound(inputs, ctx);
    brightnessTrace.push(Number(out.get("brightness_out") ?? 0.5));
    return out;
  });
  observedKernels.set("baby.graphics.ink_hatch", (inputs, ctx) => {
    const out = origGfx(inputs, ctx);
    toneTrace.push(Number(out.get("tone_out") ?? 0.35));
    return out;
  });
  const res = executePatch({ graph, registry, kernels: observedKernels, steps });
  return { res, brightnessTrace, toneTrace };
}

export function runHarmonicEngravingPipeline(options = {}) {
  const seed = options.seed ?? 42;
  const disableModulation = Boolean(options.disableModulation);
  const timebase = {
    tempoBpm: makeRat(120, 1),
    meter: { num: 4, den: 4, beatUnit: "quarter" },
    ppq: 960,
    sampleRate: 48000,
    fps: 24,
  };

  // 1. Baby Maths: Damped spiral + R2 low-discrepancy SDF samples
  const traj = runOscillator({ omega0: 2.4, gamma: 0.06, dt: 1 / 24, x0: 1.0, v0: 0.0 }, 192);
  const mathsSignal = oscControlSignal(traj);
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
    indexBase: seed,
  });
  const rawMathsReport = explainTrajectory(traj);
  const xs = traj.xs;
  const peakAbsX = xs.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const mathsReport = fromMathsAnalysisReport(rawMathsReport, {
    steps: { value: xs.length, unit: "step", precision: "exact" },
    durationSec: { value: xs.length * traj.dt, unit: "sec", precision: "approximate" },
    initialX: { value: xs[0] ?? 0, unit: "none", precision: "exact" },
    finalX: { value: xs[xs.length - 1] ?? 0, unit: "none", precision: "approximate" },
    peakAbsX: { value: peakAbsX, unit: "none", precision: "approximate" },
    decayRatio: { value: peakAbsX > 0 ? Math.abs(xs[xs.length - 1] ?? 0) / peakAbsX : 0, unit: "ratio", precision: "approximate" },
  });

  // 2. Baby Connect: Real registered components, explicit adapter, modulation route, and execution
  const components = buildContracts();
  const reg = connectRegistry(components);
  const rawGraph = {
    nodes: [
      { id: "maths_osc", componentId: "baby.maths.oscillator", kind: "processor", params: {} },
      { id: "sound_voice", componentId: "baby.sound.synth_voice", kind: "processor", params: { brightness: 0.5 } },
      { id: "gfx_hatch", componentId: "baby.graphics.ink_hatch", kind: "processor", params: { tone: 0.35 }, seed },
    ],
    wires: disableModulation
      ? []
      : [{ id: "w_ms", fromNode: "maths_osc", fromPort: "x", toNode: "sound_voice", toPort: "brightness" }],
    modulations: disableModulation
      ? []
      : [
          {
            id: "mod_spiral_to_tone",
            source: { nodeId: "maths_osc", port: "x" },
            target: { nodeId: "gfx_hatch", port: "tone" },
            mode: "bipolar_scale",
            depth: 0.35,
            outRange: { min: 0.12, max: 0.88 },
            clamp: true,
          },
        ],
    timebase,
    seed,
  };

  const kernels = makeKernels(mathsSignal.samples, disableModulation);
  const repaired = disableModulation
    ? { ok: true, graph: rawGraph }
    : repairWires(rawGraph, [{ wireId: "w_ms", adapterIds: ["bipolar_to_norm"] }], reg);
  if (!repaired.ok) throw new Error(`Repair failed: ${JSON.stringify(repaired.diagnostics)}`);

  const primary = collectTraces(repaired.graph, reg, kernels, 192);
  if (!primary.res.ok) throw new Error(`Connect execution failed: ${primary.res.code} ${primary.res.message}`);

  const media = renderMediaFromTraces({
    seed,
    timebase,
    traj,
    fieldSamples,
    brightnessTrace: primary.brightnessTrace,
    toneTrace: primary.toneTrace,
  });

  // 3. Save & reopen in a FRESH registry and FRESH kernels, then re-render media
  const exported = exportBabyProject({
    graph: repaired.graph,
    registry: reg,
    title: "Harmonic Engraving",
    render: { steps: 192 },
  });
  if (!exported.ok) throw new Error(`Export failed: ${exported.code} ${exported.message}`);

  const freshReg = connectRegistry(buildContracts());
  const reopened = importBabyProject(exported.cartridge.initialState, { registry: freshReg });
  if (!reopened.ok) throw new Error(`Reopen failed: ${reopened.code} ${reopened.message}`);

  const freshKernels = makeKernels(mathsSignal.samples, disableModulation);
  const reBrightness = [];
  const reTone = [];
  const origS = freshKernels.get("baby.sound.synth_voice");
  const origG = freshKernels.get("baby.graphics.ink_hatch");
  freshKernels.set("baby.sound.synth_voice", (inputs, ctx) => {
    const out = origS(inputs, ctx);
    reBrightness.push(Number(out.get("brightness_out") ?? 0.5));
    return out;
  });
  freshKernels.set("baby.graphics.ink_hatch", (inputs, ctx) => {
    const out = origG(inputs, ctx);
    reTone.push(Number(out.get("tone_out") ?? 0.35));
    return out;
  });
  const rerun = runBabyProject(reopened, { registry: freshReg, kernels: freshKernels });
  if (!rerun.ok) throw new Error(`Reopened run failed: ${rerun.code} ${rerun.message}`);

  const reopenedMedia = renderMediaFromTraces({
    seed,
    timebase,
    traj,
    fieldSamples,
    brightnessTrace: reBrightness,
    toneTrace: reTone,
  });

  const handleRegistry = new MediaHandleRegistry();
  const wavHandle = handleRegistry.register("audio", "harmonic-engraving-session", media.wav.length, {
    sampleRate: timebase.sampleRate,
    frames: media.totalAudioFrames,
  });
  const pngHandle = handleRegistry.register("raster", "harmonic-engraving-session", media.png.length, {
    width: 512,
    height: 512,
  });

  return {
    seed,
    timebase,
    frames: 192,
    steps: 192,
    connectTraceHash: primary.res.traceHash,
    reopenedTraceHash: rerun.traceHash,
    reloadMediaMatches:
      media.wavSha256 === reopenedMedia.wavSha256 &&
      media.midiSha256 === reopenedMedia.midiSha256 &&
      media.heroSvgSha256 === reopenedMedia.heroSvgSha256 &&
      media.pngSha256 === reopenedMedia.pngSha256,
    cartridge: exported.cartridge,
    media,
    hostHandles: {
      wavHandleId: wavHandle.id,
      pngHandleId: pngHandle.id,
      totalRegistryBytes: handleRegistry.totalBytes(),
    },
    reports: {
      maths: toSimonAnalysisReport(mathsReport),
      soundScore: toSimonAnalysisReport(media.scoreEars),
      soundAudio: toSimonAnalysisReport(media.audioEars),
      graphicsEyes: media.eyesReport,
    },
  };
}
