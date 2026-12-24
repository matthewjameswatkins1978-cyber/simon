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
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import type { ScheduledAudioEvent } from "./audio-schedule.js";

export const LIVE_ENVELOPE_SCHEMA = "simon.connect.live-envelope.v1" as const;

/** Capture kinds (same seven as capture) + realtime-only kinds. */
export type LiveEnvelopeKind =
  | "noteOn"
  | "noteOff"
  | "controlChange"
  | "pitchBend"
  | "pressure"
  | "programChange"
  | "polyPressure"
  | "parameter"
  | "patchChange"
  | "panic"
  | "mute"
  | "suspend"
  | "resume";

const SEVEN_BIT_KINDS: ReadonlySet<LiveEnvelopeKind> = new Set([
  "noteOn",
  "noteOff",
  "controlChange",
  "pressure",
  "programChange",
  "parameter",
]);
const ZERO_DATA_KINDS: ReadonlySet<LiveEnvelopeKind> = new Set(["panic", "mute", "suspend", "resume", "patchChange"]);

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
  /** Note / CC number 0..127 (kind-dependent). */
  readonly key?: number;
  /** Kind-dependent: 0..127 seven-bit kinds; 0..16383 pitchBend/polyPressure; finite float for `parameter`; absent for zero-data kinds. */
  readonly value?: number;
  readonly id?: string;
  readonly sourceId: string;
  /** Host-frame staleness budget; consumer rejects when (hostFrame - onsetSample) exceeds it. */
  readonly staleAfterFrames?: number;
  /** Optional deterministic ordering assist ahead of seq (lower runs first). */
  readonly priority?: number;
}

/** Validate one envelope; returns an error message or null. Never coerces. */
export function validateLiveEnvelope(ev: LiveEnvelopeEvent): string | null {
  if (ev.schema !== LIVE_ENVELOPE_SCHEMA) return `schema must be ${LIVE_ENVELOPE_SCHEMA}`;
  if (!Number.isSafeInteger(ev.seq) || ev.seq < 0) return "seq must be a non-negative safe integer";
  if (!Number.isSafeInteger(ev.onsetSample) || ev.onsetSample < 0) return "onsetSample must be a non-negative safe integer";
  if (!Number.isInteger(ev.channel) || ev.channel < 0 || ev.channel > 15) return "channel must be integer 0..15";
  if (ev.offsetInBlock !== undefined && (!Number.isSafeInteger(ev.offsetInBlock) || ev.offsetInBlock < 0)) {
    return "offsetInBlock must be a non-negative safe integer";
  }
  const v = ev.value as number | undefined;
  const k = ev.key as number | undefined;
  const kind = ev.kind;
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
  if (ZERO_DATA_KINDS.has(kind)) {
    if (v !== undefined || k !== undefined) return `${kind} carries no key/value`;
    return null;
  }
  if (kind === "pitchBend") return badInt(v, 0, 16383, "value");
  if (kind === "polyPressure") {
    return intInRange(k, 0, 127, "key") ? badInt(v, 0, 16383, "value") : badInt(k, 0, 127, "key");
  }
  if (kind === "parameter") {
    if (k === undefined) return "parameter events need key (parameter key 0..127)";
    if (!intInRange(k, 0, 127, "key")) return badInt(k, 0, 127, "key");
    return v === undefined || !Number.isFinite(v) ? "parameter value must be finite" : null;
  }
  if (SEVEN_BIT_KINDS.has(kind)) {
    const keyProblem = badInt(k, 0, 127, "key");
    if (keyProblem) return keyProblem;
    return badInt(v, 0, 127, "value");
  }
  return `unknown kind '${String(kind)}'`;
}

/** Deterministic order: offsetInBlock, priority, seq, then id for total order. */
export function compareLiveEnvelopes(a: LiveEnvelopeEvent, b: LiveEnvelopeEvent): number {
  const ao = a.offsetInBlock ?? 0;
  const bo = b.offsetInBlock ?? 0;
  if (ao !== bo) return ao - bo;
  const ap = a.priority ?? 0;
  const bp = b.priority ?? 0;
  if (ap !== bp) return ap - bp;
  if (a.seq !== b.seq) return a.seq - b.seq;
  return (a.id ?? "") < (b.id ?? "") ? -1 : (a.id ?? "") > (b.id ?? "") ? 1 : 0;
}

/**
 * Mint a v1 envelope from a ScheduledAudioEvent. seq comes from the caller's
 * monotonic counter (use LiveEnvelopeSequencer). No timing is recomputed.
 */
export function makeLiveEnvelope(
  source: ScheduledAudioEvent,
  seq: number,
  options: { readonly kind?: LiveEnvelopeKind; readonly priority?: number; readonly staleAfterFrames?: number } = {}
): LiveEnvelopeEvent {
  return Object.freeze({
    schema: LIVE_ENVELOPE_SCHEMA,
    seq,
    onsetSample: source.onsetSample,
    offsetInBlock: source.offsetInBlock,
    kind: options.kind ?? (source.kind as LiveEnvelopeKind),
    channel: source.channel,
    key: source.kind === "programChange" ? undefined : source.key,
    value: source.kind === "programChange" ? undefined : source.value,
    id: source.id,
    sourceId: source.sourceId,
    ...(options.staleAfterFrames !== undefined ? { staleAfterFrames: options.staleAfterFrames } : {}),
    ...(options.priority !== undefined ? { priority: options.priority } : {}),
  });
}

/**
 * Monotonic seq minting helper. One instance per dispatch surface; continuity
 * is preserved across transport stop/start and suspend (no epochs needed).
 */
export class LiveEnvelopeSequencer {
  private last = -1;

  /** Mint the next seq; rejects non-monotonic asks from a reset younger seq. */
  next(): number {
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

/** Age check against the host frame clock (host-owned time). */
export function isStale(ev: LiveEnvelopeEvent, hostFrame: number, defaultStaleAfterFrames = 4096): boolean {
  if (!Number.isFinite(hostFrame)) return true;
  if (ev.seq < 0) return true;
  const budget = ev.staleAfterFrames ?? defaultStaleAfterFrames;
  if (!Number.isFinite(budget) || budget < 0) return true;
  return hostFrame - ev.onsetSample > budget;
}
