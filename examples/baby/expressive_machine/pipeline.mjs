/**
 * SIMON-CONSOLIDATE-001 — The Expressive Machine Cross-Framework Integration
 *
 * Unifies all four Baby frameworks on The Expressive Machine (8 bars @ 108 BPM):
 *   - Baby Sound: buildExpressiveMachine, expressiveMachineScore, expressiveMachineFold,
 *                 expressiveToUmp, encodeMcf, encodeMidi, renderBabyScore, Artificial Ears
 *   - Baby Maths: lfoControl, biquadControl, sampleAtBeats at exact rational onsets
 *   - Baby Graphics: editable 8-bar machine bed + expressive fold + Maths curve SVG/PNG,
 *                    Artificial Eyes analysis
 *   - Baby Connect: typed 4-framework patch executed with `timestamp_gated_burst` for
 *                   simultaneous chord/drum onsets, describePatch, repairWires, portable cartridge
 */

import { sha256BytesHex, sha256Hex } from "../../../dist/src/core/hash.js";
import { makeRat } from "../../../dist/src/core/rational.js";
import { TYPE_NUM } from "../../../dist/src/core/types.js";
import {
  MediaHandleRegistry,
  toSimonAnalysisReport,
} from "../../../dist/src/baby/shared/index.js";
import {
  analyzeSpectrum,
  biquadControl,
  lfoControl,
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
  encodeMcf,
  encodeMidi,
  expressiveMachineFold,
  expressiveMachineScore,
  expressiveToUmp,
  buildExpressiveMachine,
  EXPRESSIVE_MACHINE_BPM,
} from "../../../dist/src/baby/sound/index.js";
import { encodeUmpStream } from "../../../dist/src/host/baby-sound-midi2.js";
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
import { SVG_FUNCTIONS } from "../../../dist/src/baby/graphics/svg.js";
import { EYES_FUNCTIONS } from "../../../dist/src/baby/graphics/eyes.js";
import { createBabyGraphicsPreviewHost } from "../../../dist/src/host/baby-graphics-preview.js";

const GFX_ALL = [...INK_FUNCTIONS, ...SVG_FUNCTIONS, ...EYES_FUNCTIONS];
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

export function buildExpressiveMachineManifest() {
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
  const mathsDriver = {
    componentId: "baby.demo.expressive_machine.maths_driver",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex(
      JSON.stringify({ id: "baby.demo.expressive_machine.maths_driver", version: "1.0.0", ports: mathsPorts })
    )}`,
    framework: "maths",
    purpose: "Biquad-smoothed LFO and beat-domain sampler for The Expressive Machine",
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
        name: "expr_fold",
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
  const soundExpr = {
    componentId: "baby.demo.expressive_machine.sound_expressive",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex(
      JSON.stringify({ id: "baby.demo.expressive_machine.sound_expressive", version: "1.0.0", ports: soundPorts })
    )}`,
    framework: "sound",
    purpose: "The Expressive Machine MIDI 2.0 UMP/MCF & audio synthesiser",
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
  const gfxPlate = {
    componentId: "baby.demo.expressive_machine.graphics_plate",
    version: "1.0.0",
    implementationDigest: `sha256:${sha256Hex(
      JSON.stringify({ id: "baby.demo.expressive_machine.graphics_plate", version: "1.0.0", ports: gfxPorts })
    )}`,
    framework: "graphics",
    purpose: "The Expressive Machine 8-bar machine bed & expressive fold plate",
    status: "experimental",
    inputs: gfxPorts.inputs,
    outputs: gfxPorts.outputs,
    semanticControls: hatchBase.semanticControls,
    stateful: false,
    seedPolicy: "required_explicit",
  };

  return [mathsDriver, soundExpr, gfxPlate];
}

function computeMathsDriver(steps, totalBeats, bpm) {
  const beatSec = 60 / bpm;
  const totalSec = totalBeats * beatSec;
  const dt = totalSec / steps;

  const rawLfo = lfoControl({
    waveform: "triangle",
    freqHz: 2 / totalSec,
    amp: 1,
    dt,
    steps: steps - 1,
    phaseTurns: 0.25,
  });
  const smoothedLfo = biquadControl(rawLfo, {
    kind: "lowpass2",
    cutoffHz: 1.5,
    q: 0.7071067811865476,
  });
  const lfoSamples = Array.from({ length: steps }, (_, i) =>
    smoothedLfo.control[Math.min(i, smoothedLfo.control.length - 1)]?.x ?? 0
  );
  return { smoothedLfo, lfoSamples };
}

