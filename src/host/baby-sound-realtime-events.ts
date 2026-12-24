/**
 * Simon Baby Sound — realtime timestamped event contract and bounded queue
 * (SIMON-SOUND-REALTIME-003).
 *
 * Connect owns transport/beat/MIDI mapping/capture/scheduling and emits
 * ScheduledAudioEvent with absolute `onsetSample` (sample frame at the agreed
 * AudioFormat sampleRate), optional `offsetInBlock`, and monotonic `seq` per
 * source. Baby Sound adds only realtime-layer control kinds and consumes the
 * queue in the audio thread without creating a second clock or transport.
 *
 * Deterministic ordering inside a quantum: (sampleOffset, priorityClass, seq,
 * arrivalOrder). Priority class puts lifecycle (panic/mute/suspend/resume)
 * first, then parameters/patches, then MIDI controllers/note-offs, then
 * note-ons. No allocation occurs in beginBlock/nextDue.
 */

import { BabySoundError } from "../baby/sound/presets.js";

const bad = (code: string, msg: string): never => { throw new BabySoundError(code, msg); };

export type RealtimeEventKind =
  | "noteOn" | "noteOff" | "controlChange" | "pitchBend" | "channelPressure"
  | "programChange" | "polyPressure"
  | "parameter" | "patchChange" | "panic" | "mute" | "suspend" | "resume";

export const CAPTURE_EVENT_KINDS: readonly RealtimeEventKind[] = Object.freeze([
  "noteOn", "noteOff", "controlChange", "pitchBend", "channelPressure", "programChange", "polyPressure",
]);
export const REALTIME_CONTROL_EVENT_KINDS: readonly RealtimeEventKind[] = Object.freeze([
  "parameter", "patchChange", "panic", "mute", "suspend", "resume",
]);
export const ALL_REALTIME_EVENT_KINDS: readonly RealtimeEventKind[] = Object.freeze([
  ...CAPTURE_EVENT_KINDS, ...REALTIME_CONTROL_EVENT_KINDS,
]);

export type LateEventPolicy = "drop" | "applyAtBlockStart" | "reject";
export type EventOverflowPolicy = "dropNew" | "dropOldest";

export const REALTIME_EVENT_LIMITS = Object.freeze({
  defaultQueueCapacity: 512,
  maxQueueCapacity: 4096,
  defaultStaleAfterFrames: 4_800, // 100 ms @ 48 kHz
  maxStaleAfterFrames: 480_000, // 10 s @ 48 kHz
  maxBlockFrames: 8192,
  maxParameterValue: 1e9,
});

export interface RealtimeScheduledEventInput {
  readonly id?: string;
  readonly seq?: number;
  readonly kind: RealtimeEventKind;
  readonly channel?: number;
  readonly key?: number;
  readonly value?: number;
  readonly onsetSample?: number;
  readonly offsetInBlock?: number;
  readonly sourceId?: string;
  /** Parameter path for kind === "parameter"; patch id for kind === "patchChange". */
  readonly target?: string;
  readonly tuningCents?: number;
  readonly order?: number;
  readonly staleAfterFrames?: number;
}

