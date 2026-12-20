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
  connectBundleSection,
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

function buildHarmonicEngravingManifest() {
  const synthBase = getRegisteredContract(BABY_SOUND_CREATIVE_CONTRACTS, "baby.sound.synth_voice");
  const hatchBase = BABY_GRAPHICS_CONTRIBUTION.overlays["gfx.ink_hatch"]?.creative;
  if (!hatchBase) throw new Error("Missing registered baby.graphics.ink_hatch contract");

  const mathsPorts = {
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
  };
  const mathsOsc = {
    componentId: "baby.demo.harmonic_engraving.maths_osc_adapter",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex(
      JSON.stringify({
        id: "baby.demo.harmonic_engraving.maths_osc_adapter",
        version: "1.0.0",
        role: "damped_harmonic_oscillator_step_adapter",
        ports: mathsPorts,
        paramSchema: ["omega0", "gamma", "dtNum", "dtDen", "x0", "v0", "fieldCount", "disableModulation"],
      })
    )}`,
    framework: "maths",
    purpose: "Damped harmonic spiral oscillator adapter stepped at patch fps",
    status: "experimental",
    inputs: mathsPorts.inputs,
    outputs: mathsPorts.outputs,
    semanticControls: [],
    stateful: false,
    seedPolicy: "none",
  };

  const soundPorts = {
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
  const soundVoice = {
    ...synthBase,
    componentId: "baby.demo.harmonic_engraving.sound_brightness_adapter",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex(
      JSON.stringify({
        id: "baby.demo.harmonic_engraving.sound_brightness_adapter",
        version: "1.0.0",
        upstreamComponentId: synthBase.componentId,
        upstreamDigest: synthBase.implementationDigest,
        ports: soundPorts,
      })
    )}`,
    purpose: "Control-rate brightness adapter wrapping baby.sound.synth_voice",
    inputs: soundPorts.inputs,
    outputs: soundPorts.outputs,
  };

  const gfxPorts = {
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
  const gfxHatch = {
    ...hatchBase,
    componentId: "baby.demo.harmonic_engraving.graphics_tone_adapter",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex(
      JSON.stringify({
        id: "baby.demo.harmonic_engraving.graphics_tone_adapter",
        version: "1.0.0",
        upstreamComponentId: hatchBase.componentId,
        upstreamDigest: hatchBase.implementationDigest,
        ports: gfxPorts,
      })
    )}`,
    purpose: "Control-rate tone adapter wrapping baby.graphics.ink_hatch",
    inputs: gfxPorts.inputs,
    outputs: gfxPorts.outputs,
  };

  return [mathsOsc, soundVoice, gfxHatch];
}

export const HARMONIC_ENGRAVING_MANIFEST = buildHarmonicEngravingManifest();

function makeKernels(mathsSamples, disableModulation) {
  return new Map([
    [
      "baby.demo.harmonic_engraving.maths_osc_adapter",
      (_inputs, ctx) => {
        const idx = Math.min(ctx.step, mathsSamples.length - 1);
        const val = disableModulation ? 0 : (mathsSamples[idx] ?? 0);
        return new Map([["x", Math.max(-1, Math.min(1, val))]]);
      },
    ],
    [
      "baby.demo.harmonic_engraving.sound_brightness_adapter",
      (inputs) => {
        const b = Number(inputs.get("brightness") ?? 0.5);
        return new Map([["brightness_out", Math.max(0, Math.min(1, b))]]);
      },
    ],
    [
      "baby.demo.harmonic_engraving.graphics_tone_adapter",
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
  gfxParams = {},
}) {
  const width = Number(gfxParams.width ?? 512);
  const height = Number(gfxParams.height ?? 512);
  const heroFrameIndex = Number(gfxParams.heroFrameIndex ?? 72);
  const storyboardIntervalFrames = Number(gfxParams.storyboardIntervalFrames ?? 24);
  const storyboardCount = Number(gfxParams.storyboardCount ?? 8);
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

  const animFrameIndices = Array.from({ length: storyboardCount }, (_, i) => i * storyboardIntervalFrames);
  const storyboardFrames = animFrameIndices.map((f) => {
    const sc = buildFrameScene(f);
    const svg = gfxCall("gfx.art_svg", [{ kind: "art", width, height, background: "#f6f1e7", layers: [{ name: "plate", scene: sc }] }]);
    return { frameIndex: f, svg, sha256: sha256Hex(svg) };
  });

  const heroScene = buildFrameScene(heroFrameIndex);
  const heroArt = {
    kind: "art",
    width,
    height,
    background: "#f6f1e7",
    layers: [{ name: "engraving_plate", scene: heroScene }],
  };
  const heroSvg = gfxCall("gfx.art_svg", [heroArt]);
  const eyesReport = gfxCall("gfx.analyse_scene", [heroScene, "harmonic_engraving"]);
  const previewHost = createBabyGraphicsPreviewHost();
  previewHost.executors["gfx.render_art_preview_png"](["harmonic_engraving", heroArt, width, height]);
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
    samplingMode: "storyboard_1s_interval_8_of_192_frames",
    storyboardFrames,
    scoreEars,
    audioEars,
    eyesReport,
    totalAudioFrames: renderedSound.totalFrames,
  };
}

function collectTraces(graph, registry, kernels, steps) {
  const brightnessTrace = [];
  const toneTrace = [];
  const observedKernels = new Map(kernels);
  const origSound = kernels.get("baby.demo.harmonic_engraving.sound_brightness_adapter");
  const origGfx = kernels.get("baby.demo.harmonic_engraving.graphics_tone_adapter");
  observedKernels.set("baby.demo.harmonic_engraving.sound_brightness_adapter", (inputs, ctx) => {
    const out = origSound(inputs, ctx);
    brightnessTrace.push(Number(out.get("brightness_out") ?? 0.5));
    return out;
  });
  observedKernels.set("baby.demo.harmonic_engraving.graphics_tone_adapter", (inputs, ctx) => {
    const out = origGfx(inputs, ctx);
    toneTrace.push(Number(out.get("tone_out") ?? 0.35));
    return out;
  });
  const res = executePatch({ graph, registry, kernels: observedKernels, steps });
  return { res, brightnessTrace, toneTrace };
}

function computeMathsArtifacts(params, steps, seed) {
  const omega0 = Number(params.omega0 ?? 2.4);
  const gamma = Number(params.gamma ?? 0.06);
  const dtNum = Number(params.dtNum ?? 1);
  const dtDen = Number(params.dtDen ?? 24);
  const x0 = Number(params.x0 ?? 1.0);
  const v0 = Number(params.v0 ?? 0.0);
  const fieldCount = Number(params.fieldCount ?? 64);

  const traj = runOscillator({ omega0, gamma, dt: dtNum / dtDen, x0, v0 }, steps);
  const mathsSignal = oscControlSignal(traj);
  const field = {
    op: "add",
    args: [
      { op: "mul", args: [{ op: "coord", args: [0] }, { op: "coord", args: [0] }] },
      { op: "mul", args: [{ op: "coord", args: [1] }, { op: "coord", args: [1] }] },
    ],
  };
  const fieldSamples = sampleFieldLowDisc(field, 2, {
    count: fieldCount,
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
  return { traj, mathsSignal, fieldSamples, mathsReport };
}

/**
 * Self-contained portable replay: renders Harmonic Engraving strictly from a
 * saved cartridge (JSON string or parsed SimonCartridge) with zero outer
 * in-memory state.
 */
export function renderHarmonicEngravingFromCartridge(cartridgeInput) {
  const freshReg = connectRegistry(buildHarmonicEngravingManifest());
  const reopened = importBabyProject(cartridgeInput, { registry: freshReg });
  if (!reopened.ok) {
    throw new Error(`${reopened.code}: ${reopened.message}`);
  }

  const seed = reopened.state.seed;
  const timebase = reopened.state.timebase;
  const steps = reopened.state.render?.steps ?? 192;
  const mathsNode = reopened.graph.nodes.find((n) => n.id === "maths_osc");
  const gfxNode = reopened.graph.nodes.find((n) => n.id === "gfx_hatch");
  const mathsParams = mathsNode?.params ?? {};
  const gfxParams = gfxNode?.params ?? {};
  const disableModulation = Number(mathsParams.disableModulation ?? 0) !== 0;

  const { traj, mathsSignal, fieldSamples, mathsReport } = computeMathsArtifacts(mathsParams, steps, seed);
  const freshKernels = makeKernels(mathsSignal.samples, disableModulation);
  const reBrightness = [];
  const reTone = [];
  const origS = freshKernels.get("baby.demo.harmonic_engraving.sound_brightness_adapter");
  const origG = freshKernels.get("baby.demo.harmonic_engraving.graphics_tone_adapter");
  freshKernels.set("baby.demo.harmonic_engraving.sound_brightness_adapter", (inputs, ctx) => {
    const out = origS(inputs, ctx);
    reBrightness.push(Number(out.get("brightness_out") ?? 0.5));
    return out;
  });
  freshKernels.set("baby.demo.harmonic_engraving.graphics_tone_adapter", (inputs, ctx) => {
    const out = origG(inputs, ctx);
    reTone.push(Number(out.get("tone_out") ?? 0.35));
    return out;
  });

  const rerun = runBabyProject(reopened, { registry: freshReg, kernels: freshKernels });
  if (!rerun.ok) {
    throw new Error(`${rerun.code}: ${rerun.message}`);
  }

  const media = renderMediaFromTraces({
    seed,
    timebase,
    traj,
    fieldSamples,
    brightnessTrace: reBrightness,
    toneTrace: reTone,
    gfxParams,
  });

  return {
    ok: true,
    seed,
    timebase,
    steps,
    traceHash: rerun.traceHash,
    pins: reopened.state.babyPins,
    media,
    reports: {
      maths: toSimonAnalysisReport(mathsReport),
      soundScore: toSimonAnalysisReport(media.scoreEars),
      soundAudio: toSimonAnalysisReport(media.audioEars),
      graphicsEyes: media.eyesReport,
      connect: connectBundleSection(reopened.graph, freshReg),
    },
  };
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
  const mathsParams = {
    omega0: 2.4,
    gamma: 0.06,
    dtNum: 1,
    dtDen: 24,
    x0: 1.0,
    v0: 0.0,
    fieldCount: 64,
    disableModulation: disableModulation ? 1 : 0,
  };
  const gfxParams = {
    tone: 0.35,
    width: 512,
    height: 512,
    heroFrameIndex: 72,
    storyboardIntervalFrames: 24,
    storyboardCount: 8,
  };

  // 1. Baby Maths: Damped spiral + R2 low-discrepancy SDF samples
  const { traj, mathsSignal, fieldSamples, mathsReport } = computeMathsArtifacts(mathsParams, 192, seed);

  // 2. Baby Connect: Distinct versioned manifest adapters, explicit adapter, modulation route, and execution
  const components = buildHarmonicEngravingManifest();
  const reg = connectRegistry(components);
  const rawGraph = {
    nodes: [
      { id: "maths_osc", componentId: "baby.demo.harmonic_engraving.maths_osc_adapter", kind: "processor", params: mathsParams },
      {
        id: "sound_voice",
        componentId: "baby.demo.harmonic_engraving.sound_brightness_adapter",
        kind: "processor",
        params: { brightness: 0.5, scorePreset: "four_bar_demo", tuning: "12-edo" },
      },
      { id: "gfx_hatch", componentId: "baby.demo.harmonic_engraving.graphics_tone_adapter", kind: "processor", params: gfxParams, seed },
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
    gfxParams,
  });

  // 3. Save & reopen strictly from serialized cartridge JSON with zero outer state
  const exported = exportBabyProject({
    graph: repaired.graph,
    registry: reg,
    title: "Harmonic Engraving",
    render: { steps: 192 },
  });
  if (!exported.ok) throw new Error(`Export failed: ${exported.code} ${exported.message}`);

  const reopened = renderHarmonicEngravingFromCartridge(JSON.stringify(exported.cartridge));

  const handleRegistry = new MediaHandleRegistry();
  handleRegistry.register("audio", "harmonic-engraving-session", media.wav.length, {
    sampleRate: timebase.sampleRate,
    frames: media.totalAudioFrames,
  });
  handleRegistry.register("raster", "harmonic-engraving-session", media.png.length, {
    width: gfxParams.width,
    height: gfxParams.height,
  });

  const storyboardMatches =
    media.storyboardFrames.length === reopened.media.storyboardFrames.length &&
    media.storyboardFrames.every((f, i) => f.sha256 === reopened.media.storyboardFrames[i]?.sha256);

  return {
    seed,
    timebase,
    frames: 192,
    steps: 192,
    connectTraceHash: primary.res.traceHash,
    reopenedTraceHash: reopened.traceHash,
    reloadMediaMatches:
      primary.res.traceHash === reopened.traceHash &&
      media.wavSha256 === reopened.media.wavSha256 &&
      media.midiSha256 === reopened.media.midiSha256 &&
      media.heroSvgSha256 === reopened.media.heroSvgSha256 &&
      media.pngSha256 === reopened.media.pngSha256 &&
      storyboardMatches,
    cartridge: exported.cartridge,
    media,
    hostHandles: {
      mediaHandlePolicy: "ephemeral_session_only",
      totalRegistryBytes: handleRegistry.totalBytes(),
    },
    reports: {
      maths: toSimonAnalysisReport(mathsReport),
      soundScore: toSimonAnalysisReport(media.scoreEars),
      soundAudio: toSimonAnalysisReport(media.audioEars),
      graphicsEyes: media.eyesReport,
      connect: connectBundleSection(repaired.graph, reg),
    },
  };
}
