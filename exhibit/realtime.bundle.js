// src/baby/sound/presets.ts
var BABY_SOUND_LIMITS = Object.freeze({
  maxStepsPerPattern: 64,
  maxTracks: 16,
  maxBars: 64,
  maxEvents: 2048,
  maxSamplerVoices: 8,
  maxSamplerSeconds: 30,
  maxSampleRate: 96e3,
  minSampleRate: 8e3,
  maxRenderSeconds: 30
});
var BabySoundError = class extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "BabySoundError";
  }
  code;
};
var P = (p) => Object.freeze({ ...p });
var FACTORY_PRESETS = Object.freeze([
  { id: "bass_sub_round", category: "bass", label: "Sub Round", description: "Deep sine sub with soft attack; body adds a fifth partial.", params: P({ wave: { kind: "sine" }, subOscGain: 0.7, cutoffHz: 320, resonance: 0.1, attackMs: 8, decayMs: 220, sustain: 0.8, releaseMs: 120, lfoRateHz: 0.5, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0, gain: 0.55, noiseGain: 0 }), semantics: { brightness: 0.25, body: 0.7, attack: 0.15, decay: 0.5, movement: 0.1, space: 0 } },
  { id: "bass_saw_grit", category: "bass", label: "Saw Grit", description: "Phase-distortion bass with moving cutoff; movement opens FM bite.", params: P({ wave: { kind: "pd", break: 0.42 }, subOscGain: 0.25, cutoffHz: 900, resonance: 0.35, attackMs: 4, decayMs: 160, sustain: 0.75, releaseMs: 90, lfoRateHz: 2.5, lfoAmount: 0.3, fmIndexMod: 0.6, spaceMix: 0.05, gain: 0.5, noiseGain: 0.04 }), semantics: { brightness: 0.55, body: 0.5, attack: 0.08, decay: 0.4, movement: 0.5, space: 0.1 } },
  { id: "lead_glass_fm", category: "lead", label: "Glass FM", description: "Chowning-style FM bell lead. Original parameters.", params: P({ wave: { kind: "fm", index: 2.2, ratio: 3 }, subOscGain: 0, cutoffHz: 6e3, resonance: 0.05, attackMs: 3, decayMs: 420, sustain: 0.35, releaseMs: 200, lfoRateHz: 4, lfoAmount: 0.15, fmIndexMod: 0.8, spaceMix: 0.25, gain: 0.42, noiseGain: 0 }), semantics: { brightness: 0.8, body: 0.3, attack: 0.06, decay: 0.7, movement: 0.4, space: 0.4 } },
  { id: "lead_square_voice", category: "lead", label: "Square Voice", description: "Hollow phase-distortion lead; body fattens via sub octave.", params: P({ wave: { kind: "pd", break: 0.5 }, subOscGain: 0.4, cutoffHz: 2400, resonance: 0.2, attackMs: 18, decayMs: 300, sustain: 0.85, releaseMs: 160, lfoRateHz: 5, lfoAmount: 0.2, fmIndexMod: 0, spaceMix: 0.15, gain: 0.44, noiseGain: 0 }), semantics: { brightness: 0.6, body: 0.65, attack: 0.3, decay: 0.6, movement: 0.3, space: 0.25 } },
  { id: "keys_ep_fm", category: "keys", label: "EP FM Keys", description: "FM electric-piano-like keys with fast decay and gentle chorus-space.", params: P({ wave: { kind: "fm", index: 1.4, ratio: 1 }, subOscGain: 0.15, cutoffHz: 3800, resonance: 0.05, attackMs: 2, decayMs: 900, sustain: 0.25, releaseMs: 300, lfoRateHz: 1.2, lfoAmount: 0.1, fmIndexMod: 0.3, spaceMix: 0.2, gain: 0.5, noiseGain: 0 }), semantics: { brightness: 0.7, body: 0.4, attack: 0.04, decay: 0.85, movement: 0.2, space: 0.35 } },
  { id: "keys_pluck_piano", category: "keys", label: "Pluck Keys", description: "Short percussive phase keys; decay control lengthens the tail.", params: P({ wave: { kind: "pd", break: 0.35 }, subOscGain: 0.2, cutoffHz: 5200, resonance: 0.1, attackMs: 2, decayMs: 380, sustain: 0.1, releaseMs: 120, lfoRateHz: 0.8, lfoAmount: 0.05, fmIndexMod: 0, spaceMix: 0.1, gain: 0.48, noiseGain: 0.02 }), semantics: { brightness: 0.85, body: 0.35, attack: 0.04, decay: 0.55, movement: 0.1, space: 0.2 } },
  { id: "pad_warm_nowhere", category: "pad", label: "Warm Nowhere", description: "Slow phase pad with long attack and spacious feedback delay.", params: P({ wave: { kind: "pd", break: 0.45 }, subOscGain: 0.3, cutoffHz: 1400, resonance: 0.15, attackMs: 900, decayMs: 1200, sustain: 0.9, releaseMs: 1400, lfoRateHz: 0.3, lfoAmount: 0.35, fmIndexMod: 0, spaceMix: 0.45, gain: 0.34, noiseGain: 0 }), semantics: { brightness: 0.4, body: 0.6, attack: 0.9, decay: 0.7, movement: 0.6, space: 0.8 } },
  { id: "pluck_string", category: "plucked", label: "Plucked String", description: "Karplus-inspired burst rendered as short FM pluck body (labelled approximation, not a sampled string).", params: P({ wave: { kind: "fm", index: 0.8, ratio: 1 }, subOscGain: 0, cutoffHz: 4500, resonance: 0.2, attackMs: 1, decayMs: 650, sustain: 0.02, releaseMs: 80, lfoRateHz: 0.5, lfoAmount: 0, fmIndexMod: 0.2, spaceMix: 0.15, gain: 0.5, noiseGain: 0.12 }), semantics: { brightness: 0.75, body: 0.45, attack: 0.02, decay: 0.8, movement: 0.15, space: 0.3 } },
  { id: "drum_kick", category: "drums", label: "Kick 12", description: "Pitch-dropping sine kick with click transient.", params: P({ wave: { kind: "sine" }, subOscGain: 0, cutoffHz: 3e3, resonance: 0, attackMs: 1, decayMs: 180, sustain: 0, releaseMs: 60, lfoRateHz: 1, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0, gain: 0.8, pitchDropSemis: 24, noiseGain: 0.1 }), semantics: { brightness: 0.5, body: 0.85, attack: 0.02, decay: 0.45, movement: 0, space: 0 } },
  { id: "drum_snare", category: "drums", label: "Snare 12", description: "Noise snap over a 190 Hz body tone.", params: P({ wave: { kind: "sine" }, subOscGain: 0, cutoffHz: 6500, resonance: 0.05, attackMs: 1, decayMs: 170, sustain: 0, releaseMs: 70, lfoRateHz: 1, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0.08, gain: 0.55, noiseGain: 0.85 }), semantics: { brightness: 0.8, body: 0.4, attack: 0.02, decay: 0.5, movement: 0, space: 0.15 } },
  { id: "drum_hat", category: "drums", label: "Hat 12", description: "Short highpassed noise tick; decay shortens it.", params: P({ wave: { kind: "sine" }, subOscGain: 0, cutoffHz: 1e4, resonance: 0, attackMs: 1, decayMs: 55, sustain: 0, releaseMs: 30, lfoRateHz: 1, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0.05, gain: 0.32, noiseGain: 1 }), semantics: { brightness: 0.95, body: 0.1, attack: 0.02, decay: 0.15, movement: 0, space: 0.1 } },
  { id: "drum_clap", category: "drums", label: "Clap 12", description: "Three-burst noise clap approximation with resonant body.", params: P({ wave: { kind: "pd", break: 0.3 }, subOscGain: 0, cutoffHz: 2800, resonance: 0.4, attackMs: 2, decayMs: 260, sustain: 0, releaseMs: 120, lfoRateHz: 1, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0.2, gain: 0.5, noiseGain: 0.9 }), semantics: { brightness: 0.65, body: 0.5, attack: 0.05, decay: 0.6, movement: 0.05, space: 0.35 } },
  // --- Bank completion batch (Stage B continuation): remaining 36 to the 48-preset product target ---
  { id: "bass_finger_pluck", category: "bass", label: "Finger Pluck Bass", description: "Short FM pluck bass with woody noise transient.", params: P({ wave: { kind: "fm", index: 0.9, ratio: 1 }, subOscGain: 0.3, cutoffHz: 1100, resonance: 0.15, attackMs: 3, decayMs: 300, sustain: 0.3, releaseMs: 110, lfoRateHz: 1, lfoAmount: 0.05, fmIndexMod: 0.2, spaceMix: 0.03, gain: 0.52, noiseGain: 0.08 }), semantics: { brightness: 0.5, body: 0.6, attack: 0.06, decay: 0.55, movement: 0.15, space: 0.05 } },
  { id: "bass_reese", category: "bass", label: "Reese Bass", description: "Dark detuned-feel phase bass with heavy sub body.", params: P({ wave: { kind: "pd", break: 0.3 }, subOscGain: 0.55, cutoffHz: 620, resonance: 0.3, attackMs: 12, decayMs: 500, sustain: 0.9, releaseMs: 180, lfoRateHz: 0.7, lfoAmount: 0.25, fmIndexMod: 0, spaceMix: 0.02, gain: 0.5, noiseGain: 0 }), semantics: { brightness: 0.35, body: 0.85, attack: 0.2, decay: 0.7, movement: 0.35, space: 0.03 } },
  { id: "bass_square_hollow", category: "bass", label: "Hollow Square Bass", description: "Hollow square-family bass; body control adds sub weight.", params: P({ wave: { kind: "pd", break: 0.5 }, subOscGain: 0.2, cutoffHz: 780, resonance: 0.1, attackMs: 6, decayMs: 240, sustain: 0.7, releaseMs: 100, lfoRateHz: 1.5, lfoAmount: 0.1, fmIndexMod: 0, spaceMix: 0.02, gain: 0.5, noiseGain: 0 }), semantics: { brightness: 0.4, body: 0.5, attack: 0.12, decay: 0.5, movement: 0.2, space: 0.03 } },
  { id: "lead_saw_cry", category: "lead", label: "Saw Cry", description: "Expressive phase lead; movement sweeps the filter.", params: P({ wave: { kind: "pd", break: 0.38 }, subOscGain: 0.1, cutoffHz: 3200, resonance: 0.45, attackMs: 25, decayMs: 350, sustain: 0.85, releaseMs: 200, lfoRateHz: 5.5, lfoAmount: 0.5, fmIndexMod: 0, spaceMix: 0.22, gain: 0.44, noiseGain: 0 }), semantics: { brightness: 0.65, body: 0.4, attack: 0.4, decay: 0.6, movement: 0.7, space: 0.35 } },
  { id: "lead_bell_fm", category: "lead", label: "Bell FM Lead", description: "Bright inharmonic FM bell with long shimmering tail.", params: P({ wave: { kind: "fm", index: 3.2, ratio: 2 }, subOscGain: 0, cutoffHz: 9e3, resonance: 0.05, attackMs: 2, decayMs: 1100, sustain: 0.15, releaseMs: 400, lfoRateHz: 3, lfoAmount: 0.1, fmIndexMod: 0.5, spaceMix: 0.35, gain: 0.42, noiseGain: 0 }), semantics: { brightness: 0.9, body: 0.25, attack: 0.04, decay: 0.95, movement: 0.3, space: 0.55 } },
  { id: "lead_vowel_pd", category: "lead", label: "Vowel Lead", description: "Formant-leaning phase lead; movement animates the vowel.", params: P({ wave: { kind: "pd", break: 0.62 }, subOscGain: 0.15, cutoffHz: 2600, resonance: 0.6, attackMs: 40, decayMs: 400, sustain: 0.9, releaseMs: 220, lfoRateHz: 2, lfoAmount: 0.65, fmIndexMod: 0, spaceMix: 0.25, gain: 0.44, noiseGain: 0 }), semantics: { brightness: 0.55, body: 0.45, attack: 0.55, decay: 0.65, movement: 0.8, space: 0.4 } },
  { id: "keys_tine_fm", category: "keys", label: "Tine Keys", description: "Short tine-like FM keys with woody decay.", params: P({ wave: { kind: "fm", index: 2, ratio: 1 }, subOscGain: 0.1, cutoffHz: 4600, resonance: 0.08, attackMs: 2, decayMs: 700, sustain: 0.2, releaseMs: 250, lfoRateHz: 1, lfoAmount: 0.08, fmIndexMod: 0.25, spaceMix: 0.18, gain: 0.48, noiseGain: 0.03 }), semantics: { brightness: 0.75, body: 0.4, attack: 0.04, decay: 0.75, movement: 0.18, space: 0.3 } },
  { id: "keys_organ", category: "keys", label: "Garage Organ Keys", description: "Sustaining phase organ keys; decay control is release length.", params: P({ wave: { kind: "pd", break: 0.5 }, subOscGain: 0.35, cutoffHz: 3400, resonance: 0.12, attackMs: 15, decayMs: 200, sustain: 0.95, releaseMs: 300, lfoRateHz: 6, lfoAmount: 0.15, fmIndexMod: 0, spaceMix: 0.12, gain: 0.46, noiseGain: 0 }), semantics: { brightness: 0.6, body: 0.55, attack: 0.25, decay: 0.6, movement: 0.25, space: 0.2 } },
  { id: "keys_soft_square", category: "keys", label: "Soft Square Keys", description: "Mellow square-family keys for quiet passages.", params: P({ wave: { kind: "pd", break: 0.48 }, subOscGain: 0.25, cutoffHz: 1800, resonance: 0.08, attackMs: 10, decayMs: 650, sustain: 0.4, releaseMs: 280, lfoRateHz: 0.9, lfoAmount: 0.06, fmIndexMod: 0, spaceMix: 0.2, gain: 0.46, noiseGain: 0 }), semantics: { brightness: 0.45, body: 0.5, attack: 0.18, decay: 0.8, movement: 0.12, space: 0.35 } },
  { id: "pad_glacier", category: "pad", label: "Glacier Pad", description: "Near-sine glacial pad with very slow breathing movement.", params: P({ wave: { kind: "sine" }, subOscGain: 0.2, cutoffHz: 1200, resonance: 0.05, attackMs: 1600, decayMs: 1800, sustain: 0.9, releaseMs: 2200, lfoRateHz: 0.15, lfoAmount: 0.4, fmIndexMod: 0, spaceMix: 0.5, gain: 0.32, noiseGain: 0 }), semantics: { brightness: 0.35, body: 0.55, attack: 0.95, decay: 0.85, movement: 0.5, space: 0.85 } },
  { id: "pad_choir", category: "pad", label: "Choir Pad", description: "Vocal-leaning phase pad; approximation, not a sampled choir.", params: P({ wave: { kind: "pd", break: 0.55 }, subOscGain: 0.25, cutoffHz: 2e3, resonance: 0.3, attackMs: 700, decayMs: 1e3, sustain: 0.92, releaseMs: 1100, lfoRateHz: 0.4, lfoAmount: 0.45, fmIndexMod: 0, spaceMix: 0.4, gain: 0.36, noiseGain: 0 }), semantics: { brightness: 0.5, body: 0.6, attack: 0.8, decay: 0.7, movement: 0.6, space: 0.7 } },
  { id: "pad_analog_sweep", category: "pad", label: "Analog Sweep Pad", description: "Self-moving resonant sweep pad for transitions.", params: P({ wave: { kind: "pd", break: 0.4 }, subOscGain: 0.3, cutoffHz: 1500, resonance: 0.75, attackMs: 500, decayMs: 1500, sustain: 0.85, releaseMs: 900, lfoRateHz: 0.25, lfoAmount: 0.9, fmIndexMod: 0, spaceMix: 0.3, gain: 0.36, noiseGain: 0 }), semantics: { brightness: 0.5, body: 0.55, attack: 0.7, decay: 0.8, movement: 0.95, space: 0.5 } },
  { id: "pad_dark_sub", category: "pad", label: "Dark Sub Pad", description: "Low FM sub pad for grounding arrangements.", params: P({ wave: { kind: "fm", index: 0.5, ratio: 1 }, subOscGain: 0.6, cutoffHz: 700, resonance: 0.1, attackMs: 800, decayMs: 1200, sustain: 0.95, releaseMs: 1600, lfoRateHz: 0.2, lfoAmount: 0.2, fmIndexMod: 0.1, spaceMix: 0.25, gain: 0.34, noiseGain: 0 }), semantics: { brightness: 0.25, body: 0.9, attack: 0.85, decay: 0.75, movement: 0.3, space: 0.4 } },
  { id: "pluck_koto", category: "plucked", label: "Koto Pluck", description: "Bright short FM pluck; approximation, not a sampled koto.", params: P({ wave: { kind: "fm", index: 1.6, ratio: 1 }, subOscGain: 0, cutoffHz: 7e3, resonance: 0.15, attackMs: 1, decayMs: 500, sustain: 0.02, releaseMs: 70, lfoRateHz: 0.6, lfoAmount: 0, fmIndexMod: 0.3, spaceMix: 0.2, gain: 0.5, noiseGain: 0.1 }), semantics: { brightness: 0.9, body: 0.35, attack: 0.02, decay: 0.7, movement: 0.2, space: 0.35 } },
  { id: "pluck_harp_noise", category: "plucked", label: "Noisy Harp Pluck", description: "Noise-breath pluck with fast singing decay.", params: P({ wave: { kind: "pd", break: 0.42 }, subOscGain: 0, cutoffHz: 5600, resonance: 0.2, attackMs: 1, decayMs: 800, sustain: 0.03, releaseMs: 90, lfoRateHz: 0.5, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0.25, gain: 0.48, noiseGain: 0.3 }), semantics: { brightness: 0.8, body: 0.4, attack: 0.02, decay: 0.85, movement: 0.1, space: 0.4 } },
  { id: "pluck_glass", category: "plucked", label: "Glass Pluck", description: "Glass-bell pluck with long FM shimmer.", params: P({ wave: { kind: "fm", index: 2.4, ratio: 3 }, subOscGain: 0, cutoffHz: 8e3, resonance: 0.05, attackMs: 1, decayMs: 1e3, sustain: 0.05, releaseMs: 200, lfoRateHz: 0.8, lfoAmount: 0.05, fmIndexMod: 0.4, spaceMix: 0.3, gain: 0.46, noiseGain: 0 }), semantics: { brightness: 0.85, body: 0.3, attack: 0.02, decay: 0.9, movement: 0.15, space: 0.5 } },
  { id: "orch_strings", category: "orchestral", label: "String Pad (approx.)", description: "Slow-attack phase string approximation; not a sampled orchestra.", params: P({ wave: { kind: "pd", break: 0.46 }, subOscGain: 0.2, cutoffHz: 3e3, resonance: 0.18, attackMs: 300, decayMs: 600, sustain: 0.92, releaseMs: 500, lfoRateHz: 0.35, lfoAmount: 0.3, fmIndexMod: 0, spaceMix: 0.3, gain: 0.36, noiseGain: 0 }), semantics: { brightness: 0.6, body: 0.5, attack: 0.6, decay: 0.65, movement: 0.4, space: 0.5 } },
  { id: "orch_brass", category: "orchestral", label: "Brass Pad (approx.)", description: "Swelling resonant brass-pad approximation.", params: P({ wave: { kind: "pd", break: 0.35 }, subOscGain: 0.3, cutoffHz: 2200, resonance: 0.5, attackMs: 180, decayMs: 500, sustain: 0.9, releaseMs: 420, lfoRateHz: 0.3, lfoAmount: 0.35, fmIndexMod: 0, spaceMix: 0.22, gain: 0.38, noiseGain: 0 }), semantics: { brightness: 0.55, body: 0.6, attack: 0.5, decay: 0.6, movement: 0.45, space: 0.4 } },
  { id: "orch_flute", category: "orchestral", label: "Flute Sine (approx.)", description: "Pure sine with breath noise; approximation only.", params: P({ wave: { kind: "sine" }, subOscGain: 0, cutoffHz: 6e3, resonance: 0.05, attackMs: 120, decayMs: 300, sustain: 0.9, releaseMs: 260, lfoRateHz: 4.5, lfoAmount: 0.18, fmIndexMod: 0, spaceMix: 0.28, gain: 0.4, noiseGain: 0.06 }), semantics: { brightness: 0.75, body: 0.3, attack: 0.4, decay: 0.55, movement: 0.3, space: 0.45 } },
  { id: "orch_horn", category: "orchestral", label: "Horn FM (approx.)", description: "Middle-register FM horn approximation with soft attack.", params: P({ wave: { kind: "fm", index: 1.1, ratio: 1 }, subOscGain: 0.25, cutoffHz: 2500, resonance: 0.2, attackMs: 220, decayMs: 700, sustain: 0.9, releaseMs: 600, lfoRateHz: 0.3, lfoAmount: 0.25, fmIndexMod: 0.15, spaceMix: 0.3, gain: 0.37, noiseGain: 0 }), semantics: { brightness: 0.5, body: 0.65, attack: 0.55, decay: 0.7, movement: 0.35, space: 0.5 } },
  { id: "drum_kick_deep", category: "drums", label: "Deep Kick", description: "Deeper, longer pitch-dropping kick.", params: P({ wave: { kind: "sine" }, subOscGain: 0, cutoffHz: 2200, resonance: 0, attackMs: 1, decayMs: 320, sustain: 0, releaseMs: 120, lfoRateHz: 1, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0, gain: 0.82, pitchDropSemis: 18, noiseGain: 0.06 }), semantics: { brightness: 0.4, body: 0.95, attack: 0.02, decay: 0.65, movement: 0, space: 0 } },
  { id: "drum_snare_wire", category: "drums", label: "Wire Snare", description: "Wire-bright noise snare with short body.", params: P({ wave: { kind: "sine" }, subOscGain: 0, cutoffHz: 8e3, resonance: 0.08, attackMs: 1, decayMs: 130, sustain: 0, releaseMs: 50, lfoRateHz: 1, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0.06, gain: 0.52, noiseGain: 0.95 }), semantics: { brightness: 0.85, body: 0.3, attack: 0.02, decay: 0.4, movement: 0, space: 0.1 } },
  { id: "drum_hat_open", category: "drums", label: "Open Hat", description: "Longer open-hat noise decay.", params: P({ wave: { kind: "sine" }, subOscGain: 0, cutoffHz: 11e3, resonance: 0, attackMs: 1, decayMs: 420, sustain: 0, releaseMs: 100, lfoRateHz: 1, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0.08, gain: 0.3, noiseGain: 1 }), semantics: { brightness: 0.95, body: 0.08, attack: 0.02, decay: 0.7, movement: 0, space: 0.15 } },
  { id: "drum_shaker", category: "drums", label: "Shaker", description: "Soft sustained noise shaker texture.", params: P({ wave: { kind: "sine" }, subOscGain: 0, cutoffHz: 7e3, resonance: 0, attackMs: 30, decayMs: 90, sustain: 0.5, releaseMs: 180, lfoRateHz: 7, lfoAmount: 0.2, fmIndexMod: 0, spaceMix: 0.1, gain: 0.3, noiseGain: 0.9 }), semantics: { brightness: 0.8, body: 0.12, attack: 0.35, decay: 0.4, movement: 0.4, space: 0.2 } },
  { id: "drum_tom_low", category: "drums", label: "Low Tom", description: "Pitch-dropping low tom body.", params: P({ wave: { kind: "sine" }, subOscGain: 0, cutoffHz: 1800, resonance: 0.1, attackMs: 2, decayMs: 380, sustain: 0, releaseMs: 140, lfoRateHz: 1, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0.05, gain: 0.6, pitchDropSemis: 12, noiseGain: 0.05 }), semantics: { brightness: 0.45, body: 0.8, attack: 0.04, decay: 0.75, movement: 0, space: 0.08 } },
  { id: "drum_tom_high", category: "drums", label: "High Tom", description: "Higher, shorter pitch-dropping tom.", params: P({ wave: { kind: "sine" }, subOscGain: 0, cutoffHz: 3e3, resonance: 0.1, attackMs: 2, decayMs: 220, sustain: 0, releaseMs: 90, lfoRateHz: 1, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0.05, gain: 0.55, pitchDropSemis: 14, noiseGain: 0.05 }), semantics: { brightness: 0.6, body: 0.6, attack: 0.04, decay: 0.55, movement: 0, space: 0.08 } },
  { id: "drum_rim", category: "drums", label: "Rim Click", description: "Short resonant rim click.", params: P({ wave: { kind: "pd", break: 0.5 }, subOscGain: 0, cutoffHz: 4200, resonance: 0.7, attackMs: 1, decayMs: 70, sustain: 0, releaseMs: 40, lfoRateHz: 1, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0.03, gain: 0.45, noiseGain: 0.15 }), semantics: { brightness: 0.7, body: 0.25, attack: 0.02, decay: 0.2, movement: 0, space: 0.05 } },
  { id: "drum_crash", category: "drums", label: "Crash Wash", description: "Long noise crash wash; give it a long gate.", params: P({ wave: { kind: "sine" }, subOscGain: 0, cutoffHz: 9e3, resonance: 0.05, attackMs: 3, decayMs: 1600, sustain: 0, releaseMs: 400, lfoRateHz: 1, lfoAmount: 0, fmIndexMod: 0, spaceMix: 0.3, gain: 0.34, noiseGain: 1 }), semantics: { brightness: 0.9, body: 0.2, attack: 0.06, decay: 0.95, movement: 0, space: 0.5 } },
  { id: "fx_echo_wash", category: "effects", label: "Echo Wash", description: "Slow sine wash feeding the feedback-delay space send.", params: P({ wave: { kind: "sine" }, subOscGain: 0.2, cutoffHz: 2600, resonance: 0.1, attackMs: 250, decayMs: 900, sustain: 0.6, releaseMs: 1200, lfoRateHz: 0.4, lfoAmount: 0.3, fmIndexMod: 0, spaceMix: 0.95, gain: 0.3, noiseGain: 0 }), semantics: { brightness: 0.6, body: 0.4, attack: 0.6, decay: 0.85, movement: 0.4, space: 0.98 } },
  { id: "fx_shimmer", category: "effects", label: "Shimmer Noise", description: "High noise shimmer over a quiet FM carrier.", params: P({ wave: { kind: "fm", index: 0.6, ratio: 2 }, subOscGain: 0, cutoffHz: 12e3, resonance: 0.05, attackMs: 60, decayMs: 1100, sustain: 0.45, releaseMs: 900, lfoRateHz: 1.8, lfoAmount: 0.4, fmIndexMod: 0.3, spaceMix: 0.5, gain: 0.26, noiseGain: 0.7 }), semantics: { brightness: 0.95, body: 0.1, attack: 0.3, decay: 0.9, movement: 0.5, space: 0.8 } },
  { id: "fx_vinyl", category: "effects", label: "Vinyl Surface", description: "Dark crackle texture voice for lo-fi passages.", params: P({ wave: { kind: "pd", break: 0.3 }, subOscGain: 0, cutoffHz: 2400, resonance: 0.1, attackMs: 20, decayMs: 600, sustain: 0.7, releaseMs: 300, lfoRateHz: 2.2, lfoAmount: 0.35, fmIndexMod: 0, spaceMix: 0.12, gain: 0.3, noiseGain: 0.8 }), semantics: { brightness: 0.4, body: 0.35, attack: 0.25, decay: 0.7, movement: 0.5, space: 0.2 } },
  { id: "fx_resonant_sweep", category: "effects", label: "Resonant Sweep", description: "High-resonance sweep; movement drives the sweep depth.", params: P({ wave: { kind: "pd", break: 0.44 }, subOscGain: 0.1, cutoffHz: 1800, resonance: 0.92, attackMs: 100, decayMs: 1300, sustain: 0.55, releaseMs: 700, lfoRateHz: 0.6, lfoAmount: 0.95, fmIndexMod: 0, spaceMix: 0.35, gain: 0.34, noiseGain: 0.05 }), semantics: { brightness: 0.5, body: 0.3, attack: 0.4, decay: 0.9, movement: 0.95, space: 0.55 } },
  { id: "exp_bright_fm", category: "experimental", label: "Bright FM Edge", description: "High-index FM edge tone; definitionally abrasive.", params: P({ wave: { kind: "fm", index: 9, ratio: 3 }, subOscGain: 0, cutoffHz: 14e3, resonance: 0.05, attackMs: 2, decayMs: 500, sustain: 0.3, releaseMs: 200, lfoRateHz: 3.5, lfoAmount: 0.2, fmIndexMod: 1.5, spaceMix: 0.2, gain: 0.36, noiseGain: 0 }), semantics: { brightness: 1, body: 0.2, attack: 0.04, decay: 0.65, movement: 0.6, space: 0.3 } },
  { id: "exp_sub_depth", category: "experimental", label: "Sub Depth", description: "Sub-oscillator-dominant depth tone.", params: P({ wave: { kind: "sine" }, subOscGain: 1, cutoffHz: 500, resonance: 0.05, attackMs: 90, decayMs: 900, sustain: 0.95, releaseMs: 800, lfoRateHz: 0.25, lfoAmount: 0.1, fmIndexMod: 0, spaceMix: 0.15, gain: 0.4, noiseGain: 0 }), semantics: { brightness: 0.18, body: 1, attack: 0.45, decay: 0.85, movement: 0.2, space: 0.25 } },
  { id: "exp_cloud", category: "experimental", label: "Cloud Texture", description: "Slow granular-feel noise/FM cloud texture.", params: P({ wave: { kind: "fm", index: 0.7, ratio: 1 }, subOscGain: 0.1, cutoffHz: 3800, resonance: 0.15, attackMs: 700, decayMs: 1400, sustain: 0.85, releaseMs: 1500, lfoRateHz: 0.9, lfoAmount: 0.7, fmIndexMod: 0.6, spaceMix: 0.6, gain: 0.3, noiseGain: 0.55 }), semantics: { brightness: 0.65, body: 0.35, attack: 0.8, decay: 0.9, movement: 0.85, space: 0.9 } },
  { id: "exp_mirror_pd", category: "experimental", label: "Mirror PD", description: "Inverted-break phase tone for hollow metallic colours.", params: P({ wave: { kind: "pd", break: 0.78 }, subOscGain: 0.15, cutoffHz: 4200, resonance: 0.35, attackMs: 30, decayMs: 700, sustain: 0.6, releaseMs: 500, lfoRateHz: 1.6, lfoAmount: 0.55, fmIndexMod: 0, spaceMix: 0.35, gain: 0.38, noiseGain: 0.02 }), semantics: { brightness: 0.7, body: 0.4, attack: 0.3, decay: 0.75, movement: 0.65, space: 0.55 } }
]);
var FACTORY_PRESET_IDS = Object.freeze(FACTORY_PRESETS.map((p) => p.id));
var SEMANTIC_CONTROL_NAMES = Object.freeze(["brightness", "body", "attack", "decay", "movement", "space"]);

