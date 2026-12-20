/**
 * SIMON-BABY-INTEGRATE-004 — Velvet Funk Integrated 4-Framework Pipeline
 *
 * Demonstrates the complete creative workflow:
 *   discover -> compose -> connect -> inspect -> render -> save -> reopen -> modify -> replay
 *
 * Timeline: 98 BPM, 4/4, 9 bars = 36 quarter-beats (~22.0408 s), 48 kHz audio, 12 fps continuous video.
 * Reuses specialist engines directly:
 *   - Baby Maths: lfoControl, adsrControl, runOscillator, phasePlanePoints, analyzeSignal
 *   - Baby Sound: velvetFunkScore, analyseScore, encodeMidi, eventsForGraphicsFold, renderBabyScore, analyseSamples
 *   - Baby Graphics: gfx.ink_hatch, gfx.geometry_wallpaper, gfx.transform_scene, gfx.event_fold_value,
 *                    gfx.beat_keyframe_value, gfx.scene_svg, gfx.analyse_scene, createBabyGraphicsPreviewHost
 *   - Baby Connect: describePatch, repairWires, executePatch (timestamp_gated), connectBundleSection,
 *                   exportBabyProject, importBabyProject, runBabyProject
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
  adsrControl,
  analyzeSpectrum,
  explainTrajectory,
  lfoControl,
  phasePlanePoints,
  runOscillator,
} from "../../../dist/src/baby/maths/index.js";
import {
  connectBundleSection,
  connectRegistry,
  describePatch,
  executePatch,
  exportBabyProject,
  importBabyProject,
  repairWires,
  runBabyProject,
} from "../../../dist/src/baby/connect/index.js";
import {
  analyseScore,
  BABY_SOUND_CREATIVE_CONTRACTS,
  encodeMidi,
  eventsForGraphicsFold,
  velvetFunkScore,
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
import { GEOMETRY_FUNCTIONS } from "../../../dist/src/baby/graphics/geometry.js";
import { SVG_FUNCTIONS } from "../../../dist/src/baby/graphics/svg.js";
import { ANIMATION_FUNCTIONS } from "../../../dist/src/baby/graphics/animation.js";
import { EYES_FUNCTIONS } from "../../../dist/src/baby/graphics/eyes.js";
import { createBabyGraphicsPreviewHost } from "../../../dist/src/host/baby-graphics-preview.js";

const GFX_ALL = [
  ...INK_FUNCTIONS,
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

export function buildVelvetFunkManifest() {
  const synthBase = getRegisteredContract(BABY_SOUND_CREATIVE_CONTRACTS, "baby.sound.synth_voice");
  const hatchBase = BABY_GRAPHICS_CONTRIBUTION.overlays["gfx.ink_hatch"]?.creative;
  if (!hatchBase) throw new Error("Missing registered baby.graphics.ink_hatch contract");

  const mathsPorts = {
    inputs: [],
    outputs: [
      {
        name: "lfo",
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
  const mathsTrace = {
    componentId: "baby.demo.velvet_funk.maths_trace_adapter",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex(
      JSON.stringify({
        id: "baby.demo.velvet_funk.maths_trace_adapter",
        version: "1.0.0",
        role: "triangle_lfo_plus_adsr_breathe_adapter",
        ports: mathsPorts,
        paramSchema: ["lfoCycles", "adsrAttackBeats", "adsrDecayBeats", "adsrSustainBeats", "adsrReleaseBeats", "adsrSustain", "disableModulation"],
      })
    )}`,
    framework: "maths",
    purpose: "Triangle LFO & ADSR breathing driver stepped at Velvet Funk preview fps",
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
  const soundArrangement = {
    ...synthBase,
    componentId: "baby.demo.velvet_funk.sound_arrangement_adapter",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex(
      JSON.stringify({
        id: "baby.demo.velvet_funk.sound_arrangement_adapter",
        version: "1.0.0",
        upstreamComponentId: synthBase.componentId,
        upstreamDigest: synthBase.implementationDigest,
        ports: soundPorts,
      })
    )}`,
    purpose: "Velvet Funk 9-bar jazz-funk arrangement brightness adapter",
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
        defaultValue: 0.4,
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
  const gfxStage = {
    ...hatchBase,
    componentId: "baby.demo.velvet_funk.graphics_stage_adapter",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex(
      JSON.stringify({
        id: "baby.demo.velvet_funk.graphics_stage_adapter",
        version: "1.0.0",
        upstreamComponentId: hatchBase.componentId,
        upstreamDigest: hatchBase.implementationDigest,
        ports: gfxPorts,
      })
    )}`,
    purpose: "Velvet Funk printed-groove visual tone adapter",
    inputs: gfxPorts.inputs,
    outputs: gfxPorts.outputs,
  };

  return [mathsTrace, soundArrangement, gfxStage];
}

export const VELVET_FUNK_MANIFEST = buildVelvetFunkManifest();

function makeKernels(lfoSamples, disableModulation) {
  return new Map([
    [
      "baby.demo.velvet_funk.maths_trace_adapter",
      (_inputs, ctx) => {
        const idx = Math.min(ctx.step, lfoSamples.length - 1);
        const val = disableModulation ? 0 : (lfoSamples[idx] ?? 0);
        return new Map([["lfo", Math.max(-1, Math.min(1, val))]]);
      },
    ],
    [
      "baby.demo.velvet_funk.sound_arrangement_adapter",
      (inputs) => {
        const b = Number(inputs.get("brightness") ?? 0.5);
        return new Map([["brightness_out", Math.max(0, Math.min(1, b))]]);
      },
    ],
    [
      "baby.demo.velvet_funk.graphics_stage_adapter",
      (inputs) => {
        const t = Number(inputs.get("tone") ?? 0.4);
        return new Map([["tone_out", Math.max(0, Math.min(1, t))]]);
      },
    ],
  ]);
}

function computeMathsControls(params, steps, totalBeats, tempoNum) {
  const beatSec = 60 / tempoNum;
  const totalSec = totalBeats * beatSec;
  const dt = totalSec / steps;

  const lfoCycles = Number(params.lfoCycles ?? 3);
  const lfo = lfoControl({
    waveform: "triangle",
    freqHz: lfoCycles / totalSec,
    amp: 1,
    dt,
    steps: Math.max(1, steps - 1),
    phaseTurns: 0.25,
  });
  const adsr = adsrControl({
    attackT: Number(params.adsrAttackBeats ?? 2) * beatSec,
    decayT: Number(params.adsrDecayBeats ?? 2) * beatSec,
    sustainT: Number(params.adsrSustainBeats ?? 24) * beatSec,
    releaseT: Number(params.adsrReleaseBeats ?? 8) * beatSec,
    sustain: Number(params.adsrSustain ?? 0.85),
    dt,
    level: 1,
  });

  const spiralTraj = runOscillator({ omega0: 2.5, gamma: 0.35, dt: 1 / 128, x0: 1, v0: 0 }, 384);
  const spiralPairs = phasePlanePoints(spiralTraj);
  const rawMathsReport = explainTrajectory(spiralTraj);
  const xs = spiralTraj.xs;
  const peakAbsX = xs.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const mathsReport = fromMathsAnalysisReport(rawMathsReport, {
    steps: { value: steps, unit: "step", precision: "exact" },
    lfoCycles: { value: lfoCycles, unit: "none", precision: "exact" },
    peakAbsX: { value: peakAbsX, unit: "none", precision: "approximate" },
  });

  return {
    lfoSamples: lfo.control.map((p) => p.x),
    adsrSamples: adsr.control.map((p) => p.x),
    spiralPairs,
    mathsReport,
  };
}

const el = (fields) => ({
  shape: "circle",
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
  strokeWidth: 1.5,
  size: 14,
  opacity: 1,
  fill: "none",
  stroke: "none",
  content: "",
  transform: "",
  points: [],
  ...fields,
});

function gcd2(a, b) {
  return b === 0 ? Math.abs(a) : gcd2(b, a % b);
}

function beatRat(beatNum) {
  const n = Math.round(beatNum * 80);
  const g = gcd2(n, 80) || 1;
  return makeRat(n / g, 80 / g);
}

function renderVelvetMedia({
  seed,
  timebase,
  brightnessTrace,
  toneTrace,
  adsrSamples,
  spiralPairs,
  renderPreviewFrames = true,
}) {
  // 1. Baby Sound: 9-bar Velvet Funk arrangement modulated by Connect brightnessTrace
  const { score } = velvetFunkScore();
  const tempoNum = timebase.tempoBpm.n / timebase.tempoBpm.d;
  const totalBeats = score.totalBeats.n / score.totalBeats.d;

  const modulatedEvents = score.events.map((ev) => {
    const startBeats = ev.onset.n / ev.onset.d;
    const startSec = startBeats * (60 / tempoNum);
    const frameIdx = Math.min(brightnessTrace.length - 1, Math.max(0, Math.floor(startSec * timebase.fps)));
    const b = brightnessTrace[frameIdx] ?? 0.5;
    const scaledVel = Math.max(0.12, Math.min(1.0, ev.velocity * (0.7 + 0.6 * b)));
    return { ...ev, velocity: scaledVel, param: Math.max(0.05, Math.min(0.95, 0.2 + 0.6 * b)) };
  });
  const modulatedScore = { ...score, events: modulatedEvents };

  const foldVel = eventsForGraphicsFold(modulatedScore.events, "velocity");
  const foldAccent = eventsForGraphicsFold(modulatedScore.events, "accent");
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
  // Maths spectral analysis seam on rendered audio
  const spectralSummary = analyzeSpectrum(Array.from(renderedSound.samples.slice(0, 4096)), {
    sampleRateHz: timebase.sampleRate,
    windowSize: 1024,
    topK: 4,
  });

  // 2. Baby Graphics: Velvet Funk printed-groove hero + continuous synchronized frames (512x288 16:9)
  const W = 512;
  const H = 288;
  const PAPER = "#f2ece0";
  const INK = "#1a1410";
  const RUST = "#c24a22";
  const OCHRE = "#d98e32";
  const X0 = 32;
  const PX_PER_BEAT = (W - 96) / totalBeats;
  const BASE = 198;

  const tile = gfxCall("gfx.geometry_wallpaper", [
    [{ x: 11, y: 0 }, { x: 19, y: 13 }, { x: 3, y: 13 }],
    "p6m",
    28,
    3,
    OCHRE,
    seed + 98,
  ]);
  const rotationTrack = [
    { beat: makeRat(0, 1), value: 0, ease: "cosine" },
    { beat: makeRat(totalBeats, 1), value: 180, ease: "linear" },
  ];
  const spiralPts = spiralPairs.slice(0, 180).map(([x, v]) => ({
    x: Number((438 + x * 36).toFixed(2)),
    y: Number((88 + v * 18).toFixed(2)),
  }));

  const buildSceneAtFrame = (frameIndex, totalFrames) => {
    const tSec = frameIndex / timebase.fps;
    const upToBeat = Math.min(totalBeats, tSec * (tempoNum / 60));
    const qBeat = beatRat(upToBeat);
    const routedTone = toneTrace[Math.min(frameIndex, toneTrace.length - 1)] ?? 0.4;
    const breathe = adsrSamples[Math.min(frameIndex, adsrSamples.length - 1)] ?? 0.85;
    const foldTone = gfxCall("gfx.event_fold_value", [foldVel, timebase.tempoBpm, timebase.fps, qBeat]);
    const rotDeg = gfxCall("gfx.beat_keyframe_value", [rotationTrack, timebase.tempoBpm, timebase.fps, qBeat]);
    const rad = (rotDeg * Math.PI) / 180;
    const a = Math.cos(rad);
    const b = Math.sin(rad);

    const tilePlaced = gfxCall("gfx.transform_scene", [
      tile,
      { a, b, c: -b, d: a, tx: 438 - (a * 42 - b * 19), ty: 88 - (b * 42 + a * 19) },
    ]);

    const panel = gfxCall("gfx.ink_hatch", [
      [{ x: X0, y: 220 }, { x: X0 + totalBeats * PX_PER_BEAT, y: 220 }, { x: X0 + totalBeats * PX_PER_BEAT, y: 256 }, { x: X0, y: 256 }],
      Math.max(0.1, Math.min(0.85, 0.15 + routedTone * 0.45 + foldTone * 0.25)),
      5,
      10,
      1.0,
      seed + 42,
    ]);

    const marks = [
      el({ shape: "line", x1: X0, y1: BASE, x2: X0 + totalBeats * PX_PER_BEAT, y2: BASE, strokeWidth: 1.4, stroke: INK }),
    ];
    for (let bar = 0; bar <= 9; bar++) {
      const x = X0 + bar * 4 * PX_PER_BEAT;
      marks.push(el({ shape: "line", x1: x, y1: BASE, x2: x, y2: BASE + 6, strokeWidth: 1, stroke: INK, opacity: 0.7 }));
    }
    for (const e of foldVel) {
      const eb = e.beat.n / e.beat.d;
      if (eb > upToBeat + 1e-9) continue;
      const x = X0 + eb * PX_PER_BEAT;
      marks.push(el({
        shape: "line",
        x1: x,
        y1: BASE,
        x2: x,
        y2: BASE - (8 + e.value * 58),
        strokeWidth: 1.2,
        stroke: INK,
        opacity: 0.4 + e.value * 0.55,
      }));
      if (marks.length > 160) break;
    }
    for (const e of foldAccent) {
      const eb = e.beat.n / e.beat.d;
      if (eb > upToBeat + 1e-9) continue;
      const x = X0 + eb * PX_PER_BEAT;
      marks.push(el({ shape: "line", x1: x, y1: BASE, x2: x, y2: BASE - 94, strokeWidth: 2.2, stroke: RUST, opacity: 0.85 }));
      if (marks.length > 180) break;
    }

    const playheadX = X0 + upToBeat * PX_PER_BEAT;
    const drawCount = Math.max(2, Math.floor((frameIndex / Math.max(1, totalFrames - 1)) * spiralPts.length));

    return {
      kind: "scene",
      background: PAPER,
      elements: [
        ...panel.elements,
        ...tilePlaced.elements,
        ...marks,
        el({ shape: "polyline", points: spiralPts.slice(0, drawCount), stroke: INK, strokeWidth: Number((1.0 + breathe * 0.8).toFixed(2)), fill: "none", opacity: 0.85 }),
        el({ shape: "line", x1: playheadX, y1: 88, x2: playheadX, y2: BASE + 12, strokeWidth: 1.6, stroke: RUST, opacity: 0.9 }),
        el({ shape: "text", x: X0, y: 42, size: 22, content: "VELVET FUNK", fill: INK }),
        el({ shape: "text", x: X0, y: 60, size: 10, content: `98 BPM · 9 bars · beat ${upToBeat.toFixed(1)} / ${totalBeats} · frame ${frameIndex}/${totalFrames}`, fill: "#6b5d4d" }),
        el({ shape: "line", x1: X0, y1: 70, x2: X0 + 210, y2: 70, strokeWidth: 1.8, stroke: RUST }),
      ],
    };
  };

  const audioDurationSec = renderedSound.frames / timebase.sampleRate;
  const totalVideoFrames = Math.max(1, Math.round(audioDurationSec * timebase.fps));
  const videoDurationSec = totalVideoFrames / timebase.fps;
  const avDeltaSec = Math.abs(audioDurationSec - videoDurationSec);

  const heroScene = buildSceneAtFrame(totalVideoFrames - 1, totalVideoFrames);
  const heroSvg = gfxCall("gfx.scene_svg", [heroScene, W, H]);
  const eyesReport = gfxCall("gfx.analyse_scene", [heroScene, "velvet_funk_hero"]);
  const previewHost = createBabyGraphicsPreviewHost();
  const heroArt = {
    kind: "art",
    width: W,
    height: H,
    background: PAPER,
    layers: [{ name: "velvet_funk", scene: heroScene }],
  };
  previewHost.executors["gfx.render_art_preview_png"](["velvet_funk_hero", heroArt, W, H]);
  const heroPng = previewHost.artifacts.get("velvet_funk_hero").png;

  let previewFrames = [];
  if (renderPreviewFrames) {
    const PW = 384;
    const PH = 216;
    previewFrames = Array.from({ length: totalVideoFrames }, (_, f) => {
      const sc = buildSceneAtFrame(f, totalVideoFrames);
      const scaled = gfxCall("gfx.transform_scene", [sc, { a: PW / W, b: 0, c: 0, d: PH / H, tx: 0, ty: 0 }]);
      const art = { kind: "art", width: PW, height: PH, background: PAPER, layers: [{ name: "vf", scene: scaled }] };
      const frameHost = createBabyGraphicsPreviewHost();
      const id = `vf_f_${f}`;
      frameHost.executors["gfx.render_art_preview_png"]([id, art, PW, PH]);
      const png = frameHost.artifacts.get(id).png;
      return { frameIndex: f, png };
    });
  }

  return {
    wav: renderedSound.wav,
    wavSha256: sha256BytesHex(renderedSound.wav),
    midi: midiBytes,
    midiSha256: sha256BytesHex(midiBytes),
    heroSvg,
    heroSvgSha256: sha256Hex(heroSvg),
    heroPng,
    pngSha256: sha256BytesHex(heroPng),
    previewFrames,
    measuredTiming: {
      audioSampleRate: timebase.sampleRate,
      audioTotalFrames: renderedSound.frames,
      audioDurationSec,
      previewFps: timebase.fps,
      videoTotalFrames: totalVideoFrames,
      videoDurationSec,
      avDeltaSec,
    },
    scoreEars,
    audioEars,
    eyesReport,
    spectralSummary,
  };
}

function collectTraces(graph, registry, kernels, steps, dtMs, events) {
  const brightnessTrace = [];
  const toneTrace = [];
  const observedKernels = new Map(kernels);
  const origSound = kernels.get("baby.demo.velvet_funk.sound_arrangement_adapter");
  const origGfx = kernels.get("baby.demo.velvet_funk.graphics_stage_adapter");
  observedKernels.set("baby.demo.velvet_funk.sound_arrangement_adapter", (inputs, ctx) => {
    const out = origSound(inputs, ctx);
    brightnessTrace.push(Number(out.get("brightness_out") ?? 0.5));
    return out;
  });
  observedKernels.set("baby.demo.velvet_funk.graphics_stage_adapter", (inputs, ctx) => {
    const out = origGfx(inputs, ctx);
    toneTrace.push(Number(out.get("tone_out") ?? 0.4));
    return out;
  });
  const res = executePatch({
    graph,
    registry,
    kernels: observedKernels,
    steps,
    dtMs,
    events,
    eventDelivery: "timestamp_gated",
  });
  return { res, brightnessTrace, toneTrace };
}

/**
 * Self-contained portable replay strictly from saved cartridge JSON.
 */
