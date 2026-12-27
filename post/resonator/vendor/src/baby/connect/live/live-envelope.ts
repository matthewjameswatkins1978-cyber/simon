/**
 * Simon Baby Connect — versioned live event envelope v1
 * (simon.connect.live-envelope.v1, SIMON-CONNECT-PERFORMANCE-002 follow-up).
 *
 * The realtime dispatch contract agreed with Sound's AudioWorklet host
 * (SIMON-SOUND-REALTIME-003). It augments the committed ScheduledAudioEvent
 * sample-schedule shape with Connect-minted dispatch identity and staleness:
 * Connect mints `seq` (monotonic per dispatch surface, continuity preserved
 * across stop/start/suspend); ordering is (offset, priority, seq, arrival);
 * stale = seq below the per-source last-seq or age over staleAfterFrames
 * against the *host* sample clock. Connect never owns or reads a wall clock,
 * never advances sample time, and never queues: the consuming host (Sound's
 * worklet) applies its own bounded queue and late/overflow policy
 * (drop | applyAtBlockStart | reject), with `drop` matching SharedClock's
 * default late policy.
 *
 * Mapping to Sound's pending marker 'simon.connect.live-envelope.v1-pending':
 * field names here are canonical; v2 renames (if ever) get their own schema
 * string, never a silent alias.
 *
 * v1 field notes (agreed with Sound's worklet before alignment):
 * - `channelPressure` (not `pressure`); numeric `channel`, `sourceId` required.
 * - `parameter` carries either numeric `key` 0..127 or a canonical `target`
 *   control path, never both; `patchChange` carries `target` (patch id) only.
 * - Default priority ladder in LIVE_ENVELOPE_PRIORITY; stale default 4800.
 * - `mute` carries REQUIRED numeric `value` 0|1 (0=unmute, 1=mute) and no
 *   `key`; optional `target` is accepted and ignored. No toggle semantics:
 *   producers mint explicit state (agreed with Sound's worklet).
 * - Optional `epoch`: safe integer >= 0, minted by Connect per transport
 *   session; absence is valid (legacy surfaces). Consumers reject events
 *   whose epoch (when present) does not match their current epoch.
 * - makeLiveEnvelope drops key/value for canonical key-less/value-less
 *   kinds, and mints target-mode parameter/patchChange via `options.target`.
 * - Unknown extra fields are ignored by consumers, never rejected
 *   (forward-compatible within v1; renames only ever ship as v2 schemas).
 * - seq is bounded by Number.MAX_SAFE_INTEGER: LiveEnvelopeSequencer.next()
 *   throws once exhausted; restarting transport mints a fresh epoch.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import type { ScheduledAudioEvent } from "./audio-schedule.js";

export const LIVE_ENVELOPE_SCHEMA = "simon.connect.live-envelope.v1" as const;

/** Capture kinds (same seven as capture, incl. channelPressure) + realtime-only kinds. */
export type LiveEnvelopeKind =
  | "noteOn"
  | "noteOff"
  | "controlChange"
  | "pitchBend"
  | "channelPressure"
  | "programChange"
  | "polyPressure"
  | "parameter"
  | "patchChange"
  | "panic"
  | "mute"
  | "suspend"
  | "resume";

/** Agreed default priority ladder; producers may pass a finer numeric priority (e.g. class*100). */
export const LIVE_ENVELOPE_PRIORITY = Object.freeze({
  control: 0, // panic/mute/suspend/resume
  patch: 1, // parameter/patchChange
  notes: 2, // noteOn/noteOff
  expression: 3, // CC/bend/pressure
  program: 4,
} as const);

export const LIVE_ENVELOPE_DEFAULT_STALE_FRAMES = 4800;

/**
 * Canonical admission limits for v1 envelopes (SIMON-02-CONNECT-REVIEW-R1 F02).
 * Mirroring Sound's consumer bounds (maxSourceId/maxId 128, maxPriorityMagnitude
 * 1e6, maxBlockFrames 8192, maxStaleAfterFrames 480000) so admission is one
 * shared policy; the host may not silently widen them.
 */
