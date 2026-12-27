import { BabySoundError } from "../baby/sound/presets.js";
import { EFFECT_DESCRIPTORS, createEffectsRack } from "./baby-sound-effects.js";
import { createOscillatorBank } from "./baby-sound-oscillators.js";
import { createGranularProcessor } from "./baby-sound-granular.js";
import { RealtimeEventQueue, REALTIME_EVENT_LIMITS, DEFAULT_MIDI_CC_MAPPINGS, mapMidiCcValue, normalizePitchBend, validateMidiMappings } from "./baby-sound-realtime-events.js";
const SUSPENDED_RELEASE_KINDS = Object.freeze([
    "resume",
    "panic"
]);
const bad = (code, msg)=>{
    throw new BabySoundError(code, msg);
};
const isInt = (x)=>typeof x === "number" && Number.isSafeInteger(x);
const clamp = (v, lo, hi)=>v < lo ? lo : v > hi ? hi : v;
export const REALTIME_LIMITS = Object.freeze({
    minSampleRate: 8_000,
    maxSampleRate: 96_000,
    defaultSampleRate: 48_000,
    defaultMaxBlockFrames: 512,
    maxBlockFrames: 4096,
    defaultMaxVoices: 24,
    maxVoices: 64,
    tailReserve: 4,
    maxFramesPerBlock: 4096,
    maxEventsPerMessage: 128
});
export const REALTIME_PATCHES = Object.freeze([
    {
        id: "house_synth",
        label: "Three-oscillator house synth",
        instrument: "house_synth",
        family: "synth",
        description: "Three-slot analogue/FM hybrid stereo house synth with per-voice filter and envelope.",
        envelope: {
            attackMs: 5,
            decayMs: 240,
            sustain: 0.78,
            releaseMs: 180
        },
        gain: 0.55,
        pan: 0,
        transposeSemitones: 0,
        brightness: 0.65,
        filter: {
            cutoffHz: 3200,
            resonance: 0.25,
            drive: 0.15,
            mode: 0
        },
        synthSlots: [
            {
                type: "analog",
                level: 0.55,
                pan: -0.2,
                timbre: 0.55,
                morph: 0.35,
                harmonics: 0.4,
                phaseOffsetRight: 0.08,
                path: "main"
            },
            {
                type: "analog",
                level: 0.3,
                pan: 0.35,
                detuneCents: 7,
                timbre: 0.4,
                morph: 0.55,
                harmonics: 0.6,
                phaseOffset: 0.25,
                path: "main"
            },
            {
                type: "fm",
                level: 0.32,
                pan: 0.15,
                timbre: 0.45,
                morph: 0.35,
                fmRatio: 2,
                fmIndex: 2.2,
                fmFeedback: 0.25,
                phaseOffset: 0.12,
                path: "both"
            }
        ]
    },
    {
        id: "analog_synth",
        label: "Analogue-style synth",
        instrument: "analog_synth",
        family: "synth",
        description: "Plaits-inspired PolyBLEP variable-shape analogue pair with detuned auxiliary.",
        envelope: {
            attackMs: 8,
            decayMs: 300,
            sustain: 0.72,
            releaseMs: 220
        },
        gain: 0.58,
        pan: 0,
        transposeSemitones: 0,
        brightness: 0.6,
        filter: {
            cutoffHz: 2600,
            resonance: 0.3,
            drive: 0.2,
            mode: 0
        },
        synthSlots: [
            {
                type: "analog",
                level: 0.7,
                pan: -0.1,
                timbre: 0.5,
                morph: 0.4,
                harmonics: 0.45,
                path: "main"
            },
            {
                type: "analog",
                level: 0.35,
                pan: 0.25,
                detuneCents: 5,
                timbre: 0.35,
                morph: 0.6,
                harmonics: 0.65,
                phaseOffset: 0.33,
                path: "main"
            }
        ]
    },
    {
        id: "fm_synth",
        label: "FM/PM synth",
        instrument: "fm_synth",
        family: "synth",
        description: "Two-operator phase-modulation voice with feedback and sub oscillator.",
        envelope: {
            attackMs: 4,
            decayMs: 450,
            sustain: 0.55,
            releaseMs: 300
        },
        gain: 0.52,
        pan: 0,
        transposeSemitones: 0,
        brightness: 0.7,
        filter: {
            cutoffHz: 5000,
            resonance: 0.15,
            drive: 0.1,
            mode: 0
        },
        synthSlots: [
            {
                type: "fm",
                level: 0.75,
                pan: 0,
                timbre: 0.55,
                morph: 0.45,
                fmRatio: 2,
                fmIndex: 3,
                fmFeedback: 0.2,
                path: "main"
            },
            {
                type: "fm",
                level: 0.25,
                pan: 0.3,
                detuneCents: -1200,
                timbre: 0.3,
                morph: 0.3,
                fmRatio: 1.5,
                fmIndex: 1.2,
                path: "main"
            }
        ]
    },
    {
        id: "wavetable_synth",
        label: "Wavetable synth",
        instrument: "wavetable_synth",
        family: "synth",
        description: "Band-limited mip-mapped built-in generated wavetable with morph and auxiliary.",
        envelope: {
            attackMs: 10,
            decayMs: 350,
            sustain: 0.8,
            releaseMs: 260
        },
        gain: 0.55,
        pan: 0,
        transposeSemitones: 0,
        brightness: 0.7,
        filter: {
            cutoffHz: 4200,
            resonance: 0.2,
            drive: 0.1,
            mode: 0
        },
        synthSlots: [
            {
                type: "wavetable",
                wavetable: "saw",
                level: 0.65,
                pan: -0.15,
                timbre: 0.6,
                morph: 0.5,
                phaseOffsetRight: 0.1,
                path: "main"
            },
            {
                type: "wavetable",
                wavetable: "organ",
                level: 0.35,
                pan: 0.25,
                detuneCents: 7,
                morph: 0.4,
                phaseOffset: 0.2,
                path: "main"
            }
        ]
    },
    {
        id: "noise_synth",
        label: "Noise synth",
        instrument: "noise_synth",
        family: "synth",
        description: "Deterministic seeded white-to-coloured noise slot with filter and breath envelope.",
        envelope: {
            attackMs: 15,
            decayMs: 500,
            sustain: 0.6,
            releaseMs: 400
        },
        gain: 0.42,
        pan: 0,
        transposeSemitones: 0,
        brightness: 0.55,
        filter: {
            cutoffHz: 1800,
            resonance: 0.55,
            drive: 0.1,
            mode: 2
        },
        synthSlots: [
            {
                type: "noise",
                level: 0.8,
                pan: -0.2,
                morph: 0.4,
                path: "main"
            },
            {
                type: "noise",
                level: 0.4,
                pan: 0.2,
                morph: 0.75,
                phaseOffset: 0.4,
                path: "main"
            }
        ]
    },
    {
        id: "bass_synth",
        label: "Synthesised bass",
        instrument: "bass_synth",
        family: "synth",
        description: "Mono-friendly analogue sub bass with saturated filter and short envelope.",
        envelope: {
            attackMs: 4,
            decayMs: 220,
            sustain: 0.7,
            releaseMs: 120
        },
        gain: 0.72,
        pan: 0,
        transposeSemitones: -12,
        brightness: 0.5,
        filter: {
            cutoffHz: 900,
            resonance: 0.35,
            drive: 0.4,
            mode: 0
        },
        synthSlots: [
            {
                type: "analog",
                level: 0.85,
                pan: 0,
                timbre: 0.35,
                morph: 0.25,
                harmonics: 0.25,
                path: "main"
            },
            {
                type: "wavetable",
                wavetable: "sine",
                level: 0.5,
                pan: 0,
                detuneCents: -1200,
                phaseOffset: 0,
                path: "main"
            }
        ]
    },
    {
        id: "acoustic_piano",
        label: "Acoustic piano",
        instrument: "acoustic_piano",
        family: "piano",
        description: "Streaming inharmonic additive piano model with hammer transient",
        envelope: {
            attackMs: 2,
            decayMs: 1200,
            sustain: 0.22,
            releaseMs: 260
        },
        gain: 0.72,
        pan: 0,
        transposeSemitones: 0,
        brightness: 0.62,
        filter: {
            cutoffHz: 16_000,
            resonance: 0,
            drive: 0,
            mode: 0
        }
    },
    {
        id: "tine_ep",
        label: "Tine electric piano",
        instrument: "tine_ep",
        family: "ep",
        description: "Streaming FM tine electric piano with bell attack",
        envelope: {
            attackMs: 3,
            decayMs: 900,
            sustain: 0.25,
            releaseMs: 240
        },
        gain: 0.68,
        pan: 0,
        transposeSemitones: 0,
        brightness: 0.62,
        filter: {
            cutoffHz: 16_000,
            resonance: 0,
            drive: 0,
            mode: 0
        }
    },
    {
        id: "reed_ep",
        label: "Reed electric piano",
        instrument: "reed_ep",
        family: "ep",
        description: "Streaming odd-partial reed electric piano with formant emphasis",
        envelope: {
            attackMs: 4,
            decayMs: 850,
            sustain: 0.3,
            releaseMs: 220
        },
        gain: 0.66,
        pan: 0,
        transposeSemitones: 0,
        brightness: 0.55,
        filter: {
            cutoffHz: 16_000,
            resonance: 0,
            drive: 0,
            mode: 0
        }
    },
    {
        id: "organ",
        label: "Drawbar organ",
        instrument: "organ",
        family: "organ",
        description: "Streaming nine-drawbar additive organ with key click and percussion",
        envelope: {
            attackMs: 3,
            decayMs: 10,
            sustain: 1,
            releaseMs: 60
        },
        gain: 0.6,
        pan: 0,
        transposeSemitones: 0,
        brightness: 0.55,
        drawbars: [
            8,
            8,
            8,
            0,
            0,
            0,
            0,
            0,
            0
        ],
        filter: {
            cutoffHz: 16_000,
            resonance: 0,
            drive: 0,
            mode: 0
        }
    },
    {
        id: "digital_drums",
        label: "Digital drum kit",
        instrument: "digital_drums",
        family: "drums",
        description: "Streaming deterministic synthetic drum kit (GM-ish note map, hat choke)",
        envelope: {
            attackMs: 1,
            decayMs: 200,
            sustain: 1,
            releaseMs: 30
        },
        gain: 0.76,
        pan: 0,
        transposeSemitones: 0,
        brightness: 0.7,
        filter: {
            cutoffHz: 16_000,
            resonance: 0,
            drive: 0,
            mode: 0
        }
    },
    {
        id: "sampled",
        label: "Sampled instrument",
        instrument: "sampled",
        family: "sampled",
        description: "Streaming sample playback from authorised user-supplied assets",
        envelope: {
            attackMs: 3,
            decayMs: 500,
            sustain: 0.8,
            releaseMs: 160
        },
        gain: 0.72,
        pan: 0,
        transposeSemitones: 0,
        brightness: 0.7,
        sampleAssetId: "keys",
        filter: {
            cutoffHz: 16_000,
            resonance: 0,
            drive: 0,
            mode: 0
        }
    },
    {
        id: "granular_cloud",
        label: "Granular cloud",
        instrument: "granular_cloud",
        family: "granular",
        description: "Synth source routed through the live Clouds-inspired granular processor",
        envelope: {
            attackMs: 25,
            decayMs: 500,
            sustain: 0.8,
            releaseMs: 600
        },
        gain: 0.5,
        pan: 0,
        transposeSemitones: 0,
        brightness: 0.6,
        filter: {
            cutoffHz: 5000,
            resonance: 0.15,
            drive: 0.05,
            mode: 0
        },
        synthSlots: [
            {
                type: "wavetable",
                wavetable: "organ",
                level: 0.55,
                pan: -0.1,
                morph: 0.45,
                path: "main"
            },
            {
                type: "analog",
                level: 0.25,
                pan: 0.2,
                timbre: 0.4,
                morph: 0.35,
                harmonics: 0.4,
                phaseOffset: 0.25,
                path: "main"
            }
        ]
    }
]);
export const FX_PATCHES = Object.freeze([
    {
        id: "warm_room",
        label: "Warm room",
        description: "Softer tape/reverb, slow chorus, mellow filter.",
        rules: {
            reverb: {
                mix: 0.35,
                decay: 0.68,
                damping: 0.9,
                preFilter: 0.75
            },
            tape: {
                mix: 0.7,
                drive: 0.45,
                soften: 0.6,
                tone: 0.55
            },
            chorus: {
                mix: 0.35,
                rateHz: 0.25,
                depth: 0.7
            },
            svf: {
                freqHz: 1800,
                resonance: 0.22
            }
        }
    },
    {
        id: "bright_clean",
        label: "Bright clean",
        description: "Open filter, light effects, minimal tape.",
        rules: {
            reverb: {
                mix: 0.18,
                decay: 0.55,
                damping: 0.8
            },
            tape: {
                mix: 0.25,
                drive: 0.25,
                soften: 0.3,
                tone: 0.8
            },
            chorus: {
                mix: 0.2,
                rateHz: 0.35,
                depth: 0.55
            },
            svf: {
                freqHz: 5200,
                resonance: 0.12
            },
            delay: {
                feedback: 0.22,
                mix: 0.16
            }
        }
    }
]);
const PATCH_BY_ID = new Map(REALTIME_PATCHES.map((p)=>[
        p.id,
        p
    ]));
