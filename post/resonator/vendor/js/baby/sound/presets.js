export const BABY_SOUND_LIMITS = Object.freeze({
    maxStepsPerPattern: 64,
    maxTracks: 16,
    maxBars: 64,
    maxEvents: 2048,
    maxSamplerVoices: 8,
    maxSamplerSeconds: 30,
    maxSampleRate: 96_000,
    minSampleRate: 8_000,
    maxRenderSeconds: 30
});
export class BabySoundError extends Error {
    code;
    constructor(code, message){
        super(message), this.code = code;
        this.name = "BabySoundError";
    }
}
function bad(code, msg) {
    throw new BabySoundError(code, msg);
}
export function clamp01(name, v) {
    if (typeof v !== "number" || !Number.isFinite(v)) bad("INVALID_ARGUMENT", `${name} must be finite, got ${String(v)}`);
    return Math.min(1, Math.max(0, v));
}
const expMap = (t, lo, hi)=>lo * Math.pow(hi / lo, t);
const P = (p)=>Object.freeze({
        ...p
    });
export const FACTORY_PRESETS = Object.freeze([
    {
        id: "bass_sub_round",
        category: "bass",
        label: "Sub Round",
        description: "Deep sine sub with soft attack; body adds a fifth partial.",
        params: P({
            wave: {
                kind: "sine"
            },
            subOscGain: 0.7,
            cutoffHz: 320,
            resonance: 0.1,
            attackMs: 8,
            decayMs: 220,
            sustain: 0.8,
            releaseMs: 120,
            lfoRateHz: 0.5,
            lfoAmount: 0,
            fmIndexMod: 0,
            spaceMix: 0,
            gain: 0.55,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.25,
            body: 0.7,
            attack: 0.15,
            decay: 0.5,
            movement: 0.1,
            space: 0
        }
    },
    {
        id: "bass_saw_grit",
        category: "bass",
        label: "Saw Grit",
        description: "Phase-distortion bass with moving cutoff; movement opens FM bite.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.42
            },
            subOscGain: 0.25,
            cutoffHz: 900,
            resonance: 0.35,
            attackMs: 4,
            decayMs: 160,
            sustain: 0.75,
            releaseMs: 90,
            lfoRateHz: 2.5,
            lfoAmount: 0.3,
            fmIndexMod: 0.6,
            spaceMix: 0.05,
            gain: 0.5,
            noiseGain: 0.04
        }),
        semantics: {
            brightness: 0.55,
            body: 0.5,
            attack: 0.08,
            decay: 0.4,
            movement: 0.5,
            space: 0.1
        }
    },
    {
        id: "lead_glass_fm",
        category: "lead",
        label: "Glass FM",
        description: "Chowning-style FM bell lead. Original parameters.",
        params: P({
            wave: {
                kind: "fm",
                index: 2.2,
                ratio: 3
            },
            subOscGain: 0,
            cutoffHz: 6000,
            resonance: 0.05,
            attackMs: 3,
            decayMs: 420,
            sustain: 0.35,
            releaseMs: 200,
            lfoRateHz: 4,
            lfoAmount: 0.15,
            fmIndexMod: 0.8,
            spaceMix: 0.25,
            gain: 0.42,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.8,
            body: 0.3,
            attack: 0.06,
            decay: 0.7,
            movement: 0.4,
            space: 0.4
        }
    },
    {
        id: "lead_square_voice",
        category: "lead",
        label: "Square Voice",
        description: "Hollow phase-distortion lead; body fattens via sub octave.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.5
            },
            subOscGain: 0.4,
            cutoffHz: 2400,
            resonance: 0.2,
            attackMs: 18,
            decayMs: 300,
            sustain: 0.85,
            releaseMs: 160,
            lfoRateHz: 5,
            lfoAmount: 0.2,
            fmIndexMod: 0,
            spaceMix: 0.15,
            gain: 0.44,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.6,
            body: 0.65,
            attack: 0.3,
            decay: 0.6,
            movement: 0.3,
            space: 0.25
        }
    },
    {
        id: "keys_ep_fm",
        category: "keys",
        label: "EP FM Keys",
        description: "FM electric-piano-like keys with fast decay and gentle chorus-space.",
        params: P({
            wave: {
                kind: "fm",
                index: 1.4,
                ratio: 1
            },
            subOscGain: 0.15,
            cutoffHz: 3800,
            resonance: 0.05,
            attackMs: 2,
            decayMs: 900,
            sustain: 0.25,
            releaseMs: 300,
            lfoRateHz: 1.2,
            lfoAmount: 0.1,
            fmIndexMod: 0.3,
            spaceMix: 0.2,
            gain: 0.5,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.7,
            body: 0.4,
            attack: 0.04,
            decay: 0.85,
            movement: 0.2,
            space: 0.35
        }
    },
    {
        id: "keys_pluck_piano",
        category: "keys",
        label: "Pluck Keys",
        description: "Short percussive phase keys; decay control lengthens the tail.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.35
            },
            subOscGain: 0.2,
            cutoffHz: 5200,
            resonance: 0.1,
            attackMs: 2,
            decayMs: 380,
            sustain: 0.1,
            releaseMs: 120,
            lfoRateHz: 0.8,
            lfoAmount: 0.05,
            fmIndexMod: 0,
            spaceMix: 0.1,
            gain: 0.48,
            noiseGain: 0.02
        }),
        semantics: {
            brightness: 0.85,
            body: 0.35,
            attack: 0.04,
            decay: 0.55,
            movement: 0.1,
            space: 0.2
        }
    },
    {
        id: "pad_warm_nowhere",
        category: "pad",
        label: "Warm Nowhere",
        description: "Slow phase pad with long attack and spacious feedback delay.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.45
            },
            subOscGain: 0.3,
            cutoffHz: 1400,
            resonance: 0.15,
            attackMs: 900,
            decayMs: 1200,
            sustain: 0.9,
            releaseMs: 1400,
            lfoRateHz: 0.3,
            lfoAmount: 0.35,
            fmIndexMod: 0,
            spaceMix: 0.45,
            gain: 0.34,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.4,
            body: 0.6,
            attack: 0.9,
            decay: 0.7,
            movement: 0.6,
            space: 0.8
        }
    },
    {
        id: "pluck_string",
        category: "plucked",
        label: "Plucked String",
        description: "Karplus-inspired burst rendered as short FM pluck body (labelled approximation, not a sampled string).",
        params: P({
            wave: {
                kind: "fm",
                index: 0.8,
                ratio: 1
            },
            subOscGain: 0,
            cutoffHz: 4500,
            resonance: 0.2,
            attackMs: 1,
            decayMs: 650,
            sustain: 0.02,
            releaseMs: 80,
            lfoRateHz: 0.5,
            lfoAmount: 0,
            fmIndexMod: 0.2,
            spaceMix: 0.15,
            gain: 0.5,
            noiseGain: 0.12
        }),
        semantics: {
            brightness: 0.75,
            body: 0.45,
            attack: 0.02,
            decay: 0.8,
            movement: 0.15,
            space: 0.3
        }
    },
    {
        id: "drum_kick",
        category: "drums",
        label: "Kick 12",
        description: "Pitch-dropping sine kick with click transient.",
        params: P({
            wave: {
                kind: "sine"
            },
            subOscGain: 0,
            cutoffHz: 3000,
            resonance: 0,
            attackMs: 1,
            decayMs: 180,
            sustain: 0,
            releaseMs: 60,
            lfoRateHz: 1,
            lfoAmount: 0,
            fmIndexMod: 0,
            spaceMix: 0,
            gain: 0.8,
            pitchDropSemis: 24,
            noiseGain: 0.1
        }),
        semantics: {
            brightness: 0.5,
            body: 0.85,
            attack: 0.02,
            decay: 0.45,
            movement: 0,
            space: 0
        }
    },
    {
        id: "drum_snare",
        category: "drums",
        label: "Snare 12",
        description: "Noise snap over a 190 Hz body tone.",
        params: P({
            wave: {
                kind: "sine"
            },
            subOscGain: 0,
            cutoffHz: 6500,
            resonance: 0.05,
            attackMs: 1,
            decayMs: 170,
            sustain: 0,
            releaseMs: 70,
            lfoRateHz: 1,
            lfoAmount: 0,
            fmIndexMod: 0,
            spaceMix: 0.08,
            gain: 0.55,
            noiseGain: 0.85
        }),
        semantics: {
            brightness: 0.8,
            body: 0.4,
            attack: 0.02,
            decay: 0.5,
            movement: 0,
            space: 0.15
        }
    },
    {
        id: "drum_hat",
        category: "drums",
        label: "Hat 12",
        description: "Short highpassed noise tick; decay shortens it.",
        params: P({
            wave: {
                kind: "sine"
            },
            subOscGain: 0,
            cutoffHz: 10000,
            resonance: 0,
            attackMs: 1,
            decayMs: 55,
            sustain: 0,
            releaseMs: 30,
            lfoRateHz: 1,
            lfoAmount: 0,
            fmIndexMod: 0,
            spaceMix: 0.05,
            gain: 0.32,
            noiseGain: 1
        }),
        semantics: {
            brightness: 0.95,
            body: 0.1,
            attack: 0.02,
            decay: 0.15,
            movement: 0,
            space: 0.1
        }
    },
    {
        id: "drum_clap",
        category: "drums",
        label: "Clap 12",
        description: "Three-burst noise clap approximation with resonant body.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.3
            },
            subOscGain: 0,
            cutoffHz: 2800,
            resonance: 0.4,
            attackMs: 2,
            decayMs: 260,
            sustain: 0,
            releaseMs: 120,
            lfoRateHz: 1,
            lfoAmount: 0,
            fmIndexMod: 0,
            spaceMix: 0.2,
            gain: 0.5,
            noiseGain: 0.9
        }),
        semantics: {
            brightness: 0.65,
            body: 0.5,
            attack: 0.05,
            decay: 0.6,
            movement: 0.05,
            space: 0.35
        }
    },
    {
        id: "bass_finger_pluck",
        category: "bass",
        label: "Finger Pluck Bass",
        description: "Short FM pluck bass with woody noise transient.",
        params: P({
            wave: {
                kind: "fm",
                index: 0.9,
                ratio: 1
            },
            subOscGain: 0.3,
            cutoffHz: 1100,
            resonance: 0.15,
            attackMs: 3,
            decayMs: 300,
            sustain: 0.3,
            releaseMs: 110,
            lfoRateHz: 1,
            lfoAmount: 0.05,
            fmIndexMod: 0.2,
            spaceMix: 0.03,
            gain: 0.52,
            noiseGain: 0.08
        }),
        semantics: {
            brightness: 0.5,
            body: 0.6,
            attack: 0.06,
            decay: 0.55,
            movement: 0.15,
            space: 0.05
        }
    },
    {
        id: "bass_reese",
        category: "bass",
        label: "Reese Bass",
        description: "Dark detuned-feel phase bass with heavy sub body.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.3
            },
            subOscGain: 0.55,
            cutoffHz: 620,
            resonance: 0.3,
            attackMs: 12,
            decayMs: 500,
            sustain: 0.9,
            releaseMs: 180,
            lfoRateHz: 0.7,
            lfoAmount: 0.25,
            fmIndexMod: 0,
            spaceMix: 0.02,
            gain: 0.5,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.35,
            body: 0.85,
            attack: 0.2,
            decay: 0.7,
            movement: 0.35,
            space: 0.03
        }
    },
    {
        id: "bass_square_hollow",
        category: "bass",
        label: "Hollow Square Bass",
        description: "Hollow square-family bass; body control adds sub weight.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.5
            },
            subOscGain: 0.2,
            cutoffHz: 780,
            resonance: 0.1,
            attackMs: 6,
            decayMs: 240,
            sustain: 0.7,
            releaseMs: 100,
            lfoRateHz: 1.5,
            lfoAmount: 0.1,
            fmIndexMod: 0,
            spaceMix: 0.02,
            gain: 0.5,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.4,
            body: 0.5,
            attack: 0.12,
            decay: 0.5,
            movement: 0.2,
            space: 0.03
        }
    },
    {
        id: "lead_saw_cry",
        category: "lead",
        label: "Saw Cry",
        description: "Expressive phase lead; movement sweeps the filter.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.38
            },
            subOscGain: 0.1,
            cutoffHz: 3200,
            resonance: 0.45,
            attackMs: 25,
            decayMs: 350,
            sustain: 0.85,
            releaseMs: 200,
            lfoRateHz: 5.5,
            lfoAmount: 0.5,
            fmIndexMod: 0,
            spaceMix: 0.22,
            gain: 0.44,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.65,
            body: 0.4,
            attack: 0.4,
            decay: 0.6,
            movement: 0.7,
            space: 0.35
        }
    },
    {
        id: "lead_bell_fm",
        category: "lead",
        label: "Bell FM Lead",
        description: "Bright inharmonic FM bell with long shimmering tail.",
        params: P({
            wave: {
                kind: "fm",
                index: 3.2,
                ratio: 2
            },
            subOscGain: 0,
            cutoffHz: 9000,
            resonance: 0.05,
            attackMs: 2,
            decayMs: 1100,
            sustain: 0.15,
            releaseMs: 400,
            lfoRateHz: 3,
            lfoAmount: 0.1,
            fmIndexMod: 0.5,
            spaceMix: 0.35,
            gain: 0.42,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.9,
            body: 0.25,
            attack: 0.04,
            decay: 0.95,
            movement: 0.3,
            space: 0.55
        }
    },
    {
        id: "lead_vowel_pd",
        category: "lead",
        label: "Vowel Lead",
        description: "Formant-leaning phase lead; movement animates the vowel.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.62
            },
            subOscGain: 0.15,
            cutoffHz: 2600,
            resonance: 0.6,
            attackMs: 40,
            decayMs: 400,
            sustain: 0.9,
            releaseMs: 220,
            lfoRateHz: 2,
            lfoAmount: 0.65,
            fmIndexMod: 0,
            spaceMix: 0.25,
            gain: 0.44,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.55,
            body: 0.45,
            attack: 0.55,
            decay: 0.65,
            movement: 0.8,
            space: 0.4
        }
    },
    {
        id: "keys_tine_fm",
        category: "keys",
        label: "Tine Keys",
        description: "Short tine-like FM keys with woody decay.",
        params: P({
            wave: {
                kind: "fm",
                index: 2,
                ratio: 1
            },
            subOscGain: 0.1,
            cutoffHz: 4600,
            resonance: 0.08,
            attackMs: 2,
            decayMs: 700,
            sustain: 0.2,
            releaseMs: 250,
            lfoRateHz: 1,
            lfoAmount: 0.08,
            fmIndexMod: 0.25,
            spaceMix: 0.18,
            gain: 0.48,
            noiseGain: 0.03
        }),
        semantics: {
            brightness: 0.75,
            body: 0.4,
            attack: 0.04,
            decay: 0.75,
            movement: 0.18,
            space: 0.3
        }
    },
    {
        id: "keys_organ",
        category: "keys",
        label: "Garage Organ Keys",
        description: "Sustaining phase organ keys; decay control is release length.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.5
            },
            subOscGain: 0.35,
            cutoffHz: 3400,
            resonance: 0.12,
            attackMs: 15,
            decayMs: 200,
            sustain: 0.95,
            releaseMs: 300,
            lfoRateHz: 6,
            lfoAmount: 0.15,
            fmIndexMod: 0,
            spaceMix: 0.12,
            gain: 0.46,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.6,
            body: 0.55,
            attack: 0.25,
            decay: 0.6,
            movement: 0.25,
            space: 0.2
        }
    },
    {
        id: "keys_soft_square",
        category: "keys",
        label: "Soft Square Keys",
        description: "Mellow square-family keys for quiet passages.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.48
            },
            subOscGain: 0.25,
            cutoffHz: 1800,
            resonance: 0.08,
            attackMs: 10,
            decayMs: 650,
            sustain: 0.4,
            releaseMs: 280,
            lfoRateHz: 0.9,
            lfoAmount: 0.06,
            fmIndexMod: 0,
            spaceMix: 0.2,
            gain: 0.46,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.45,
            body: 0.5,
            attack: 0.18,
            decay: 0.8,
            movement: 0.12,
            space: 0.35
        }
    },
    {
        id: "pad_glacier",
        category: "pad",
        label: "Glacier Pad",
        description: "Near-sine glacial pad with very slow breathing movement.",
        params: P({
            wave: {
                kind: "sine"
            },
            subOscGain: 0.2,
            cutoffHz: 1200,
            resonance: 0.05,
            attackMs: 1600,
            decayMs: 1800,
            sustain: 0.9,
            releaseMs: 2200,
            lfoRateHz: 0.15,
            lfoAmount: 0.4,
            fmIndexMod: 0,
            spaceMix: 0.5,
            gain: 0.32,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.35,
            body: 0.55,
            attack: 0.95,
            decay: 0.85,
            movement: 0.5,
            space: 0.85
        }
    },
    {
        id: "pad_choir",
        category: "pad",
        label: "Choir Pad",
        description: "Vocal-leaning phase pad; approximation, not a sampled choir.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.55
            },
            subOscGain: 0.25,
            cutoffHz: 2000,
            resonance: 0.3,
            attackMs: 700,
            decayMs: 1000,
            sustain: 0.92,
            releaseMs: 1100,
            lfoRateHz: 0.4,
            lfoAmount: 0.45,
            fmIndexMod: 0,
            spaceMix: 0.4,
            gain: 0.36,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.5,
            body: 0.6,
            attack: 0.8,
            decay: 0.7,
            movement: 0.6,
            space: 0.7
        }
    },
    {
        id: "pad_analog_sweep",
        category: "pad",
        label: "Analog Sweep Pad",
        description: "Self-moving resonant sweep pad for transitions.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.4
            },
            subOscGain: 0.3,
            cutoffHz: 1500,
            resonance: 0.75,
            attackMs: 500,
            decayMs: 1500,
            sustain: 0.85,
            releaseMs: 900,
            lfoRateHz: 0.25,
            lfoAmount: 0.9,
            fmIndexMod: 0,
            spaceMix: 0.3,
            gain: 0.36,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.5,
            body: 0.55,
            attack: 0.7,
            decay: 0.8,
            movement: 0.95,
            space: 0.5
        }
    },
    {
        id: "pad_dark_sub",
        category: "pad",
        label: "Dark Sub Pad",
        description: "Low FM sub pad for grounding arrangements.",
        params: P({
            wave: {
                kind: "fm",
                index: 0.5,
                ratio: 1
            },
            subOscGain: 0.6,
            cutoffHz: 700,
            resonance: 0.1,
            attackMs: 800,
            decayMs: 1200,
            sustain: 0.95,
            releaseMs: 1600,
            lfoRateHz: 0.2,
            lfoAmount: 0.2,
            fmIndexMod: 0.1,
            spaceMix: 0.25,
            gain: 0.34,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.25,
            body: 0.9,
            attack: 0.85,
            decay: 0.75,
            movement: 0.3,
            space: 0.4
        }
    },
    {
        id: "pluck_koto",
        category: "plucked",
        label: "Koto Pluck",
        description: "Bright short FM pluck; approximation, not a sampled koto.",
        params: P({
            wave: {
                kind: "fm",
                index: 1.6,
                ratio: 1
            },
            subOscGain: 0,
            cutoffHz: 7000,
            resonance: 0.15,
            attackMs: 1,
            decayMs: 500,
            sustain: 0.02,
            releaseMs: 70,
            lfoRateHz: 0.6,
            lfoAmount: 0,
            fmIndexMod: 0.3,
            spaceMix: 0.2,
            gain: 0.5,
            noiseGain: 0.1
        }),
        semantics: {
            brightness: 0.9,
            body: 0.35,
            attack: 0.02,
            decay: 0.7,
            movement: 0.2,
            space: 0.35
        }
    },
    {
        id: "pluck_harp_noise",
        category: "plucked",
        label: "Noisy Harp Pluck",
        description: "Noise-breath pluck with fast singing decay.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.42
            },
            subOscGain: 0,
            cutoffHz: 5600,
            resonance: 0.2,
            attackMs: 1,
            decayMs: 800,
            sustain: 0.03,
            releaseMs: 90,
            lfoRateHz: 0.5,
            lfoAmount: 0,
            fmIndexMod: 0,
            spaceMix: 0.25,
            gain: 0.48,
            noiseGain: 0.3
        }),
        semantics: {
            brightness: 0.8,
            body: 0.4,
            attack: 0.02,
            decay: 0.85,
            movement: 0.1,
            space: 0.4
        }
    },
    {
        id: "pluck_glass",
        category: "plucked",
        label: "Glass Pluck",
        description: "Glass-bell pluck with long FM shimmer.",
        params: P({
            wave: {
                kind: "fm",
                index: 2.4,
                ratio: 3
            },
            subOscGain: 0,
            cutoffHz: 8000,
            resonance: 0.05,
            attackMs: 1,
            decayMs: 1000,
            sustain: 0.05,
            releaseMs: 200,
            lfoRateHz: 0.8,
            lfoAmount: 0.05,
            fmIndexMod: 0.4,
            spaceMix: 0.3,
            gain: 0.46,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.85,
            body: 0.3,
            attack: 0.02,
            decay: 0.9,
            movement: 0.15,
            space: 0.5
        }
    },
    {
        id: "orch_strings",
        category: "orchestral",
        label: "String Pad (approx.)",
        description: "Slow-attack phase string approximation; not a sampled orchestra.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.46
            },
            subOscGain: 0.2,
            cutoffHz: 3000,
            resonance: 0.18,
            attackMs: 300,
            decayMs: 600,
            sustain: 0.92,
            releaseMs: 500,
            lfoRateHz: 0.35,
            lfoAmount: 0.3,
            fmIndexMod: 0,
            spaceMix: 0.3,
            gain: 0.36,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.6,
            body: 0.5,
            attack: 0.6,
            decay: 0.65,
            movement: 0.4,
            space: 0.5
        }
    },
    {
        id: "orch_brass",
        category: "orchestral",
        label: "Brass Pad (approx.)",
        description: "Swelling resonant brass-pad approximation.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.35
            },
            subOscGain: 0.3,
            cutoffHz: 2200,
            resonance: 0.5,
            attackMs: 180,
            decayMs: 500,
            sustain: 0.9,
            releaseMs: 420,
            lfoRateHz: 0.3,
            lfoAmount: 0.35,
            fmIndexMod: 0,
            spaceMix: 0.22,
            gain: 0.38,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.55,
            body: 0.6,
            attack: 0.5,
            decay: 0.6,
            movement: 0.45,
            space: 0.4
        }
    },
    {
        id: "orch_flute",
        category: "orchestral",
        label: "Flute Sine (approx.)",
        description: "Pure sine with breath noise; approximation only.",
        params: P({
            wave: {
                kind: "sine"
            },
            subOscGain: 0,
            cutoffHz: 6000,
            resonance: 0.05,
            attackMs: 120,
            decayMs: 300,
            sustain: 0.9,
            releaseMs: 260,
            lfoRateHz: 4.5,
            lfoAmount: 0.18,
            fmIndexMod: 0,
            spaceMix: 0.28,
            gain: 0.4,
            noiseGain: 0.06
        }),
        semantics: {
            brightness: 0.75,
            body: 0.3,
            attack: 0.4,
            decay: 0.55,
            movement: 0.3,
            space: 0.45
        }
    },
    {
        id: "orch_horn",
        category: "orchestral",
        label: "Horn FM (approx.)",
        description: "Middle-register FM horn approximation with soft attack.",
        params: P({
            wave: {
                kind: "fm",
                index: 1.1,
                ratio: 1
            },
            subOscGain: 0.25,
            cutoffHz: 2500,
            resonance: 0.2,
            attackMs: 220,
            decayMs: 700,
            sustain: 0.9,
            releaseMs: 600,
            lfoRateHz: 0.3,
            lfoAmount: 0.25,
            fmIndexMod: 0.15,
            spaceMix: 0.3,
            gain: 0.37,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.5,
            body: 0.65,
            attack: 0.55,
            decay: 0.7,
            movement: 0.35,
            space: 0.5
        }
    },
    {
        id: "drum_kick_deep",
        category: "drums",
        label: "Deep Kick",
        description: "Deeper, longer pitch-dropping kick.",
        params: P({
            wave: {
                kind: "sine"
            },
            subOscGain: 0,
            cutoffHz: 2200,
            resonance: 0,
            attackMs: 1,
            decayMs: 320,
            sustain: 0,
            releaseMs: 120,
            lfoRateHz: 1,
            lfoAmount: 0,
            fmIndexMod: 0,
            spaceMix: 0,
            gain: 0.82,
            pitchDropSemis: 18,
            noiseGain: 0.06
        }),
        semantics: {
            brightness: 0.4,
            body: 0.95,
            attack: 0.02,
            decay: 0.65,
            movement: 0,
            space: 0
        }
    },
    {
        id: "drum_snare_wire",
        category: "drums",
        label: "Wire Snare",
        description: "Wire-bright noise snare with short body.",
        params: P({
            wave: {
                kind: "sine"
            },
            subOscGain: 0,
            cutoffHz: 8000,
            resonance: 0.08,
            attackMs: 1,
            decayMs: 130,
            sustain: 0,
            releaseMs: 50,
            lfoRateHz: 1,
            lfoAmount: 0,
            fmIndexMod: 0,
            spaceMix: 0.06,
            gain: 0.52,
            noiseGain: 0.95
        }),
        semantics: {
            brightness: 0.85,
            body: 0.3,
            attack: 0.02,
            decay: 0.4,
            movement: 0,
            space: 0.1
        }
    },
    {
        id: "drum_hat_open",
        category: "drums",
        label: "Open Hat",
        description: "Longer open-hat noise decay.",
        params: P({
            wave: {
                kind: "sine"
            },
            subOscGain: 0,
            cutoffHz: 11000,
            resonance: 0,
            attackMs: 1,
            decayMs: 420,
            sustain: 0,
            releaseMs: 100,
            lfoRateHz: 1,
            lfoAmount: 0,
            fmIndexMod: 0,
            spaceMix: 0.08,
            gain: 0.3,
            noiseGain: 1
        }),
        semantics: {
            brightness: 0.95,
            body: 0.08,
            attack: 0.02,
            decay: 0.7,
            movement: 0,
            space: 0.15
        }
    },
    {
        id: "drum_shaker",
        category: "drums",
        label: "Shaker",
        description: "Soft sustained noise shaker texture.",
        params: P({
            wave: {
                kind: "sine"
            },
            subOscGain: 0,
            cutoffHz: 7000,
            resonance: 0,
            attackMs: 30,
            decayMs: 90,
            sustain: 0.5,
            releaseMs: 180,
            lfoRateHz: 7,
            lfoAmount: 0.2,
            fmIndexMod: 0,
            spaceMix: 0.1,
            gain: 0.3,
            noiseGain: 0.9
        }),
        semantics: {
            brightness: 0.8,
            body: 0.12,
            attack: 0.35,
            decay: 0.4,
            movement: 0.4,
            space: 0.2
        }
    },
    {
        id: "drum_tom_low",
        category: "drums",
        label: "Low Tom",
        description: "Pitch-dropping low tom body.",
        params: P({
            wave: {
                kind: "sine"
            },
            subOscGain: 0,
            cutoffHz: 1800,
            resonance: 0.1,
            attackMs: 2,
            decayMs: 380,
            sustain: 0,
            releaseMs: 140,
            lfoRateHz: 1,
            lfoAmount: 0,
            fmIndexMod: 0,
            spaceMix: 0.05,
            gain: 0.6,
            pitchDropSemis: 12,
            noiseGain: 0.05
        }),
        semantics: {
            brightness: 0.45,
            body: 0.8,
            attack: 0.04,
            decay: 0.75,
            movement: 0,
            space: 0.08
        }
    },
    {
        id: "drum_tom_high",
        category: "drums",
        label: "High Tom",
        description: "Higher, shorter pitch-dropping tom.",
        params: P({
            wave: {
                kind: "sine"
            },
            subOscGain: 0,
            cutoffHz: 3000,
            resonance: 0.1,
            attackMs: 2,
            decayMs: 220,
            sustain: 0,
            releaseMs: 90,
            lfoRateHz: 1,
            lfoAmount: 0,
            fmIndexMod: 0,
            spaceMix: 0.05,
            gain: 0.55,
            pitchDropSemis: 14,
            noiseGain: 0.05
        }),
        semantics: {
            brightness: 0.6,
            body: 0.6,
            attack: 0.04,
            decay: 0.55,
            movement: 0,
            space: 0.08
        }
    },
    {
        id: "drum_rim",
        category: "drums",
        label: "Rim Click",
        description: "Short resonant rim click.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.5
            },
            subOscGain: 0,
            cutoffHz: 4200,
            resonance: 0.7,
            attackMs: 1,
            decayMs: 70,
            sustain: 0,
            releaseMs: 40,
            lfoRateHz: 1,
            lfoAmount: 0,
            fmIndexMod: 0,
            spaceMix: 0.03,
            gain: 0.45,
            noiseGain: 0.15
        }),
        semantics: {
            brightness: 0.7,
            body: 0.25,
            attack: 0.02,
            decay: 0.2,
            movement: 0,
            space: 0.05
        }
    },
    {
        id: "drum_crash",
        category: "drums",
        label: "Crash Wash",
        description: "Long noise crash wash; give it a long gate.",
        params: P({
            wave: {
                kind: "sine"
            },
            subOscGain: 0,
            cutoffHz: 9000,
            resonance: 0.05,
            attackMs: 3,
            decayMs: 1600,
            sustain: 0,
            releaseMs: 400,
            lfoRateHz: 1,
            lfoAmount: 0,
            fmIndexMod: 0,
            spaceMix: 0.3,
            gain: 0.34,
            noiseGain: 1
        }),
        semantics: {
            brightness: 0.9,
            body: 0.2,
            attack: 0.06,
            decay: 0.95,
            movement: 0,
            space: 0.5
        }
    },
    {
        id: "fx_echo_wash",
        category: "effects",
        label: "Echo Wash",
        description: "Slow sine wash feeding the feedback-delay space send.",
        params: P({
            wave: {
                kind: "sine"
            },
            subOscGain: 0.2,
            cutoffHz: 2600,
            resonance: 0.1,
            attackMs: 250,
            decayMs: 900,
            sustain: 0.6,
            releaseMs: 1200,
            lfoRateHz: 0.4,
            lfoAmount: 0.3,
            fmIndexMod: 0,
            spaceMix: 0.95,
            gain: 0.3,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.6,
            body: 0.4,
            attack: 0.6,
            decay: 0.85,
            movement: 0.4,
            space: 0.98
        }
    },
    {
        id: "fx_shimmer",
        category: "effects",
        label: "Shimmer Noise",
        description: "High noise shimmer over a quiet FM carrier.",
        params: P({
            wave: {
                kind: "fm",
                index: 0.6,
                ratio: 2
            },
            subOscGain: 0,
            cutoffHz: 12000,
            resonance: 0.05,
            attackMs: 60,
            decayMs: 1100,
            sustain: 0.45,
            releaseMs: 900,
            lfoRateHz: 1.8,
            lfoAmount: 0.4,
            fmIndexMod: 0.3,
            spaceMix: 0.5,
            gain: 0.26,
            noiseGain: 0.7
        }),
        semantics: {
            brightness: 0.95,
            body: 0.1,
            attack: 0.3,
            decay: 0.9,
            movement: 0.5,
            space: 0.8
        }
    },
    {
        id: "fx_vinyl",
        category: "effects",
        label: "Vinyl Surface",
        description: "Dark crackle texture voice for lo-fi passages.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.3
            },
            subOscGain: 0,
            cutoffHz: 2400,
            resonance: 0.1,
            attackMs: 20,
            decayMs: 600,
            sustain: 0.7,
            releaseMs: 300,
            lfoRateHz: 2.2,
            lfoAmount: 0.35,
            fmIndexMod: 0,
            spaceMix: 0.12,
            gain: 0.3,
            noiseGain: 0.8
        }),
        semantics: {
            brightness: 0.4,
            body: 0.35,
            attack: 0.25,
            decay: 0.7,
            movement: 0.5,
            space: 0.2
        }
    },
    {
        id: "fx_resonant_sweep",
        category: "effects",
        label: "Resonant Sweep",
        description: "High-resonance sweep; movement drives the sweep depth.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.44
            },
            subOscGain: 0.1,
            cutoffHz: 1800,
            resonance: 0.92,
            attackMs: 100,
            decayMs: 1300,
            sustain: 0.55,
            releaseMs: 700,
            lfoRateHz: 0.6,
            lfoAmount: 0.95,
            fmIndexMod: 0,
            spaceMix: 0.35,
            gain: 0.34,
            noiseGain: 0.05
        }),
        semantics: {
            brightness: 0.5,
            body: 0.3,
            attack: 0.4,
            decay: 0.9,
            movement: 0.95,
            space: 0.55
        }
    },
    {
        id: "exp_bright_fm",
        category: "experimental",
        label: "Bright FM Edge",
        description: "High-index FM edge tone; definitionally abrasive.",
        params: P({
            wave: {
                kind: "fm",
                index: 9,
                ratio: 3
            },
            subOscGain: 0,
            cutoffHz: 14000,
            resonance: 0.05,
            attackMs: 2,
            decayMs: 500,
            sustain: 0.3,
            releaseMs: 200,
            lfoRateHz: 3.5,
            lfoAmount: 0.2,
            fmIndexMod: 1.5,
            spaceMix: 0.2,
            gain: 0.36,
            noiseGain: 0
        }),
        semantics: {
            brightness: 1,
            body: 0.2,
            attack: 0.04,
            decay: 0.65,
            movement: 0.6,
            space: 0.3
        }
    },
    {
        id: "exp_sub_depth",
        category: "experimental",
        label: "Sub Depth",
        description: "Sub-oscillator-dominant depth tone.",
        params: P({
            wave: {
                kind: "sine"
            },
            subOscGain: 1,
            cutoffHz: 500,
            resonance: 0.05,
            attackMs: 90,
            decayMs: 900,
            sustain: 0.95,
            releaseMs: 800,
            lfoRateHz: 0.25,
            lfoAmount: 0.1,
            fmIndexMod: 0,
            spaceMix: 0.15,
            gain: 0.4,
            noiseGain: 0
        }),
        semantics: {
            brightness: 0.18,
            body: 1,
            attack: 0.45,
            decay: 0.85,
            movement: 0.2,
            space: 0.25
        }
    },
    {
        id: "exp_cloud",
        category: "experimental",
        label: "Cloud Texture",
        description: "Slow granular-feel noise/FM cloud texture.",
        params: P({
            wave: {
                kind: "fm",
                index: 0.7,
                ratio: 1
            },
            subOscGain: 0.1,
            cutoffHz: 3800,
            resonance: 0.15,
            attackMs: 700,
            decayMs: 1400,
            sustain: 0.85,
            releaseMs: 1500,
            lfoRateHz: 0.9,
            lfoAmount: 0.7,
            fmIndexMod: 0.6,
            spaceMix: 0.6,
            gain: 0.3,
            noiseGain: 0.55
        }),
        semantics: {
            brightness: 0.65,
            body: 0.35,
            attack: 0.8,
            decay: 0.9,
            movement: 0.85,
            space: 0.9
        }
    },
    {
        id: "exp_mirror_pd",
        category: "experimental",
        label: "Mirror PD",
        description: "Inverted-break phase tone for hollow metallic colours.",
        params: P({
            wave: {
                kind: "pd",
                break: 0.78
            },
            subOscGain: 0.15,
            cutoffHz: 4200,
            resonance: 0.35,
            attackMs: 30,
            decayMs: 700,
            sustain: 0.6,
            releaseMs: 500,
            lfoRateHz: 1.6,
            lfoAmount: 0.55,
            fmIndexMod: 0,
            spaceMix: 0.35,
            gain: 0.38,
            noiseGain: 0.02
        }),
        semantics: {
            brightness: 0.7,
            body: 0.4,
            attack: 0.3,
            decay: 0.75,
            movement: 0.65,
            space: 0.55
        }
    }
]);
export const FACTORY_PRESET_IDS = Object.freeze(FACTORY_PRESETS.map((p)=>p.id));
export function getFactoryPreset(id) {
    const p = FACTORY_PRESETS.find((x)=>x.id === id);
    if (!p) bad("UNKNOWN_PRESET", `Unknown factory preset '${id}'. Known: ${FACTORY_PRESET_IDS.join(", ")}`);
    return p;
}
export function resolvePresetParams(preset, semantics = {}, exact = {}, modulation = {}) {
    const s = {
        brightness: clamp01("brightness", modulation.brightness !== undefined ? (semantics.brightness ?? preset.semantics.brightness) + modulation.brightness : semantics.brightness ?? preset.semantics.brightness),
        body: clamp01("body", modulation.body !== undefined ? (semantics.body ?? preset.semantics.body) + modulation.body : semantics.body ?? preset.semantics.body),
        attack: clamp01("attack", modulation.attack !== undefined ? (semantics.attack ?? preset.semantics.attack) + modulation.attack : semantics.attack ?? preset.semantics.attack),
        decay: clamp01("decay", modulation.decay !== undefined ? (semantics.decay ?? preset.semantics.decay) + modulation.decay : semantics.decay ?? preset.semantics.decay),
        movement: clamp01("movement", modulation.movement !== undefined ? (semantics.movement ?? preset.semantics.movement) + modulation.movement : semantics.movement ?? preset.semantics.movement),
        space: clamp01("space", modulation.space !== undefined ? (semantics.space ?? preset.semantics.space) + modulation.space : semantics.space ?? preset.semantics.space)
    };
    const base = preset.params;
    const resolved = {
        wave: exact.wave ?? base.wave,
        subOscGain: exact.subOscGain ?? Math.min(1, base.subOscGain + (s.body - preset.semantics.body) * 0.5),
        cutoffHz: exact.cutoffHz ?? expMap(s.brightness, 120, 14000),
        resonance: exact.resonance ?? Math.min(0.95, Math.max(0, base.resonance + (s.brightness - 0.5) * 0.2)),
        attackMs: exact.attackMs ?? expMap(s.attack, 1, 2000),
        decayMs: exact.decayMs ?? expMap(s.decay, 30, 4000),
        sustain: exact.sustain ?? base.sustain,
        releaseMs: exact.releaseMs ?? expMap(s.decay, 40, 2500),
        lfoRateHz: exact.lfoRateHz ?? 0.2 + s.movement * 8,
        lfoAmount: exact.lfoAmount ?? s.movement * 0.6,
        fmIndexMod: exact.fmIndexMod ?? base.fmIndexMod * (0.4 + s.movement * 1.6),
        spaceMix: exact.spaceMix ?? s.space * 0.6,
        gain: exact.gain ?? base.gain,
        pitchDropSemis: exact.pitchDropSemis ?? base.pitchDropSemis,
        noiseGain: exact.noiseGain ?? base.noiseGain
    };
    validateParams(resolved);
    return Object.freeze(resolved);
}
export const SEMANTIC_CONTROL_NAMES = Object.freeze([
    "brightness",
    "body",
    "attack",
    "decay",
    "movement",
    "space"
]);
export function modulateSemantics(base, inputs) {
    const out = {
        ...base
    };
    for (const [k, v] of Object.entries(inputs)){
        if (!SEMANTIC_CONTROL_NAMES.includes(k)) bad("UNKNOWN_MODULATION_PORT", `unknown semantic modulation port '${k}'`);
        if (typeof v !== "number" || !Number.isFinite(v)) bad("INVALID_MODULATION", `modulation '${k}' must be finite, got ${String(v)}`);
        const key = k;
        out[key] = Math.min(1, Math.max(0, out[key] + v));
    }
    return Object.freeze(out);
}
export function validateParams(p) {
    const num = (n, v, lo, hi)=>{
        if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi) bad("INVALID_PARAMETER", `${n} must be finite in [${lo}, ${hi}], got ${String(v)}`);
    };
    num("subOscGain", p.subOscGain, 0, 1);
    num("cutoffHz", p.cutoffHz, 20, 20000);
    num("resonance", p.resonance, 0, 0.95);
    num("attackMs", p.attackMs, 0.1, 10000);
    num("decayMs", p.decayMs, 1, 10000);
    num("sustain", p.sustain, 0, 1);
    num("releaseMs", p.releaseMs, 1, 10000);
    num("lfoRateHz", p.lfoRateHz, 0, 40);
    num("lfoAmount", p.lfoAmount, 0, 1);
    num("spaceMix", p.spaceMix, 0, 1);
    num("gain", p.gain, 0, 2);
    num("noiseGain", p.noiseGain, 0, 1);
    if (p.pitchDropSemis !== undefined) num("pitchDropSemis", p.pitchDropSemis, 0, 48);
    if (!p.wave || typeof p.wave !== "object") bad("INVALID_PARAMETER", "wave spec required");
}