export interface RealtimeEventSlot {
  active: boolean;
  arrivalOrder: number;
  id: string;
  seq: number;
  hasSeq: boolean;
  kind: RealtimeEventKind;
  channel: number;
  key: number;
  value: number;
  hasValue: boolean;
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

export interface EnqueueResult {
  readonly accepted: boolean;
  readonly reason?: "stale_seq" | "invalid" | "overflow" | "queue_full" | "suspended";
  readonly detail?: string;
}

export interface QueueStats {
  readonly capacity: number;
  readonly pending: number;
  readonly maxPending: number;
  readonly enqueued: number;
  readonly accepted: number;
  readonly processed: number;
  readonly droppedLate: number;
  readonly rejectedLate: number;
  readonly rejectedStale: number;
  readonly rejectedInvalid: number;
  readonly overflowDropped: number;
  readonly latePolicy: LateEventPolicy;
  readonly overflowPolicy: EventOverflowPolicy;
}

function priorityClass(kind: RealtimeEventKind): number {
  switch (kind) {
    case "panic": case "mute": case "suspend": case "resume": return 0;
    case "parameter": case "patchChange": return 1;
    case "controlChange": case "pitchBend": case "channelPressure": case "polyPressure": case "programChange": return 2;
    case "noteOff": return 3;
    case "noteOn": return 4;
    default: return 5;
  }
}

function freshSlot(): RealtimeEventSlot {
  return {
    active: false, arrivalOrder: 0, id: "", seq: 0, hasSeq: false, kind: "noteOn",
    channel: 0, key: 0, value: 0, hasValue: false,
    onsetSample: 0, hasOnset: false, offsetInBlock: 0, hasOffset: false,
    sourceId: "", target: "", tuningCents: 0, order: 0, staleAfterFrames: 0,
  };
}

export interface RealtimeEventQueueConfig {
  readonly capacity?: number;
  readonly latePolicy?: LateEventPolicy;
  readonly overflowPolicy?: EventOverflowPolicy;
}

export class RealtimeEventQueue {
  readonly capacity: number;
  latePolicy: LateEventPolicy;
  overflowPolicy: EventOverflowPolicy;
  private readonly slots: RealtimeEventSlot[];
  private readonly dueIdx: Int32Array;
  private dueCount = 0;
  private duePos = 0;
  private nextArrival = 1;
  private maxPending = 0;
  private enqueuedCount = 0;
  private acceptedCount = 0;
  private processedCount = 0;
  private droppedLateCount = 0;
  private rejectedLateCount = 0;
  private rejectedStaleCount = 0;
  private rejectedInvalidCount = 0;
  private overflowDroppedCount = 0;
  private readonly lastSeqBySource: Map<string, number> = new Map();
  private suspended = false;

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
    this.slots = Array.from({ length: capacity }, freshSlot);
    this.dueIdx = new Int32Array(capacity);
  }

  get pending(): number {
    let n = 0;
    for (const s of this.slots) if (s.active) n++;
    return n;
  }

  /** Suspend freezes queue delivery; events keep their place and seq continuity. */
  setSuspended(suspended: boolean): void { this.suspended = suspended; }

  /** Mark a monotonic sequence as consumed (e.g. after suspend/resume or host reset). */
  markSeq(sourceId: string, seq: number): void {
    if (!Number.isFinite(seq)) return;
    const prev = this.lastSeqBySource.get(sourceId);
    if (prev === undefined || seq > prev) this.lastSeqBySource.set(sourceId, seq);
  }

  clear(): void {
    for (const s of this.slots) s.active = false;
    this.dueCount = 0; this.duePos = 0;
    this.lastSeqBySource.clear();
  }

  /** Clear pending slots only (keeps sequence watermarks so old dispatch cannot replay). */
  clearPending(): void {
    for (const s of this.slots) s.active = false;
    this.dueCount = 0; this.duePos = 0;
  }

