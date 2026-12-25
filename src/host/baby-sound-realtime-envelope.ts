/**
 * Simon Baby Sound — Connect live-envelope v1 consumer contract
 * (simon.connect.live-envelope.v1, SIMON-02-SOUND-REPAIR).
 *
 * Connect owns transport, capture, scheduling, seq/epoch minting and the
 * canonical descriptor (src/baby/connect/live/live-envelope.ts). Sound's
 * AudioWorklet is the bounded consumer: it re-validates every event at the
 * boundary against the same v1 field names, ranges, units and priority ladder
 * (defense in depth, no second clock, no second transport).
 *
 * Agreed v1 semantics (Connect @ ce5b6c3 + SIMON-02 contract sync):
 * - schema: "simon.connect.live-envelope.v1"; unknown extra fields ignored.
 * - ordering: (sampleOffset, priority ascending, seq ascending, consumer
 *   arrival order, id) — default priority ladder below.
 * - mute carries EXPLICIT state value 0|1 (0=unmute, 1=mute), no key; no toggle.
 * - panic/suspend/resume are valueless buttons (no key/value).
 * - channelPressure value 0..127; polyPressure key 0..127 + value 0..16383;
 *   pitchBend value 0..16383; noteOn/noteOff/controlChange key+value 0..127;
 *   programChange value-only 0..127; parameter target XOR key + finite value;
 *   patchChange target only.
 * - optional epoch: safe integer >= 0. Absent keeps the legacy per-source seq
 *   watermark. Present: a lower epoch is rejected as stale_epoch; a higher
 *   epoch is adopted as a fresh transport session (seq watermark resets);
 *   equal epoch keeps strict monotonic seq.
 * - seq is a non-negative safe integer bounded by Number.MAX_SAFE_INTEGER.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

export const LIVE_ENVELOPE_SCHEMA = "simon.connect.live-envelope.v1" as const;

/** Default priority ladder agreed with Connect (lower runs first). */
export const LIVE_ENVELOPE_PRIORITY = Object.freeze({
  control: 0, // panic/mute/suspend/resume
  patch: 1, // parameter/patchChange
  notes: 2, // noteOn/noteOff
  expression: 3, // controlChange/pitchBend/channelPressure/polyPressure
  program: 4, // programChange
} as const);

export const LIVE_ENVELOPE_DEFAULT_STALE_FRAMES = 4_800;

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
  defaultStaleAfterFrames: 4_800, // 100 ms @ 48 kHz
  maxStaleAfterFrames: 480_000, // 10 s @ 48 kHz
  maxBlockFrames: 8192,
  maxParameterValue: 1e9,
  maxTuningCents: 2400,
  maxPriorityMagnitude: 1e6,
});

export interface RealtimeScheduledEventInput {
  /** Canonical v1 marker. When present the full canonical envelope rules apply. */
  readonly schema?: string;
  readonly id?: string;
  readonly seq?: number;
  /** Connect transport-session epoch (safe integer >= 0); absent is valid. */
  readonly epoch?: number;
  readonly kind: RealtimeEventKind;
  /** Explicit ordering priority (lower runs first); defaults to the kind ladder. */
  readonly priority?: number;
  /** Explicit canonical tiebreak after seq (signed safe integer; used when both events carry one, else id). */
  readonly arrivalOrder?: number;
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

/** Default priority for a kind via the agreed ladder (mirrors Connect). */
export function defaultPriorityForKind(kind: RealtimeEventKind): number {
  switch (kind) {
    case "panic": case "mute": case "suspend": case "resume": return LIVE_ENVELOPE_PRIORITY.control;
    case "parameter": case "patchChange": return LIVE_ENVELOPE_PRIORITY.patch;
    case "noteOn": case "noteOff": return LIVE_ENVELOPE_PRIORITY.notes;
    case "programChange": return LIVE_ENVELOPE_PRIORITY.program;
    default: return LIVE_ENVELOPE_PRIORITY.expression;
  }
}

const SAFETY_CONTROL_CCS: ReadonlySet<number> = new Set([64, 120, 123]);

/**
 * Safety-critical kinds/controls that must not be lost to normal overflow or
 * ordinary late-drop: note-off, sustain (CC64), all-sound-off (CC120),
 * all-notes-off (CC123), panic, explicit mute and suspend/resume lifecycle.
 */
export function isSafetyCriticalEvent(e: { readonly kind: RealtimeEventKind; readonly key?: number }): boolean {
  switch (e.kind) {
    case "panic": case "noteOff": case "mute": case "suspend": case "resume":
      return true;
    case "controlChange":
      return e.key !== undefined && SAFETY_CONTROL_CCS.has(e.key);
    default:
      return false;
  }
}

const isSafeInt = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x);

