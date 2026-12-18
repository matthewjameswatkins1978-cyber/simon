/**
 * Simon Baby Sound — factory presets and semantic-control resolution.
 * Pure + browser/Node-safe (zero node:*, eval, Function). No Simon-syntax or
 * interpreter involvement: presets are data resolved to exact synthesis
 * parameters for the offline host renderer.
 */
import type { AudioWaveSpec } from "../../host/audio-synth.js";

export type BabyPresetCategory =
  | "bass" | "lead" | "keys" | "pad" | "plucked" | "drums";

export interface BabySemanticControls {
  readonly brightness: number; // norm [0,1]
  readonly body: number;
  readonly attack: number;
  readonly decay: number;
  readonly movement: number;
  readonly space: number;
}

export interface BabyPresetParams {
  readonly wave: AudioWaveSpec;
  readonly subOscGain: number; // [0,1]
  readonly cutoffHz: number; // filter cutoff
  readonly resonance: number; // [0,0.95]
  readonly attackMs: number;
  readonly decayMs: number;
  readonly sustain: number; // [0,1]
  readonly releaseMs: number;
  readonly lfoRateHz: number;
  readonly lfoAmount: number; // [0,1] cutoff modulation depth
  readonly fmIndexMod: number; // extra FM index from movement
  readonly spaceMix: number; // [0,1] feedback-delay send
  readonly gain: number;
  readonly pitchDropSemis?: number; // drums: pitch envelope amount
  readonly noiseGain: number; // [0,1]
}

export interface BabyPreset {
  readonly id: string;
  readonly category: BabyPresetCategory;
  readonly label: string;
  readonly description: string;
  readonly params: BabyPresetParams;
  readonly semantics: BabySemanticControls;
}

export const BABY_SOUND_LIMITS = Object.freeze({
  maxStepsPerPattern: 64,
  maxTracks: 16,
  maxBars: 64,
  maxEvents: 2048,
  maxSamplerVoices: 8,
  maxSamplerSeconds: 30,
  maxSampleRate: 96_000,
  minSampleRate: 8_000,
  maxRenderSeconds: 30,
});

export class BabySoundError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "BabySoundError";
  }
}

function bad(code: string, msg: string): never { throw new BabySoundError(code, msg); }

export function clamp01(name: string, v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v)) bad("INVALID_ARGUMENT", `${name} must be finite, got ${String(v)}`);
  return Math.min(1, Math.max(0, v as number));
}

const expMap = (t: number, lo: number, hi: number) => lo * Math.pow(hi / lo, t);

const P = (p: BabyPresetParams): BabyPresetParams => Object.freeze({ ...p });