  enqueue(event: RealtimeScheduledEventInput): EnqueueResult {
    this.enqueuedCount++;
    if (!event || typeof event !== "object") {
      this.rejectedInvalidCount++;
      return Object.freeze({ accepted: false, reason: "invalid", detail: "event must be an object" });
    }
    if (!ALL_REALTIME_EVENT_KINDS.includes(event.kind)) {
      this.rejectedInvalidCount++;
      return Object.freeze({ accepted: false, reason: "invalid", detail: `unknown event kind '${String(event.kind)}'` });
    }
    if (event.channel !== undefined && (!Number.isInteger(event.channel) || event.channel < 0 || event.channel > 15)) {
      this.rejectedInvalidCount++;
      return Object.freeze({ accepted: false, reason: "invalid", detail: "channel must be integer 0..15" });
    }
    if (event.key !== undefined && (!Number.isInteger(event.key) || event.key < 0 || event.key > 127)) {
      this.rejectedInvalidCount++;
      return Object.freeze({ accepted: false, reason: "invalid", detail: "key must be integer 0..127" });
    }
    if (event.value !== undefined && (typeof event.value !== "number" || !Number.isFinite(event.value))) {
      this.rejectedInvalidCount++;
      return Object.freeze({ accepted: false, reason: "invalid", detail: "value must be finite" });
    }
    if (event.onsetSample !== undefined && (typeof event.onsetSample !== "number" || !Number.isFinite(event.onsetSample))) {
      this.rejectedInvalidCount++;
      return Object.freeze({ accepted: false, reason: "invalid", detail: "onsetSample must be finite" });
    }
    if (event.offsetInBlock !== undefined && (typeof event.offsetInBlock !== "number" || !Number.isFinite(event.offsetInBlock))) {
      this.rejectedInvalidCount++;
      return Object.freeze({ accepted: false, reason: "invalid", detail: "offsetInBlock must be finite" });
    }
    if (event.tuningCents !== undefined && (typeof event.tuningCents !== "number" || !Number.isFinite(event.tuningCents) || Math.abs(event.tuningCents) > 2400)) {
      this.rejectedInvalidCount++;
      return Object.freeze({ accepted: false, reason: "invalid", detail: "tuningCents must be finite in [-2400, 2400]" });
    }
    const sourceId = event.sourceId ?? "default";
    if (event.seq !== undefined) {
      if (!Number.isFinite(event.seq)) {
        this.rejectedInvalidCount++;
        return Object.freeze({ accepted: false, reason: "invalid", detail: "seq must be finite" });
      }
      const last = this.lastSeqBySource.get(sourceId);
      if (last !== undefined && event.seq <= last) {
        this.rejectedStaleCount++;
        return Object.freeze({ accepted: false, reason: "stale_seq", detail: `seq ${event.seq} is not newer than ${last}` });
      }
    }
    if (event.kind === "parameter" || event.kind === "patchChange") {
      if (typeof event.target !== "string" || event.target.length === 0) {
        this.rejectedInvalidCount++;
        return Object.freeze({ accepted: false, reason: "invalid", detail: `${event.kind} requires non-empty target` });
      }
    }
    if (event.kind === "parameter" && event.value === undefined) {
      this.rejectedInvalidCount++;
      return Object.freeze({ accepted: false, reason: "invalid", detail: "parameter requires value" });
    }
    // Find free slot (or overflow policy)
    let slot: RealtimeEventSlot | null = null;
    for (const s of this.slots) { if (!s.active) { slot = s; break; } }
    if (!slot) {
      if (this.overflowPolicy === "dropOldest") {
        let oldest = this.slots[0]!;
        for (const s of this.slots) if (s.active && s.arrivalOrder < oldest.arrivalOrder) oldest = s;
        oldest.active = false;
        slot = oldest;
        this.overflowDroppedCount++;
      } else {
        this.overflowDroppedCount++;
        return Object.freeze({ accepted: false, reason: "queue_full", detail: "event queue capacity reached" });
      }
    }
    // commit values
    slot.active = true;
    slot.arrivalOrder = this.nextArrival++;
    slot.id = event.id ?? "";
    slot.seq = event.seq ?? 0;
    slot.hasSeq = event.seq !== undefined;
    slot.kind = event.kind;
    slot.channel = event.channel ?? 0;
    slot.key = event.key ?? 0;
    slot.hasValue = event.value !== undefined;
    slot.value = event.value ?? 0;
    slot.hasOnset = event.onsetSample !== undefined;
    slot.onsetSample = event.onsetSample ?? 0;
    slot.hasOffset = event.offsetInBlock !== undefined;
    slot.offsetInBlock = event.offsetInBlock ?? 0;
    slot.sourceId = sourceId;
    slot.target = event.target ?? "";
    slot.tuningCents = event.tuningCents ?? 0;
    slot.order = event.order ?? 0;
    slot.staleAfterFrames = event.staleAfterFrames ?? -1;
    if (event.seq !== undefined) this.lastSeqBySource.set(sourceId, event.seq);
    this.acceptedCount++;
    const pending = this.pending;
    if (pending > this.maxPending) this.maxPending = pending;
    return Object.freeze({ accepted: true });
  }

