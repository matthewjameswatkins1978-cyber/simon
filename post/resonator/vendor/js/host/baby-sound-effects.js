import { BabySoundError } from "../baby/sound/presets.js";
const bad = (code, msg)=>{
    throw new BabySoundError(code, msg);
};
const isInt = (x)=>typeof x === "number" && Number.isSafeInteger(x);
export const EFFECT_LIMITS = Object.freeze({
    minSampleRate: 8_000,
    maxSampleRate: 96_000,
    defaultSampleRate: 48_000,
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
const p = (name, label, unit, min, max, def, integer = false)=>Object.freeze({
        name,
        label,
        unit,
        min,
        max,
        default: def,
        integer
    });
export const EFFECT_DESCRIPTORS = Object.freeze([
    {
        type: "svf",
        label: "State-variable filter",
        processing: "stereo-to-stereo",
        parameters: [
            p("freqHz", "Cutoff", "Hz", 20, 16_000, 1_200),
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
        parameters: [
            p("cutoffHz", "High-pass cutoff", "Hz", 1, 200, 10)
        ],
        attribution: "Adapted from DaisySP DcBlock pattern (MIT, Electrosmith 2020).",
        notes: "One-pole DC-blocking high-pass with sample-rate-derived coefficient."
    },
    {
        type: "delay",
        label: "Feedback delay",
        processing: "stereo-to-stereo",
        parameters: [
            p("timeMs", "Delay time", "ms", 1, 2_000, 250),
            p("feedback", "Feedback", "norm", 0, 0.95, 0.35),
            p("toneHz", "Feedback low-pass", "Hz", 100, 12_000, 4_000)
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
            p("centerHz", "All-pass frequency", "Hz", 20, 8_000, 200),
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
        notes: "Cascaded 26-stage IIR subtract network, three-phase midroller softening and π/2 bridge rectifier warping. Host VST wrapper, SDK and dither removed; xorshift noise seeded deterministically."
    }
]);
const DESCRIPTOR_BY_TYPE = new Map(EFFECT_DESCRIPTORS.map((d)=>[
        d.type,
        d
    ]));
export function describeEffect(type) {
    const d = DESCRIPTOR_BY_TYPE.get(type);
    if (!d) bad("UNKNOWN_EFFECT", `unknown effect type '${type}'. Known: ${EFFECT_DESCRIPTORS.map((x)=>x.type).join(", ")}`);
    return d;
}
class BaseEffect {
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
    constructor(type, id, params){
        this.type = type;
        this.id = id;
        this.descriptor = describeEffect(type);
        this.params = {};
        for (const spec of this.descriptor.parameters)this.params[spec.name] = spec.default;
        if (params) {
            for (const [name, value] of Object.entries(params))this.setParameter(name, value);
        }
    }
    prepare(sampleRate, maxBlockFrames) {
        if (!Number.isFinite(sampleRate) || sampleRate < EFFECT_LIMITS.minSampleRate || sampleRate > EFFECT_LIMITS.maxSampleRate) {
            bad("INVALID_SAMPLE_RATE", `sampleRate must be in [${EFFECT_LIMITS.minSampleRate}, ${EFFECT_LIMITS.maxSampleRate}]`);
        }
        if (!isInt(maxBlockFrames) || maxBlockFrames < 1 || maxBlockFrames > EFFECT_LIMITS.maxBlockFrames) {
            bad("INVALID_BLOCK_SIZE", `maxBlockFrames must be integer in [1, ${EFFECT_LIMITS.maxBlockFrames}]`);
        }
        this.sampleRate = sampleRate;
        this.maxBlockFrames = maxBlockFrames;
        this.dryL = new Float32Array(maxBlockFrames);
        this.dryR = new Float32Array(maxBlockFrames);
        this.scratchR = new Float32Array(maxBlockFrames);
        this.prepareKernel(sampleRate, maxBlockFrames);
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
        const spec = this.descriptor.parameters.find((x)=>x.name === name);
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
        for(let i = 0; i < frames; i++){
            dryL[i] = left[i];
            if (isMono) {
                wetR[i] = left[i];
                dryR[i] = left[i];
            } else {
                dryR[i] = right[i];
            }
        }
        this.processStereoKernel(left, wetR, frames);
        const fadeSamples = Math.max(1, Math.round(EFFECT_LIMITS.bypassFadeMs / 1000 * this.sampleRate));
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
            for(let i = 0; i < frames; i++){
                if (bpG !== bypassTarget) {
                    bpG = bypassTarget > bpG ? Math.min(bypassTarget, bpG + bypassStep) : Math.max(bypassTarget, bpG - bypassStep);
                }
                const wet = 0.5 * (left[i] + wetR[i]);
                const dry = dryL[i];
                const g = mixG * bpG;
                left[i] = dry + (wet - dry) * g;
            }
        } else {
            for(let i = 0; i < frames; i++){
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
            parameters: Object.freeze({
                ...this.params
            })
        });
    }
}
class SvfEffect extends BaseEffect {
    fc = 1200;
    res = 0.4;
    drive = 0.5;
    mode = 0;
    st = {
        low: [
            0,
            0
        ],
        band: [
            0,
            0
        ],
        outLow: [
            0,
            0
        ],
        outHigh: [
            0,
            0
        ],
        outBand: [
            0,
            0
        ],
        outPeak: [
            0,
            0
        ],
        outNotch: [
            0,
            0
        ],
        freq: 0,
        damp: 0,
        driveCoef: 0
    };
    prepareKernel(_sr) {
        this.resetKernel();
    }
    resetKernel() {
        this.st.low = [
            0,
            0
        ];
        this.st.band = [
            0,
            0
        ];
        this.st.outLow = [
            0,
            0
        ];
        this.st.outHigh = [
            0,
            0
        ];
        this.st.outBand = [
            0,
            0
        ];
        this.st.outPeak = [
            0,
            0
        ];
        this.st.outNotch = [
            0,
            0
        ];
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
        const sr = this.sampleRate || 48_000;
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
        for(let ch = 0; ch < 2; ch++){
            const buf = ch === 0 ? left : right;
            let low = this.st.low[ch];
            let band = this.st.band[ch];
            for(let i = 0; i < frames; i++){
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
}
class DcBlockEffect extends BaseEffect {
    cutoff = 10;
    coeff = 0.997;
    x1 = [
        0,
        0
    ];
    y1 = [
        0,
        0
    ];
    prepareKernel(sr) {
        this.coeff = Math.exp(-2 * Math.PI * Math.min(this.cutoff, sr * 0.49) / sr);
    }
    resetKernel() {
        this.x1 = [
            0,
            0
        ];
        this.y1 = [
            0,
            0
        ];
        this.prepareKernel(this.sampleRate);
    }
    applyParameters() {
        this.cutoff = this.params.cutoffHz;
        this.coeff = Math.exp(-2 * Math.PI * Math.min(this.cutoff, this.sampleRate * 0.49) / this.sampleRate);
    }
    processStereoKernel(left, right, frames) {
        const c = this.coeff;
        for(let ch = 0; ch < 2; ch++){
            const buf = ch === 0 ? left : right;
            let xp = this.x1[ch];
            let yp = this.y1[ch];
            for(let i = 0; i < frames; i++){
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
}
class DelayEffect extends BaseEffect {
    timeMs = 250;
    feedback = 0.35;
    toneHz = 4000;
    delaySamples = 0;
    buffers = [
        new Float32Array(0),
        new Float32Array(0)
    ];
    writePos = [
        0,
        0
    ];
    lpState = [
        0,
        0
    ];
    lpCoeff = 0.5;
    mask = 0;
    prepareKernel(sr) {
        const size = 1 << Math.ceil(Math.log2(Math.max(8, Math.ceil(sr * EFFECT_LIMITS.maxDelaySeconds) + 4)));
        this.buffers = [
            new Float32Array(size),
            new Float32Array(size)
        ];
        this.mask = size - 1;
        this.resetKernel();
    }
    resetKernel() {
        this.buffers[0].fill(0);
        this.buffers[1].fill(0);
        this.writePos = [
            0,
            0
        ];
        this.lpState = [
            0,
            0
        ];
        this.applyParameters();
    }
    applyParameters() {
        this.timeMs = this.params.timeMs;
        this.feedback = this.params.feedback;
        this.toneHz = this.params.toneHz;
        const sr = this.sampleRate || 48_000;
        this.delaySamples = Math.max(1, Math.min(this.mask - 2, this.timeMs / 1000 * sr));
        this.lpCoeff = 1 - Math.exp(-2 * Math.PI * Math.min(this.toneHz, sr * 0.49) / sr);
    }
    processStereoKernel(left, right, frames) {
        const mask = this.mask;
        const d = this.delaySamples;
        const di = Math.floor(d);
        const frac = d - di;
        const c = this.lpCoeff;
        const fb = this.feedback;
        for(let ch = 0; ch < 2; ch++){
            const buf = ch === 0 ? left : right;
            const line = this.buffers[ch];
            let wp = this.writePos[ch];
            let lp = this.lpState[ch];
            for(let i = 0; i < frames; i++){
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
        return this.timeMs / 1000 * (1 + Math.min(8, this.feedback * 8));
    }
    kernelMemoryBytes() {
        return this.buffers[0].byteLength + this.buffers[1].byteLength;
    }
}
function daisyDelayInit(size) {
    return {
        line: new Float32Array(size),
        mask: size - 1,
        writePtr: 0,
        delayInt: 1,
        delayFrac: 0
    };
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
class ChorusEffect extends BaseEffect {
    rateHz = 0.3;
    depth = 0.9;
    delayMs = 6.025;
    feedback = 0.2;
    pan = [
        0.25,
        0.75
    ];
    engines = [];
    sampleRateLocal = 48_000;
    prepareKernel(sr) {
        this.sampleRateLocal = sr;
        const size = 1 << Math.ceil(Math.log2(Math.max(8, Math.ceil(sr * 0.05) + 8)));
        this.engines = [
            0,
            1
        ].map(()=>({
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
        for (const e of this.engines){
            daisyDelayReset(e.del);
            e.lfoPhase = 0;
        }
        this.applyParameters();
    }
    applyParameters() {
        const sr = this.sampleRateLocal || this.sampleRate || 48_000;
        this.rateHz = this.params.rateHz;
        this.depth = this.params.depth;
        this.delayMs = this.params.delayMs;
        this.feedback = this.params.feedback;
        this.pan = [
            this.params.panL,
            this.params.panR
        ];
        for (const e of this.engines){
            e.delaySamples = Math.max(0.1, this.delayMs) * 0.001 * sr;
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
        for(let i = 0; i < frames; i++){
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
        return this.engines.reduce((a, e)=>a + e.del.line.byteLength, 0);
    }
}
class PhaserEffect extends BaseEffect {
    poles = 4;
    rateHz = 0.3;
    depth = 0.9;
    centerHz = 200;
    feedback = 0.2;
    engines = [];
    sampleRateLocal = 48_000;
    maxDelaySize = 0;
    prepareKernel(sr) {
        this.sampleRateLocal = sr;
        this.maxDelaySize = 1 << Math.ceil(Math.log2(Math.max(8, Math.ceil(sr * 0.05) + 8)));
        this.engines = Array.from({
            length: 16
        }, ()=>({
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
        for (const e of this.engines){
            daisyDelayReset(e.del);
            e.lfoPhase = 0;
            e.delTime = 0;
            e.lastSample = 0;
        }
        this.applyParameters();
    }
    applyParameters() {
        const sr = this.sampleRateLocal || this.sampleRate || 48_000;
        this.poles = this.params.poles;
        this.rateHz = this.params.rateHz;
        this.depth = this.params.depth;
        this.centerHz = this.params.centerHz;
        this.feedback = this.params.feedback;
        for (const e of this.engines){
            e.apFreq = Math.max(0, Math.min(20_000, this.centerHz));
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
        const sr = this.sampleRateLocal || this.sampleRate || 48_000;
        const onePoleCoeff = Math.min(0.25, Math.max(1e-5, 0.0001));
        for(let ch = 0; ch < 2; ch++){
            const buf = ch === 0 ? left : right;
            for(let i = 0; i < frames; i++){
                const input = buf[i];
                let sig = 0;
                for(let k = 0; k < poles; k++){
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
        return this.engines.reduce((a, e)=>a + e.del.line.byteLength, 0);
    }
}
function dattorroDelayInit(delay) {
    const d = Math.max(1, Math.round(delay));
    const size = 1 << Math.ceil(Math.log2(Math.max(2, d + 32)));
    return {
        buffer: new Float64Array(size),
        mask: size - 1,
        readOffset: [
            size - d,
            0,
            0,
            0
        ]
    };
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
class ReverbEffect extends BaseEffect {
    scale = 1;
    maxPreDelay = 4800;
    preDelay;
    inDiffusion = [];
    decayDiffusion1 = [];
    preDampingDelay = [];
    decayDiffusion2 = [];
    postDampingDelay = [];
    preFilter = 0;
    damping = [
        0,
        0
    ];
    t = 0;
    preDelaySamples = 480;
    outputGain = 0.6;
    initialOffsets = [];
    allDelays() {
        return [
            this.preDelay,
            ...this.inDiffusion,
            ...this.decayDiffusion1,
            ...this.preDampingDelay,
            ...this.decayDiffusion2,
            ...this.postDampingDelay
        ];
    }
    prepareKernel(sr) {
        this.scale = sr / 48_000;
        this.maxPreDelay = Math.max(8, Math.round(4800 * this.scale));
        const s = this.scale;
        this.preDelay = dattorroDelayInit(this.maxPreDelay);
        this.inDiffusion = [
            142,
            107,
            379,
            277
        ].map((d)=>dattorroDelayInit(d * s));
        this.decayDiffusion1 = [
            672,
            908
        ].map((d)=>dattorroDelayInit(d * s));
        this.preDampingDelay = [
            4453,
            4217
        ].map((d)=>dattorroDelayInit(d * s));
        dattorroSetTap(this.preDampingDelay[0], 1, 353 * s);
        dattorroSetTap(this.preDampingDelay[0], 2, 3627 * s);
        dattorroSetTap(this.preDampingDelay[0], 3, 1990 * s);
        dattorroSetTap(this.preDampingDelay[1], 1, 266 * s);
        dattorroSetTap(this.preDampingDelay[1], 2, 2974 * s);
        dattorroSetTap(this.preDampingDelay[1], 3, 2111 * s);
        this.decayDiffusion2 = [
            1800,
            2656
        ].map((d)=>dattorroDelayInit(d * s));
        dattorroSetTap(this.decayDiffusion2[0], 1, 187 * s);
        dattorroSetTap(this.decayDiffusion2[0], 2, 1228 * s);
        dattorroSetTap(this.decayDiffusion2[1], 1, 335 * s);
        dattorroSetTap(this.decayDiffusion2[1], 2, 1913 * s);
        this.postDampingDelay = [
            3720,
            3163
        ].map((d)=>dattorroDelayInit(d * s));
        dattorroSetTap(this.postDampingDelay[0], 1, 1066 * s);
        dattorroSetTap(this.postDampingDelay[0], 2, 2673 * s);
        dattorroSetTap(this.postDampingDelay[1], 1, 121 * s);
        dattorroSetTap(this.postDampingDelay[1], 2, 1996 * s);
        this.t = 0;
        this.preFilter = 0;
        this.damping = [
            0,
            0
        ];
        this.applyParameters();
        this.initialOffsets = this.allDelays().map((d)=>[
                ...d.readOffset
            ]);
        this.resetKernel();
    }
    resetKernel() {
        const delays = this.allDelays();
        for(let i = 0; i < delays.length; i++){
            delays[i].buffer.fill(0);
            if (this.initialOffsets[i]) delays[i].readOffset = [
                ...this.initialOffsets[i]
            ];
        }
        this.preFilter = 0;
        this.damping = [
            0,
            0
        ];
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
        const p = this.params;
        const decay = p.decay;
        const decayDiffusion2 = Math.max(0.25, Math.min(0.5, decay + 0.15));
        if ((this.t & 0x07ff) === 0) {
            if (this.t < 1 << 15) {
                this.decayDiffusion1[0].readOffset[0] = this.decayDiffusion1[0].readOffset[0] - 1;
                this.decayDiffusion1[1].readOffset[0] = this.decayDiffusion1[1].readOffset[0] - 1;
            } else {
                this.decayDiffusion1[0].readOffset[0] = this.decayDiffusion1[0].readOffset[0] + 1;
                this.decayDiffusion1[1].readOffset[0] = this.decayDiffusion1[1].readOffset[0] + 1;
            }
        }
        let x = dattorroProcessDelay(this.preDelay, this.t, inSample);
        this.preFilter += (x - this.preFilter) * p.preFilter;
        x = this.preFilter;
        x = dattorroAllpass(this.inDiffusion[0], this.t, p.inputDiffusion1, x);
        x = dattorroAllpass(this.inDiffusion[1], this.t, p.inputDiffusion1, x);
        x = dattorroAllpass(this.inDiffusion[2], this.t, p.inputDiffusion2, x);
        x = dattorroAllpass(this.inDiffusion[3], this.t, p.inputDiffusion2, x);
        for(let i = 0; i < 2; i++){
            let x1 = x + dattorroRead(this.postDampingDelay[1 - i], 0, this.t) * decay;
            x1 = dattorroAllpass(this.decayDiffusion1[i], this.t, -p.decayDiffusion, x1);
            x1 = dattorroProcessDelay(this.preDampingDelay[i], this.t, x1);
            this.damping[i] = this.damping[i] + (x1 - this.damping[i]) * p.damping;
            x1 = this.damping[i] * decay;
            x1 = dattorroAllpass(this.decayDiffusion2[i], this.t, decayDiffusion2, x1);
            dattorroWrite(this.postDampingDelay[i], this.t, x1);
        }
        this.t = this.t + 1 & 0xffff;
        const leftOut = dattorroRead(this.preDampingDelay[1], 1, this.t) + dattorroRead(this.preDampingDelay[1], 2, this.t) - dattorroRead(this.decayDiffusion2[1], 2, this.t) + dattorroRead(this.postDampingDelay[1], 2, this.t) - dattorroRead(this.preDampingDelay[0], 3, this.t) - dattorroRead(this.decayDiffusion2[0], 1, this.t) + dattorroRead(this.postDampingDelay[0], 1, this.t);
        const rightOut = dattorroRead(this.preDampingDelay[0], 1, this.t) + dattorroRead(this.preDampingDelay[0], 2, this.t) - dattorroRead(this.decayDiffusion2[0], 2, this.t) + dattorroRead(this.postDampingDelay[0], 2, this.t) - dattorroRead(this.preDampingDelay[1], 3, this.t) - dattorroRead(this.decayDiffusion2[1], 1, this.t) + dattorroRead(this.postDampingDelay[1], 1, this.t);
        return [
            leftOut * 0.1 * this.outputGain,
            rightOut * 0.1 * this.outputGain
        ];
    }
    processStereoKernel(left, right, frames) {
        for(let i = 0; i < frames; i++){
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
        const all = [
            this.preDelay,
            ...this.inDiffusion,
            ...this.decayDiffusion1,
            ...this.preDampingDelay,
            ...this.decayDiffusion2,
            ...this.postDampingDelay
        ];
        return all.reduce((a, d)=>a + d.buffer.byteLength, 0);
    }
}
class DynamicsEffect extends BaseEffect {
    mode = 0;
    thr = 0.25;
    rat = 0.5;
    trim = 1.585;
    att = 0.434;
    rel = 0.000224;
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
        const sr = this.sampleRate || 48_000;
        const p = this.params;
        let rat = 2.5 * p.ratio - 0.5;
        let mode = 0;
        if (rat > 1.0) {
            rat = 1 + 16 * (rat - 1) * (rat - 1);
            mode = 1;
        }
        if (rat < 0.0) {
            rat = 0.6 * rat;
            mode = 1;
        }
        const thr = Math.pow(10, 2 * p.threshold - 2);
        const trim = Math.pow(10, 2 * p.output);
        const att = Math.pow(10, -0.002 - 2 * p.attack);
        const rel = Math.pow(10, -2 - 3 * p.release);
        let lthr;
        if (p.limiter > 0.98) lthr = 0;
        else {
            lthr = 0.99 * Math.pow(10, Math.trunc(30 * p.limiter - 20) / 20);
            mode = 1;
        }
        let xthr;
        if (p.gateThreshold < 0.02) xthr = 0;
        else {
            xthr = Math.pow(10, 3 * p.gateThreshold - 3);
            mode = 1;
        }
        const xrat = 1 - Math.pow(10, -2 - 3.3 * p.gateRelease);
        const gatt = Math.pow(10, -0.002 - 3 * p.gateAttack);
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
        const lth = this.lthr === 0 ? 1000 : this.lthr;
        const xth = this.xthr;
        const ga = gatt;
        const dry = this.dry;
        if (this.mode) {
            for(let i = 0; i < frames; i++){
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
            for(let i = 0; i < frames; i++){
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
}
class LeslieEffect extends BaseEffect {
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
    localSr = 48_000;
    prepareKernel(sr) {
        this.localSr = sr;
        this.ringSpan = Math.max(16, Math.round(200 * (sr / 48_000)));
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
        const sr = this.localSr || this.sampleRate || 48_000;
        const ifs = 1 / sr;
        const p = this.params;
        const spd = 2 * Math.PI * ifs * 2 * p.rate;
        this.filo = 1 - Math.pow(10, p.crossover * (2.27 - 0.54 * p.crossover) - 1.92);
        let lset;
        let hset;
        if (p.speed < 0.5) {
            if (p.speed < 0.1) {
                lset = 0;
                hset = 0;
                this.lmom = 0.12;
                this.hmom = 0.10;
            } else {
                lset = 0.49;
                hset = 0.66;
                this.lmom = 0.27;
                this.hmom = 0.18;
            }
        } else {
            lset = 5.31;
            hset = 6.40;
            this.lmom = 0.14;
            this.hmom = 0.09;
        }
        this.hmom = Math.pow(10, -ifs / this.hmom);
        this.lmom = Math.pow(10, -ifs / this.lmom);
        this.hsetRaw = hset * spd;
        this.lsetRaw = lset * spd;
        this.gain = 0.4 * Math.pow(10, 2 * p.output - 1);
        this.lwid = p.lowWidth * p.lowWidth;
        this.llev = this.gain * 0.9 * p.lowThrob * p.lowThrob;
        this.hwid = p.hiWidth * p.hiWidth;
        this.hdep = p.hiDepth * p.hiDepth * sr / 760;
        this.hlev = this.gain * 0.9 * p.hiThrob * p.hiThrob;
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
        for(let i = 0; i < frames; i++){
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
}
class TapeEffect extends BaseEffect {
    iirL = new Float64Array(26);
    iirR = new Float64Array(26);
    midL = new Float64Array(3);
    midR = new Float64Array(3);
    flip = 1;
    fpdL = 0x9e3779b9;
    fpdR = 0x85ebca6b;
    localSr = 48_000;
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
        this.fpdL = 0x9e3779b9;
        this.fpdR = 0x85ebca6b;
    }
    applyParameters() {}
    processStereoKernel(left, right, frames) {
        const sr = this.localSr || this.sampleRate || 48_000;
        const overallscale = sr / 44_100;
        const inputGain = this.params.drive * 2;
        const soften = this.params.soften;
        const rollAmount = (1 - soften) / overallscale;
        const iirAmount = 0.004 * (1 - this.params.tone) / overallscale;
        const altAmount = 1 - iirAmount;
        const outputGain = this.params.output * 2;
        for(let i = 0; i < frames; i++){
            let inL = left[i];
            let inR = right[i];
            const dryL = inL;
            const dryR = inR;
            if (Math.abs(inL) < 1.18e-23) inL = this.fpdL * 1.18e-17;
            if (Math.abs(inR) < 1.18e-23) inR = this.fpdR * 1.18e-17;
            if (inputGain !== 1) {
                inL *= inputGain;
                inR *= inputGain;
            }
            const fL = this.fpdL >>> 0;
            const fR = this.fpdR >>> 0;
            const randyL = fL / 0xffffffff * soften;
            const invrandyL = 1 - randyL;
            const randyLHalf = randyL / 2;
            const randyR = fR / 0xffffffff * soften;
            const invrandyR = 1 - randyR;
            const randyRHalf = randyR / 2;
            let tL = inL;
            let subL = 0;
            for(let k = 0; k < 26; k++){
                const s = this.iirL[k] * altAmount + tL * iirAmount;
                this.iirL[k] = s;
                tL -= s;
                subL += s;
            }
            let tR = inR;
            let subR = 0;
            for(let k = 0; k < 26; k++){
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
}
export function createEffect(spec) {
    if (!spec || typeof spec !== "object") bad("INVALID_EFFECT", "effect spec must be an object");
    const descriptor = describeEffect(spec.type);
    const id = spec.id ?? spec.type;
    let effect;
    switch(spec.type){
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
    if (spec.mix !== undefined) fx.setMix(spec.mix);
    if (spec.bypass !== undefined) fx.setBypass(spec.bypass);
    return fx;
}
function prepareChain(specs, sampleRate, maxBlockFrames) {
    if (!specs) return [];
    if (specs.length > EFFECT_LIMITS.maxEffectsPerRack) bad("RACK_LIMIT", `chain exceeds ${EFFECT_LIMITS.maxEffectsPerRack} effects`);
    return specs.map((s)=>{
        const fx = createEffect(s);
        fx.prepare(sampleRate, maxBlockFrames);
        return fx;
    });
}
export function createEffectsRack(config) {
    if (!config || typeof config !== "object") bad("INVALID_RACK", "rack config must be an object");
    const sr = config.sampleRate;
    const maxBlock = config.maxBlockFrames;
    if (!Number.isFinite(sr) || sr < EFFECT_LIMITS.minSampleRate || sr > EFFECT_LIMITS.maxSampleRate) bad("INVALID_SAMPLE_RATE", "rack sampleRate out of bounds");
    if (!isInt(maxBlock) || maxBlock < 1 || maxBlock > EFFECT_LIMITS.maxBlockFrames) bad("INVALID_BLOCK_SIZE", "rack maxBlockFrames out of bounds");
    const inserts = new Map();
    for (const [channel, chain] of Object.entries(config.inserts ?? {}))inserts.set(channel, prepareChain(chain, sr, maxBlock));
    const pre = prepareChain(config.pre, sr, maxBlock);
    const post = prepareChain(config.post, sr, maxBlock);
    const sends = new Map();
    for (const [name, send] of Object.entries(config.sends ?? {})){
        const mix = send.returnMix ?? 0.5;
        if (!Number.isFinite(mix) || mix < 0 || mix > 2) bad("INVALID_PARAMETER", "send returnMix must be in [0,2]");
        sends.set(name, {
            chain: prepareChain(send.chain, sr, maxBlock),
            returnMix: mix
        });
    }
    const parallel = (config.parallel?.branches ?? []).map((b)=>{
        const gain = b.gain ?? 1;
        if (!Number.isFinite(gain) || gain < 0 || gain > 2) bad("INVALID_PARAMETER", "parallel branch gain must be in [0,2]");
        return Object.freeze({
            id: b.id,
            chain: prepareChain(b.chain, sr, maxBlock),
            gain
        });
    });
    const parallelDry = config.parallel?.dry ?? 1;
    if (!Number.isFinite(parallelDry) || parallelDry < 0 || parallelDry > 2) bad("INVALID_PARAMETER", "parallel dry must be in [0,2]");
    const master = prepareChain(config.master, sr, maxBlock);
    const totalEffects = [
        ...inserts.values()
    ].reduce((a, c)=>a + c.length, 0) + pre.length + post.length + [
        ...sends.values()
    ].reduce((a, s)=>a + s.chain.length, 0) + parallel.reduce((a, b)=>a + b.chain.length, 0) + master.length;
    if (totalEffects > EFFECT_LIMITS.maxEffectsPerRack) bad("RACK_LIMIT", `rack exceeds ${EFFECT_LIMITS.maxEffectsPerRack} total effects`);
    const scratchL = new Float32Array(maxBlock);
    const scratchR = new Float32Array(maxBlock);
    const parallelDryL = new Float32Array(maxBlock);
    const parallelDryR = new Float32Array(maxBlock);
    const parallelAccL = new Float32Array(maxBlock);
    const parallelAccR = new Float32Array(maxBlock);
    const runChain = (chain, block)=>{
        for (const fx of chain)fx.process(block.left, block.right, block.frames);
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
        processInsert (channelId, block) {
            const chain = inserts.get(channelId);
            if (chain) runChain(chain, block);
        },
        processPre (block) {
            runChain(pre, block);
        },
        processPost (block) {
            runChain(post, block);
        },
        processSend (sendId, input, wetOut) {
            const send = sends.get(sendId);
            if (!send) bad("UNKNOWN_SEND", `no send named '${sendId}'`);
            const frames = input.frames;
            if (wetOut.frames !== frames) bad("INVALID_BLOCK", "input and wetOut frames must match");
            if (input === wetOut) bad("INVALID_BLOCK", "send input and wetOut must be distinct blocks");
            for(let i = 0; i < frames; i++){
                const l = input.left[i];
                const r = input.right === null ? l : input.right[i];
                wetOut.left[i] = l * send.returnMix;
                if (wetOut.right !== null) wetOut.right[i] = r * send.returnMix;
            }
            runChain(send.chain, wetOut);
        },
        processParallel (block) {
            const frames = block.frames;
            if (frames > maxBlock) bad("INVALID_BLOCK", "block frames exceed rack maxBlockFrames");
            const hasRight = block.right !== null;
            for(let i = 0; i < frames; i++){
                parallelDryL[i] = block.left[i];
                if (hasRight) parallelDryR[i] = block.right[i];
                parallelAccL[i] = 0;
                parallelAccR[i] = 0;
            }
            for (const branch of parallel){
                for(let i = 0; i < frames; i++){
                    scratchL[i] = block.left[i];
                    if (hasRight) scratchR[i] = block.right[i];
                }
                runChain(branch.chain, {
                    left: scratchL,
                    right: hasRight ? scratchR : null,
                    frames
                });
                for(let i = 0; i < frames; i++){
                    parallelAccL[i] = parallelAccL[i] + scratchL[i] * branch.gain;
                    if (hasRight) parallelAccR[i] = parallelAccR[i] + scratchR[i] * branch.gain;
                }
            }
            for(let i = 0; i < frames; i++){
                block.left[i] = parallelDryL[i] * parallelDry + parallelAccL[i];
                if (hasRight) block.right[i] = parallelDryR[i] * parallelDry + parallelAccR[i];
            }
        },
        processMaster (block) {
            runChain(master, block);
        },
        processFull (channelId, block) {
            rack.processInsert(channelId, block);
            rack.processPre(block);
            rack.processPost(block);
            rack.processMaster(block);
        },
        getState () {
            const all = [
                ...[
                    ...inserts.values()
                ].flat(),
                ...pre,
                ...post,
                ...[
                    ...sends.values()
                ].flatMap((s)=>s.chain),
                ...parallel.flatMap((b)=>b.chain),
                ...master
            ];
            let memoryBytes = 0;
            let totalLatency = 0;
            let maxTail = 0;
            for (const fx of all){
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
                stages: Object.freeze([
                    "inserts",
                    "pre",
                    "post",
                    "sends",
                    "parallel",
                    "master"
                ])
            });
        }
    };
    return rack;
}
