/**
 * SIMON-CONSOLIDATE-001 — Velvet Funk Revision B Integrated 4-Framework Pipeline
 *
 * Preserves Rev A (`examples/baby/velvet_funk/out/`) untouched and qualifies
 * Revision B (`velvetFunkRevBScore()`): shortened alternating keys stabs,
 * attenuated section-C keys under the high lead, and decisive final ensemble
 * hit, with Maths `sampleAtBeats` evaluated on Rev B's rational onset grid.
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
  sampleAtBeats,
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
  analyseHarmony,
  analyseScore,
  BABY_SOUND_CREATIVE_CONTRACTS,
  encodeMidi,
  eventsForGraphicsFold,
  velvetFunkRevBScore,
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

export function buildVelvetFunkRevBManifest() {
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
    componentId: "baby.demo.velvet_funk_revb.maths_trace_adapter",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex(
      JSON.stringify({
        id: "baby.demo.velvet_funk_revb.maths_trace_adapter",
        version: "1.0.0",
        role: "triangle_lfo_plus_adsr_breathe_plus_beat_sample",
        ports: mathsPorts,
      })
    )}`,
    framework: "maths",
    purpose: "Triangle LFO, ADSR breathing, and beat-domain sampler for Velvet Funk Rev B",
    status: "experimental",
    inputs: mathsPorts.inputs,
    outputs: mathsPorts.outputs,
    semanticControls: [],
    stateful: false,
    seedPolicy: "none",
  };

  const soundPorts = {
    inputs: synthBase.inputs.filter((p) => p.name === "brightness"),
    outputs: [
      {
        name: "score_fold",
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
    componentId: "baby.demo.velvet_funk_revb.sound_arrangement_adapter",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex(
      JSON.stringify({
        id: "baby.demo.velvet_funk_revb.sound_arrangement_adapter",
        version: "1.0.0",
        role: "velvet_funk_revb_score_adapter",
        ports: soundPorts,
      })
    )}`,
    framework: "sound",
    purpose: "Velvet Funk Rev B arrangement modulated by brightness control",
    status: "experimental",
    inputs: soundPorts.inputs,
    outputs: soundPorts.outputs,
    semanticControls: synthBase.semanticControls,
    stateful: false,
    seedPolicy: "none",
  };

  const gfxPorts = {
    inputs: hatchBase.inputs.filter((p) => p.name === "tone"),
    outputs: hatchBase.outputs,
  };
  const graphicsStage = {
    componentId: "baby.demo.velvet_funk_revb.graphics_stage_adapter",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex(
      JSON.stringify({
        id: "baby.demo.velvet_funk_revb.graphics_stage_adapter",
        version: "1.0.0",
        role: "velvet_funk_revb_graphics_stage",
        ports: gfxPorts,
      })
    )}`,
    framework: "graphics",
    purpose: "Velvet Funk Rev B engraved geometry & spiral stage",
    status: "experimental",
    inputs: gfxPorts.inputs,
    outputs: gfxPorts.outputs,
    semanticControls: hatchBase.semanticControls,
    stateful: false,
    seedPolicy: "required_explicit",
  };

  return [mathsTrace, soundArrangement, graphicsStage];
}

function computeMathsControls(params, steps, totalBeats, bpm) {
  const beatSec = 60 / bpm;
  const totalSec = totalBeats * beatSec;
  const dt = totalSec / steps;

  const lfo = lfoControl({
    waveform: "triangle",
    freqHz: (params.lfoCycles ?? 3) / totalSec,
    amp: 1,
    dt,
    steps: steps - 1,
    phaseTurns: 0.25,
  });
  const adsr = adsrControl({
    attackT: (params.adsrAttackBeats ?? 2) * beatSec,
    decayT: (params.adsrDecayBeats ?? 2) * beatSec,
    sustainT: (params.adsrSustainBeats ?? 24) * beatSec,
    releaseT: (params.adsrReleaseBeats ?? 8) * beatSec,
    sustain: params.adsrSustain ?? 0.85,
    dt,
    level: 1,
  });
  const traj = runOscillator({ omega0: 2.5, gamma: 0.35, dt: 1 / 64, x0: 1, v0: 0 }, 256);
  const spiralPairs = phasePlanePoints(traj);
  const mathsReport = fromMathsAnalysisReport(explainTrajectory(traj), {
    lfoPoints: { value: lfo.control.length, unit: "count", precision: "exact" },
    adsrPoints: { value: adsr.control.length, unit: "count", precision: "exact" },
  });

  const lfoSamples = Array.from({ length: steps }, (_, i) =>
    params.disableModulation ? 0 : (lfo.control[Math.min(i, lfo.control.length - 1)]?.x ?? 0)
  );
  const adsrSamples = Array.from({ length: steps }, (_, i) =>
    adsr.control[Math.min(i, adsr.control.length - 1)]?.envelope ?? 1
  );

  return { lfo, lfoSamples, adsrSamples, spiralPairs, mathsReport };
}

function makeKernels(lfoSamples, disableModulation) {
  return new Map([
    [
      "baby.demo.velvet_funk_revb.maths_trace_adapter",
      (_inputs, ctx) => {
        const idx = Math.min(ctx.step, lfoSamples.length - 1);
        return new Map([["lfo", disableModulation ? 0 : lfoSamples[idx] ?? 0]]);
      },
    ],
    [
      "baby.demo.velvet_funk_revb.sound_arrangement_adapter",
      (inputs) => {
        const b = typeof inputs.get("brightness") === "number" ? inputs.get("brightness") : 0.5;
        return new Map([["score_fold", b]]);
      },
    ],
    [
      "baby.demo.velvet_funk_revb.graphics_stage_adapter",
      (inputs, ctx) => {
        const tone = typeof inputs.get("tone") === "number" ? inputs.get("tone") : 0.4;
        const scene = gfxCall("gfx.ink_hatch", [
          [
            { x: 0, y: 0 },
            { x: 160, y: 0 },
            { x: 160, y: 90 },
            { x: 0, y: 90 },
          ],
          Math.max(0.05, Math.min(0.95, tone)),
          28,
          14,
          1.2,
          (ctx.seed ?? 77) + ctx.step,
        ]);
        return new Map([["scene", scene]]);
      },
    ],
  ]);
}

function collectTraces(graph, registry, kernels, steps, dtMs) {
  const brightnessTrace = [];
  const toneTrace = [];
  const wrapped = new Map(kernels);
  const origSound = wrapped.get("baby.demo.velvet_funk_revb.sound_arrangement_adapter");
  const origGfx = wrapped.get("baby.demo.velvet_funk_revb.graphics_stage_adapter");
  wrapped.set("baby.demo.velvet_funk_revb.sound_arrangement_adapter", (inputs, ctx) => {
    const b = typeof inputs.get("brightness") === "number" ? inputs.get("brightness") : 0.5;
    brightnessTrace.push(b);
    return origSound(inputs, ctx);
  });
  wrapped.set("baby.demo.velvet_funk_revb.graphics_stage_adapter", (inputs, ctx) => {
    const t = typeof inputs.get("tone") === "number" ? inputs.get("tone") : 0.4;
    toneTrace.push(t);
    return origGfx(inputs, ctx);
  });

  const res = executePatch({
    graph,
    registry,
    kernels: wrapped,
    steps,
    dtMs,
    eventDelivery: "timestamp_gated_burst",
  });
  return { res, brightnessTrace, toneTrace };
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

function renderVelvetRevBMedia({
  seed,
  timebase,
  brightnessTrace,
  toneTrace,
  lfo,
  adsrSamples,
  spiralPairs,
  renderPreviewFrames = true,
}) {
  const { score } = velvetFunkRevBScore();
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
  const beatSamples = sampleAtBeats(lfo, {
    tempoBpm: { n: 98, d: 1 },
    beats: foldVel.map((e) => ({ n: Number(e.beat.n), d: Number(e.beat.d) })),
    mode: "linear-interp",
  });

  const scoreEars = analyseScore(modulatedScore);
  const harmonyEars = analyseHarmony(modulatedScore);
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
  const spectralSummary = analyzeSpectrum(Array.from(renderedSound.samples.slice(0, 4096)), {
    sampleRateHz: timebase.sampleRate,
    windowSize: 1024,
    topK: 4,
  });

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
    const foldVal = gfxCall("gfx.event_fold_value", [
      foldVel,
      timebase.tempoBpm,
      timebase.fps,
      qBeat,
    ]);
    const accentVal = gfxCall("gfx.event_fold_value", [
      foldAccent,
      timebase.tempoBpm,
      timebase.fps,
      qBeat,
    ]);
    const rotDeg = gfxCall("gfx.beat_keyframe_value", [
      rotationTrack,
      timebase.tempoBpm,
      timebase.fps,
      qBeat,
    ]);
    const tone = toneTrace[Math.min(frameIndex, toneTrace.length - 1)] ?? 0.5;
    const adsr = adsrSamples[Math.min(frameIndex, adsrSamples.length - 1)] ?? 1;

    const rad = (rotDeg * Math.PI) / 180;
    const a = Math.cos(rad);
    const b = Math.sin(rad);
    const tileRotated = gfxCall("gfx.transform_scene", [
      tile,
      { a, b, c: -b, d: a, tx: 438 - (a * 42 - b * 19), ty: 88 - (b * 42 + a * 19) },
    ]);
    const elements = [
      el({ shape: "rect", x: 0, y: 0, width: W, height: H, fill: PAPER, stroke: "none" }),
      el({ shape: "rect", x: 14, y: 14, width: W - 28, height: H - 28, stroke: INK, strokeWidth: 1.5 }),
      ...tileRotated.elements.slice(0, 12).map((e) => ({
        ...e,
        opacity: Number((0.18 + 0.35 * tone).toFixed(3)),
      })),
      el({ shape: "text", x: 28, y: 40, content: "VELVET FUNK REV B", size: 24, fill: INK }),
      el({
        shape: "text",
        x: 28,
        y: 60,
        content: `98 BPM · 9 BARS · BEAT ${upToBeat.toFixed(1)}/${totalBeats} · FINAL HIT`,
        size: 11,
        fill: RUST,
      }),
      el({ shape: "line", x1: X0, y1: BASE, x2: X0 + totalBeats * PX_PER_BEAT, y2: BASE, stroke: INK, strokeWidth: 1.2 }),
    ];

    for (let bar = 0; bar <= 9; bar++) {
      const bx = X0 + bar * 4 * PX_PER_BEAT;
      elements.push(
        el({
          shape: "line",
          x1: Number(bx.toFixed(2)),
          y1: BASE - 44,
          x2: Number(bx.toFixed(2)),
          y2: BASE + 16,
          stroke: INK,
          strokeWidth: bar % 2 === 0 ? 1.0 : 0.5,
          opacity: 0.4,
        })
      );
    }

    for (let i = 0; i < foldVel.length; i++) {
      const ev = foldVel[i];
      const b = ev.beat.n / ev.beat.d;
      if (b > upToBeat + 0.01) continue;
      const x = X0 + b * PX_PER_BEAT;
      const probe = beatSamples.probes[i];
      const modLift = probe ? probe.x * 12 : 0;
      const h = Math.max(8, ev.value * (58 + 26 * adsr) + modLift);
      const isAccent = foldAccent[i]?.value > 0.5;
      elements.push(
        el({
          shape: "line",
          x1: Number(x.toFixed(2)),
          y1: BASE,
          x2: Number(x.toFixed(2)),
          y2: Number((BASE - h).toFixed(2)),
          stroke: isAccent ? RUST : INK,
          strokeWidth: isAccent ? 2.6 : 1.5,
          opacity: Number((0.45 + 0.5 * tone).toFixed(3)),
        })
      );
    }

    const headX = X0 + upToBeat * PX_PER_BEAT;
    elements.push(
      el({
        shape: "line",
        x1: Number(headX.toFixed(2)),
        y1: BASE - 78,
        x2: Number(headX.toFixed(2)),
        y2: BASE + 18,
        stroke: RUST,
        strokeWidth: 2,
      })
    );

    const drawCount = Math.max(4, Math.floor((frameIndex / Math.max(1, totalFrames - 1)) * spiralPts.length));
    if (spiralPts.length >= 2) {
      elements.push(
        el({
          shape: "polyline",
          points: spiralPts.slice(0, drawCount),
          stroke: INK,
          strokeWidth: Number((1.2 + foldVal * 1.6).toFixed(2)),
          opacity: 0.85,
        })
      );
    }
    elements.push(
      el({
        shape: "circle",
        cx: 438,
        cy: 88,
        r: Number((10 + foldVal * 18 + accentVal * 6).toFixed(2)),
        stroke: RUST,
        strokeWidth: 2,
        opacity: Number((0.55 + 0.4 * adsr).toFixed(3)),
      })
    );
    elements.push(
      el({
        shape: "text",
        x: 28,
        y: H - 24,
        content: `SIMON BABY REV B · SEED ${seed} · FRAME ${frameIndex + 1}/${totalFrames}`,
        size: 10,
        fill: INK,
        opacity: 0.75,
      })
    );

    return {
      kind: "scene",
      background: PAPER,
      elements,
    };
  };

  const totalPreviewFrames = Math.round((totalBeats * (60 / tempoNum)) * timebase.fps);
  const heroFrameIndex = totalPreviewFrames - 1;
  const heroScene = buildSceneAtFrame(heroFrameIndex, totalPreviewFrames);
  const heroSvg = gfxCall("gfx.scene_svg", [heroScene, W, H]);
  const eyesReport = gfxCall("gfx.analyse_scene", [heroScene, "velvet_funk_revb_hero"]);

  const previewHost = createBabyGraphicsPreviewHost();
  const heroArt = {
    kind: "art",
    width: W,
    height: H,
    background: PAPER,
    layers: [{ name: "vf_revb", scene: heroScene }],
  };
  previewHost.executors["gfx.render_art_preview_png"]([
    "velvet_funk_revb_hero",
    heroArt,
    W,
    H,
  ]);
  const heroPng = previewHost.artifacts.get("velvet_funk_revb_hero").png;

  const previewFrames = [];
  if (renderPreviewFrames) {
    const PW = 384;
    const PH = 216;
    for (let f = 0; f < totalPreviewFrames; f++) {
      const sc = buildSceneAtFrame(f, totalPreviewFrames);
      const scaled = gfxCall("gfx.transform_scene", [sc, { a: PW / W, b: 0, c: 0, d: PH / H, tx: 0, ty: 0 }]);
      const art = { kind: "art", width: PW, height: PH, background: PAPER, layers: [{ name: "vf_revb", scene: scaled }] };
      const frameHost = createBabyGraphicsPreviewHost();
      const id = `vf_revb_${f}`;
      frameHost.executors["gfx.render_art_preview_png"]([id, art, PW, PH]);
      const png = frameHost.artifacts.get(id).png;
      previewFrames.push({
        frameIndex: f,
        png,
        sha256: sha256BytesHex(png),
      });
    }
  }

  const audioDurationSec = renderedSound.frames / renderedSound.sampleRate;
  const videoDurationSec = totalPreviewFrames / timebase.fps;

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
    scoreEars,
    harmonyEars,
    audioEars,
    spectralSummary,
    beatSamplesCount: beatSamples.probes.length,
    eyesReport,
    measuredTiming: {
      audioSampleRate: renderedSound.sampleRate,
      audioTotalFrames: renderedSound.frames,
      audioDurationSec,
      previewFps: timebase.fps,
      videoTotalFrames: totalPreviewFrames,
      videoDurationSec,
      avDeltaSec: Math.abs(audioDurationSec - videoDurationSec),
    },
  };
}

export function renderVelvetFunkRevBFromCartridge(cartridgeJson, options = {}) {
  const renderPreviewFrames = options.renderPreviewFrames ?? false;
  const freshReg = connectRegistry(buildVelvetFunkRevBManifest());
  const reopened = importBabyProject(cartridgeJson, { registry: freshReg });
  if (!reopened.ok) throw new Error(`Cartridge import failed: ${reopened.code} ${reopened.message}`);

  const mathsNode = reopened.graph.nodes.find((n) => n.id === "maths_trace");
  const mathsParams = mathsNode?.params ?? {};
  const steps = reopened.state.render.steps;
  const dtMs = reopened.state.render.dtMs;
  const timebase = reopened.graph.timebase;
  const seed = reopened.graph.seed;

  const { lfo, lfoSamples, adsrSamples, spiralPairs, mathsReport } = computeMathsControls(mathsParams, steps, 36, 98);
  const disableModulation = Boolean(mathsParams.disableModulation);
  const kernels = makeKernels(lfoSamples, disableModulation);
  const rerun = runBabyProject(reopened, { registry: freshReg, kernels });
  if (!rerun.ok) throw new Error(`Cartridge run failed: ${rerun.code} ${rerun.message}`);

  const traceCapture = collectTraces(reopened.graph, freshReg, kernels, steps, dtMs);
  const media = renderVelvetRevBMedia({
    seed,
    timebase,
    brightnessTrace: traceCapture.brightnessTrace,
    toneTrace: traceCapture.toneTrace,
    lfo,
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

export function runVelvetFunkRevBPipeline(options = {}) {
  const seed = options.seed ?? 77;
  const disableModulation = Boolean(options.disableModulation);
  const renderPreviewFrames = options.renderPreviewFrames ?? false;
  const previewFps = 10;
  const steps = 221;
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

  const { lfo, lfoSamples, adsrSamples, spiralPairs, mathsReport } = computeMathsControls(mathsParams, steps, 36, 98);
  const reg = connectRegistry(buildVelvetFunkRevBManifest());
  const rawGraph = {
    nodes: [
      { id: "maths_trace", componentId: "baby.demo.velvet_funk_revb.maths_trace_adapter", kind: "processor", params: mathsParams },
      { id: "sound_velvet", componentId: "baby.demo.velvet_funk_revb.sound_arrangement_adapter", kind: "processor", params: { brightness: 0.5 } },
      { id: "gfx_velvet", componentId: "baby.demo.velvet_funk_revb.graphics_stage_adapter", kind: "processor", params: { tone: 0.4 }, seed },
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

  const discovery = describePatch(rawGraph, reg);
  const repaired = disableModulation
    ? { ok: true, graph: rawGraph }
    : repairWires(rawGraph, [{ wireId: "w_lfo_sound", adapterIds: ["bipolar_to_norm"] }], reg);
  if (!repaired.ok) throw new Error(`Repair failed: ${JSON.stringify(repaired.diagnostics)}`);

  const kernels = makeKernels(lfoSamples, disableModulation);
  const primary = collectTraces(repaired.graph, reg, kernels, steps, 1000 / previewFps);
  if (!primary.res.ok) throw new Error(`Connect execution failed: ${primary.res.code} ${primary.res.message}`);

  const media = renderVelvetRevBMedia({
    seed,
    timebase,
    brightnessTrace: primary.brightnessTrace,
    toneTrace: primary.toneTrace,
    lfo,
    adsrSamples,
    spiralPairs,
    renderPreviewFrames,
  });

  const exported = exportBabyProject({
    graph: repaired.graph,
    registry: reg,
    title: "Velvet Funk — Revision B",
    render: { steps, dtMs: 1000 / previewFps },
  });
  if (!exported.ok) throw new Error(`Export failed: ${exported.code} ${exported.message}`);

  const reopened = renderVelvetFunkRevBFromCartridge(JSON.stringify(exported.cartridge), { renderPreviewFrames: false });

  const handleRegistry = new MediaHandleRegistry();
  handleRegistry.register("audio", "velvet-funk-revb-session", media.wav.length, {
    sampleRate: timebase.sampleRate,
    frames: media.measuredTiming.audioTotalFrames,
  });
  handleRegistry.register("raster", "velvet-funk-revb-session", media.heroPng.length, {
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
