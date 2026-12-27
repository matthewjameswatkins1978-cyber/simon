export const LIVE_ENVELOPE_SCHEMA = "simon.connect.live-envelope.v1";
export const LIVE_ENVELOPE_PRIORITY = Object.freeze({
    control: 0,
    patch: 1,
    notes: 2,
    expression: 3,
    program: 4
});
export const LIVE_ENVELOPE_DEFAULT_STALE_FRAMES = 4800;
export const LIVE_ENVELOPE_LIMITS = Object.freeze({
    maxSourceIdLength: 128,
    maxIdLength: 128,
    maxPriorityMagnitude: 1e6,
    maxBlockFrames: 8192,
    maxStaleAfterFrames: 480000
});
const SEVEN_BIT_KINDS = new Set([
    "noteOn",
    "noteOff",
    "controlChange",
    "channelPressure"
]);
const VALUELESS_BUTTON_KINDS = new Set([
    "panic",
    "suspend",
    "resume"
]);
const MUTE_VALUE_SET = new Set([
    0,
    1
]);
const KEY_ABSENT_KINDS = new Set([
    "programChange",
    "mute",
    "panic",
    "suspend",
    "resume",
    "patchChange",
    "pitchBend"
]);
const VALUE_ABSENT_KINDS = new Set([
    "panic",
    "suspend",
    "resume",
    "patchChange"
]);
export function validateLiveEnvelope(ev) {
    if (typeof ev !== "object" || ev === null || Array.isArray(ev)) return "event must be a canonical record";
    if (ev.schema !== LIVE_ENVELOPE_SCHEMA) return `schema must be ${LIVE_ENVELOPE_SCHEMA}`;
    if (!Number.isSafeInteger(ev.seq) || ev.seq < 0) return "seq must be a non-negative safe integer";
    if (!Number.isSafeInteger(ev.onsetSample) || ev.onsetSample < 0) return "onsetSample must be a non-negative safe integer";
    if (!Number.isInteger(ev.channel) || ev.channel < 0 || ev.channel > 15) return "channel must be integer 0..15";
    if (typeof ev.sourceId !== "string" || ev.sourceId.length === 0 || ev.sourceId.length > LIVE_ENVELOPE_LIMITS.maxSourceIdLength) {
        return `sourceId must be a non-empty string of at most ${LIVE_ENVELOPE_LIMITS.maxSourceIdLength} characters`;
    }
    if (ev.id !== undefined && (typeof ev.id !== "string" || ev.id.length > LIVE_ENVELOPE_LIMITS.maxIdLength)) {
        return `id must be a string of at most ${LIVE_ENVELOPE_LIMITS.maxIdLength} characters`;
    }
    if (ev.offsetInBlock !== undefined) {
        if (!Number.isSafeInteger(ev.offsetInBlock) || ev.offsetInBlock < 0 || ev.offsetInBlock > LIVE_ENVELOPE_LIMITS.maxBlockFrames) {
            return `offsetInBlock must be a non-negative safe integer <= ${LIVE_ENVELOPE_LIMITS.maxBlockFrames}`;
        }
    }
    if (ev.staleAfterFrames !== undefined) {
        if (!Number.isSafeInteger(ev.staleAfterFrames) || ev.staleAfterFrames < 0 || ev.staleAfterFrames > LIVE_ENVELOPE_LIMITS.maxStaleAfterFrames) {
            return `staleAfterFrames must be a non-negative safe integer <= ${LIVE_ENVELOPE_LIMITS.maxStaleAfterFrames}`;
        }
    }
    if (ev.priority !== undefined && (typeof ev.priority !== "number" || !Number.isFinite(ev.priority) || Math.abs(ev.priority) > LIVE_ENVELOPE_LIMITS.maxPriorityMagnitude)) {
        return `priority must be finite with magnitude <= ${LIVE_ENVELOPE_LIMITS.maxPriorityMagnitude}`;
    }
    const v = ev.value;
    const k = ev.key;
    const kind = ev.kind;
    if (typeof kind !== "string") return "kind must be a string";
    if (ev.target !== undefined && (typeof ev.target !== "string" || ev.target.length === 0 || ev.target.length > 256)) {
        return "target must be a non-empty string of at most 256 characters";
    }
    if (ev.arrivalOrder !== undefined && !Number.isSafeInteger(ev.arrivalOrder)) {
        return "arrivalOrder must be a safe integer";
    }
    const intInRange = (x, lo, hi, label)=>x !== undefined && Number.isInteger(x) && x >= lo && x <= hi;
    const badInt = (x, lo, hi, label)=>x === undefined ? `${label} is required for ${kind}` : !Number.isInteger(x) ? `${label} must be integer ${lo}..${hi}` : x < lo || x > hi ? `${label} must be integer ${lo}..${hi}` : null;
    if (ev.epoch !== undefined && (!Number.isSafeInteger(ev.epoch) || ev.epoch < 0)) {
        return "epoch must be a non-negative safe integer";
    }
    if (VALUELESS_BUTTON_KINDS.has(kind)) {
        if (v !== undefined || k !== undefined) return `${kind} carries no key/value`;
        return null;
    }
    if (kind === "mute") {
        if (k !== undefined) return "mute carries no key";
        if (v === undefined || !Number.isInteger(v) || !MUTE_VALUE_SET.has(v)) return "mute requires value 0 (unmute) or 1 (mute)";
        return null;
    }
    if (kind === "pitchBend") {
        if (k !== undefined) return "pitchBend carries no key";
        return badInt(v, 0, 16383, "value");
    }
    if (kind === "polyPressure") {
        return intInRange(k, 0, 127, "key") ? badInt(v, 0, 16383, "value") : badInt(k, 0, 127, "key");
    }
    if (kind === "parameter") {
        if (ev.target !== undefined) {
            if (k !== undefined) return "parameter with target must not carry numeric key";
            return v === undefined || !Number.isFinite(v) ? "parameter value must be finite" : null;
        }
        if (k === undefined) return "parameter events need key (parameter key 0..127) or target";
        if (!intInRange(k, 0, 127, "key")) return badInt(k, 0, 127, "key");
        return v === undefined || !Number.isFinite(v) ? "parameter value must be finite" : null;
    }
    if (kind === "patchChange") {
        if (ev.target === undefined) return "patchChange needs target (patch id)";
        if (v !== undefined || k !== undefined) return "patchChange carries target only";
        return null;
    }
    if (kind === "programChange") {
        if (k !== undefined) return "programChange carries value only (program 0..127), not key";
        return badInt(v, 0, 127, "value");
    }
    if (SEVEN_BIT_KINDS.has(kind)) {
        const keyProblem = badInt(k, 0, 127, "key");
        if (keyProblem) return keyProblem;
        return badInt(v, 0, 127, "value");
    }
    return `unknown kind '${String(kind)}'`;
}
export function defaultPriorityForKind(kind) {
    if (VALUELESS_BUTTON_KINDS.has(kind) || kind === "mute") return LIVE_ENVELOPE_PRIORITY.control;
    if (kind === "parameter" || kind === "patchChange") return LIVE_ENVELOPE_PRIORITY.patch;
    if (kind === "noteOn" || kind === "noteOff") return LIVE_ENVELOPE_PRIORITY.notes;
    if (kind === "programChange") return LIVE_ENVELOPE_PRIORITY.program;
    return LIVE_ENVELOPE_PRIORITY.expression;
}
export function compareLiveEnvelopes(a, b) {
    const ao = a.offsetInBlock ?? 0;
    const bo = b.offsetInBlock ?? 0;
    if (ao !== bo) return ao - bo;
    const ap = a.priority ?? 0;
    const bp = b.priority ?? 0;
    if (ap !== bp) return ap - bp;
    if (a.seq !== b.seq) return a.seq - b.seq;
    const aa = a.arrivalOrder;
    const ba = b.arrivalOrder;
    if (aa !== undefined && ba !== undefined && aa !== ba) return aa - ba;
    return (a.id ?? "") < (b.id ?? "") ? -1 : (a.id ?? "") > (b.id ?? "") ? 1 : 0;
}
export function makeLiveEnvelope(source, seq, options = {}) {
    const kind = options.kind ?? source.kind;
    const target = options.target ?? ("target" in source ? source.target : undefined);
    const keyAbsent = KEY_ABSENT_KINDS.has(kind) || kind === "parameter" && target !== undefined;
    return Object.freeze({
        schema: LIVE_ENVELOPE_SCHEMA,
        seq,
        onsetSample: source.onsetSample,
        offsetInBlock: source.offsetInBlock,
        kind,
        channel: source.channel,
        key: keyAbsent ? undefined : source.key,
        value: kind === "mute" ? source.value === 0 || source.value === 1 ? source.value : undefined : VALUE_ABSENT_KINDS.has(kind) ? undefined : source.value,
        ...target !== undefined ? {
            target
        } : {},
        ...source.id !== undefined ? {
            id: source.id
        } : {},
        sourceId: source.sourceId,
        ...options.staleAfterFrames !== undefined ? {
            staleAfterFrames: options.staleAfterFrames
        } : {},
        ...options.epoch !== undefined ? {
            epoch: options.epoch
        } : {},
        priority: options.priority ?? defaultPriorityForKind(options.kind ?? source.kind)
    });
}
export class LiveEnvelopeSequencer {
    last = -1;
    next() {
        if (this.last >= Number.MAX_SAFE_INTEGER) {
            throw new Error("LiveEnvelopeSequencer exhausted: restart transport and mint a new epoch");
        }
        return ++this.last;
    }
    get lastIssued() {
        return this.last;
    }
    accepts(seq) {
        return Number.isSafeInteger(seq) && seq > this.last;
    }
    observe(seq) {
        if (Number.isSafeInteger(seq) && seq > this.last) this.last = seq;
    }
    reset() {
        this.last = -1;
    }
}
export function isStale(ev, hostFrame, defaultStaleAfterFrames = LIVE_ENVELOPE_DEFAULT_STALE_FRAMES) {
    if (!Number.isFinite(hostFrame)) return true;
    if (ev.seq < 0) return true;
    const budget = ev.staleAfterFrames ?? defaultStaleAfterFrames;
    if (!Number.isFinite(budget) || budget < 0) return true;
    return hostFrame - ev.onsetSample > budget;
}
export class LiveEnvelopeSourceGate {
    capacity;
    watermarks = new Map();
    currentEpoch;
    constructor(capacity = 128){
        this.capacity = capacity;
        if (!Number.isSafeInteger(capacity) || capacity < 1) throw new Error("SourceGate capacity must be a positive safe integer");
    }
    check(ev) {
        const err = validateLiveEnvelope(ev);
        if (err) return err;
        if (ev.epoch !== undefined) {
            if (this.currentEpoch !== undefined && ev.epoch < this.currentEpoch) return "stale_epoch";
            if (this.currentEpoch === undefined || ev.epoch > this.currentEpoch) {
                this.currentEpoch = ev.epoch;
                this.watermarks.clear();
            }
        }
        const last = this.watermarks.get(ev.sourceId);
        if (last !== undefined && ev.seq <= last) {
            return ev.epoch !== undefined ? "stale_seq" : "replay_or_reorder";
        }
        if (last === undefined && this.watermarks.size >= this.capacity) {
            const oldest = this.watermarks.keys().next().value;
            if (oldest !== undefined) this.watermarks.delete(oldest);
        }
        this.watermarks.delete(ev.sourceId);
        this.watermarks.set(ev.sourceId, ev.seq);
        return null;
    }
    get epoch() {
        return this.currentEpoch;
    }
    lastSeq(sourceId) {
        return this.watermarks.get(sourceId);
    }
    get trackedSources() {
        return this.watermarks.size;
    }
    reset() {
        this.watermarks.clear();
        this.currentEpoch = undefined;
    }
}
