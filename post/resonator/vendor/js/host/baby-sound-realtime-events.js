import { BabySoundError } from "../baby/sound/presets.js";
import { REALTIME_EVENT_LIMITS, defaultPriorityForKind, isSafetyCriticalEvent, validateRealtimeEvent } from "./baby-sound-realtime-envelope.js";
export * from "./baby-sound-realtime-envelope.js";
const bad = (code, msg)=>{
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
export class RealtimeEventQueue {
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
    sources = new Map();
    currentEpoch = undefined;
    suspended = false;
    safetyTransitionPending = false;
    constructor(config = {}){
        const capacity = config.capacity ?? REALTIME_EVENT_LIMITS.defaultQueueCapacity;
        if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > REALTIME_EVENT_LIMITS.maxQueueCapacity) {
            bad("INVALID_ARGUMENT", `event queue capacity must be integer in [1, ${REALTIME_EVENT_LIMITS.maxQueueCapacity}]`);
        }
        this.capacity = capacity;
        this.latePolicy = config.latePolicy ?? "drop";
        this.overflowPolicy = config.overflowPolicy ?? "dropNew";
        if (![
            "drop",
            "applyAtBlockStart",
            "reject"
        ].includes(this.latePolicy)) bad("INVALID_ARGUMENT", "latePolicy must be drop, applyAtBlockStart or reject");
        if (![
            "dropNew",
            "dropOldest"
        ].includes(this.overflowPolicy)) bad("INVALID_ARGUMENT", "overflowPolicy must be dropNew or dropOldest");
        const defaultReserve = Math.min(REALTIME_EVENT_LIMITS.defaultSafetyReserve, Math.floor(capacity / 4));
        const reserve = config.safetyReserve ?? defaultReserve;
        if (!Number.isSafeInteger(reserve) || reserve < 0 || reserve > capacity || reserve > REALTIME_EVENT_LIMITS.maxSafetyReserve) {
            bad("INVALID_ARGUMENT", `safetyReserve must be integer in [0, min(capacity, ${REALTIME_EVENT_LIMITS.maxSafetyReserve})]`);
        }
        this.safetyReserve = reserve;
        this.normalCapacity = capacity - reserve;
        const maxSources = config.maxSources ?? REALTIME_EVENT_LIMITS.defaultMaxSources;
        if (!Number.isSafeInteger(maxSources) || maxSources < 1 || maxSources > REALTIME_EVENT_LIMITS.maxSources) {
            bad("INVALID_ARGUMENT", `maxSources must be integer in [1, ${REALTIME_EVENT_LIMITS.maxSources}]`);
        }
        this.maxSources = maxSources;
        const maxPerQuantum = config.maxEventsPerQuantum ?? REALTIME_EVENT_LIMITS.defaultMaxEventsPerQuantum;
        if (!Number.isSafeInteger(maxPerQuantum) || maxPerQuantum < 1 || maxPerQuantum > REALTIME_EVENT_LIMITS.maxEventsPerQuantum) {
            bad("INVALID_ARGUMENT", `maxEventsPerQuantum must be integer in [1, ${REALTIME_EVENT_LIMITS.maxEventsPerQuantum}]`);
        }
        this.maxEventsPerQuantum = Math.min(maxPerQuantum, capacity);
        this.slots = Array.from({
            length: capacity
        }, freshSlot);
        this.dueIdx = new Int32Array(capacity);
        this.freeStack = new Int32Array(capacity);
        this.activeIdx = new Int32Array(capacity);
        this.activePos = new Int32Array(capacity);
        for(let i = 0; i < capacity; i++){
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
    setSuspended(suspended) {
        this.suspended = suspended;
    }
    get epoch() {
        return this.currentEpoch;
    }
    lastSeq(sourceId) {
        return this.sources.get(sourceId);
    }
    evictLeastRecentSource() {
        const oldest = this.sources.keys().next().value;
        if (oldest !== undefined) {
            this.sources.delete(oldest);
            this.sourceEvictionsCount++;
        }
    }
    recordSourceSeq(sourceId, seq) {
        if (!this.sources.has(sourceId) && this.sources.size >= this.maxSources) this.evictLeastRecentSource();
        this.sources.delete(sourceId);
        this.sources.set(sourceId, seq);
    }
    markSeq(sourceId, seq, epoch) {
        if (!Number.isFinite(seq)) return;
        if (epoch !== undefined && Number.isSafeInteger(epoch) && epoch >= 0) {
            if (this.currentEpoch !== undefined && epoch < this.currentEpoch) return;
            if (this.currentEpoch === undefined || epoch > this.currentEpoch) {
                this.currentEpoch = epoch;
                this.sources.clear();
            }
        }
        const existing = this.sources.get(sourceId);
        if (existing !== undefined) {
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
    markEpoch(sourceId, epoch) {
        void sourceId;
        if (!Number.isSafeInteger(epoch) || epoch < 0) return false;
        if (this.currentEpoch !== undefined && epoch < this.currentEpoch) return false;
        if (this.currentEpoch === undefined || epoch > this.currentEpoch) {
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
    evictOldestNormal() {
        let victim = -1;
        let oldest = Infinity;
        for(let i = 0; i < this.activeCount; i++){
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
        for(let i = 0; i < this.activeCount; i++){
            const s = this.slots[this.activeIdx[i]];
            this.clearedPendingCount++;
            if (s.isSafety) this.clearedPendingSafetyCount++;
            else this.clearedPendingNormalCount++;
        }
    }
    clear() {
        this.recordClearedPending();
        while(this.activeCount > 0)this.deactivate(this.activeIdx[this.activeCount - 1]);
        this.dueCount = 0;
        this.duePos = 0;
        this.sources.clear();
        this.currentEpoch = undefined;
        this.safetyTransitionPending = false;
    }
    clearPending() {
        this.recordClearedPending();
        while(this.activeCount > 0)this.deactivate(this.activeIdx[this.activeCount - 1]);
        this.dueCount = 0;
        this.duePos = 0;
        this.safetyTransitionPending = false;
    }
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
            return Object.freeze({
                accepted: false,
                reason: "invalid",
                detail: problem
            });
        }
        const sourceId = event.sourceId ?? "default";
        const hasSeq = event.seq !== undefined;
        let adoptEpoch = null;
        if (event.epoch !== undefined) {
            if (this.currentEpoch !== undefined && event.epoch < this.currentEpoch) {
                this.rejectedStaleEpochCount++;
                return Object.freeze({
                    accepted: false,
                    reason: "stale_epoch",
                    detail: `epoch ${event.epoch} is older than ${this.currentEpoch}`
                });
            }
            if (this.currentEpoch === undefined || event.epoch > this.currentEpoch) adoptEpoch = event.epoch;
        }
        const lastSeq = adoptEpoch !== null ? undefined : this.sources.get(sourceId);
        if (hasSeq && lastSeq !== undefined && event.seq <= lastSeq) {
            this.rejectedStaleCount++;
            const reason = event.epoch !== undefined ? "stale_seq" : "replay_or_reorder";
            return Object.freeze({
                accepted: false,
                reason,
                detail: `seq ${event.seq} is not newer than ${lastSeq}`
            });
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
                    return Object.freeze({
                        accepted: false,
                        reason: "safety_overflow",
                        detail: "safety capacity exhausted; engine all-notes-off transition raised",
                        safety: true
                    });
                }
            }
        } else if (this.activeNormalCount >= this.normalCapacity || this.freeTop === 0) {
            const normalRegionFull = this.activeNormalCount >= this.normalCapacity;
            if (this.overflowPolicy === "dropOldest") {
                const victim = this.evictOldestNormal();
                if (victim < 0) {
                    this.overflowDroppedCount++;
                    this.overflowRejectedCount++;
                    return Object.freeze({
                        accepted: false,
                        reason: "queue_full",
                        detail: normalRegionFull ? "normal event region full" : "queue capacity occupied by safety events"
                    });
                }
                this.overflowDroppedCount++;
                this.evictedOverflowCount++;
                slotIdx = victim;
            } else {
                this.overflowDroppedCount++;
                this.overflowRejectedCount++;
                return Object.freeze({
                    accepted: false,
                    reason: "queue_full",
                    detail: normalRegionFull ? "event queue capacity reached" : "queue capacity occupied by safety events"
                });
            }
        } else {
            if (this.freeTop <= 0) {
                this.overflowDroppedCount++;
                this.overflowRejectedCount++;
                return Object.freeze({
                    accepted: false,
                    reason: "queue_full",
                    detail: "event queue capacity reached"
                });
            }
            slotIdx = this.popFree();
        }
        const slot = this.slots[slotIdx];
        slot.arrivalOrder = this.nextArrival++;
        slot.hasExplicitArrivalOrder = event.arrivalOrder !== undefined;
        slot.explicitArrivalOrder = event.arrivalOrder ?? 0;
        slot.id = event.id ?? "";
        slot.seq = event.seq ?? 0;
        slot.hasSeq = hasSeq;
        slot.epoch = event.epoch ?? 0;
        slot.hasEpoch = event.epoch !== undefined;
        slot.kind = event.kind;
        slot.priority = event.priority ?? defaultPriorityForKind(event.kind);
        slot.channel = event.channel ?? 0;
        slot.key = event.key ?? 0;
        slot.hasValue = event.value !== undefined;
        slot.value = event.value ?? 0;
        slot.muted = slot.hasValue ? slot.value >= 0.5 : true;
        slot.hasOnset = event.onsetSample !== undefined;
        slot.onsetSample = event.onsetSample ?? 0;
        slot.hasOffset = event.offsetInBlock !== undefined;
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
        return safety ? Object.freeze({
            accepted: true,
            safety: true
        }) : Object.freeze({
            accepted: true
        });
    }
    beginBlock(blockStartFrame, frames, defaultStaleAfterFrames = REALTIME_EVENT_LIMITS.defaultStaleAfterFrames, kindFilter) {
        this.dueCount = 0;
        this.duePos = 0;
        if (this.activeCount === 0) return;
        const blockEnd = blockStartFrame + frames;
        let i = 0;
        while(i < this.activeCount){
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
        while(true){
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
    heapSortDue(blockStartFrame) {
        const n = this.dueCount;
        for(let start = (n >> 1) - 1; start >= 0; start--)this.siftDue(start, n, blockStartFrame);
        for(let end = n - 1; end > 0; end--){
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
    peekNextOffset(blockStartFrame) {
        while(this.duePos < this.dueCount){
            const s = this.slots[this.dueIdx[this.duePos]];
            if (!s.active) {
                this.duePos++;
                continue;
            }
            return this.offsetOf(s, blockStartFrame);
        }
        return null;
    }
    nextDue() {
        while(this.duePos < this.dueCount){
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
}
export const DEFAULT_MIDI_CC_MAPPINGS = Object.freeze([
    Object.freeze({
        cc: 1,
        target: "engine.modulation",
        min: 0,
        max: 1,
        curve: "linear"
    }),
    Object.freeze({
        cc: 7,
        target: "master.gain",
        min: 0,
        max: 1,
        curve: "linear"
    }),
    Object.freeze({
        cc: 11,
        target: "engine.expression",
        min: 0,
        max: 1,
        curve: "linear"
    }),
    Object.freeze({
        cc: 64,
        target: "engine.sustain",
        min: 0,
        max: 1,
        threshold: 64
    }),
    Object.freeze({
        cc: 74,
        target: "instrument.filterCutoffHz",
        min: 20,
        max: 16_000,
        curve: "exp"
    }),
    Object.freeze({
        cc: 120,
        target: "",
        min: 0,
        max: 1,
        action: "panic"
    }),
    Object.freeze({
        cc: 123,
        target: "",
        min: 0,
        max: 1,
        action: "noteOffAll"
    })
]);
export function validateMidiMappings(mappings) {
    if (!Array.isArray(mappings)) bad("INVALID_ARGUMENT", "MIDI mappings must be an array");
    const seen = new Set();
    const out = [];
    for (const m of mappings){
        if (!Number.isInteger(m.cc) || m.cc < 0 || m.cc > 127) bad("INVALID_ARGUMENT", `MIDI cc must be integer 0..127, got ${String(m.cc)}`);
        if (seen.has(m.cc)) bad("INVALID_ARGUMENT", `duplicate MIDI CC mapping for CC ${m.cc}`);
        seen.add(m.cc);
        if (!Number.isFinite(m.min) || !Number.isFinite(m.max) || m.max < m.min) bad("INVALID_ARGUMENT", `MIDI mapping ${m.cc} has invalid range`);
        if (m.curve !== undefined && ![
            "linear",
            "exp",
            "log"
        ].includes(m.curve)) bad("INVALID_ARGUMENT", `MIDI mapping ${m.cc} invalid curve`);
        if (m.action === undefined && (typeof m.target !== "string" || m.target.length === 0)) bad("INVALID_ARGUMENT", `MIDI mapping ${m.cc} requires target or action`);
        out.push(Object.freeze({
            ...m
        }));
    }
    return Object.freeze(out);
}
export function mapMidiCcValue(mapping, value7) {
    if (!Number.isFinite(value7)) bad("INVALID_ARGUMENT", "MIDI value must be finite");
    const v = Math.max(0, Math.min(127, value7));
    if (mapping.threshold !== undefined) return v >= mapping.threshold ? 1 : 0;
    const norm = v / 127;
    const curve = mapping.curve ?? "linear";
    if (curve === "linear") return mapping.min + norm * (mapping.max - mapping.min);
    if (curve === "exp" && mapping.min > 0) return mapping.min * Math.pow(mapping.max / mapping.min, norm);
    if (curve === "log" && mapping.max > 0) return mapping.max * Math.pow(mapping.min / mapping.max, 1 - norm);
    return mapping.min + norm * (mapping.max - mapping.min);
}
export function normalizePitchBend(value14) {
    if (!Number.isFinite(value14)) bad("INVALID_ARGUMENT", "pitch bend must be finite");
    const v = Math.max(0, Math.min(16383, value14));
    return v >= 8192 ? (v - 8192) / 8191 : (v - 8192) / 8192;
}