// src/host/baby-sound-realtime-envelope.ts
var LIVE_ENVELOPE_PRIORITY = Object.freeze({
  control: 0,
  // panic/mute/suspend/resume
  patch: 1,
  // parameter/patchChange
  notes: 2,
  // noteOn/noteOff
  expression: 3,
  // controlChange/pitchBend/channelPressure/polyPressure
  program: 4
  // programChange
});
var CAPTURE_EVENT_KINDS = Object.freeze([
  "noteOn",
  "noteOff",
  "controlChange",
  "pitchBend",
  "channelPressure",
  "programChange",
  "polyPressure"
]);
var REALTIME_CONTROL_EVENT_KINDS = Object.freeze([
  "parameter",
  "patchChange",
  "panic",
  "mute",
  "suspend",
  "resume"
]);
var ALL_REALTIME_EVENT_KINDS = Object.freeze([
  ...CAPTURE_EVENT_KINDS,
  ...REALTIME_CONTROL_EVENT_KINDS
]);
var REALTIME_EVENT_LIMITS = Object.freeze({
  defaultQueueCapacity: 512,
  maxQueueCapacity: 4096,
  defaultSafetyReserve: 64,
  maxSafetyReserve: 256,
  defaultMaxSources: 256,
  maxSources: 1024,
  maxSourceIdLength: 128,
  maxIdLength: 128,
  maxTargetLength: 256,
  maxBatchEvents: 128,
  defaultMaxEventsPerQuantum: 128,
  maxEventsPerQuantum: 512,
  defaultStaleAfterFrames: 4800,
  // 100 ms @ 48 kHz
  maxStaleAfterFrames: 48e4,
  // 10 s @ 48 kHz
  maxBlockFrames: 8192,
  maxParameterValue: 1e9,
  maxTuningCents: 2400,
  maxPriorityMagnitude: 1e6
});

