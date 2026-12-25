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
var P = (p2) => Object.freeze({ ...p2 });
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
var FACTORY_PRESET_IDS = Object.freeze(FACTORY_PRESETS.map((p2) => p2.id));
var SEMANTIC_CONTROL_NAMES = Object.freeze(["brightness", "body", "attack", "decay", "movement", "space"]);

// src/host/baby-sound-effects.ts
var bad = (code, msg) => {
  throw new BabySoundError(code, msg);
};
var isInt = (x) => typeof x === "number" && Number.isSafeInteger(x);
var EFFECT_LIMITS = Object.freeze({
  minSampleRate: 8e3,
  maxSampleRate: 96e3,
  defaultSampleRate: 48e3,
  maxBlockFrames: 8192,
  bypassFadeMs: 5,
  maxEffectsPerRack: 32,
  maxDelaySeconds: 2,
  maxReverbPreDelaySeconds: 0.1,
  maxGrainsUnsupported: 0
});
function clampFinite(name, value, min, max, integer = false) {
  if (typeof value !== "number" || !Number.isFinite(value)) bad("INVALID_PARAMETER", `${name} must be a finite number`);
  let v = Math.max(min, Math.min(max, value));
  if (integer) v = Math.round(v);
  return v;
}
var p = (name, label, unit, min, max, def, integer = false) => Object.freeze({ name, label, unit, min, max, default: def, integer });
var EFFECT_DESCRIPTORS = Object.freeze([
  {
    type: "svf",
    label: "State-variable filter",
    processing: "stereo-to-stereo",
    parameters: [
      p("freqHz", "Cutoff", "Hz", 20, 16e3, 1200),
      p("resonance", "Resonance", "norm", 0, 1, 0.4),
      p("drive", "Drive", "norm", 0, 1, 0.5),
      p("mode", "Mode (0 low, 1 high, 2 band, 3 notch, 4 peak)", "index", 0, 4, 0, true)
    ],
    attribution: "Adapted from DaisySP Svf (MIT, Electrosmith 2020); credit Andrew Simper / Laurent de Soras / Stefan Diedrichsen.",
    notes: "Double-sampled stable state-variable filter; trigger output mode selects one of low/high/band/notch/peak."
  },
  {
    type: "dcblock",
    label: "DC blocker",
    processing: "stereo-to-stereo",
    parameters: [p("cutoffHz", "High-pass cutoff", "Hz", 1, 200, 10)],
    attribution: "Adapted from DaisySP DcBlock pattern (MIT, Electrosmith 2020).",
    notes: "One-pole DC-blocking high-pass with sample-rate-derived coefficient."
  },
  {
    type: "delay",
    label: "Feedback delay",
    processing: "stereo-to-stereo",
    parameters: [
      p("timeMs", "Delay time", "ms", 1, 2e3, 250),
      p("feedback", "Feedback", "norm", 0, 0.95, 0.35),
      p("toneHz", "Feedback low-pass", "Hz", 100, 12e3, 4e3)
    ],
    attribution: "Adapted from DaisySP DelayLine design (MIT, Electrosmith 2020); implementation rewritten for SIMON block contract.",
    notes: "Circular delay line (<=2 s) with linear interpolation and one-pole low-pass in the bounded feedback path."
  },
  {
    type: "chorus",
    label: "Stereo chorus",
    processing: "stereo-to-stereo",
    parameters: [
      p("rateHz", "LFO rate", "Hz", 0.05, 10, 0.3),
      p("depth", "LFO depth", "norm", 0, 0.93, 0.9),
      p("delayMs", "Base delay", "ms", 0.1, 8, 6.025),
      p("feedback", "Feedback", "norm", 0, 0.9, 0.2),
      p("panL", "Left pan", "norm", 0, 1, 0.25),
      p("panR", "Right pan", "norm", 0, 1, 0.75)
    ],
    attribution: "Adapted from DaisySP Chorus/ChorusEngine (MIT, Electrosmith 2020; Ben Sergentanis).",
    notes: "Two triangle-LFO modulated delay engines with Daisy pan topology; delay buffer scaled from 50 ms @ 48 kHz to active sample rate."
  },
  {
    type: "phaser",
    label: "Phaser",
    processing: "stereo-to-stereo",
    parameters: [
      p("poles", "All-pass stages", "count", 1, 8, 4, true),
      p("rateHz", "LFO rate", "Hz", 0.05, 8, 0.3),
      p("depth", "LFO depth", "norm", 0, 1, 0.9),
      p("centerHz", "All-pass frequency", "Hz", 20, 8e3, 200),
      p("feedback", "Feedback", "norm", 0, 0.75, 0.2)
    ],
    attribution: "Adapted from DaisySP Phaser/PhaserEngine (MIT, Electrosmith 2020; Ben Sergentanis).",
    notes: "Up to eight first-order all-pass stages with triangle LFO modulation and bounded feedback; delay line scaled with sample rate."
  },
  {
    type: "reverb",
    label: "Dattorro plate reverb",
    processing: "stereo-to-stereo",
    parameters: [
      p("preDelay", "Pre-delay", "s", 0, 0.1, 0.01),
      p("preFilter", "Input damping", "norm", 0.01, 1, 0.85),
      p("decay", "Decay", "norm", 0, 0.9, 0.75),
      p("damping", "Tank damping", "norm", 0.01, 0.99, 0.95),
      p("inputDiffusion1", "Input diffusion 1", "norm", 0, 0.95, 0.75),
      p("inputDiffusion2", "Input diffusion 2", "norm", 0, 0.95, 0.625),
      p("decayDiffusion", "Decay diffusion", "norm", 0, 0.95, 0.7),
      p("output", "Wet output trim", "norm", 0, 2, 0.6)
    ],
    attribution: "Adapted from el-visio/dattorro-verb (MIT); algorithm Jon Dattorro, Effect Design Part 1.",
    notes: "Compact IIR feedback delay network. Fixed delay lengths normalized from the 48 kHz reference by sr/48000; mono-summed input feeds a stereo tank."
  },
  {
    type: "dynamics",
    label: "Dynamics (compressor/gate/limiter)",
    processing: "stereo-to-stereo",
    parameters: [
      p("threshold", "Threshold", "norm", 0, 1, 0.6),
      p("ratio", "Ratio", "norm", 0, 1, 0.4),
      p("output", "Output gain", "norm", 0, 1, 0.1),
      p("attack", "Attack", "norm", 0, 1, 0.18),
      p("release", "Release", "norm", 0, 1, 0.55),
      p("limiter", "Limiter", "norm", 0, 1, 1),
      p("gateThreshold", "Gate threshold", "norm", 0, 1, 0),
      p("gateAttack", "Gate attack", "norm", 0, 1, 0.1),
      p("gateRelease", "Gate release", "norm", 0, 1, 0.5)
    ],
    attribution: "Adapted from mda Dynamics by Paul Kellett (MIT option), Copyright (c) 2008 Paul Kellett.",
    notes: "Peak detector with compressor/expander, limiter and downward gate. Internal mda fx-mix parameter replaced by SIMON's dry/wet wrapper."
  },
  {
    type: "leslie",
    label: "Rotary speaker (Leslie)",
    processing: "stereo-to-stereo",
    parameters: [
      p("speed", "Speed (0 stop, <0.5 slow, >=0.5 fast)", "norm", 0, 1, 0.66),
      p("lowWidth", "Low drum width", "norm", 0, 1, 0.5),
      p("lowThrob", "Low throb", "norm", 0, 1, 0.6),
      p("hiWidth", "Horn width", "norm", 0, 1, 0.7),
      p("hiDepth", "Horn Doppler depth", "norm", 0, 1, 0.6),
      p("hiThrob", "Horn throb", "norm", 0, 1, 0.7),
      p("crossover", "Crossover", "norm", 0, 1, 0.48),
      p("output", "Output level", "norm", 0, 1, 0.5),
      p("rate", "Motor speed scale", "norm", 0, 1, 0.5)
    ],
    attribution: "Adapted from mda Leslie by Paul Kellett (MIT option), Copyright (c) 2008 Paul Kellett.",
    notes: "Two-way crossover into rotating low drum and Doppler horn with acceleration momentum; delay ring scaled with sample rate."
  },
  {
    type: "tape",
    label: "Tape colour (FromTape)",
    processing: "stereo-to-stereo",
    parameters: [
      p("drive", "Input drive", "norm", 0, 1, 0.5),
      p("soften", "Soften", "norm", 0, 1, 0.5),
      p("tone", "Tone", "norm", 0, 1, 0.5),
      p("output", "Output gain", "norm", 0, 1, 0.5)
    ],
    attribution: "Adapted from Airwindows FromTape by Chris Johnson (MIT), Copyright (c) 2016 airwindows.",
    notes: "Cascaded 26-stage IIR subtract network, three-phase midroller softening and \u03C0/2 bridge rectifier warping. Host VST wrapper, SDK and dither removed; xorshift noise seeded deterministically."
  }
]);
var DESCRIPTOR_BY_TYPE = new Map(EFFECT_DESCRIPTORS.map((d) => [d.type, d]));
function describeEffect(type) {
  const d = DESCRIPTOR_BY_TYPE.get(type);
  if (!d) bad("UNKNOWN_EFFECT", `unknown effect type '${type}'. Known: ${EFFECT_DESCRIPTORS.map((x) => x.type).join(", ")}`);
  return d;
}
var BaseEffect = class {
  descriptor;
  id;
  type;
  sampleRate = 0;
  maxBlockFrames = 0;
  prepared = false;
  bypassed = false;
  mixValue = 1;
  dryL = new Float32Array(0);
  dryR = new Float32Array(0);
  scratchR = new Float32Array(0);
  bypassGain = 1;
  mixGain = 1;
  params;
  constructor(type, id, params) {
    this.type = type;
    this.id = id;
    this.descriptor = describeEffect(type);
    this.params = {};
    for (const spec of this.descriptor.parameters) this.params[spec.name] = spec.default;
    if (params) {
      for (const [name, value] of Object.entries(params)) this.setParameter(name, value);
    }
  }
  prepare(sampleRate2, maxBlockFrames) {
    if (!Number.isFinite(sampleRate2) || sampleRate2 < EFFECT_LIMITS.minSampleRate || sampleRate2 > EFFECT_LIMITS.maxSampleRate) {
      bad("INVALID_SAMPLE_RATE", `sampleRate must be in [${EFFECT_LIMITS.minSampleRate}, ${EFFECT_LIMITS.maxSampleRate}]`);
    }
    if (!isInt(maxBlockFrames) || maxBlockFrames < 1 || maxBlockFrames > EFFECT_LIMITS.maxBlockFrames) {
      bad("INVALID_BLOCK_SIZE", `maxBlockFrames must be integer in [1, ${EFFECT_LIMITS.maxBlockFrames}]`);
    }
    this.sampleRate = sampleRate2;
    this.maxBlockFrames = maxBlockFrames;
    this.dryL = new Float32Array(maxBlockFrames);
    this.dryR = new Float32Array(maxBlockFrames);
    this.scratchR = new Float32Array(maxBlockFrames);
    this.prepareKernel(sampleRate2, maxBlockFrames);
    this.prepared = true;
    this.reset();
  }
  reset() {
    if (!this.prepared) return;
    this.resetKernel();
    this.bypassGain = this.bypassed ? 0 : 1;
    this.mixGain = this.mixValue;
  }
  setBypass(bypass) {
    this.bypassed = !!bypass;
  }
  get bypass() {
    return this.bypassed;
  }
  setMix(mix) {
    this.mixValue = clampFinite("mix", mix, 0, 1);
  }
  get mix() {
    return this.mixValue;
  }
  setParameter(name, value) {
    const spec = this.descriptor.parameters.find((x) => x.name === name);
    if (!spec) bad("UNKNOWN_PARAMETER", `effect '${this.type}' has no parameter '${name}'`);
    this.params[name] = clampFinite(name, value, spec.min, spec.max, spec.integer === true);
    if (this.prepared) this.applyParameters();
  }
  getParameter(name) {
    if (!(name in this.params)) bad("UNKNOWN_PARAMETER", `effect '${this.type}' has no parameter '${name}'`);
    return this.params[name];
  }
  process(left, right, frames) {
    if (!this.prepared) bad("NOT_PREPARED", "call prepare(sampleRate, maxBlockFrames) before processing");
    if (!isInt(frames) || frames < 0 || frames > this.maxBlockFrames) bad("INVALID_BLOCK_SIZE", `frames must be integer in [0, ${this.maxBlockFrames}]`);
    if (!(left instanceof Float32Array)) bad("INVALID_BLOCK", "left buffer must be Float32Array");
    if (right !== null && !(right instanceof Float32Array)) bad("INVALID_BLOCK", "right buffer must be Float32Array or null");
    if (left.length < frames || right !== null && right.length < frames) bad("INVALID_BLOCK", "buffer shorter than frames");
    if (frames === 0) return;
    const isMono = right === null;
    const dryL = this.dryL;
    const dryR = this.dryR;
    const scratch = this.scratchR;
    const wetR = isMono ? scratch : right;
    for (let i = 0; i < frames; i++) {
      dryL[i] = left[i];
      if (isMono) {
        wetR[i] = left[i];
        dryR[i] = left[i];
      } else {
        dryR[i] = right[i];
      }
    }
    this.processStereoKernel(left, wetR, frames);
    const fadeSamples = Math.max(1, Math.round(EFFECT_LIMITS.bypassFadeMs / 1e3 * this.sampleRate));
    const bypassTarget = this.bypassed ? 0 : 1;
    const bypassStep = 1 / fadeSamples;
    const mixTarget = this.mixValue;
    if (this.mixGain !== mixTarget) {
      const diff = mixTarget - this.mixGain;
      const step = Math.sign(diff) * Math.min(Math.abs(diff), 1 / fadeSamples * frames);
      this.mixGain = Math.max(0, Math.min(1, this.mixGain + step));
      if (Math.abs(this.mixGain - mixTarget) < 1e-9) this.mixGain = mixTarget;
    }
    const mixG = this.mixGain;
    let bpG = this.bypassGain;
    if (isMono) {
      for (let i = 0; i < frames; i++) {
        if (bpG !== bypassTarget) {
          bpG = bypassTarget > bpG ? Math.min(bypassTarget, bpG + bypassStep) : Math.max(bypassTarget, bpG - bypassStep);
        }
        const wet = 0.5 * (left[i] + wetR[i]);
        const dry = dryL[i];
        const g = mixG * bpG;
        left[i] = dry + (wet - dry) * g;
      }
    } else {
      for (let i = 0; i < frames; i++) {
        if (bpG !== bypassTarget) {
          bpG = bypassTarget > bpG ? Math.min(bypassTarget, bpG + bypassStep) : Math.max(bypassTarget, bpG - bypassStep);
        }
        const g = mixG * bpG;
        left[i] = dryL[i] + (left[i] - dryL[i]) * g;
        wetR[i] = dryR[i] + (wetR[i] - dryR[i]) * g;
      }
    }
    this.bypassGain = bpG;
  }
  getState() {
    return Object.freeze({
      id: this.id,
      type: this.type,
      sampleRate: this.sampleRate,
      maxBlockFrames: this.maxBlockFrames,
      prepared: this.prepared,
      bypass: this.bypassed,
      mix: this.mixValue,
      latencySamples: this.prepared ? this.kernelLatencySamples() : 0,
      tailSeconds: this.prepared ? this.kernelTailSeconds() : 0,
      memoryBytes: this.prepared ? this.dryL.byteLength + this.dryR.byteLength + this.scratchR.byteLength + this.kernelMemoryBytes() : 0,
      parameters: Object.freeze({ ...this.params })
    });
  }
};
var SvfEffect = class extends BaseEffect {
  fc = 1200;
  res = 0.4;
  drive = 0.5;
  mode = 0;
  st = {
    low: [0, 0],
    band: [0, 0],
    outLow: [0, 0],
    outHigh: [0, 0],
    outBand: [0, 0],
    outPeak: [0, 0],
    outNotch: [0, 0],
    freq: 0,
    damp: 0,
    driveCoef: 0
  };
  prepareKernel(_sr) {
    this.resetKernel();
  }
  resetKernel() {
    this.st.low = [0, 0];
    this.st.band = [0, 0];
    this.st.outLow = [0, 0];
    this.st.outHigh = [0, 0];
    this.st.outBand = [0, 0];
    this.st.outPeak = [0, 0];
    this.st.outNotch = [0, 0];
    this.applyParameters();
  }
  applyParameters() {
    this.fc = this.params.freqHz;
    this.res = this.params.resonance;
    this.drive = this.params.drive;
    this.mode = this.params.mode;
    this.recalc();
  }
  recalc() {
    const sr = this.sampleRate || 48e3;
    const f = Math.max(1e-6, Math.min(sr / 3, this.fc));
    const freq = 2 * Math.sin(Math.PI * Math.min(0.25, f / (sr * 2)));
    const damp = Math.min(2 * (1 - Math.pow(this.res, 0.25)), Math.min(2, 2 / freq - freq * 0.5));
    this.st.freq = freq;
    this.st.damp = damp;
    this.st.driveCoef = Math.max(0, Math.min(1, this.drive)) * this.res;
  }
  processStereoKernel(left, right, frames) {
    const { freq, damp, driveCoef } = this.st;
    const mode = this.mode;
    for (let ch = 0; ch < 2; ch++) {
      const buf = ch === 0 ? left : right;
      let low = this.st.low[ch];
      let band = this.st.band[ch];
      for (let i = 0; i < frames; i++) {
        const input = buf[i];
        let notch = input - damp * band;
        low = low + freq * band;
        let high = notch - low;
        band = freq * high + band - driveCoef * band * band * band;
        let oLow = 0.5 * low;
        let oHigh = 0.5 * high;
        let oBand = 0.5 * band;
        let oPeak = 0.5 * (low - high);
        let oNotch = 0.5 * notch;
        notch = input - damp * band;
        low = low + freq * band;
        high = notch - low;
        band = freq * high + band - driveCoef * band * band * band;
        oLow += 0.5 * low;
        oHigh += 0.5 * high;
        oBand += 0.5 * band;
        oPeak += 0.5 * (low - high);
        oNotch += 0.5 * notch;
        buf[i] = mode === 0 ? oLow : mode === 1 ? oHigh : mode === 2 ? oBand : mode === 3 ? oNotch : oPeak;
      }
      this.st.low[ch] = low;
      this.st.band[ch] = band;
      this.st.outLow[ch] = 0;
      this.st.outHigh[ch] = 0;
      this.st.outBand[ch] = 0;
      this.st.outPeak[ch] = 0;
      this.st.outNotch[ch] = 0;
    }
  }
  kernelLatencySamples() {
    return 0;
  }
  kernelTailSeconds() {
    return 0;
  }
  kernelMemoryBytes() {
    return 0;
  }
};
var DcBlockEffect = class extends BaseEffect {
  cutoff = 10;
  coeff = 0.997;
  x1 = [0, 0];
  y1 = [0, 0];
  prepareKernel(sr) {
    this.coeff = Math.exp(-2 * Math.PI * Math.min(this.cutoff, sr * 0.49) / sr);
  }
  resetKernel() {
    this.x1 = [0, 0];
    this.y1 = [0, 0];
    this.prepareKernel(this.sampleRate);
  }
  applyParameters() {
    this.cutoff = this.params.cutoffHz;
    this.coeff = Math.exp(-2 * Math.PI * Math.min(this.cutoff, this.sampleRate * 0.49) / this.sampleRate);
  }
  processStereoKernel(left, right, frames) {
    const c = this.coeff;
    for (let ch = 0; ch < 2; ch++) {
      const buf = ch === 0 ? left : right;
      let xp = this.x1[ch];
      let yp = this.y1[ch];
      for (let i = 0; i < frames; i++) {
        const x = buf[i];
        const y = x - xp + c * yp;
        xp = x;
        yp = y;
        buf[i] = y;
      }
      this.x1[ch] = xp;
      this.y1[ch] = yp;
    }
  }
  kernelLatencySamples() {
    return 0;
  }
  kernelTailSeconds() {
    return 0;
  }
  kernelMemoryBytes() {
    return 0;
  }
};
var DelayEffect = class extends BaseEffect {
  timeMs = 250;
  feedback = 0.35;
  toneHz = 4e3;
  delaySamples = 0;
  buffers = [new Float32Array(0), new Float32Array(0)];
  writePos = [0, 0];
  lpState = [0, 0];
  lpCoeff = 0.5;
  mask = 0;
  prepareKernel(sr) {
    const size = 1 << Math.ceil(Math.log2(Math.max(8, Math.ceil(sr * EFFECT_LIMITS.maxDelaySeconds) + 4)));
    this.buffers = [new Float32Array(size), new Float32Array(size)];
    this.mask = size - 1;
    this.resetKernel();
  }
  resetKernel() {
    this.buffers[0].fill(0);
    this.buffers[1].fill(0);
    this.writePos = [0, 0];
    this.lpState = [0, 0];
    this.applyParameters();
  }
  applyParameters() {
    this.timeMs = this.params.timeMs;
    this.feedback = this.params.feedback;
    this.toneHz = this.params.toneHz;
    const sr = this.sampleRate || 48e3;
    this.delaySamples = Math.max(1, Math.min(this.mask - 2, this.timeMs / 1e3 * sr));
    this.lpCoeff = 1 - Math.exp(-2 * Math.PI * Math.min(this.toneHz, sr * 0.49) / sr);
  }
  processStereoKernel(left, right, frames) {
    const mask = this.mask;
    const d = this.delaySamples;
    const di = Math.floor(d);
    const frac = d - di;
    const c = this.lpCoeff;
    const fb = this.feedback;
    for (let ch = 0; ch < 2; ch++) {
      const buf = ch === 0 ? left : right;
      const line = this.buffers[ch];
      let wp = this.writePos[ch];
      let lp = this.lpState[ch];
      for (let i = 0; i < frames; i++) {
        const a = line[wp - di & mask];
        const b = line[wp - di - 1 & mask];
        const delayed = a + (b - a) * frac;
        lp += c * (delayed - lp);
        const x = buf[i];
        line[wp & mask] = x + fb * lp;
        wp = wp + 1 & mask;
        buf[i] = delayed;
      }
      this.writePos[ch] = wp;
      this.lpState[ch] = lp;
    }
  }
  kernelLatencySamples() {
    return 0;
  }
  kernelTailSeconds() {
    return this.timeMs / 1e3 * (1 + Math.min(8, this.feedback * 8));
  }
  kernelMemoryBytes() {
    return this.buffers[0].byteLength + this.buffers[1].byteLength;
  }
};
function daisyDelayInit(size) {
  return { line: new Float32Array(size), mask: size - 1, writePtr: 0, delayInt: 1, delayFrac: 0 };
}
function daisyDelayReset(d) {
  d.line.fill(0);
  d.writePtr = 0;
  d.delayInt = 1;
  d.delayFrac = 0;
}
function daisyDelaySetDelay(d, delay) {
  const cl = Math.max(0, Math.min(d.mask, delay));
  const i = Math.trunc(cl);
  d.delayInt = Math.min(d.mask, i);
  d.delayFrac = cl - i;
}
function daisyDelayWrite(d, sample) {
  d.line[d.writePtr] = sample;
  d.writePtr = (d.writePtr - 1 + d.line.length) % d.line.length;
}
function daisyDelayRead(d) {
  const a = d.line[d.writePtr + d.delayInt & d.mask];
  const b = d.line[d.writePtr + d.delayInt + 1 & d.mask];
  return a + (b - a) * d.delayFrac;
}
var ChorusEffect = class extends BaseEffect {
  rateHz = 0.3;
  depth = 0.9;
  delayMs = 6.025;
  feedback = 0.2;
  pan = [0.25, 0.75];
  engines = [];
  sampleRateLocal = 48e3;
  prepareKernel(sr) {
    this.sampleRateLocal = sr;
    const size = 1 << Math.ceil(Math.log2(Math.max(8, Math.ceil(sr * 0.05) + 8)));
    this.engines = [0, 1].map(() => ({
      del: daisyDelayInit(size),
      lfoPhase: 0,
      lfoFreq: 0,
      lfoAmp: 0,
      delaySamples: 1,
      feedback: 0
    }));
    this.resetKernel();
  }
  resetKernel() {
    for (const e of this.engines) {
      daisyDelayReset(e.del);
      e.lfoPhase = 0;
    }
    this.applyParameters();
  }
  applyParameters() {
    const sr = this.sampleRateLocal || this.sampleRate || 48e3;
    this.rateHz = this.params.rateHz;
    this.depth = this.params.depth;
    this.delayMs = this.params.delayMs;
    this.feedback = this.params.feedback;
    this.pan = [this.params.panL, this.params.panR];
    for (const e of this.engines) {
      e.delaySamples = Math.max(0.1, this.delayMs) * 1e-3 * sr;
      e.feedback = this.feedback;
      const f = 4 * this.rateHz / sr;
      const sign = e.lfoFreq < 0 ? -1 : 1;
      e.lfoFreq = Math.max(-0.25, Math.min(0.25, f * sign));
      e.lfoAmp = Math.min(this.depth, 0.93) * e.delaySamples;
    }
  }
  processLfo(e) {
    e.lfoPhase += e.lfoFreq;
    if (e.lfoPhase > 1) {
      e.lfoPhase = 1 - (e.lfoPhase - 1);
      e.lfoFreq *= -1;
    } else if (e.lfoPhase < -1) {
      e.lfoPhase = -1 - (e.lfoPhase + 1);
      e.lfoFreq *= -1;
    }
    return e.lfoPhase * e.lfoAmp;
  }
  processStereoKernel(left, right, frames) {
    const e0 = this.engines[0];
    const e1 = this.engines[1];
    const p0 = this.pan[0];
    const p1 = this.pan[1];
    for (let i = 0; i < frames; i++) {
      const inL = left[i];
      const inR = right[i];
      const lfo0 = this.processLfo(e0);
      daisyDelaySetDelay(e0.del, lfo0 + e0.delaySamples);
      const out0 = daisyDelayRead(e0.del);
      daisyDelayWrite(e0.del, inL + out0 * e0.feedback);
      const sig0 = (inL + out0) * 0.5;
      const lfo1 = this.processLfo(e1);
      daisyDelaySetDelay(e1.del, lfo1 + e1.delaySamples);
      const out1 = daisyDelayRead(e1.del);
      daisyDelayWrite(e1.del, inR + out1 * e1.feedback);
      const sig1 = (inR + out1) * 0.5;
      const sl = (1 - p0) * sig0 + (1 - p1) * sig1;
      const sr = p0 * sig0 + p1 * sig1;
      left[i] = sl * 0.5;
      right[i] = sr * 0.5;
    }
  }
  kernelLatencySamples() {
    return 0;
  }
  kernelTailSeconds() {
    return 0.05 * (1 + Math.min(8, this.feedback * 8));
  }
  kernelMemoryBytes() {
    return this.engines.reduce((a, e) => a + e.del.line.byteLength, 0);
  }
};
var PhaserEffect = class extends BaseEffect {
  poles = 4;
  rateHz = 0.3;
  depth = 0.9;
  centerHz = 200;
  feedback = 0.2;
  engines = [];
  sampleRateLocal = 48e3;
  maxDelaySize = 0;
  prepareKernel(sr) {
    this.sampleRateLocal = sr;
    this.maxDelaySize = 1 << Math.ceil(Math.log2(Math.max(8, Math.ceil(sr * 0.05) + 8)));
    this.engines = Array.from({ length: 16 }, () => ({
      del: daisyDelayInit(this.maxDelaySize),
      lfoPhase: 0,
      lfoFreq: 0,
      lfoAmp: 0,
      feedback: 0.2,
      apFreq: 200,
      delTime: 0,
      lastSample: 0
    }));
    this.resetKernel();
  }
  resetKernel() {
    for (const e of this.engines) {
      daisyDelayReset(e.del);
      e.lfoPhase = 0;
      e.delTime = 0;
      e.lastSample = 0;
    }
    this.applyParameters();
  }
  applyParameters() {
    const sr = this.sampleRateLocal || this.sampleRate || 48e3;
    this.poles = this.params.poles;
    this.rateHz = this.params.rateHz;
    this.depth = this.params.depth;
    this.centerHz = this.params.centerHz;
    this.feedback = this.params.feedback;
    for (const e of this.engines) {
      e.apFreq = Math.max(0, Math.min(2e4, this.centerHz));
      e.feedback = Math.max(0, Math.min(0.75, this.feedback));
      const f = 4 * this.rateHz / sr;
      const sign = e.lfoFreq < 0 ? -1 : 1;
      e.lfoFreq = Math.max(-0.25, Math.min(0.25, f * sign));
      e.lfoAmp = Math.min(1, this.depth);
    }
  }
  processLfo(e) {
    e.lfoPhase += e.lfoFreq;
    if (e.lfoPhase > 1) {
      e.lfoPhase = 1 - (e.lfoPhase - 1);
      e.lfoFreq *= -1;
    } else if (e.lfoPhase < -1) {
      e.lfoPhase = -1 - (e.lfoPhase + 1);
      e.lfoFreq *= -1;
    }
    return e.lfoPhase * e.lfoAmp * e.apFreq;
  }
  daisyAllpass(d, sample, delay, coefficient) {
    const cl = Math.max(0, Math.min(d.mask - 1, delay));
    const dInt = Math.trunc(cl);
    const read = d.line[d.writePtr + dInt & d.mask];
    const write = sample + coefficient * read;
    d.line[d.writePtr] = write;
    d.writePtr = (d.writePtr - 1 + d.line.length) % d.line.length;
    return -write * coefficient + read;
  }
  processStereoKernel(left, right, frames) {
    const engines = this.engines;
    const poles = this.poles;
    const sr = this.sampleRateLocal || this.sampleRate || 48e3;
    const onePoleCoeff = Math.min(0.25, Math.max(1e-5, 1e-4));
    for (let ch = 0; ch < 2; ch++) {
      const buf = ch === 0 ? left : right;
      for (let i = 0; i < frames; i++) {
        const input = buf[i];
        let sig = 0;
        for (let k = 0; k < poles; k++) {
          const e = engines[ch * 8 + k];
          const lfoSig = this.processLfo(e);
          const target = sr / (lfoSig + e.apFreq + 30);
          e.delTime += onePoleCoeff * (target - e.delTime);
          e.lastSample = this.daisyAllpass(e.del, input + e.feedback * e.lastSample, e.delTime, 0.3);
          sig += (input + e.lastSample) * 0.5;
        }
        buf[i] = sig;
      }
    }
  }
  kernelLatencySamples() {
    return 0;
  }
  kernelTailSeconds() {
    return 0;
  }
  kernelMemoryBytes() {
    return this.engines.reduce((a, e) => a + e.del.line.byteLength, 0);
  }
};
function dattorroDelayInit(delay) {
  const d = Math.max(1, Math.round(delay));
  const size = 1 << Math.ceil(Math.log2(Math.max(2, d + 32)));
  return { buffer: new Float64Array(size), mask: size - 1, readOffset: [size - d, 0, 0, 0] };
}
function dattorroSetTap(db, tap, delay) {
  db.readOffset[tap] = db.mask + 1 - Math.max(1, Math.round(delay));
}
function dattorroWrite(db, t, v) {
  db.buffer[t & db.mask] = v;
}
function dattorroRead(db, tap, t) {
  return db.buffer[t + db.readOffset[tap] & db.mask];
}
function dattorroProcessDelay(db, t, v) {
  db.buffer[t & db.mask] = v;
  return db.buffer[t + db.readOffset[0] & db.mask];
}
function dattorroAllpass(db, t, gain, input) {
  const delayed = dattorroRead(db, 0, t);
  const x = input + delayed * -gain;
  dattorroWrite(db, t, x);
  return delayed + x * gain;
}
var ReverbEffect = class extends BaseEffect {
  scale = 1;
  maxPreDelay = 4800;
  preDelay;
  inDiffusion = [];
  decayDiffusion1 = [];
  preDampingDelay = [];
  decayDiffusion2 = [];
  postDampingDelay = [];
  preFilter = 0;
  damping = [0, 0];
  t = 0;
  preDelaySamples = 480;
  outputGain = 0.6;
  initialOffsets = [];
  allDelays() {
    return [this.preDelay, ...this.inDiffusion, ...this.decayDiffusion1, ...this.preDampingDelay, ...this.decayDiffusion2, ...this.postDampingDelay];
  }
  prepareKernel(sr) {
    this.scale = sr / 48e3;
    this.maxPreDelay = Math.max(8, Math.round(4800 * this.scale));
    const s = this.scale;
    this.preDelay = dattorroDelayInit(this.maxPreDelay);
    this.inDiffusion = [142, 107, 379, 277].map((d) => dattorroDelayInit(d * s));
    this.decayDiffusion1 = [672, 908].map((d) => dattorroDelayInit(d * s));
    this.preDampingDelay = [4453, 4217].map((d) => dattorroDelayInit(d * s));
    dattorroSetTap(this.preDampingDelay[0], 1, 353 * s);
    dattorroSetTap(this.preDampingDelay[0], 2, 3627 * s);
    dattorroSetTap(this.preDampingDelay[0], 3, 1990 * s);
    dattorroSetTap(this.preDampingDelay[1], 1, 266 * s);
    dattorroSetTap(this.preDampingDelay[1], 2, 2974 * s);
    dattorroSetTap(this.preDampingDelay[1], 3, 2111 * s);
    this.decayDiffusion2 = [1800, 2656].map((d) => dattorroDelayInit(d * s));
    dattorroSetTap(this.decayDiffusion2[0], 1, 187 * s);
    dattorroSetTap(this.decayDiffusion2[0], 2, 1228 * s);
    dattorroSetTap(this.decayDiffusion2[1], 1, 335 * s);
    dattorroSetTap(this.decayDiffusion2[1], 2, 1913 * s);
    this.postDampingDelay = [3720, 3163].map((d) => dattorroDelayInit(d * s));
    dattorroSetTap(this.postDampingDelay[0], 1, 1066 * s);
    dattorroSetTap(this.postDampingDelay[0], 2, 2673 * s);
    dattorroSetTap(this.postDampingDelay[1], 1, 121 * s);
    dattorroSetTap(this.postDampingDelay[1], 2, 1996 * s);
    this.t = 0;
    this.preFilter = 0;
    this.damping = [0, 0];
    this.applyParameters();
    this.initialOffsets = this.allDelays().map((d) => [...d.readOffset]);
    this.resetKernel();
  }
  resetKernel() {
    const delays = this.allDelays();
    for (let i = 0; i < delays.length; i++) {
      delays[i].buffer.fill(0);
      if (this.initialOffsets[i]) delays[i].readOffset = [...this.initialOffsets[i]];
    }
    this.preFilter = 0;
    this.damping = [0, 0];
    this.t = 0;
    this.applyParameters();
  }
  applyParameters() {
    const s = this.scale || 1;
    this.preDelaySamples = Math.max(1, Math.round(this.params.preDelay * Math.max(8, 4800 * s)));
    dattorroSetTap(this.preDelay, 0, this.preDelaySamples);
    this.outputGain = this.params.output;
  }
  processReverbSample(inSample) {
    const p2 = this.params;
    const decay = p2.decay;
    const decayDiffusion2 = Math.max(0.25, Math.min(0.5, decay + 0.15));
    if ((this.t & 2047) === 0) {
      if (this.t < 1 << 15) {
        this.decayDiffusion1[0].readOffset[0] = this.decayDiffusion1[0].readOffset[0] - 1;
        this.decayDiffusion1[1].readOffset[0] = this.decayDiffusion1[1].readOffset[0] - 1;
      } else {
        this.decayDiffusion1[0].readOffset[0] = this.decayDiffusion1[0].readOffset[0] + 1;
        this.decayDiffusion1[1].readOffset[0] = this.decayDiffusion1[1].readOffset[0] + 1;
      }
    }
    let x = dattorroProcessDelay(this.preDelay, this.t, inSample);
    this.preFilter += (x - this.preFilter) * p2.preFilter;
    x = this.preFilter;
    x = dattorroAllpass(this.inDiffusion[0], this.t, p2.inputDiffusion1, x);
    x = dattorroAllpass(this.inDiffusion[1], this.t, p2.inputDiffusion1, x);
    x = dattorroAllpass(this.inDiffusion[2], this.t, p2.inputDiffusion2, x);
    x = dattorroAllpass(this.inDiffusion[3], this.t, p2.inputDiffusion2, x);
    for (let i = 0; i < 2; i++) {
      let x1 = x + dattorroRead(this.postDampingDelay[1 - i], 0, this.t) * decay;
      x1 = dattorroAllpass(this.decayDiffusion1[i], this.t, -p2.decayDiffusion, x1);
      x1 = dattorroProcessDelay(this.preDampingDelay[i], this.t, x1);
      this.damping[i] = this.damping[i] + (x1 - this.damping[i]) * p2.damping;
      x1 = this.damping[i] * decay;
      x1 = dattorroAllpass(this.decayDiffusion2[i], this.t, decayDiffusion2, x1);
      dattorroWrite(this.postDampingDelay[i], this.t, x1);
    }
    this.t = this.t + 1 & 65535;
    const leftOut = dattorroRead(this.preDampingDelay[1], 1, this.t) + dattorroRead(this.preDampingDelay[1], 2, this.t) - dattorroRead(this.decayDiffusion2[1], 2, this.t) + dattorroRead(this.postDampingDelay[1], 2, this.t) - dattorroRead(this.preDampingDelay[0], 3, this.t) - dattorroRead(this.decayDiffusion2[0], 1, this.t) + dattorroRead(this.postDampingDelay[0], 1, this.t);
    const rightOut = dattorroRead(this.preDampingDelay[0], 1, this.t) + dattorroRead(this.preDampingDelay[0], 2, this.t) - dattorroRead(this.decayDiffusion2[0], 2, this.t) + dattorroRead(this.postDampingDelay[0], 2, this.t) - dattorroRead(this.preDampingDelay[1], 3, this.t) - dattorroRead(this.decayDiffusion2[1], 1, this.t) + dattorroRead(this.postDampingDelay[1], 1, this.t);
    return [leftOut * 0.1 * this.outputGain, rightOut * 0.1 * this.outputGain];
  }
  processStereoKernel(left, right, frames) {
    for (let i = 0; i < frames; i++) {
      const monoSend = 0.5 * (left[i] + right[i]);
      const [wetL, wetR] = this.processReverbSample(monoSend);
      left[i] = wetL;
      right[i] = wetR;
    }
  }
  kernelLatencySamples() {
    return 0;
  }
  kernelTailSeconds() {
    return 2 + this.params.decay * 8;
  }
  kernelMemoryBytes() {
    const all = [this.preDelay, ...this.inDiffusion, ...this.decayDiffusion1, ...this.preDampingDelay, ...this.decayDiffusion2, ...this.postDampingDelay];
    return all.reduce((a, d) => a + d.buffer.byteLength, 0);
  }
};
var DynamicsEffect = class extends BaseEffect {
  mode = 0;
  thr = 0.25;
  rat = 0.5;
  trim = 1.585;
  att = 0.434;
  rel = 224e-6;
  lthr = 0;
  xthr = 0;
  xrat = 0.95;
  gatt = 0.5;
  dry = 0;
  env = 0;
  env2 = 0;
  genv = 0;
  prepareKernel(_sr) {
    this.applyParameters();
  }
  resetKernel() {
    this.env = 0;
    this.env2 = 0;
    this.genv = 0;
    this.applyParameters();
  }
  applyParameters() {
    const sr = this.sampleRate || 48e3;
    const p2 = this.params;
    let rat = 2.5 * p2.ratio - 0.5;
    let mode = 0;
    if (rat > 1) {
      rat = 1 + 16 * (rat - 1) * (rat - 1);
      mode = 1;
    }
    if (rat < 0) {
      rat = 0.6 * rat;
      mode = 1;
    }
    const thr = Math.pow(10, 2 * p2.threshold - 2);
    const trim = Math.pow(10, 2 * p2.output);
    const att = Math.pow(10, -2e-3 - 2 * p2.attack);
    const rel = Math.pow(10, -2 - 3 * p2.release);
    let lthr;
    if (p2.limiter > 0.98) lthr = 0;
    else {
      lthr = 0.99 * Math.pow(10, Math.trunc(30 * p2.limiter - 20) / 20);
      mode = 1;
    }
    let xthr;
    if (p2.gateThreshold < 0.02) xthr = 0;
    else {
      xthr = Math.pow(10, 3 * p2.gateThreshold - 3);
      mode = 1;
    }
    const xrat = 1 - Math.pow(10, -2 - 3.3 * p2.gateRelease);
    const gatt = Math.pow(10, -2e-3 - 3 * p2.gateAttack);
    if (rat < 0 && thr < 0.1) rat *= thr * 15;
    this.rat = rat;
    this.mode = mode;
    this.thr = thr;
    this.trim = trim;
    this.att = att;
    this.rel = rel;
    this.lthr = lthr;
    this.xthr = xthr;
    this.xrat = xrat;
    this.gatt = gatt;
    this.dry = 0;
    void sr;
  }
  processStereoKernel(left, right, frames) {
    const { thr, rat, trim, att, rel, xrat, gatt } = this;
    const re = 1 - rel;
    let e = this.env;
    let e2 = this.env2;
    let ge = this.genv;
    const lth = this.lthr === 0 ? 1e3 : this.lthr;
    const xth = this.xthr;
    const ga = gatt;
    const dry = this.dry;
    if (this.mode) {
      for (let i = 0; i < frames; i++) {
        const a = left[i];
        const b = right[i];
        let lvl = Math.max(Math.abs(a), Math.abs(b));
        e = lvl > e ? e + att * (lvl - e) : e * re;
        e2 = lvl > e ? lvl : e2 * re;
        let g = e > thr ? trim / (1 + rat * (e / thr - 1)) : trim;
        if (g < 0) g = 0;
        if (g * e2 > lth) g = lth / e2;
        ge = e > xth ? ge + ga - ga * ge : ge * xrat;
        const gain = g * ge + dry;
        left[i] = a * gain;
        right[i] = b * gain;
      }
    } else {
      for (let i = 0; i < frames; i++) {
        const a = left[i];
        const b = right[i];
        const lvl = Math.max(Math.abs(a), Math.abs(b));
        e = lvl > e ? e + att * (lvl - e) : e * re;
        const g = e > thr ? trim / (1 + rat * (e / thr - 1)) : trim;
        const gain = g + dry;
        left[i] = a * gain;
        right[i] = b * gain;
      }
    }
    this.env = e < 1e-10 ? 0 : e;
    this.env2 = e2 < 1e-10 ? 0 : e2;
    this.genv = ge < 1e-10 ? 0 : ge;
  }
  kernelLatencySamples() {
    return 0;
  }
  kernelTailSeconds() {
    return 0;
  }
  kernelMemoryBytes() {
    return 0;
  }
};
var LeslieEffect = class extends BaseEffect {
  filo = 0.42;
  hset = 3.2;
  hsetRaw = 0;
  lsetRaw = 0;
  hspd = 0;
  lspd = 0;
  hmom = 0.1;
  lmom = 0.27;
  hphi = 1.6;
  lphi = 0;
  hwid = 0.49;
  lwid = 0.25;
  hlev = 0.3;
  llev = 0.35;
  gain = 0.4;
  hdep = 100;
  chp = 1;
  clp = 1;
  shp = 0;
  slp = 0;
  dchp = 0;
  dclp = 0;
  dshp = 0;
  dslp = 0;
  k = 0;
  fbuf1 = 0;
  fbuf2 = 0;
  hbuf = new Float32Array(256);
  ringSpan = 200;
  hpos = 0;
  localSr = 48e3;
  prepareKernel(sr) {
    this.localSr = sr;
    this.ringSpan = Math.max(16, Math.round(200 * (sr / 48e3)));
    this.hbuf = new Float32Array(this.ringSpan + 1);
    this.resetKernel();
  }
  resetKernel() {
    this.hbuf.fill(0);
    this.fbuf1 = 0;
    this.fbuf2 = 0;
    this.hpos = 0;
    this.dchp = 0;
    this.dclp = 0;
    this.dshp = 0;
    this.dslp = 0;
    this.hspd = 0;
    this.lspd = 0;
    this.hphi = 1.6;
    this.lphi = 0;
    this.k = 0;
    this.chp = Math.cos(1.6);
    this.chp = this.chp * this.chp * this.chp;
    this.clp = Math.cos(0);
    this.shp = Math.sin(1.6);
    this.slp = Math.sin(0);
    this.applyParameters();
  }
  applyParameters() {
    const sr = this.localSr || this.sampleRate || 48e3;
    const ifs = 1 / sr;
    const p2 = this.params;
    const spd = 2 * Math.PI * ifs * 2 * p2.rate;
    this.filo = 1 - Math.pow(10, p2.crossover * (2.27 - 0.54 * p2.crossover) - 1.92);
    let lset;
    let hset;
    if (p2.speed < 0.5) {
      if (p2.speed < 0.1) {
        lset = 0;
        hset = 0;
        this.lmom = 0.12;
        this.hmom = 0.1;
      } else {
        lset = 0.49;
        hset = 0.66;
        this.lmom = 0.27;
        this.hmom = 0.18;
      }
    } else {
      lset = 5.31;
      hset = 6.4;
      this.lmom = 0.14;
      this.hmom = 0.09;
    }
    this.hmom = Math.pow(10, -ifs / this.hmom);
    this.lmom = Math.pow(10, -ifs / this.lmom);
    this.hsetRaw = hset * spd;
    this.lsetRaw = lset * spd;
    this.gain = 0.4 * Math.pow(10, 2 * p2.output - 1);
    this.lwid = p2.lowWidth * p2.lowWidth;
    this.llev = this.gain * 0.9 * p2.lowThrob * p2.lowThrob;
    this.hwid = p2.hiWidth * p2.hiWidth;
    this.hdep = p2.hiDepth * p2.hiDepth * sr / 760;
    this.hlev = this.gain * 0.9 * p2.hiThrob * p2.hiThrob;
  }
  processStereoKernel(left, right, frames) {
    const k1 = 32;
    const g = this.gain;
    let fo = this.filo;
    let fb1 = this.fbuf1;
    let fb2 = this.fbuf2;
    let hl = this.hlev;
    let hs = this.hspd;
    let hm = this.hmom;
    let hp = this.hphi;
    let hw = this.hwid;
    let hd = this.hdep;
    let ll = this.llev;
    let ls = this.lspd;
    let lm = this.lmom;
    let lp = this.lphi;
    let lw = this.lwid;
    let chp = this.chp;
    let clp = this.clp;
    let shp = this.shp;
    let slp = this.slp;
    let dchp = this.dchp;
    let dclp = this.dclp;
    let dshp = this.dshp;
    let dslp = this.dslp;
    let k = this.k;
    let hps = this.hpos;
    const span = this.ringSpan;
    const hbuf = this.hbuf;
    const ht = this.hsetRaw * (1 - hm);
    const lt = this.lsetRaw * (1 - lm);
    const twoPi = 6.2831853;
    for (let i = 0; i < frames; i++) {
      const a = 0.5 * (left[i] + right[i]);
      if (k) k--;
      else {
        ls = lm * ls + lt;
        hs = hm * hs + ht;
        lp += k1 * ls;
        hp += k1 * hs;
        dchp = 0.03125 * (Math.cos(hp + k1 * hs) ** 3 - chp);
        dclp = 0.03125 * (Math.cos(lp + k1 * ls) - clp);
        dshp = 0.03125 * (Math.sin(hp + k1 * hs) - shp);
        dslp = 0.03125 * (Math.sin(lp + k1 * ls) - slp);
        k = k1;
      }
      fb1 = fo * (fb1 - a) + a;
      fb2 = fo * (fb2 - fb1) + fb1;
      let h = (g - hl * chp) * (a - fb2);
      let l = (g - ll * clp) * fb2;
      if (hps > 0) hps--;
      else hps = span;
      let hint = hps + hd * (1 + chp);
      let hdd = Math.trunc(hint);
      hint -= hdd;
      let hdd2 = hdd + 1;
      const mod = span + 1;
      hdd = (hdd % mod + mod) % mod;
      hdd2 = (hdd2 % mod + mod) % mod;
      hbuf[hps % mod] = h;
      const delayed = hbuf[hdd];
      h = h + delayed + hint * (hbuf[hdd2] - delayed);
      let c = l + h;
      let d = l + h;
      h *= hw * shp;
      l *= lw * slp;
      d += l - h;
      c += h - l;
      left[i] = c;
      right[i] = d;
      chp += dchp;
      clp += dclp;
      shp += dshp;
      slp += dslp;
    }
    this.fbuf1 = Math.abs(fb1) > 1e-10 ? fb1 : 0;
    this.fbuf2 = Math.abs(fb2) > 1e-10 ? fb2 : 0;
    this.hspd = hs;
    this.lspd = ls;
    this.hpos = hps;
    this.lphi = (lp % twoPi + twoPi) % twoPi;
    this.hphi = (hp % twoPi + twoPi) % twoPi;
    this.chp = chp;
    this.clp = clp;
    this.shp = shp;
    this.slp = slp;
    this.dchp = dchp;
    this.dclp = dclp;
    this.dshp = dshp;
    this.dslp = dslp;
    this.k = k;
  }
  kernelLatencySamples() {
    return 0;
  }
  kernelTailSeconds() {
    return 0;
  }
  kernelMemoryBytes() {
    return this.hbuf.byteLength;
  }
};
var TapeEffect = class extends BaseEffect {
  iirL = new Float64Array(26);
  iirR = new Float64Array(26);
  midL = new Float64Array(3);
  midR = new Float64Array(3);
  flip = 1;
  fpdL = 2654435769;
  fpdR = 2246822507;
  localSr = 48e3;
  prepareKernel(sr) {
    this.localSr = sr;
    this.resetKernel();
  }
  resetKernel() {
    this.iirL.fill(0);
    this.iirR.fill(0);
    this.midL.fill(0);
    this.midR.fill(0);
    this.flip = 1;
    this.fpdL = 2654435769;
    this.fpdR = 2246822507;
  }
  applyParameters() {
  }
  processStereoKernel(left, right, frames) {
    const sr = this.localSr || this.sampleRate || 48e3;
    const overallscale = sr / 44100;
    const inputGain = this.params.drive * 2;
    const soften = this.params.soften;
    const rollAmount = (1 - soften) / overallscale;
    const iirAmount = 4e-3 * (1 - this.params.tone) / overallscale;
    const altAmount = 1 - iirAmount;
    const outputGain = this.params.output * 2;
    for (let i = 0; i < frames; i++) {
      let inL = left[i];
      let inR = right[i];
      const dryL = inL;
      const dryR = inR;
      if (Math.abs(inL) < 118e-25) inL = this.fpdL * 118e-19;
      if (Math.abs(inR) < 118e-25) inR = this.fpdR * 118e-19;
      if (inputGain !== 1) {
        inL *= inputGain;
        inR *= inputGain;
      }
      const fL = this.fpdL >>> 0;
      const fR = this.fpdR >>> 0;
      const randyL = fL / 4294967295 * soften;
      const invrandyL = 1 - randyL;
      const randyLHalf = randyL / 2;
      const randyR = fR / 4294967295 * soften;
      const invrandyR = 1 - randyR;
      const randyRHalf = randyR / 2;
      let tL = inL;
      let subL = 0;
      for (let k = 0; k < 26; k++) {
        const s = this.iirL[k] * altAmount + tL * iirAmount;
        this.iirL[k] = s;
        tL -= s;
        subL += s;
      }
      let tR = inR;
      let subR = 0;
      for (let k = 0; k < 26; k++) {
        const s = this.iirR[k] * altAmount + tR * iirAmount;
        this.iirR[k] = s;
        tR -= s;
        subR += s;
      }
      inL -= subL;
      inR -= subR;
      if (this.flip < 1 || this.flip > 3) this.flip = 1;
      const fl = this.flip;
      const idx = fl - 1;
      let highsL;
      let highsR;
      this.midL[idx] = this.midL[idx] * (1 - rollAmount) + inL * rollAmount;
      this.midL[idx] = invrandyL * this.midL[idx] + randyLHalf * this.midL[(idx + 1) % 3] + randyLHalf * this.midL[(idx + 2) % 3];
      highsL = inL - this.midL[idx];
      this.midR[idx] = this.midR[idx] * (1 - rollAmount) + inR * rollAmount;
      this.midR[idx] = invrandyR * this.midR[idx] + randyRHalf * this.midR[(idx + 1) % 3] + randyRHalf * this.midR[(idx + 2) % 3];
      highsR = inR - this.midR[idx];
      this.flip++;
      let bL = Math.abs(highsL) * 1.57079633;
      if (bL > 1.57079633) bL = 1.57079633;
      bL = 1 - Math.cos(bL);
      const subHiL = highsL > 0 ? bL : highsL < 0 ? -bL : 0;
      inL -= subHiL;
      let bR = Math.abs(highsR) * 1.57079633;
      if (bR > 1.57079633) bR = 1.57079633;
      bR = 1 - Math.cos(bR);
      const subHiR = highsR > 0 ? bR : highsR < 0 ? -bR : 0;
      inR -= subHiR;
      if (outputGain !== 1) {
        inL *= outputGain;
        inR *= outputGain;
      }
      let x = this.fpdL >>> 0;
      x ^= x << 13;
      x >>>= 0;
      x ^= x >>> 17;
      x ^= x << 5;
      this.fpdL = x >>> 0;
      x = this.fpdR >>> 0;
      x ^= x << 13;
      x >>>= 0;
      x ^= x >>> 17;
      x ^= x << 5;
      this.fpdR = x >>> 0;
      left[i] = inL;
      right[i] = inR;
      void dryL;
      void dryR;
    }
  }
  kernelLatencySamples() {
    return 0;
  }
  kernelTailSeconds() {
    return 0;
  }
  kernelMemoryBytes() {
    return this.iirL.byteLength + this.iirR.byteLength + this.midL.byteLength + this.midR.byteLength;
  }
};
function createEffect(spec) {
  if (!spec || typeof spec !== "object") bad("INVALID_EFFECT", "effect spec must be an object");
  const descriptor = describeEffect(spec.type);
  const id = spec.id ?? spec.type;
  let effect;
  switch (spec.type) {
    case "svf":
      effect = new SvfEffect("svf", id, spec.params);
      break;
    case "dcblock":
      effect = new DcBlockEffect("dcblock", id, spec.params);
      break;
    case "delay":
      effect = new DelayEffect("delay", id, spec.params);
      break;
    case "chorus":
      effect = new ChorusEffect("chorus", id, spec.params);
      break;
    case "phaser":
      effect = new PhaserEffect("phaser", id, spec.params);
      break;
    case "reverb":
      effect = new ReverbEffect("reverb", id, spec.params);
      break;
    case "dynamics":
      effect = new DynamicsEffect("dynamics", id, spec.params);
      break;
    case "leslie":
      effect = new LeslieEffect("leslie", id, spec.params);
      break;
    case "tape":
      effect = new TapeEffect("tape", id, spec.params);
      break;
    default:
      bad("UNKNOWN_EFFECT", `unknown effect type '${String(spec.type)}'`);
  }
  void descriptor;
  const fx = effect;
  if (spec.mix !== void 0) fx.setMix(spec.mix);
  if (spec.bypass !== void 0) fx.setBypass(spec.bypass);
  return fx;
}
function prepareChain(specs, sampleRate2, maxBlockFrames) {
  if (!specs) return [];
  if (specs.length > EFFECT_LIMITS.maxEffectsPerRack) bad("RACK_LIMIT", `chain exceeds ${EFFECT_LIMITS.maxEffectsPerRack} effects`);
  return specs.map((s) => {
    const fx = createEffect(s);
    fx.prepare(sampleRate2, maxBlockFrames);
    return fx;
  });
}
function createEffectsRack(config) {
  if (!config || typeof config !== "object") bad("INVALID_RACK", "rack config must be an object");
  const sr = config.sampleRate;
  const maxBlock = config.maxBlockFrames;
  if (!Number.isFinite(sr) || sr < EFFECT_LIMITS.minSampleRate || sr > EFFECT_LIMITS.maxSampleRate) bad("INVALID_SAMPLE_RATE", "rack sampleRate out of bounds");
  if (!isInt(maxBlock) || maxBlock < 1 || maxBlock > EFFECT_LIMITS.maxBlockFrames) bad("INVALID_BLOCK_SIZE", "rack maxBlockFrames out of bounds");
  const inserts = /* @__PURE__ */ new Map();
  for (const [channel, chain] of Object.entries(config.inserts ?? {})) inserts.set(channel, prepareChain(chain, sr, maxBlock));
  const pre = prepareChain(config.pre, sr, maxBlock);
  const post = prepareChain(config.post, sr, maxBlock);
  const sends = /* @__PURE__ */ new Map();
  for (const [name, send] of Object.entries(config.sends ?? {})) {
    const mix = send.returnMix ?? 0.5;
    if (!Number.isFinite(mix) || mix < 0 || mix > 2) bad("INVALID_PARAMETER", "send returnMix must be in [0,2]");
    sends.set(name, { chain: prepareChain(send.chain, sr, maxBlock), returnMix: mix });
  }
  const parallel = (config.parallel?.branches ?? []).map((b) => {
    const gain = b.gain ?? 1;
    if (!Number.isFinite(gain) || gain < 0 || gain > 2) bad("INVALID_PARAMETER", "parallel branch gain must be in [0,2]");
    return Object.freeze({ id: b.id, chain: prepareChain(b.chain, sr, maxBlock), gain });
  });
  const parallelDry = config.parallel?.dry ?? 1;
  if (!Number.isFinite(parallelDry) || parallelDry < 0 || parallelDry > 2) bad("INVALID_PARAMETER", "parallel dry must be in [0,2]");
  const master = prepareChain(config.master, sr, maxBlock);
  const totalEffects = [...inserts.values()].reduce((a, c) => a + c.length, 0) + pre.length + post.length + [...sends.values()].reduce((a, s) => a + s.chain.length, 0) + parallel.reduce((a, b) => a + b.chain.length, 0) + master.length;
  if (totalEffects > EFFECT_LIMITS.maxEffectsPerRack) bad("RACK_LIMIT", `rack exceeds ${EFFECT_LIMITS.maxEffectsPerRack} total effects`);
  const scratchL = new Float32Array(maxBlock);
  const scratchR = new Float32Array(maxBlock);
  const parallelDryL = new Float32Array(maxBlock);
  const parallelDryR = new Float32Array(maxBlock);
  const parallelAccL = new Float32Array(maxBlock);
  const parallelAccR = new Float32Array(maxBlock);
  const runChain = (chain, block) => {
    for (const fx of chain) fx.process(block.left, block.right, block.frames);
  };
  const rack = {
    config,
    inserts,
    pre,
    post,
    sends,
    parallel,
    parallelDry,
    master,
    processInsert(channelId, block) {
      const chain = inserts.get(channelId);
      if (chain) runChain(chain, block);
    },
    processPre(block) {
      runChain(pre, block);
    },
    processPost(block) {
      runChain(post, block);
    },
    processSend(sendId, input, wetOut) {
      const send = sends.get(sendId);
      if (!send) bad("UNKNOWN_SEND", `no send named '${sendId}'`);
      const frames = input.frames;
      if (wetOut.frames !== frames) bad("INVALID_BLOCK", "input and wetOut frames must match");
      if (input === wetOut) bad("INVALID_BLOCK", "send input and wetOut must be distinct blocks");
      for (let i = 0; i < frames; i++) {
        const l = input.left[i];
        const r = input.right === null ? l : input.right[i];
        wetOut.left[i] = l * send.returnMix;
        if (wetOut.right !== null) wetOut.right[i] = r * send.returnMix;
      }
      runChain(send.chain, wetOut);
    },
    processParallel(block) {
      const frames = block.frames;
      if (frames > maxBlock) bad("INVALID_BLOCK", "block frames exceed rack maxBlockFrames");
      const hasRight = block.right !== null;
      for (let i = 0; i < frames; i++) {
        parallelDryL[i] = block.left[i];
        if (hasRight) parallelDryR[i] = block.right[i];
        parallelAccL[i] = 0;
        parallelAccR[i] = 0;
      }
      for (const branch of parallel) {
        for (let i = 0; i < frames; i++) {
          scratchL[i] = block.left[i];
          if (hasRight) scratchR[i] = block.right[i];
        }
        runChain(branch.chain, { left: scratchL, right: hasRight ? scratchR : null, frames });
        for (let i = 0; i < frames; i++) {
          parallelAccL[i] = parallelAccL[i] + scratchL[i] * branch.gain;
          if (hasRight) parallelAccR[i] = parallelAccR[i] + scratchR[i] * branch.gain;
        }
      }
      for (let i = 0; i < frames; i++) {
        block.left[i] = parallelDryL[i] * parallelDry + parallelAccL[i];
        if (hasRight) block.right[i] = parallelDryR[i] * parallelDry + parallelAccR[i];
      }
    },
    processMaster(block) {
      runChain(master, block);
    },
    processFull(channelId, block) {
      rack.processInsert(channelId, block);
      rack.processPre(block);
      rack.processPost(block);
      rack.processMaster(block);
    },
    getState() {
      const all = [
        ...[...inserts.values()].flat(),
        ...pre,
        ...post,
        ...[...sends.values()].flatMap((s) => s.chain),
        ...parallel.flatMap((b) => b.chain),
        ...master
      ];
      let memoryBytes = 0;
      let totalLatency = 0;
      let maxTail = 0;
      for (const fx of all) {
        const st = fx.getState();
        memoryBytes += st.memoryBytes;
        totalLatency += st.latencySamples;
        if (st.tailSeconds > maxTail) maxTail = st.tailSeconds;
      }
      return Object.freeze({
        sampleRate: sr,
        maxBlockFrames: maxBlock,
        effectCount: all.length,
        memoryBytes,
        latencySamples: totalLatency,
        tailSeconds: maxTail,
        stages: Object.freeze(["inserts", "pre", "post", "sends", "parallel", "master"])
      });
    }
  };
  return rack;
}

