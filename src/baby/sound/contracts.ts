/**
 * Simon Baby Sound — CreativeComponentContract overlays (provisional shared
 * shapes per Step Zero correction note; domain-local, no shared edits).
 */
import { TYPE_NUM, TYPE_TEXT, typeList } from "../../core/types.js";
import type { CreativeComponentContract, SemanticControlMapping } from "../shared/contracts.js";
import { sha256Hex } from "../../core/hash.js";

const digest = (s: string) => `sha256:${sha256Hex(s)}`;

const semanticControls: readonly SemanticControlMapping[] = [
  { control: "brightness", meaning: "Filter cutoff / spectral brightness", range: { min: 0, max: 1 }, defaultValue: 0.5, targets: [{ param: "cutoffHz", curve: "exp", outMin: 120, outMax: 14000 }] },
  { control: "body", meaning: "Sub-oscillator weight and low-end fullness", range: { min: 0, max: 1 }, defaultValue: 0.5, targets: [{ param: "subOscGain", curve: "linear", outMin: 0, outMax: 1 }] },
  { control: "attack", meaning: "Envelope attack time", range: { min: 0, max: 1 }, defaultValue: 0.2, targets: [{ param: "attackMs", curve: "exp", outMin: 1, outMax: 2000 }] },
  { control: "decay", meaning: "Envelope decay/release length", range: { min: 0, max: 1 }, defaultValue: 0.5, targets: [{ param: "decayMs", curve: "exp", outMin: 30, outMax: 4000 }, { param: "releaseMs", curve: "exp", outMin: 40, outMax: 2500 }] },
  { control: "movement", meaning: "LFO amount/rate and FM depth movement", range: { min: 0, max: 1 }, defaultValue: 0.3, targets: [{ param: "lfoAmount", curve: "linear", outMin: 0, outMax: 0.6 }, { param: "lfoRateHz", curve: "linear", outMin: 0.2, outMax: 8.2 }] },
  { control: "space", meaning: "Feedback-delay send amount", range: { min: 0, max: 1 }, defaultValue: 0.2, targets: [{ param: "spaceMix", curve: "linear", outMin: 0, outMax: 0.6 }] },
];

const ports = {
  tuningIn: { name: "tuning", direction: "in" as const, simonType: TYPE_TEXT, signalKind: "scalar" as const, rate: "static" as const, unit: "none" as const, cardinality: "single" as const, required: true },
  brightnessIn: { name: "brightness", direction: "in" as const, simonType: TYPE_NUM, signalKind: "control" as const, rate: "control" as const, unit: "norm" as const, range: { min: 0, max: 1 }, cardinality: "single" as const, required: false, modulatable: true },
  decayIn: { name: "decay", direction: "in" as const, simonType: TYPE_NUM, signalKind: "control" as const, rate: "control" as const, unit: "norm" as const, range: { min: 0, max: 1 }, cardinality: "single" as const, required: false, modulatable: true },
  audioOut: { name: "audio", direction: "out" as const, simonType: TYPE_TEXT, signalKind: "audio_ref" as const, rate: "audio" as const, unit: "none" as const, cardinality: "single" as const, required: true },
  eventsOut: { name: "events", direction: "out" as const, simonType: typeList(TYPE_NUM), signalKind: "event" as const, rate: "event" as const, unit: "beat" as const, cardinality: "list" as const, required: true },
};

export const BABY_SOUND_CREATIVE_CONTRACTS: readonly CreativeComponentContract[] = [
  {
    componentId: "baby.sound.groovebox",
    version: "1.0.0",
    implementationDigest: digest("baby.sound.groovebox@1:sound-001-stage-b"),
    framework: "sound",
    purpose: "Pure polyrhythmic step-pattern model (<=64 steps/track, swing, microtiming, ratchets, probability with explicit seed, choke groups) expanding to exact-rational events; SMF MIDI export.",
    status: "experimental",
    inputs: [ports.tuningIn, ports.brightnessIn, ports.decayIn],
    outputs: [ports.eventsOut],
    semanticControls,
    stateful: false,
    seedPolicy: "required_explicit",
    previewBudget: { maxFuel: 100_000, maxBytes: 1_048_576 },
  },
  {
    componentId: "baby.sound.synth_voice",
    version: "1.0.0",
    implementationDigest: digest("baby.sound.synth_voice@1:adaa2-lut-stage-b"),
    framework: "sound",
    purpose: "Offline ADAA2-LUT phase/FM voice with biquad filter, ADSR envelope, LFO and feedback-delay space; 48 curated factory presets. Host-granted render only.",
    status: "experimental",
    inputs: [ports.tuningIn, ports.brightnessIn, ports.decayIn],
    outputs: [ports.audioOut],
    semanticControls,
    stateful: false,
    seedPolicy: "derived_from_patch_seed",
    previewBudget: { maxFuel: 1_000_000, maxBytes: 8_388_608 },
    hostMemoryBoundBytes: 32 * 1024 * 1024,
  },
  {
    componentId: "baby.sound.sampler_12bit",
    version: "1.0.0",
    implementationDigest: digest("baby.sound.sampler_12bit@1:stage-b"),
    framework: "sound",
    purpose: "Host-owned mono 12-bit multivoice sampler (<=8 voices, 8-96 kHz slots, pitch/reverse/loop/slice, linear interpolation, one-pole filter). No raw buffers through the interpreter.",
    status: "experimental",
    inputs: [ports.tuningIn],
    outputs: [ports.audioOut],
    semanticControls,
    stateful: true,
    seedPolicy: "none",
    previewBudget: { maxFuel: 1_000_000, maxBytes: 16_777_216 },
    hostMemoryBoundBytes: 64 * 1024 * 1024,
  },
  {
    componentId: "baby.sound.artificial_ears",
    version: "1.0.0",
    implementationDigest: digest("baby.sound.artificial_ears@1:stage-b"),
    framework: "sound",
    purpose: "Structural and rendered-audio measurements (density, peak/RMS/crest, loudness estimate, centroid/rolloff, transients, clipping) with explicit uncertainty; not a perceptual judgement.",
    status: "experimental",
    inputs: [],
    outputs: [{ name: "report", direction: "out" as const, simonType: TYPE_TEXT, signalKind: "data" as const, rate: "static" as const, unit: "none" as const, cardinality: "single" as const, required: true }],
    semanticControls: [],
    stateful: false,
    seedPolicy: "none",
  },
];