// src/host/baby-sound-realtime-browser.ts
var bad = (code, msg) => {
  throw new BabySoundError(code, msg);
};
function createBrowserRealtimeHost(options) {
  if (!options || typeof options.workletUrl !== "string" || options.workletUrl.length === 0) bad("INVALID_CONFIG", "workletUrl is required");
  const timeoutMs = options.requestTimeoutMs ?? 5e3;
  const AudioCtor = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  let context = null;
  let node = null;
  let started = false;
  let requestSeq = 1;
  const pending = /* @__PURE__ */ new Map();
  const telemetryListeners = /* @__PURE__ */ new Set();
  let lastTelemetry2 = null;
  let state = null;
  const sendRequest = (msg) => {
    if (!node) return Promise.reject(new BabySoundError("NOT_STARTED", "browser realtime host not started"));
    const id = requestSeq++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new BabySoundError("WORKLET_TIMEOUT", `worklet request '${String(msg.type)}' timed out`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      try {
        node.port.postMessage({ ...msg, id });
      } catch (err) {
        clearTimeout(timer);
        pending.delete(id);
        reject(err);
      }
    });
  };
  const handleMessage = (ev) => {
    const data = ev.data;
    if (!data || typeof data !== "object") return;
    if (data.type === "telemetry") {
      const t = data;
      lastTelemetry2 = t;
      for (const cb of telemetryListeners) {
        try {
          cb(t);
        } catch {
        }
      }
      return;
    }
    if (data.type === "response") {
      const id = Number(data.id);
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      clearTimeout(entry.timer);
      if (data.ok === true) entry.resolve(data.result);
      else entry.reject(new BabySoundError("WORKLET_ERROR", String(data.error ?? "worklet request failed")));
    }
  };
  const host2 = {
    workletUrl: options.workletUrl,
    get started() {
      return started;
    },
    get sampleRate() {
      return context ? context.sampleRate : null;
    },
    get state() {
      return context ? context.state : state;
    },
    get lastTelemetry() {
      return lastTelemetry2;
    },
    async start() {
      if (started) return;
      if (!AudioCtor) bad("UNSUPPORTED", "AudioContext is not available in this environment");
      const AC = AudioCtor;
      context = new AC(options.audioContextOptions ?? { latencyHint: "interactive" });
      context.onstatechange = () => {
        state = context ? context.state : null;
      };
      state = context.state;
      if (context.state === "suspended") {
        try {
          await context.resume();
        } catch {
        }
      }
      await context.audioWorklet.addModule(options.workletUrl);
      const cfg = {
        ...options.engineConfig ?? {},
        sampleRate: context.sampleRate
      };
      node = new AudioWorkletNode(context, "simon-realtime-engine", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: {
          config: cfg,
          telemetryIntervalBlocks: options.telemetryIntervalBlocks ?? 0,
          warmupBlocks: options.warmupBlocks ?? 0
        }
      });
      node.port.onmessage = handleMessage;
      node.onprocessorerror = () => {
      };
      node.connect(context.destination);
      started = true;
    },
    async stop() {
      for (const [id, entry] of pending) {
        clearTimeout(entry.timer);
        entry.reject(new BabySoundError("STOPPED", "host stopped"));
        pending.delete(id);
      }
      if (node) {
        try {
          node.disconnect();
        } catch {
        }
        node.port.onmessage = null;
        node = null;
      }
      if (context) {
        try {
          await context.close();
        } catch {
        }
        context = null;
      }
      state = "closed";
      started = false;
    },
    enqueueEvent(event) {
      if (!node) bad("NOT_STARTED", "browser realtime host not started");
      node.port.postMessage({ type: "event", event });
    },
    enqueueEvents(events) {
      if (!node) bad("NOT_STARTED", "browser realtime host not started");
      if (!Array.isArray(events)) bad("INVALID_ARGUMENT", "events must be an array");
      if (events.length > REALTIME_EVENT_LIMITS.maxBatchEvents) {
        bad("BATCH_LIMIT", `enqueueEvents accepts at most ${REALTIME_EVENT_LIMITS.maxBatchEvents} events per message (got ${events.length})`);
      }
      node.port.postMessage({ type: "events", events });
    },
    listControls: () => sendRequest({ type: "listControls" }),
    describeControl: (path) => sendRequest({ type: "describeControl", path }),
    getControl: (path) => sendRequest({ type: "getControl", path }),
    setControl: (path, value) => sendRequest({ type: "control", path, value }),
    getState: () => sendRequest({ type: "state" }),
    getStats: () => sendRequest({ type: "stats" }),
    resetStats: async () => {
      await sendRequest({ type: "resetStats" });
    },
    panic: async () => {
      await sendRequest({ type: "panic" });
    },
    setMuted: async (muted) => {
      await sendRequest({ type: "mute", muted });
    },
    setPatch: async (patchId) => {
      await sendRequest({ type: "patch", patchId });
    },
    applyFxPatch: async (name) => {
      await sendRequest({ type: "fxPatch", patchId: name });
    },
    suspend: async () => {
      await sendRequest({ type: "suspend" });
    },
    resume: async () => {
      await sendRequest({ type: "resume" });
    },
    loadSampleAsset: (id, samples, sampleRate, rootNote = 60) => sendRequest({ type: "loadSampleAsset", sampleId: id, samples, sampleRate, rootNote }),
    getLatencyReport() {
      if (!context) {
        return Object.freeze({
          physicalMeasured: false,
          physicalNote: "Physical end-to-end latency was not measured (no AudioContext started).",
          browserEstimated: Object.freeze({
            sampleRate: 0,
            renderQuantumFrames: 128,
            renderQuantumMs: 0,
            baseLatencyMs: null,
            outputLatencyMs: null,
            estimatedPipelineAndOutputMs: null,
            apiSources: Object.freeze([]),
            note: "No browser audio pipeline active."
          })
        });
      }
      const base = typeof context.baseLatency === "number" ? context.baseLatency : null;
      const output = typeof context.outputLatency === "number" ? context.outputLatency : null;
      const sources = [];
      if (base !== null) sources.push("AudioContext.baseLatency");
      if (output !== null) sources.push("AudioContext.outputLatency");
      const estimated = base !== null && output !== null ? (base + output) * 1e3 : base !== null ? base * 1e3 : output !== null ? output * 1e3 : null;
      const quantumMs = 128 / context.sampleRate * 1e3;
      return Object.freeze({
        physicalMeasured: false,
        physicalNote: "Physical latency (OS mixer, driver, DAC, amplifier, speaker/air/Bluetooth) was NOT measured; browser baseLatency/outputLatency are estimates, not physical guarantees.",
        browserEstimated: Object.freeze({
          sampleRate: context.sampleRate,
          renderQuantumFrames: 128,
          renderQuantumMs: quantumMs,
          baseLatencyMs: base === null ? null : base * 1e3,
          outputLatencyMs: output === null ? null : output * 1e3,
          estimatedPipelineAndOutputMs: estimated,
          apiSources: Object.freeze(sources),
          note: "Browser-estimated pipeline/output latency; definitions vary and outputLatency may be absent or zero. Worklet processing time is not added as serial latency for normal non-overrun blocks."
        })
      });
    },
    onTelemetry(callback) {
      telemetryListeners.add(callback);
      return () => {
        telemetryListeners.delete(callback);
      };
    }
  };
  return host2;
}

