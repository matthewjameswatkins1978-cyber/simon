/**
 * Simon Baby Connect — SIMON-callable projection of finite Connect operations
 * (SIMON-02-INTEGRATE-001 follow-up to the peer-assistance directive).
 *
 * Closes the "pureLibraries: [] / no capability manifest" gap Mummy's
 * integration acceptance called out, WITHOUT a duplicate registry: these are
 * projected through the existing shared pipeline (registerBabyContributions ->
 * projectPureLibraryModule / projectCapabilityManifestModule in
 * `src/library/registry.ts`).
 *
 * - `BABY_CONNECT_LIBRARY` (module `baby.connect`): finite PURE operations over
 *   the live-envelope contract, each returning a structured refusal record
 *   (`{ ok, ..., error }`) instead of throwing; no mutators, no state, no
 *   transport access, bounded fuel/alloc, browser + Node pure.
 * - `BABY_CONNECT_ADAPTERS`: granted HOST capability entries (explicit
 *   host-scoped adapters). Constructing them in SIMON yields immutable
 *   `action` values; the host executes only after its own grant verification.
 *   No capability here performs I/O inside the interpreter.
 *
 * Projection conventions (documented contract, not silent coercion):
 * - Envelope optional numeric fields are carried in the canonical SIMON record
 *   as `-1` = absent; optional text fields as `""` = absent. Exported
 *   conversion never invents values: validation runs on the canonical form.
 * - The record shapes below use the final v1 field names — no aliases (v2
 *   schemas, if ever, would get their own names).
 */

import {
  type CapabilityContract,
  type CapabilityManifest,
  TYPE_BOOL,
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
  type PureFnContext,
  type PureLibrary,
  typeRecord,
  type SimonType,
  type SimonValue,
} from "../../core/types.js";
import { defaultPriorityForKind, isStale, LIVE_ENVELOPE_SCHEMA, LIVE_ENVELOPE_PRIORITY, validateLiveEnvelope, type LiveEnvelopeEvent, type LiveEnvelopeKind } from "./live/live-envelope.js";

const REFUSAL = (): SimonType => typeRecord({ ok: TYPE_BOOL, error: TYPE_TEXT });

const KIND_NAMES = Object.freeze([
  "noteOn",
  "noteOff",
  "controlChange",
  "pitchBend",
  "channelPressure",
  "polyPressure",
  "programChange",
  "parameter",
  "patchChange",
  "panic",
  "mute",
  "suspend",
  "resume",
] as const);

const NUM_ABSENT = -1;
const TEXT_ABSENT = "";


