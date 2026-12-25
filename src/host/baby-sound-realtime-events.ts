/**
 * Simon Baby Sound — realtime event queue, safety reservation and MIDI mapping
 * (SIMON-SOUND-REALTIME-003; SIMON-02-SOUND-REPAIR).
 *
 * Connect owns transport/beat/MIDI capture/scheduling and emits canonical
 * simon.connect.live-envelope.v1 events with absolute `onsetSample`, optional
 * `offsetInBlock`, `priority`, `epoch` and per-source monotonic `seq`. Sound's
 * AudioWorklet is a bounded consumer: no second clock or transport.
 *
 * Deterministic ordering inside a quantum (canonical with Connect):
 * (sampleOffset, priority ascending, seq ascending, arrival order, id).
 * Normal events are bounded to capacity - safetyReserve; safety-critical
 * events (noteOff, CC64 sustain, CC120, CC123, panic, mute, suspend/resume)
 * can use the reserved slots, bypass ordinary late/stale drops and raise an
 * engine-level all-notes-off safety transition on safety overflow.
 *
 * Per-quantum work is bounded: active slots only (no full-capacity scan),
 * iterative heap sort O(k log k) with no allocation, and at most
 * maxEventsPerQuantum due events applied per render quantum. Source tracking,
 * batch size and sequence/epoch watermarks are bounded.
 */

import { BabySoundError } from "../baby/sound/presets.js";
import {
  REALTIME_EVENT_LIMITS,
  defaultPriorityForKind,
  isSafetyCriticalEvent,
  validateRealtimeEvent,
  type LateEventPolicy,
  type EventOverflowPolicy,
  type RealtimeEventKind,
  type RealtimeScheduledEventInput,
} from "./baby-sound-realtime-envelope.js";

export * from "./baby-sound-realtime-envelope.js";

const bad = (code: string, msg: string): never => { throw new BabySoundError(code, msg); };

export interface RealtimeEventSlot {
  active: boolean;
  /** Internal admission serial (overflow age/eviction + legacy deterministic tiebreak). */
  arrivalOrder: number;
  /** Explicit canonical arrivalOrder supplied by Connect (signed safe integer), when present. */
  explicitArrivalOrder: number;
  hasExplicitArrivalOrder: boolean;
  id: string;
  seq: number;
  hasSeq: boolean;
  epoch: number;
  hasEpoch: boolean;
  kind: RealtimeEventKind;
  priority: number;
  isSafety: boolean;
  channel: number;
  key: number;
  value: number;
  hasValue: boolean;
  muted: boolean;
  onsetSample: number;
  hasOnset: boolean;
  offsetInBlock: number;
  hasOffset: boolean;
  sourceId: string;
  target: string;
  tuningCents: number;
  order: number;
  staleAfterFrames: number;
}

export type EnqueueReason =
  | "invalid" | "stale_seq" | "replay_or_reorder" | "stale_epoch" | "queue_full"
  | "batch_limit" | "safety_overflow" | "overflow" | "suspended";

export interface EnqueueResult {
  readonly accepted: boolean;
  readonly reason?: EnqueueReason;
  readonly detail?: string;
  readonly safety?: boolean;
}

export interface EnqueueBatchResult {
  readonly accepted: number;
  readonly rejected: number;
  readonly total: number;
  readonly batchLimited: boolean;
}