export function renderVelvetFunkFromCartridge(cartridgeInput, options = {}) {
  const renderPreviewFrames = options.renderPreviewFrames ?? false;
  const freshReg = connectRegistry(buildVelvetFunkManifest());
  const reopened = importBabyProject(cartridgeInput, { registry: freshReg });
  if (!reopened.ok) {
    throw new Error(`${reopened.code}: ${reopened.message}`);
  }

  const seed = reopened.state.seed;
  const timebase = reopened.state.timebase;
  const steps = reopened.state.render?.steps ?? 265;
  const mathsNode = reopened.graph.nodes.find((n) => n.id === "maths_trace");
  const mathsParams = mathsNode?.params ?? {};
  const disableModulation = Number(mathsParams.disableModulation ?? 0) !== 0;
  const tempoNum = timebase.tempoBpm.n / timebase.tempoBpm.d;

  const { lfoSamples, adsrSamples, spiralPairs, mathsReport } = computeMathsControls(mathsParams, steps, 36, tempoNum);
  const freshKernels = makeKernels(lfoSamples, disableModulation);
  const reBrightness = [];
  const reTone = [];
  const origS = freshKernels.get("baby.demo.velvet_funk.sound_arrangement_adapter");
  const origG = freshKernels.get("baby.demo.velvet_funk.graphics_stage_adapter");
  freshKernels.set("baby.demo.velvet_funk.sound_arrangement_adapter", (inputs, ctx) => {
    const out = origS(inputs, ctx);
    reBrightness.push(Number(out.get("brightness_out") ?? 0.5));
    return out;
  });
  freshKernels.set("baby.demo.velvet_funk.graphics_stage_adapter", (inputs, ctx) => {
    const out = origG(inputs, ctx);
    reTone.push(Number(out.get("tone_out") ?? 0.4));
    return out;
  });

  const rerun = runBabyProject(reopened, { registry: freshReg, kernels: freshKernels });
  if (!rerun.ok) {
    throw new Error(`${rerun.code}: ${rerun.message}`);
  }

  const media = renderVelvetMedia({
    seed,
    timebase,
    brightnessTrace: reBrightness,
    toneTrace: reTone,
    adsrSamples,
    spiralPairs,
    renderPreviewFrames,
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

export function runVelvetFunkPipeline(options = {}) {
  const seed = options.seed ?? 77;
  const disableModulation = Boolean(options.disableModulation);
  const renderPreviewFrames = options.renderPreviewFrames ?? false;
  const previewFps = 10;
  const steps = 221; // round((36 * 60 / 98) * 10) = 220 frames (~22.04s)
  const timebase = {
    tempoBpm: makeRat(98, 1),
    meter: { num: 4, den: 4, beatUnit: "quarter" },
    ppq: 960,
    sampleRate: 48000,
    fps: previewFps,
  };
  const mathsParams = {
    lfoCycles: 3,
    adsrAttackBeats: 2,
    adsrDecayBeats: 2,
    adsrSustainBeats: 24,
    adsrReleaseBeats: 8,
    adsrSustain: 0.85,
    disableModulation: disableModulation ? 1 : 0,
  };

  const { lfoSamples, adsrSamples, spiralPairs, mathsReport } = computeMathsControls(mathsParams, steps, 36, 98);
  const reg = connectRegistry(buildVelvetFunkManifest());
  const rawGraph = {
    nodes: [
      { id: "maths_trace", componentId: "baby.demo.velvet_funk.maths_trace_adapter", kind: "processor", params: mathsParams },
      { id: "sound_velvet", componentId: "baby.demo.velvet_funk.sound_arrangement_adapter", kind: "processor", params: { brightness: 0.5 } },
      { id: "gfx_velvet", componentId: "baby.demo.velvet_funk.graphics_stage_adapter", kind: "processor", params: { tone: 0.4 }, seed },
    ],
    wires: disableModulation
      ? []
      : [{ id: "w_lfo_sound", fromNode: "maths_trace", fromPort: "lfo", toNode: "sound_velvet", toPort: "brightness" }],
    modulations: disableModulation
      ? []
      : [
          {
            id: "mod_lfo_to_tone",
            source: { nodeId: "maths_trace", port: "lfo" },
            target: { nodeId: "gfx_velvet", port: "tone" },
            mode: "bipolar_scale",
            depth: 0.4,
            outRange: { min: 0.12, max: 0.88 },
            clamp: true,
          },
        ],
    timebase,
    seed,
  };

  // Discover step: inspect rawGraph before repair using describePatch
  const discovery = describePatch(rawGraph, reg);

  const repaired = disableModulation
    ? { ok: true, graph: rawGraph }
    : repairWires(rawGraph, [{ wireId: "w_lfo_sound", adapterIds: ["bipolar_to_norm"] }], reg);
  if (!repaired.ok) throw new Error(`Repair failed: ${JSON.stringify(repaired.diagnostics)}`);

  const kernels = makeKernels(lfoSamples, disableModulation);
  const primary = collectTraces(repaired.graph, reg, kernels, steps, 1000 / previewFps);
  if (!primary.res.ok) throw new Error(`Connect execution failed: ${primary.res.code} ${primary.res.message}`);

  const media = renderVelvetMedia({
    seed,
    timebase,
    brightnessTrace: primary.brightnessTrace,
    toneTrace: primary.toneTrace,
    adsrSamples,
    spiralPairs,
    renderPreviewFrames,
  });

  const exported = exportBabyProject({
    graph: repaired.graph,
    registry: reg,
    title: "Velvet Funk",
    render: { steps, dtMs: 1000 / previewFps },
  });
  if (!exported.ok) throw new Error(`Export failed: ${exported.code} ${exported.message}`);

  const reopened = renderVelvetFunkFromCartridge(JSON.stringify(exported.cartridge), { renderPreviewFrames: false });

  const handleRegistry = new MediaHandleRegistry();
  handleRegistry.register("audio", "velvet-funk-session", media.wav.length, {
    sampleRate: timebase.sampleRate,
    frames: media.measuredTiming.audioTotalFrames,
  });
  handleRegistry.register("raster", "velvet-funk-session", media.heroPng.length, {
    width: 512,
    height: 288,
  });

  return {
    seed,
    timebase,
    steps,
    discovery,
    connectTraceHash: primary.res.traceHash,
    reopenedTraceHash: reopened.traceHash,
    reloadMediaMatches:
      primary.res.traceHash === reopened.traceHash &&
      media.wavSha256 === reopened.media.wavSha256 &&
      media.midiSha256 === reopened.media.midiSha256 &&
      media.heroSvgSha256 === reopened.media.heroSvgSha256 &&
      media.pngSha256 === reopened.media.pngSha256,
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