/**
 * Validate one realtime event. Returns an error message or null. Never coerces.
 * When `schema` is present the canonical simon.connect.live-envelope.v1 rules
 * apply (mirroring Connect's validateLiveEnvelope + Sound's bounded fields).
 * Without `schema`, the legacy Sound ScheduledAudioEvent shape is validated for
 * the same field ranges with historical optional defaults preserved.
 */
export function validateRealtimeEvent(ev: unknown): string | null {
  if (!ev || typeof ev !== "object" || Array.isArray(ev)) return "event must be an object";
  const e = ev as Record<string, unknown>;
  if (typeof e.kind !== "string" || !(ALL_REALTIME_EVENT_KINDS as readonly string[]).includes(e.kind)) {
    return `unknown event kind '${String(e.kind)}'`;
  }
  const kind = e.kind as RealtimeEventKind;
  const canonical = e.schema !== undefined;
  if (canonical && e.schema !== LIVE_ENVELOPE_SCHEMA) return `schema must be ${LIVE_ENVELOPE_SCHEMA}`;
  if (e.channel !== undefined && (!Number.isInteger(e.channel) || (e.channel as number) < 0 || (e.channel as number) > 15)) {
    return "channel must be integer 0..15";
  }
  if (canonical && e.channel === undefined) return "channel is required";
  if (e.id !== undefined && (typeof e.id !== "string" || (e.id as string).length > REALTIME_EVENT_LIMITS.maxIdLength)) {
    return `id must be a string of at most ${REALTIME_EVENT_LIMITS.maxIdLength} characters`;
  }
  if (e.sourceId !== undefined && (typeof e.sourceId !== "string" || (e.sourceId as string).length === 0 || (e.sourceId as string).length > REALTIME_EVENT_LIMITS.maxSourceIdLength)) {
    return `sourceId must be a non-empty string of at most ${REALTIME_EVENT_LIMITS.maxSourceIdLength} characters`;
  }
  if (canonical && e.sourceId === undefined) return "sourceId is required";
  if (e.seq !== undefined && (!isSafeInt(e.seq) || e.seq < 0)) return "seq must be a non-negative safe integer";
  if (canonical && e.seq === undefined) return "seq is required";
  if (e.epoch !== undefined && (!isSafeInt(e.epoch) || e.epoch < 0)) return "epoch must be a non-negative safe integer";
  if (e.onsetSample !== undefined && (!isSafeInt(e.onsetSample) || e.onsetSample < 0)) return "onsetSample must be a non-negative safe integer";
  if (canonical && e.onsetSample === undefined) return "onsetSample is required";
  if (e.offsetInBlock !== undefined && (!isSafeInt(e.offsetInBlock) || e.offsetInBlock < 0 || e.offsetInBlock > REALTIME_EVENT_LIMITS.maxBlockFrames)) {
    return `offsetInBlock must be a non-negative safe integer <= ${REALTIME_EVENT_LIMITS.maxBlockFrames}`;
  }
  if (e.staleAfterFrames !== undefined && (!isSafeInt(e.staleAfterFrames) || e.staleAfterFrames < 0 || e.staleAfterFrames > REALTIME_EVENT_LIMITS.maxStaleAfterFrames)) {
    return `staleAfterFrames must be a non-negative safe integer <= ${REALTIME_EVENT_LIMITS.maxStaleAfterFrames}`;
  }
  if (e.priority !== undefined && (typeof e.priority !== "number" || !Number.isFinite(e.priority) || Math.abs(e.priority) > REALTIME_EVENT_LIMITS.maxPriorityMagnitude)) {
    return `priority must be finite in [-${REALTIME_EVENT_LIMITS.maxPriorityMagnitude}, ${REALTIME_EVENT_LIMITS.maxPriorityMagnitude}]`;
  }
  if (e.arrivalOrder !== undefined && !isSafeInt(e.arrivalOrder)) return "arrivalOrder must be a safe integer";
  if (e.target !== undefined && (typeof e.target !== "string" || (e.target as string).length === 0 || (e.target as string).length > REALTIME_EVENT_LIMITS.maxTargetLength)) {
    return `target must be a non-empty string of at most ${REALTIME_EVENT_LIMITS.maxTargetLength} characters`;
  }
  const key = e.key;
  const value = e.value;
  const hasKey = key !== undefined;
  const hasValue = value !== undefined;
  if (hasValue && (typeof value !== "number" || !Number.isFinite(value))) return "value must be finite";
  if (!canonical) {
    // Legacy Sound ScheduledAudioEvent shape keeps its historical strict checks.
    if (hasKey && (!Number.isInteger(key) || (key as number) < 0 || (key as number) > 127)) return "key must be integer 0..127";
    if (e.tuningCents !== undefined && (typeof e.tuningCents !== "number" || !Number.isFinite(e.tuningCents) || Math.abs(e.tuningCents) > REALTIME_EVENT_LIMITS.maxTuningCents)) {
      return `tuningCents must be finite in [-${REALTIME_EVENT_LIMITS.maxTuningCents}, ${REALTIME_EVENT_LIMITS.maxTuningCents}]`;
    }
    if (kind === "parameter" || kind === "patchChange") {
      if (typeof e.target !== "string" || e.target.length === 0) return `${kind} requires non-empty target`;
    }
    if (kind === "parameter" && !hasValue) return "parameter requires value";
    return null;
  }
  // Canonical v1 admission mirrors Connect validateLiveEnvelope exactly (common
  // bounds/types per kind; ignored Sound-extension fields such as tuningCents).
  const requireInt = (x: unknown, lo: number, hi: number, label: string): string | null =>
    x === undefined
      ? `${label} is required for ${kind}`
      : !Number.isInteger(x) || (x as number) < lo || (x as number) > hi
        ? `${label} must be integer ${lo}..${hi}`
        : null;
  switch (kind) {
    case "panic": case "suspend": case "resume":
      if (hasKey || hasValue) return `${kind} carries no key/value`;
      return null;
    case "mute":
      if (hasKey) return "mute carries no key";
      if (!hasValue || !Number.isInteger(value) || ((value as number) !== 0 && (value as number) !== 1)) {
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
      if (e.target !== undefined) {
        if (hasKey) return "parameter with target must not carry numeric key";
        return !hasValue || typeof value !== "number" || !Number.isFinite(value) ? "parameter value must be finite" : null;
      }
      const kp = requireInt(key, 0, 127, "key");
      if (kp) return "parameter events need key (parameter key 0..127) or target";
      return !hasValue || typeof value !== "number" || !Number.isFinite(value) ? "parameter value must be finite" : null;
    }
    case "patchChange":
      if (e.target === undefined) return "patchChange needs target (patch id)";
      if (hasValue || hasKey) return "patchChange carries target only";
      return null;
    case "programChange":
      if (hasKey) return "programChange carries value only (program 0..127), not key";
      return requireInt(value, 0, 127, "value");
    case "noteOn": case "noteOff": case "controlChange": case "channelPressure": {
      const kp = requireInt(key, 0, 127, "key");
      if (kp) return kp;
      return requireInt(value, 0, 127, "value");
    }
  }
  return null;
}