export const FACTORY_PRESETS: readonly BabyPreset[] = Object.freeze([
  { id: "bass_sub_round", category: "bass", label: "Sub Round", description: "Deep sine sub with soft attack; body adds a fifth partial.", params: P({ wave: { kind: "sine" }, subOscGain: 0.7, cutoffHz: 320, resonance: 0.1, attackMs: 8, decayMs: 220, sustain: 0.8, releaseMs: 120, lfoRateHz: 0.5, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0, gain: 0.55, noiseGain: 0 }), semantics: { brightness: 0.25, body: 0.7, attack: 0.15, decay: 0.5, movement: 0.1, space: 0 } },
  { id: "bass_saw_grit", category: "bass", label: "Saw Grit", description: "Phase-distortion bass with moving cutoff; movement opens FM bite.", params: P({ wave: { kind: "pd", break: 0.42 }, subOscGain: 0.25, cutoffHz: 900, resonance: 0.35, attackMs: 4, decayMs: 160, sustain: 0.75, releaseMs: 90, lfoRateHz: 2.5, lfoAmount: 0.3, fmIndexMod: 0.6, spaceMix: 0.05, gain: 0.5, noiseGain: 0.04 }), semantics: { brightness: 0.55, body: 0.5, attack: 0.08, decay: 0.4, movement: 0.5, space: 0.1 } },
  { id: "lead_glass_fm", category: "lead", label: "Glass FM", description: "Chowning-style FM bell lead. Original parameters.", params: P({ wave: { kind: "fm", index: 2.2, ratio: 3 }, subOscGain: 0, cutoffHz: 6000, resonance: 0.05, attackMs: 3, decayMs: 420, sustain: 0.35, releaseMs: 200, lfoRateHz: 4, lfoAmount: 0.15, fmIndexMod: 0.8, spaceMix: 0.25, gain: 0.42, noiseGain: 0 }), semantics: { brightness: 0.8, body: 0.3, attack: 0.06, decay: 0.7, movement: 0.4, space: 0.4 } },
  { id: "lead_square_voice", category: "lead", label: "Square Voice", description: "Hollow phase-distortion lead; body fattens via sub octave.", params: P({ wave: { kind: "pd", break: 0.5 }, subOscGain: 0.4, cutoffHz: 2400, resonance: 0.2, attackMs: 18, decayMs: 300, sustain: 0.85, releaseMs: 160, lfoRateHz: 5, lfoAmount: 0.2, fmIndexMod: 0, spaceMix: 0.15, gain: 0.44, noiseGain: 0 }), semantics: { brightness: 0.6, body: 0.65, attack: 0.3, decay: 0.6, movement: 0.3, space: 0.25 } },
  { id: "keys_ep_fm", category: "keys", label: "EP FM Keys", description: "FM electric-piano-like keys with fast decay and gentle chorus-space.", params: P({ wave: { kind: "fm", index: 1.4, ratio: 1 }, subOscGain: 0.15, cutoffHz: 3800, resonance: 0.05, attackMs: 2, decayMs: 900, sustain: 0.25, releaseMs: 300, lfoRateHz: 1.2, lfoAmount: 0.1, fmIndexMod: 0.3, spaceMix: 0.2, gain: 0.5, noiseGain: 0 }), semantics: { brightness: 0.7, body: 0.4, attack: 0.04, decay: 0.85, movement: 0.2, space: 0.35 } },
  { id: "keys_pluck_piano", category: "keys", label: "Pluck Keys", description: "Short percussive phase keys; decay control lengthens the tail.", params: P({ wave: { kind: "pd", break: 0.35 }, subOscGain: 0.2, cutoffHz: 5200, resonance: 0.1, attackMs: 2, decayMs: 380, sustain: 0.1, releaseMs: 120, lfoRateHz: 0.8, lfoAmount: 0.05, fmIndexMod: 0, spaceMix: 0.1, gain: 0.48, noiseGain: 0.02 }), semantics: { brightness: 0.85, body: 0.35, attack: 0.04, decay: 0.55, movement: 0.1, space: 0.2 } },
  { id: "pad_warm_nowhere", category: "pad", label: "Warm Nowhere", description: "Slow phase pad with long attack and spacious feedback delay.", params: P({ wave: { kind: "pd", break: 0.45 }, subOscGain: 0.3, cutoffHz: 1400, resonance: 0.15, attackMs: 900, decayMs: 1200, sustain: 0.9, releaseMs: 1400, lfoRateHz: 0.3, lfoAmount: 0.35, fmIndexMod: 0, spaceMix: 0.45, gain: 0.34, noiseGain: 0 }), semantics: { brightness: 0.4, body: 0.6, attack: 0.9, decay: 0.7, movement: 0.6, space: 0.8 } },
  { id: "pluck_string", category: "plucked", label: "Plucked String", description: "Karplus-inspired burst rendered as short FM pluck body (labelled approximation, not a sampled string).", params: P({ wave: { kind: "fm", index: 0.8, ratio: 1 }, subOscGain: 0, cutoffHz: 4500, resonance: 0.2, attackMs: 1, decayMs: 650, sustain: 0.02, releaseMs: 80, lfoRateHz: 0.5, lfoAmount: 0, fmIndexMod: 0.2, spaceMix: 0.15, gain: 0.5, noiseGain: 0.12 }), semantics: { brightness: 0.75, body: 0.45, attack: 0.02, decay: 0.8, movement: 0.15, space: 0.3 } },
  { id: "drum_kick", category: "drums", label: "Kick 12", description: "Pitch-dropping sine kick with click transient.", params: P({ wave: { kind: "sine" }, subOscGain: 0, cutoffHz: 3000, resonance: 0, attackMs: 1, decayMs: 180, sustain: 0, releaseMs: 60, lfoRateHz: 1, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0, gain: 0.8, pitchDropSemis: 24, noiseGain: 0.1 }), semantics: { brightness: 0.5, body: 0.85, attack: 0.02, decay: 0.45, movement: 0, space: 0 } },
  { id: "drum_snare", category: "drums", label: "Snare 12", description: "Noise snap over a 190 Hz body tone.", params: P({ wave: { kind: "sine" }, subOscGain: 0, cutoffHz: 6500, resonance: 0.05, attackMs: 1, decayMs: 170, sustain: 0, releaseMs: 70, lfoRateHz: 1, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0.08, gain: 0.55, noiseGain: 0.85 }), semantics: { brightness: 0.8, body: 0.4, attack: 0.02, decay: 0.5, movement: 0, space: 0.15 } },
  { id: "drum_hat", category: "drums", label: "Hat 12", description: "Short highpassed noise tick; decay shortens it.", params: P({ wave: { kind: "sine" }, subOscGain: 0, cutoffHz: 10000, resonance: 0, attackMs: 1, decayMs: 55, sustain: 0, releaseMs: 30, lfoRateHz: 1, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0.05, gain: 0.32, noiseGain: 1 }), semantics: { brightness: 0.95, body: 0.1, attack: 0.02, decay: 0.15, movement: 0, space: 0.1 } },
  { id: "drum_clap", category: "drums", label: "Clap 12", description: "Three-burst noise clap approximation with resonant body.", params: P({ wave: { kind: "pd", break: 0.3 }, subOscGain: 0, cutoffHz: 2800, resonance: 0.4, attackMs: 2, decayMs: 260, sustain: 0, releaseMs: 120, lfoRateHz: 1, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0.2, gain: 0.5, noiseGain: 0.9 }), semantics: { brightness: 0.65, body: 0.5, attack: 0.05, decay: 0.6, movement: 0.05, space: 0.35 } },
]);