// src/host/audio-synth.ts
var SynthError = class extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "SynthError";
  }
  code;
};
var AUDIO_SYNTH_LIMITS = Object.freeze({
  minSampleRate: 1e3,
  maxSampleRate: 192e3,
  defaultSampleRate: 48e3,
  maxSeconds: 30,
  defaultMaxSeconds: 15,
  maxEvents: 2048,
  defaultMaxEvents: 512,
  maxPolyphony: 16,
  defaultMaxPolyphony: 4,
  minTableSize: 64,
  maxTableSize: 65536,
  defaultTableSize: 4096,
  maxOversample: 8,
  maxTaps: 255,
  defaultMaxWavBytes: 8 * 1024 * 1024,
  defaultMaxWorkBytes: 32 * 1024 * 1024,
  minPdBreak: 0.01,
  maxPdBreak: 0.99,
  maxFmIndex: 32,
  maxFmRatio: 32
});
function fftRadix2(re, im) {
  const N = re.length;
  if (N !== im.length || N < 2 || (N & N - 1) !== 0) {
    throw new SynthError("INVALID_FFT_SIZE", "FFT requires equal power-of-two arrays length >= 2");
  }
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const ang = -2 * Math.PI / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < N; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let k = 0; k < len / 2; k++) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + len / 2] * curRe - im[i + k + len / 2] * curIm;
        const vIm = re[i + k + len / 2] * curIm + im[i + k + len / 2] * curRe;
        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + len / 2] = uRe - vRe;
        im[i + k + len / 2] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