// exhibit/realtime.ts
var PATCHES = [
  ["house_synth", "Three-oscillator house synth"],
  ["analog_synth", "Analogue-style synth"],
  ["fm_synth", "FM/PM synth"],
  ["wavetable_synth", "Wavetable synth"],
  ["noise_synth", "Noise synth"],
  ["bass_synth", "Synthesised bass"],
  ["acoustic_piano", "Acoustic piano"],
  ["tine_ep", "Tine electric piano"],
  ["reed_ep", "Reed electric piano"],
  ["organ", "Drawbar organ"],
  ["digital_drums", "Digital drum kit"],
  ["sampled", "Sampled instrument"],
  ["granular_cloud", "Granular cloud"]
];
var $ = (id) => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing element #${id}`);
  return el;
};
var logEl = $("log");
var log = (msg) => {
  const line = `[${(/* @__PURE__ */ new Date()).toISOString().slice(11, 23)}] ${msg}
`;
  logEl.textContent = (logEl.textContent ?? "") + line;
  logEl.scrollTop = logEl.scrollHeight;
};
var host = null;
var controls = [];
var seq = 1;
var mutedUi = false;
var lastTelemetry = null;
var sourceId = "diagnostic-ui";
var STATUS_KEYS = [
  ["context", "AudioContext"],
  ["sampleRate", "Sample rate"],
  ["quantum", "Render quantum"],
  ["patch", "Patch"],
  ["voices", "Voices"],
  ["suspended", "Suspended"],
  ["muted", "Muted"],
  ["queue", "Queue pending/max"],
  ["dropped", "Dropped events"],
  ["lastMs", "Last block ms"],
  ["misses", "Deadline misses"],
  ["blocks", "Blocks rendered"],
  ["latency", "Browser pipeline est."],
  ["physical", "Physical latency"]
];
function initPatchSelect() {
  const sel = $("patchSelect");
  for (const [id, label] of PATCHES) {
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = `${id} \u2014 ${label}`;
    sel.appendChild(opt);
  }
}
function renderStatus() {
  const grid = $("statusGrid");
  grid.innerHTML = "";
  const t = lastTelemetry;
  const latency = host?.getLatencyReport() ?? null;
  const values = {
    context: host ? `${host.state ?? "n/a"}${host.started ? "" : " (stopped)"}` : "not started",
    sampleRate: host?.sampleRate ? `${host.sampleRate} Hz` : "\u2014",
    quantum: t ? `${t.renderQuantumFrames ?? 128} frames` : "128 frames",
    patch: t?.activePatchId ?? "\u2014",
    voices: t ? `${t.activeVoices} active / ${t.tailVoices} tail` : "\u2014",
    suspended: t ? String(t.suspended) : "\u2014",
    muted: t ? String(t.muted) : mutedUi ? "true" : "false",
    queue: t?.queue ? `${String(t.queue.pending ?? 0)} / ${String(t.queue.maxPending ?? 0)} max` : "\u2014",
    dropped: t ? String(t.queue ? Object.values({ a: t.queue.overflowDropped ?? 0, b: t.queue.droppedLate ?? 0, c: t.queue.rejectedStale ?? 0, d: t.queue.rejectedInvalid ?? 0 }).reduce((a, b) => a + Number(b), 0) : 0) : "\u2014",
    lastMs: t ? `${t.lastProcessMs.toFixed(3)} ms` : "\u2014",
    misses: t ? String(t.deadlineMisses) : "\u2014",
    blocks: t ? String(t.block) : "\u2014",
    latency: latency ? latency.browserEstimated.estimatedPipelineAndOutputMs !== null ? `${latency.browserEstimated.estimatedPipelineAndOutputMs.toFixed(2)} ms (browser est.)` : "unavailable" : "\u2014",
    physical: "not measured"
  };
  for (const [key, label] of STATUS_KEYS) {
    const row = document.createElement("div");
    const k = document.createElement("span");
    k.textContent = label;
    const v = document.createElement("span");
    v.textContent = values[key] ?? "\u2014";
    row.appendChild(k);
    row.appendChild(v);
    grid.appendChild(row);
  }
  $("stateBadge").textContent = host ? host.started ? `running \xB7 ${host.state ?? "active"}` : "stopped" : "not started";
  if (latency) {
    const b = latency.browserEstimated;
    $("latencyNote").textContent = `Latency separation: browser-estimated baseLatency=${b.baseLatencyMs !== null ? b.baseLatencyMs.toFixed(2) + " ms" : "n/a"}, outputLatency=${b.outputLatencyMs !== null ? b.outputLatencyMs.toFixed(2) + " ms" : "n/a"}, render quantum=${b.renderQuantumMs.toFixed(3)} ms. Physical end-to-end latency NOT measured.`;
  }
}
function setMeter(barId, valId, value) {
  const pct = Math.max(0, Math.min(100, value * 100));
  const bar = $(barId);
  bar.style.width = `${pct}%`;
  $(valId).textContent = value.toFixed(3);
}
function onTelemetry(t) {
  lastTelemetry = t;
  setMeter("meterL", "meterLVal", t.meters.peakLeft);
  setMeter("meterR", "meterRVal", t.meters.peakRight);
  setMeter("rmsL", "rmsLVal", t.meters.rmsLeft);
  setMeter("rmsR", "rmsRVal", t.meters.rmsRight);
  renderStatus();
}
function controlRow(c) {
  const row = document.createElement("div");
  row.className = "ctrl";
  const label = document.createElement("label");
  label.textContent = `${c.path} \u2014 ${c.label} [${c.unit}]${c.readOnly ? " (read-only)" : ""}`;
  row.appendChild(label);
  const val = document.createElement("span");
  val.className = "val";
  val.textContent = String(c.value);
  if (c.readOnly) {
    row.appendChild(val);
    return row;
  }
  if (c.kind === "continuous" || c.kind === "integer") {
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(c.min ?? 0);
    input.max = String(c.max ?? 1);
    input.step = c.kind === "integer" ? "1" : String(Math.max(1e-4, ((c.max ?? 1) - (c.min ?? 0)) / 200));
    input.value = String(c.value);
    input.addEventListener("change", () => {
      void applyControl(c.path, Number(input.value), val);
    });
    input.addEventListener("input", () => {
      val.textContent = input.value;
    });
    row.appendChild(input);
    row.appendChild(val);
  } else if (c.kind === "boolean") {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = Boolean(c.value);
    input.addEventListener("change", () => {
      void applyControl(c.path, input.checked, val);
    });
    row.appendChild(input);
    row.appendChild(val);
  } else {
    const select = document.createElement("select");
    for (const opt of c.options ?? []) {
      const o = document.createElement("option");
      o.value = opt;
      o.textContent = opt;
      select.appendChild(o);
    }
    select.value = String(c.value);
    select.addEventListener("change", () => {
      void applyControl(c.path, select.value, val);
    });
    row.appendChild(select);
    row.appendChild(val);
  }
  return row;
}
async function applyControl(path, value, valEl) {
  if (!host) return;
  try {
    const res = await host.setControl(path, value);
    valEl.textContent = String(res.after);
    log(`set ${path} = ${String(res.after)}${res.clamped ? " (clamped)" : ""}`);
  } catch (err) {
    log(`set ${path} failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}
function renderControls(filterText = "") {
  const hostEl = $("controlsHost");
  hostEl.innerHTML = "";
  const q = filterText.trim().toLowerCase();
  const filtered = q ? controls.filter((c) => c.path.toLowerCase().includes(q) || c.label.toLowerCase().includes(q)) : controls;
  const groups = /* @__PURE__ */ new Map();
  for (const c of filtered) {
    const g = c.group === "status" ? "status (read-only)" : c.group;
    const list = groups.get(g) ?? [];
    list.push(c);
    groups.set(g, list);
  }
  for (const [group, list] of groups) {
    const details = document.createElement("details");
    if (["master", "engine", "instrument", "effects", "instrument.synth", "granular"].includes(group)) details.open = group === "master" || group === "instrument";
    const summary = document.createElement("summary");
    summary.textContent = `${group} (${list.length})`;
    details.appendChild(summary);
    const grid = document.createElement("div");
    grid.className = "controls";
    for (const c of list) grid.appendChild(controlRow(c));
    details.appendChild(grid);
    hostEl.appendChild(details);
  }
}
async function activate() {
  if (host?.started) return;
  $("activate").disabled = true;
  try {
    host = createBrowserRealtimeHost({
      workletUrl: new URL("./realtime-worklet.bundle.js", location.href).href,
      audioContextOptions: { latencyHint: "interactive" },
      engineConfig: {
        maxVoices: 16,
        maxBlockFrames: 512,
        patchId: "house_synth",
        effects: {
          inserts: [{ type: "svf", params: { freqHz: 2200, resonance: 0.25 } }, { type: "chorus", mix: 0.35 }],
          sends: { hall: { chain: [{ type: "reverb", params: { decay: 0.55 } }], returnMix: 0.28 } },
          master: [{ type: "tape", params: { drive: 0.45, soften: 0.5, tone: 0.6, output: 0.5 } }, { type: "dynamics", params: { threshold: 0.7, ratio: 0.4, output: 0.1, limiter: 1 } }]
        },
        granular: { enabled: false, bufferSeconds: 0.5, seed: 5 }
      },
      telemetryIntervalBlocks: 16,
      warmupBlocks: 32
    });
    host.onTelemetry(onTelemetry);
    await host.start();
    controls = await host.listControls();
    renderControls("");
    const st = await host.getState();
    lastTelemetry = {
      block: 0,
      frame: st.currentFrame,
      time: null,
      meters: st.meters,
      activeVoices: st.activeVoices,
      tailVoices: st.tailVoices,
      suspended: st.suspended,
      muted: st.muted,
      activePatchId: st.activePatchId,
      queue: st.queue,
      lastProcessMs: 0,
      deadlineMisses: 0
    };
    renderStatus();
    $("connectBadge").textContent = "Connect bridge ready: window.__simonRealtimeBridge.enqueueEvent(ScheduledAudioEvent) \xB7 sample-offset + deterministic ordering \xB7 Connect owns transport";
    window.__simonRealtimeBridge = {
      contract: "simon.connect.live-envelope.v1-pending",
      host,
      enqueueEvent: (event) => host?.enqueueEvent(event),
      enqueueEvents: (events) => host?.enqueueEvents(events),
      listControls: () => host?.listControls(),
      setControl: (path, value) => host?.setControl(path, value),
      getControl: (path) => host?.getControl(path),
      panic: () => host?.panic(),
      setMuted: (m) => host?.setMuted(m),
      getLatencyReport: () => host?.getLatencyReport()
    };
    log(`Audio activated: sample rate ${host.sampleRate} Hz, ${controls.length} controls discovered`);
  } catch (err) {
    log(`Activation failed: ${err instanceof Error ? err.message : String(err)}`);
    $("activate").disabled = false;
  }
}
function sendNote(kind, offset) {
  if (!host) {
    log("Activate audio first");
    return;
  }
  const note = Number($("noteInput").value);
  const vel = Number($("velInput").value);
  const event = {
    kind,
    seq: seq++,
    channel: 0,
    key: note,
    value: kind === "noteOn" ? vel : 0,
    sourceId,
    ...offset !== void 0 ? { offsetInBlock: offset } : {}
  };
  host.enqueueEvent(event);
  log(`${kind} note=${note} vel=${vel}${offset !== void 0 ? ` offset=${offset}` : ""}`);
}
function wireUi() {
  initPatchSelect();
  renderStatus();
  $("activate").addEventListener("click", () => {
    void activate();
  });
  $("noteOnBtn").addEventListener("click", () => sendNote("noteOn"));
  $("noteOffBtn").addEventListener("click", () => sendNote("noteOff"));
  $("offsetNoteBtn").addEventListener("click", () => {
    const off = Math.max(0, Math.min(511, Math.round(Number($("offsetInput").value))));
    sendNote("noteOn", off);
    window.setTimeout(() => sendNote("noteOff"), 250);
  });
  $("panicBtn").addEventListener("click", () => {
    if (host) {
      void host.panic();
      log("panic");
    }
  });
  $("muteBtn").addEventListener("click", () => {
    mutedUi = !mutedUi;
    $("muteBtn").textContent = mutedUi ? "Unmute" : "Mute";
    if (host) {
      void host.setMuted(mutedUi);
      log(`mute=${mutedUi}`);
    }
  });
  $("stopBtn").addEventListener("click", async () => {
    if (!host) return;
    await host.stop();
    log("stopped");
    renderStatus();
    $("activate").disabled = false;
  });
  $("patchSelect").addEventListener("change", () => {
    const id = $("patchSelect").value;
    if (host) {
      void host.setPatch(id).then(() => log(`patch=${id}`)).catch((e) => log(`patch failed: ${String(e)}`));
    }
  });
  $("fxPatchSelect").addEventListener("change", () => {
    const id = $("fxPatchSelect").value;
    if (host) {
      void host.applyFxPatch(id).then(() => log(`fxPatch=${id}`)).catch((e) => log(`fxPatch failed: ${String(e)}`));
    }
  });
  const gain = $("masterGain");
  gain.addEventListener("input", () => {
    $("masterGainVal").textContent = Number(gain.value).toFixed(2);
    if (host) void host.setControl("master.gain", Number(gain.value)).catch(() => {
    });
  });
  $("filterInput").addEventListener("input", () => renderControls($("filterInput").value));
}
wireUi();
window.__realtimeDiagnostic = {
  getHost: () => host,
  activate,
  sendNote,
  getControls: () => controls,
  getLastTelemetry: () => lastTelemetry,
  isReady: () => Boolean(host?.started)
};