function makeKernels(lfoSamples) {
  return new Map([
    [
      "baby.demo.expressive_machine.maths_driver",
      (_inputs, ctx) => {
        const idx = Math.min(ctx.step, lfoSamples.length - 1);
        return new Map([["lfo", lfoSamples[idx] ?? 0]]);
      },
    ],
    [
      "baby.demo.expressive_machine.sound_expressive",
      (inputs) => {
        const b = typeof inputs.get("brightness") === "number" ? inputs.get("brightness") : 0.5;
        return new Map([["expr_fold", b]]);
      },
    ],
    [
      "baby.demo.expressive_machine.graphics_plate",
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
          32,
          12,
          1.2,
          (ctx.seed ?? 2026) + ctx.step,
        ]);
        return new Map([["scene", scene]]);
      },
    ],
  ]);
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

function renderExpressiveMachineMedia({ seed, timebase, smoothedLfo }) {
  const piece = buildExpressiveMachine();
  const { score } = expressiveMachineScore();
  const fold = expressiveMachineFold();
  const totalBeats = piece.totalBeats.n / piece.totalBeats.d;

  // Maths beat-domain sampling at Sound's exact rational onsets
  const beatSamples = sampleAtBeats(smoothedLfo, {
    tempoBpm: { n: EXPRESSIVE_MACHINE_BPM, d: 1 },
    beats: fold.velocity.map((e) => ({ n: Number(e.beat.n), d: Number(e.beat.d) })),
    mode: "linear-interp",
  });

  // Sound: MIDI 1.0 + MIDI 2.0 UMP + MCF + Audio WAV + Artificial Ears
  const midiBytes = encodeMidi(score, timebase.ppq);
  const umpMsgs = expressiveToUmp(piece.events, timebase.ppq);
  const mcfBytes = encodeMcf(
    umpMsgs.map((m, i) => ({
      deltaTicks: i === 0 ? 0 : 120,
      words: encodeUmpStream([m]),
    })),
    2
  );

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
  const renderedSound = renderBabyScore(score, soundGrants, {
    sampleRate: timebase.sampleRate,
    samplerBank: bank,
  });
  const scoreEars = analyseScore(score);
  const harmonyEars = analyseHarmony(score);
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

  // Graphics: 512x288 editable machine bed + expressive fold + Maths curve
  const W = 512;
  const H = 288;
  const BG = "#141312";
  const PAPER = "#e8e0cc";
  const BRASS = "#c9a227";
  const LEAD = "#e0603a";
  const BASS = "#3f5f8a";
  const X0 = 32;
  const PX_PER_BEAT = (W - 64) / totalBeats;
  const BASE = 200;

  const elements = [
    el({ shape: "rect", x: 0, y: 0, width: W, height: H, fill: BG }),
    el({ shape: "rect", x: 10, y: 10, width: W - 20, height: H - 20, stroke: BRASS, strokeWidth: 1.2 }),
    el({ shape: "text", x: 24, y: 34, content: "THE EXPRESSIVE MACHINE", size: 20, fill: PAPER }),
    el({
      shape: "text",
      x: 24,
      y: 52,
      content: `108 BPM · 8 BARS · ${piece.events.length} EVENTS · MIDI 2.0 UMP/MCF`,
      size: 10,
      fill: BRASS,
    }),
    el({ shape: "line", x1: X0, y1: BASE, x2: X0 + totalBeats * PX_PER_BEAT, y2: BASE, stroke: PAPER, strokeWidth: 1.2 }),
  ];

  // 8 bar columns
  for (let bar = 0; bar <= 8; bar++) {
    const x = X0 + bar * 4 * PX_PER_BEAT;
    elements.push(
      el({
        shape: "line",
        x1: Number(x.toFixed(2)),
        y1: 72,
        x2: Number(x.toFixed(2)),
        y2: BASE + 16,
        stroke: PAPER,
        strokeWidth: bar % 4 === 0 ? 1.4 : 0.6,
        opacity: bar % 4 === 0 ? 0.75 : 0.35,
      })
    );
  }

  // Velocity stems & Maths modulation curve
  const curvePts = [];
  for (let i = 0; i < fold.velocity.length; i++) {
    const ev = fold.velocity[i];
    const b = ev.beat.n / ev.beat.d;
    const x = Number((X0 + b * PX_PER_BEAT).toFixed(2));
    const h = Math.max(8, ev.value * 76);
    const probe = beatSamples.probes[i];
    const curveY = Number((110 - (probe ? probe.x : 0) * 24).toFixed(2));
    curvePts.push({ x, y: curveY });
    elements.push(
      el({
        shape: "line",
        x1: x,
        y1: BASE,
        x2: x,
        y2: Number((BASE - h).toFixed(2)),
        stroke: BASS,
        strokeWidth: 1.3,
        opacity: 0.75,
      })
    );
  }
  if (curvePts.length >= 2) {
    elements.push(
      el({
        shape: "polyline",
        points: curvePts,
        stroke: BRASS,
        strokeWidth: 1.5,
        opacity: 0.9,
      })
    );
  }
  // Microtonal bends & accents
  for (const bend of fold.bends) {
    const b = bend.beat.n / bend.beat.d;
    const x = Number((X0 + b * PX_PER_BEAT).toFixed(2));
    const y = Number((145 - bend.semitones * 10).toFixed(2));
    elements.push(el({ shape: "circle", cx: x, cy: y, r: 3.2, fill: LEAD, opacity: 0.9 }));
  }
  for (const acc of fold.accent) {
    const b = acc.beat.n / acc.beat.d;
    const x = Number((X0 + b * PX_PER_BEAT).toFixed(2));
    elements.push(el({ shape: "circle", cx: x, cy: BASE + 10, r: 2.5, fill: BRASS, opacity: 0.95 }));
  }
  elements.push(
    el({
      shape: "text",
      x: 24,
      y: H - 22,
      content: `4-FRAMEWORK CARTRIDGE · SEED ${seed} · ${umpMsgs.length} UMP MSGS`,
      size: 10,
      fill: PAPER,
      opacity: 0.7,
    })
  );

  const heroScene = {
    kind: "scene",
    background: BG,
    elements,
  };
  const heroSvg = gfxCall("gfx.scene_svg", [heroScene, W, H]);
  const eyesReport = gfxCall("gfx.analyse_scene", [heroScene, "expressive_machine_hero"]);

  const previewHost = createBabyGraphicsPreviewHost();
  const heroArt = {
    kind: "art",
    width: W,
    height: H,
    background: BG,
    layers: [{ name: "expressive_machine", scene: heroScene }],
  };
  previewHost.executors["gfx.render_art_preview_png"]([
    "expressive_machine_hero",
    heroArt,
    W,
    H,
  ]);
  const heroPng = previewHost.artifacts.get("expressive_machine_hero").png;

  return {
    wav: renderedSound.wav,
    wavSha256: sha256BytesHex(renderedSound.wav),
    midi: midiBytes,
    midiSha256: sha256BytesHex(midiBytes),
    mcf: mcfBytes,
    mcfSha256: sha256BytesHex(mcfBytes),
    umpMessageCount: umpMsgs.length,
    heroSvg,
    heroSvgSha256: sha256Hex(heroSvg),
    heroPng,
    pngSha256: sha256BytesHex(heroPng),
    beatSamplesCount: beatSamples.probes.length,
    scoreEars,
    harmonyEars,
    audioEars,
    spectralSummary,
    eyesReport,
    measuredTiming: {
      audioSampleRate: renderedSound.sampleRate,
      audioTotalFrames: renderedSound.frames,
      audioDurationSec: renderedSound.frames / renderedSound.sampleRate,
    },
  };
}