// src/host/baby-sound-oscillators.ts
var bad2 = (code, msg) => {
  throw new BabySoundError(code, msg);
};
var isInt2 = (x) => typeof x === "number" && Number.isSafeInteger(x);
var OSCILLATOR_LIMITS = Object.freeze({
  minSampleRate: 8e3,
  maxSampleRate: 96e3,
  defaultSampleRate: 48e3,
  maxBlockFrames: 8192,
  maxSlots: 3,
  tableSize: 1024,
  maxUserTableSamples: 16384,
  minFrequencyHz: 1,
  maxFrequencyRatioNyquist: 0.45,
  maxDetuneCents: 4800,
  maxFmRatio: 16,
  maxFmIndex: 12,
  maxMorphTables: 5
});
var TABLE_SIZE = OSCILLATOR_LIMITS.tableSize;
var MIP_MAX_HARMONICS = Object.freeze([1, 2, 4, 8, 16, 32, 64, 128, 256]);
var BUILTIN_ORDER = Object.freeze(["sine", "triangle", "saw", "square", "organ"]);
var builtinCache = null;
function harmonicAmplitude(id, h) {
  switch (id) {
    case "sine":
      return h === 1 ? 1 : 0;
    case "triangle":
      return h % 2 === 1 ? ((h - 1) / 2 % 2 === 0 ? 1 : -1) / (h * h) : 0;
    case "saw":
      return 1 / h;
    case "square":
      return h % 2 === 1 ? 1 / h : 0;
    case "organ": {
      const levels = { 1: 0.45, 2: 1, 3: 0.55, 4: 0.6, 5: 0.2, 6: 0.45, 8: 0.3 };
      return levels[h] ?? 0;
    }
    default:
      return 0;
  }
}
function buildBuiltinTables() {
  if (builtinCache) return builtinCache;
  const tables = [];
  for (const id of BUILTIN_ORDER) {
    const mips = [];
    for (const maxH of MIP_MAX_HARMONICS) {
      const table = new Float32Array(TABLE_SIZE);
      let peak = 0;
      for (let h = 1; h <= maxH; h++) {
        const amp = harmonicAmplitude(id, h);
        if (amp === 0) continue;
        for (let i = 0; i < TABLE_SIZE; i++) {
          table[i] = table[i] + amp * Math.sin(2 * Math.PI * h * i / TABLE_SIZE);
        }
      }
      for (let i = 0; i < TABLE_SIZE; i++) peak = Math.max(peak, Math.abs(table[i]));
      if (peak > 0) for (let i = 0; i < TABLE_SIZE; i++) table[i] = table[i] / peak;
      mips.push(table);
    }
    tables.push(Object.freeze({ id, mips: Object.freeze(mips) }));
  }
  builtinCache = Object.freeze(tables);
  return builtinCache;
}
function resampleToTable(input, size = TABLE_SIZE) {
  if (!input || typeof input.length !== "number" || input.length < 2 || input.length > OSCILLATOR_LIMITS.maxUserTableSamples) {
    bad2("INVALID_WAVETABLE", `user wavetable must have 2..${OSCILLATOR_LIMITS.maxUserTableSamples} finite samples`);
  }
  const out = new Float32Array(size);
  let peak = 0;
  for (let i = 0; i < input.length; i++) {
    if (!Number.isFinite(input[i])) bad2("INVALID_WAVETABLE", `user wavetable contains non-finite value at ${i}`);
  }
  for (let i = 0; i < size; i++) {
    const pos = i / size * input.length;
    const i0 = Math.floor(pos) % input.length;
    const i1 = (i0 + 1) % input.length;
    const frac = pos - Math.floor(pos);
    const v = input[i0] * (1 - frac) + input[i1] * frac;
    out[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  if (peak > 0) for (let i = 0; i < size; i++) out[i] = out[i] / peak;
  return out;
}
function buildUserTableMips(table) {
  const n = table.length;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = table[i];
  fftRadix2(re, im);
  const mips = [];
  for (const maxH of MIP_MAX_HARMONICS) {
    const r = new Float64Array(n);
    const i2 = new Float64Array(n);
    r[0] = re[0];
    i2[0] = 0;
    for (let k = 1; k < n / 2; k++) {
      if (k <= maxH) {
        r[k] = re[k];
        i2[k] = im[k];
        r[n - k] = re[k];
        i2[n - k] = -im[k];
      }
    }
    fftRadix2(r, i2);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = r[i] / n;
    mips.push(out);
  }
  return Object.freeze(mips);
}
function norm01(name, value, def) {
  if (value === void 0) return def;
  if (typeof value !== "number" || !Number.isFinite(value)) bad2("INVALID_PARAMETER", `${name} must be finite`);
  const v = value;
  return Math.max(0, Math.min(1, v));
}
function normRange(name, value, min, max, def) {
  if (value === void 0) return def;
  if (typeof value !== "number" || !Number.isFinite(value)) bad2("INVALID_PARAMETER", `${name} must be finite`);
  const v = value;
  return Math.max(min, Math.min(max, v));
}
function normalizeSlot(config) {
  if (config === void 0) {
    return {
      type: "analog",
      enabled: false,
      level: 0,
      pan: 0,
      phaseOffset: 0,
      phaseOffsetRight: 0,
      detuneCents: 0,
      path: "main",
      timbre: 0.5,
      morph: 0.5,
      harmonics: 0.5,
      fmRatio: 2,
      fmIndex: 2,
      fmFeedback: 0,
      wavetableKind: "morph"
    };
  }
  if (!config || typeof config !== "object") bad2("INVALID_OSCILLATOR", "slot config must be an object");
  const type = config.type;
  if (type !== "analog" && type !== "fm" && type !== "wavetable" && type !== "noise") bad2("INVALID_OSCILLATOR", `unknown oscillator type '${String(type)}'`);
  const phaseOffset = normRange("phaseOffset", config.phaseOffset, 0, 1, 0);
  const phaseOffsetRight = normRange("phaseOffsetRight", config.phaseOffsetRight, 0, 1, phaseOffset);
  const pan = normRange("pan", config.pan, -1, 1, 0);
  const path = config.path ?? "main";
  if (path !== "main" && path !== "aux" && path !== "both") bad2("INVALID_OSCILLATOR", "path must be main, aux or both");
  const base = {
    type,
    enabled: config.enabled !== false,
    level: norm01("level", config.level, 0.7),
    pan,
    phaseOffset,
    phaseOffsetRight,
    detuneCents: normRange("detuneCents", config.detuneCents, -OSCILLATOR_LIMITS.maxDetuneCents, OSCILLATOR_LIMITS.maxDetuneCents, 0),
    path,
    timbre: norm01("timbre", config.timbre, 0.5),
    morph: norm01("morph", config.morph, 0.5),
    harmonics: norm01("harmonics", config.harmonics, 0.5),
    fmRatio: normRange("fmRatio", config.fmRatio, 0.25, OSCILLATOR_LIMITS.maxFmRatio, 2),
    fmIndex: normRange("fmIndex", config.fmIndex, 0, OSCILLATOR_LIMITS.maxFmIndex, 2),
    fmFeedback: normRange("fmFeedback", config.fmFeedback, -1, 1, 0)
  };
  if (type === "wavetable") {
    if (config.wavetable !== void 0) {
      if (typeof config.wavetable === "string") {
        if (!BUILTIN_ORDER.includes(config.wavetable)) bad2("INVALID_WAVETABLE", `unknown builtin wavetable '${config.wavetable}'. Known: ${BUILTIN_ORDER.join(", ")}`);
        return { ...base, wavetableKind: "builtin", wavetableId: config.wavetable };
      }
      const table = resampleToTable(config.wavetable);
      return { ...base, wavetableKind: "user", userMips: buildUserTableMips(table) };
    }
    return { ...base, wavetableKind: "morph" };
  }
  return { ...base, wavetableKind: "morph" };
}
function xorshift32(x) {
  let v = x >>> 0;
  v ^= v << 13;
  v >>>= 0;
  v ^= v >>> 17;
  v ^= v << 5;
  v >>>= 0;
  return v >>> 0;
}
var DETUNE_INTERVALS = Object.freeze([0, 7.01, 12.01, 19.01, 24.01]);
function computeAuxDetuneCents(harmonics) {
  let detune = Math.max(-1, Math.min(1, 2.05 * harmonics - 1.025));
  const sign = detune < 0 ? -1 : 1;
  detune = detune * sign * 3.9999;
  const i = Math.max(0, Math.min(3, Math.floor(detune)));
  const f = detune - i;
  const squash = (x) => x * x * (3 - 2 * x);
  const a = DETUNE_INTERVALS[i];
  const b = DETUNE_INTERVALS[i + 1];
  return (a + (b - a) * squash(squash(f))) * sign * 100;
}
function polyBlep(t, dt) {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}
function analogShape(phase, dt, shape, pulseWidth) {
  const saw = 2 * phase - 1 - polyBlep(phase, dt);
  let pulse = phase < pulseWidth ? 1 : -1;
  pulse += polyBlep(phase, dt);
  const shifted = (phase - pulseWidth + 1) % 1;
  pulse -= polyBlep(shifted, dt);
  return saw * (1 - shape) + pulse * shape;
}
function tableLookup(table, phase) {
  const pos = phase * table.length;
  const i0 = Math.floor(pos) % table.length;
  const i1 = (i0 + 1) % table.length;
  const frac = pos - Math.floor(pos);
  return table[i0] * (1 - frac) + table[i1] * frac;
}
function pickMip(mips, maxHarmonic) {
  let idx = 0;
  for (let i = 0; i < MIP_MAX_HARMONICS.length; i++) {
    if (MIP_MAX_HARMONICS[i] <= maxHarmonic) idx = i;
  }
  return mips[idx];
}
function createOscillatorBank(config) {
  if (!config || typeof config !== "object") bad2("INVALID_OSCILLATOR", "oscillator bank config must be an object");
  let sampleRate2 = config.sampleRate;
  let maxBlockFrames = config.maxBlockFrames;
  if (!Number.isFinite(sampleRate2) || sampleRate2 < OSCILLATOR_LIMITS.minSampleRate || sampleRate2 > OSCILLATOR_LIMITS.maxSampleRate) bad2("INVALID_SAMPLE_RATE", "sampleRate out of bounds");
  if (!isInt2(maxBlockFrames) || maxBlockFrames < 1 || maxBlockFrames > OSCILLATOR_LIMITS.maxBlockFrames) bad2("INVALID_BLOCK_SIZE", "maxBlockFrames out of bounds");
  const seed = (config.seed ?? 1) >>> 0;
  let masterGain = normRange("masterGain", config.masterGain, 0, 2, 1);
  const slotsCfg = config.slots ?? [];
  if (slotsCfg.length > OSCILLATOR_LIMITS.maxSlots) bad2("OSCILLATOR_LIMIT", `bank supports at most ${OSCILLATOR_LIMITS.maxSlots} slots`);
  const runtimes = [];
  let prepared = false;
  const makeRuntime = (index, cfg) => ({
    cfg,
    phaseL: cfg.phaseOffset % 1,
    phaseR: cfg.phaseOffsetRight % 1,
    auxPhaseL: cfg.phaseOffset % 1,
    auxPhaseR: cfg.phaseOffsetRight % 1,
    modPhaseL: cfg.phaseOffset % 1,
    modPhaseR: cfg.phaseOffsetRight % 1,
    prevSampleL: 0,
    prevSampleR: 0,
    noiseStateL: (seed ^ Math.imul(2654435769, index + 1)) >>> 0 || 2654435769,
    noiseStateR: (seed ^ 2246822507 ^ Math.imul(2654435769, index + 1)) >>> 0 || 2246822507,
    noiseLpL: 0,
    noiseLpR: 0,
    subPhaseL: cfg.phaseOffset % 1,
    subPhaseR: cfg.phaseOffsetRight % 1
  });
  for (let i = 0; i < OSCILLATOR_LIMITS.maxSlots; i++) {
    const cfg = normalizeSlot(slotsCfg[i]);
    runtimes.push(makeRuntime(i, cfg));
  }
  const bank = {
    config,
    setSlot(index, cfg) {
      if (!isInt2(index) || index < 0 || index >= OSCILLATOR_LIMITS.maxSlots) bad2("INVALID_SLOT", `slot index must be 0..${OSCILLATOR_LIMITS.maxSlots - 1}`);
      const norm = normalizeSlot(cfg);
      runtimes[index] = makeRuntime(index, norm);
    },
    getSlot(index) {
      if (!isInt2(index) || index < 0 || index >= OSCILLATOR_LIMITS.maxSlots) bad2("INVALID_SLOT", `slot index must be 0..${OSCILLATOR_LIMITS.maxSlots - 1}`);
      const c = runtimes[index].cfg;
      return Object.freeze({ ...c });
    },
    prepare(sr, maxBlock) {
      if (!Number.isFinite(sr) || sr < OSCILLATOR_LIMITS.minSampleRate || sr > OSCILLATOR_LIMITS.maxSampleRate) bad2("INVALID_SAMPLE_RATE", "sampleRate out of bounds");
      if (!isInt2(maxBlock) || maxBlock < 1 || maxBlock > OSCILLATOR_LIMITS.maxBlockFrames) bad2("INVALID_BLOCK_SIZE", "maxBlockFrames out of bounds");
      sampleRate2 = sr;
      maxBlockFrames = maxBlock;
      buildBuiltinTables();
      prepared = true;
      bank.reset();
    },
    reset() {
      for (let i = 0; i < runtimes.length; i++) {
        const rt = runtimes[i];
        const cfg = rt.cfg;
        rt.phaseL = cfg.phaseOffset % 1;
        rt.phaseR = cfg.phaseOffsetRight % 1;
        rt.auxPhaseL = cfg.phaseOffset % 1;
        rt.auxPhaseR = cfg.phaseOffsetRight % 1;
        rt.modPhaseL = cfg.phaseOffset % 1;
        rt.modPhaseR = cfg.phaseOffsetRight % 1;
        rt.prevSampleL = 0;
        rt.prevSampleR = 0;
        rt.noiseStateL = (seed ^ Math.imul(2654435769, i + 1)) >>> 0 || 2654435769;
        rt.noiseStateR = (seed ^ 2246822507 ^ Math.imul(2654435769, i + 1)) >>> 0 || 2246822507;
        rt.noiseLpL = 0;
        rt.noiseLpR = 0;
        rt.subPhaseL = cfg.phaseOffset % 1;
        rt.subPhaseR = cfg.phaseOffsetRight % 1;
      }
    },
    setSlotField(index, field, value) {
      if (!isInt2(index) || index < 0 || index >= OSCILLATOR_LIMITS.maxSlots) bad2("INVALID_SLOT", `slot index must be 0..${OSCILLATOR_LIMITS.maxSlots - 1}`);
      const cfg = runtimes[index].cfg;
      switch (field) {
        case "enabled":
          if (typeof value !== "boolean") bad2("INVALID_PARAMETER", "enabled must be boolean");
          cfg.enabled = value;
          break;
        case "level":
          cfg.level = norm01("level", value, cfg.level);
          break;
        case "pan":
          cfg.pan = normRange("pan", value, -1, 1, cfg.pan);
          break;
        case "phaseOffset":
          cfg.phaseOffset = normRange("phaseOffset", value, 0, 1, cfg.phaseOffset);
          break;
        case "phaseOffsetRight":
          cfg.phaseOffsetRight = normRange("phaseOffsetRight", value, 0, 1, cfg.phaseOffsetRight);
          break;
        case "detuneCents":
          cfg.detuneCents = normRange("detuneCents", value, -OSCILLATOR_LIMITS.maxDetuneCents, OSCILLATOR_LIMITS.maxDetuneCents, cfg.detuneCents);
          break;
        case "path":
          if (value !== "main" && value !== "aux" && value !== "both") bad2("INVALID_PARAMETER", "path must be main, aux or both");
          cfg.path = value;
          break;
        case "timbre":
          cfg.timbre = norm01("timbre", value, cfg.timbre);
          break;
        case "morph":
          cfg.morph = norm01("morph", value, cfg.morph);
          break;
        case "harmonics":
          cfg.harmonics = norm01("harmonics", value, cfg.harmonics);
          break;
        case "fmRatio":
          cfg.fmRatio = normRange("fmRatio", value, 0.25, OSCILLATOR_LIMITS.maxFmRatio, cfg.fmRatio);
          break;
        case "fmIndex":
          cfg.fmIndex = normRange("fmIndex", value, 0, OSCILLATOR_LIMITS.maxFmIndex, cfg.fmIndex);
          break;
        case "fmFeedback":
          cfg.fmFeedback = normRange("fmFeedback", value, -1, 1, cfg.fmFeedback);
          break;
        default:
          bad2("INVALID_PARAMETER", `unknown oscillator slot field '${String(field)}'`);
      }
    },
    renderBlock(frequencyHz, main, frames, aux) {
      if (!prepared) bad2("NOT_PREPARED", "call prepare before renderBlock");
      if (!Number.isFinite(frequencyHz) || frequencyHz < OSCILLATOR_LIMITS.minFrequencyHz) bad2("INVALID_FREQUENCY", "frequencyHz must be finite >= 1");
      if (frequencyHz > sampleRate2 * OSCILLATOR_LIMITS.maxFrequencyRatioNyquist) bad2("INVALID_FREQUENCY", "frequencyHz exceeds bounded Nyquist ratio");
      if (!isInt2(frames) || frames < 0 || frames > maxBlockFrames) bad2("INVALID_BLOCK_SIZE", "frames out of bounds");
      if (!main || !(main.left instanceof Float32Array) || !(main.right instanceof Float32Array) || main.left.length < frames || main.right.length < frames) bad2("INVALID_BLOCK", "main stereo block buffers required");
      if (aux && (!(aux.left instanceof Float32Array) || !(aux.right instanceof Float32Array) || aux.left.length < frames || aux.right.length < frames)) bad2("INVALID_BLOCK", "aux stereo block buffers invalid");
      for (let i = 0; i < frames; i++) {
        main.left[i] = 0;
        main.right[i] = 0;
        if (aux) {
          aux.left[i] = 0;
          aux.right[i] = 0;
        }
      }
      if (frames === 0) return;
      const tables = buildBuiltinTables();
      const nyquistLimit = sampleRate2 * OSCILLATOR_LIMITS.maxFrequencyRatioNyquist;
      for (const rt of runtimes) {
        const c = rt.cfg;
        if (!c.enabled || c.level <= 0) continue;
        const detune = Math.pow(2, (c.detuneCents + (c.type === "noise" ? 0 : 0)) / 1200);
        const baseFreq = frequencyHz * detune;
        if (baseFreq > nyquistLimit) continue;
        const panAngle = (c.pan + 1) * Math.PI / 4;
        const gl = Math.cos(panAngle) * c.level * masterGain;
        const gr = Math.sin(panAngle) * c.level * masterGain;
        const toMain = c.path === "main" || c.path === "both";
        const toAux = c.path === "aux" || c.path === "both";
        for (let i = 0; i < frames; i++) {
          let outL = 0;
          let outR = 0;
          if (c.type === "analog") {
            const dt = Math.min(0.45, baseFreq / sampleRate2);
            const shape = Math.min(1, c.timbre * 1.5);
            const pw = Math.max(0.5, Math.min(0.99, 0.5 + (c.timbre - 0.66) * 1.4));
            const shapeAux = Math.min(1, c.morph * 1.5);
            const auxRat = Math.pow(2, computeAuxDetuneCents(c.harmonics) / 1200);
            const auxFreq = Math.min(nyquistLimit, baseFreq * auxRat);
            const dtAux = Math.min(0.45, auxFreq / sampleRate2);
            rt.phaseL = (rt.phaseL + dt) % 1;
            rt.phaseR = (rt.phaseR + dt) % 1;
            rt.auxPhaseL = (rt.auxPhaseL + dtAux) % 1;
            rt.auxPhaseR = (rt.auxPhaseR + dtAux) % 1;
            const primL = analogShape(rt.phaseL, dt, shape, pw);
            const primR = analogShape(rt.phaseR, dt, shape, pw);
            const auxL = analogShape(rt.auxPhaseL, dtAux, shapeAux, pw);
            const auxR = analogShape(rt.auxPhaseR, dtAux, shapeAux, pw);
            const mixAux = 0.25 + 0.75 * c.morph;
            outL = (primL + auxL * mixAux) * 0.5;
            outR = (primR + auxR * mixAux) * 0.5;
          } else if (c.type === "fm") {
            const ratio = c.fmRatio;
            const carrierHz = baseFreq;
            const modHz = Math.min(nyquistLimit, carrierHz * ratio);
            const modNote = 69 + 12 * Math.log2(modHz / 440);
            let hf = 1 - (modNote - 72) * 0.025;
            hf = Math.max(0, Math.min(1, hf));
            hf *= hf;
            const amount = 2 * c.timbre * c.timbre * hf * (c.fmIndex / 2);
            const fb = c.fmFeedback;
            const phaseFb = fb < 0 ? 0.5 * fb * fb : 0;
            const modFb = fb > 0 ? 0.25 * fb * fb : 0;
            let accL = 0;
            let accR = 0;
            const os = 2;
            for (let s = 0; s < os; s++) {
              const incC = carrierHz / sampleRate2 / os;
              const incM = modHz / sampleRate2 / os;
              rt.modPhaseL = (rt.modPhaseL + incM * (1 + rt.prevSampleL * phaseFb)) % 1;
              rt.modPhaseR = (rt.modPhaseR + incM * (1 + rt.prevSampleR * phaseFb)) % 1;
              rt.phaseL = (rt.phaseL + incC) % 1;
              rt.phaseR = (rt.phaseR + incC) % 1;
              rt.subPhaseL = (rt.subPhaseL + incC * 0.5) % 1;
              rt.subPhaseR = (rt.subPhaseR + incC * 0.5) % 1;
              const modL = Math.sin(2 * Math.PI * rt.modPhaseL + modFb * rt.prevSampleL);
              const modR = Math.sin(2 * Math.PI * rt.modPhaseR + modFb * rt.prevSampleR);
              const carL = Math.sin(2 * Math.PI * rt.phaseL + amount * modL);
              const carR = Math.sin(2 * Math.PI * rt.phaseR + amount * modR);
              const subL = Math.sin(2 * Math.PI * rt.subPhaseL + amount * carL * 0.25);
              const subR = Math.sin(2 * Math.PI * rt.subPhaseR + amount * carR * 0.25);
              rt.prevSampleL += 0.05 * (carL - rt.prevSampleL);
              rt.prevSampleR += 0.05 * (carR - rt.prevSampleR);
              accL += carL * 0.72 + subL * 0.28;
              accR += carR * 0.72 + subR * 0.28;
            }
            outL = accL / os;
            outR = accR / os;
          } else if (c.type === "wavetable") {
            const dt = Math.min(0.45, baseFreq / sampleRate2);
            const maxH = Math.max(1, Math.floor(nyquistLimit / baseFreq));
            rt.phaseL = (rt.phaseL + dt) % 1;
            rt.phaseR = (rt.phaseR + dt) % 1;
            if (c.wavetableKind === "user" && c.userMips) {
              const table = pickMip(c.userMips, maxH);
              outL = tableLookup(table, rt.phaseL);
              outR = tableLookup(table, rt.phaseR);
            } else if (c.wavetableKind === "builtin" && c.wavetableId) {
              const bt = tables.find((t) => t.id === c.wavetableId);
              const table = pickMip(bt.mips, maxH);
              outL = tableLookup(table, rt.phaseL);
              outR = tableLookup(table, rt.phaseR);
            } else {
              const pos = c.morph * (tables.length - 1);
              const i0 = Math.floor(pos);
              const i1 = Math.min(tables.length - 1, i0 + 1);
              const frac = pos - i0;
              const t0 = pickMip(tables[i0].mips, maxH);
              const t1 = pickMip(tables[i1].mips, maxH);
              outL = tableLookup(t0, rt.phaseL) * (1 - frac) + tableLookup(t1, rt.phaseL) * frac;
              outR = tableLookup(t0, rt.phaseR) * (1 - frac) + tableLookup(t1, rt.phaseR) * frac;
            }
          } else if (c.type === "noise") {
            rt.noiseStateL = xorshift32(rt.noiseStateL || 2654435769);
            rt.noiseStateR = xorshift32(rt.noiseStateR || 2246822507);
            const whiteL = rt.noiseStateL / 4294967295 * 2 - 1;
            const whiteR = rt.noiseStateR / 4294967295 * 2 - 1;
            const cutoff = 18e3 * Math.pow(150 / 18e3, c.morph);
            const coeff = 1 - Math.exp(-2 * Math.PI * Math.min(cutoff, nyquistLimit) / sampleRate2);
            rt.noiseLpL += coeff * (whiteL - rt.noiseLpL);
            rt.noiseLpR += coeff * (whiteR - rt.noiseLpR);
            outL = rt.noiseLpL;
            outR = rt.noiseLpR;
          }
          if (toMain) {
            main.left[i] = main.left[i] + outL * gl;
            main.right[i] = main.right[i] + outR * gr;
          }
          if (toAux && aux) {
            aux.left[i] = aux.left[i] + outL * gl;
            aux.right[i] = aux.right[i] + outR * gr;
          }
        }
      }
    },
    getState() {
      let memoryBytes = 0;
      for (const rt of runtimes) {
        if (rt.cfg.type === "wavetable" && rt.cfg.userMips) memoryBytes += rt.cfg.userMips.reduce((a, m) => a + m.byteLength, 0);
      }
      const builtinBytes = buildBuiltinTables().reduce((a, t) => a + t.mips.reduce((b, m) => b + m.byteLength, 0), 0);
      return Object.freeze({
        sampleRate: sampleRate2,
        maxBlockFrames,
        slotCount: OSCILLATOR_LIMITS.maxSlots,
        enabledSlots: runtimes.filter((r) => r.cfg.enabled && r.cfg.level > 0).length,
        memoryBytes: memoryBytes + Math.ceil(builtinBytes / 8),
        latencySamples: 0,
        tailSeconds: 0,
        seed
      });
    }
  };
  bank.prepare(sampleRate2, maxBlockFrames);
  return bank;
}

// src/host/baby-sound-granular.ts
var bad3 = (code, msg) => {
  throw new BabySoundError(code, msg);
};
var isInt3 = (x) => typeof x === "number" && Number.isSafeInteger(x);
var GRANULAR_LIMITS = Object.freeze({
  minSampleRate: 8e3,
  maxSampleRate: 96e3,
  defaultSampleRate: 48e3,
  maxBlockFrames: 8192,
  maxBufferSeconds: 8,
  defaultBufferSeconds: 2,
  maxGrains: 64,
  defaultMaxGrains: 24,
  maxSourceSamples: 96e3 * 8,
  minSizeMs: 5,
  maxSizeMs: 500,
  minDensity: 0.5,
  maxDensity: 100
});
var PARAM_SPECS = Object.freeze({
  position: { min: 0, max: 1, def: 0.5 },
  sizeMs: { min: GRANULAR_LIMITS.minSizeMs, max: GRANULAR_LIMITS.maxSizeMs, def: 80 },
  density: { min: GRANULAR_LIMITS.minDensity, max: GRANULAR_LIMITS.maxDensity, def: 12 },
  pitchSemitones: { min: -24, max: 24, def: 0 },
  window: { min: 0, max: 1, def: 0.7 },
  positionSpread: { min: 0, max: 1, def: 0.1 },
  stereoSpread: { min: 0, max: 1, def: 0.5 },
  mix: { min: 0, max: 1, def: 1 }
});
function createGranularProcessor(config) {
  if (!config || typeof config !== "object") bad3("INVALID_GRANULAR", "granular config must be an object");
  const sr = config.sampleRate;
  if (!Number.isFinite(sr) || sr < GRANULAR_LIMITS.minSampleRate || sr > GRANULAR_LIMITS.maxSampleRate) bad3("INVALID_SAMPLE_RATE", "sampleRate out of bounds");
  if (!isInt3(config.maxBlockFrames) || config.maxBlockFrames < 1 || config.maxBlockFrames > GRANULAR_LIMITS.maxBlockFrames) bad3("INVALID_BLOCK_SIZE", "maxBlockFrames out of bounds");
  const bufferSeconds = config.bufferSeconds ?? GRANULAR_LIMITS.defaultBufferSeconds;
  if (!Number.isFinite(bufferSeconds) || bufferSeconds <= 0 || bufferSeconds > GRANULAR_LIMITS.maxBufferSeconds) bad3("INVALID_GRANULAR", `bufferSeconds must be in (0, ${GRANULAR_LIMITS.maxBufferSeconds}]`);
  const maxGrainsCfg = config.maxGrains ?? GRANULAR_LIMITS.defaultMaxGrains;
  if (!isInt3(maxGrainsCfg) || maxGrainsCfg < 1 || maxGrainsCfg > GRANULAR_LIMITS.maxGrains) bad3("INVALID_GRANULAR", `maxGrains must be integer in [1, ${GRANULAR_LIMITS.maxGrains}]`);
  const seed = (config.seed ?? 1) >>> 0 || 1;
  const bufferFrames = Math.max(64, Math.round(bufferSeconds * sr));
  const buffer = new Float32Array(bufferFrames);
  const grains = Array.from({ length: maxGrainsCfg }, () => ({
    active: false,
    readPos: 0,
    increment: 1,
    phase: 0,
    phaseInc: 0,
    gainL: 1,
    gainR: 1
  }));
  const params = {
    position: PARAM_SPECS.position.def,
    sizeMs: PARAM_SPECS.sizeMs.def,
    density: PARAM_SPECS.density.def,
    pitchSemitones: PARAM_SPECS.pitchSemitones.def,
    window: PARAM_SPECS.window.def,
    positionSpread: PARAM_SPECS.positionSpread.def,
    stereoSpread: PARAM_SPECS.stereoSpread.def,
    mix: PARAM_SPECS.mix.def
  };
  let prepared = false;
  let frozen = false;
  let writePos = 0;
  let availableFrames = 0;
  let sampleCounter = 0;
  let nextGrainAt = 0;
  let rngState = seed;
  const nextRandom01 = () => {
    let x = rngState >>> 0;
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    rngState = x >>> 0 || 1;
    return rngState / 4294967295;
  };
  const spawnGrain = () => {
    if (availableFrames <= 0) return;
    let slot = null;
    for (const g of grains) {
      if (!g.active) {
        slot = g;
        break;
      }
    }
    if (!slot) return;
    const grainFrames = Math.max(8, Math.min(bufferFrames, Math.round(params.sizeMs / 1e3 * sr)));
    const usableSpan = Math.max(1, availableFrames - Math.min(availableFrames, grainFrames));
    const jitter = (nextRandom01() * 2 - 1) * params.positionSpread * usableSpan;
    const oldest = writePos - availableFrames;
    let start = oldest + params.position * usableSpan + jitter;
    start = (start % bufferFrames + bufferFrames) % bufferFrames;
    const panRand = nextRandom01() * 2 - 1;
    const pan = panRand * params.stereoSpread;
    const angle = (pan + 1) * Math.PI / 4;
    slot.active = true;
    slot.readPos = start;
    slot.increment = Math.pow(2, params.pitchSemitones / 12);
    slot.phase = 0;
    slot.phaseInc = 1 / grainFrames;
    const overlapScale = 1 / Math.sqrt(Math.max(1, params.density * (params.sizeMs / 1e3)));
    slot.gainL = Math.cos(angle) * overlapScale;
    slot.gainR = Math.sin(angle) * overlapScale;
  };
  const processor = {
    config,
    prepare() {
      if (!prepared) {
        buffer.fill(0);
        availableFrames = 0;
        writePos = 0;
        sampleCounter = 0;
        nextGrainAt = 0;
        rngState = seed;
        for (const g of grains) g.active = false;
        prepared = true;
      }
    },
    reset() {
      buffer.fill(0);
      availableFrames = 0;
      writePos = 0;
      sampleCounter = 0;
      nextGrainAt = 0;
      rngState = seed;
      for (const g of grains) g.active = false;
    },
    loadSource(samples) {
      if (!samples || typeof samples.length !== "number" || samples.length < 1) bad3("INVALID_SOURCE", "source must contain at least one sample");
      if (samples.length > GRANULAR_LIMITS.maxSourceSamples) bad3("SOURCE_LIMIT", `source exceeds ${GRANULAR_LIMITS.maxSourceSamples} samples`);
      const n = Math.min(samples.length, bufferFrames);
      const start = Math.max(0, samples.length - n);
      for (let i = 0; i < n; i++) {
        const v = samples[start + i];
        if (!Number.isFinite(v)) bad3("INVALID_SOURCE", `source contains non-finite sample at ${start + i}`);
        buffer[i] = v;
      }
      for (let i = n; i < bufferFrames; i++) buffer[i] = 0;
      writePos = n % bufferFrames;
      availableFrames = n;
      return n;
    },
    setFrozen(f) {
      frozen = !!f;
    },
    setParameter(name, value) {
      const spec = PARAM_SPECS[name];
      if (!spec) bad3("UNKNOWN_PARAMETER", `granular processor has no parameter '${String(name)}'`);
      if (typeof value !== "number" || !Number.isFinite(value)) bad3("INVALID_PARAMETER", `${String(name)} must be finite`);
      params[name] = Math.max(spec.min, Math.min(spec.max, value));
    },
    getParameter(name) {
      if (!(name in PARAM_SPECS)) bad3("UNKNOWN_PARAMETER", `granular processor has no parameter '${String(name)}'`);
      return params[name];
    },
    process(left, right, frames) {
      if (!prepared) bad3("NOT_PREPARED", "call prepare before processing");
      if (!isInt3(frames) || frames < 0 || frames > config.maxBlockFrames) bad3("INVALID_BLOCK_SIZE", "frames out of bounds");
      if (!(left instanceof Float32Array) || left.length < frames) bad3("INVALID_BLOCK", "left buffer invalid");
      if (right !== null && (!(right instanceof Float32Array) || right.length < frames)) bad3("INVALID_BLOCK", "right buffer invalid");
      const isMono = right === null;
      for (let i = 0; i < frames; i++) {
        const dryL = left[i];
        const dryR = isMono ? dryL : right[i];
        if (!frozen) {
          buffer[writePos] = isMono ? dryL : 0.5 * (dryL + dryR);
          writePos = (writePos + 1) % bufferFrames;
          if (availableFrames < bufferFrames) availableFrames++;
        }
        if (sampleCounter >= nextGrainAt) {
          spawnGrain();
          const spacing = sr / params.density;
          const jitter = 0.8 + 0.4 * nextRandom01();
          nextGrainAt = sampleCounter + spacing * jitter;
        }
        let wetL = 0;
        let wetR = 0;
        for (const g of grains) {
          if (!g.active) continue;
          const p2 = g.phase;
          const tri = 1 - Math.abs(2 * p2 - 1);
          const hann = 0.5 - 0.5 * Math.cos(2 * Math.PI * p2);
          const w = tri * (1 - params.window) + hann * params.window;
          const idx0 = Math.floor(g.readPos) % bufferFrames;
          const idx1 = (idx0 + 1) % bufferFrames;
          const frac = g.readPos - Math.floor(g.readPos);
          const sample = buffer[idx0] * (1 - frac) + buffer[idx1] * frac;
          const s = sample * w;
          wetL += s * g.gainL;
          wetR += s * g.gainR;
          g.phase += g.phaseInc;
          g.readPos += g.increment;
          while (g.readPos >= bufferFrames) g.readPos -= bufferFrames;
          while (g.readPos < 0) g.readPos += bufferFrames;
          if (g.phase >= 1) g.active = false;
        }
        const mix = params.mix;
        left[i] = dryL * (1 - mix) + wetL * mix;
        if (!isMono) right[i] = dryR * (1 - mix) + wetR * mix;
        sampleCounter++;
      }
    },
    getState() {
      return Object.freeze({
        sampleRate: sr,
        maxBlockFrames: config.maxBlockFrames,
        memoryBytes: buffer.byteLength + grains.length * 64,
        latencySamples: 0,
        tailSeconds: params.sizeMs / 1e3,
        frozen,
        activeGrains: grains.filter((g) => g.active).length,
        maxGrains: maxGrainsCfg,
        availableFrames,
        bufferFrames,
        seed,
        params: Object.freeze({ ...params })
      });
    }
  };
  processor.prepare();
  return processor;
}

// src/host/baby-sound-realtime-envelope.ts
var LIVE_ENVELOPE_SCHEMA = "simon.connect.live-envelope.v1";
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
  defaultMaxSources: 128,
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
function defaultPriorityForKind(kind) {
  switch (kind) {
    case "panic":
    case "mute":
    case "suspend":
    case "resume":
      return LIVE_ENVELOPE_PRIORITY.control;
    case "parameter":
    case "patchChange":
      return LIVE_ENVELOPE_PRIORITY.patch;
    case "noteOn":
    case "noteOff":
      return LIVE_ENVELOPE_PRIORITY.notes;
    case "programChange":
      return LIVE_ENVELOPE_PRIORITY.program;
    default:
      return LIVE_ENVELOPE_PRIORITY.expression;
  }
}
var SAFETY_CONTROL_CCS = /* @__PURE__ */ new Set([64, 120, 123]);
function isSafetyCriticalEvent(e) {
  switch (e.kind) {
    case "panic":
    case "noteOff":
    case "mute":
    case "suspend":
    case "resume":
      return true;
    case "controlChange":
      return e.key !== void 0 && SAFETY_CONTROL_CCS.has(e.key);
    default:
      return false;
  }
}
var isSafeInt = (x) => typeof x === "number" && Number.isSafeInteger(x);
function validateRealtimeEvent(ev) {
  if (!ev || typeof ev !== "object" || Array.isArray(ev)) return "event must be an object";
  const e = ev;
  if (typeof e.kind !== "string" || !ALL_REALTIME_EVENT_KINDS.includes(e.kind)) {
    return `unknown event kind '${String(e.kind)}'`;
  }
  const kind = e.kind;
  const canonical = e.schema !== void 0;
  if (canonical && e.schema !== LIVE_ENVELOPE_SCHEMA) return `schema must be ${LIVE_ENVELOPE_SCHEMA}`;
  if (e.channel !== void 0 && (!Number.isInteger(e.channel) || e.channel < 0 || e.channel > 15)) {
    return "channel must be integer 0..15";
  }
  if (canonical && e.channel === void 0) return "channel is required";
  if (e.id !== void 0 && (typeof e.id !== "string" || e.id.length > REALTIME_EVENT_LIMITS.maxIdLength)) {
    return `id must be a string of at most ${REALTIME_EVENT_LIMITS.maxIdLength} characters`;
  }
  if (e.sourceId !== void 0 && (typeof e.sourceId !== "string" || e.sourceId.length === 0 || e.sourceId.length > REALTIME_EVENT_LIMITS.maxSourceIdLength)) {
    return `sourceId must be a non-empty string of at most ${REALTIME_EVENT_LIMITS.maxSourceIdLength} characters`;
  }
  if (canonical && e.sourceId === void 0) return "sourceId is required";
  if (e.seq !== void 0 && (!isSafeInt(e.seq) || e.seq < 0)) return "seq must be a non-negative safe integer";
  if (canonical && e.seq === void 0) return "seq is required";
  if (e.epoch !== void 0 && (!isSafeInt(e.epoch) || e.epoch < 0)) return "epoch must be a non-negative safe integer";
  if (e.onsetSample !== void 0 && (!isSafeInt(e.onsetSample) || e.onsetSample < 0)) return "onsetSample must be a non-negative safe integer";
  if (canonical && e.onsetSample === void 0) return "onsetSample is required";
  if (e.offsetInBlock !== void 0 && (!isSafeInt(e.offsetInBlock) || e.offsetInBlock < 0 || e.offsetInBlock > REALTIME_EVENT_LIMITS.maxBlockFrames)) {
    return `offsetInBlock must be a non-negative safe integer <= ${REALTIME_EVENT_LIMITS.maxBlockFrames}`;
  }
  if (e.staleAfterFrames !== void 0 && (!isSafeInt(e.staleAfterFrames) || e.staleAfterFrames < 0 || e.staleAfterFrames > REALTIME_EVENT_LIMITS.maxStaleAfterFrames)) {
    return `staleAfterFrames must be a non-negative safe integer <= ${REALTIME_EVENT_LIMITS.maxStaleAfterFrames}`;
  }
  if (e.priority !== void 0 && (typeof e.priority !== "number" || !Number.isFinite(e.priority) || Math.abs(e.priority) > REALTIME_EVENT_LIMITS.maxPriorityMagnitude)) {
    return `priority must be finite in [-${REALTIME_EVENT_LIMITS.maxPriorityMagnitude}, ${REALTIME_EVENT_LIMITS.maxPriorityMagnitude}]`;
  }
  if (e.arrivalOrder !== void 0 && !isSafeInt(e.arrivalOrder)) return "arrivalOrder must be a safe integer";
  if (e.target !== void 0 && (typeof e.target !== "string" || e.target.length === 0 || e.target.length > REALTIME_EVENT_LIMITS.maxTargetLength)) {
    return `target must be a non-empty string of at most ${REALTIME_EVENT_LIMITS.maxTargetLength} characters`;
  }
  const key = e.key;
  const value = e.value;
  const hasKey = key !== void 0;
  const hasValue = value !== void 0;
  if (hasValue && (typeof value !== "number" || !Number.isFinite(value))) return "value must be finite";
  if (!canonical) {
    if (hasKey && (!Number.isInteger(key) || key < 0 || key > 127)) return "key must be integer 0..127";
    if (e.tuningCents !== void 0 && (typeof e.tuningCents !== "number" || !Number.isFinite(e.tuningCents) || Math.abs(e.tuningCents) > REALTIME_EVENT_LIMITS.maxTuningCents)) {
      return `tuningCents must be finite in [-${REALTIME_EVENT_LIMITS.maxTuningCents}, ${REALTIME_EVENT_LIMITS.maxTuningCents}]`;
    }
    if (kind === "parameter" || kind === "patchChange") {
      if (typeof e.target !== "string" || e.target.length === 0) return `${kind} requires non-empty target`;
    }
    if (kind === "parameter" && !hasValue) return "parameter requires value";
    return null;
  }
  const requireInt = (x, lo, hi, label) => x === void 0 ? `${label} is required for ${kind}` : !Number.isInteger(x) || x < lo || x > hi ? `${label} must be integer ${lo}..${hi}` : null;
  switch (kind) {
    case "panic":
    case "suspend":
    case "resume":
      if (hasKey || hasValue) return `${kind} carries no key/value`;
      return null;
    case "mute":
      if (hasKey) return "mute carries no key";
      if (!hasValue || !Number.isInteger(value) || value !== 0 && value !== 1) {
        return "mute requires value 0 (unmute) or 1 (mute)";
      }
      return null;
    case "pitchBend":
      if (hasKey) return "pitchBend carries no key";
      return requireInt(value, 0, 16383, "value");
    case "polyPressure": {
      const kp = requireInt(key, 0, 127, "key");
      if (kp) return kp;
      return requireInt(value, 0, 16383, "value");
    }
    case "parameter": {
      if (e.target !== void 0) {
        if (hasKey) return "parameter with target must not carry numeric key";
        return !hasValue || typeof value !== "number" || !Number.isFinite(value) ? "parameter value must be finite" : null;
      }
      const kp = requireInt(key, 0, 127, "key");
      if (kp) return "parameter events need key (parameter key 0..127) or target";
      return !hasValue || typeof value !== "number" || !Number.isFinite(value) ? "parameter value must be finite" : null;
    }
    case "patchChange":
      if (e.target === void 0) return "patchChange needs target (patch id)";
      if (hasValue || hasKey) return "patchChange carries target only";
      return null;
    case "programChange":
      if (hasKey) return "programChange carries value only (program 0..127), not key";
      return requireInt(value, 0, 127, "value");
    case "noteOn":
    case "noteOff":
    case "controlChange":
    case "channelPressure": {
      const kp = requireInt(key, 0, 127, "key");
      if (kp) return kp;
      return requireInt(value, 0, 127, "value");
    }
  }
  return null;
}

// src/host/baby-sound-realtime-events.ts
var bad4 = (code, msg) => {
  throw new BabySoundError(code, msg);
};
function freshSlot() {
  return {
    active: false,
    arrivalOrder: 0,
    explicitArrivalOrder: 0,
    hasExplicitArrivalOrder: false,
    id: "",
    seq: 0,
    hasSeq: false,
    epoch: 0,
    hasEpoch: false,
    kind: "noteOn",
    priority: 0,
    isSafety: false,
    channel: 0,
    key: 0,
    value: 0,
    hasValue: false,
    muted: false,
    onsetSample: 0,
    hasOnset: false,
    offsetInBlock: 0,
    hasOffset: false,
    sourceId: "",
    target: "",
    tuningCents: 0,
    order: 0,
    staleAfterFrames: 0
  };
}
var RealtimeEventQueue = class {
  capacity;
  safetyReserve;
  normalCapacity;
  maxSources;
  maxEventsPerQuantum;
  latePolicy;
  overflowPolicy;
  slots;
  dueIdx;
  freeStack;
  freeTop = 0;
  activeIdx;
  activePos;
  activeCount = 0;
  activeNormalCount = 0;
  dueCount = 0;
  duePos = 0;
  nextArrival = 1;
  maxPending = 0;
  enqueuedCount = 0;
  acceptedCount = 0;
  acceptedSafetyCount = 0;
  processedCount = 0;
  processedSafetyCount = 0;
  droppedLateCount = 0;
  rejectedLateCount = 0;
  safetyLateAppliedCount = 0;
  safetyStaleAppliedCount = 0;
  rejectedStaleCount = 0;
  rejectedStaleEpochCount = 0;
  rejectedInvalidCount = 0;
  rejectedBatchLimitCount = 0;
  expiredStaleCount = 0;
  overflowRejectedCount = 0;
  evictedOverflowCount = 0;
  overflowDroppedCount = 0;
  clearedPendingCount = 0;
  clearedPendingNormalCount = 0;
  clearedPendingSafetyCount = 0;
  safetyEvictionsCount = 0;
  safetyOverflowRejectedCount = 0;
  safetyTransitionsCount = 0;
  deferredByBudgetCount = 0;
  sourceEvictionsCount = 0;
  // Canonical Connect LiveEnvelopeSourceGate alignment: one global transport epoch
  // and a bounded LRU map sourceId -> last accepted seq.
  sources = /* @__PURE__ */ new Map();
  currentEpoch = void 0;
  suspended = false;
  safetyTransitionPending = false;
  constructor(config = {}) {
    const capacity = config.capacity ?? REALTIME_EVENT_LIMITS.defaultQueueCapacity;
    if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > REALTIME_EVENT_LIMITS.maxQueueCapacity) {
      bad4("INVALID_ARGUMENT", `event queue capacity must be integer in [1, ${REALTIME_EVENT_LIMITS.maxQueueCapacity}]`);
    }
    this.capacity = capacity;
    this.latePolicy = config.latePolicy ?? "drop";
    this.overflowPolicy = config.overflowPolicy ?? "dropNew";
    if (!["drop", "applyAtBlockStart", "reject"].includes(this.latePolicy)) bad4("INVALID_ARGUMENT", "latePolicy must be drop, applyAtBlockStart or reject");
    if (!["dropNew", "dropOldest"].includes(this.overflowPolicy)) bad4("INVALID_ARGUMENT", "overflowPolicy must be dropNew or dropOldest");
    const defaultReserve = Math.min(REALTIME_EVENT_LIMITS.defaultSafetyReserve, Math.floor(capacity / 4));
    const reserve = config.safetyReserve ?? defaultReserve;
    if (!Number.isSafeInteger(reserve) || reserve < 0 || reserve > capacity || reserve > REALTIME_EVENT_LIMITS.maxSafetyReserve) {
      bad4("INVALID_ARGUMENT", `safetyReserve must be integer in [0, min(capacity, ${REALTIME_EVENT_LIMITS.maxSafetyReserve})]`);
    }
    this.safetyReserve = reserve;
    this.normalCapacity = capacity - reserve;
    const maxSources = config.maxSources ?? REALTIME_EVENT_LIMITS.defaultMaxSources;
    if (!Number.isSafeInteger(maxSources) || maxSources < 1 || maxSources > REALTIME_EVENT_LIMITS.maxSources) {
      bad4("INVALID_ARGUMENT", `maxSources must be integer in [1, ${REALTIME_EVENT_LIMITS.maxSources}]`);
    }
    this.maxSources = maxSources;
    const maxPerQuantum = config.maxEventsPerQuantum ?? REALTIME_EVENT_LIMITS.defaultMaxEventsPerQuantum;
    if (!Number.isSafeInteger(maxPerQuantum) || maxPerQuantum < 1 || maxPerQuantum > REALTIME_EVENT_LIMITS.maxEventsPerQuantum) {
      bad4("INVALID_ARGUMENT", `maxEventsPerQuantum must be integer in [1, ${REALTIME_EVENT_LIMITS.maxEventsPerQuantum}]`);
    }
    this.maxEventsPerQuantum = Math.min(maxPerQuantum, capacity);
    this.slots = Array.from({ length: capacity }, freshSlot);
    this.dueIdx = new Int32Array(capacity);
    this.freeStack = new Int32Array(capacity);
    this.activeIdx = new Int32Array(capacity);
    this.activePos = new Int32Array(capacity);
    for (let i = 0; i < capacity; i++) {
      this.freeStack[i] = capacity - 1 - i;
      this.activePos[i] = -1;
    }
    this.freeTop = capacity;
  }
  get pending() {
    return this.activeCount;
  }
  get pendingNormal() {
    return this.activeNormalCount;
  }
  get pendingSafety() {
    return this.activeCount - this.activeNormalCount;
  }
  /** Suspend freezes queue delivery; events keep their place and seq continuity. */
  setSuspended(suspended) {
    this.suspended = suspended;
  }
  /** Current adopted transport epoch (canonical Connect source gate). */
  get epoch() {
    return this.currentEpoch;
  }
  /** Last accepted seq for a source (LRU-bounded map), or undefined when absent/evicted. */
  lastSeq(sourceId) {
    return this.sources.get(sourceId);
  }
  /** Evict the least-recently-seen source watermark at capacity (LRU, Connect gate parity). */
  evictLeastRecentSource() {
    const oldest = this.sources.keys().next().value;
    if (oldest !== void 0) {
      this.sources.delete(oldest);
      this.sourceEvictionsCount++;
    }
  }
  recordSourceSeq(sourceId, seq) {
    if (!this.sources.has(sourceId) && this.sources.size >= this.maxSources) this.evictLeastRecentSource();
    this.sources.delete(sourceId);
    this.sources.set(sourceId, seq);
  }
  /** Mark a monotonic sequence as consumed (e.g. after suspend/resume or host reset). */
  markSeq(sourceId, seq, epoch) {
    if (!Number.isFinite(seq)) return;
    if (epoch !== void 0 && Number.isSafeInteger(epoch) && epoch >= 0) {
      if (this.currentEpoch !== void 0 && epoch < this.currentEpoch) return;
      if (this.currentEpoch === void 0 || epoch > this.currentEpoch) {
        this.currentEpoch = epoch;
        this.sources.clear();
      }
    }
    const existing = this.sources.get(sourceId);
    if (existing !== void 0) {
      if (seq <= existing) {
        this.sources.delete(sourceId);
        this.sources.set(sourceId, existing);
        return;
      }
      this.recordSourceSeq(sourceId, seq);
      return;
    }
    this.recordSourceSeq(sourceId, seq);
  }
  /** Adopt a transport epoch (reconnect/session boundary) without consuming a seq. */
  markEpoch(sourceId, epoch) {
    void sourceId;
    if (!Number.isSafeInteger(epoch) || epoch < 0) return false;
    if (this.currentEpoch !== void 0 && epoch < this.currentEpoch) return false;
    if (this.currentEpoch === void 0 || epoch > this.currentEpoch) {
      this.currentEpoch = epoch;
      this.sources.clear();
    }
    return true;
  }
  pushFree(idx) {
    this.freeStack[this.freeTop++] = idx;
  }
  popFree() {
    return this.freeStack[--this.freeTop];
  }
  activate(idx, s, isSafety) {
    s.active = true;
    s.isSafety = isSafety;
    const pos = this.activeCount;
    this.activeIdx[pos] = idx;
    this.activePos[idx] = pos;
    this.activeCount++;
    if (!isSafety) this.activeNormalCount++;
  }
  deactivate(idx) {
    const s = this.slots[idx];
    if (!s.active) return;
    s.active = false;
    if (!s.isSafety) this.activeNormalCount--;
    const pos = this.activePos[idx];
    const last = this.activeCount - 1;
    if (pos !== last) {
      const moved = this.activeIdx[last];
      this.activeIdx[pos] = moved;
      this.activePos[moved] = pos;
    }
    this.activePos[idx] = -1;
    this.activeCount = last;
    this.pushFree(idx);
  }
  /** Evict the oldest normal event (never a safety event); returns slot index or -1. */
  evictOldestNormal() {
    let victim = -1;
    let oldest = Infinity;
    for (let i = 0; i < this.activeCount; i++) {
      const idx = this.activeIdx[i];
      const s = this.slots[idx];
      if (!s.isSafety && s.arrivalOrder < oldest) {
        oldest = s.arrivalOrder;
        victim = idx;
      }
    }
    if (victim < 0) return -1;
    this.deactivate(victim);
    this.popFree();
    return victim;
  }
  recordClearedPending() {
    for (let i = 0; i < this.activeCount; i++) {
      const s = this.slots[this.activeIdx[i]];
      this.clearedPendingCount++;
      if (s.isSafety) this.clearedPendingSafetyCount++;
      else this.clearedPendingNormalCount++;
    }
  }
  clear() {
    this.recordClearedPending();
    while (this.activeCount > 0) this.deactivate(this.activeIdx[this.activeCount - 1]);
    this.dueCount = 0;
    this.duePos = 0;
    this.sources.clear();
    this.currentEpoch = void 0;
    this.safetyTransitionPending = false;
  }
  /** Clear pending slots only (keeps sequence watermarks so old dispatch cannot replay). */
  clearPending() {
    this.recordClearedPending();
    while (this.activeCount > 0) this.deactivate(this.activeIdx[this.activeCount - 1]);
    this.dueCount = 0;
    this.duePos = 0;
    this.safetyTransitionPending = false;
  }
  /** True (once) when safety-reserved capacity was exhausted and an engine all-notes-off fallback is required. */
  consumeSafetyTransition() {
    if (!this.safetyTransitionPending) return false;
    this.safetyTransitionPending = false;
    return true;
  }
  recordBatchRejected(count) {
    this.rejectedBatchLimitCount += Math.max(1, Math.floor(count) || 1);
  }
  enqueue(event) {
    this.enqueuedCount++;
    const problem = validateRealtimeEvent(event);
    if (problem !== null) {
      this.rejectedInvalidCount++;
      return Object.freeze({ accepted: false, reason: "invalid", detail: problem });
    }
    const sourceId = event.sourceId ?? "default";
    const hasSeq = event.seq !== void 0;
    let adoptEpoch = null;
    if (event.epoch !== void 0) {
      if (this.currentEpoch !== void 0 && event.epoch < this.currentEpoch) {
        this.rejectedStaleEpochCount++;
        return Object.freeze({ accepted: false, reason: "stale_epoch", detail: `epoch ${event.epoch} is older than ${this.currentEpoch}` });
      }
      if (this.currentEpoch === void 0 || event.epoch > this.currentEpoch) adoptEpoch = event.epoch;
    }
    const lastSeq = adoptEpoch !== null ? void 0 : this.sources.get(sourceId);
    if (hasSeq && lastSeq !== void 0 && event.seq <= lastSeq) {
      this.rejectedStaleCount++;
      const reason = event.epoch !== void 0 ? "stale_seq" : "replay_or_reorder";
      return Object.freeze({ accepted: false, reason, detail: `seq ${event.seq} is not newer than ${lastSeq}` });
    }
    const safety = isSafetyCriticalEvent(event);
    let slotIdx;
    if (safety) {
      if (this.freeTop > 0) {
        slotIdx = this.popFree();
      } else {
        const victim = this.evictOldestNormal();
        if (victim >= 0) {
          this.overflowDroppedCount++;
          this.evictedOverflowCount++;
          this.safetyEvictionsCount++;
          slotIdx = victim;
        } else {
          this.safetyOverflowRejectedCount++;
          if (!this.safetyTransitionPending) {
            this.safetyTransitionPending = true;
            this.safetyTransitionsCount++;
          }
          return Object.freeze({ accepted: false, reason: "safety_overflow", detail: "safety capacity exhausted; engine all-notes-off transition raised", safety: true });
        }
      }
    } else if (this.activeNormalCount >= this.normalCapacity || this.freeTop === 0) {
      const normalRegionFull = this.activeNormalCount >= this.normalCapacity;
      if (this.overflowPolicy === "dropOldest") {
        const victim = this.evictOldestNormal();
        if (victim < 0) {
          this.overflowDroppedCount++;
          this.overflowRejectedCount++;
          return Object.freeze({ accepted: false, reason: "queue_full", detail: normalRegionFull ? "normal event region full" : "queue capacity occupied by safety events" });
        }
        this.overflowDroppedCount++;
        this.evictedOverflowCount++;
        slotIdx = victim;
      } else {
        this.overflowDroppedCount++;
        this.overflowRejectedCount++;
        return Object.freeze({ accepted: false, reason: "queue_full", detail: normalRegionFull ? "event queue capacity reached" : "queue capacity occupied by safety events" });
      }
    } else {
      if (this.freeTop <= 0) {
        this.overflowDroppedCount++;
        this.overflowRejectedCount++;
        return Object.freeze({ accepted: false, reason: "queue_full", detail: "event queue capacity reached" });
      }
      slotIdx = this.popFree();
    }
    const slot = this.slots[slotIdx];
    slot.arrivalOrder = this.nextArrival++;
    slot.hasExplicitArrivalOrder = event.arrivalOrder !== void 0;
    slot.explicitArrivalOrder = event.arrivalOrder ?? 0;
    slot.id = event.id ?? "";
    slot.seq = event.seq ?? 0;
    slot.hasSeq = hasSeq;
    slot.epoch = event.epoch ?? 0;
    slot.hasEpoch = event.epoch !== void 0;
    slot.kind = event.kind;
    slot.priority = event.priority ?? defaultPriorityForKind(event.kind);
    slot.channel = event.channel ?? 0;
    slot.key = event.key ?? 0;
    slot.hasValue = event.value !== void 0;
    slot.value = event.value ?? 0;
    slot.muted = slot.hasValue ? slot.value >= 0.5 : true;
    slot.hasOnset = event.onsetSample !== void 0;
    slot.onsetSample = event.onsetSample ?? 0;
    slot.hasOffset = event.offsetInBlock !== void 0;
    slot.offsetInBlock = event.offsetInBlock ?? 0;
    slot.sourceId = sourceId;
    slot.target = event.target ?? "";
    const tc = event.tuningCents;
    slot.tuningCents = typeof tc === "number" && Number.isFinite(tc) && Math.abs(tc) <= REALTIME_EVENT_LIMITS.maxTuningCents ? tc : 0;
    slot.order = event.order ?? 0;
    slot.staleAfterFrames = event.staleAfterFrames ?? -1;
    if (adoptEpoch !== null) {
      this.currentEpoch = adoptEpoch;
      this.sources.clear();
    }
    if (hasSeq) this.recordSourceSeq(sourceId, event.seq);
    this.activate(slotIdx, slot, safety);
    this.acceptedCount++;
    if (safety) this.acceptedSafetyCount++;
    if (this.activeCount > this.maxPending) this.maxPending = this.activeCount;
    return safety ? Object.freeze({ accepted: true, safety: true }) : Object.freeze({ accepted: true });
  }
  /**
   * Select due events for the quantum [blockStartFrame, blockStartFrame + frames).
   * Applies late policy and staleAfterFrames age check against host sample time.
   * Safety-critical events bypass late/stale drops (applied at block start) and
   * are never evicted by normal overflow. When `kindFilter` is given (suspended
   * control scan), other queued events are left frozen and un-aged.
   */
  beginBlock(blockStartFrame, frames, defaultStaleAfterFrames = REALTIME_EVENT_LIMITS.defaultStaleAfterFrames, kindFilter) {
    this.dueCount = 0;
    this.duePos = 0;
    if (this.activeCount === 0) return;
    const blockEnd = blockStartFrame + frames;
    let i = 0;
    while (i < this.activeCount) {
      const idx = this.activeIdx[i];
      const s = this.slots[idx];
      if (kindFilter && !kindFilter.includes(s.kind)) {
        i++;
        continue;
      }
      let onset = s.hasOnset ? s.onsetSample : s.hasOffset ? blockStartFrame + s.offsetInBlock : blockStartFrame;
      if (!s.hasOnset && s.hasOffset && onset >= blockEnd) {
        onset = blockStartFrame + Math.max(0, frames - 1);
      }
      const staleFrames = s.staleAfterFrames >= 0 ? s.staleAfterFrames : defaultStaleAfterFrames;
      const age = blockStartFrame - onset;
      if (age > staleFrames && !s.isSafety) {
        this.deactivate(idx);
        this.expiredStaleCount++;
        continue;
      }
      if (onset < blockStartFrame) {
        if (s.isSafety) {
          if (age > staleFrames) this.safetyStaleAppliedCount++;
          else this.safetyLateAppliedCount++;
          s.hasOnset = false;
          s.hasOffset = true;
          s.offsetInBlock = 0;
        } else if (this.latePolicy === "drop") {
          this.deactivate(idx);
          this.droppedLateCount++;
          continue;
        } else if (this.latePolicy === "reject") {
          this.deactivate(idx);
          this.rejectedLateCount++;
          continue;
        } else {
          s.hasOnset = false;
          s.hasOffset = true;
          s.offsetInBlock = 0;
        }
      } else if (s.isSafety && age > staleFrames) {
        this.safetyStaleAppliedCount++;
        s.hasOnset = false;
        s.hasOffset = true;
        s.offsetInBlock = 0;
      }
      const effectiveOnset = s.hasOnset ? s.onsetSample : s.hasOffset ? blockStartFrame + s.offsetInBlock : blockStartFrame;
      if (effectiveOnset >= blockEnd) {
        i++;
        continue;
      }
      if (this.dueCount < this.dueIdx.length) this.dueIdx[this.dueCount++] = idx;
      i++;
    }
    if (this.dueCount > 1) this.heapSortDue(blockStartFrame);
    if (this.dueCount > this.maxEventsPerQuantum) {
      this.deferredByBudgetCount += this.dueCount - this.maxEventsPerQuantum;
      this.dueCount = this.maxEventsPerQuantum;
    }
  }
  /**
   * Canonical comparator aligned with Connect compareLiveEnvelopes: offset,
   * priority ascending, seq, then explicit arrivalOrder when BOTH copies carry
   * one (signed safe integer), else id. Internal admission serial is only a
   * final deterministic tiebreak/legacy ordering fallback, never a canonical
   * ordering key and never used for overflow age (which uses arrivalOrder).
   */
  isGreater(aIdx, bIdx, blockStartFrame) {
    const a = this.slots[aIdx];
    const b = this.slots[bIdx];
    const ao = this.offsetOf(a, blockStartFrame);
    const bo = this.offsetOf(b, blockStartFrame);
    if (ao !== bo) return ao > bo;
    if (a.priority !== b.priority) return a.priority > b.priority;
    const as = a.hasSeq ? a.seq : 0;
    const bs = b.hasSeq ? b.seq : 0;
    if (as !== bs) return as > bs;
    if (a.hasExplicitArrivalOrder && b.hasExplicitArrivalOrder && a.explicitArrivalOrder !== b.explicitArrivalOrder) {
      return a.explicitArrivalOrder > b.explicitArrivalOrder;
    }
    if (a.id !== b.id) return a.id > b.id;
    return a.arrivalOrder > b.arrivalOrder;
  }
  siftDue(root, end, blockStartFrame) {
    let r = root;
    while (true) {
      let child = r * 2 + 1;
      if (child >= end) return;
      if (child + 1 < end && this.isGreater(this.dueIdx[child + 1], this.dueIdx[child], blockStartFrame)) child++;
      if (!this.isGreater(this.dueIdx[child], this.dueIdx[r], blockStartFrame)) return;
      const tmp = this.dueIdx[r];
      this.dueIdx[r] = this.dueIdx[child];
      this.dueIdx[child] = tmp;
      r = child;
    }
  }
  /** Iterative heap sort on dueIdx (O(k log k), allocation-free). */
  heapSortDue(blockStartFrame) {
    const n = this.dueCount;
    for (let start = (n >> 1) - 1; start >= 0; start--) this.siftDue(start, n, blockStartFrame);
    for (let end = n - 1; end > 0; end--) {
      const tmp = this.dueIdx[0];
      this.dueIdx[0] = this.dueIdx[end];
      this.dueIdx[end] = tmp;
      this.siftDue(0, end, blockStartFrame);
    }
  }
  offsetOf(s, blockStartFrame) {
    const onset = s.hasOnset ? s.onsetSample : s.hasOffset ? blockStartFrame + s.offsetInBlock : blockStartFrame;
    return Math.max(0, Math.min(REALTIME_EVENT_LIMITS.maxBlockFrames, onset - blockStartFrame));
  }
  /** Offset (frames from blockStartFrame) of the next due event, or null. */
  peekNextOffset(blockStartFrame) {
    while (this.duePos < this.dueCount) {
      const s = this.slots[this.dueIdx[this.duePos]];
      if (!s.active) {
        this.duePos++;
        continue;
      }
      return this.offsetOf(s, blockStartFrame);
    }
    return null;
  }
  /** Current block's next due slot (reused storage; consume immediately). */
  nextDue() {
    while (this.duePos < this.dueCount) {
      const idx = this.dueIdx[this.duePos++];
      const slot = this.slots[idx];
      if (!slot.active) continue;
      this.deactivate(idx);
      this.processedCount++;
      if (slot.isSafety) this.processedSafetyCount++;
      return slot;
    }
    return null;
  }
  stats() {
    return Object.freeze({
      capacity: this.capacity,
      safetyReserve: this.safetyReserve,
      pending: this.activeCount,
      pendingNormal: this.activeNormalCount,
      pendingSafety: this.activeCount - this.activeNormalCount,
      maxPending: this.maxPending,
      enqueued: this.enqueuedCount,
      accepted: this.acceptedCount,
      acceptedSafety: this.acceptedSafetyCount,
      processed: this.processedCount,
      processedSafety: this.processedSafetyCount,
      droppedLate: this.droppedLateCount,
      rejectedLate: this.rejectedLateCount,
      safetyLateApplied: this.safetyLateAppliedCount,
      safetyStaleApplied: this.safetyStaleAppliedCount,
      rejectedStale: this.rejectedStaleCount,
      rejectedStaleEpoch: this.rejectedStaleEpochCount,
      rejectedInvalid: this.rejectedInvalidCount,
      rejectedBatchLimit: this.rejectedBatchLimitCount,
      expiredStale: this.expiredStaleCount,
      overflowRejected: this.overflowRejectedCount,
      evictedOverflow: this.evictedOverflowCount,
      overflowDropped: this.overflowDroppedCount,
      clearedPending: this.clearedPendingCount,
      clearedPendingNormal: this.clearedPendingNormalCount,
      clearedPendingSafety: this.clearedPendingSafetyCount,
      safetyEvictions: this.safetyEvictionsCount,
      safetyOverflowRejected: this.safetyOverflowRejectedCount,
      safetyTransitions: this.safetyTransitionsCount,
      deferredByBudget: this.deferredByBudgetCount,
      activeSources: this.sources.size,
      sourceEvictions: this.sourceEvictionsCount,
      maxSources: this.maxSources,
      maxEventsPerQuantum: this.maxEventsPerQuantum,
      latePolicy: this.latePolicy,
      overflowPolicy: this.overflowPolicy
    });
  }
};
var DEFAULT_MIDI_CC_MAPPINGS = Object.freeze([
  Object.freeze({ cc: 1, target: "engine.modulation", min: 0, max: 1, curve: "linear" }),
  Object.freeze({ cc: 7, target: "master.gain", min: 0, max: 1, curve: "linear" }),
  Object.freeze({ cc: 11, target: "engine.expression", min: 0, max: 1, curve: "linear" }),
  Object.freeze({ cc: 64, target: "engine.sustain", min: 0, max: 1, threshold: 64 }),
  Object.freeze({ cc: 74, target: "instrument.filterCutoffHz", min: 20, max: 16e3, curve: "exp" }),
  Object.freeze({ cc: 120, target: "", min: 0, max: 1, action: "panic" }),
  Object.freeze({ cc: 123, target: "", min: 0, max: 1, action: "noteOffAll" })
]);
function validateMidiMappings(mappings) {
  if (!Array.isArray(mappings)) bad4("INVALID_ARGUMENT", "MIDI mappings must be an array");
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const m of mappings) {
    if (!Number.isInteger(m.cc) || m.cc < 0 || m.cc > 127) bad4("INVALID_ARGUMENT", `MIDI cc must be integer 0..127, got ${String(m.cc)}`);
    if (seen.has(m.cc)) bad4("INVALID_ARGUMENT", `duplicate MIDI CC mapping for CC ${m.cc}`);
    seen.add(m.cc);
    if (!Number.isFinite(m.min) || !Number.isFinite(m.max) || m.max < m.min) bad4("INVALID_ARGUMENT", `MIDI mapping ${m.cc} has invalid range`);
    if (m.curve !== void 0 && !["linear", "exp", "log"].includes(m.curve)) bad4("INVALID_ARGUMENT", `MIDI mapping ${m.cc} invalid curve`);
    if (m.action === void 0 && (typeof m.target !== "string" || m.target.length === 0)) bad4("INVALID_ARGUMENT", `MIDI mapping ${m.cc} requires target or action`);
    out.push(Object.freeze({ ...m }));
  }
  return Object.freeze(out);
}
function mapMidiCcValue(mapping, value7) {
  if (!Number.isFinite(value7)) bad4("INVALID_ARGUMENT", "MIDI value must be finite");
  const v = Math.max(0, Math.min(127, value7));
  if (mapping.threshold !== void 0) return v >= mapping.threshold ? 1 : 0;
  const norm = v / 127;
  const curve = mapping.curve ?? "linear";
  if (curve === "linear") return mapping.min + norm * (mapping.max - mapping.min);
  if (curve === "exp" && mapping.min > 0) return mapping.min * Math.pow(mapping.max / mapping.min, norm);
  if (curve === "log" && mapping.max > 0) return mapping.max * Math.pow(mapping.min / mapping.max, 1 - norm);
  return mapping.min + norm * (mapping.max - mapping.min);
}
function normalizePitchBend(value14) {
  if (!Number.isFinite(value14)) bad4("INVALID_ARGUMENT", "pitch bend must be finite");
  const v = Math.max(0, Math.min(16383, value14));
  return v >= 8192 ? (v - 8192) / 8191 : (v - 8192) / 8192;
}