export interface QueueStats {
  readonly capacity: number;
  readonly safetyReserve: number;
  readonly pending: number;
  readonly pendingNormal: number;
  readonly pendingSafety: number;
  readonly maxPending: number;
  readonly enqueued: number;
  readonly accepted: number;
  readonly acceptedSafety: number;
  readonly processed: number;
  readonly processedSafety: number;
  readonly droppedLate: number;
  readonly rejectedLate: number;
  readonly safetyLateApplied: number;
  readonly safetyStaleApplied: number;
  readonly rejectedStale: number;
  readonly rejectedStaleEpoch: number;
  readonly rejectedInvalid: number;
  readonly rejectedBatchLimit: number;
  /** Post-acceptance age-stale expiry (distinct from enqueue seq/epoch refusals). */
  readonly expiredStale: number;
  /** Enqueue normal rejections due to queue_full (dropNew). */
  readonly overflowRejected: number;
  /** Accepted events later evicted by overflow policy or safety reserve admission. */
  readonly evictedOverflow: number;
  /** Legacy aggregate: overflowRejected + evictedOverflow. */
  readonly overflowDropped: number;
  /** Pending events discarded by clear()/clearPending() (e.g. engine panic). */
  readonly clearedPending: number;
  readonly clearedPendingNormal: number;
  readonly clearedPendingSafety: number;
  readonly safetyEvictions: number;
  readonly safetyOverflowRejected: number;
  readonly safetyTransitions: number;
  readonly deferredByBudget: number;
  readonly activeSources: number;
  /** LRU evictions of bounded per-source seq watermarks at maxSources. */
  readonly sourceEvictions: number;
  readonly maxSources: number;
  readonly maxEventsPerQuantum: number;
  readonly latePolicy: LateEventPolicy;
  readonly overflowPolicy: EventOverflowPolicy;
}

function freshSlot(): RealtimeEventSlot {
  return {
    active: false, arrivalOrder: 0, explicitArrivalOrder: 0, hasExplicitArrivalOrder: false, id: "", seq: 0, hasSeq: false, epoch: 0, hasEpoch: false,
    kind: "noteOn", priority: 0, isSafety: false,
    channel: 0, key: 0, value: 0, hasValue: false, muted: false,
    onsetSample: 0, hasOnset: false, offsetInBlock: 0, hasOffset: false,
    sourceId: "", target: "", tuningCents: 0, order: 0, staleAfterFrames: 0,
  };
}

export interface RealtimeEventQueueConfig {
  readonly capacity?: number;
  readonly latePolicy?: LateEventPolicy;
  readonly overflowPolicy?: EventOverflowPolicy;
  readonly safetyReserve?: number;
  readonly maxSources?: number;
  readonly maxEventsPerQuantum?: number;
}

export class RealtimeEventQueue {
  readonly capacity: number;
  readonly safetyReserve: number;
  readonly normalCapacity: number;
  readonly maxSources: number;
  readonly maxEventsPerQuantum: number;
  latePolicy: LateEventPolicy;
  overflowPolicy: EventOverflowPolicy;
  private readonly slots: RealtimeEventSlot[];
  private readonly dueIdx: Int32Array;
  private readonly freeStack: Int32Array;
  private freeTop = 0;
  private readonly activeIdx: Int32Array;
  private readonly activePos: Int32Array;
  private activeCount = 0;
  private activeNormalCount = 0;
  private dueCount = 0;
  private duePos = 0;
  private nextArrival = 1;
  private maxPending = 0;
  private enqueuedCount = 0;
  private acceptedCount = 0;
  private acceptedSafetyCount = 0;
  private processedCount = 0;
  private processedSafetyCount = 0;
  private droppedLateCount = 0;
  private rejectedLateCount = 0;
  private safetyLateAppliedCount = 0;
  private safetyStaleAppliedCount = 0;
  private rejectedStaleCount = 0;
  private rejectedStaleEpochCount = 0;
  private rejectedInvalidCount = 0;
  private rejectedBatchLimitCount = 0;
  private expiredStaleCount = 0;
  private overflowRejectedCount = 0;
  private evictedOverflowCount = 0;
  private overflowDroppedCount = 0;
  private clearedPendingCount = 0;
  private clearedPendingNormalCount = 0;
  private clearedPendingSafetyCount = 0;
  private safetyEvictionsCount = 0;
  private safetyOverflowRejectedCount = 0;
  private safetyTransitionsCount = 0;
  private deferredByBudgetCount = 0;
  private sourceEvictionsCount = 0;
  // Canonical Connect LiveEnvelopeSourceGate alignment: one global transport epoch
  // and a bounded LRU map sourceId -> last accepted seq.
  private readonly sources: Map<string, number> = new Map();
  private currentEpoch: number | undefined = undefined;
  private suspended = false;
  private safetyTransitionPending = false;