const FX_PATCH_BY_ID = new Map(FX_PATCHES.map((p)=>[
        p.id,
        p
    ]));
function midiToHz(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
}
const DRUM_NOTES = Object.freeze({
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
const DRUM_BY_NAME = Object.freeze({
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
class RealtimeEngineImpl {
    sampleRate;
    maxBlockFrames;
    maxVoices;
    patches = REALTIME_PATCHES;
    queue;
    rack;
    granular;
    fxPatchNames = FX_PATCHES.map((p)=>p.id);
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
    controlByPath = new Map();
    granularEnabled = false;
    granularFrozenDefault = false;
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
    constructor(config){
        if (!config || typeof config !== "object") bad("INVALID_CONFIG", "realtime engine config required");
        const sr = config.sampleRate;
        if (!Number.isFinite(sr) || sr < REALTIME_LIMITS.minSampleRate || sr > REALTIME_LIMITS.maxSampleRate) bad("INVALID_SAMPLE_RATE", "sampleRate out of bounds");
        const maxBlock = config.maxBlockFrames ?? REALTIME_LIMITS.defaultMaxBlockFrames;
        if (!isInt(maxBlock) || maxBlock < 1 || maxBlock > REALTIME_LIMITS.maxBlockFrames) bad("INVALID_BLOCK_SIZE", "maxBlockFrames out of bounds");
        const maxVoices = config.maxVoices ?? REALTIME_LIMITS.defaultMaxVoices;
        if (!isInt(maxVoices) || maxVoices < 1 || maxVoices > REALTIME_LIMITS.maxVoices) bad("INVALID_VOICES", `maxVoices must be integer 1..${REALTIME_LIMITS.maxVoices}`);
        this.sampleRate = sr;
        this.maxBlockFrames = maxBlock;
        this.maxVoices = maxVoices;
        this.totalVoices = maxVoices + REALTIME_LIMITS.tailReserve;
        this.activeFxParams = new Int32Array(1024);
        this.masterCoef = 1 - Math.exp(-1 / (sr * 0.005));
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
        if (!PATCH_BY_ID.has(this.activePatchId)) bad("UNKNOWN_PATCH", `unknown realtime patch '${this.activePatchId}'`);
        const seed = (config.seed ?? 1) >>> 0;
        this.masterGain = config.masterGain !== undefined ? clamp(config.masterGain, 0, 2) : 1;
        this.masterGainCurrent = this.masterGain;
        this.masterGainTarget = this.masterGain;
        this.pitchBendRange = clamp(config.pitchBendRangeSemitones ?? 2, 0, 24);
        this.segL = new Float32Array(maxBlock);
        this.segR = new Float32Array(maxBlock);
        this.busL = new Float32Array(maxBlock);
        this.busR = new Float32Array(maxBlock);
        this.oscL = new Float32Array(maxBlock);
        this.oscR = new Float32Array(maxBlock);
        this.sampleAssets = new Map();
        for (const [id, asset] of Object.entries(config.sampleAssets ?? {}))this.addSampleAsset(id, asset.samples, asset.sampleRate, asset.rootNote ?? 60);
        this.livePatches = new Map();
        for (const p of REALTIME_PATCHES){
            const drawbars = p.drawbars ? [
                ...p.drawbars
            ] : [
                8,
                8,
                8,
                0,
                0,
                0,
                0,
                0,
                0
            ];
            const filt = p.filter ?? {
                cutoffHz: Math.min(16_000, sr * 0.45),
                resonance: 0,
                drive: 0,
                mode: 0
            };
            this.livePatches.set(p.id, {
                gain: p.gain,
                pan: p.pan,
                tuningCents: 0,
                brightness: p.brightness ?? 0.6,
                envelope: {
                    ...p.envelope
                },
                filterCutoffHz: filt.cutoffHz,
                filterResonance: filt.resonance,
                filterDrive: filt.drive,
                filterMode: filt.mode ?? 0,
                drawbars,
                sampleAssetId: p.sampleAssetId ?? "keys"
            });
        }
        this.banksByPatch = new Map();
        for (const p of REALTIME_PATCHES){
            if (!p.synthSlots) continue;
            const banks = [];
            for(let i = 0; i < this.totalVoices; i++){
                const b = createOscillatorBank({
                    sampleRate: sr,
                    maxBlockFrames: maxBlock,
                    seed: seed + i * 7919,
                    slots: p.synthSlots
                });
                b.prepare(sr, maxBlock);
                banks.push(b);
            }
            this.banksByPatch.set(p.id, banks);
        }
        this.voices = [];
        for(let i = 0; i < this.totalVoices; i++){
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
                filterCutoffHz: 16_000,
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
                noiseStateL: seed + i * 0x9e3779b1 >>> 0 || 1,
                noiseStateR: seed + i * 0x85ebca6b >>> 0 || 1,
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
                advanceEnv: ()=>0,
                filterSample: (x)=>x
            });
        }
        for (const v of this.voices){
            v.advanceEnv = ()=>{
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
            v.filterSample = (x, ch)=>{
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
            inserts: {
                instrument: fx.inserts ?? []
            },
            pre: fx.pre,
            post: fx.post,
            sends: fx.sends,
            parallel: fx.parallel,
            master: fx.master
        });
        this.sendBufs = new Map();
        for (const name of this.rack.sends.keys()){
            const left = new Float32Array(maxBlock);
            const right = new Float32Array(maxBlock);
            this.sendBufs.set(name, {
                left,
                right
            });
            this.sendList.push({
                name,
                block: {
                    left,
                    right,
                    frames: 0
                }
            });
        }
        this.oscBlock = {
            left: this.oscL,
            right: this.oscR
        };
        this.chainBlock = {
            left: this.oscL,
            right: this.oscR,
            frames: 0
        };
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
        for (const k of [
            "position",
            "sizeMs",
            "density",
            "pitchSemitones",
            "positionSpread",
            "stereoSpread",
            "mix"
        ]){
            if (gcfg[k] !== undefined) this.granular.setParameter(k, gcfg[k]);
        }
        this.buildControls();
        this.buildEffectRuntime();
        if (config.staleAfterFrames !== undefined) this.defaultStaleAfterFrames = config.staleAfterFrames;
    }
    defaultStaleAfterFrames = 4800;
    masterCoef = 0.01;
    addSampleAsset(id, samples, sampleRate, rootNote) {
        if (!id) bad("INVALID_SAMPLE_ASSET", "sample asset id required");
        if (!samples || typeof samples.length !== "number" || samples.length < 1 || samples.length > REALTIME_LIMITS.maxSampleRate * 60) bad("INVALID_SAMPLE_ASSET", "sample asset must contain 1..sampleRate*60 frames");
        if (!Number.isFinite(sampleRate) || sampleRate < REALTIME_LIMITS.minSampleRate || sampleRate > REALTIME_LIMITS.maxSampleRate) bad("INVALID_SAMPLE_ASSET", "sample asset sampleRate out of bounds");
        if (!Number.isInteger(rootNote) || rootNote < 0 || rootNote > 127) bad("INVALID_SAMPLE_ASSET", "sample asset rootNote must be integer 0..127");
        const copy = new Float32Array(samples.length);
        for(let i = 0; i < samples.length; i++){
            const x = samples[i];
            if (!Number.isFinite(x)) bad("INVALID_SAMPLE_ASSET", `sample asset contains non-finite value at ${i}`);
            copy[i] = x;
        }
        const asset = Object.freeze({
            id,
            samples: copy,
            sampleRate,
            rootNote
        });
        this.sampleAssets.set(id, asset);
        return asset;
    }
    loadSampleAsset(id, samples, sampleRate, rootNote = 60) {
        const asset = this.addSampleAsset(id, samples, sampleRate, rootNote);
        const ctrl = this.controlByPath.get("instrument.sampleAsset");
        if (ctrl) {
            const ids = [
                ...this.sampleAssets.keys()
            ];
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
            return Object.freeze({
                accepted: 0,
                rejected: 0,
                total: 0,
                batchLimited: true
            });
        }
        if (events.length > REALTIME_EVENT_LIMITS.maxBatchEvents) {
            this.queue.recordBatchRejected(events.length);
            this.batchRejectedCount++;
            return Object.freeze({
                accepted: 0,
                rejected: events.length,
                total: events.length,
                batchLimited: true
            });
        }
        let accepted = 0;
        for(let i = 0; i < events.length; i++){
            const res = this.queue.enqueue(events[i]);
            if (res.accepted) accepted++;
            else this.droppedEventCount++;
        }
        return Object.freeze({
            accepted,
            rejected: events.length - accepted,
            total: events.length,
            batchLimited: false
        });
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
        for (const v of this.voices){
            v.heldBySustain = false;
            if (v.active) {
                v.tailOnly = true;
                this.startRelease(v, 6);
            }
        }
    }
    noteOffAll() {
        for (const v of this.voices){
            if (v.active && !v.tailOnly) {
                v.heldBySustain = false;
                this.startRelease(v);
            }
        }
    }
    emergencyAllNotesOff() {
        this.safetyTransitionCount++;
        this.sustainPedal = false;
        for (const v of this.voices){
            v.heldBySustain = false;
            if (v.active && !v.tailOnly) {
                v.tailOnly = true;
                this.startRelease(v, 4);
            }
        }
    }
    applyPatch(patchId) {
        if (!PATCH_BY_ID.has(patchId)) bad("UNKNOWN_PATCH", `unknown realtime patch '${patchId}'`);
        this.activePatchId = patchId;
    }
    applyFxPatch(name) {
        const def = FX_PATCH_BY_ID.get(name);
        if (!def) bad("UNKNOWN_FX_PATCH", `unknown fx patch '${name}'`);
        const patchDef = def;
        for (const entry of this.effectList){
            const rule = patchDef.rules[entry.type];
            if (!rule) continue;
            for (const [param, value] of Object.entries(rule)){
                const path = param === "mix" ? `${entry.path}.mix` : param === "bypass" ? `${entry.path}.bypass` : `${entry.path}.${param}`;
                const ctrl = this.controlByPath.get(path);
                if (ctrl) {
                    try {
                        this.setControl(path, value);
                    } catch  {}
                }
            }
        }
    }
    applyEvent(slot) {
        switch(slot.kind){
            case "noteOn":
                {
                    this.noteOnCount++;
                    const velNorm = slot.hasValue ? slot.value / 127 : 0.8;
                    this.startNote(slot.channel, slot.key, velNorm, slot.tuningCents, slot.id);
                    break;
                }
            case "noteOff":
                {
                    this.noteOffCount++;
                    this.noteOff(slot.channel, slot.key);
                    break;
                }
            case "pitchBend":
                {
                    this.pitchBendNorm = normalizePitchBend(slot.value);
                    break;
                }
            case "controlChange":
                {
                    this.applyMidiCc(Math.round(slot.key), slot.value);
                    break;
                }
            case "channelPressure":
                {
                    const norm = clamp(slot.value / 127, 0, 1);
                    this.expression = 0.5 + 0.5 * norm;
                    break;
                }
            case "polyPressure":
                {
                    const norm = clamp(slot.value / 16383, 0, 1);
                    this.expression = 0.5 + 0.5 * norm;
                    break;
                }
            case "programChange":
                {
                    const idx = Math.round(slot.value);
                    if (idx >= 0 && idx < REALTIME_PATCHES.length) this.applyPatch(REALTIME_PATCHES[idx].id);
                    break;
                }
            case "parameter":
                {
                    const ctrl = this.controlByPath.get(slot.target);
                    if (ctrl && !ctrl.readOnly) {
                        try {
                            this.applyControlRaw(ctrl, slot.value);
                        } catch  {
                            this.droppedEventCount++;
                        }
                    } else {
                        this.droppedEventCount++;
                    }
                    break;
                }
            case "patchChange":
                {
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
            for (const v of this.voices){
                if (v.active && v.heldBySustain) {
                    v.heldBySustain = false;
                    this.startRelease(v);
                }
            }
        }
    }
    applyMidiCc(cc, value7) {
        const mapping = this.midiMappings.find((m)=>m.cc === cc);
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
            } catch  {
                this.droppedEventCount++;
            }
        }
    }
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
        const attackFrames = Math.max(1, Math.round(clamp(attackMs, 0.2, 10_000) * sr / 1000));
        const decayFrames = Math.max(1, Math.round(clamp(decayMs, 0.5, 20_000) * sr / 1000));
        const releaseFrames = Math.max(8, Math.round(clamp(releaseMs, 1, 20_000) * sr / 1000));
        v.envAttackInc = 1 / attackFrames;
        v.envSustain = clamp(sustain, 0, 1);
        v.envDecayInc = (1 - v.envSustain) / decayFrames;
        v.envReleaseStep = 1 / releaseFrames;
    }
    startRelease(v, releaseOverrideMs) {
        if (!v.active || v.envStage === 3 || v.envStage === 4) return;
        const patch = this.livePatches.get(v.patchId);
        const releaseMs = releaseOverrideMs ?? patch.envelope.releaseMs;
        const releaseFrames = Math.max(8, Math.round(clamp(releaseMs, 1, 20_000) * this.sampleRate / 1000));
        v.envReleaseStep = v.envLevel / releaseFrames;
        v.envReleaseLeft = releaseFrames;
        v.envStage = 3;
    }
    findFreeVoiceSlot() {
        let oldestTail = -1;
        let oldestTailStart = Infinity;
        for (const v of this.voices){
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
        for (const v of this.voices)if (v.startFrame < oldestStart) {
            oldestStart = v.startFrame;
            oldest = v.index;
        }
        return oldest;
    }
    pickStealVictim() {
        let best = null;
        let bestScore = Infinity;
        for (const v of this.voices){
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
        for (const v of this.voices)if (v.active && !v.tailOnly) n++;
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
        for (const v of this.voices){
            if (v.active && !v.tailOnly && v.noteKey === (channel << 7 | note)) {
                v.tailOnly = true;
                this.startRelease(v, 3);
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
        v.noiseStateR = (seed ^ 0x85ebca6b) >>> 0 || 1;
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
            for(let k = 0; k < 9; k++)v.drawbars[k] = live.drawbars[k] ?? 0;
        } else if (patch.family === "drums") {
            const dn = DRUM_NOTES[note] ?? DRUM_BY_NAME[Object.keys(DRUM_NOTES).find((n)=>Number(n) === note) ?? ""] ?? (note === 35 ? "kick" : note === 40 ? "snare" : note === 44 ? "closed_hat" : "kick");
            v.drumName = String(dn);
            v.oneShotFrames = Math.round((v.drumName === "crash" ? 1.4 : v.drumName === "ride" ? 1.0 : v.drumName === "kick" ? 0.45 : v.drumName === "snare" ? 0.32 : v.drumName === "open_hat" ? 0.42 : v.drumName === "closed_hat" ? 0.09 : v.drumName === "clap" ? 0.3 : v.drumName === "rim" ? 0.08 : v.drumName === "shaker" ? 0.2 : 0.4) * this.sampleRate);
            v.ignoreNoteOff = true;
            if (v.drumName === "closed_hat") {
                for (const ov of this.voices){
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
        const B = 0.00035 + 0.00045 * Math.pow(Math.min(1, hz / 1200), 1.5);
        const partials = 12;
        for(let k = 1; k <= partials; k++){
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
        for(let k = 1; k <= partials; k++){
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
        for(let i = this.voices.length - 1; i >= 0; i--){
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
    renderSegment(segL, segR, frames) {
        segL.fill(0, 0, frames);
        segR.fill(0, 0, frames);
        if (frames <= 0) return;
        const sr = this.sampleRate;
        const smooth = (current, target, ms)=>{
            const a = 1 - Math.exp(-(frames / sr) * 1000 / Math.max(0.1, ms));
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
        for(let vi = 0; vi < this.voices.length; vi++){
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
        for(let i = 0; i < frames; i++){
            chainL[i] = segL[i];
            chainR[i] = segR[i];
        }
        chain.frames = frames;
        this.rack.processInsert("instrument", chain);
        this.rack.processPre(chain);
        this.rack.processPost(chain);
        for(let si = 0; si < this.sendList.length; si++){
            const entry = this.sendList[si];
            entry.block.frames = frames;
            this.rack.processSend(entry.name, chain, entry.block);
            const out = entry.block;
            for(let i = 0; i < frames; i++){
                chainL[i] = chainL[i] + out.left[i];
                chainR[i] = chainR[i] + out.right[i];
            }
        }
        this.rack.processParallel(chain);
        this.rack.processMaster(chain);
        for(let i = 0; i < frames; i++){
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
            for(let i = 0; i < frames; i++){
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
            for(let i = 0; i < frames; i++){
                v.elapsedFrames++;
                const env = advanceEnv();
                if (v.envStage === 4) {
                    v.finished = true;
                    break;
                }
                const t = v.elapsedFrames / sr;
                s = 0;
                const hurry = hz / 220;
                for(let k = 0; k < partials; k++){
                    const f = v.partialFreq[k] * (hz / midiToHz(v.note + v.transpose + v.tuningCents / 100));
                    if (f > sr * 0.45) continue;
                    v.partialPhase[k] = (v.partialPhase[k] + 2 * Math.PI * f / sr) % (2 * Math.PI);
                    s += v.partialAmp[k] * Math.exp(-t * v.partialDecay[k]) * Math.sin(v.partialPhase[k]);
                }
                const beat = 0.5 + 0.5 * Math.sin(2 * Math.PI * (0.7 + hz * 0.0009) * t + 0.3);
                s *= 0.75 + 0.25 * beat;
                if (v.elapsedFrames < hammerFrames) {
                    v.noiseStateL = xorshift(v.noiseStateL || 1);
                    const n = v.noiseStateL / 0xffffffff * 2 - 1;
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
                const bright = clamp(v.brightness, 0, 1);
                const tineRatio = 1 + 0.5 * (0.4 + 0.6 * bright);
                const modIndex = 1.1 + 2.4 * velGain * (0.4 + 0.6 * bright);
                const bellHz = hz * (5 + 2 * bright);
                for(let i = 0; i < frames; i++){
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
                    const bell = Math.sin(v.fmBellPhase) * (0.5 + 2.2 * velGain * bright) * Math.exp(-t * 18);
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
            for(let i = 0; i < frames; i++){
                v.elapsedFrames++;
                const env = advanceEnv();
                if (v.envStage === 4) {
                    v.finished = true;
                    break;
                }
                const t = v.elapsedFrames / sr;
                let s = 0;
                for(let k = 0; k < partials; k++){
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
            const clickFrames = Math.round(0.006 * sr);
            const percHz = hz * 3;
            const level = gain;
            for(let i = 0; i < frames; i++){
                v.elapsedFrames++;
                const env = advanceEnv();
                if (v.envStage === 4) {
                    v.finished = true;
                    break;
                }
                const t = v.elapsedFrames / sr;
                let s = 0;
                for(let k = 0; k < 9; k++){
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
                    const n = v.noiseStateL / 0xffffffff * 2 - 1;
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
            for(let i = 0; i < frames; i++){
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
        for(let i = 0; i < percFrames; i++){
            const t = v.drumElapsed / sr;
            v.drumElapsed++;
            v.elapsedFrames++;
            const env = advanceEnv();
            if (v.envStage === 4) {
                v.finished = true;
                break;
            }
            v.noiseStateL = xorshift(v.noiseStateL || 1);
            const w = v.noiseStateL / 0xffffffff * 2 - 1;
            v.noiseLpL += (w - v.noiseLpL) * lpCoeff;
            const lp = v.noiseLpL;
            const hp = hpCoeff * (lp - v.noiseLpR);
            v.noiseLpR = lp;
            let s = 0;
            switch(drum){
                case "kick":
                    {
                        const f = 70 + 120 * Math.exp(-t * 32);
                        s = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 9) * 0.95 + lp * Math.exp(-t * 160) * 0.25;
                        break;
                    }
                case "snare":
                    {
                        const body = Math.sin(2 * Math.PI * (185 + 20 * Math.exp(-t * 40)) * t) * Math.exp(-t * 26);
                        const wires = (hp * 1.1 + lp * 0.6) * Math.exp(-t * 16);
                        s = body * 0.55 + wires * 0.9;
                        break;
                    }
                case "closed_hat":
                case "open_hat":
                    {
                        const decay = drum === "closed_hat" ? 70 : 13;
                        s = (hp * 1.15 + lp * 0.25) * Math.exp(-t * decay) * 0.8;
                        break;
                    }
                case "clap":
                    {
                        let e = 0;
                        if (t >= 0) e += Math.exp(-t * 55) * 0.6;
                        if (t >= 0.011) e += Math.exp(-(t - 0.011) * 55) * 0.6;
                        if (t >= 0.023) e += Math.exp(-(t - 0.023) * 55) * 0.6;
                        s = (hp * 1.0 + lp * 0.5) * Math.min(1, e) * 0.85;
                        break;
                    }
                case "tom_low":
                case "tom_mid":
                case "tom_high":
                    {
                        const f = tomHz * (1 + 0.45 * Math.exp(-t * 22));
                        s = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 12) * 0.9 + lp * Math.exp(-t * 60) * 0.2;
                        break;
                    }
                case "rim":
                    s = (Math.sin(2 * Math.PI * 1750 * t) * 0.5 + hp * 0.7) * Math.exp(-t * 95);
                    break;
                case "crash":
                case "ride":
                    s = (hp * 0.85 + lp * 0.35) * Math.exp(-t * (drum === "crash" ? 2.2 : 3.0)) * 0.75;
                    break;
                case "shaker":
                    {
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
    process(outLeft, outRight, frames, hostFrame) {
        const t0 = typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : 0;
        if (!(outLeft instanceof Float32Array)) bad("INVALID_BLOCK", "outLeft must be Float32Array");
        if (outRight !== null && !(outRight instanceof Float32Array)) bad("INVALID_BLOCK", "outRight must be Float32Array or null");
        if (!isInt(frames) || frames < 0 || frames > this.maxBlockFrames) bad("INVALID_BLOCK_SIZE", `frames must be integer in [0, ${this.maxBlockFrames}]`);
        if (outLeft.length < frames || outRight !== null && outRight.length < frames) bad("INVALID_BLOCK", "output buffer shorter than frames");
        const blockStart = hostFrame !== undefined ? Math.floor(hostFrame) : this.currentFrame;
        if (frames === 0) {
            this.lastBlockFrames = 0;
            return;
        }
        if (this.queue.consumeSafetyTransition()) this.emergencyAllNotesOff();
        if (this.suspended) {
            this.queue.beginBlock(blockStart, frames, this.defaultStaleAfterFrames, SUSPENDED_RELEASE_KINDS);
            while(this.queue.peekNextOffset(blockStart) !== null){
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
        while(pos < frames){
            let nextOffset = this.queue.peekNextOffset(blockStart);
            if (nextOffset !== null && nextOffset < pos) nextOffset = pos;
            if (nextOffset === null) nextOffset = frames;
            if (nextOffset > frames) nextOffset = frames;
            const segFrames = nextOffset - pos;
            if (segFrames > 0) {
                this.currentFrame = blockStart + pos;
                this.renderSegment(this.segL, this.segR, segFrames);
                const mc = this.masterCoef;
                for(let i = 0; i < segFrames; i++){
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
            while(true){
                const nextEvOff = this.queue.peekNextOffset(blockStart);
                if (nextEvOff === null || nextEvOff > pos) break;
                const slot = this.queue.nextDue();
                if (!slot) break;
                this.applyEvent(slot);
                appliedAny = true;
                if (this.suspended) {
                    for(let i = pos; i < frames; i++){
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
                        for(let i = 0; i < adv; i++){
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
            for(let i = 0; i < frames; i++){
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
            for(let i = 0; i < frames; i++){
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
    buildEffectRuntime() {
        const register = (path, fx, type)=>{
            this.effectList.push({
                path,
                fx,
                type
            });
            const desc = EFFECT_DESCRIPTORS.find((d)=>d.type === type);
            for (const spec of desc.parameters){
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
                    getValue: ()=>rt.target,
                    setValue: (value)=>this.setEffectParamTarget(rt, Number(value))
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
                getValue: ()=>fx.mix,
                setValue: (value)=>{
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
                getValue: ()=>fx.bypass,
                setValue: (value)=>{
                    fx.setBypass(value === true || value === 1 || value === "true");
                    return fx.bypass;
                }
            });
        };
        const insertChain = this.rack.inserts.get("instrument") ?? [];
        insertChain.forEach((fx, i)=>register(`fx.insert.${i}.${fx.type}`, fx, fx.type));
        this.rack.pre.forEach((fx, i)=>register(`fx.pre.${i}.${fx.type}`, fx, fx.type));
        this.rack.post.forEach((fx, i)=>register(`fx.post.${i}.${fx.type}`, fx, fx.type));
        for (const [name, send] of this.rack.sends)send.chain.forEach((fx, i)=>register(`fx.send.${name}.${i}.${fx.type}`, fx, fx.type));
        for (const branch of this.rack.parallel)branch.chain.forEach((fx, i)=>register(`fx.parallel.${branch.id}.${i}.${fx.type}`, fx, fx.type));
        this.rack.master.forEach((fx, i)=>register(`fx.master.${i}.${fx.type}`, fx, fx.type));
        for (const c of this.controls)this.controlByPath.set(c.path, c);
    }
    setEffectParamTarget(rt, value) {
        if (!Number.isFinite(value)) bad("INVALID_PARAMETER", `${rt.name} must be finite`);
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
            if (this.activeFxCount >= this.activeFxParams.length) bad("CONTROL_LIMIT", "active effect parameter smoothing queue full");
            rt.active = true;
            this.activeFxParams[this.activeFxCount++] = rt.descriptorIndex;
            const idx = this.fxRuntime.indexOf(rt);
            void idx;
        }
        return rt.target;
    }
    smoothEffectParams(frames) {
        if (this.activeFxCount === 0) return;
        const a = 1 - Math.exp(-(frames / this.sampleRate) * 1000 / 10);
        let write = 0;
        for(let i = 0; i < this.activeFxCount; i++){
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
        const full = {
            ...ctrl,
            isMuted: false
        };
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
            getValue: ()=>this.masterGainTarget,
            setValue: (v)=>{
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
            getValue: ()=>this.muted,
            setValue: (v)=>{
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
            getValue: ()=>this.sustainPedal,
            setValue: (v)=>{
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
            getValue: ()=>this.expression,
            setValue: (v)=>{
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
            getValue: ()=>this.modulation,
            setValue: (v)=>{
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
            getValue: ()=>this.pitchBendNorm,
            setValue: (v)=>{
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
            getValue: ()=>this.pitchBendRange,
            setValue: (v)=>{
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
            getValue: ()=>this.tuningCents,
            setValue: (v)=>{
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
            getValue: ()=>this.expressionCurrent,
            setValue: (v)=>v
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
            options: REALTIME_PATCHES.map((p)=>p.id),
            defaultValue: this.activePatchId,
            readOnly: false,
            smoothingMs: 0,
            description: "Active instrument patch (safe change: new notes use the new patch; active voices release naturally).",
            getValue: ()=>this.activePatchId,
            setValue: (v)=>{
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
            options: FX_PATCHES.map((p)=>p.id),
            defaultValue: FX_PATCHES[0].id,
            readOnly: false,
            smoothingMs: 10,
            description: "Safe live effects patch change (parameter targets smoothed; processors never restarted).",
            getValue: ()=>FX_PATCHES[0].id,
            setValue: (v)=>{
                this.applyFxPatch(String(v));
                return String(v);
            }
        });
        const activeLive = ()=>this.livePatches.get(this.activePatchId);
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
            getValue: ()=>activeLive().gain,
            setValue: (v)=>{
                const x = clamp(Number(v), 0, 1.5);
                this.livePatches.get(this.activePatchId).gain = x;
                this.updateActiveVoices((vv)=>{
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
            getValue: ()=>activeLive().pan,
            setValue: (v)=>{
                const x = clamp(Number(v), -1, 1);
                this.livePatches.get(this.activePatchId).pan = x;
                this.updateActiveVoices((vv)=>{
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
            getValue: ()=>activeLive().tuningCents,
            setValue: (v)=>{
                const x = clamp(Number(v), -100, 100);
                this.livePatches.get(this.activePatchId).tuningCents = x;
                this.updateActiveVoices((vv)=>{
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
            getValue: ()=>activeLive().brightness,
            setValue: (v)=>{
                const x = clamp(Number(v), 0, 1);
                this.livePatches.get(this.activePatchId).brightness = x;
                this.updateActiveVoices((vv)=>{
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
            max: 5000,
            step: null,
            options: null,
            defaultValue: 5,
            readOnly: false,
            smoothingMs: 0,
            description: "Envelope attack time (new notes; active voices updated).",
            getValue: ()=>activeLive().envelope.attackMs,
            setValue: (v)=>{
                const x = clamp(Number(v), 0.5, 5000);
                this.livePatches.get(this.activePatchId).envelope.attackMs = x;
                this.updateActiveVoices((vv)=>{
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
            max: 8000,
            step: null,
            options: null,
            defaultValue: 300,
            readOnly: false,
            smoothingMs: 0,
            description: "Envelope decay time (new notes; active voices updated).",
            getValue: ()=>activeLive().envelope.decayMs,
            setValue: (v)=>{
                const x = clamp(Number(v), 1, 8000);
                this.livePatches.get(this.activePatchId).envelope.decayMs = x;
                this.updateActiveVoices((vv)=>{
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
            getValue: ()=>activeLive().envelope.sustain,
            setValue: (v)=>{
                const x = clamp(Number(v), 0, 1);
                this.livePatches.get(this.activePatchId).envelope.sustain = x;
                this.updateActiveVoices((vv)=>{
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
            max: 8000,
            step: null,
            options: null,
            defaultValue: 180,
            readOnly: false,
            smoothingMs: 0,
            description: "Envelope release time.",
            getValue: ()=>activeLive().envelope.releaseMs,
            setValue: (v)=>{
                const x = clamp(Number(v), 1, 8000);
                this.livePatches.get(this.activePatchId).envelope.releaseMs = x;
                this.updateActiveVoices((vv)=>{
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
            max: 20_000,
            step: null,
            options: null,
            defaultValue: 3000,
            readOnly: false,
            smoothingMs: 10,
            description: "Per-voice state-variable filter cutoff.",
            getValue: ()=>activeLive().filterCutoffHz,
            setValue: (v)=>{
                const x = clamp(Number(v), 20, Math.max(20, this.sampleRate / 3));
                this.livePatches.get(this.activePatchId).filterCutoffHz = x;
                this.updateActiveVoices((vv)=>{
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
            getValue: ()=>activeLive().filterResonance,
            setValue: (v)=>{
                const x = clamp(Number(v), 0, 1);
                this.livePatches.get(this.activePatchId).filterResonance = x;
                this.updateActiveVoices((vv)=>{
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
            getValue: ()=>activeLive().filterDrive,
            setValue: (v)=>{
                const x = clamp(Number(v), 0, 1);
                this.livePatches.get(this.activePatchId).filterDrive = x;
                this.updateActiveVoices((vv)=>{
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
            getValue: ()=>activeLive().filterMode,
            setValue: (v)=>{
                const x = Math.round(clamp(Number(v), 0, 4));
                this.livePatches.get(this.activePatchId).filterMode = x;
                this.updateActiveVoices((vv)=>{
                    vv.filterMode = x;
                });
                return x;
            }
        });
        for(let d = 0; d < 9; d++){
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
                getValue: ()=>activeLive().drawbars[d] ?? 0,
                setValue: (v)=>{
                    const x = clamp(Number(v), 0, 8);
                    this.livePatches.get(this.activePatchId).drawbars[d] = x;
                    this.updateActiveVoices((vv)=>{
                        if (vv.family === "organ") vv.drawbars[d] = x;
                    });
                    return x;
                }
            });
        }
        const assetIds = [
            ...this.sampleAssets.keys()
        ];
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
            getValue: ()=>activeLive().sampleAssetId,
            setValue: (v)=>{
                const id = String(v);
                if (!this.sampleAssets.has(id)) bad("INVALID_CONTROL", `unknown sample asset '${id}'`);
                this.livePatches.get(this.activePatchId).sampleAssetId = id;
                return id;
            }
        });
        const slotFields = [
            {
                field: "enabled",
                kind: "boolean",
                unit: "none",
                min: null,
                max: null,
                description: "Slot enable"
            },
            {
                field: "level",
                kind: "continuous",
                unit: "norm",
                min: 0,
                max: 1,
                description: "Slot level"
            },
            {
                field: "pan",
                kind: "continuous",
                unit: "norm",
                min: -1,
                max: 1,
                description: "Slot stereo pan"
            },
            {
                field: "detuneCents",
                kind: "continuous",
                unit: "cents",
                min: -4800,
                max: 4800,
                description: "Slot detune"
            },
            {
                field: "phaseOffset",
                kind: "continuous",
                unit: "cycles",
                min: 0,
                max: 1,
                description: "Left phase offset"
            },
            {
                field: "phaseOffsetRight",
                kind: "continuous",
                unit: "cycles",
                min: 0,
                max: 1,
                description: "Right phase offset"
            },
            {
                field: "timbre",
                kind: "continuous",
                unit: "norm",
                min: 0,
                max: 1,
                description: "Slot timbre"
            },
            {
                field: "morph",
                kind: "continuous",
                unit: "norm",
                min: 0,
                max: 1,
                description: "Slot morph"
            },
            {
                field: "harmonics",
                kind: "continuous",
                unit: "norm",
                min: 0,
                max: 1,
                description: "Analogue auxiliary detune/harmonics"
            },
            {
                field: "fmRatio",
                kind: "continuous",
                unit: "ratio",
                min: 0.25,
                max: 16,
                description: "FM modulator ratio"
            },
            {
                field: "fmIndex",
                kind: "continuous",
                unit: "index",
                min: 0,
                max: 12,
                description: "FM index"
            },
            {
                field: "fmFeedback",
                kind: "continuous",
                unit: "bipolar",
                min: -1,
                max: 1,
                description: "FM feedback"
            },
            {
                field: "path",
                kind: "enum",
                unit: "none",
                min: null,
                max: null,
                description: "Main/aux signal path"
            }
        ];
        for(let s = 0; s < 3; s++){
            for (const sf of slotFields){
                this.addControl({
                    path: `synth.slot${s}.${sf.field}`,
                    group: "instrument.synth",
                    label: `Synth slot ${s + 1} ${sf.field}`,
                    kind: sf.field === "path" ? "enum" : sf.kind,
                    unit: sf.unit,
                    min: sf.min,
                    max: sf.max,
                    step: sf.kind === "boolean" ? null : null,
                    options: sf.field === "path" ? [
                        "main",
                        "aux",
                        "both"
                    ] : null,
                    defaultValue: sf.field === "enabled" ? true : sf.field === "path" ? "main" : 0,
                    readOnly: false,
                    smoothingMs: 0,
                    description: `Slot ${s + 1} ${sf.description} (applies to active synth patch banks).`,
                    getValue: ()=>{
                        const banks = this.banksByPatch.get(this.activePatchId);
                        if (!banks) return sf.field === "enabled" ? false : sf.field === "path" ? "main" : 0;
                        const slot = banks[0].getSlot(s);
                        return slot[sf.field] ?? 0;
                    },
                    setValue: (v)=>{
                        const banks = this.banksByPatch.get(this.activePatchId);
                        if (!banks) return v;
                        let value;
                        if (sf.kind === "boolean") value = v === true || v === 1 || v === "true";
                        else if (sf.field === "path") {
                            if (v !== "main" && v !== "aux" && v !== "both") bad("INVALID_CONTROL", "path must be main, aux or both");
                            value = v;
                        } else value = Number(v);
                        for (const b of banks)b.setSlotField(s, sf.field, value);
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
            getValue: ()=>this.granularEnabled,
            setValue: (v)=>{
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
            getValue: ()=>this.granular.getState().frozen,
            setValue: (v)=>{
                this.granular.setFrozen(v === true || v === 1 || v === "true");
                return this.granular.getState().frozen;
            }
        });
        const gParams = [
            {
                name: "position",
                unit: "norm",
                min: 0,
                max: 1
            },
            {
                name: "sizeMs",
                unit: "ms",
                min: 5,
                max: 500
            },
            {
                name: "density",
                unit: "grains/s",
                min: 0.5,
                max: 100
            },
            {
                name: "pitchSemitones",
                unit: "semitones",
                min: -24,
                max: 24
            },
            {
                name: "positionSpread",
                unit: "norm",
                min: 0,
                max: 1
            },
            {
                name: "stereoSpread",
                unit: "norm",
                min: 0,
                max: 1
            },
            {
                name: "mix",
                unit: "norm",
                min: 0,
                max: 1
            }
        ];
        for (const gp of gParams){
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
                getValue: ()=>this.granular.getParameter(gp.name),
                setValue: (v)=>{
                    const x = clamp(Number(v), gp.min, gp.max);
                    this.granular.setParameter(gp.name, x);
                    return x;
                }
            });
        }
        const ro = (path, label, unit, kind, get, desc)=>{
            this.addControl({
                path,
                group: "status",
                label,
                kind,
                unit,
                min: null,
                max: null,
                step: null,
                options: null,
                defaultValue: get(),
                readOnly: true,
                smoothingMs: 0,
                description: desc,
                getValue: get,
                setValue: (v)=>v
            });
        };
        ro("status.sampleRate", "Device sample rate", "Hz", "integer", ()=>this.sampleRate, "AudioContext/engine sample rate.");
        ro("status.maxBlockFrames", "Max block frames", "frames", "integer", ()=>this.maxBlockFrames, "Prepared maximum render quantum.");
        ro("status.activeVoices", "Active voices", "count", "integer", ()=>this.activeNonTailCount(), "Currently sounding non-tail voices.");
        ro("status.suspended", "Suspended", "boolean", "boolean", ()=>this.suspended, "Renderer suspend state.");
        ro("status.muted", "Muted", "boolean", "boolean", ()=>this.muted, "Master mute state.");
        ro("status.activePatch", "Active patch", "enum", "enum", ()=>this.activePatchId, "Active instrument patch id.");
        for (const c of this.controls)this.controlByPath.set(c.path, c);
    }
    updateActiveVoices(fn) {
        for (const v of this.voices)if (v.active && !v.tailOnly && v.patchId === this.activePatchId) fn(v);
    }
    applyControlRaw(ctrl, value) {
        if (ctrl.readOnly) bad("READ_ONLY_CONTROL", `${ctrl.path} is read-only`);
        if (ctrl.kind === "boolean") {
            if (typeof value === "boolean") return ctrl.setValue(value);
            if (typeof value === "number" && (value === 0 || value === 1)) return ctrl.setValue(value === 1);
            if (value === "true") return ctrl.setValue(true);
            if (value === "false") return ctrl.setValue(false);
            bad("INVALID_CONTROL_VALUE", `${ctrl.path} expects boolean`);
        }
        if (ctrl.kind === "enum") {
            if (typeof value !== "string" || ctrl.options && !ctrl.options.includes(value)) bad("INVALID_CONTROL_VALUE", `${ctrl.path} expects one of ${(ctrl.options ?? []).join(", ")}`);
            return ctrl.setValue(value);
        }
        if (typeof value === "boolean") bad("INVALID_CONTROL_VALUE", `${ctrl.path} expects a number`);
        const num = typeof value === "number" ? value : Number(value);
        if (!Number.isFinite(num)) bad("INVALID_CONTROL_VALUE", `${ctrl.path} expects a finite number`);
        let v = num;
        if (ctrl.min !== null && v < ctrl.min) v = ctrl.min;
        if (ctrl.max !== null && v > ctrl.max) v = ctrl.max;
        if (ctrl.kind === "integer") v = Math.round(v);
        return ctrl.setValue(v);
    }
    describeControl(path) {
        const c = this.controlByPath.get(path);
        if (!c) bad("UNKNOWN_CONTROL", `unknown control '${path}'`);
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
        return Object.freeze(this.controls.map((c)=>this.describeControl(c.path)));
    }
    getControl(path) {
        const c = this.controlByPath.get(path);
        if (!c) bad("UNKNOWN_CONTROL", `unknown control '${path}'`);
        return c.getValue();
    }
    setControl(path, value) {
        const c = this.controlByPath.get(path);
        if (!c) bad("UNKNOWN_CONTROL", `unknown control '${path}'`);
        if (c.readOnly) bad("READ_ONLY_CONTROL", `${path} is read-only`);
        const before = c.getValue();
        let clamped = false;
        if (c.kind === "continuous" || c.kind === "integer") {
            const n = typeof value === "number" ? value : Number(value);
            if (Number.isFinite(n) && (c.min !== null && n < c.min || c.max !== null && n > c.max || c.kind === "integer" && Math.round(n) !== n)) clamped = true;
        }
        const after = this.applyControlRaw(c, value);
        return Object.freeze({
            ok: true,
            path,
            before,
            after,
            clamped
        });
    }
    getState() {
        let activeVoices = 0;
        let tailVoices = 0;
        for (const v of this.voices){
            if (v.active) {
                if (v.tailOnly) tailVoices++;
                else activeVoices++;
            }
        }
        const rackState = this.rack.getState();
        let queueMemory = this.queue.capacity * 160;
        void queueMemory;
        let memoryBytes = this.segL.byteLength + this.segR.byteLength + this.busL.byteLength + this.busR.byteLength + this.oscL.byteLength + this.oscR.byteLength + rackState.memoryBytes + this.granular.getState().memoryBytes + this.totalVoices * 256 + [
            ...this.sendBufs.values()
        ].reduce((a, b)=>a + b.left.byteLength + b.right.byteLength, 0) + [
            ...this.sampleAssets.values()
        ].reduce((a, b)=>a + b.samples.byteLength, 0);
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
            meters: Object.freeze({
                peakLeft: this.peakL,
                peakRight: this.peakR,
                rmsLeft: this.rmsL,
                rmsRight: this.rmsR,
                clippedSamples: this.clipped
            }),
            counts: Object.freeze({
                noteOns: this.noteOnCount,
                noteOffs: this.noteOffCount,
                steals: this.stealCount,
                chokes: this.chokeCount,
                panics: this.panicCount,
                droppedEvents: this.droppedEventCount,
                batchRejected: this.batchRejectedCount,
                safetyTransitions: this.safetyTransitionCount
            }),
            timing: Object.freeze({
                lastBlockFrames: this.lastBlockFrames,
                lastProcessMs: this.lastProcessMs
            })
        });
    }
}
const HARMONICS = Object.freeze([
    0.5,
    1.5,
    1,
    2,
    3,
    4,
    5,
    6,
    8
]);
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
    for (const v of map.values())return v;
    return undefined;
}
export function createRealtimeEngine(config) {
    return new RealtimeEngineImpl(config);
}
export * from "./baby-sound-realtime-events.js";