// src/host/baby-sound-realtime-engine.ts
var SUSPENDED_RELEASE_KINDS = Object.freeze(["resume", "panic"]);
var bad5 = (code, msg) => {
  throw new BabySoundError(code, msg);
};
var isInt4 = (x) => typeof x === "number" && Number.isSafeInteger(x);
var clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
var REALTIME_LIMITS = Object.freeze({
  minSampleRate: 8e3,
  maxSampleRate: 96e3,
  defaultSampleRate: 48e3,
  defaultMaxBlockFrames: 512,
  maxBlockFrames: 4096,
  defaultMaxVoices: 24,
  maxVoices: 64,
  tailReserve: 4,
  maxFramesPerBlock: 4096,
  maxEventsPerMessage: 128
});
var REALTIME_PATCHES = Object.freeze([
  {
    id: "house_synth",
    label: "Three-oscillator house synth",
    instrument: "house_synth",
    family: "synth",
    description: "Three-slot analogue/FM hybrid stereo house synth with per-voice filter and envelope.",
    envelope: { attackMs: 5, decayMs: 240, sustain: 0.78, releaseMs: 180 },
    gain: 0.55,
    pan: 0,
    transposeSemitones: 0,
    brightness: 0.65,
    filter: { cutoffHz: 3200, resonance: 0.25, drive: 0.15, mode: 0 },
    synthSlots: [
      { type: "analog", level: 0.55, pan: -0.2, timbre: 0.55, morph: 0.35, harmonics: 0.4, phaseOffsetRight: 0.08, path: "main" },
      { type: "analog", level: 0.3, pan: 0.35, detuneCents: 7, timbre: 0.4, morph: 0.55, harmonics: 0.6, phaseOffset: 0.25, path: "main" },
      { type: "fm", level: 0.32, pan: 0.15, timbre: 0.45, morph: 0.35, fmRatio: 2, fmIndex: 2.2, fmFeedback: 0.25, phaseOffset: 0.12, path: "both" }
    ]
  },
  {
    id: "analog_synth",
    label: "Analogue-style synth",
    instrument: "analog_synth",
    family: "synth",
    description: "Plaits-inspired PolyBLEP variable-shape analogue pair with detuned auxiliary.",
    envelope: { attackMs: 8, decayMs: 300, sustain: 0.72, releaseMs: 220 },
    gain: 0.58,
    pan: 0,
    transposeSemitones: 0,
    brightness: 0.6,
    filter: { cutoffHz: 2600, resonance: 0.3, drive: 0.2, mode: 0 },
    synthSlots: [
      { type: "analog", level: 0.7, pan: -0.1, timbre: 0.5, morph: 0.4, harmonics: 0.45, path: "main" },
      { type: "analog", level: 0.35, pan: 0.25, detuneCents: 5, timbre: 0.35, morph: 0.6, harmonics: 0.65, phaseOffset: 0.33, path: "main" }
    ]
  },
  {
    id: "fm_synth",
    label: "FM/PM synth",
    instrument: "fm_synth",
    family: "synth",
    description: "Two-operator phase-modulation voice with feedback and sub oscillator.",
    envelope: { attackMs: 4, decayMs: 450, sustain: 0.55, releaseMs: 300 },
    gain: 0.52,
    pan: 0,
    transposeSemitones: 0,
    brightness: 0.7,
    filter: { cutoffHz: 5e3, resonance: 0.15, drive: 0.1, mode: 0 },
    synthSlots: [
      { type: "fm", level: 0.75, pan: 0, timbre: 0.55, morph: 0.45, fmRatio: 2, fmIndex: 3, fmFeedback: 0.2, path: "main" },
      { type: "fm", level: 0.25, pan: 0.3, detuneCents: -1200, timbre: 0.3, morph: 0.3, fmRatio: 1.5, fmIndex: 1.2, path: "main" }
    ]
  },
  {
    id: "wavetable_synth",
    label: "Wavetable synth",
    instrument: "wavetable_synth",
    family: "synth",
    description: "Band-limited mip-mapped built-in generated wavetable with morph and auxiliary.",
    envelope: { attackMs: 10, decayMs: 350, sustain: 0.8, releaseMs: 260 },
    gain: 0.55,
    pan: 0,
    transposeSemitones: 0,
    brightness: 0.7,
    filter: { cutoffHz: 4200, resonance: 0.2, drive: 0.1, mode: 0 },
    synthSlots: [
      { type: "wavetable", wavetable: "saw", level: 0.65, pan: -0.15, timbre: 0.6, morph: 0.5, phaseOffsetRight: 0.1, path: "main" },
      { type: "wavetable", wavetable: "organ", level: 0.35, pan: 0.25, detuneCents: 7, morph: 0.4, phaseOffset: 0.2, path: "main" }
    ]
  },
  {
    id: "noise_synth",
    label: "Noise synth",
    instrument: "noise_synth",
    family: "synth",
    description: "Deterministic seeded white-to-coloured noise slot with filter and breath envelope.",
    envelope: { attackMs: 15, decayMs: 500, sustain: 0.6, releaseMs: 400 },
    gain: 0.42,
    pan: 0,
    transposeSemitones: 0,
    brightness: 0.55,
    filter: { cutoffHz: 1800, resonance: 0.55, drive: 0.1, mode: 2 },
    synthSlots: [
      { type: "noise", level: 0.8, pan: -0.2, morph: 0.4, path: "main" },
      { type: "noise", level: 0.4, pan: 0.2, morph: 0.75, phaseOffset: 0.4, path: "main" }
    ]
  },
  {
    id: "bass_synth",
    label: "Synthesised bass",
    instrument: "bass_synth",
    family: "synth",
    description: "Mono-friendly analogue sub bass with saturated filter and short envelope.",
    envelope: { attackMs: 4, decayMs: 220, sustain: 0.7, releaseMs: 120 },
    gain: 0.72,
    pan: 0,
    transposeSemitones: -12,
    brightness: 0.5,
    filter: { cutoffHz: 900, resonance: 0.35, drive: 0.4, mode: 0 },
    synthSlots: [
      { type: "analog", level: 0.85, pan: 0, timbre: 0.35, morph: 0.25, harmonics: 0.25, path: "main" },
      { type: "wavetable", wavetable: "sine", level: 0.5, pan: 0, detuneCents: -1200, phaseOffset: 0, path: "main" }
    ]
  },
  {
    id: "acoustic_piano",
    label: "Acoustic piano",
    instrument: "acoustic_piano",
    family: "piano",
    description: "Streaming inharmonic additive piano model with hammer transient",
    envelope: { attackMs: 2, decayMs: 1200, sustain: 0.22, releaseMs: 260 },
    gain: 0.72,
    pan: 0,
    transposeSemitones: 0,
    brightness: 0.62,
    filter: { cutoffHz: 16e3, resonance: 0, drive: 0, mode: 0 }
  },
  {
    id: "tine_ep",
    label: "Tine electric piano",
    instrument: "tine_ep",
    family: "ep",
    description: "Streaming FM tine electric piano with bell attack",
    envelope: { attackMs: 3, decayMs: 900, sustain: 0.25, releaseMs: 240 },
    gain: 0.68,
    pan: 0,
    transposeSemitones: 0,
    brightness: 0.62,
    filter: { cutoffHz: 16e3, resonance: 0, drive: 0, mode: 0 }
  },
  {
    id: "reed_ep",
    label: "Reed electric piano",
    instrument: "reed_ep",
    family: "ep",
    description: "Streaming odd-partial reed electric piano with formant emphasis",
    envelope: { attackMs: 4, decayMs: 850, sustain: 0.3, releaseMs: 220 },
    gain: 0.66,
    pan: 0,
    transposeSemitones: 0,
    brightness: 0.55,
    filter: { cutoffHz: 16e3, resonance: 0, drive: 0, mode: 0 }
  },
  {
    id: "organ",
    label: "Drawbar organ",
    instrument: "organ",
    family: "organ",
    description: "Streaming nine-drawbar additive organ with key click and percussion",
    envelope: { attackMs: 3, decayMs: 10, sustain: 1, releaseMs: 60 },
    gain: 0.6,
    pan: 0,
    transposeSemitones: 0,
    brightness: 0.55,
    drawbars: [8, 8, 8, 0, 0, 0, 0, 0, 0],
    filter: { cutoffHz: 16e3, resonance: 0, drive: 0, mode: 0 }
  },
  {
    id: "digital_drums",
    label: "Digital drum kit",
    instrument: "digital_drums",
    family: "drums",
    description: "Streaming deterministic synthetic drum kit (GM-ish note map, hat choke)",
    envelope: { attackMs: 1, decayMs: 200, sustain: 1, releaseMs: 30 },
    gain: 0.76,
    pan: 0,
    transposeSemitones: 0,
    brightness: 0.7,
    filter: { cutoffHz: 16e3, resonance: 0, drive: 0, mode: 0 }
  },
  {
    id: "sampled",
    label: "Sampled instrument",
    instrument: "sampled",
    family: "sampled",
    description: "Streaming sample playback from authorised user-supplied assets",
    envelope: { attackMs: 3, decayMs: 500, sustain: 0.8, releaseMs: 160 },
    gain: 0.72,
    pan: 0,
    transposeSemitones: 0,
    brightness: 0.7,
    sampleAssetId: "keys",
    filter: { cutoffHz: 16e3, resonance: 0, drive: 0, mode: 0 }
  },
  {
    id: "granular_cloud",
    label: "Granular cloud",
    instrument: "granular_cloud",
    family: "granular",
    description: "Synth source routed through the live Clouds-inspired granular processor",
    envelope: { attackMs: 25, decayMs: 500, sustain: 0.8, releaseMs: 600 },
    gain: 0.5,
    pan: 0,
    transposeSemitones: 0,
    brightness: 0.6,
    filter: { cutoffHz: 5e3, resonance: 0.15, drive: 0.05, mode: 0 },
    synthSlots: [
      { type: "wavetable", wavetable: "organ", level: 0.55, pan: -0.1, morph: 0.45, path: "main" },
      { type: "analog", level: 0.25, pan: 0.2, timbre: 0.4, morph: 0.35, harmonics: 0.4, phaseOffset: 0.25, path: "main" }
    ]
  }
]);
var FX_PATCHES = Object.freeze([
  {
    id: "warm_room",
    label: "Warm room",
    description: "Softer tape/reverb, slow chorus, mellow filter.",
    rules: {
      reverb: { mix: 0.35, decay: 0.68, damping: 0.9, preFilter: 0.75 },
      tape: { mix: 0.7, drive: 0.45, soften: 0.6, tone: 0.55 },
      chorus: { mix: 0.35, rateHz: 0.25, depth: 0.7 },
      svf: { freqHz: 1800, resonance: 0.22 }
    }
  },
  {
    id: "bright_clean",
    label: "Bright clean",
    description: "Open filter, light effects, minimal tape.",
    rules: {
      reverb: { mix: 0.18, decay: 0.55, damping: 0.8 },
      tape: { mix: 0.25, drive: 0.25, soften: 0.3, tone: 0.8 },
      chorus: { mix: 0.2, rateHz: 0.35, depth: 0.55 },
      svf: { freqHz: 5200, resonance: 0.12 },
      delay: { feedback: 0.22, mix: 0.16 }
    }
  }
]);
var PATCH_BY_ID = new Map(REALTIME_PATCHES.map((p2) => [p2.id, p2]));
var FX_PATCH_BY_ID = new Map(FX_PATCHES.map((p2) => [p2.id, p2]));
function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}
var DRUM_NOTES = Object.freeze({
  36: "kick",
  38: "snare",
  42: "closed_hat",
  46: "open_hat",
  39: "clap",
  41: "tom_low",
  45: "tom_mid",
  48: "tom_high",
  37: "rim",
  49: "crash",
  51: "ride",
  70: "shaker"
});
var DRUM_BY_NAME = Object.freeze({
  kick: "kick",
  snare: "snare",
  closed_hat: "closed_hat",
  open_hat: "open_hat",
  clap: "clap",
  tom_low: "tom_low",
  tom_mid: "tom_mid",
  tom_high: "tom_high",
  rim: "rim",
  crash: "crash",
  ride: "ride",
  shaker: "shaker"
});
var RealtimeEngineImpl = class {
  sampleRate;
  maxBlockFrames;
  maxVoices;
  patches = REALTIME_PATCHES;
  queue;
  rack;
  granular;
  fxPatchNames = FX_PATCHES.map((p2) => p2.id);
  totalVoices;
  voices;
  banksByPatch;
  livePatches;
  sampleAssets;
  midiMappings;
  activePatchId;
  currentFrame = 0;
  suspended = false;
  muted = false;
  sustainPedal = false;
  masterGain = 1;
  masterGainCurrent = 1;
  masterGainTarget = 1;
  muteGain = 1;
  muteTarget = 1;
  pitchBendNorm = 0;
  pitchBendCurrent = 0;
  pitchBendRange = 2;
  expression = 1;
  expressionCurrent = 1;
  modulation = 0;
  modulationCurrent = 0;
  tuningCents = 0;
  tuningCurrent = 0;
  modPhase = 0;
  // scratch buffers (maxBlockFrames)
  segL;
  segR;
  busL;
  busR;
  oscL;
  oscR;
  sendBufs;
  sendList = [];
  oscBlock;
  chainBlock;
  fxRuntime = [];
  effectList = [];
  activeFxParams;
  activeFxCount = 0;
  controls = [];
  controlByPath = /* @__PURE__ */ new Map();
  granularEnabled = false;
  granularFrozenDefault = false;
  // counts/meters
  noteOnCount = 0;
  noteOffCount = 0;
  stealCount = 0;
  chokeCount = 0;
  panicCount = 0;
  droppedEventCount = 0;
  batchRejectedCount = 0;
  safetyTransitionCount = 0;
  peakL = 0;
  peakR = 0;
  rmsL = 0;
  rmsR = 0;
  clipped = 0;
  lastBlockFrames = 0;
  lastProcessMs = 0;
  constructor(config) {
    if (!config || typeof config !== "object") bad5("INVALID_CONFIG", "realtime engine config required");
    const sr = config.sampleRate;
    if (!Number.isFinite(sr) || sr < REALTIME_LIMITS.minSampleRate || sr > REALTIME_LIMITS.maxSampleRate) bad5("INVALID_SAMPLE_RATE", "sampleRate out of bounds");
    const maxBlock = config.maxBlockFrames ?? REALTIME_LIMITS.defaultMaxBlockFrames;
    if (!isInt4(maxBlock) || maxBlock < 1 || maxBlock > REALTIME_LIMITS.maxBlockFrames) bad5("INVALID_BLOCK_SIZE", "maxBlockFrames out of bounds");
    const maxVoices = config.maxVoices ?? REALTIME_LIMITS.defaultMaxVoices;
    if (!isInt4(maxVoices) || maxVoices < 1 || maxVoices > REALTIME_LIMITS.maxVoices) bad5("INVALID_VOICES", `maxVoices must be integer 1..${REALTIME_LIMITS.maxVoices}`);
    this.sampleRate = sr;
    this.maxBlockFrames = maxBlock;
    this.maxVoices = maxVoices;
    this.totalVoices = maxVoices + REALTIME_LIMITS.tailReserve;
    this.activeFxParams = new Int32Array(1024);
    this.masterCoef = 1 - Math.exp(-1 / (sr * 5e-3));
    this.queue = new RealtimeEventQueue({
      capacity: config.queueCapacity,
      latePolicy: config.latePolicy ?? "drop",
      overflowPolicy: config.overflowPolicy ?? "dropNew",
      safetyReserve: config.safetyReserve,
      maxSources: config.maxSources,
      maxEventsPerQuantum: config.maxEventsPerQuantum
    });
    this.midiMappings = validateMidiMappings(config.midiMappings ?? DEFAULT_MIDI_CC_MAPPINGS);
    this.activePatchId = config.patchId ?? "house_synth";
    if (!PATCH_BY_ID.has(this.activePatchId)) bad5("UNKNOWN_PATCH", `unknown realtime patch '${this.activePatchId}'`);
    const seed = (config.seed ?? 1) >>> 0;
    this.masterGain = config.masterGain !== void 0 ? clamp(config.masterGain, 0, 2) : 1;
    this.masterGainCurrent = this.masterGain;
    this.masterGainTarget = this.masterGain;
    this.pitchBendRange = clamp(config.pitchBendRangeSemitones ?? 2, 0, 24);
    this.segL = new Float32Array(maxBlock);
    this.segR = new Float32Array(maxBlock);
    this.busL = new Float32Array(maxBlock);
    this.busR = new Float32Array(maxBlock);
    this.oscL = new Float32Array(maxBlock);
    this.oscR = new Float32Array(maxBlock);
    this.sampleAssets = /* @__PURE__ */ new Map();
    for (const [id, asset] of Object.entries(config.sampleAssets ?? {})) this.addSampleAsset(id, asset.samples, asset.sampleRate, asset.rootNote ?? 60);
    this.livePatches = /* @__PURE__ */ new Map();
    for (const p2 of REALTIME_PATCHES) {
      const drawbars = p2.drawbars ? [...p2.drawbars] : [8, 8, 8, 0, 0, 0, 0, 0, 0];
      const filt = p2.filter ?? { cutoffHz: Math.min(16e3, sr * 0.45), resonance: 0, drive: 0, mode: 0 };
      this.livePatches.set(p2.id, {
        gain: p2.gain,
        pan: p2.pan,
        tuningCents: 0,
        brightness: p2.brightness ?? 0.6,
        envelope: { ...p2.envelope },
        filterCutoffHz: filt.cutoffHz,
        filterResonance: filt.resonance,
        filterDrive: filt.drive,
        filterMode: filt.mode ?? 0,
        drawbars,
        sampleAssetId: p2.sampleAssetId ?? "keys"
      });
    }
    this.banksByPatch = /* @__PURE__ */ new Map();
    for (const p2 of REALTIME_PATCHES) {
      if (!p2.synthSlots) continue;
      const banks = [];
      for (let i = 0; i < this.totalVoices; i++) {
        const b = createOscillatorBank({ sampleRate: sr, maxBlockFrames: maxBlock, seed: seed + i * 7919, slots: p2.synthSlots });
        b.prepare(sr, maxBlock);
        banks.push(b);
      }
      this.banksByPatch.set(p2.id, banks);
    }
    this.voices = [];
    for (let i = 0; i < this.totalVoices; i++) {
      this.voices.push({
        index: i,
        active: false,
        tailOnly: false,
        heldBySustain: false,
        ignoreNoteOff: false,
        noteKey: 0,
        channel: 0,
        note: 60,
        velocity: 0.8,
        startFrame: 0,
        patchId: "",
        family: "synth",
        instrument: "",
        envStage: 4,
        envLevel: 0,
        envAttackInc: 0,
        envDecayInc: 0,
        envSustain: 0,
        envReleaseStep: 0,
        envReleaseLeft: 0,
        gain: 1,
        pan: 0,
        tuningCents: 0,
        brightness: 0.6,
        transpose: 0,
        velocityCurve: 1,
        filterCutoffHz: 16e3,
        filterResonance: 0,
        filterDrive: 0,
        filterMode: 0,
        filterActive: false,
        fFreq: 0,
        fDamp: 0,
        fDriveCoef: 0,
        fLowL: 0,
        fBandL: 0,
        fLowR: 0,
        fBandR: 0,
        bank: null,
        partialPhase: new Float64Array(16),
        partialAmp: new Float64Array(16),
        partialDecay: new Float64Array(16),
        partialFreq: new Float64Array(16),
        partialInit: false,
        fmCarrierPhase: 0,
        fmModPhase: 0,
        fmSubPhase: 0,
        fmPrev: 0,
        fmBellPhase: 0,
        reedLp: 0,
        drawbars: new Float64Array(9),
        keyClickLp: 0,
        noiseStateL: seed + i * 2654435761 >>> 0 || 1,
        noiseStateR: seed + i * 2246822507 >>> 0 || 1,
        noiseLpL: 0,
        noiseLpR: 0,
        hammerNoiseLp: 0,
        drumName: "kick",
        drumElapsed: 0,
        oneShotFrames: 0,
        elapsedFrames: 0,
        sampleAsset: null,
        samplePos: 0,
        sampleInc: 1,
        sampleLoop: false,
        finished: false,
        advanceEnv: () => 0,
        filterSample: (x) => x
      });
    }
    for (const v of this.voices) {
      v.advanceEnv = () => {
        if (v.envStage === 0) {
          v.envLevel += v.envAttackInc;
          if (v.envLevel >= 1) {
            v.envLevel = 1;
            v.envStage = 1;
          }
        } else if (v.envStage === 1) {
          v.envLevel -= v.envDecayInc;
          if (v.envLevel <= v.envSustain) {
            v.envLevel = v.envSustain;
            v.envStage = 2;
          }
        } else if (v.envStage === 3) {
          v.envLevel -= v.envReleaseStep;
          v.envReleaseLeft--;
          if (v.envReleaseLeft <= 0 || v.envLevel <= 1e-6) {
            v.envLevel = 0;
            v.envStage = 4;
          }
        }
        return v.envLevel;
      };
      v.filterSample = (x, ch) => {
        if (!v.filterActive) return x;
        const freq = v.fFreq;
        const damp = v.fDamp;
        const drive = v.fDriveCoef;
        let low = ch === 0 ? v.fLowL : v.fLowR;
        let band = ch === 0 ? v.fBandL : v.fBandR;
        let notch = x - damp * band;
        low = low + freq * band;
        let high = notch - low;
        band = freq * high + band - drive * band * band * band;
        let out = 0.5 * low;
        notch = x - damp * band;
        low = low + freq * band;
        high = notch - low;
        band = freq * high + band - drive * band * band * band;
        const mode = v.filterMode;
        if (mode === 0) out += 0.5 * low;
        else if (mode === 1) out += 0.5 * high;
        else if (mode === 2) out += 0.5 * band;
        else if (mode === 3) out += 0.5 * notch;
        else out += 0.5 * (low - high);
        if (ch === 0) {
          v.fLowL = low;
          v.fBandL = band;
        } else {
          v.fLowR = low;
          v.fBandR = band;
        }
        return out;
      };
    }
    const fx = config.effects ?? {};
    this.rack = createEffectsRack({
      sampleRate: sr,
      maxBlockFrames: maxBlock,
      inserts: { instrument: fx.inserts ?? [] },
      pre: fx.pre,
      post: fx.post,
      sends: fx.sends,
      parallel: fx.parallel,
      master: fx.master
    });
    this.sendBufs = /* @__PURE__ */ new Map();
    for (const name of this.rack.sends.keys()) {
      const left = new Float32Array(maxBlock);
      const right = new Float32Array(maxBlock);
      this.sendBufs.set(name, { left, right });
      this.sendList.push({ name, block: { left, right, frames: 0 } });
    }
    this.oscBlock = { left: this.oscL, right: this.oscR };
    this.chainBlock = { left: this.oscL, right: this.oscR, frames: 0 };
    const gcfg = config.granular ?? {};
    this.granular = createGranularProcessor({
      sampleRate: sr,
      maxBlockFrames: maxBlock,
      bufferSeconds: gcfg.bufferSeconds ?? 1,
      maxGrains: gcfg.maxGrains ?? 16,
      seed: gcfg.seed ?? seed
    });
    this.granularEnabled = gcfg.enabled ?? false;
    if (gcfg.source) {
      this.granular.loadSource(gcfg.source);
      this.granularFrozenDefault = gcfg.frozen ?? true;
      this.granular.setFrozen(this.granularFrozenDefault);
    }
    for (const k of ["position", "sizeMs", "density", "pitchSemitones", "positionSpread", "stereoSpread", "mix"]) {
      if (gcfg[k] !== void 0) this.granular.setParameter(k, gcfg[k]);
    }
    this.buildControls();
    this.buildEffectRuntime();
    if (config.staleAfterFrames !== void 0) this.defaultStaleAfterFrames = config.staleAfterFrames;
  }
  defaultStaleAfterFrames = 4800;
  masterCoef = 0.01;
  addSampleAsset(id, samples, sampleRate2, rootNote) {
    if (!id) bad5("INVALID_SAMPLE_ASSET", "sample asset id required");
    if (!samples || typeof samples.length !== "number" || samples.length < 1 || samples.length > REALTIME_LIMITS.maxSampleRate * 60) bad5("INVALID_SAMPLE_ASSET", "sample asset must contain 1..sampleRate*60 frames");
    if (!Number.isFinite(sampleRate2) || sampleRate2 < REALTIME_LIMITS.minSampleRate || sampleRate2 > REALTIME_LIMITS.maxSampleRate) bad5("INVALID_SAMPLE_ASSET", "sample asset sampleRate out of bounds");
    if (!Number.isInteger(rootNote) || rootNote < 0 || rootNote > 127) bad5("INVALID_SAMPLE_ASSET", "sample asset rootNote must be integer 0..127");
    const copy = new Float32Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      const x = samples[i];
      if (!Number.isFinite(x)) bad5("INVALID_SAMPLE_ASSET", `sample asset contains non-finite value at ${i}`);
      copy[i] = x;
    }
    const asset = Object.freeze({ id, samples: copy, sampleRate: sampleRate2, rootNote });
    this.sampleAssets.set(id, asset);
    return asset;
  }
  loadSampleAsset(id, samples, sampleRate2, rootNote = 60) {
    const asset = this.addSampleAsset(id, samples, sampleRate2, rootNote);
    const ctrl = this.controlByPath.get("instrument.sampleAsset");
    if (ctrl) {
      const ids = [...this.sampleAssets.keys()];
      if (ids.length === 0) ids.push("keys");
      ctrl.options = Object.freeze(ids);
    }
    return asset;
  }
  enqueueEvent(event) {
    const res = this.queue.enqueue(event);
    if (!res.accepted) this.droppedEventCount++;
    return res;
  }
  enqueueBatch(events) {
    if (!Array.isArray(events)) {
      this.queue.recordBatchRejected(1);
      this.batchRejectedCount++;
      return Object.freeze({ accepted: 0, rejected: 0, total: 0, batchLimited: true });
    }
    if (events.length > REALTIME_EVENT_LIMITS.maxBatchEvents) {
      this.queue.recordBatchRejected(events.length);
      this.batchRejectedCount++;
      return Object.freeze({ accepted: 0, rejected: events.length, total: events.length, batchLimited: true });
    }
    let accepted = 0;
    for (let i = 0; i < events.length; i++) {
      const res = this.queue.enqueue(events[i]);
      if (res.accepted) accepted++;
      else this.droppedEventCount++;
    }
    return Object.freeze({ accepted, rejected: events.length - accepted, total: events.length, batchLimited: false });
  }
  suspend() {
    this.suspended = true;
    this.queue.setSuspended(true);
  }
  resume() {
    this.suspended = false;
    this.queue.setSuspended(false);
  }
  setMuted(muted) {
    this.muted = !!muted;
    this.muteTarget = this.muted ? 0 : 1;
  }
  panic() {
    this.panicCount++;
    this.queue.clearPending();
    this.sustainPedal = false;
    for (const v of this.voices) {
      v.heldBySustain = false;
      if (v.active) {
        v.tailOnly = true;
        this.startRelease(v, 6);
      }
    }
  }
  noteOffAll() {
    for (const v of this.voices) {
      if (v.active && !v.tailOnly) {
        v.heldBySustain = false;
        this.startRelease(v);
      }
    }
  }
  /** Queue safety overflow fallback: bounded fast release of everything. */
  emergencyAllNotesOff() {
    this.safetyTransitionCount++;
    this.sustainPedal = false;
    for (const v of this.voices) {
      v.heldBySustain = false;
      if (v.active && !v.tailOnly) {
        v.tailOnly = true;
        this.startRelease(v, 4);
      }
    }
  }
  applyPatch(patchId) {
    if (!PATCH_BY_ID.has(patchId)) bad5("UNKNOWN_PATCH", `unknown realtime patch '${patchId}'`);
    this.activePatchId = patchId;
  }
  applyFxPatch(name) {
    const def = FX_PATCH_BY_ID.get(name);
    if (!def) bad5("UNKNOWN_FX_PATCH", `unknown fx patch '${name}'`);
    const patchDef = def;
    for (const entry of this.effectList) {
      const rule = patchDef.rules[entry.type];
      if (!rule) continue;
      for (const [param, value] of Object.entries(rule)) {
        const path = param === "mix" ? `${entry.path}.mix` : param === "bypass" ? `${entry.path}.bypass` : `${entry.path}.${param}`;
        const ctrl = this.controlByPath.get(path);
        if (ctrl) {
          try {
            this.setControl(path, value);
          } catch {
          }
        }
      }
    }
  }
  // -------------------------------------------------------------------------
  // Event application
  // -------------------------------------------------------------------------
  applyEvent(slot) {
    switch (slot.kind) {
      case "noteOn": {
        this.noteOnCount++;
        const velNorm = slot.hasValue ? slot.value / 127 : 0.8;
        this.startNote(slot.channel, slot.key, velNorm, slot.tuningCents, slot.id);
        break;
      }
      case "noteOff": {
        this.noteOffCount++;
        this.noteOff(slot.channel, slot.key);
        break;
      }
      case "pitchBend": {
        this.pitchBendNorm = normalizePitchBend(slot.value);
        break;
      }
      case "controlChange": {
        this.applyMidiCc(Math.round(slot.key), slot.value);
        break;
      }
      case "channelPressure": {
        const norm = clamp(slot.value / 127, 0, 1);
        this.expression = 0.5 + 0.5 * norm;
        break;
      }
      case "polyPressure": {
        const norm = clamp(slot.value / 16383, 0, 1);
        this.expression = 0.5 + 0.5 * norm;
        break;
      }
      case "programChange": {
        const idx = Math.round(slot.value);
        if (idx >= 0 && idx < REALTIME_PATCHES.length) this.applyPatch(REALTIME_PATCHES[idx].id);
        break;
      }
      case "parameter": {
        const ctrl = this.controlByPath.get(slot.target);
        if (ctrl && !ctrl.readOnly) {
          try {
            this.applyControlRaw(ctrl, slot.value);
          } catch {
            this.droppedEventCount++;
          }
        } else {
          this.droppedEventCount++;
        }
        break;
      }
      case "patchChange": {
        if (PATCH_BY_ID.has(slot.target)) this.applyPatch(slot.target);
        else if (FX_PATCH_BY_ID.has(slot.target)) this.applyFxPatch(slot.target);
        else this.droppedEventCount++;
        break;
      }
      case "panic":
        this.panic();
        break;
      case "mute":
        this.setMuted(slot.hasValue ? slot.muted : true);
        break;
      case "suspend":
        this.suspend();
        break;
      case "resume":
        this.resume();
        break;
    }
  }
  setSustain(on) {
    if (this.sustainPedal === on) return;
    this.sustainPedal = on;
    if (!on) {
      for (const v of this.voices) {
        if (v.active && v.heldBySustain) {
          v.heldBySustain = false;
          this.startRelease(v);
        }
      }
    }
  }
  applyMidiCc(cc, value7) {
    const mapping = this.midiMappings.find((m) => m.cc === cc);
    if (!mapping) return;
    if (mapping.action === "panic") {
      this.panic();
      return;
    }
    if (mapping.action === "noteOffAll") {
      this.noteOffAll();
      return;
    }
    if (mapping.target === "engine.sustain") {
      this.setSustain(mapMidiCcValue(mapping, value7) >= 0.5);
      return;
    }
    const ctrl = this.controlByPath.get(mapping.target);
    if (ctrl && !ctrl.readOnly) {
      try {
        this.applyControlRaw(ctrl, mapMidiCcValue(mapping, value7));
      } catch {
        this.droppedEventCount++;
      }
    }
  }
  // -------------------------------------------------------------------------
  // Voice allocation
  // -------------------------------------------------------------------------
  refreshFilterCoefs(v) {
    const sr = this.sampleRate;
    const f = clamp(v.filterCutoffHz, 20, sr / 3);
    const freq = 2 * Math.sin(Math.PI * Math.min(0.25, f / (sr * 2)));
    const damp = Math.min(2 * (1 - Math.pow(clamp(v.filterResonance, 0, 1), 0.25)), Math.min(2, 2 / freq - freq * 0.5));
    v.fFreq = freq;
    v.fDamp = damp;
    v.fDriveCoef = clamp(v.filterDrive, 0, 1) * clamp(v.filterResonance, 0, 1);
    v.filterActive = v.filterResonance > 0 || v.filterDrive > 0 || v.filterCutoffHz < sr * 0.45;
  }
  configureVoiceEnvelope(v, attackMs, decayMs, sustain, releaseMs) {
    const sr = this.sampleRate;
    const attackFrames = Math.max(1, Math.round(clamp(attackMs, 0.2, 1e4) * sr / 1e3));
    const decayFrames = Math.max(1, Math.round(clamp(decayMs, 0.5, 2e4) * sr / 1e3));
    const releaseFrames = Math.max(8, Math.round(clamp(releaseMs, 1, 2e4) * sr / 1e3));
    v.envAttackInc = 1 / attackFrames;
    v.envSustain = clamp(sustain, 0, 1);
    v.envDecayInc = (1 - v.envSustain) / decayFrames;
    v.envReleaseStep = 1 / releaseFrames;
  }
  startRelease(v, releaseOverrideMs) {
    if (!v.active || v.envStage === 3 || v.envStage === 4) return;
    const patch = this.livePatches.get(v.patchId);
    const releaseMs = releaseOverrideMs ?? patch.envelope.releaseMs;
    const releaseFrames = Math.max(8, Math.round(clamp(releaseMs, 1, 2e4) * this.sampleRate / 1e3));
    v.envReleaseStep = v.envLevel / releaseFrames;
    v.envReleaseLeft = releaseFrames;
    v.envStage = 3;
  }
  findFreeVoiceSlot() {
    let oldestTail = -1;
    let oldestTailStart = Infinity;
    for (const v of this.voices) {
      if (!v.active) return v.index;
      if (v.tailOnly && v.startFrame < oldestTailStart) {
        oldestTailStart = v.startFrame;
        oldestTail = v.index;
      }
    }
    if (oldestTail >= 0) {
      this.voices[oldestTail].active = false;
      return oldestTail;
    }
    let oldest = 0;
    let oldestStart = Infinity;
    for (const v of this.voices) if (v.startFrame < oldestStart) {
      oldestStart = v.startFrame;
      oldest = v.index;
    }
    return oldest;
  }
  pickStealVictim() {
    let best = null;
    let bestScore = Infinity;
    for (const v of this.voices) {
      if (!v.active || v.tailOnly) continue;
      let score = v.startFrame * 1e6 + v.index;
      if (v.envStage === 3 || v.heldBySustain) score -= 1e15;
      else score -= v.envLevel * 1e12;
      if (score < bestScore) {
        bestScore = score;
        best = v;
      }
    }
    return best;
  }
  activeNonTailCount() {
    let n = 0;
    for (const v of this.voices) if (v.active && !v.tailOnly) n++;
    return n;
  }
  startNote(channel, note, velocityNorm, tuningCents, _id) {
    if (note < 0 || note > 127) {
      this.droppedEventCount++;
      return;
    }
    const patch = PATCH_BY_ID.get(this.activePatchId);
    const live = this.livePatches.get(patch.id);
    const vel = clamp(velocityNorm, 0, 1);
    for (const v2 of this.voices) {
      if (v2.active && !v2.tailOnly && v2.noteKey === (channel << 7 | note)) {
        v2.tailOnly = true;
        this.startRelease(v2, 3);
      }
    }
    if (this.activeNonTailCount() >= this.maxVoices) {
      const victim = this.pickStealVictim();
      if (victim) {
        victim.tailOnly = true;
        this.startRelease(victim, 3);
        this.stealCount++;
      }
    }
    const slotIdx = this.findFreeVoiceSlot();
    const v = this.voices[slotIdx];
    const now = this.currentFrame;
    v.active = true;
    v.tailOnly = false;
    v.heldBySustain = false;
    v.ignoreNoteOff = false;
    v.finished = false;
    v.noteKey = channel << 7 | note;
    v.channel = channel;
    v.note = note;
    v.velocity = vel;
    v.startFrame = now;
    v.patchId = patch.id;
    v.family = patch.family;
    v.instrument = patch.instrument;
    v.gain = live.gain;
    v.pan = live.pan;
    v.tuningCents = clamp(live.tuningCents + tuningCents, -4800, 4800);
    v.brightness = live.brightness;
    v.transpose = patch.transposeSemitones;
    v.velocityCurve = patch.velocityCurve ?? 1;
    v.filterCutoffHz = live.filterCutoffHz;
    v.filterResonance = live.filterResonance;
    v.filterDrive = live.filterDrive;
    v.filterMode = live.filterMode;
    v.fLowL = 0;
    v.fBandL = 0;
    v.fLowR = 0;
    v.fBandR = 0;
    this.refreshFilterCoefs(v);
    v.envStage = 0;
    v.envLevel = 0;
    this.configureVoiceEnvelope(v, live.envelope.attackMs, live.envelope.decayMs, live.envelope.sustain, live.envelope.releaseMs);
    v.partialInit = false;
    v.fmCarrierPhase = 0;
    v.fmModPhase = 0;
    v.fmSubPhase = 0;
    v.fmPrev = 0;
    v.fmBellPhase = 0;
    v.reedLp = 0;
    v.partialPhase.fill(0);
    v.partialAmp.fill(0);
    v.partialDecay.fill(0);
    v.partialFreq.fill(0);
    v.keyClickLp = 0;
    v.noiseLpL = 0;
    v.noiseLpR = 0;
    v.hammerNoiseLp = 0;
    const seed = patch.id.length * 7919 + note * 104729 + slotIdx * 1299709 + this.noteOnCount >>> 0 || 1;
    v.noiseStateL = seed;
    v.noiseStateR = (seed ^ 2246822507) >>> 0 || 1;
    v.elapsedFrames = 0;
    v.drumElapsed = 0;
    v.sampleAsset = null;
    v.samplePos = 0;
    v.sampleInc = 1;
    v.sampleLoop = patch.loopSample === true;
    v.bank = null;
    if (patch.synthSlots) {
      const banks = this.banksByPatch.get(patch.id);
      v.bank = banks[slotIdx];
      v.bank.reset();
    }
    if (patch.family === "piano") this.initPianoVoice(v, vel);
    else if (patch.family === "ep") {
      if (patch.instrument === "tine_ep") this.initTineVoice(v, vel);
      else this.initReedVoice(v, vel);
    } else if (patch.family === "organ") {
      for (let k = 0; k < 9; k++) v.drawbars[k] = live.drawbars[k] ?? 0;
    } else if (patch.family === "drums") {
      const dn = DRUM_NOTES[note] ?? DRUM_BY_NAME[Object.keys(DRUM_NOTES).find((n) => Number(n) === note) ?? ""] ?? (note === 35 ? "kick" : note === 40 ? "snare" : note === 44 ? "closed_hat" : "kick");
      v.drumName = String(dn);
      v.oneShotFrames = Math.round((v.drumName === "crash" ? 1.4 : v.drumName === "ride" ? 1 : v.drumName === "kick" ? 0.45 : v.drumName === "snare" ? 0.32 : v.drumName === "open_hat" ? 0.42 : v.drumName === "closed_hat" ? 0.09 : v.drumName === "clap" ? 0.3 : v.drumName === "rim" ? 0.08 : v.drumName === "shaker" ? 0.2 : 0.4) * this.sampleRate);
      v.ignoreNoteOff = true;
      if (v.drumName === "closed_hat") {
        for (const ov of this.voices) {
          if (ov.active && !ov.tailOnly && ov.family === "drums" && ov.drumName === "open_hat") {
            ov.tailOnly = true;
            this.startRelease(ov, 25);
            this.chokeCount++;
          }
        }
      }
    } else if (patch.family === "sampled") {
      const assetId = live.sampleAssetId;
      const asset = this.sampleAssets.get(assetId) ?? this.sampleAssets.get("keys") ?? this.sampleAssets.get("default") ?? firstValue(this.sampleAssets);
      v.sampleAsset = asset ?? null;
      v.sampleLoop = patch.loopSample === true;
      v.ignoreNoteOff = false;
    }
  }
  initPianoVoice(v, vel) {
    const hz = midiToHz(v.note + v.transpose + v.tuningCents / 100);
    const bright = clamp(v.brightness, 0, 1);
    const B = 35e-5 + 45e-5 * Math.pow(Math.min(1, hz / 1200), 1.5);
    const partials = 12;
    for (let k = 1; k <= partials; k++) {
      const idx = k - 1;
      const stretch = Math.sqrt(1 + B * k * k);
      v.partialFreq[idx] = hz * k * stretch;
      const roll = 1 / Math.pow(k, 1.25 - 0.55 * bright - 0.15 * vel);
      const odd = k % 2 === 0 ? 0.72 : 1;
      v.partialAmp[idx] = roll * odd;
      v.partialDecay[idx] = (0.55 + 0.9 * bright) / Math.pow(k, 0.8) + 0.08 * (220 / Math.max(40, hz));
      v.partialPhase[idx] = 0;
    }
    v.partialInit = true;
  }
  initTineVoice(v, _vel) {
    v.partialInit = true;
    v.fmCarrierPhase = 0;
    v.fmModPhase = 0;
    v.fmSubPhase = 0;
    v.fmBellPhase = 0;
    v.fmPrev = 0;
  }
  initReedVoice(v, vel) {
    const hz = midiToHz(v.note + v.transpose + v.tuningCents / 100);
    const bright = clamp(v.brightness, 0, 1);
    const formantHz = 900 + 2200 * bright;
    const formantQ = 2.5 + 4 * bright;
    const partials = 10;
    for (let k = 1; k <= partials; k++) {
      const idx = k - 1;
      const f = hz * k;
      const a = (k % 2 === 1 ? 1 : 0.38) / Math.pow(k, 1.35 - 0.5 * bright);
      const fd = Math.abs(f - formantHz) / (formantHz / formantQ);
      v.partialFreq[idx] = f;
      v.partialAmp[idx] = a * (1 + 0.9 * Math.exp(-fd * fd));
      v.partialDecay[idx] = 0.45 + k * 0.22;
      v.partialPhase[idx] = 0;
    }
    v.partialInit = true;
    void vel;
  }
  noteOff(channel, note) {
    const key = channel << 7 | note;
    let found = false;
    for (let i = this.voices.length - 1; i >= 0; i--) {
      const v = this.voices[i];
      if (v.active && !v.tailOnly && v.noteKey === key) {
        found = true;
        if (v.ignoreNoteOff) break;
        if (this.sustainPedal) v.heldBySustain = true;
        else this.startRelease(v);
        break;
      }
    }
    void found;
  }
  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------
  renderSegment(segL, segR, frames) {
    segL.fill(0, 0, frames);
    segR.fill(0, 0, frames);
    if (frames <= 0) return;
    const sr = this.sampleRate;
    const smooth = (current, target, ms) => {
      const a = 1 - Math.exp(-(frames / sr) * 1e3 / Math.max(0.1, ms));
      const out = current + (target - current) * a;
      return Math.abs(out - target) < 1e-7 ? target : out;
    };
    this.pitchBendCurrent = smooth(this.pitchBendCurrent, this.pitchBendNorm, 4);
    this.expressionCurrent = smooth(this.expressionCurrent, this.expression, 8);
    this.modulationCurrent = smooth(this.modulationCurrent, this.modulation, 12);
    this.tuningCurrent = smooth(this.tuningCurrent, this.tuningCents, 6);
    const pitchBendSemis = this.pitchBendCurrent * this.pitchBendRange;
    const globalCents = this.tuningCurrent;
    const lfoVibrato = Math.sin(2 * Math.PI * this.modPhase) * 0.25 * this.modulationCurrent;
    const tremolo = 1 - 0.12 * this.modulationCurrent * (0.5 - 0.5 * Math.cos(2 * Math.PI * this.modPhase));
    this.modPhase += frames / sr * 5;
    if (this.modPhase > 1) this.modPhase -= Math.floor(this.modPhase);
    this.smoothEffectParams(frames);
    for (let vi = 0; vi < this.voices.length; vi++) {
      const v = this.voices[vi];
      if (!v.active) continue;
      this.renderVoice(v, segL, segR, frames, pitchBendSemis, globalCents, lfoVibrato, tremolo);
      if (v.finished) {
        v.active = false;
        v.bank = null;
      }
    }
    const patch = PATCH_BY_ID.get(this.activePatchId);
    const granularActive = this.granularEnabled || patch.family === "granular";
    if (granularActive) this.granular.process(segL, segR, frames);
    const chain = this.chainBlock;
    const chainL = chain.left;
    const chainR = chain.right;
    for (let i = 0; i < frames; i++) {
      chainL[i] = segL[i];
      chainR[i] = segR[i];
    }
    chain.frames = frames;
    this.rack.processInsert("instrument", chain);
    this.rack.processPre(chain);
    this.rack.processPost(chain);
    for (let si = 0; si < this.sendList.length; si++) {
      const entry = this.sendList[si];
      entry.block.frames = frames;
      this.rack.processSend(entry.name, chain, entry.block);
      const out = entry.block;
      for (let i = 0; i < frames; i++) {
        chainL[i] = chainL[i] + out.left[i];
        chainR[i] = chainR[i] + out.right[i];
      }
    }
    this.rack.processParallel(chain);
    this.rack.processMaster(chain);
    for (let i = 0; i < frames; i++) {
      segL[i] = chainL[i];
      segR[i] = chainR[i];
    }
  }
  renderVoice(v, segL, segR, frames, pitchBendSemis, globalCents, lfoVibrato, tremolo) {
    const sr = this.sampleRate;
    const cents = v.tuningCents + globalCents + (pitchBendSemis + lfoVibrato) * 100;
    const midi = v.note + v.transpose + cents / 100;
    const hz = midiToHz(midi);
    const velGain = Math.pow(clamp(v.velocity, 0, 1), v.velocityCurve) * (v.family === "organ" || v.family === "drums" ? 1 : 1);
    const gain = v.gain * velGain * this.expressionCurrent * tremolo;
    const pan = clamp(v.pan, -1, 1);
    const panL = Math.cos((pan + 1) * Math.PI / 4) * 1.41421356237;
    const panR = Math.sin((pan + 1) * Math.PI / 4) * 1.41421356237;
    const advanceEnv = v.advanceEnv;
    const filterSample = v.filterSample;
    let activeSamples = frames;
    if (v.oneShotFrames > 0) {
      activeSamples = Math.min(frames, Math.max(0, v.oneShotFrames - v.drumElapsed));
    }
    if (v.bank) {
      const ampScale = gain;
      if (hz <= sr * 0.45) v.bank.renderBlock(hz, this.oscBlock, frames);
      else {
        this.oscL.fill(0, 0, frames);
        this.oscR.fill(0, 0, frames);
      }
      for (let i = 0; i < frames; i++) {
        const env = advanceEnv();
        const g = env * ampScale;
        segL[i] = segL[i] + filterSample(this.oscL[i] * g, 0);
        segR[i] = segR[i] + filterSample(this.oscR[i] * g, 1);
      }
      if (v.envStage === 4) v.finished = true;
      return;
    }
    if (v.family === "piano") {
      const bright = clamp(v.brightness, 0, 1);
      const partials = 12;
      const active = v.partialInit;
      if (!active) {
        v.finished = true;
        return;
      }
      const hammerFrames = Math.round(0.012 * sr);
      let s = 0;
      let noiseLp = v.hammerNoiseLp;
      for (let i = 0; i < frames; i++) {
        v.elapsedFrames++;
        const env = advanceEnv();
        if (v.envStage === 4) {
          v.finished = true;
          break;
        }
        const t = v.elapsedFrames / sr;
        s = 0;
        const hurry = hz / 220;
        for (let k = 0; k < partials; k++) {
          const f = v.partialFreq[k] * (hz / midiToHz(v.note + v.transpose + v.tuningCents / 100));
          if (f > sr * 0.45) continue;
          v.partialPhase[k] = (v.partialPhase[k] + 2 * Math.PI * f / sr) % (2 * Math.PI);
          s += v.partialAmp[k] * Math.exp(-t * v.partialDecay[k]) * Math.sin(v.partialPhase[k]);
        }
        const beat = 0.5 + 0.5 * Math.sin(2 * Math.PI * (0.7 + hz * 9e-4) * t + 0.3);
        s *= 0.75 + 0.25 * beat;
        if (v.elapsedFrames < hammerFrames) {
          v.noiseStateL = xorshift(v.noiseStateL || 1);
          const n = v.noiseStateL / 4294967295 * 2 - 1;
          noiseLp += (n - noiseLp) * (0.5 + 0.4 * bright);
          s += noiseLp * 0.35 * (0.4 + 0.6 * bright) * (1 - v.elapsedFrames / hammerFrames);
        }
        const y = filterSample(s * env * gain * 0.4, 0);
        segL[i] = segL[i] + y * panL;
        segR[i] = segR[i] + y * panR;
        void hurry;
      }
      v.hammerNoiseLp = noiseLp;
      return;
    }
    if (v.family === "ep") {
      if (v.instrument === "tine_ep") {
        const bright2 = clamp(v.brightness, 0, 1);
        const tineRatio = 1 + 0.5 * (0.4 + 0.6 * bright2);
        const modIndex = 1.1 + 2.4 * velGain * (0.4 + 0.6 * bright2);
        const bellHz = hz * (5 + 2 * bright2);
        for (let i = 0; i < frames; i++) {
          v.elapsedFrames++;
          const env = advanceEnv();
          if (v.envStage === 4) {
            v.finished = true;
            break;
          }
          const t = v.elapsedFrames / sr;
          v.fmModPhase = (v.fmModPhase + 2 * Math.PI * hz * tineRatio / sr) % (2 * Math.PI);
          v.fmCarrierPhase = (v.fmCarrierPhase + 2 * Math.PI * hz / sr) % (2 * Math.PI);
          v.fmBellPhase = (v.fmBellPhase + 2 * Math.PI * bellHz / sr) % (2 * Math.PI);
          const mod = Math.sin(v.fmModPhase) * modIndex * Math.exp(-t * 4);
          const carrier = Math.sin(v.fmCarrierPhase + mod);
          const bell = Math.sin(v.fmBellPhase) * (0.5 + 2.2 * velGain * bright2) * Math.exp(-t * 18);
          const y = filterSample((carrier * 0.62 + bell * 0.35) * env * gain * 0.42, 0);
          segL[i] = segL[i] + y * panL;
          segR[i] = segR[i] + y * panR;
        }
        return;
      }
      const partials = 10;
      if (!v.partialInit) {
        v.finished = true;
        return;
      }
      const bright = clamp(v.brightness, 0, 1);
      const ratio = hz / midiToHz(v.note + v.transpose + v.tuningCents / 100);
      for (let i = 0; i < frames; i++) {
        v.elapsedFrames++;
        const env = advanceEnv();
        if (v.envStage === 4) {
          v.finished = true;
          break;
        }
        const t = v.elapsedFrames / sr;
        let s = 0;
        for (let k = 0; k < partials; k++) {
          const f = v.partialFreq[k] * ratio;
          if (f > sr * 0.45) break;
          v.partialPhase[k] = (v.partialPhase[k] + 2 * Math.PI * f / sr) % (2 * Math.PI);
          s += v.partialAmp[k] * Math.exp(-t * v.partialDecay[k]) * Math.sin(v.partialPhase[k]);
        }
        v.reedLp += (s - v.reedLp) * (0.15 + 0.35 * bright);
        const y = filterSample(v.reedLp * env * gain * 0.34, 0);
        segL[i] = segL[i] + y * panL;
        segR[i] = segR[i] + y * panR;
      }
      return;
    }
    if (v.family === "organ") {
      const bars = HARMONICS;
      const clickFrames = Math.round(6e-3 * sr);
      const percHz = hz * 3;
      const level = gain;
      for (let i = 0; i < frames; i++) {
        v.elapsedFrames++;
        const env = advanceEnv();
        if (v.envStage === 4) {
          v.finished = true;
          break;
        }
        const t = v.elapsedFrames / sr;
        let s = 0;
        for (let k = 0; k < 9; k++) {
          const lv = v.drawbars[k] / 8;
          if (lv <= 0) continue;
          const fk = hz * bars[k];
          if (fk > sr * 0.45) continue;
          v.partialPhase[k] = (v.partialPhase[k] + 2 * Math.PI * fk / sr) % (2 * Math.PI);
          s += lv * 0.24 * Math.sin(v.partialPhase[k]);
        }
        s = Math.tanh(s * (0.9 + 0.5 * v.brightness));
        if (v.elapsedFrames < clickFrames) {
          v.noiseStateL = xorshift(v.noiseStateL || 1);
          const n = v.noiseStateL / 4294967295 * 2 - 1;
          v.keyClickLp += (n - v.keyClickLp) * 0.5;
          s += v.keyClickLp * (1 - v.elapsedFrames / clickFrames) * 0.2;
        }
        s += 0.12 * Math.sin(2 * Math.PI * percHz * t) * Math.exp(-t / 0.15);
        const y = filterSample(s * env * level * 0.42, 0);
        segL[i] = segL[i] + y * panL;
        segR[i] = segR[i] + y * panR;
      }
      return;
    }
    if (v.family === "drums") {
      this.renderDrumVoice(v, segL, segR, frames, gain, panL, panR);
      return;
    }
    if (v.family === "sampled") {
      const asset = v.sampleAsset;
      if (!asset) {
        v.finished = true;
        return;
      }
      const pitchRatio = Math.pow(2, (midi - asset.rootNote) / 12) * (asset.sampleRate / sr);
      const rate = pitchRatio;
      const data = asset.samples;
      const maxIdx = data.length - 1;
      let pos = v.samplePos;
      for (let i = 0; i < frames; i++) {
        const env = advanceEnv();
        if (v.envStage === 4) {
          v.finished = true;
          break;
        }
        if (pos >= maxIdx) {
          if (v.sampleLoop) pos = pos % Math.max(1, maxIdx);
          else {
            v.finished = true;
            break;
          }
        }
        const i0 = Math.floor(pos);
        const frac = pos - i0;
        const s = data[i0] * (1 - frac) + data[Math.min(maxIdx, i0 + 1)] * frac;
        pos += rate;
        const y = filterSample(s * env * gain, 0);
        segL[i] = segL[i] + y * panL;
        segR[i] = segR[i] + y * panR;
      }
      v.samplePos = pos;
      return;
    }
    void activeSamples;
  }
  renderDrumVoice(v, segL, segR, frames, gain, panL, panR) {
    const sr = this.sampleRate;
    const drum = v.drumName;
    const durSec = drum === "kick" ? 0.45 : drum === "snare" ? 0.32 : drum === "closed_hat" ? 0.09 : drum === "open_hat" ? 0.42 : drum === "clap" ? 0.3 : drum === "rim" ? 0.07 : drum === "crash" ? 1.6 : drum === "ride" ? 1.2 : drum === "shaker" ? 0.2 : drum === "tom_low" ? 0.45 : drum === "tom_mid" ? 0.36 : drum === "tom_high" ? 0.28 : 0.35;
    const totalFrames = Math.round(durSec * sr);
    const tomHz = drum === "tom_low" ? 90 : drum === "tom_mid" ? 120 : drum === "tom_high" ? 160 : drum === "kick" ? 60 : 100;
    const bright = clamp(v.brightness, 0, 1);
    const lpCoeff = 0.08 + 0.75 * bright;
    const hpCoeff = 0.92 - 0.5 * bright;
    const percFrames = Math.min(frames, Math.max(0, totalFrames - v.drumElapsed));
    const releaseEnv = 1;
    const advanceEnv = v.advanceEnv;
    for (let i = 0; i < percFrames; i++) {
      const t = v.drumElapsed / sr;
      v.drumElapsed++;
      v.elapsedFrames++;
      const env = advanceEnv();
      if (v.envStage === 4) {
        v.finished = true;
        break;
      }
      v.noiseStateL = xorshift(v.noiseStateL || 1);
      const w = v.noiseStateL / 4294967295 * 2 - 1;
      v.noiseLpL += (w - v.noiseLpL) * lpCoeff;
      const lp = v.noiseLpL;
      const hp = hpCoeff * (lp - v.noiseLpR);
      v.noiseLpR = lp;
      let s = 0;
      switch (drum) {
        case "kick": {
          const f = 70 + 120 * Math.exp(-t * 32);
          s = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 9) * 0.95 + lp * Math.exp(-t * 160) * 0.25;
          break;
        }
        case "snare": {
          const body = Math.sin(2 * Math.PI * (185 + 20 * Math.exp(-t * 40)) * t) * Math.exp(-t * 26);
          const wires = (hp * 1.1 + lp * 0.6) * Math.exp(-t * 16);
          s = body * 0.55 + wires * 0.9;
          break;
        }
        case "closed_hat":
        case "open_hat": {
          const decay = drum === "closed_hat" ? 70 : 13;
          s = (hp * 1.15 + lp * 0.25) * Math.exp(-t * decay) * 0.8;
          break;
        }
        case "clap": {
          let e = 0;
          if (t >= 0) e += Math.exp(-t * 55) * 0.6;
          if (t >= 0.011) e += Math.exp(-(t - 0.011) * 55) * 0.6;
          if (t >= 0.023) e += Math.exp(-(t - 0.023) * 55) * 0.6;
          s = (hp * 1 + lp * 0.5) * Math.min(1, e) * 0.85;
          break;
        }
        case "tom_low":
        case "tom_mid":
        case "tom_high": {
          const f = tomHz * (1 + 0.45 * Math.exp(-t * 22));
          s = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 12) * 0.9 + lp * Math.exp(-t * 60) * 0.2;
          break;
        }
        case "rim":
          s = (Math.sin(2 * Math.PI * 1750 * t) * 0.5 + hp * 0.7) * Math.exp(-t * 95);
          break;
        case "crash":
        case "ride":
          s = (hp * 0.85 + lp * 0.35) * Math.exp(-t * (drum === "crash" ? 2.2 : 3)) * 0.75;
          break;
        case "shaker": {
          const e = Math.sin(Math.PI * Math.min(1, t / durSec));
          s = hp * e * e * 0.5;
          break;
        }
      }
      const amp = env * gain * 0.75 * releaseEnv;
      const y = s * amp;
      segL[i] = segL[i] + y * panL;
      segR[i] = segR[i] + y * panR;
    }
    if (v.drumElapsed >= totalFrames) v.finished = true;
  }
  // -------------------------------------------------------------------------
  // Main process
  // -------------------------------------------------------------------------
  process(outLeft, outRight, frames, hostFrame) {
    const t0 = typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : 0;
    if (!(outLeft instanceof Float32Array)) bad5("INVALID_BLOCK", "outLeft must be Float32Array");
    if (outRight !== null && !(outRight instanceof Float32Array)) bad5("INVALID_BLOCK", "outRight must be Float32Array or null");
    if (!isInt4(frames) || frames < 0 || frames > this.maxBlockFrames) bad5("INVALID_BLOCK_SIZE", `frames must be integer in [0, ${this.maxBlockFrames}]`);
    if (outLeft.length < frames || outRight !== null && outRight.length < frames) bad5("INVALID_BLOCK", "output buffer shorter than frames");
    const blockStart = hostFrame !== void 0 ? Math.floor(hostFrame) : this.currentFrame;
    if (frames === 0) {
      this.lastBlockFrames = 0;
      return;
    }
    if (this.queue.consumeSafetyTransition()) this.emergencyAllNotesOff();
    if (this.suspended) {
      this.queue.beginBlock(blockStart, frames, this.defaultStaleAfterFrames, SUSPENDED_RELEASE_KINDS);
      while (this.queue.peekNextOffset(blockStart) !== null) {
        const slot = this.queue.nextDue();
        if (!slot) break;
        this.currentFrame = blockStart;
        this.applyEvent(slot);
      }
      if (this.suspended) {
        outLeft.fill(0, 0, frames);
        if (outRight !== null) outRight.fill(0, 0, frames);
        this.peakL = 0;
        this.peakR = 0;
        this.rmsL = 0;
        this.rmsR = 0;
        this.currentFrame = blockStart + frames;
        this.lastBlockFrames = frames;
        return;
      }
    }
    this.queue.beginBlock(blockStart, frames, this.defaultStaleAfterFrames);
    const busL = this.busL;
    const busR = this.busR;
    busL.fill(0, 0, frames);
    busR.fill(0, 0, frames);
    let pos = 0;
    while (pos < frames) {
      let nextOffset = this.queue.peekNextOffset(blockStart);
      if (nextOffset !== null && nextOffset < pos) nextOffset = pos;
      if (nextOffset === null) nextOffset = frames;
      if (nextOffset > frames) nextOffset = frames;
      const segFrames = nextOffset - pos;
      if (segFrames > 0) {
        this.currentFrame = blockStart + pos;
        this.renderSegment(this.segL, this.segR, segFrames);
        const mc = this.masterCoef;
        for (let i = 0; i < segFrames; i++) {
          this.masterGainCurrent += (this.masterGainTarget - this.masterGainCurrent) * mc;
          this.muteGain += (this.muteTarget - this.muteGain) * mc;
          const g = this.masterGainCurrent * this.muteGain;
          const l = this.segL[i] * g;
          const r = this.segR[i] * g;
          busL[pos + i] = l;
          busR[pos + i] = r;
        }
        pos = nextOffset;
        if (pos >= frames) break;
      }
      this.currentFrame = blockStart + pos;
      let appliedAny = false;
      while (true) {
        const nextEvOff = this.queue.peekNextOffset(blockStart);
        if (nextEvOff === null || nextEvOff > pos) break;
        const slot = this.queue.nextDue();
        if (!slot) break;
        this.applyEvent(slot);
        appliedAny = true;
        if (this.suspended) {
          for (let i = pos; i < frames; i++) {
            busL[i] = 0;
            busR[i] = 0;
          }
          pos = frames;
          break;
        }
      }
      if (this.suspended) break;
      if (!appliedAny && pos < frames) {
        const next = this.queue.peekNextOffset(blockStart);
        if (next === null || next <= pos) {
          const adv = Math.min(frames, pos + 1) - pos;
          if (adv > 0) {
            this.currentFrame = blockStart + pos;
            this.renderSegment(this.segL, this.segR, adv);
            for (let i = 0; i < adv; i++) {
              const g = this.masterGainCurrent * this.muteGain;
              busL[pos + i] = this.segL[i] * g;
              busR[pos + i] = this.segR[i] * g;
            }
            pos += adv;
          }
        }
      }
    }
    let peakL = 0;
    let peakR = 0;
    let sumL = 0;
    let sumR = 0;
    let clipped = 0;
    if (outRight === null) {
      for (let i = 0; i < frames; i++) {
        let x = 0.5 * (busL[i] + busR[i]);
        if (!Number.isFinite(x)) x = 0;
        if (x > 1 || x < -1) clipped++;
        outLeft[i] = x;
        const a = Math.abs(x);
        if (a > peakL) peakL = a;
        sumL += x * x;
      }
      peakR = peakL;
      sumR = sumL;
    } else {
      for (let i = 0; i < frames; i++) {
        let l = busL[i];
        let r = busR[i];
        if (!Number.isFinite(l)) l = 0;
        if (!Number.isFinite(r)) r = 0;
        if (l > 1 || l < -1) clipped++;
        if (r > 1 || r < -1) clipped++;
        outLeft[i] = l;
        outRight[i] = r;
        const al = Math.abs(l);
        const ar = Math.abs(r);
        if (al > peakL) peakL = al;
        if (ar > peakR) peakR = ar;
        sumL += l * l;
        sumR += r * r;
      }
    }
    this.peakL = peakL;
    this.peakR = peakR;
    this.rmsL = Math.sqrt(sumL / frames);
    this.rmsR = Math.sqrt(sumR / frames);
    this.clipped += clipped;
    this.currentFrame = blockStart + frames;
    this.lastBlockFrames = frames;
    if (t0 > 0) this.lastProcessMs = performance.now() - t0;
  }
  queueOffset(slot, blockStart) {
    if (slot.hasOnset) return Math.max(0, Math.min(this.maxBlockFrames, slot.onsetSample - blockStart));
    if (slot.hasOffset) return Math.max(0, Math.min(this.maxBlockFrames, slot.offsetInBlock));
    return 0;
  }
  // -------------------------------------------------------------------------
  // Effects runtime & controls
  // -------------------------------------------------------------------------
  buildEffectRuntime() {
    const register = (path, fx, type) => {
      this.effectList.push({ path, fx, type });
      const desc = EFFECT_DESCRIPTORS.find((d) => d.type === type);
      for (const spec of desc.parameters) {
        const idx = this.fxRuntime.length;
        const rt = {
          fx,
          fxType: type,
          name: spec.name,
          min: spec.min,
          max: spec.max,
          integer: spec.integer === true,
          current: fx.getParameter(spec.name),
          target: fx.getParameter(spec.name),
          active: false,
          descriptorIndex: idx
        };
        this.fxRuntime.push(rt);
        this.addControl({
          path: `${path}.${spec.name}`,
          group: "effects",
          label: `${path} ${spec.label}`,
          kind: spec.integer ? "integer" : "continuous",
          unit: spec.unit,
          min: spec.min,
          max: spec.max,
          step: spec.integer ? 1 : null,
          options: null,
          defaultValue: spec.default,
          readOnly: false,
          smoothingMs: spec.integer ? 0 : 10,
          description: `${desc.label} ${spec.label} (${spec.unit})`,
          getValue: () => rt.target,
          setValue: (value) => this.setEffectParamTarget(rt, Number(value))
        });
      }
      this.addControl({
        path: `${path}.mix`,
        group: "effects",
        label: `${path} dry/wet mix`,
        kind: "continuous",
        unit: "norm",
        min: 0,
        max: 1,
        step: null,
        options: null,
        defaultValue: 1,
        readOnly: false,
        smoothingMs: 5,
        description: `${desc.label} dry/wet mix`,
        getValue: () => fx.mix,
        setValue: (value) => {
          const v = clamp(Number(value), 0, 1);
          fx.setMix(v);
          return fx.mix;
        }
      });
      this.addControl({
        path: `${path}.bypass`,
        group: "effects",
        label: `${path} bypass`,
        kind: "boolean",
        unit: "none",
        min: null,
        max: null,
        step: null,
        options: null,
        defaultValue: false,
        readOnly: false,
        smoothingMs: 5,
        description: `${desc.label} click-free bypass`,
        getValue: () => fx.bypass,
        setValue: (value) => {
          fx.setBypass(value === true || value === 1 || value === "true");
          return fx.bypass;
        }
      });
    };
    const insertChain = this.rack.inserts.get("instrument") ?? [];
    insertChain.forEach((fx, i) => register(`fx.insert.${i}.${fx.type}`, fx, fx.type));
    this.rack.pre.forEach((fx, i) => register(`fx.pre.${i}.${fx.type}`, fx, fx.type));
    this.rack.post.forEach((fx, i) => register(`fx.post.${i}.${fx.type}`, fx, fx.type));
    for (const [name, send] of this.rack.sends) send.chain.forEach((fx, i) => register(`fx.send.${name}.${i}.${fx.type}`, fx, fx.type));
    for (const branch of this.rack.parallel) branch.chain.forEach((fx, i) => register(`fx.parallel.${branch.id}.${i}.${fx.type}`, fx, fx.type));
    this.rack.master.forEach((fx, i) => register(`fx.master.${i}.${fx.type}`, fx, fx.type));
    for (const c of this.controls) this.controlByPath.set(c.path, c);
  }
  setEffectParamTarget(rt, value) {
    if (!Number.isFinite(value)) bad5("INVALID_PARAMETER", `${rt.name} must be finite`);
    let v = clamp(value, rt.min, rt.max);
    if (rt.integer) v = Math.round(v);
    if (rt.integer) {
      rt.current = v;
      rt.target = v;
      rt.fx.setParameter(rt.name, v);
      return v;
    }
    rt.target = v;
    if (!rt.active) {
      if (this.activeFxCount >= this.activeFxParams.length) bad5("CONTROL_LIMIT", "active effect parameter smoothing queue full");
      rt.active = true;
      this.activeFxParams[this.activeFxCount++] = rt.descriptorIndex;
      const idx = this.fxRuntime.indexOf(rt);
      void idx;
    }
    return rt.target;
  }
  smoothEffectParams(frames) {
    if (this.activeFxCount === 0) return;
    const a = 1 - Math.exp(-(frames / this.sampleRate) * 1e3 / 10);
    let write = 0;
    for (let i = 0; i < this.activeFxCount; i++) {
      const idx = this.activeFxParams[i];
      const rt = this.fxRuntime[idx];
      if (!rt.active) continue;
      rt.current += (rt.target - rt.current) * a;
      if (Math.abs(rt.target - rt.current) < 1e-5) {
        rt.current = rt.target;
        rt.active = false;
      }
      rt.fx.setParameter(rt.name, rt.current);
      if (rt.active) this.activeFxParams[write++] = idx;
    }
    this.activeFxCount = write;
  }
  addControl(ctrl) {
    const full = { ...ctrl, isMuted: false };
    this.controls.push(full);
  }
  buildControls() {
    this.controls.length = 0;
    this.controlByPath.clear();
    this.addControl({
      path: "master.gain",
      group: "master",
      label: "Master volume",
      kind: "continuous",
      unit: "linear",
      min: 0,
      max: 2,
      step: null,
      options: null,
      defaultValue: this.masterGain,
      readOnly: false,
      smoothingMs: 8,
      description: "Master output gain (linear, smoothed).",
      getValue: () => this.masterGainTarget,
      setValue: (v) => {
        const x = clamp(Number(v), 0, 2);
        this.masterGain = x;
        this.masterGainTarget = x;
        return x;
      }
    });
    this.addControl({
      path: "master.mute",
      group: "master",
      label: "Master mute",
      kind: "boolean",
      unit: "none",
      min: null,
      max: null,
      step: null,
      options: null,
      defaultValue: false,
      readOnly: false,
      smoothingMs: 5,
      description: "Click-free master mute (voices continue unless panicked).",
      getValue: () => this.muted,
      setValue: (v) => {
        this.setMuted(v === true || v === 1 || v === "true");
        return this.muted;
      }
    });
    this.addControl({
      path: "engine.sustain",
      group: "engine",
      label: "Sustain pedal",
      kind: "boolean",
      unit: "none",
      min: null,
      max: null,
      step: null,
      options: null,
      defaultValue: false,
      readOnly: false,
      smoothingMs: 0,
      description: "MIDI CC64-style damper/sustain pedal state.",
      getValue: () => this.sustainPedal,
      setValue: (v) => {
        this.setSustain(v === true || v === 1 || v === "true");
        return this.sustainPedal;
      }
    });
    this.addControl({
      path: "engine.expression",
      group: "engine",
      label: "Expression",
      kind: "continuous",
      unit: "norm",
      min: 0,
      max: 1,
      step: null,
      options: null,
      defaultValue: 1,
      readOnly: false,
      smoothingMs: 8,
      description: "MIDI CC11-style expression scaling amplitude (smoothed).",
      getValue: () => this.expression,
      setValue: (v) => {
        const x = clamp(Number(v), 0, 1);
        this.expression = x;
        return x;
      }
    });
    this.addControl({
      path: "engine.modulation",
      group: "engine",
      label: "Modulation wheel",
      kind: "continuous",
      unit: "norm",
      min: 0,
      max: 1,
      step: null,
      options: null,
      defaultValue: 0,
      readOnly: false,
      smoothingMs: 12,
      description: "Mod wheel: vibrato depth and tremolo amount.",
      getValue: () => this.modulation,
      setValue: (v) => {
        const x = clamp(Number(v), 0, 1);
        this.modulation = x;
        return x;
      }
    });
    this.addControl({
      path: "engine.pitchBend",
      group: "engine",
      label: "Pitch bend",
      kind: "continuous",
      unit: "norm",
      min: -1,
      max: 1,
      step: null,
      options: null,
      defaultValue: 0,
      readOnly: false,
      smoothingMs: 4,
      description: "Normalised pitch bend [-1,1] scaled by pitch bend range.",
      getValue: () => this.pitchBendNorm,
      setValue: (v) => {
        const x = clamp(Number(v), -1, 1);
        this.pitchBendNorm = x;
        return x;
      }
    });
    this.addControl({
      path: "engine.pitchBendRange",
      group: "engine",
      label: "Pitch bend range",
      kind: "continuous",
      unit: "semitones",
      min: 0,
      max: 24,
      step: null,
      options: null,
      defaultValue: 2,
      readOnly: false,
      smoothingMs: 0,
      description: "Pitch bend range in semitones (default 2).",
      getValue: () => this.pitchBendRange,
      setValue: (v) => {
        this.pitchBendRange = clamp(Number(v), 0, 24);
        return this.pitchBendRange;
      }
    });
    this.addControl({
      path: "engine.tuningCents",
      group: "engine",
      label: "Global tuning",
      kind: "continuous",
      unit: "cents",
      min: -100,
      max: 100,
      step: null,
      options: null,
      defaultValue: 0,
      readOnly: false,
      smoothingMs: 6,
      description: "Global microtonal tuning offset in cents.",
      getValue: () => this.tuningCents,
      setValue: (v) => {
        const x = clamp(Number(v), -100, 100);
        this.tuningCents = x;
        return x;
      }
    });
    this.addControl({
      path: "engine.expressionRaw",
      group: "engine",
      label: "Expression (unsmoothed target)",
      kind: "continuous",
      unit: "norm",
      min: 0,
      max: 1,
      step: null,
      options: null,
      defaultValue: 1,
      readOnly: true,
      smoothingMs: 0,
      description: "Read-only current internal expression value.",
      getValue: () => this.expressionCurrent,
      setValue: (v) => v
    });
    this.addControl({
      path: "instrument.patch",
      group: "instrument",
      label: "Instrument patch",
      kind: "enum",
      unit: "none",
      min: null,
      max: null,
      step: null,
      options: REALTIME_PATCHES.map((p2) => p2.id),
      defaultValue: this.activePatchId,
      readOnly: false,
      smoothingMs: 0,
      description: "Active instrument patch (safe change: new notes use the new patch; active voices release naturally).",
      getValue: () => this.activePatchId,
      setValue: (v) => {
        this.applyPatch(String(v));
        return this.activePatchId;
      }
    });
    this.addControl({
      path: "engine.fxPatch",
      group: "effects",
      label: "Effects patch",
      kind: "enum",
      unit: "none",
      min: null,
      max: null,
      step: null,
      options: FX_PATCHES.map((p2) => p2.id),
      defaultValue: FX_PATCHES[0].id,
      readOnly: false,
      smoothingMs: 10,
      description: "Safe live effects patch change (parameter targets smoothed; processors never restarted).",
      getValue: () => FX_PATCHES[0].id,
      setValue: (v) => {
        this.applyFxPatch(String(v));
        return String(v);
      }
    });
    const activeLive = () => this.livePatches.get(this.activePatchId);
    this.addControl({
      path: "instrument.gain",
      group: "instrument",
      label: "Instrument gain",
      kind: "continuous",
      unit: "linear",
      min: 0,
      max: 1.5,
      step: null,
      options: null,
      defaultValue: 1,
      readOnly: false,
      smoothingMs: 5,
      description: "Patch output gain (live updates active voices and future notes).",
      getValue: () => activeLive().gain,
      setValue: (v) => {
        const x = clamp(Number(v), 0, 1.5);
        this.livePatches.get(this.activePatchId).gain = x;
        this.updateActiveVoices((vv) => {
          vv.gain = x;
        });
        return x;
      }
    });
    this.addControl({
      path: "instrument.pan",
      group: "instrument",
      label: "Instrument pan",
      kind: "continuous",
      unit: "norm",
      min: -1,
      max: 1,
      step: null,
      options: null,
      defaultValue: 0,
      readOnly: false,
      smoothingMs: 5,
      description: "Stereo pan [-1 left .. 1 right].",
      getValue: () => activeLive().pan,
      setValue: (v) => {
        const x = clamp(Number(v), -1, 1);
        this.livePatches.get(this.activePatchId).pan = x;
        this.updateActiveVoices((vv) => {
          vv.pan = x;
        });
        return x;
      }
    });
    this.addControl({
      path: "instrument.tuningCents",
      group: "instrument",
      label: "Instrument tuning",
      kind: "continuous",
      unit: "cents",
      min: -100,
      max: 100,
      step: null,
      options: null,
      defaultValue: 0,
      readOnly: false,
      smoothingMs: 5,
      description: "Per-instrument microtonal tuning offset in cents.",
      getValue: () => activeLive().tuningCents,
      setValue: (v) => {
        const x = clamp(Number(v), -100, 100);
        this.livePatches.get(this.activePatchId).tuningCents = x;
        this.updateActiveVoices((vv) => {
          vv.tuningCents = clamp(x, -4800, 4800);
        });
        return x;
      }
    });
    this.addControl({
      path: "instrument.brightness",
      group: "instrument",
      label: "Brightness",
      kind: "continuous",
      unit: "norm",
      min: 0,
      max: 1,
      step: null,
      options: null,
      defaultValue: 0.6,
      readOnly: false,
      smoothingMs: 8,
      description: "Timbral brightness (piano/EP/organ/drums/oscillator patch).",
      getValue: () => activeLive().brightness,
      setValue: (v) => {
        const x = clamp(Number(v), 0, 1);
        this.livePatches.get(this.activePatchId).brightness = x;
        this.updateActiveVoices((vv) => {
          vv.brightness = x;
        });
        return x;
      }
    });
    this.addControl({
      path: "instrument.attackMs",
      group: "instrument",
      label: "Attack",
      kind: "continuous",
      unit: "ms",
      min: 0.5,
      max: 5e3,
      step: null,
      options: null,
      defaultValue: 5,
      readOnly: false,
      smoothingMs: 0,
      description: "Envelope attack time (new notes; active voices updated).",
      getValue: () => activeLive().envelope.attackMs,
      setValue: (v) => {
        const x = clamp(Number(v), 0.5, 5e3);
        this.livePatches.get(this.activePatchId).envelope.attackMs = x;
        this.updateActiveVoices((vv) => {
          this.configureVoiceEnvelope(vv, x, activeLive().envelope.decayMs, activeLive().envelope.sustain, activeLive().envelope.releaseMs);
        });
        return x;
      }
    });
    this.addControl({
      path: "instrument.decayMs",
      group: "instrument",
      label: "Decay",
      kind: "continuous",
      unit: "ms",
      min: 1,
      max: 8e3,
      step: null,
      options: null,
      defaultValue: 300,
      readOnly: false,
      smoothingMs: 0,
      description: "Envelope decay time (new notes; active voices updated).",
      getValue: () => activeLive().envelope.decayMs,
      setValue: (v) => {
        const x = clamp(Number(v), 1, 8e3);
        this.livePatches.get(this.activePatchId).envelope.decayMs = x;
        this.updateActiveVoices((vv) => {
          this.configureVoiceEnvelope(vv, activeLive().envelope.attackMs, x, activeLive().envelope.sustain, activeLive().envelope.releaseMs);
        });
        return x;
      }
    });
    this.addControl({
      path: "instrument.sustainLevel",
      group: "instrument",
      label: "Sustain level",
      kind: "continuous",
      unit: "norm",
      min: 0,
      max: 1,
      step: null,
      options: null,
      defaultValue: 0.75,
      readOnly: false,
      smoothingMs: 0,
      description: "Envelope sustain level.",
      getValue: () => activeLive().envelope.sustain,
      setValue: (v) => {
        const x = clamp(Number(v), 0, 1);
        this.livePatches.get(this.activePatchId).envelope.sustain = x;
        this.updateActiveVoices((vv) => {
          this.configureVoiceEnvelope(vv, activeLive().envelope.attackMs, activeLive().envelope.decayMs, x, activeLive().envelope.releaseMs);
        });
        return x;
      }
    });
    this.addControl({
      path: "instrument.releaseMs",
      group: "instrument",
      label: "Release",
      kind: "continuous",
      unit: "ms",
      min: 1,
      max: 8e3,
      step: null,
      options: null,
      defaultValue: 180,
      readOnly: false,
      smoothingMs: 0,
      description: "Envelope release time.",
      getValue: () => activeLive().envelope.releaseMs,
      setValue: (v) => {
        const x = clamp(Number(v), 1, 8e3);
        this.livePatches.get(this.activePatchId).envelope.releaseMs = x;
        this.updateActiveVoices((vv) => {
          this.configureVoiceEnvelope(vv, activeLive().envelope.attackMs, activeLive().envelope.decayMs, activeLive().envelope.sustain, x);
        });
        return x;
      }
    });
    this.addControl({
      path: "instrument.filterCutoffHz",
      group: "instrument",
      label: "Filter cutoff",
      kind: "continuous",
      unit: "Hz",
      min: 20,
      max: 2e4,
      step: null,
      options: null,
      defaultValue: 3e3,
      readOnly: false,
      smoothingMs: 10,
      description: "Per-voice state-variable filter cutoff.",
      getValue: () => activeLive().filterCutoffHz,
      setValue: (v) => {
        const x = clamp(Number(v), 20, Math.max(20, this.sampleRate / 3));
        this.livePatches.get(this.activePatchId).filterCutoffHz = x;
        this.updateActiveVoices((vv) => {
          vv.filterCutoffHz = x;
          this.refreshFilterCoefs(vv);
        });
        return x;
      }
    });
    this.addControl({
      path: "instrument.filterResonance",
      group: "instrument",
      label: "Filter resonance",
      kind: "continuous",
      unit: "norm",
      min: 0,
      max: 1,
      step: null,
      options: null,
      defaultValue: 0.2,
      readOnly: false,
      smoothingMs: 10,
      description: "Per-voice SVF resonance.",
      getValue: () => activeLive().filterResonance,
      setValue: (v) => {
        const x = clamp(Number(v), 0, 1);
        this.livePatches.get(this.activePatchId).filterResonance = x;
        this.updateActiveVoices((vv) => {
          vv.filterResonance = x;
          this.refreshFilterCoefs(vv);
        });
        return x;
      }
    });
    this.addControl({
      path: "instrument.filterDrive",
      group: "instrument",
      label: "Filter drive",
      kind: "continuous",
      unit: "norm",
      min: 0,
      max: 1,
      step: null,
      options: null,
      defaultValue: 0.1,
      readOnly: false,
      smoothingMs: 10,
      description: "Per-voice SVF saturation drive.",
      getValue: () => activeLive().filterDrive,
      setValue: (v) => {
        const x = clamp(Number(v), 0, 1);
        this.livePatches.get(this.activePatchId).filterDrive = x;
        this.updateActiveVoices((vv) => {
          vv.filterDrive = x;
          this.refreshFilterCoefs(vv);
        });
        return x;
      }
    });
    this.addControl({
      path: "instrument.filterMode",
      group: "instrument",
      label: "Filter mode",
      kind: "integer",
      unit: "index",
      min: 0,
      max: 4,
      step: 1,
      options: null,
      defaultValue: 0,
      readOnly: false,
      smoothingMs: 0,
      description: "SVF mode: 0 low, 1 high, 2 band, 3 notch, 4 peak.",
      getValue: () => activeLive().filterMode,
      setValue: (v) => {
        const x = Math.round(clamp(Number(v), 0, 4));
        this.livePatches.get(this.activePatchId).filterMode = x;
        this.updateActiveVoices((vv) => {
          vv.filterMode = x;
        });
        return x;
      }
    });
    for (let d = 0; d < 9; d++) {
      this.addControl({
        path: `instrument.drawbar${d}`,
        group: "instrument",
        label: `Organ drawbar ${d}`,
        kind: "continuous",
        unit: "level 0..8",
        min: 0,
        max: 8,
        step: null,
        options: null,
        defaultValue: 8,
        readOnly: false,
        smoothingMs: 0,
        description: `Drawbar ${d} level (organ patches).`,
        getValue: () => activeLive().drawbars[d] ?? 0,
        setValue: (v) => {
          const x = clamp(Number(v), 0, 8);
          this.livePatches.get(this.activePatchId).drawbars[d] = x;
          this.updateActiveVoices((vv) => {
            if (vv.family === "organ") vv.drawbars[d] = x;
          });
          return x;
        }
      });
    }
    const assetIds = [...this.sampleAssets.keys()];
    if (assetIds.length === 0) assetIds.push("keys");
    this.addControl({
      path: "instrument.sampleAsset",
      group: "instrument",
      label: "Sample asset",
      kind: "enum",
      unit: "none",
      min: null,
      max: null,
      step: null,
      options: assetIds,
      defaultValue: "keys",
      readOnly: false,
      smoothingMs: 0,
      description: "Authorised sample asset used by the sampled patch (future notes).",
      getValue: () => activeLive().sampleAssetId,
      setValue: (v) => {
        const id = String(v);
        if (!this.sampleAssets.has(id)) bad5("INVALID_CONTROL", `unknown sample asset '${id}'`);
        this.livePatches.get(this.activePatchId).sampleAssetId = id;
        return id;
      }
    });
    const slotFields = [
      { field: "enabled", kind: "boolean", unit: "none", min: null, max: null, description: "Slot enable" },
      { field: "level", kind: "continuous", unit: "norm", min: 0, max: 1, description: "Slot level" },
      { field: "pan", kind: "continuous", unit: "norm", min: -1, max: 1, description: "Slot stereo pan" },
      { field: "detuneCents", kind: "continuous", unit: "cents", min: -4800, max: 4800, description: "Slot detune" },
      { field: "phaseOffset", kind: "continuous", unit: "cycles", min: 0, max: 1, description: "Left phase offset" },
      { field: "phaseOffsetRight", kind: "continuous", unit: "cycles", min: 0, max: 1, description: "Right phase offset" },
      { field: "timbre", kind: "continuous", unit: "norm", min: 0, max: 1, description: "Slot timbre" },
      { field: "morph", kind: "continuous", unit: "norm", min: 0, max: 1, description: "Slot morph" },
      { field: "harmonics", kind: "continuous", unit: "norm", min: 0, max: 1, description: "Analogue auxiliary detune/harmonics" },
      { field: "fmRatio", kind: "continuous", unit: "ratio", min: 0.25, max: 16, description: "FM modulator ratio" },
      { field: "fmIndex", kind: "continuous", unit: "index", min: 0, max: 12, description: "FM index" },
      { field: "fmFeedback", kind: "continuous", unit: "bipolar", min: -1, max: 1, description: "FM feedback" },
      { field: "path", kind: "enum", unit: "none", min: null, max: null, description: "Main/aux signal path" }
    ];
    for (let s = 0; s < 3; s++) {
      for (const sf of slotFields) {
        this.addControl({
          path: `synth.slot${s}.${sf.field}`,
          group: "instrument.synth",
          label: `Synth slot ${s + 1} ${sf.field}`,
          kind: sf.field === "path" ? "enum" : sf.kind,
          unit: sf.unit,
          min: sf.min,
          max: sf.max,
          step: sf.kind === "boolean" ? null : null,
          options: sf.field === "path" ? ["main", "aux", "both"] : null,
          defaultValue: sf.field === "enabled" ? true : sf.field === "path" ? "main" : 0,
          readOnly: false,
          smoothingMs: 0,
          description: `Slot ${s + 1} ${sf.description} (applies to active synth patch banks).`,
          getValue: () => {
            const banks = this.banksByPatch.get(this.activePatchId);
            if (!banks) return sf.field === "enabled" ? false : sf.field === "path" ? "main" : 0;
            const slot = banks[0].getSlot(s);
            return slot[sf.field] ?? 0;
          },
          setValue: (v) => {
            const banks = this.banksByPatch.get(this.activePatchId);
            if (!banks) return v;
            let value;
            if (sf.kind === "boolean") value = v === true || v === 1 || v === "true";
            else if (sf.field === "path") {
              if (v !== "main" && v !== "aux" && v !== "both") bad5("INVALID_CONTROL", "path must be main, aux or both");
              value = v;
            } else value = Number(v);
            for (const b of banks) b.setSlotField(s, sf.field, value);
            return value;
          }
        });
      }
    }
    this.addControl({
      path: "granular.enabled",
      group: "granular",
      label: "Granular enabled",
      kind: "boolean",
      unit: "none",
      min: null,
      max: null,
      step: null,
      options: null,
      defaultValue: false,
      readOnly: false,
      smoothingMs: 0,
      description: "Enable live granular processing on the instrument bus.",
      getValue: () => this.granularEnabled,
      setValue: (v) => {
        this.granularEnabled = v === true || v === 1 || v === "true";
        return this.granularEnabled;
      }
    });
    this.addControl({
      path: "granular.freeze",
      group: "granular",
      label: "Granular freeze",
      kind: "boolean",
      unit: "none",
      min: null,
      max: null,
      step: null,
      options: null,
      defaultValue: this.granularFrozenDefault,
      readOnly: false,
      smoothingMs: 0,
      description: "Freeze granular capture buffer (no new writes).",
      getValue: () => this.granular.getState().frozen,
      setValue: (v) => {
        this.granular.setFrozen(v === true || v === 1 || v === "true");
        return this.granular.getState().frozen;
      }
    });
    const gParams = [
      { name: "position", unit: "norm", min: 0, max: 1 },
      { name: "sizeMs", unit: "ms", min: 5, max: 500 },
      { name: "density", unit: "grains/s", min: 0.5, max: 100 },
      { name: "pitchSemitones", unit: "semitones", min: -24, max: 24 },
      { name: "positionSpread", unit: "norm", min: 0, max: 1 },
      { name: "stereoSpread", unit: "norm", min: 0, max: 1 },
      { name: "mix", unit: "norm", min: 0, max: 1 }
    ];
    for (const gp of gParams) {
      this.addControl({
        path: `granular.${gp.name}`,
        group: "granular",
        label: `Granular ${gp.name}`,
        kind: "continuous",
        unit: gp.unit,
        min: gp.min,
        max: gp.max,
        step: null,
        options: null,
        defaultValue: this.granular.getParameter(gp.name),
        readOnly: false,
        smoothingMs: 0,
        description: `Granular processor ${gp.name}.`,
        getValue: () => this.granular.getParameter(gp.name),
        setValue: (v) => {
          const x = clamp(Number(v), gp.min, gp.max);
          this.granular.setParameter(gp.name, x);
          return x;
        }
      });
    }
    const ro = (path, label, unit, kind, get, desc) => {
      this.addControl({ path, group: "status", label, kind, unit, min: null, max: null, step: null, options: null, defaultValue: get(), readOnly: true, smoothingMs: 0, description: desc, getValue: get, setValue: (v) => v });
    };
    ro("status.sampleRate", "Device sample rate", "Hz", "integer", () => this.sampleRate, "AudioContext/engine sample rate.");
    ro("status.maxBlockFrames", "Max block frames", "frames", "integer", () => this.maxBlockFrames, "Prepared maximum render quantum.");
    ro("status.activeVoices", "Active voices", "count", "integer", () => this.activeNonTailCount(), "Currently sounding non-tail voices.");
    ro("status.suspended", "Suspended", "boolean", "boolean", () => this.suspended, "Renderer suspend state.");
    ro("status.muted", "Muted", "boolean", "boolean", () => this.muted, "Master mute state.");
    ro("status.activePatch", "Active patch", "enum", "enum", () => this.activePatchId, "Active instrument patch id.");
    for (const c of this.controls) this.controlByPath.set(c.path, c);
  }
  updateActiveVoices(fn) {
    for (const v of this.voices) if (v.active && !v.tailOnly && v.patchId === this.activePatchId) fn(v);
  }
  applyControlRaw(ctrl, value) {
    if (ctrl.readOnly) bad5("READ_ONLY_CONTROL", `${ctrl.path} is read-only`);
    if (ctrl.kind === "boolean") {
      if (typeof value === "boolean") return ctrl.setValue(value);
      if (typeof value === "number" && (value === 0 || value === 1)) return ctrl.setValue(value === 1);
      if (value === "true") return ctrl.setValue(true);
      if (value === "false") return ctrl.setValue(false);
      bad5("INVALID_CONTROL_VALUE", `${ctrl.path} expects boolean`);
    }
    if (ctrl.kind === "enum") {
      if (typeof value !== "string" || ctrl.options && !ctrl.options.includes(value)) bad5("INVALID_CONTROL_VALUE", `${ctrl.path} expects one of ${(ctrl.options ?? []).join(", ")}`);
      return ctrl.setValue(value);
    }
    if (typeof value === "boolean") bad5("INVALID_CONTROL_VALUE", `${ctrl.path} expects a number`);
    const num = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(num)) bad5("INVALID_CONTROL_VALUE", `${ctrl.path} expects a finite number`);
    let v = num;
    if (ctrl.min !== null && v < ctrl.min) v = ctrl.min;
    if (ctrl.max !== null && v > ctrl.max) v = ctrl.max;
    if (ctrl.kind === "integer") v = Math.round(v);
    return ctrl.setValue(v);
  }
  describeControl(path) {
    const c = this.controlByPath.get(path);
    if (!c) bad5("UNKNOWN_CONTROL", `unknown control '${path}'`);
    return Object.freeze({
      path: c.path,
      group: c.group,
      label: c.label,
      kind: c.kind,
      unit: c.unit,
      min: c.min,
      max: c.max,
      step: c.step,
      options: c.options,
      value: c.getValue(),
      defaultValue: c.defaultValue,
      readOnly: c.readOnly,
      access: c.readOnly ? "read" : "readwrite",
      updateRate: c.smoothingMs > 0 && (c.kind === "continuous" || c.kind === "integer") ? "smoothed" : "immediate",
      smoothingMs: c.smoothingMs,
      description: c.description
    });
  }
  listControls() {
    return Object.freeze(this.controls.map((c) => this.describeControl(c.path)));
  }
  getControl(path) {
    const c = this.controlByPath.get(path);
    if (!c) bad5("UNKNOWN_CONTROL", `unknown control '${path}'`);
    return c.getValue();
  }
  setControl(path, value) {
    const c = this.controlByPath.get(path);
    if (!c) bad5("UNKNOWN_CONTROL", `unknown control '${path}'`);
    if (c.readOnly) bad5("READ_ONLY_CONTROL", `${path} is read-only`);
    const before = c.getValue();
    let clamped = false;
    if (c.kind === "continuous" || c.kind === "integer") {
      const n = typeof value === "number" ? value : Number(value);
      if (Number.isFinite(n) && (c.min !== null && n < c.min || c.max !== null && n > c.max || c.kind === "integer" && Math.round(n) !== n)) clamped = true;
    }
    const after = this.applyControlRaw(c, value);
    return Object.freeze({ ok: true, path, before, after, clamped });
  }
  getState() {
    let activeVoices = 0;
    let tailVoices = 0;
    for (const v of this.voices) {
      if (v.active) {
        if (v.tailOnly) tailVoices++;
        else activeVoices++;
      }
    }
    const rackState = this.rack.getState();
    let queueMemory = this.queue.capacity * 160;
    void queueMemory;
    let memoryBytes = this.segL.byteLength + this.segR.byteLength + this.busL.byteLength + this.busR.byteLength + this.oscL.byteLength + this.oscR.byteLength + rackState.memoryBytes + this.granular.getState().memoryBytes + this.totalVoices * 256 + [...this.sendBufs.values()].reduce((a, b) => a + b.left.byteLength + b.right.byteLength, 0) + [...this.sampleAssets.values()].reduce((a, b) => a + b.samples.byteLength, 0);
    return Object.freeze({
      sampleRate: this.sampleRate,
      maxBlockFrames: this.maxBlockFrames,
      maxVoices: this.maxVoices,
      activeVoices,
      tailVoices,
      currentFrame: this.currentFrame,
      activePatchId: this.activePatchId,
      suspended: this.suspended,
      muted: this.muted,
      memoryBytes,
      effectsCount: rackState.effectCount,
      queue: this.queue.stats(),
      meters: Object.freeze({ peakLeft: this.peakL, peakRight: this.peakR, rmsLeft: this.rmsL, rmsRight: this.rmsR, clippedSamples: this.clipped }),
      counts: Object.freeze({ noteOns: this.noteOnCount, noteOffs: this.noteOffCount, steals: this.stealCount, chokes: this.chokeCount, panics: this.panicCount, droppedEvents: this.droppedEventCount, batchRejected: this.batchRejectedCount, safetyTransitions: this.safetyTransitionCount }),
      timing: Object.freeze({ lastBlockFrames: this.lastBlockFrames, lastProcessMs: this.lastProcessMs })
    });
  }
};
var HARMONICS = Object.freeze([0.5, 1.5, 1, 2, 3, 4, 5, 6, 8]);
function xorshift(x) {
  let v = x >>> 0;
  v ^= v << 13;
  v >>>= 0;
  v ^= v >>> 17;
  v ^= v << 5;
  v >>>= 0;
  return v >>> 0 || 1;
}
function firstValue(map) {
  for (const v of map.values()) return v;
  return void 0;
}
function createRealtimeEngine(config) {
  return new RealtimeEngineImpl(config);
}