export const LIVE_ENVELOPE_LIMITS = Object.freeze({
  maxSourceIdLength: 128,
  maxIdLength: 128,
  maxPriorityMagnitude: 1e6,
  maxBlockFrames: 8192,
  maxStaleAfterFrames: 480000,
} as const);

const SEVEN_BIT_KINDS: ReadonlySet<LiveEnvelopeKind> = new Set(["noteOn", "noteOff", "controlChange", "channelPressure"]);
/** Kinds whose semantic value could not be represented by a numeric key/value: they carry `target` instead. */
const VALUELESS_BUTTON_KINDS: ReadonlySet<LiveEnvelopeKind> = new Set(["panic", "suspend", "resume"]);
/** mute carries explicit state only; no key, no free-form numeric. */
const MUTE_VALUE_SET: ReadonlySet<number> = new Set([0, 1]);
/** Kinds whose canonical envelope carries no key (producer drops source.key; pitchBend added by TerraBat witness SIMON-TERRABAT-CONNECT-PITCHBEND). */
const KEY_ABSENT_KINDS: ReadonlySet<LiveEnvelopeKind> = new Set(["programChange", "mute", "panic", "suspend", "resume", "patchChange", "pitchBend"]);
/** Kinds whose canonical envelope carries no value (producer drops source.value). */
const VALUE_ABSENT_KINDS: ReadonlySet<LiveEnvelopeKind> = new Set(["panic", "suspend", "resume", "patchChange"]);

export interface LiveEnvelopeEvent {
  readonly schema: typeof LIVE_ENVELOPE_SCHEMA;
  /** Connect-minted, strictly increasing per dispatch surface; survives transport stop/start/suspend. */
  readonly seq: number;
  /** Absolute sample frame of the onset on the negotiated sampleRate (from the schedule seam). */
  readonly onsetSample: number;
  /** Offset inside the current render quantum when dispatched inside one (0..blockFrames-1). */
  readonly offsetInBlock?: number;
  readonly kind: LiveEnvelopeKind;
  readonly channel: number;
  /** Note / CC number 0..127 (kind-dependent); absent for programChange/parameter-with-target/patchChange/tests zero-data. */
  readonly key?: number;
  /** Kind-dependent: 0..127 seven-bit kinds; 0..16383 pitchBend/polyPressure; program 0..127 for programChange; finite float for `parameter`; absent for zero-data kinds. */
  readonly value?: number;
  /** Canonical control path for `parameter` (e.g. "sound.cutoff") and patch identifier for `patchChange`. */
  readonly target?: string;
  /** Arrival order at the consumer, when the queue observes it; tiebreak after seq. */
  readonly arrivalOrder?: number;
  readonly id?: string;
  readonly sourceId: string;
  /** Host-frame staleness budget; consumer rejects when (hostFrame - onsetSample) exceeds it. */
  readonly staleAfterFrames?: number;
  /** Optional deterministic ordering assist ahead of seq (lower runs first). */
  readonly priority?: number;
  /** Connect-minted transport-session identity (safe integer >= 0); absent is valid. */
  readonly epoch?: number;
}