/** Adapter over PureFnContract impl shape: typed arg tuples without readonly/mutable friction. */
const wrap1 = (f: (a: SimonValue, ctx: PureFnContext) => SimonValue) => (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => f(args[0]!, ctx);
const wrap2 = (f: (a: SimonValue, b: SimonValue, ctx: PureFnContext) => SimonValue) => (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => f(args[0]!, args[1]!, ctx);
const wrap3 = (f: (a: SimonValue, b: SimonValue, c: SimonValue, ctx: PureFnContext) => SimonValue) => (args: readonly SimonValue[], ctx: PureFnContext): SimonValue => f(args[0]!, args[1]!, args[2]!, ctx);

/** Canonical full-field v1 envelope record type for the SIMON facade. */
export const TYPE_ENVELOPE_RECORD: SimonType = typeRecord({
  schema: TYPE_TEXT,
  seq: TYPE_NUM,
  onsetSample: TYPE_NUM,
  offsetInBlock: TYPE_NUM, // NUM_ABSENT = absent
  kind: TYPE_TEXT,
  channel: TYPE_NUM,
  key: TYPE_NUM, // NUM_ABSENT = absent
  value: TYPE_NUM, // NUM_ABSENT = absent
  target: TYPE_TEXT, // TEXT_ABSENT = absent
  arrivalOrder: TYPE_NUM, // NUM_ABSENT = absent
  id: TYPE_TEXT, // TEXT_ABSENT = absent
  sourceId: TYPE_TEXT,
  staleAfterFrames: TYPE_NUM, // NUM_ABSENT = absent
  priority: TYPE_NUM, // NUM_ABSENT = absent
  epoch: TYPE_NUM, // NUM_ABSENT = absent
});

/** Canonical gate/producer report record. */
export const TYPE_GATE_REPORT: SimonType = typeRecord({
  ok: TYPE_BOOL,
  error: TYPE_TEXT,
  stale: TYPE_BOOL,
  priority: TYPE_NUM,
});

/** Convert a canonical full-field record into a validator-shaped event (never coerces values). */
export function envelopeRecordToEvent(rec: unknown): { readonly event: LiveEnvelopeEvent; readonly reject: string | null } {
  if (typeof rec !== "object" || rec === null || Array.isArray(rec)) {
    return { event: undefined as unknown as LiveEnvelopeEvent, reject: "expected canonical envelope record" };
  }
  const r = rec as Record<string, unknown>;
  const abs = (v: unknown, absent: number | string): unknown => (v === absent ? undefined : v);
  const event: LiveEnvelopeEvent = {
    schema: typeof r.schema === "string" ? (r.schema as typeof LIVE_ENVELOPE_SCHEMA) : ("" as unknown as typeof LIVE_ENVELOPE_SCHEMA),
    seq: typeof r.seq === "number" ? r.seq : Number.NaN,
    onsetSample: typeof r.onsetSample === "number" ? r.onsetSample : Number.NaN,
    ...(r.offsetInBlock === NUM_ABSENT ? {} : { offsetInBlock: r.offsetInBlock as number }),
    kind: (typeof r.kind === "string" ? r.kind : "") as LiveEnvelopeKind,
    channel: typeof r.channel === "number" ? r.channel : Number.NaN,
    ...(r.key === NUM_ABSENT || r.key === undefined ? {} : { key: r.key as number }),
    ...(r.value === NUM_ABSENT || r.value === undefined ? {} : { value: r.value as number }),
    ...(r.target === TEXT_ABSENT || r.target === undefined || r.target === "" ? {} : { target: r.target as string }),
    ...(r.arrivalOrder === NUM_ABSENT || r.arrivalOrder === undefined ? {} : { arrivalOrder: r.arrivalOrder as number }),
    ...(r.id === TEXT_ABSENT || r.id === undefined || r.id === "" ? {} : { id: r.id as string }),
    sourceId: typeof r.sourceId === "string" ? (r.sourceId as string) : "",
    ...(r.staleAfterFrames === NUM_ABSENT || r.staleAfterFrames === undefined ? {} : { staleAfterFrames: r.staleAfterFrames as number }),
    ...(r.priority === NUM_ABSENT || r.priority === undefined ? {} : { priority: r.priority as number }),
    ...(r.epoch === NUM_ABSENT || r.epoch === undefined ? {} : { epoch: r.epoch as number }),
  };
  return { event, reject: null };
}

/** Structured refusal for a non-envelope input; the only throwing consumer contract is the SIMON type checker. */
export function envelopeCheckValue(raw: unknown, ctx: PureFnContext): SimonValue {
  ctx.burnFuel(1);
  const { event, reject } = envelopeRecordToEvent(raw);
  if (reject) return { ok: false, error: reject };
  const err = validateLiveEnvelope(event);
  ctx.alloc(2);
  return { ok: err === null, error: err ?? "" };
}

const okPrio = (p: number): SimonValue => ({ ok: true, priority: p, error: "" });
const badPrio = (error: string): SimonValue => ({ ok: false, priority: NUM_ABSENT, error });

/**
 * Pure finite operations over the live-envelope contract, projected as
 * `baby.connect@1` host_pure functions with structured refusals.
 */
export const BABY_CONNECT_LIBRARY: PureLibrary = Object.freeze({
  id: "baby.connect",
  version: "1",
  functions: [
    {
      name: "connect.envelope_priority",
      library: "baby.connect",
      version: "1",
      params: [{ name: "kind", type: TYPE_TEXT }],
      returnType: typeRecord({ ok: TYPE_BOOL, priority: TYPE_NUM, error: TYPE_TEXT }),
      summary:
        "Default live-envelope dispatch priority for a kind (control=0 mute/panic/suspend/resume, patch=1, notes=2 noteOn/noteOff, expression=3, program=4). Structured refusal for unknown kinds.",
      impl: wrap1((kind, ctx) => {
        ctx.burnFuel(1);
        if (typeof kind !== "string") return badPrio("priority kinds: " + KIND_NAMES.join("|"));
        if (!(KIND_NAMES as readonly string[]).includes(kind)) return badPrio(`unknown kind '${kind}'; valid: ${KIND_NAMES.join("|")}`);
        ctx.alloc(1);
        return okPrio(defaultPriorityForKind(kind as LiveEnvelopeKind));
      }),
    },
    {
      name: "connect.envelope_check",
      library: "baby.connect",
      version: "1",
      params: [{ name: "env", type: TYPE_ENVELOPE_RECORD }],
      returnType: REFUSAL(),
      summary:
        "Validate one canonical live-envelope v1 record against the Connect-owned contract (ranges, kind/value rules, mute 0|1, epoch safe int). Structured refusal with the exact refusal text; no coercion.",
      impl: (args: readonly SimonValue[], ctx: PureFnContext) => envelopeCheckValue(args[0], ctx),
    },
    {
      name: "connect.envelope_stale",
      library: "baby.connect",
      version: "1",
      params: [
        { name: "onset_sample", type: TYPE_NUM },
        { name: "host_frame", type: TYPE_NUM },
        { name: "budget_frames", type: TYPE_NUM },
      ],
      returnType: TYPE_BOOL,
      summary:
        "Pure host-frame staleness rule: true when host_frame - onset_sample exceeds budget_frames (non-finite inputs are stale). Connect never owns a wall clock; the host frame is passed in explicitly.",
      impl: wrap3((onset, hostFrame, budget, ctx) => {
        ctx.burnFuel(1);
        return isStale({ schema: LIVE_ENVELOPE_SCHEMA, seq: 0, onsetSample: typeof onset === "number" ? onset : Number.NaN, kind: "noteOn", channel: 0, sourceId: "simon.pure" } as LiveEnvelopeEvent, hostFrame as number, budget as number);
      }),
    },
    {
      name: "connect.mask_frame",
      library: "baby.connect",
      version: "1",
      params: [{ name: "offset_in_block", type: TYPE_NUM }, { name: "block_frames", type: TYPE_NUM }],
      returnType: REFUSAL(),
      summary:
        "Check an offset-in-block against the render quantum bounds (0 <= offset < block_frames). Structured refusal with limits; pure, no clock access.",
      impl: wrap2((offset, blockFrames, ctx) => {
        ctx.burnFuel(1);
        const o = offset as number;
        const b = blockFrames as number;
        if (!Number.isSafeInteger(o) || o < 0) return { ok: false, error: "offset_in_block must be a non-negative safe integer" };
        if (!Number.isSafeInteger(b) || b < 1) return { ok: false, error: "block_frames must be a positive safe integer" };
        if (o >= b) return { ok: false, error: `offset_in_block ${o} >= block_frames ${b}` };
        return { ok: true, error: "" };
      }),
    },
  ],
});

/**
 * Granted host adapter capabilities. Every entry constructs an immutable
 * action value; execution happens only in the trusted host after grant
 * verification. Bounds are explicit in the parameter contract; the host owns
 * the real transport.
 */
const cap = (
  name: string,
  description: string,
  effect: string,
  parameters: CapabilityContract["parameters"]
): CapabilityContract => ({ name, version: "1", effect, description, parameters, result: "action" });

export const BABY_CONNECT_ADAPTERS: CapabilityManifest = Object.freeze({
  capabilities: new Map<string, CapabilityContract>(
    (
      [
        cap(
          "connect.midi.open",
          "Open a MIDI 1.0 input/output port through the host adapter seam (enumeration, permissions and device access are host-owned; bounded inbound buffering).",
          "live.transport.open",
          [{ name: "port_id", type: TYPE_TEXT, maxLength: 256 }, { name: "channel_mask", type: TYPE_NUM, min: 0, max: 65535, integer: true }]
        ),
        cap(
          "connect.midi.send",
          "Emit bounded MIDI 1.0 bytes through an opened host port (running-status encoder owned by Connect; host grants and device errors stay host-side).",
          "live.transport.send",
          [{ name: "port_id", type: TYPE_TEXT, maxLength: 256 }, { name: "bytes", type: typeList(TYPE_NUM) }]
        ),
        cap(
          "connect.osc.send",
          "Send one typed OSC 1.0 message through the host UDP adapter (pattern and arguments validated against the Connect codec; size bounds are host-enforced).",
          "live.transport.send",
          [{ name: "address", type: TYPE_TEXT, maxLength: 256 }, { name: "args", type: typeList(TYPE_NUM) }]
        ),
        cap(
          "connect.clock.set_tempo",
          "Set the authoritative shared transport tempo (exact rational contract; one clock only — hosts must not mint their own).",
          "live.clock.transport",
          [{ name: "bpm", type: TYPE_NUM, min: 10, max: 999 }]
        ),
        cap(
          "connect.capture.start",
          "Begin an exact timestamped MIDI capture take over the authoritative clock (1..8 bar count-in; frozen immutable output; bounded budget).",
          "live.capture.take",
          [{ name: "count_in_bars", type: TYPE_NUM, min: 1, max: 8, integer: true }]
        ),
        cap(
          "connect.capture.stop",
          "Stop the active capture take and freeze it into an immutable take value.",
          "live.capture.take",
          []
        ),
        cap(
          "connect.envelope.dispatch",
          "Dispatch one live-envelope v1 event to the granted realtime consumer surface (Sound's worklet consumer applies the bounded queue and staleness policy; Connect mints seq and never queues).",
          "live.dispatch",
          [{ name: "env", type: TYPE_ENVELOPE_RECORD }]
        ),
      ] as readonly CapabilityContract[]
    ).map((c) => [c.name, c])
  ),
});

export const BABY_CONNECT_LIBRARY_MODULE_IDS: readonly string[] = Object.freeze(["baby.connect"]);
export { LIVE_ENVELOPE_PRIORITY as BABY_CONNECT_PRIORITY_HINTS, NUM_ABSENT as ENVELOPE_NUM_ABSENT, TEXT_ABSENT as ENVELOPE_TEXT_ABSENT };