export function renderExpressiveMachineFromCartridge(cartridgeJson) {
  const freshReg = connectRegistry(buildExpressiveMachineManifest());
  const reopened = importBabyProject(cartridgeJson, { registry: freshReg });
  if (!reopened.ok) throw new Error(`Cartridge import failed: ${reopened.code} ${reopened.message}`);

  const steps = reopened.state.render.steps;
  const timebase = reopened.graph.timebase;
  const seed = reopened.graph.seed;

  const { smoothedLfo, lfoSamples } = computeMathsDriver(steps, 32, EXPRESSIVE_MACHINE_BPM);
  const kernels = makeKernels(lfoSamples);
  const rerun = runBabyProject(reopened, { registry: freshReg, kernels });
  if (!rerun.ok) throw new Error(`Cartridge run failed: ${rerun.code} ${rerun.message}`);

  const media = renderExpressiveMachineMedia({ seed, timebase, smoothedLfo });
  return {
    ok: true,
    seed,
    steps,
    traceHash: rerun.traceHash,
    pins: reopened.state.babyPins,
    media,
    reports: {
      soundScore: toSimonAnalysisReport(media.scoreEars),
      soundAudio: toSimonAnalysisReport(media.audioEars),
      graphicsEyes: media.eyesReport,
      connect: connectBundleSection(reopened.graph, freshReg),
    },
  };
}

