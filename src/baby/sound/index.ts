/**
 * Simon Baby Sound — framework contribution (local; Antigravity wires central
 * registration in src/library/). Pure Simon library + creative overlays +
 * executable examples. No raw audio buffers cross the interpreter.
 */
import { DataBoundaryError } from "../../core/data.js";
import { sha256Hex } from "../../core/hash.js";
import { TYPE_NUM, TYPE_TEXT, type PureLibrary } from "../../core/types.js";
import type { BabyFrameworkContribution } from "../shared/contracts.js";
import { FACTORY_PRESETS, clamp01 } from "./presets.js";
import { BABY_SOUND_CREATIVE_CONTRACTS } from "./contracts.js";
import { THEORY_CAPABILITIES, searchTheoryCapabilities } from "./theory/index.js";
import { REALTIME_CONTROL_MANIFEST } from "../../host/baby-sound-realtime-controls.js";

export const STD_BABY_SOUND: PureLibrary = {
  id: "baby.sound",
  version: "1",
  functions: [
    {
      name: "sound.preset_count",
      library: "baby.sound",
      version: "1",
      params: [],
      returnType: TYPE_NUM,
      summary: "Number of curated factory synthesis presets (Stage B bank: 48)",
      impl: (_args, ctx) => { ctx.burnFuel(1); return FACTORY_PRESETS.length; },
    },
    {
      name: "sound.semantic_cutoff",
      library: "baby.sound",
      version: "1",
      params: [{ name: "brightness", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Map brightness norm [0,1] to filter cutoff Hz (exp 120..14000)",
      impl: ([bRaw], ctx) => {
        ctx.burnFuel(1);
        let b: number;
        try { b = clamp01("brightness", bRaw as number); } catch { throw new DataBoundaryError("INVALID_ARGUMENT", "brightness must be finite norm [0,1]"); }
        return 120 * Math.pow(14000 / 120, b);
      },
    },
    {
      name: "sound.max_steps",
      library: "baby.sound",
      version: "1",
      params: [],
      returnType: TYPE_NUM,
      summary: "Maximum steps per pattern/track in Stage B (64)",
      impl: (_args, ctx) => { ctx.burnFuel(1); return 64; },
    },
    {
      name: "sound.theory_capability_count",
      library: "baby.sound",
      version: "1",
      params: [],
      returnType: TYPE_NUM,
      summary: "Number of searchable machine-readable musical-theory capabilities",
      impl: (_args, ctx) => { ctx.burnFuel(1); return THEORY_CAPABILITIES.length; },
    },
    {
      name: "sound.theory_search_count",
      library: "baby.sound",
      version: "1",
      params: [{ name: "query", type: TYPE_TEXT }],
      returnType: TYPE_NUM,
      summary: "Deterministic count of theory capabilities matching a text query",
      impl: ([qRaw], ctx) => {
        ctx.burnFuel(2);
        if (typeof qRaw !== "string") throw new DataBoundaryError("INVALID_ARGUMENT", "query must be text");
        return searchTheoryCapabilities(qRaw, 12).matches.length;
      },
    },
    {
      name: "sound.preset_category",
      library: "baby.sound",
      version: "1",
      params: [{ name: "index", type: TYPE_NUM }],
      returnType: TYPE_TEXT,
      summary: "Category of factory preset by 0-based index",
      impl: ([iRaw], ctx) => {
        ctx.burnFuel(1);
        const i = iRaw as number;
        if (!Number.isSafeInteger(i) || i < 0 || i >= FACTORY_PRESETS.length) throw new DataBoundaryError("INVALID_ARGUMENT", `preset index must be integer in [0, ${FACTORY_PRESETS.length})`);
        return (FACTORY_PRESETS[i] as { category: string }).category;
      },
    },
  ],
};

const SOUND_OVERLAYS: BabyFrameworkContribution["overlays"] = Object.fromEntries(
  BABY_SOUND_CREATIVE_CONTRACTS.map((c) => [c.componentId, { creative: c }]),
) as BabyFrameworkContribution["overlays"];

/** Common-catalogue overlays for the real realtime capability manifest (keyed by capability name). */
const REALTIME_CAPABILITY_OVERLAYS: BabyFrameworkContribution["overlays"] = Object.fromEntries(
  [...REALTIME_CONTROL_MANIFEST.capabilities.keys()].map((name) => [name, {
    domains: ["sound", "realtime", "capabilities"],
    guarantees: [
      "Backed by the live RealtimeEngine control contract (path, group, kind, unit, min/max, step, options, current value, default, readOnly/access, updateRate, smoothingMs, description).",
      "Host invocation is grant-checked: allowedCapabilities + allowedEffects (sound_realtime or control) + maxActions are enforced by createRealtimeControlHost/runner.",
      "Discovery reports authority availability without granting permission; descriptors are compact and paginated by the shared library index.",
    ],
    failureCodes: [
      "UNAUTHORIZED_CAPABILITY", "ACTION_LIMIT", "INVALID_ARGUMENT", "UNKNOWN_CONTROL",
      "INVALID_CONTROL_VALUE", "READ_ONLY_CONTROL", "UNKNOWN_PATCH", "UNKNOWN_FX_PATCH",
    ],
    compositionNotes: "Use through a host with explicit grants. Discovery and control share the same engine descriptor/contract; no model runs in the realtime audio loop and no second clock or registry is created.",
  }]),
) as BabyFrameworkContribution["overlays"];

export const BABY_SOUND_CONTRIBUTION: BabyFrameworkContribution = {
  framework: "sound",
  pureLibraries: [STD_BABY_SOUND],
  capabilities: REALTIME_CONTROL_MANIFEST,
  overlays: { ...SOUND_OVERLAYS, ...REALTIME_CAPABILITY_OVERLAYS },
  docs: [
    {
      symbolId: "baby.sound#sound.semantic_cutoff",
      explanation: "Semantic controls (brightness/body/attack/decay/movement/space, norm [0,1]) resolve deterministically to exact synthesis parameters. Explicit exact parameters always win over semantic mapping. Tuning is always explicit; there is no implicit 12-EDO default in the host renderer beyond the score's declared tuning string.",
      compositionNotes: "Pair with std.music_voicing for harmonic planning and std.pattern for motifs; modulation ports accept norm control inputs for brightness/decay.",
      diagnosticsHints: ["UNKNOWN_PRESET", "INVALID_PARAMETER", "UNAUTHORIZED_CAPABILITY", "POLYPHONY_LIMIT"],
      examples: [
        {
          title: "Count Stage B factory presets",
          source: "on go() -> { state: num, actions: list<action> } = { state: sound.preset_count(), actions: [] }",
          libraries: ["baby.sound"],
          capabilities: [],
          event: "go",
          expectedStatus: "valid",
        },
        {
          title: "Map brightness to cutoff Hz",
          source: "on go() -> { state: num, actions: list<action> } = { state: sound.semantic_cutoff(0.8), actions: [] }",
          libraries: ["baby.sound"],
          capabilities: [],
          event: "go",
          expectedStatus: "valid",
        },
      ],
    },
    {
      symbolId: "baby.sound#sound.theory_capability_count",
      explanation: "Baby Sound exposes a modular pure music-theory engine (tunings/scales, melody, functional/chromatic/jazz harmony, voice-leading/counterpoint, pitch-class sets, twelve-tone rows, rhythm/groove, style profiles, animation fold) plus host-owned offline instruments. Capability metadata is searchable and includes examples; analytical facts and interpretive labels are separated in every result.",
      compositionNotes: "Use theory primitives for quantitative analysis, then select an explicit style profile for interpretation. Instruments are host-side offline renderers with bounded polyphony; no raw audio crosses the interpreter.",
      diagnosticsHints: ["INVALID_CHORD", "INVALID_ROW", "UNKNOWN_PROFILE", "UNKNOWN_SCALE", "INVALID_EVENT", "POLYPHONY_LIMIT"],
      examples: [
        {
          title: "Count searchable theory capabilities",
          source: "on go() -> { state: num, actions: list<action> } = { state: sound.theory_capability_count(), actions: [] }",
          libraries: ["baby.sound"],
          capabilities: [],
          event: "go",
          expectedStatus: "valid",
        },
        {
          title: "Search theory capabilities by query",
          source: "on go() -> { state: num, actions: list<action> } = { state: sound.theory_search_count(\"twelve tone matrix\"), actions: [] }",
          libraries: ["baby.sound"],
          capabilities: [],
          event: "go",
          expectedStatus: "valid",
        },
      ],
    },
  ],
  examples: [
    {
      title: "Baby Sound preset count smoke",
      source: "on go() -> { state: num, actions: list<action> } = { state: sound.preset_count(), actions: [] }",
      libraries: ["baby.sound"],
      capabilities: [],
      event: "go",
      expectedStatus: "valid",
    },
    {
      title: "Baby Sound theory capability search smoke",
      source: "on go() -> { state: num, actions: list<action> } = { state: sound.theory_search_count(\"modal profile\"), actions: [] }",
      libraries: ["baby.sound"],
      capabilities: [],
      event: "go",
      expectedStatus: "valid",
    },
  ],
};

export function babySoundContributionDigest(): string {
  return `sha256:${sha256Hex(JSON.stringify({ framework: "sound", presets: FACTORY_PRESETS.map((p) => p.id), version: "1" }))}`;
}

export { FACTORY_PRESETS, getFactoryPreset, resolvePresetParams, BABY_SOUND_LIMITS, BabySoundError, modulateSemantics, SEMANTIC_CONTROL_NAMES } from "./presets.js";
export type { BabyPreset, BabyPresetParams, BabySemanticControls, BabyPresetCategory } from "./presets.js";
export { makePattern, type PatternInput } from "./pattern.js";
export { expandPattern, buildScore, analyseScore, encodeMidi, beatsToSeconds, validatePattern, seededRandom, GROOVE_TEMPLATES, getGrooveTemplate, applyGroove, chainSections, makeFillBar, varyTrack, eventsForGraphicsFold } from "./groovebox.js";
export type { GraphicsFoldEvent } from "./groovebox.js";
export type { ChainedScore } from "./groovebox.js";
export type { BabyPattern, BabyTrack, BabyStep, BabyEvent, BabyScore } from "./groovebox.js";
export { buildFourBarDemo, buildChainedDemo } from "./composition.js";
export { buildVelvetFunk, velvetFunkScore } from "./sound002.js";
export { buildVelvetFunkRevB, velvetFunkRevBScore } from "./sound002.js";
export { buildExpressiveMachine, expressiveMachineScore, expressiveMachineFold, EXPRESSIVE_MACHINE_BPM } from "./expressive-machine.js";
export type { ExpressiveMachinePiece, ExpressiveFoldExport } from "./expressive-machine.js";

export type { FunkComposition } from "./sound002.js";
export { buildTapeBreak, synthBreakBuffer, tapeBreakScore, TAPE_BREAK_BPM, TAPE_BREAK_SEED, TAPE_BREAK_SLICES } from "./tapebreak.js";
export type { TapeBreakPlan, TapeVoicePlan } from "./tapebreak.js";
export { buildGlassField, glassFieldScore, glassSeedScore, GLASS_FIELD_BPM, GLASS_FIELD_SEED, GLASS_FIELD_TUNING } from "./glassfield.js";
export type { GlassFieldPlan } from "./glassfield.js";
export { summarizeSpectrum } from "./ears.js";
export { analyseHarmony } from "./groovebox.js";
export type { HarmonyAnalysis } from "./groovebox.js";
export { analyseContrast } from "./groovebox.js";
export type { ArrangementContrast, SectionDensity } from "./groovebox.js";
export { analyseSyncopation } from "./groovebox.js";
export type { SyncopationReport } from "./groovebox.js";
export type { CarrierSummary, SpectrumFrameView, SpectrumView } from "./ears.js";
export type { DemoComposition } from "./composition.js";
export { BABY_SOUND_CREATIVE_CONTRACTS } from "./contracts.js";
export * from "./theory/index.js";