/** Validate one envelope; returns an error message or null. Never coerces. */
export function validateLiveEnvelope(ev: LiveEnvelopeEvent): string | null {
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
  const v = ev.value as number | undefined;
  const k = ev.key as number | undefined;
  const kind = ev.kind;
  if (typeof kind !== "string") return "kind must be a string";
  if (ev.target !== undefined && (typeof ev.target !== "string" || ev.target.length === 0 || ev.target.length > 256)) {
    return "target must be a non-empty string of at most 256 characters";
  }
  if (ev.arrivalOrder !== undefined && !Number.isSafeInteger(ev.arrivalOrder)) {
    return "arrivalOrder must be a safe integer";
  }
  const intInRange = (x: number | undefined, lo: number, hi: number, label: string): boolean =>
    x !== undefined && Number.isInteger(x) && x >= lo && x <= hi;
  const badInt = (x: number | undefined, lo: number, hi: number, label: string): string | null =>
    x === undefined
      ? `${label} is required for ${kind}`
      : !Number.isInteger(x)
        ? `${label} must be integer ${lo}..${hi}`
        : x < lo || x > hi
          ? `${label} must be integer ${lo}..${hi}`
          : null;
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

/** Default priority for a kind via the agreed ladder; explicit priority always wins. */
export function defaultPriorityForKind(kind: LiveEnvelopeKind): number {
  if (VALUELESS_BUTTON_KINDS.has(kind) || kind === "mute") return LIVE_ENVELOPE_PRIORITY.control;
  if (kind === "parameter" || kind === "patchChange") return LIVE_ENVELOPE_PRIORITY.patch;
  if (kind === "noteOn" || kind === "noteOff") return LIVE_ENVELOPE_PRIORITY.notes;
  if (kind === "programChange") return LIVE_ENVELOPE_PRIORITY.program;
  return LIVE_ENVELOPE_PRIORITY.expression; // CC/bend/channelPressure/polyPressure
}

/** Deterministic order: offsetInBlock, priority, seq, then arrivalOrder (observed) or id for total order. */
export function compareLiveEnvelopes(a: LiveEnvelopeEvent, b: LiveEnvelopeEvent): number {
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

/**
 * Mint a v1 envelope from a ScheduledAudioEvent. seq comes from the caller's
 * monotonic counter (use LiveEnvelopeSequencer). No timing is recomputed.
 */
export function makeLiveEnvelope(
  source: ScheduledAudioEvent,
  seq: number,
  options: { readonly kind?: LiveEnvelopeKind; readonly priority?: number; readonly staleAfterFrames?: number; readonly epoch?: number; readonly target?: string } = {}
): LiveEnvelopeEvent {
  const kind = options.kind ?? (source.kind as LiveEnvelopeKind);
  // Target mode: parameter/patchChange take the canonical control-path / patch id.
  // ScheduledAudioEvent itself never carries target; callers pass it via options
  // (or a source widened with a target field, which is honoured when present).
  const target = options.target ?? ("target" in source ? (source as { readonly target?: string }).target : undefined);
  const keyAbsent = KEY_ABSENT_KINDS.has(kind) || (kind === "parameter" && target !== undefined);
  return Object.freeze({
    schema: LIVE_ENVELOPE_SCHEMA,
    seq,
    onsetSample: source.onsetSample,
    offsetInBlock: source.offsetInBlock,
    kind,
    channel: source.channel,
    // Canonical kinds without key/value drop the always-present ScheduledAudioEvent fields.
    key: keyAbsent ? undefined : source.key,
    // programChange encodes the program number in source.value (see capture fields);
    // patchChange/panic/suspend/resume carry neither; mute copies value only when it is already canonical 0|1.
    value: kind === "mute"
      ? source.value === 0 || source.value === 1 ? source.value : undefined
      : VALUE_ABSENT_KINDS.has(kind) ? undefined : source.value,
    ...(target !== undefined ? { target } : {}),
    ...(source.id !== undefined ? { id: source.id } : {}),
    sourceId: source.sourceId,
    ...(options.staleAfterFrames !== undefined ? { staleAfterFrames: options.staleAfterFrames } : {}),
    ...(options.epoch !== undefined ? { epoch: options.epoch } : {}),
    // Stamp the agreed kind-ladder priority unless an explicit finer value is supplied.
    priority: options.priority ?? defaultPriorityForKind(options.kind ?? (source.kind as LiveEnvelopeKind)),
  });
}

/**
 * Monotonic seq minting helper. One instance per dispatch surface; continuity
 * is preserved across transport stop/start and suspend (no epochs needed).
 */
export class LiveEnvelopeSequencer {
  private last = -1;

  /** Mint the next seq; throws once Number.MAX_SAFE_INTEGER is exhausted (mint a new epoch). */
  next(): number {
    if (this.last >= Number.MAX_SAFE_INTEGER) {
      throw new Error("LiveEnvelopeSequencer exhausted: restart transport and mint a new epoch");
    }
    return ++this.last;
  }

  get lastIssued(): number {
    return this.last;
  }

  /** Consumer-side acceptance gate: reject seq below the per-source last-seq. */
  accepts(seq: number): boolean {
    return Number.isSafeInteger(seq) && seq > this.last;
  }

  /** Observe an accepted seq (bulk catch-up). */
  observe(seq: number): void {
    if (Number.isSafeInteger(seq) && seq > this.last) this.last = seq;
  }

  reset(): void {
    this.last = -1;
  }
}

/** Age check against the host frame clock (host-owned time). Default 4800 frames, matching Sound's consumer. */
export function isStale(ev: LiveEnvelopeEvent, hostFrame: number, defaultStaleAfterFrames = LIVE_ENVELOPE_DEFAULT_STALE_FRAMES): boolean {
  if (!Number.isFinite(hostFrame)) return true;
  if (ev.seq < 0) return true;
  const budget = ev.staleAfterFrames ?? defaultStaleAfterFrames;
  if (!Number.isFinite(budget) || budget < 0) return true;
  return hostFrame - ev.onsetSample > budget;
}

/**
 * Canonical consumer-side acceptance gate for a stream of envelopes from many
 * sources, enforcing the agreed epoch/reconnect and bounded per-source sequence
 * policy (mirrored by Sound's worklet consumer; this is the Connect oracle):
 * - `epoch` absent: legacy watermark per sourceId (strict monotonic seq).
 * - `epoch` below the gate's current epoch: rejected as a stale reconnect.
 * - `epoch` above the gate's current epoch: adopted as a fresh transport
 *   session; every per-source watermark resets and the new epoch becomes current.
 * - equal epoch (or legacy): seq must exceed the source's last accepted seq.
 * The source map is bounded: at capacity, the least-recently-seen source is
 * evicted (deterministic, oldest-wins) rather than growing without bound.
 * Callers run validateLiveEnvelope first; this gate adds no kind/range logic.
 */
export class LiveEnvelopeSourceGate {
  private readonly watermarks = new Map<string, number>(); // sourceId -> last accepted seq
  private currentEpoch: number | undefined;

  constructor(private readonly capacity = 128) {
    if (!Number.isSafeInteger(capacity) || capacity < 1) throw new Error("SourceGate capacity must be a positive safe integer");
  }

  /** Returns null when the envelope is acceptable, else a stable refusal reason. */
  check(ev: LiveEnvelopeEvent): string | null {
    const err = validateLiveEnvelope(ev);
    if (err) return err;
    if (ev.epoch !== undefined) {
      if (this.currentEpoch !== undefined && ev.epoch < this.currentEpoch) return "stale_epoch";
      if (this.currentEpoch === undefined || ev.epoch > this.currentEpoch) {
        // Fresh transport session: adopt and reset every tracked watermark deterministically.
        this.currentEpoch = ev.epoch;
        this.watermarks.clear();
      }
    }
    const last = this.watermarks.get(ev.sourceId);
    if (last !== undefined && ev.seq <= last) {
      return ev.epoch !== undefined ? "stale_seq" : "replay_or_reorder";
    }
    // Bounded bookkeeping: evict the least-recently-seen source at capacity.
    if (last === undefined && this.watermarks.size >= this.capacity) {
      const oldest = this.watermarks.keys().next().value;
      if (oldest !== undefined) this.watermarks.delete(oldest);
    }
    this.watermarks.delete(ev.sourceId);
    this.watermarks.set(ev.sourceId, ev.seq); // refresh recency
    return null;
  }

  get epoch(): number | undefined {
    return this.currentEpoch;
  }

  /** Last accepted seq for a source, or undefined. */
  lastSeq(sourceId: string): number | undefined {
    return this.watermarks.get(sourceId);
  }

  get trackedSources(): number {
    return this.watermarks.size;
  }

  reset(): void {
    this.watermarks.clear();
    this.currentEpoch = undefined;
  }
}