// src/host/baby-sound-realtime-worklet.ts
var nowMs = () => {
  const g = globalThis;
  if (g.performance && typeof g.performance.now === "function") return g.performance.now();
  return Date.now();
};
var SimonRealtimeProcessor = class extends AudioWorkletProcessor {
  engine;
  telemetryIntervalBlocks;
  blockCount = 0;
  telemetryCounter = 0;
  // timing distribution ring (preallocated, no allocation in process)
  timeRing;
  timeWrite = 0;
  timeCount = 0;
  timeSum = 0;
  timeSumSq = 0;
  timeMax = 0;
  deadlineMisses = 0;
  totalBlocks = 0;
  seenBlocks = 0;
  warmupBlocks = 0;
  warmupMaxMs = 0;
  warmupSumMs = 0;
  warmupDeadlineMisses = 0;
  lastDeadlineMs = 0;
  clockName;
  constructor(options) {
    super();
    const cfg = options?.processorOptions?.config ?? {};
    const engineConfig = { ...cfg, sampleRate };
    this.engine = createRealtimeEngine(engineConfig);
    this.telemetryIntervalBlocks = Math.max(0, Math.floor(options?.processorOptions?.telemetryIntervalBlocks ?? 0));
    this.warmupBlocks = Math.max(0, Math.floor(options?.processorOptions?.warmupBlocks ?? 0));
    this.timeRing = new Float64Array(4096);
    const g = globalThis;
    this.clockName = g.performance && typeof g.performance.now === "function" ? "performance.now" : "Date.now";
    this.port.onmessage = (ev) => {
      try {
        this.handleMessage(ev.data);
      } catch (err) {
        const msg = ev.data;
        if (msg && msg.id !== void 0) {
          this.port.postMessage({ type: "response", id: msg.id, ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      }
    };
  }
  handleMessage(msg) {
    if (!msg || typeof msg !== "object") return;
    switch (msg.type) {
      case "event": {
        const res = msg.event ? this.engine.enqueueEvent(msg.event) : null;
        if (msg.id !== void 0) {
          this.port.postMessage({ type: "response", id: msg.id, ok: !!(res && res.accepted), ...res && !res.accepted ? { error: res.detail ?? res.reason ?? "event rejected" } : { result: res } });
        }
        break;
      }
      case "events": {
        const res = this.engine.enqueueBatch(Array.isArray(msg.events) ? msg.events : []);
        if (msg.id !== void 0) {
          if (res.batchLimited) this.port.postMessage({ type: "response", id: msg.id, ok: false, error: `batch exceeds ${REALTIME_EVENT_LIMITS.maxBatchEvents} events` });
          else this.port.postMessage({ type: "response", id: msg.id, ok: true, result: res });
        }
        break;
      }
      case "control": {
        const res = this.engine.setControl(msg.path, msg.value);
        if (msg.id !== void 0) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: res });
        break;
      }
      case "getControl": {
        const value = this.engine.getControl(msg.path);
        if (msg.id !== void 0) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: value });
        break;
      }
      case "listControls":
        if (msg.id !== void 0) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: this.engine.listControls() });
        break;
      case "describeControl":
        if (msg.id !== void 0) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: this.engine.describeControl(msg.path) });
        break;
      case "state":
        if (msg.id !== void 0) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: this.engine.getState() });
        break;
      case "stats":
        if (msg.id !== void 0) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: this.buildStats() });
        break;
      case "resetStats":
        this.resetTiming();
        if (msg.id !== void 0) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { ok: true } });
        break;
      case "panic":
        this.engine.panic();
        if (msg.id !== void 0) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { ok: true } });
        break;
      case "mute":
        this.engine.setMuted(!!msg.muted);
        if (msg.id !== void 0) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { ok: true, muted: !!msg.muted } });
        break;
      case "patch":
        this.engine.applyPatch(String(msg.patchId));
        if (msg.id !== void 0) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { ok: true, patchId: msg.patchId } });
        break;
      case "fxPatch":
        this.engine.applyFxPatch(String(msg.patchId));
        if (msg.id !== void 0) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { ok: true } });
        break;
      case "suspend":
        this.engine.suspend();
        if (msg.id !== void 0) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { ok: true } });
        break;
      case "resume":
        this.engine.resume();
        if (msg.id !== void 0) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { ok: true } });
        break;
      case "loadSampleAsset": {
        const asset = this.engine.loadSampleAsset(String(msg.sampleId), msg.samples, msg.sampleRate ?? sampleRate, msg.rootNote ?? 60);
        if (msg.id !== void 0) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { ok: true, id: asset.id, frames: asset.samples.length, sampleRate: asset.sampleRate, rootNote: asset.rootNote } });
        break;
      }
      case "ping":
        if (msg.id !== void 0) this.port.postMessage({ type: "response", id: msg.id, ok: true, result: { pong: true, sampleRate, currentFrame } });
        break;
      default:
        if (msg.id !== void 0) this.port.postMessage({ type: "response", id: msg.id, ok: false, error: `unknown message type ${msg.type}` });
    }
  }
  resetTiming() {
    this.timeWrite = 0;
    this.timeCount = 0;
    this.timeSum = 0;
    this.timeSumSq = 0;
    this.timeMax = 0;
    this.deadlineMisses = 0;
    this.totalBlocks = 0;
    this.seenBlocks = 0;
    this.warmupBlocks = 0;
    this.warmupMaxMs = 0;
    this.warmupSumMs = 0;
    this.warmupDeadlineMisses = 0;
    this.timeRing.fill(0);
  }
  buildStats() {
    const n = this.timeCount;
    const values = [];
    for (let i = 0; i < Math.min(n, this.timeRing.length); i++) values.push(this.timeRing[i]);
    let ringSum = 0;
    let ringSumSq = 0;
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      ringSum += v;
      ringSumSq += v * v;
    }
    values.sort((a, b) => a - b);
    const at = (q) => {
      if (values.length === 0) return 0;
      const j = q * (values.length - 1);
      const lo = Math.floor(j);
      const hi = Math.min(values.length - 1, lo + 1);
      return values[lo] + (j - lo) * (values[hi] - values[lo]);
    };
    const retained = values.length;
    const mean = retained > 0 ? ringSum / retained : 0;
    const variance = retained > 1 ? Math.max(0, (ringSumSq - ringSum * ringSum / retained) / (retained - 1)) : 0;
    return {
      contract: "simon.sound.realtime.worklet-stats.v1",
      clock: this.clockName,
      sampleRate,
      renderQuantumFrames: this.lastBlockFrames,
      deadlineMs: this.lastDeadlineMs,
      totalBlocks: this.seenBlocks,
      warmupBlocks: this.warmupBlocks,
      warmupSumMs: this.warmupSumMs,
      warmupMaxMs: this.warmupMaxMs,
      warmupDeadlineMisses: this.warmupDeadlineMisses,
      retainedSamples: this.timeCount,
      sumMs: ringSum,
      meanMs: mean,
      stdDevMs: Math.sqrt(variance),
      minMs: values.length ? values[0] : 0,
      p50Ms: at(0.5),
      p90Ms: at(0.9),
      p95Ms: at(0.95),
      p99Ms: at(0.99),
      maxMs: this.timeMax,
      deadlineMisses: this.deadlineMisses,
      engine: this.engine.getState(),
      queue: this.engine.queue.stats()
    };
  }
  lastBlockFrames = 128;
  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const outL = output[0];
    if (!outL) return true;
    const outR = output.length > 1 ? output[1] : null;
    const frames = outL.length;
    this.lastBlockFrames = frames;
    const deadline = frames / sampleRate * 1e3;
    this.lastDeadlineMs = deadline;
    const t0 = nowMs();
    this.engine.process(outL, outR ?? null, frames, typeof currentFrame === "number" ? currentFrame : void 0);
    const elapsed = Math.max(0, nowMs() - t0);
    this.seenBlocks++;
    if (this.seenBlocks <= this.warmupBlocks) {
      this.warmupSumMs += elapsed;
      if (elapsed > this.warmupMaxMs) this.warmupMaxMs = elapsed;
      if (elapsed > deadline) this.warmupDeadlineMisses++;
    } else {
      this.timeRing[this.timeWrite] = elapsed;
      this.timeWrite = (this.timeWrite + 1) % this.timeRing.length;
      if (this.timeCount < this.timeRing.length) this.timeCount++;
      this.timeSum += elapsed;
      this.timeSumSq += elapsed * elapsed;
      if (elapsed > this.timeMax) this.timeMax = elapsed;
      if (elapsed > deadline) this.deadlineMisses++;
      this.totalBlocks++;
    }
    this.blockCount++;
    if (this.telemetryIntervalBlocks > 0 && ++this.telemetryCounter >= this.telemetryIntervalBlocks) {
      this.telemetryCounter = 0;
      const st = this.engine.getState();
      this.port.postMessage({
        type: "telemetry",
        block: this.blockCount,
        frame: st.currentFrame,
        time: typeof currentTime === "number" ? currentTime : null,
        meters: st.meters,
        activeVoices: st.activeVoices,
        tailVoices: st.tailVoices,
        suspended: st.suspended,
        muted: st.muted,
        activePatchId: st.activePatchId,
        queue: st.queue,
        lastProcessMs: elapsed,
        deadlineMisses: this.deadlineMisses
      });
    }
    return true;
  }
};
registerProcessor("simon-realtime-engine", SimonRealtimeProcessor);