/** Compact machine-readable contract for AI-first discovery (no manual dump). */
export function describeRealtimeEventContract(): Record<string, unknown> {
  return Object.freeze({
    schema: LIVE_ENVELOPE_SCHEMA,
    version: 1,
    owner: "Connect owns transport, timing, seq/epoch minting and canonical validation; Sound worklet is the bounded consumer.",
    kinds: Object.freeze([...ALL_REALTIME_EVENT_KINDS]),
    requiredFields: Object.freeze(["schema", "seq", "onsetSample", "kind", "channel", "sourceId"]),
    fields: Object.freeze({
      seq: { type: "safeInteger", min: 0, max: Number.MAX_SAFE_INTEGER, note: "monotonic per source/epoch; exhaustion requires a new epoch" },
      epoch: { type: "safeInteger", min: 0, optional: true, note: "global transport epoch: lower epoch rejected as stale_epoch; higher epoch adopts fresh session and clears every tracked source seq watermark; absent keeps current watermarks (Connect LiveEnvelopeSourceGate semantics)" },
      onsetSample: { type: "safeInteger", unit: "frames", min: 0 },
      offsetInBlock: { type: "safeInteger", unit: "frames", min: 0, max: REALTIME_EVENT_LIMITS.maxBlockFrames, optional: true },
      staleAfterFrames: { type: "safeInteger", unit: "frames", min: 0, max: REALTIME_EVENT_LIMITS.maxStaleAfterFrames, optional: true },
      priority: { type: "finiteNumber", min: -REALTIME_EVENT_LIMITS.maxPriorityMagnitude, max: REALTIME_EVENT_LIMITS.maxPriorityMagnitude, optional: true },
      channel: { type: "integer", min: 0, max: 15 },
      key: { type: "integer", min: 0, max: 127, note: "note/CC/polyPressure key; parameter key when target absent" },
      value: { type: "number", note: "0..127 seven-bit kinds; 0..16383 pitchBend/polyPressure; 0..127 programChange; 0|1 mute; finite parameter target unit" },
      target: { type: "string", minLength: 1, maxLength: REALTIME_EVENT_LIMITS.maxTargetLength },
      sourceId: { type: "string", minLength: 1, maxLength: REALTIME_EVENT_LIMITS.maxSourceIdLength },
      tuningCents: { type: "finiteNumber", unit: "cents", min: -REALTIME_EVENT_LIMITS.maxTuningCents, max: REALTIME_EVENT_LIMITS.maxTuningCents, optional: true, soundExtension: true, note: "Sound extension outside canonical Connect v1; valid values within bounds apply; out-of-range/malformed values are ignored as unknown extras on canonical envelopes (never rejected), while legacy Sound events keep strict validation" },
    }),
    priorityLadder: LIVE_ENVELOPE_PRIORITY,
    ordering: "sample offset, priority ascending, seq ascending, explicit arrivalOrder (signed safe integer) when both events carry one, else id (Connect compareLiveEnvelopes); internal admission serial is only a final deterministic tiebreak/legacy fallback and overflow-age key",
    arrivalOrder: "optional signed safe integer tiebreak after seq when both events carry it; otherwise comparator falls back to id (matches Connect compareLiveEnvelopes)",
    mute: "explicit state value 0|1 (no toggle, no key)",
    admission: Object.freeze({
      canonical: "Envelopes carrying schema='simon.connect.live-envelope.v1' follow the single shared Connect/Sound admission policy (Connect LIVE_ENVELOPE_LIMITS: sourceId/id <=128, priority |p|<=1e6, offsetInBlock<=8192, staleAfterFrames<=480000, pitchBend carries no key, raw-type guard).",
      legacySchemaAbsent: "Objects without schema take Sound's separate legacy ScheduledAudioEvent compatibility path (historical optional defaults; strict legacy field checks). This is not part of canonical v1 admission.",
      soundExtension: "tuningCents is a Sound extension outside canonical v1; valid values within +/-2400 cents apply, malformed/out-of-range values are ignored on canonical envelopes (never rejected) and sanitized to 0.",
    }),
    sourceGate: Object.freeze({
      epoch: "global transport epoch; higher clears all tracked source watermarks",
      seq: "per-source last accepted seq; seq <= last refuses stale_seq when epoch is present, replay_or_reorder when epoch is absent",
      tracking: "bounded LRU map sourceId -> lastSeq (maxSources, default 128); at capacity the least-recently-seen source is evicted (counted sourceEvictions), never refusing an event for source-map capacity",
      accounting: "acceptedSafety = processedSafety + pendingSafety + clearedPendingSafety (safety events are never late-dropped, age-expired or overflow-evicted; clearPending/panic counts explicit)",
    }),
    safetyCritical: Object.freeze(["noteOff", "controlChange CC64 sustain", "controlChange CC120 all-sound-off", "controlChange CC123 all-notes-off", "panic", "mute", "suspend", "resume"]),
    limits: REALTIME_EVENT_LIMITS,
    latePolicies: Object.freeze(["drop", "applyAtBlockStart", "reject"]),
    overflowPolicies: Object.freeze(["dropNew", "dropOldest"]),
    safety: Object.freeze({
      reserve: "Safety events may use the full capacity; normal events are bounded to capacity - safetyReserve.",
      late: "Safety events are applied at block start instead of being dropped/rejected as late or stale.",
      overflow: "On safety overflow the queue raises a transition flag and the engine performs an emergency all-notes-off.",
    }),
    rejectionCodes: Object.freeze(["invalid", "stale_seq", "replay_or_reorder", "stale_epoch", "queue_full", "batch_limit", "safety_overflow"]),
  });
}