  constructor(config: RealtimeEventQueueConfig = {}) {
    const capacity = config.capacity ?? REALTIME_EVENT_LIMITS.defaultQueueCapacity;
    if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > REALTIME_EVENT_LIMITS.maxQueueCapacity) {
      bad("INVALID_ARGUMENT", `event queue capacity must be integer in [1, ${REALTIME_EVENT_LIMITS.maxQueueCapacity}]`);
    }
    this.capacity = capacity;
    this.latePolicy = config.latePolicy ?? "drop";
    this.overflowPolicy = config.overflowPolicy ?? "dropNew";
    if (!["drop", "applyAtBlockStart", "reject"].includes(this.latePolicy)) bad("INVALID_ARGUMENT", "latePolicy must be drop, applyAtBlockStart or reject");
    if (!["dropNew", "dropOldest"].includes(this.overflowPolicy)) bad("INVALID_ARGUMENT", "overflowPolicy must be dropNew or dropOldest");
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
    this.slots = Array.from({ length: capacity }, freshSlot);
    this.dueIdx = new Int32Array(capacity);
    this.freeStack = new Int32Array(capacity);
    this.activeIdx = new Int32Array(capacity);
    this.activePos = new Int32Array(capacity);
    for (let i = 0; i < capacity; i++) { this.freeStack[i] = capacity - 1 - i; this.activePos[i] = -1; }
    this.freeTop = capacity;
  }

  get pending(): number { return this.activeCount; }
  get pendingNormal(): number { return this.activeNormalCount; }
  get pendingSafety(): number { return this.activeCount - this.activeNormalCount; }

  /** Suspend freezes queue delivery; events keep their place and seq continuity. */
  setSuspended(suspended: boolean): void { this.suspended = suspended; }

  /** Current adopted transport epoch (canonical Connect source gate). */
  get epoch(): number | undefined { return this.currentEpoch; }

  /** Last accepted seq for a source (LRU-bounded map), or undefined when absent/evicted. */
  lastSeq(sourceId: string): number | undefined { return this.sources.get(sourceId); }

  /** Evict the least-recently-seen source watermark at capacity (LRU, Connect gate parity). */
  private evictLeastRecentSource(): void {
    const oldest = this.sources.keys().next().value;
    if (oldest !== undefined) { this.sources.delete(oldest); this.sourceEvictionsCount++; }
  }

  private recordSourceSeq(sourceId: string, seq: number): void {
    if (!this.sources.has(sourceId) && this.sources.size >= this.maxSources) this.evictLeastRecentSource();
    this.sources.delete(sourceId);
    this.sources.set(sourceId, seq); // refresh recency
  }

  /** Mark a monotonic sequence as consumed (e.g. after suspend/resume or host reset). */
  markSeq(sourceId: string, seq: number, epoch?: number): void {
    if (!Number.isFinite(seq)) return;
    if (epoch !== undefined && Number.isSafeInteger(epoch) && epoch >= 0) {
      if (this.currentEpoch !== undefined && epoch < this.currentEpoch) return;
      if (this.currentEpoch === undefined || epoch > this.currentEpoch) { this.currentEpoch = epoch; this.sources.clear(); }
    }
    const existing = this.sources.get(sourceId);
    if (existing !== undefined) {
      if (seq <= existing) { this.sources.delete(sourceId); this.sources.set(sourceId, existing); return; }
      this.recordSourceSeq(sourceId, seq);
      return;
    }
    this.recordSourceSeq(sourceId, seq);
  }

  /** Adopt a transport epoch (reconnect/session boundary) without consuming a seq. */
  markEpoch(sourceId: string, epoch: number): boolean {
    void sourceId;
    if (!Number.isSafeInteger(epoch) || epoch < 0) return false;
    if (this.currentEpoch !== undefined && epoch < this.currentEpoch) return false;
    if (this.currentEpoch === undefined || epoch > this.currentEpoch) { this.currentEpoch = epoch; this.sources.clear(); }
    return true;
  }

  private pushFree(idx: number): void { this.freeStack[this.freeTop++] = idx; }
  private popFree(): number { return this.freeStack[--this.freeTop]!; }

  private activate(idx: number, s: RealtimeEventSlot, isSafety: boolean): void {
    s.active = true;
    s.isSafety = isSafety;
    const pos = this.activeCount;
    this.activeIdx[pos] = idx;
    this.activePos[idx] = pos;
    this.activeCount++;
    if (!isSafety) this.activeNormalCount++;
  }

  private deactivate(idx: number): void {
    const s = this.slots[idx]!;
    if (!s.active) return;
    s.active = false;
    if (!s.isSafety) this.activeNormalCount--;
    const pos = this.activePos[idx]!;
    const last = this.activeCount - 1;
    if (pos !== last) {
      const moved = this.activeIdx[last]!;
      this.activeIdx[pos] = moved;
      this.activePos[moved] = pos;
    }
    this.activePos[idx] = -1;
    this.activeCount = last;
    this.pushFree(idx);
  }

  /** Evict the oldest normal event (never a safety event); returns slot index or -1. */
  private evictOldestNormal(): number {
    let victim = -1;
    let oldest = Infinity;
    for (let i = 0; i < this.activeCount; i++) {
      const idx = this.activeIdx[i]!;
      const s = this.slots[idx]!;
      if (!s.isSafety && s.arrivalOrder < oldest) { oldest = s.arrivalOrder; victim = idx; }
    }
    if (victim < 0) return -1;
    this.deactivate(victim);
    this.popFree(); // deactivate pushed the victim; caller reuses the slot directly
    return victim;
  }

  private recordClearedPending(): void {
    for (let i = 0; i < this.activeCount; i++) {
      const s = this.slots[this.activeIdx[i]!]!;
      this.clearedPendingCount++;
      if (s.isSafety) this.clearedPendingSafetyCount++; else this.clearedPendingNormalCount++;
    }
  }

  clear(): void {
    this.recordClearedPending();
    while (this.activeCount > 0) this.deactivate(this.activeIdx[this.activeCount - 1]!);
    this.dueCount = 0; this.duePos = 0;
    this.sources.clear();
    this.currentEpoch = undefined;
    this.safetyTransitionPending = false;
  }

  /** Clear pending slots only (keeps sequence watermarks so old dispatch cannot replay). */
  clearPending(): void {
    this.recordClearedPending();
    while (this.activeCount > 0) this.deactivate(this.activeIdx[this.activeCount - 1]!);
    this.dueCount = 0; this.duePos = 0;
    this.safetyTransitionPending = false;
  }

  /** True (once) when safety-reserved capacity was exhausted and an engine all-notes-off fallback is required. */
  consumeSafetyTransition(): boolean {
    if (!this.safetyTransitionPending) return false;
    this.safetyTransitionPending = false;
    return true;
  }

  recordBatchRejected(count: number): void {
    this.rejectedBatchLimitCount += Math.max(1, Math.floor(count) || 1);
  }

  enqueue(event: RealtimeScheduledEventInput): EnqueueResult {
    this.enqueuedCount++;
    const problem = validateRealtimeEvent(event);
    if (problem !== null) {
      this.rejectedInvalidCount++;
      return Object.freeze({ accepted: false, reason: "invalid", detail: problem });
    }
    const sourceId = event.sourceId ?? "default";
    const hasSeq = event.seq !== undefined;
    // Canonical Connect LiveEnvelopeSourceGate semantics: one global transport epoch;
    // a higher epoch resets every tracked source watermark; lower epoch is stale_epoch.
    let adoptEpoch: number | null = null;
    if (event.epoch !== undefined) {
      if (this.currentEpoch !== undefined && event.epoch < this.currentEpoch) {
        this.rejectedStaleEpochCount++;
        return Object.freeze({ accepted: false, reason: "stale_epoch", detail: `epoch ${event.epoch} is older than ${this.currentEpoch}` });
      }
      if (this.currentEpoch === undefined || event.epoch > this.currentEpoch) adoptEpoch = event.epoch;
    }
    // Seq replay gate: check against the watermark that would apply after epoch adoption.
    const lastSeq = adoptEpoch !== null ? undefined : this.sources.get(sourceId);
    if (hasSeq && lastSeq !== undefined && event.seq! <= lastSeq) {
      this.rejectedStaleCount++;
      const reason = event.epoch !== undefined ? "stale_seq" as const : "replay_or_reorder" as const;
      return Object.freeze({ accepted: false, reason, detail: `seq ${event.seq} is not newer than ${lastSeq}` });
    }
    const safety = isSafetyCriticalEvent(event);
    let slotIdx: number;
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
          if (!this.safetyTransitionPending) { this.safetyTransitionPending = true; this.safetyTransitionsCount++; }
          return Object.freeze({ accepted: false, reason: "safety_overflow", detail: "safety capacity exhausted; engine all-notes-off transition raised", safety: true });
        }
      }
    } else if (this.activeNormalCount >= this.normalCapacity || this.freeTop === 0) {
      // Normal admission requires BOTH normal-region capacity and a physically free slot.
      // Safety events may occupy the whole queue (including beyond their reserve); when no
      // normal victim exists dropOldest must refuse with structured queue_full, never
      // sacrifice safety and never pop an empty free stack.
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
        // Defensive invariant: callers above guarantee a free slot before popFree().
        this.overflowDroppedCount++;
        this.overflowRejectedCount++;
        return Object.freeze({ accepted: false, reason: "queue_full", detail: "event queue capacity reached" });
      }
      slotIdx = this.popFree();
    }
    const slot = this.slots[slotIdx]!;
    slot.arrivalOrder = this.nextArrival++; // internal admission serial (never the canonical comparator key)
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
    // Commit watermark/epoch bookkeeping only for accepted events (LRU bounded).
    if (adoptEpoch !== null) { this.currentEpoch = adoptEpoch; this.sources.clear(); }
    if (hasSeq) this.recordSourceSeq(sourceId, event.seq!);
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
  beginBlock(
    blockStartFrame: number,
    frames: number,
    defaultStaleAfterFrames: number = REALTIME_EVENT_LIMITS.defaultStaleAfterFrames,
    kindFilter?: readonly RealtimeEventKind[],
  ): void {
    this.dueCount = 0;
    this.duePos = 0;
    if (this.activeCount === 0) return;
    const blockEnd = blockStartFrame + frames;
    let i = 0;
    while (i < this.activeCount) {
      const idx = this.activeIdx[i]!;
      const s = this.slots[idx]!;
      if (kindFilter && !kindFilter.includes(s.kind)) { i++; continue; }
      let onset = s.hasOnset ? s.onsetSample : (s.hasOffset ? blockStartFrame + s.offsetInBlock : blockStartFrame);
      if (!s.hasOnset && s.hasOffset && onset >= blockEnd) {
        // intra-quantum offset without an absolute onset: clamp into this quantum
        onset = blockStartFrame + Math.max(0, frames - 1);
      }
      const staleFrames = s.staleAfterFrames >= 0 ? s.staleAfterFrames : defaultStaleAfterFrames;
      const age = blockStartFrame - onset;
      if (age > staleFrames && !s.isSafety) {
        this.deactivate(idx);
        this.expiredStaleCount++;
        continue; // swapped active slot now at position i
      }
      if (onset < blockStartFrame) {
        if (s.isSafety) {
          if (age > staleFrames) this.safetyStaleAppliedCount++; else this.safetyLateAppliedCount++;
          s.hasOnset = false; s.hasOffset = true; s.offsetInBlock = 0;
        } else if (this.latePolicy === "drop") {
          this.deactivate(idx);
          this.droppedLateCount++;
          continue;
        } else if (this.latePolicy === "reject") {
          this.deactivate(idx);
          this.rejectedLateCount++;
          continue;
        } else {
          s.hasOnset = false; s.hasOffset = true; s.offsetInBlock = 0;
        }
      } else if (s.isSafety && age > staleFrames) {
        this.safetyStaleAppliedCount++;
        s.hasOnset = false; s.hasOffset = true; s.offsetInBlock = 0;
      }
      const effectiveOnset = s.hasOnset ? s.onsetSample : (s.hasOffset ? blockStartFrame + s.offsetInBlock : blockStartFrame);
      if (effectiveOnset >= blockEnd) { i++; continue; }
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
  private isGreater(aIdx: number, bIdx: number, blockStartFrame: number): boolean {
    const a = this.slots[aIdx]!;
    const b = this.slots[bIdx]!;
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

  private siftDue(root: number, end: number, blockStartFrame: number): void {
    let r = root;
    while (true) {
      let child = r * 2 + 1;
      if (child >= end) return;
      if (child + 1 < end && this.isGreater(this.dueIdx[child + 1]!, this.dueIdx[child]!, blockStartFrame)) child++;
      if (!this.isGreater(this.dueIdx[child]!, this.dueIdx[r]!, blockStartFrame)) return;
      const tmp = this.dueIdx[r]!;
      this.dueIdx[r] = this.dueIdx[child]!;
      this.dueIdx[child] = tmp;
      r = child;
    }
  }

  /** Iterative heap sort on dueIdx (O(k log k), allocation-free). */
  private heapSortDue(blockStartFrame: number): void {
    const n = this.dueCount;
    for (let start = (n >> 1) - 1; start >= 0; start--) this.siftDue(start, n, blockStartFrame);
    for (let end = n - 1; end > 0; end--) {
      const tmp = this.dueIdx[0]!;
      this.dueIdx[0] = this.dueIdx[end]!;
      this.dueIdx[end] = tmp;
      this.siftDue(0, end, blockStartFrame);
    }
  }

  private offsetOf(s: RealtimeEventSlot, blockStartFrame: number): number {
    const onset = s.hasOnset ? s.onsetSample : (s.hasOffset ? blockStartFrame + s.offsetInBlock : blockStartFrame);
    return Math.max(0, Math.min(REALTIME_EVENT_LIMITS.maxBlockFrames, onset - blockStartFrame));
  }

  /** Offset (frames from blockStartFrame) of the next due event, or null. */
  peekNextOffset(blockStartFrame: number): number | null {
    while (this.duePos < this.dueCount) {
      const s = this.slots[this.dueIdx[this.duePos]!]!;
      if (!s.active) { this.duePos++; continue; }
      return this.offsetOf(s, blockStartFrame);
    }
    return null;
  }

  /** Current block's next due slot (reused storage; consume immediately). */
  nextDue(): RealtimeEventSlot | null {
    while (this.duePos < this.dueCount) {
      const idx = this.dueIdx[this.duePos++]!;
      const slot = this.slots[idx]!;
      if (!slot.active) continue;
      this.deactivate(idx);
      this.processedCount++;
      if (slot.isSafety) this.processedSafetyCount++;
      return slot;
    }
    return null;
  }

  stats(): QueueStats {
    return Object.freeze({
      capacity: this.capacity, safetyReserve: this.safetyReserve,
      pending: this.activeCount, pendingNormal: this.activeNormalCount, pendingSafety: this.activeCount - this.activeNormalCount,
      maxPending: this.maxPending, enqueued: this.enqueuedCount, accepted: this.acceptedCount,
      acceptedSafety: this.acceptedSafetyCount, processed: this.processedCount, processedSafety: this.processedSafetyCount,
      droppedLate: this.droppedLateCount, rejectedLate: this.rejectedLateCount,
      safetyLateApplied: this.safetyLateAppliedCount, safetyStaleApplied: this.safetyStaleAppliedCount,
      rejectedStale: this.rejectedStaleCount, rejectedStaleEpoch: this.rejectedStaleEpochCount,
      rejectedInvalid: this.rejectedInvalidCount, rejectedBatchLimit: this.rejectedBatchLimitCount,
      expiredStale: this.expiredStaleCount,
      overflowRejected: this.overflowRejectedCount, evictedOverflow: this.evictedOverflowCount,
      overflowDropped: this.overflowDroppedCount,
      clearedPending: this.clearedPendingCount, clearedPendingNormal: this.clearedPendingNormalCount,
      clearedPendingSafety: this.clearedPendingSafetyCount,
      safetyEvictions: this.safetyEvictionsCount, safetyOverflowRejected: this.safetyOverflowRejectedCount,
      safetyTransitions: this.safetyTransitionsCount, deferredByBudget: this.deferredByBudgetCount,
      activeSources: this.sources.size, sourceEvictions: this.sourceEvictionsCount,
      maxSources: this.maxSources, maxEventsPerQuantum: this.maxEventsPerQuantum,
      latePolicy: this.latePolicy, overflowPolicy: this.overflowPolicy,
    });
  }
}

// ---------------------------------------------------------------------------
// MIDI CC mapping (Connect owns capture/MIDI origin; Sound maps CC -> params)
// ---------------------------------------------------------------------------

export interface MidiCcMapping {
  readonly cc: number; // 0..127
  readonly target: string; // control path, e.g. "engine.modulation"
  readonly min: number;
  readonly max: number;
  readonly curve?: "linear" | "exp" | "log";
  readonly threshold?: number; // for switch-like controls (e.g. CC64 sustain >= 64)
  readonly action?: "parameter" | "panic" | "noteOffAll";
}

export const DEFAULT_MIDI_CC_MAPPINGS: readonly MidiCcMapping[] = Object.freeze([
  Object.freeze({ cc: 1, target: "engine.modulation", min: 0, max: 1, curve: "linear" as const }),
  Object.freeze({ cc: 7, target: "master.gain", min: 0, max: 1, curve: "linear" as const }),
  Object.freeze({ cc: 11, target: "engine.expression", min: 0, max: 1, curve: "linear" as const }),
  Object.freeze({ cc: 64, target: "engine.sustain", min: 0, max: 1, threshold: 64 }),
  Object.freeze({ cc: 74, target: "instrument.filterCutoffHz", min: 20, max: 16_000, curve: "exp" as const }),
  Object.freeze({ cc: 120, target: "", min: 0, max: 1, action: "panic" as const }),
  Object.freeze({ cc: 123, target: "", min: 0, max: 1, action: "noteOffAll" as const }),
]);

export function validateMidiMappings(mappings: readonly MidiCcMapping[]): readonly MidiCcMapping[] {
  if (!Array.isArray(mappings)) bad("INVALID_ARGUMENT", "MIDI mappings must be an array");
  const seen = new Set<number>();
  const out: MidiCcMapping[] = [];
  for (const m of mappings) {
    if (!Number.isInteger(m.cc) || m.cc < 0 || m.cc > 127) bad("INVALID_ARGUMENT", `MIDI cc must be integer 0..127, got ${String(m.cc)}`);
    if (seen.has(m.cc)) bad("INVALID_ARGUMENT", `duplicate MIDI CC mapping for CC ${m.cc}`);
    seen.add(m.cc);
    if (!Number.isFinite(m.min) || !Number.isFinite(m.max) || m.max < m.min) bad("INVALID_ARGUMENT", `MIDI mapping ${m.cc} has invalid range`);
    if (m.curve !== undefined && !["linear", "exp", "log"].includes(m.curve)) bad("INVALID_ARGUMENT", `MIDI mapping ${m.cc} invalid curve`);
    if (m.action === undefined && (typeof m.target !== "string" || m.target.length === 0)) bad("INVALID_ARGUMENT", `MIDI mapping ${m.cc} requires target or action`);
    out.push(Object.freeze({ ...m }));
  }
  return Object.freeze(out);
}

/** Map a 7-bit MIDI CC value through a mapping to a target value. */
export function mapMidiCcValue(mapping: MidiCcMapping, value7: number): number {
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

/** Convert MIDI 1.0 14-bit pitch bend (0..16383, center 8192) to normalised [-1,1]. */
export function normalizePitchBend(value14: number): number {
  if (!Number.isFinite(value14)) bad("INVALID_ARGUMENT", "pitch bend must be finite");
  const v = Math.max(0, Math.min(16383, value14));
  return v >= 8192 ? (v - 8192) / 8191 : (v - 8192) / 8192;
}