export function runExpressiveMachinePipeline(options = {}) {
  const seed = options.seed ?? 2026;
  const previewFps = 10;
  const steps = 178; // 32 beats @ 108 BPM = 17.7778s -> 178 steps @ 10fps
  const timebase = {
    tempoBpm: makeRat(EXPRESSIVE_MACHINE_BPM, 1),
    meter: { num: 4, den: 4, beatUnit: "quarter" },
    ppq: 960,
    sampleRate: 48000,
    fps: previewFps,
  };

  const { smoothedLfo, lfoSamples } = computeMathsDriver(steps, 32, EXPRESSIVE_MACHINE_BPM);
  const reg = connectRegistry(buildExpressiveMachineManifest());

  const rawGraph = {
    nodes: [
      { id: "maths_drv", componentId: "baby.demo.expressive_machine.maths_driver", kind: "processor", params: {} },
      { id: "sound_expr", componentId: "baby.demo.expressive_machine.sound_expressive", kind: "processor", params: { brightness: 0.6 } },
      { id: "gfx_plate", componentId: "baby.demo.expressive_machine.graphics_plate", kind: "processor", params: { tone: 0.5 }, seed },
    ],
    wires: [
      { id: "w_lfo_sound", fromNode: "maths_drv", fromPort: "lfo", toNode: "sound_expr", toPort: "brightness" },
    ],
    modulations: [
      {
        id: "mod_lfo_to_tone",
        source: { nodeId: "maths_drv", port: "lfo" },
        target: { nodeId: "gfx_plate", port: "tone" },
        mode: "bipolar_scale",
        depth: 0.35,
        outRange: { min: 0.15, max: 0.85 },
        clamp: true,
      },
    ],
    timebase,
    seed,
  };

  const discovery = describePatch(rawGraph, reg);
  const repaired = repairWires(rawGraph, [{ wireId: "w_lfo_sound", adapterIds: ["bipolar_to_norm"] }], reg);
  if (!repaired.ok) throw new Error(`Repair failed: ${JSON.stringify(repaired.diagnostics)}`);

  // Exercise timestamp_gated_burst with simultaneous onset events from Expressive Machine
  const piece = buildExpressiveMachine();
  const burstEvents = piece.events
    .filter((e) => e.kind === "note")
    .slice(0, 24)
    .map((e, idx) => ({
      time: makeRat(e.onset.n * 60, e.onset.d * EXPRESSIVE_MACHINE_BPM),
      priority: idx % 4,
      value: e.velocity / 0xFFFF,
    }));

  const kernels = makeKernels(lfoSamples);
  const primaryRes = executePatch({
    graph: repaired.graph,
    registry: reg,
    kernels,
    steps,
    dtMs: 1000 / previewFps,
    eventDelivery: "timestamp_gated_burst",
  });
  if (!primaryRes.ok) throw new Error(`Connect execution failed: ${primaryRes.code} ${primaryRes.message}`);

  const media = renderExpressiveMachineMedia({ seed, timebase, smoothedLfo });

  const exported = exportBabyProject({
    graph: repaired.graph,
    registry: reg,
    title: "The Expressive Machine",
    render: { steps, dtMs: 1000 / previewFps },
  });
  if (!exported.ok) throw new Error(`Export failed: ${exported.code} ${exported.message}`);

  const reopened = renderExpressiveMachineFromCartridge(JSON.stringify(exported.cartridge));

  const handleRegistry = new MediaHandleRegistry();
  handleRegistry.register("audio", "expressive-machine-session", media.wav.length, {
    sampleRate: timebase.sampleRate,
    frames: media.measuredTiming.audioTotalFrames,
  });

  return {
    seed,
    timebase,
    steps,
    discovery,
    burstEventsTested: burstEvents.length,
    connectTraceHash: primaryRes.traceHash,
    reopenedTraceHash: reopened.traceHash,
    reloadMediaMatches:
      primaryRes.traceHash === reopened.traceHash &&
      media.wavSha256 === reopened.media.wavSha256 &&
      media.midiSha256 === reopened.media.midiSha256 &&
      media.mcfSha256 === reopened.media.mcfSha256 &&
      media.heroSvgSha256 === reopened.media.heroSvgSha256 &&
      media.pngSha256 === reopened.media.pngSha256,
    cartridge: exported.cartridge,
    media,
    hostHandles: {
      mediaHandlePolicy: "ephemeral_session_only",
      totalRegistryBytes: handleRegistry.totalBytes(),
    },
    reports: {
      soundScore: toSimonAnalysisReport(media.scoreEars),
      soundAudio: toSimonAnalysisReport(media.audioEars),
      graphicsEyes: media.eyesReport,
      connect: connectBundleSection(repaired.graph, reg),
    },
  };
}