export const FACTORY_PRESET_IDS: readonly string[] = Object.freeze(FACTORY_PRESETS.map((p) => p.id));

export function getFactoryPreset(id: string): BabyPreset {
  const p = FACTORY_PRESETS.find((x) => x.id === id);
  if (!p) bad("UNKNOWN_PRESET", `Unknown factory preset '${id}'. Known: ${FACTORY_PRESET_IDS.join(", ")}`);
  return p as BabyPreset;
}

/** Deterministic semantic -> exact parameter resolution. Explicit params win. */
export function resolvePresetParams(
  preset: BabyPreset,
  semantics: Partial<BabySemanticControls> = {},
  exact: Partial<BabyPresetParams> = {},
  modulation: Partial<BabySemanticControls> = {},
): BabyPresetParams {
  const s: BabySemanticControls = {
    brightness: clamp01("brightness", modulation.brightness !== undefined ? (semantics.brightness ?? preset.semantics.brightness) + modulation.brightness : semantics.brightness ?? preset.semantics.brightness),
    body: clamp01("body", modulation.body !== undefined ? (semantics.body ?? preset.semantics.body) + modulation.body : semantics.body ?? preset.semantics.body),
    attack: clamp01("attack", modulation.attack !== undefined ? (semantics.attack ?? preset.semantics.attack) + modulation.attack : semantics.attack ?? preset.semantics.attack),
    decay: clamp01("decay", modulation.decay !== undefined ? (semantics.decay ?? preset.semantics.decay) + modulation.decay : semantics.decay ?? preset.semantics.decay),
    movement: clamp01("movement", modulation.movement !== undefined ? (semantics.movement ?? preset.semantics.movement) + modulation.movement : semantics.movement ?? preset.semantics.movement),
    space: clamp01("space", modulation.space !== undefined ? (semantics.space ?? preset.semantics.space) + modulation.space : semantics.space ?? preset.semantics.space),
  };
  const base = preset.params;
  const resolved: BabyPresetParams = {
    wave: exact.wave ?? base.wave,
    subOscGain: exact.subOscGain ?? Math.min(1, base.subOscGain + (s.body - preset.semantics.body) * 0.5),
    cutoffHz: exact.cutoffHz ?? expMap(s.brightness, 120, 14000),
    resonance: exact.resonance ?? Math.min(0.95, Math.max(0, base.resonance + (s.brightness - 0.5) * 0.2)),
    attackMs: exact.attackMs ?? expMap(s.attack, 1, 2000),
    decayMs: exact.decayMs ?? expMap(s.decay, 30, 4000),
    sustain: exact.sustain ?? base.sustain,
    releaseMs: exact.releaseMs ?? expMap(s.decay, 40, 2500),
    lfoRateHz: exact.lfoRateHz ?? (0.2 + s.movement * 8),
    lfoAmount: exact.lfoAmount ?? s.movement * 0.6,
    fmIndexMod: exact.fmIndexMod ?? base.fmIndexMod * (0.4 + s.movement * 1.6),
    spaceMix: exact.spaceMix ?? s.space * 0.6,
    gain: exact.gain ?? base.gain,
    pitchDropSemis: exact.pitchDropSemis ?? base.pitchDropSemis,
    noiseGain: exact.noiseGain ?? base.noiseGain,
  };
  validateParams(resolved);
  return Object.freeze(resolved);
}

export function validateParams(p: BabyPresetParams): void {
  const num = (n: string, v: unknown, lo: number, hi: number) => {
    if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi) bad("INVALID_PARAMETER", `${n} must be finite in [${lo}, ${hi}], got ${String(v)}`);
  };
  num("subOscGain", p.subOscGain, 0, 1); num("cutoffHz", p.cutoffHz, 20, 20000);
  num("resonance", p.resonance, 0, 0.95); num("attackMs", p.attackMs, 0.1, 10000);
  num("decayMs", p.decayMs, 1, 10000); num("sustain", p.sustain, 0, 1);
  num("releaseMs", p.releaseMs, 1, 10000); num("lfoRateHz", p.lfoRateHz, 0, 40);
  num("lfoAmount", p.lfoAmount, 0, 1); num("spaceMix", p.spaceMix, 0, 1);
  num("gain", p.gain, 0, 2); num("noiseGain", p.noiseGain, 0, 1);
  if (p.pitchDropSemis !== undefined) num("pitchDropSemis", p.pitchDropSemis, 0, 48);
  if (!p.wave || typeof p.wave !== "object") bad("INVALID_PARAMETER", "wave spec required");
}
