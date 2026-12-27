import { BabySoundError } from "../baby/sound/presets.js";
import { fftRadix2 } from "./audio-synth.js";
const bad = (code, msg)=>{
    throw new BabySoundError(code, msg);
};
const isInt = (x)=>typeof x === "number" && Number.isSafeInteger(x);
export const OSCILLATOR_LIMITS = Object.freeze({
    minSampleRate: 8_000,
    maxSampleRate: 96_000,
    defaultSampleRate: 48_000,
    maxBlockFrames: 8192,
    maxSlots: 3,
    tableSize: 1024,
    maxUserTableSamples: 16_384,
    minFrequencyHz: 1,
    maxFrequencyRatioNyquist: 0.45,
    maxDetuneCents: 4_800,
    maxFmRatio: 16,
    maxFmIndex: 12,
    maxMorphTables: 5
});
const TABLE_SIZE = OSCILLATOR_LIMITS.tableSize;
const MIP_MAX_HARMONICS = Object.freeze([
    1,
    2,
    4,
    8,
    16,
    32,
    64,
    128,
    256
]);
const BUILTIN_ORDER = Object.freeze([
    "sine",
    "triangle",
    "saw",
    "square",
    "organ"
]);
let builtinCache = null;
function harmonicAmplitude(id, h) {
    switch(id){
        case "sine":
            return h === 1 ? 1 : 0;
        case "triangle":
            return h % 2 === 1 ? ((h - 1) / 2 % 2 === 0 ? 1 : -1) / (h * h) : 0;
        case "saw":
            return 1 / h;
        case "square":
            return h % 2 === 1 ? 1 / h : 0;
        case "organ":
            {
                const levels = {
                    1: 0.45,
                    2: 1,
                    3: 0.55,
                    4: 0.6,
                    5: 0.2,
                    6: 0.45,
                    8: 0.3
                };
                return levels[h] ?? 0;
            }
        default:
            return 0;
    }
}
function buildBuiltinTables() {
    if (builtinCache) return builtinCache;
    const tables = [];
    for (const id of BUILTIN_ORDER){
        const mips = [];
        for (const maxH of MIP_MAX_HARMONICS){
            const table = new Float32Array(TABLE_SIZE);
            let peak = 0;
            for(let h = 1; h <= maxH; h++){
                const amp = harmonicAmplitude(id, h);
                if (amp === 0) continue;
                for(let i = 0; i < TABLE_SIZE; i++){
                    table[i] = table[i] + amp * Math.sin(2 * Math.PI * h * i / TABLE_SIZE);
                }
            }
            for(let i = 0; i < TABLE_SIZE; i++)peak = Math.max(peak, Math.abs(table[i]));
            if (peak > 0) for(let i = 0; i < TABLE_SIZE; i++)table[i] = table[i] / peak;
            mips.push(table);
        }
        tables.push(Object.freeze({
            id,
            mips: Object.freeze(mips)
        }));
    }
    builtinCache = Object.freeze(tables);
    return builtinCache;
}
function resampleToTable(input, size = TABLE_SIZE) {
    if (!input || typeof input.length !== "number" || input.length < 2 || input.length > OSCILLATOR_LIMITS.maxUserTableSamples) {
        bad("INVALID_WAVETABLE", `user wavetable must have 2..${OSCILLATOR_LIMITS.maxUserTableSamples} finite samples`);
    }
    const out = new Float32Array(size);
    let peak = 0;
    for(let i = 0; i < input.length; i++){
        if (!Number.isFinite(input[i])) bad("INVALID_WAVETABLE", `user wavetable contains non-finite value at ${i}`);
    }
    for(let i = 0; i < size; i++){
        const pos = i / size * input.length;
        const i0 = Math.floor(pos) % input.length;
        const i1 = (i0 + 1) % input.length;
        const frac = pos - Math.floor(pos);
        const v = input[i0] * (1 - frac) + input[i1] * frac;
        out[i] = v;
        peak = Math.max(peak, Math.abs(v));
    }
    if (peak > 0) for(let i = 0; i < size; i++)out[i] = out[i] / peak;
    return out;
}
function buildUserTableMips(table) {
    const n = table.length;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for(let i = 0; i < n; i++)re[i] = table[i];
    fftRadix2(re, im);
    const mips = [];
    for (const maxH of MIP_MAX_HARMONICS){
        const r = new Float64Array(n);
        const i2 = new Float64Array(n);
        r[0] = re[0];
        i2[0] = 0;
        for(let k = 1; k < n / 2; k++){
            if (k <= maxH) {
                r[k] = re[k];
                i2[k] = im[k];
                r[n - k] = re[k];
                i2[n - k] = -im[k];
            }
        }
        fftRadix2(r, i2);
        const out = new Float32Array(n);
        for(let i = 0; i < n; i++)out[i] = r[i] / n;
        mips.push(out);
    }
    return Object.freeze(mips);
}
function norm01(name, value, def) {
    if (value === undefined) return def;
    if (typeof value !== "number" || !Number.isFinite(value)) bad("INVALID_PARAMETER", `${name} must be finite`);
    const v = value;
    return Math.max(0, Math.min(1, v));
}
function normRange(name, value, min, max, def) {
    if (value === undefined) return def;
    if (typeof value !== "number" || !Number.isFinite(value)) bad("INVALID_PARAMETER", `${name} must be finite`);
    const v = value;
    return Math.max(min, Math.min(max, v));
}
function normalizeSlot(config) {
    if (config === undefined) {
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
    if (!config || typeof config !== "object") bad("INVALID_OSCILLATOR", "slot config must be an object");
    const type = config.type;
    if (type !== "analog" && type !== "fm" && type !== "wavetable" && type !== "noise") bad("INVALID_OSCILLATOR", `unknown oscillator type '${String(type)}'`);
    const phaseOffset = normRange("phaseOffset", config.phaseOffset, 0, 1, 0);
    const phaseOffsetRight = normRange("phaseOffsetRight", config.phaseOffsetRight, 0, 1, phaseOffset);
    const pan = normRange("pan", config.pan, -1, 1, 0);
    const path = config.path ?? "main";
    if (path !== "main" && path !== "aux" && path !== "both") bad("INVALID_OSCILLATOR", "path must be main, aux or both");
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
        if (config.wavetable !== undefined) {
            if (typeof config.wavetable === "string") {
                if (!BUILTIN_ORDER.includes(config.wavetable)) bad("INVALID_WAVETABLE", `unknown builtin wavetable '${config.wavetable}'. Known: ${BUILTIN_ORDER.join(", ")}`);
                return {
                    ...base,
                    wavetableKind: "builtin",
                    wavetableId: config.wavetable
                };
            }
            const table = resampleToTable(config.wavetable);
            return {
                ...base,
                wavetableKind: "user",
                userMips: buildUserTableMips(table)
            };
        }
        return {
            ...base,
            wavetableKind: "morph"
        };
    }
    return {
        ...base,
        wavetableKind: "morph"
    };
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
function xorshiftSigned(x) {
    const v = xorshift32(x || 0x9e3779b9);
    return v / 0xffffffff * 2 - 1;
}
const DETUNE_INTERVALS = Object.freeze([
    0,
    7.01,
    12.01,
    19.01,
    24.01
]);
function computeAuxDetuneCents(harmonics) {
    let detune = Math.max(-1, Math.min(1, 2.05 * harmonics - 1.025));
    const sign = detune < 0 ? -1 : 1;
    detune = detune * sign * 3.9999;
    const i = Math.max(0, Math.min(3, Math.floor(detune)));
    const f = detune - i;
    const squash = (x)=>x * x * (3 - 2 * x);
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
    for(let i = 0; i < MIP_MAX_HARMONICS.length; i++){
        if (MIP_MAX_HARMONICS[i] <= maxHarmonic) idx = i;
    }
    return mips[idx];
}
export function createOscillatorBank(config) {
    if (!config || typeof config !== "object") bad("INVALID_OSCILLATOR", "oscillator bank config must be an object");
    let sampleRate = config.sampleRate;
    let maxBlockFrames = config.maxBlockFrames;
    if (!Number.isFinite(sampleRate) || sampleRate < OSCILLATOR_LIMITS.minSampleRate || sampleRate > OSCILLATOR_LIMITS.maxSampleRate) bad("INVALID_SAMPLE_RATE", "sampleRate out of bounds");
    if (!isInt(maxBlockFrames) || maxBlockFrames < 1 || maxBlockFrames > OSCILLATOR_LIMITS.maxBlockFrames) bad("INVALID_BLOCK_SIZE", "maxBlockFrames out of bounds");
    const seed = (config.seed ?? 1) >>> 0;
    let masterGain = normRange("masterGain", config.masterGain, 0, 2, 1);
    const slotsCfg = config.slots ?? [];
    if (slotsCfg.length > OSCILLATOR_LIMITS.maxSlots) bad("OSCILLATOR_LIMIT", `bank supports at most ${OSCILLATOR_LIMITS.maxSlots} slots`);
    const runtimes = [];
    let prepared = false;
    const makeRuntime = (index, cfg)=>({
            cfg,
            phaseL: cfg.phaseOffset % 1,
            phaseR: cfg.phaseOffsetRight % 1,
            auxPhaseL: cfg.phaseOffset % 1,
            auxPhaseR: cfg.phaseOffsetRight % 1,
            modPhaseL: cfg.phaseOffset % 1,
            modPhaseR: cfg.phaseOffsetRight % 1,
            prevSampleL: 0,
            prevSampleR: 0,
            noiseStateL: (seed ^ Math.imul(0x9e3779b9, index + 1)) >>> 0 || 0x9e3779b9,
            noiseStateR: (seed ^ 0x85ebca6b ^ Math.imul(0x9e3779b9, index + 1)) >>> 0 || 0x85ebca6b,
            noiseLpL: 0,
            noiseLpR: 0,
            subPhaseL: cfg.phaseOffset % 1,
            subPhaseR: cfg.phaseOffsetRight % 1
        });
    for(let i = 0; i < OSCILLATOR_LIMITS.maxSlots; i++){
        const cfg = normalizeSlot(slotsCfg[i]);
        runtimes.push(makeRuntime(i, cfg));
    }
    const bank = {
        config,
        setSlot (index, cfg) {
            if (!isInt(index) || index < 0 || index >= OSCILLATOR_LIMITS.maxSlots) bad("INVALID_SLOT", `slot index must be 0..${OSCILLATOR_LIMITS.maxSlots - 1}`);
            const norm = normalizeSlot(cfg);
            runtimes[index] = makeRuntime(index, norm);
        },
        getSlot (index) {
            if (!isInt(index) || index < 0 || index >= OSCILLATOR_LIMITS.maxSlots) bad("INVALID_SLOT", `slot index must be 0..${OSCILLATOR_LIMITS.maxSlots - 1}`);
            const c = runtimes[index].cfg;
            return Object.freeze({
                ...c
            });
        },
        prepare (sr, maxBlock) {
            if (!Number.isFinite(sr) || sr < OSCILLATOR_LIMITS.minSampleRate || sr > OSCILLATOR_LIMITS.maxSampleRate) bad("INVALID_SAMPLE_RATE", "sampleRate out of bounds");
            if (!isInt(maxBlock) || maxBlock < 1 || maxBlock > OSCILLATOR_LIMITS.maxBlockFrames) bad("INVALID_BLOCK_SIZE", "maxBlockFrames out of bounds");
            sampleRate = sr;
            maxBlockFrames = maxBlock;
            buildBuiltinTables();
            prepared = true;
            bank.reset();
        },
        reset () {
            for(let i = 0; i < runtimes.length; i++){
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
                rt.noiseStateL = (seed ^ Math.imul(0x9e3779b9, i + 1)) >>> 0 || 0x9e3779b9;
                rt.noiseStateR = (seed ^ 0x85ebca6b ^ Math.imul(0x9e3779b9, i + 1)) >>> 0 || 0x85ebca6b;
                rt.noiseLpL = 0;
                rt.noiseLpR = 0;
                rt.subPhaseL = cfg.phaseOffset % 1;
                rt.subPhaseR = cfg.phaseOffsetRight % 1;
            }
        },
        setSlotField (index, field, value) {
            if (!isInt(index) || index < 0 || index >= OSCILLATOR_LIMITS.maxSlots) bad("INVALID_SLOT", `slot index must be 0..${OSCILLATOR_LIMITS.maxSlots - 1}`);
            const cfg = runtimes[index].cfg;
            switch(field){
                case "enabled":
                    if (typeof value !== "boolean") bad("INVALID_PARAMETER", "enabled must be boolean");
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
                    if (value !== "main" && value !== "aux" && value !== "both") bad("INVALID_PARAMETER", "path must be main, aux or both");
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
                    bad("INVALID_PARAMETER", `unknown oscillator slot field '${String(field)}'`);
            }
        },
        renderBlock (frequencyHz, main, frames, aux) {
            if (!prepared) bad("NOT_PREPARED", "call prepare before renderBlock");
            if (!Number.isFinite(frequencyHz) || frequencyHz < OSCILLATOR_LIMITS.minFrequencyHz) bad("INVALID_FREQUENCY", "frequencyHz must be finite >= 1");
            if (frequencyHz > sampleRate * OSCILLATOR_LIMITS.maxFrequencyRatioNyquist) bad("INVALID_FREQUENCY", "frequencyHz exceeds bounded Nyquist ratio");
            if (!isInt(frames) || frames < 0 || frames > maxBlockFrames) bad("INVALID_BLOCK_SIZE", "frames out of bounds");
            if (!main || !(main.left instanceof Float32Array) || !(main.right instanceof Float32Array) || main.left.length < frames || main.right.length < frames) bad("INVALID_BLOCK", "main stereo block buffers required");
            if (aux && (!(aux.left instanceof Float32Array) || !(aux.right instanceof Float32Array) || aux.left.length < frames || aux.right.length < frames)) bad("INVALID_BLOCK", "aux stereo block buffers invalid");
            for(let i = 0; i < frames; i++){
                main.left[i] = 0;
                main.right[i] = 0;
                if (aux) {
                    aux.left[i] = 0;
                    aux.right[i] = 0;
                }
            }
            if (frames === 0) return;
            const tables = buildBuiltinTables();
            const nyquistLimit = sampleRate * OSCILLATOR_LIMITS.maxFrequencyRatioNyquist;
            for (const rt of runtimes){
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
                for(let i = 0; i < frames; i++){
                    let outL = 0;
                    let outR = 0;
                    if (c.type === "analog") {
                        const dt = Math.min(0.45, baseFreq / sampleRate);
                        const shape = Math.min(1, c.timbre * 1.5);
                        const pw = Math.max(0.5, Math.min(0.99, 0.5 + (c.timbre - 0.66) * 1.4));
                        const shapeAux = Math.min(1, c.morph * 1.5);
                        const auxRat = Math.pow(2, computeAuxDetuneCents(c.harmonics) / 1200);
                        const auxFreq = Math.min(nyquistLimit, baseFreq * auxRat);
                        const dtAux = Math.min(0.45, auxFreq / sampleRate);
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
                        for(let s = 0; s < os; s++){
                            const incC = carrierHz / sampleRate / os;
                            const incM = modHz / sampleRate / os;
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
                        const dt = Math.min(0.45, baseFreq / sampleRate);
                        const maxH = Math.max(1, Math.floor(nyquistLimit / baseFreq));
                        rt.phaseL = (rt.phaseL + dt) % 1;
                        rt.phaseR = (rt.phaseR + dt) % 1;
                        if (c.wavetableKind === "user" && c.userMips) {
                            const table = pickMip(c.userMips, maxH);
                            outL = tableLookup(table, rt.phaseL);
                            outR = tableLookup(table, rt.phaseR);
                        } else if (c.wavetableKind === "builtin" && c.wavetableId) {
                            const bt = tables.find((t)=>t.id === c.wavetableId);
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
                        rt.noiseStateL = xorshift32(rt.noiseStateL || 0x9e3779b9);
                        rt.noiseStateR = xorshift32(rt.noiseStateR || 0x85ebca6b);
                        const whiteL = rt.noiseStateL / 0xffffffff * 2 - 1;
                        const whiteR = rt.noiseStateR / 0xffffffff * 2 - 1;
                        const cutoff = 18_000 * Math.pow(150 / 18_000, c.morph);
                        const coeff = 1 - Math.exp(-2 * Math.PI * Math.min(cutoff, nyquistLimit) / sampleRate);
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
        getState () {
            let memoryBytes = 0;
            for (const rt of runtimes){
                if (rt.cfg.type === "wavetable" && rt.cfg.userMips) memoryBytes += rt.cfg.userMips.reduce((a, m)=>a + m.byteLength, 0);
            }
            const builtinBytes = buildBuiltinTables().reduce((a, t)=>a + t.mips.reduce((b, m)=>b + m.byteLength, 0), 0);
            return Object.freeze({
                sampleRate,
                maxBlockFrames,
                slotCount: OSCILLATOR_LIMITS.maxSlots,
                enabledSlots: runtimes.filter((r)=>r.cfg.enabled && r.cfg.level > 0).length,
                memoryBytes: memoryBytes + Math.ceil(builtinBytes / 8),
                latencySamples: 0,
                tailSeconds: 0,
                seed
            });
        }
    };
    bank.prepare(sampleRate, maxBlockFrames);
    return bank;
}