  /**
   * Select due events for the quantum [blockStartFrame, blockStartFrame + frames).
   * Applies late policy and staleAfterFrames age check against host sample time.
   */
  beginBlock(blockStartFrame: number, frames: number, defaultStaleAfterFrames: number = REALTIME_EVENT_LIMITS.defaultStaleAfterFrames): void {
    this.dueCount = 0;
    this.duePos = 0;
    const blockEnd = blockStartFrame + frames;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]!;
      if (!s.active) continue;
      const onset = s.hasOnset ? s.onsetSample : (s.hasOffset ? blockStartFrame + s.offsetInBlock : blockStartFrame);
      const staleFrames = s.staleAfterFrames >= 0 ? s.staleAfterFrames : defaultStaleAfterFrames;
      const age = blockStartFrame - onset;
      if (age > staleFrames) {
        s.active = false;
        this.rejectedStaleCount++;
        continue;
      }
      if (onset < blockStartFrame) {
        // late event inside stale window
        if (this.latePolicy === "drop") {
          s.active = false;
          this.droppedLateCount++;
          continue;
        }
        if (this.latePolicy === "reject") {
          s.active = false;
          this.rejectedLateCount++;
          continue;
        }
        // applyAtBlockStart: due at offset 0
        if (onset < blockStartFrame) { s.hasOnset = false; s.hasOffset = true; s.offsetInBlock = 0; }
      }
      const effectiveOnset = s.hasOnset ? s.onsetSample : (s.hasOffset ? blockStartFrame + s.offsetInBlock : blockStartFrame);
      if (effectiveOnset < blockStartFrame) {
        if (this.latePolicy === "applyAtBlockStart") { s.hasOnset = false; s.hasOffset = true; s.offsetInBlock = 0; }
      }
      if (effectiveOnset >= blockEnd) continue;
      if (this.dueCount < this.dueIdx.length) this.dueIdx[this.dueCount++] = i;
    }
    // insertion sort due indices deterministically (no allocation)
    for (let a = 1; a < this.dueCount; a++) {
      const idx = this.dueIdx[a]!;
      const s = this.slots[idx]!;
      const off = this.offsetOf(s, blockStartFrame);
      const pr = priorityClass(s.kind);
      let b = a - 1;
      while (b >= 0) {
        const other = this.slots[this.dueIdx[b]!]!;
        const ooff = this.offsetOf(other, blockStartFrame);
        const opr = priorityClass(other.kind);
        const greater = ooff > off || (ooff === off && (opr > pr || (opr === pr && (other.seq > s.seq || (other.seq === s.seq && (other.arrivalOrder > s.arrivalOrder))))));
        if (!greater) break;
        this.dueIdx[b + 1] = this.dueIdx[b]!;
        b--;
      }
      this.dueIdx[b + 1] = idx;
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
    if (this.duePos >= this.dueCount) return null;
    const slot = this.slots[this.dueIdx[this.duePos++]!]!;
    if (!slot.active) return this.nextDue();
    slot.active = false;
    this.processedCount++;
    return slot;
  }

  stats(): QueueStats {
    return Object.freeze({
      capacity: this.capacity, pending: this.pending, maxPending: this.maxPending,
      enqueued: this.enqueuedCount, accepted: this.acceptedCount, processed: this.processedCount,
      droppedLate: this.droppedLateCount, rejectedLate: this.rejectedLateCount,
      rejectedStale: this.rejectedStaleCount, rejectedInvalid: this.rejectedInvalidCount,
      overflowDropped: this.overflowDroppedCount, latePolicy: this.latePolicy, overflowPolicy: this.overflowPolicy,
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
