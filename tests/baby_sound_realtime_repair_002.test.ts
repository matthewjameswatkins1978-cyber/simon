import assert from "node:assert/strict";
import test from "node:test";

import { createRealtimeEngine, type RealtimeEngine, type RealtimeEngineConfig } from "../src/host/baby-sound-realtime-engine.js";
import {
  RealtimeEventQueue,
  LIVE_ENVELOPE_SCHEMA,
  LIVE_ENVELOPE_PRIORITY,
  REALTIME_EVENT_LIMITS,
  defaultPriorityForKind,
  describeRealtimeEventContract,
  isSafetyCriticalEvent,
  validateRealtimeEvent,
  type RealtimeScheduledEventInput,
} from "../src/host/baby-sound-realtime-events.js";
import {
  REALTIME_CONTROL_CAPABILITIES,
  REALTIME_CONTROL_CAPABILITY_NAMES,
  createRealtimeCapabilityExecutors,
  createRealtimeControlHost,
} from "../src/host/baby-sound-realtime-controls.js";
import { BABY_SOUND_CONTRIBUTION } from "../src/baby/sound/index.js";
import { check, plan } from "../src/core/index.js";
import { run } from "../src/host/index.js";
import { buildEcosystemFromSources, createLibraryIndex, validateLibraryEcosystem } from "../src/library/index.js";

function env(over: Partial<RealtimeScheduledEventInput> & Record<string, unknown>): RealtimeScheduledEventInput {
  return {
    schema: LIVE_ENVELOPE_SCHEMA,
    seq: 1,
    onsetSample: 0,
    kind: "noteOn",
    channel: 0,
    key: 60,
    value: 100,
    sourceId: "connect",
    ...over,
  } as RealtimeScheduledEventInput;
}

function makeEngine(overrides: Partial<RealtimeEngineConfig> = {}): RealtimeEngine {
  return createRealtimeEngine({
    sampleRate: 48_000, maxBlockFrames: 256, maxVoices: 8, seed: 7, patchId: "house_synth",
    effects: undefined,
    ...overrides,
  });
}

function runBlocks(engine: RealtimeEngine, blocks: number, blockSize = 128): { left: Float32Array; right: Float32Array } {
  const total = blocks * blockSize;
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  for (let b = 0; b < blocks; b++) {
    engine.process(left.subarray(b * blockSize, (b + 1) * blockSize), right.subarray(b * blockSize, (b + 1) * blockSize), blockSize);
  }
  return { left, right };
}

function peakOf(x: Float32Array): number {
  let p = 0;
  for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]!); if (a > p) p = a; }
  return p;
}

// ---------------------------------------------------------------------------
// 1. Canonical Connect live-envelope v1 validation alignment
// ---------------------------------------------------------------------------

test("repair-002 contract: canonical simon.connect.live-envelope.v1 field/unit validation", () => {
  assert.equal(validateRealtimeEvent(env({})), null);
  assert.equal(validateRealtimeEvent(env({ kind: "noteOff", value: 0 })), null);
  assert.equal(validateRealtimeEvent(env({ kind: "controlChange", key: 64, value: 127 })), null);
  assert.equal(validateRealtimeEvent(env({ kind: "pitchBend", key: undefined, value: 16383 })), null);
  assert.equal(validateRealtimeEvent(env({ kind: "channelPressure", value: 127 })), null);
  assert.equal(validateRealtimeEvent(env({ kind: "polyPressure", key: 60, value: 16383 })), null);
  assert.equal(validateRealtimeEvent(env({ kind: "programChange", key: undefined, value: 12 })), null);
  assert.equal(validateRealtimeEvent(env({ kind: "parameter", key: undefined, target: "master.gain", value: 0.5 })), null);
  assert.equal(validateRealtimeEvent(env({ kind: "parameter", key: 7, value: 0.5 })), null);
  assert.equal(validateRealtimeEvent(env({ kind: "patchChange", key: undefined, value: undefined, target: "fm_synth" })), null);
  assert.equal(validateRealtimeEvent(env({ kind: "panic", key: undefined, value: undefined })), null);
  assert.equal(validateRealtimeEvent(env({ kind: "suspend", key: undefined, value: undefined })), null);
  assert.equal(validateRealtimeEvent(env({ kind: "resume", key: undefined, value: undefined })), null);
  assert.equal(validateRealtimeEvent(env({ kind: "mute", key: undefined, value: 1 })), null);
  assert.equal(validateRealtimeEvent(env({ kind: "mute", key: undefined, value: 0 })), null);
  assert.equal(validateRealtimeEvent(env({ epoch: 3, priority: 150, staleAfterFrames: 2048, offsetInBlock: 4, id: "e1" })), null);
  // Unknown extra fields are ignored within v1 (forward compatible), never rejected.
  assert.equal(validateRealtimeEvent(env({ futureField: { nested: true } })), null);

  const bad = (patch: Record<string, unknown>): void => {
    assert.notEqual(validateRealtimeEvent(env(patch as never)), null, `expected rejection for ${JSON.stringify(patch)}`);
  };
  bad({ schema: "simon.connect.live-envelope.v2" });
  bad({ kind: "bogus" });
  bad({ channel: 16 });
  bad({ channel: undefined });
  bad({ sourceId: undefined });
  bad({ sourceId: "" });
  bad({ sourceId: "s".repeat(REALTIME_EVENT_LIMITS.maxSourceIdLength + 1) });
  bad({ seq: undefined });
  bad({ seq: -1 });
  bad({ seq: 1.5 });
  bad({ seq: Number.NaN });
  bad({ epoch: -1 });
  bad({ epoch: 1.5 });
  bad({ onsetSample: undefined });
  bad({ onsetSample: -1 });
  bad({ onsetSample: 1.5 });
  bad({ offsetInBlock: -1 });
  bad({ offsetInBlock: REALTIME_EVENT_LIMITS.maxBlockFrames + 1 });
  bad({ staleAfterFrames: -1 });
  bad({ staleAfterFrames: REALTIME_EVENT_LIMITS.maxStaleAfterFrames + 1 });
  bad({ priority: Number.NaN });
  bad({ priority: REALTIME_EVENT_LIMITS.maxPriorityMagnitude + 1 });
  bad({ arrivalOrder: 1.5 });
  // tuningCents is a Sound extension outside canonical Connect v1: out-of-range values are ignored, never reject canonical envelopes.
  assert.equal(validateRealtimeEvent(env({ tuningCents: 2401 })), null);
  bad({ target: "" });
  bad({ target: "t".repeat(REALTIME_EVENT_LIMITS.maxTargetLength + 1) });
  // kind-specific ranges/units
  bad({ kind: "noteOn", key: 128, value: 100 });
  bad({ kind: "noteOn", key: 60, value: 128 });
  bad({ kind: "noteOn", key: undefined, value: 100 });
  bad({ kind: "pitchBend", key: undefined, value: 16384 });
  bad({ kind: "pitchBend", key: undefined, value: -1 });
  bad({ kind: "channelPressure", value: 128 });
  bad({ kind: "polyPressure", key: 60, value: 16384 });
  bad({ kind: "polyPressure", key: undefined, value: 100 });
  bad({ kind: "programChange", key: 0, value: 12 });
  bad({ kind: "programChange", key: undefined, value: 128 });
  bad({ kind: "parameter", key: undefined, target: "master.gain", value: undefined });
  bad({ kind: "parameter", key: 7, target: "master.gain", value: 0.5 });
  bad({ kind: "parameter", key: undefined, value: 0.5 });
  bad({ kind: "parameter", key: 128, value: 0.5 });
  bad({ kind: "patchChange", key: undefined, value: 1, target: "fm_synth" });
  bad({ kind: "patchChange", key: undefined, value: undefined, target: undefined });
  bad({ kind: "panic", key: undefined, value: 1 });
  bad({ kind: "panic", key: 60, value: undefined });
  bad({ kind: "mute", key: undefined, value: undefined });
  bad({ kind: "mute", key: undefined, value: 2 });
  bad({ kind: "mute", key: 0, value: 1 });
});

test("repair-002 contract: R1-F02 adversarial malformed boundaries and canonical admission parity", () => {
  const base = env({ kind: "parameter", key: undefined, target: "sound.pan", value: -1, sourceId: "review" });
  assert.equal(validateRealtimeEvent(base), null, "base envelope validates");
  const accept = (patch: Record<string, unknown>): void => {
    assert.equal(validateRealtimeEvent({ ...base, ...patch }), null, `should accept ${JSON.stringify(patch).slice(0, 120)}`);
  };
  const reject = (patch: Record<string, unknown>): void => {
    assert.notEqual(validateRealtimeEvent({ ...base, ...patch }), null, `should reject ${JSON.stringify(patch).slice(0, 120)}`);
  };
  // Mummy R1-F02 reproduction set: each one-at-a-time mutation must reject on both sides.
  reject({ sourceId: "" });
  reject({ staleAfterFrames: -1 });
  reject({ priority: 1e12 });
  reject({ id: "x".repeat(1024) });
  // Exact boundary acceptance/rejection for common fields.
  accept({ sourceId: "s".repeat(128) });
  reject({ sourceId: "s".repeat(129) });
  reject({ sourceId: 5 });
  reject({ sourceId: undefined });
  accept({ id: "x".repeat(128) });
  reject({ id: "x".repeat(129) });
  reject({ id: 7 });
  accept({ id: undefined });
  accept({ staleAfterFrames: 0 });
  accept({ staleAfterFrames: 480000 });
  reject({ staleAfterFrames: 480001 });
  reject({ staleAfterFrames: 1.5 });
  reject({ staleAfterFrames: "10" });
  accept({ priority: 1e6 });
  accept({ priority: -1e6 });
  reject({ priority: 1000001 });
  reject({ priority: -1000001 });
  reject({ priority: Number.NaN });
  reject({ priority: Number.POSITIVE_INFINITY });
  reject({ priority: "1" });
  accept({ offsetInBlock: 0 });
  accept({ offsetInBlock: 8192 });
  reject({ offsetInBlock: 8193 });
  reject({ offsetInBlock: -1 });
  reject({ offsetInBlock: 1.5 });
  reject({ offsetInBlock: "5" });
  accept({ channel: 0 });
  accept({ channel: 15 });
  reject({ channel: -1 });
  reject({ channel: 16 });
  reject({ channel: 1.5 });
  reject({ channel: "0" });
  reject({ channel: undefined });
  accept({ seq: 0 });
  accept({ seq: Number.MAX_SAFE_INTEGER });
  reject({ seq: -1 });
  reject({ seq: 1.5 });
  reject({ seq: Number.MAX_SAFE_INTEGER + 1 });
  reject({ seq: undefined });
  accept({ onsetSample: 0 });
  accept({ onsetSample: Number.MAX_SAFE_INTEGER });
  reject({ onsetSample: -1 });
  reject({ onsetSample: 1.5 });
  reject({ onsetSample: undefined });
  accept({ epoch: 0 });
  reject({ epoch: -1 });
  reject({ epoch: 1.5 });
  reject({ epoch: "1" });
  accept({ arrivalOrder: 0 });
  reject({ arrivalOrder: 1.5 });
  accept({ target: "t".repeat(256) });
  reject({ target: "t".repeat(257) });
  reject({ target: "" });
  reject({ target: 5 });
  reject({ schema: "simon.connect.live-envelope.v2" });
  // Absent schema takes the documented legacy Sound ScheduledAudioEvent path (accepted), not canonical v1.
  accept({ schema: undefined });
  // Kind-specific key/value/offset boundaries mirroring Connect validateLiveEnvelope.
  accept({ kind: "pitchBend", key: undefined, target: undefined, value: 0 });
  accept({ kind: "pitchBend", key: undefined, target: undefined, value: 16383 });
  reject({ kind: "pitchBend", key: undefined, target: undefined, value: -1 });
  reject({ kind: "pitchBend", key: undefined, target: undefined, value: 16384 });
  // Canonical pitchBend carries no key (Connect/Sound parity).
  reject({ kind: "pitchBend", target: undefined, value: 8192, key: 300 });
  reject({ kind: "pitchBend", target: undefined, value: 8192, key: "ignored" });
  reject({ kind: "pitchBend", target: undefined, value: 8192, key: 60 });
  accept({ kind: "polyPressure", target: undefined, key: 60, value: 16383 });
  reject({ kind: "polyPressure", target: undefined, key: 60, value: 16384 });
  reject({ kind: "polyPressure", target: undefined, key: undefined, value: 100 });
  accept({ kind: "noteOn", target: undefined, key: 0, value: 0 });
  accept({ kind: "noteOn", target: undefined, key: 127, value: 127 });
  reject({ kind: "noteOn", target: undefined, key: -1, value: 100 });
  reject({ kind: "noteOn", target: undefined, key: 128, value: 100 });
  reject({ kind: "noteOn", target: undefined, key: 1.5, value: 100 });
  reject({ kind: "noteOn", target: undefined, key: 60, value: 128 });
  reject({ kind: "noteOn", target: undefined, key: 60, value: -1 });
  reject({ kind: "noteOn", target: undefined, key: 60, value: "100" });
  reject({ kind: "parameter", key: 1, target: "sound.pan", value: 0.5 });
  accept({ kind: "parameter", key: 1, target: undefined, value: 0.5 });
  accept({ kind: "patchChange", key: undefined, target: "fm_synth", value: undefined });
  reject({ kind: "patchChange", key: undefined, target: "fm_synth", value: 1 });
  reject({ kind: "patchChange", key: 1, target: "fm_synth", value: undefined });
  reject({ kind: "patchChange", key: undefined, target: undefined, value: undefined });
  reject({ kind: "programChange", key: 0, value: 12 });
  accept({ kind: "programChange", target: undefined, value: 127 });
  reject({ kind: "programChange", target: undefined, value: 128 });
  accept({ kind: "mute", target: undefined, value: 1 });
  accept({ kind: "mute", target: undefined, value: 0 });
  reject({ kind: "mute", target: undefined, value: 2 });
  reject({ kind: "mute", target: undefined, value: undefined });
  reject({ kind: "mute", target: undefined, value: 1, key: 0 });
  for (const k of ["panic", "suspend", "resume"] as const) {
    accept({ kind: k, key: undefined, target: undefined, value: undefined });
    reject({ kind: k, key: undefined, target: undefined, value: 1 });
    reject({ kind: k, key: 1, target: undefined, value: undefined });
  }
  reject({ kind: "bogus" });
  // Malformed non-object inputs are rejected locally without throwing.
  assert.notEqual(validateRealtimeEvent(null), null);
  assert.notEqual(validateRealtimeEvent(undefined), null);
  assert.notEqual(validateRealtimeEvent([]), null);
  assert.notEqual(validateRealtimeEvent("nope"), null);
  // Sound extension tuningCents: canonical ignores malformed/out-of-range values as unknown extras;
  // legacy Sound events keep strict validation.
  assert.equal(validateRealtimeEvent({ ...base, tuningCents: 99999 }), null);
  assert.equal(validateRealtimeEvent({ ...base, tuningCents: "bad" }), null);
  assert.equal(validateRealtimeEvent({ ...base, kind: "noteOn", key: 60, value: 100, target: undefined, tuningCents: 12 }), null);
  assert.notEqual(validateRealtimeEvent({ kind: "noteOn", key: 60, value: 100, tuningCents: 5000 }), null);
  // Sanitised canonical extension reaches the engine safely (no NaN audio).
  const engine = makeEngine({ effects: undefined });
  assert.equal(engine.enqueueEvent({ ...base, kind: "noteOn", key: 60, value: 100, target: undefined, tuningCents: 99999 } as never).accepted, true);
  assert.equal(engine.enqueueEvent({ ...base, seq: 2, kind: "noteOn", key: 62, value: 100, target: undefined, tuningCents: "bad" } as never).accepted, true);
  const out = runBlocks(engine, 4);
  assert.ok(out.left.every((x) => Number.isFinite(x)) && out.right.every((x) => Number.isFinite(x)));
});

test("repair-002 contract: legacy Sound shape stays accepted with canonical ranges", () => {
  const q = new RealtimeEventQueue();
  // Legacy events omit schema/channel/seq and still work for existing hosts/scripts.
  assert.equal(validateRealtimeEvent({ kind: "noteOn", key: 60, value: 100 }), null);
  assert.equal(validateRealtimeEvent({ kind: "parameter", target: "master.gain", value: 0.5 }), null);
  assert.notEqual(validateRealtimeEvent({ kind: "noteOn", key: 200, value: 100 }), null);
  assert.notEqual(validateRealtimeEvent({ kind: "noteOn", key: 60, value: Number.NaN }), null);
  assert.notEqual(validateRealtimeEvent({ kind: "noteOn", key: 60, value: 100, onsetSample: Number.POSITIVE_INFINITY }), null);
  assert.notEqual(validateRealtimeEvent({ kind: "noteOn", key: 60, value: 100, tuningCents: 5000 }), null);
  assert.notEqual(validateRealtimeEvent({ kind: "parameter", value: 0.5 }), null);
  assert.equal(q.enqueue({ kind: "noteOn", seq: 1, key: 60, value: 100, onsetSample: 0, sourceId: "legacy" }).accepted, true);
});

test("repair-002 contract: default priority ladder mirrors Connect and explicit priority wins", () => {
  assert.equal(defaultPriorityForKind("panic"), LIVE_ENVELOPE_PRIORITY.control);
  assert.equal(defaultPriorityForKind("mute"), 0);
  assert.equal(defaultPriorityForKind("suspend"), 0);
  assert.equal(defaultPriorityForKind("resume"), 0);
  assert.equal(defaultPriorityForKind("parameter"), 1);
  assert.equal(defaultPriorityForKind("patchChange"), 1);
  assert.equal(defaultPriorityForKind("noteOn"), 2);
  assert.equal(defaultPriorityForKind("noteOff"), 2);
  assert.equal(defaultPriorityForKind("controlChange"), 3);
  assert.equal(defaultPriorityForKind("pitchBend"), 3);
  assert.equal(defaultPriorityForKind("channelPressure"), 3);
  assert.equal(defaultPriorityForKind("polyPressure"), 3);
  assert.equal(defaultPriorityForKind("programChange"), 4);
  // Safety classification
  for (const k of ["noteOff", "panic", "mute", "suspend", "resume"] as const) assert.equal(isSafetyCriticalEvent({ kind: k }), true);
  assert.equal(isSafetyCriticalEvent({ kind: "controlChange", key: 64 }), true);
  assert.equal(isSafetyCriticalEvent({ kind: "controlChange", key: 120 }), true);
  assert.equal(isSafetyCriticalEvent({ kind: "controlChange", key: 123 }), true);
  assert.equal(isSafetyCriticalEvent({ kind: "controlChange", key: 1 }), false);
  assert.equal(isSafetyCriticalEvent({ kind: "noteOn" }), false);
  assert.equal(isSafetyCriticalEvent({ kind: "parameter" }), false);

  // Explicit priority overrides the kind ladder (lower runs first), then seq, then arrival.
  const q = new RealtimeEventQueue();
  q.enqueue(env({ seq: 1, kind: "noteOn", key: 60, priority: 900 }));
  q.enqueue(env({ seq: 2, kind: "parameter", key: undefined, target: "master.gain", value: 0.2, priority: 10 }));
  q.enqueue(env({ seq: 3, kind: "noteOff", key: 60, value: 0, priority: 10 }));
  q.beginBlock(0, 128);
  const order: string[] = [];
  let s;
  while ((s = q.nextDue()) !== null) order.push(`${s.kind}:${s.seq}`);
  assert.deepEqual(order, ["parameter:2", "noteOff:3", "noteOn:1"]);
});

test("repair-002 contract: same-offset cross-source ordering matches Connect compareLiveEnvelopes (offset, priority, seq, arrival, id)", () => {
  const q = new RealtimeEventQueue();
  // Same offset/priority/seq across two sources with no explicit arrivalOrder: canonical
  // Connect compareLiveEnvelopes falls back to id (not internal admission serial).
  q.enqueue(env({ sourceId: "b", seq: 5, id: "b5", kind: "noteOn", key: 62, onsetSample: 32 }));
  q.enqueue(env({ sourceId: "a", seq: 5, id: "a5", kind: "noteOn", key: 61, onsetSample: 32 }));
  q.beginBlock(0, 128);
  const first = q.nextDue();
  const second = q.nextDue();
  assert.equal(first?.key, 61, "id tiebreak first when offset/priority/seq equal and no explicit arrivalOrder");
  assert.equal(second?.key, 62);

  // Same-offset notes share priority 2; ascending seq decides (seq 1 noteOff runs before seq 2 noteOn).
  const q2 = new RealtimeEventQueue();
  q2.enqueue(env({ seq: 1, kind: "noteOff", key: 60, value: 0 }));
  q2.enqueue(env({ seq: 2, kind: "noteOn", key: 60 }));
  q2.beginBlock(0, 128);
  assert.equal(q2.nextDue()?.kind, "noteOff");
  assert.equal(q2.nextDue()?.kind, "noteOn");
});

// ---------------------------------------------------------------------------
// 2. Epoch / seq ownership and bounded source tracking
// ---------------------------------------------------------------------------

test("repair-002 epoch/seq: per-source monotonic seq, stale epoch rejection, higher epoch resets seq, exhaustion bound", () => {
  const q = new RealtimeEventQueue();
  assert.equal(q.enqueue(env({ sourceId: "s", epoch: 5, seq: 1 })).accepted, true);
  assert.equal(q.enqueue(env({ sourceId: "s", epoch: 5, seq: 2 })).accepted, true);
  const staleSeq = q.enqueue(env({ sourceId: "s", epoch: 5, seq: 2 }));
  assert.equal(staleSeq.accepted, false);
  assert.equal(staleSeq.reason, "stale_seq");
  const staleEpoch = q.enqueue(env({ sourceId: "s", epoch: 4, seq: 99 }));
  assert.equal(staleEpoch.accepted, false);
  assert.equal(staleEpoch.reason, "stale_epoch");
  // Higher epoch adopts a new transport session and resets the per-source seq watermark.
  assert.equal(q.enqueue(env({ sourceId: "s", epoch: 6, seq: 1 })).accepted, true);
  assert.equal(q.enqueue(env({ sourceId: "s", epoch: 6, seq: 0 })).accepted, false);
  assert.equal(q.stats().rejectedStaleEpoch, 1);
  assert.equal(q.stats().rejectedStale >= 2, true);
  // markEpoch adopts a session without consuming a seq; older epoch then rejected.
  assert.equal(q.markEpoch("s", 7), true);
  assert.equal(q.enqueue(env({ sourceId: "s", epoch: 7, seq: 1 })).accepted, true);
  assert.equal(q.enqueue(env({ sourceId: "s", epoch: 6, seq: 5 })).accepted, false);
  // Legacy absence of epoch keeps the existing watermark.
  const q2 = new RealtimeEventQueue();
  assert.equal(q2.enqueue({ kind: "noteOn", seq: 10, key: 60, value: 100, sourceId: "x" }).accepted, true);
  assert.equal(q2.enqueue({ kind: "noteOn", seq: 9, key: 60, value: 100, sourceId: "x" }).accepted, false);
  // seq upper bound: MAX_SAFE_INTEGER accepted; nothing safe can exceed it.
  const q3 = new RealtimeEventQueue();
  assert.equal(q3.enqueue(env({ sourceId: "max", seq: Number.MAX_SAFE_INTEGER })).accepted, true);
  assert.equal(q3.enqueue(env({ sourceId: "max", seq: Number.MAX_SAFE_INTEGER + 1 })).accepted, false);
  assert.equal(q3.enqueue(env({ sourceId: "max", seq: 0 })).accepted, false);
});

test("repair-002 bounds: bounded LRU source watermark tracking (Connect LiveEnvelopeSourceGate parity), batch size and adversarial burst", () => {
  const q = new RealtimeEventQueue({ capacity: 16, maxSources: 2 });
  assert.equal(q.enqueue(env({ sourceId: "a", seq: 1 })).accepted, true);
  assert.equal(q.enqueue(env({ sourceId: "b", seq: 1 })).accepted, true);
  // Refresh a's recency: map order is now b (oldest), a (most recent).
  assert.equal(q.enqueue(env({ sourceId: "a", seq: 2 })).accepted, true);
  // New source c at capacity evicts least-recently-seen b (not a); no source_limit refusal.
  const c = q.enqueue(env({ sourceId: "c", seq: 1 }));
  assert.equal(c.accepted, true);
  assert.equal(q.stats().sourceEvictions, 1);
  assert.equal(q.stats().activeSources, 2);
  assert.equal(q.lastSeq("a"), 2);
  assert.equal(q.lastSeq("b"), undefined);
  // Evicted b has no watermark: its old seq is accepted again and evicts now-oldest a.
  assert.equal(q.enqueue(env({ sourceId: "b", seq: 1 })).accepted, true);
  assert.equal(q.stats().sourceEvictions, 2);
  assert.equal(q.lastSeq("a"), undefined);
  assert.equal(q.lastSeq("b"), 1);
  // b is tracked again: replay refused without epoch as replay_or_reorder.
  const replay = q.enqueue(env({ sourceId: "b", seq: 1 }));
  assert.equal(replay.accepted, false);
  assert.equal(replay.reason, "replay_or_reorder");
  // Events without seq/epoch do not consume source tracking entries.
  assert.equal(q.enqueue({ kind: "noteOn", key: 60, value: 100 }).accepted, true);
  assert.equal(q.stats().activeSources, 2);
  // First epoch-bearing event adopts epoch 3 and clears all tracked watermarks.
  assert.equal(q.enqueue(env({ sourceId: "b", seq: 1, epoch: 3 })).accepted, true);
  assert.equal(q.epoch, 3);
  assert.equal(q.stats().activeSources, 1);
  // Same epoch, seq <= watermark → stale_seq (epoch present).
  const epochReplay = q.enqueue(env({ sourceId: "b", seq: 1, epoch: 3 }));
  assert.equal(epochReplay.accepted, false);
  assert.equal(epochReplay.reason, "stale_seq");
  // Absent epoch still uses the per-source watermark → replay_or_reorder.
  const noEpochReplay = q.enqueue(env({ sourceId: "b", seq: 1 }));
  assert.equal(noEpochReplay.accepted, false);
  assert.equal(noEpochReplay.reason, "replay_or_reorder");
  // Global epoch adoption (higher) clears every tracked source watermark (canonical gate).
  assert.equal(q.enqueue(env({ sourceId: "z", seq: 0, epoch: 4 })).accepted, true);
  assert.equal(q.stats().activeSources, 1);
  assert.equal(q.epoch, 4);

  const engine = makeEngine({ queueCapacity: 512 });
  const batch: RealtimeScheduledEventInput[] = [];
  for (let i = 0; i < REALTIME_EVENT_LIMITS.maxBatchEvents; i++) {
    batch.push(env({ seq: i + 1, kind: "parameter", key: undefined, target: "master.gain", value: 0.5 }));
  }
  const ok = engine.enqueueBatch(batch);
  assert.equal(ok.batchLimited, false);
  assert.equal(ok.accepted, REALTIME_EVENT_LIMITS.maxBatchEvents);
  assert.equal(ok.rejected, 0);
  const tooBig = engine.enqueueBatch([...batch, ...batch]);
  assert.equal(tooBig.batchLimited, true);
  assert.equal(tooBig.accepted, 0);
  assert.equal(tooBig.rejected, REALTIME_EVENT_LIMITS.maxBatchEvents * 2);
  assert.equal(engine.getState().counts.batchRejected, 1);
  assert.equal(engine.getState().queue.rejectedBatchLimit, REALTIME_EVENT_LIMITS.maxBatchEvents * 2);

  // Adversarial burst: 900 normal events into capacity 512 (reserve 64) → 448 normal accepted, rest rejected.
  const qb = new RealtimeEventQueue({ capacity: 512 });
  assert.equal(qb.stats().safetyReserve, 64);
  let accepted = 0;
  for (let i = 0; i < 900; i++) {
    const r = qb.enqueue(env({ seq: i + 1, sourceId: "burst", kind: "noteOn", key: 48 + (i % 24), value: 90 }));
    if (r.accepted) accepted++;
  }
  assert.equal(accepted, 512 - 64);
  assert.equal(qb.stats().overflowDropped, 900 - accepted);
  assert.equal(qb.pending, 448);
  // Safety events still admitted into the reserved region after a normal overflow burst.
  assert.equal(qb.enqueue(env({ seq: 1001, sourceId: "burst", kind: "noteOff", key: 48, value: 0 })).accepted, true);
  assert.equal(qb.pendingSafety, 1);
});

// ---------------------------------------------------------------------------
// 3. Per-quantum work bound and ordering correctness under load
// ---------------------------------------------------------------------------

test("repair-002 bounds: maxEventsPerQuantum caps due events and leaves the remainder pending; order matches canonical comparator", () => {
  const q = new RealtimeEventQueue({ capacity: 64, maxEventsPerQuantum: 8, safetyReserve: 16 });
  // Shuffled offsets/priorities/seq to exercise heap sort.
  const input: RealtimeScheduledEventInput[] = [];
  for (let i = 0; i < 24; i++) {
    input.push(env({
      seq: i + 1,
      sourceId: "mix",
      kind: i % 3 === 0 ? "parameter" : i % 3 === 1 ? "noteOn" : "controlChange",
      key: i % 3 === 0 ? undefined : (i % 12),
      target: i % 3 === 0 ? "master.gain" : undefined,
      value: i % 3 === 0 ? 0.1 * i : 40 + i,
      onsetSample: (i * 5) % 64,
      priority: i % 4 === 0 ? 0 : undefined,
    }));
  }
  for (const e of input) assert.equal(q.enqueue(e).accepted, true);
  q.beginBlock(0, 128);
  const firstBatch: string[] = [];
  let s;
  while ((s = q.nextDue()) !== null) firstBatch.push(`${s.kind}:${s.seq}:${s.offsetInBlock}:${s.onsetSample}`);
  assert.equal(firstBatch.length, 8, "at most maxEventsPerQuantum due events per quantum");
  assert.equal(q.stats().deferredByBudget, 16);
  assert.ok(q.pending > 0, "deferred events remain pending");
  // Drain across later quanta; every event is eventually processed, none lost (legacy drop applies to late normal events).
  let processed = 8;
  for (let block = 1; block < 8; block++) {
    q.beginBlock(block * 128, 128);
    while (q.nextDue() !== null) processed++;
  }
  assert.equal(processed + q.pending + q.stats().droppedLate, 24);
});

test("repair-002 ordering: heap sort equals naive canonical sort on a deterministic pseudo-random set", () => {
  const q = new RealtimeEventQueue({ capacity: 256, maxEventsPerQuantum: 256, safetyReserve: 64 });
  const events: RealtimeScheduledEventInput[] = [];
  let seed = 123456789;
  const rand = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 120; i++) {
    const kindPick = Math.floor(rand() * 6);
    const kind = (["noteOn", "noteOff", "controlChange", "parameter", "pitchBend", "programChange"] as const)[kindPick]!;
    events.push(env({
      seq: i + 1,
      sourceId: "r",
      kind,
      key: kind === "parameter" || kind === "pitchBend" || kind === "programChange" ? undefined : 40 + (i % 40),
      target: kind === "parameter" ? "master.gain" : undefined,
      value: kind === "pitchBend" ? Math.floor(rand() * 16384) : kind === "parameter" ? rand() : 50 + Math.floor(rand() * 60),
      onsetSample: 0,
      priority: rand() < 0.3 ? Math.floor(rand() * 5) : undefined,
    }));
  }
  // Deterministic shuffle of insertion order, then mint seq in arrival order so the
  // per-source monotonic gate is satisfied while priority ordering still has to reorder.
  for (let i = events.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = events[i]!; events[i] = events[j]!; events[j] = tmp;
  }
  const sequential: RealtimeScheduledEventInput[] = events.map((e, i) => ({ ...e, seq: i + 1 }));
  const priorityOf = (e: RealtimeScheduledEventInput): number => e.priority ?? defaultPriorityForKind(e.kind);
  const expected = [...sequential].sort((a, b) => priorityOf(a) - priorityOf(b) || (a.seq! - b.seq!));
  for (const e of sequential) assert.equal(q.enqueue(e).accepted, true);
  q.beginBlock(0, 128);
  const got: number[] = [];
  let s;
  while ((s = q.nextDue()) !== null) got.push(s.seq);
  assert.deepEqual(got, expected.map((e) => e.seq));
});

// ---------------------------------------------------------------------------
// 4. Safety reservation, late/stale safety, no stuck notes
// ---------------------------------------------------------------------------

test("repair-002 safety: reserved capacity keeps noteOff/panic out of normal overflow; safety events never evicted by dropOldest", () => {
  const q = new RealtimeEventQueue({ capacity: 8, safetyReserve: 2 });
  assert.equal(q.normalCapacity, 6);
  for (let i = 0; i < 6; i++) assert.equal(q.enqueue(env({ seq: i + 1, kind: "noteOn", key: 48 + i, value: 100 })).accepted, true);
  const full = q.enqueue(env({ seq: 20, kind: "noteOn", key: 70, value: 100 }));
  assert.equal(full.accepted, false);
  assert.equal(full.reason, "queue_full");
  // Normal region is full but safety events use the reserved region.
  const off = q.enqueue(env({ seq: 21, kind: "noteOff", key: 48, value: 0 }));
  assert.equal(off.accepted, true);
  assert.equal(off.safety, true);
  const panic = q.enqueue(env({ seq: 22, kind: "panic", key: undefined, value: undefined }));
  assert.equal(panic.accepted, true);
  assert.equal(q.pendingSafety, 2);
  const stats = q.stats();
  assert.equal(stats.acceptedSafety, 2);
  assert.equal(stats.overflowDropped, 1);

  // Even with dropOldest, normal overflow evicts only normal events; queued safety events survive.
  const qOld = new RealtimeEventQueue({ capacity: 4, safetyReserve: 2, overflowPolicy: "dropOldest" });
  assert.equal(qOld.enqueue(env({ seq: 1, kind: "noteOn", key: 60, value: 100 })).accepted, true);
  assert.equal(qOld.enqueue(env({ seq: 2, kind: "noteOn", key: 62, value: 100 })).accepted, true);
  assert.equal(qOld.enqueue(env({ seq: 3, kind: "noteOff", key: 60, value: 0 })).accepted, true);
  assert.equal(qOld.enqueue(env({ seq: 4, kind: "noteOn", key: 64, value: 100 })).accepted, true);
  assert.equal(qOld.enqueue(env({ seq: 5, kind: "noteOn", key: 65, value: 100 })).accepted, true);
  assert.equal(qOld.stats().safetyEvictions, 0);
  qOld.beginBlock(0, 128);
  const kinds: string[] = [];
  let s;
  while ((s = qOld.nextDue()) !== null) kinds.push(`${s.kind}:${s.key}`);
  assert.ok(kinds.includes("noteOff:60"), "safety noteOff survived normal overflow");
  assert.equal(kinds.filter((k) => k.startsWith("noteOn")).length, 2, "normal region remained bounded");
});

test("repair-002 safety: safety overflow evicts normal first, then raises a consumable transition; engine performs emergency all-notes-off", () => {
  const q = new RealtimeEventQueue({ capacity: 3, safetyReserve: 2 });
  assert.equal(q.normalCapacity, 1);
  assert.equal(q.enqueue(env({ seq: 1, kind: "noteOn", key: 60, value: 100 })).accepted, true);
  assert.equal(q.enqueue(env({ seq: 2, kind: "noteOff", key: 60, value: 0 })).accepted, true);
  assert.equal(q.enqueue(env({ seq: 3, kind: "noteOff", key: 61, value: 0 })).accepted, true);
  // Full: evicts the oldest normal event to admit safety.
  assert.equal(q.enqueue(env({ seq: 4, kind: "noteOff", key: 62, value: 0 })).accepted, true);
  assert.equal(q.stats().safetyEvictions, 1);
  assert.equal(q.pendingNormal, 0);
  assert.equal(q.pendingSafety, 3);
  // Now all slots are safety: next safety event cannot be admitted → transition flag.
  const over = q.enqueue(env({ seq: 5, kind: "noteOff", key: 63, value: 0 }));
  assert.equal(over.accepted, false);
  assert.equal(over.reason, "safety_overflow");
  assert.equal(q.stats().safetyOverflowRejected, 1);
  assert.equal(q.stats().safetyTransitions, 1);
  assert.equal(q.consumeSafetyTransition(), true);
  assert.equal(q.consumeSafetyTransition(), false);

  // Engine: sounding voice, then flood safety events past capacity → transition releases everything.
  const engine = makeEngine({ queueCapacity: 3, safetyReserve: 2, effects: undefined });
  engine.enqueueEvent(env({ seq: 1, kind: "noteOn", key: 60, value: 110 }));
  runBlocks(engine, 2);
  assert.equal(engine.getState().activeVoices, 1);
  for (let i = 0; i < 4; i++) {
    engine.enqueueEvent(env({ seq: 10 + i, kind: "noteOff", key: 70 + i, value: 0 }));
  }
  assert.equal(engine.getState().queue.safetyOverflowRejected, 1);
  assert.equal(engine.getState().queue.safetyTransitions, 1);
  runBlocks(engine, 2);
  assert.equal(engine.getState().counts.safetyTransitions, 1);
  assert.equal(engine.getState().activeVoices, 0, "emergency all-notes-off released the sounding voice");
});

test("repair-002 safety: late/stale noteOff, sustain release, all-notes-off and panic still apply (no stuck notes); normal late events still drop", () => {
  const q = new RealtimeEventQueue({ latePolicy: "drop" });
  // Normal late event is dropped.
  q.enqueue(env({ seq: 1, kind: "parameter", key: undefined, target: "master.gain", value: 0.3, onsetSample: 100 }));
  // Safety noteOff late within stale window: applied at block start.
  q.enqueue(env({ seq: 2, kind: "noteOff", key: 60, value: 0, onsetSample: 100 }));
  q.beginBlock(200, 128);
  const due = q.nextDue();
  assert.equal(due?.kind, "noteOff");
  assert.equal(due?.offsetInBlock, 0);
  assert.equal(q.stats().droppedLate, 1);
  assert.equal(q.stats().safetyLateApplied, 1);
  // Safety noteOff older than staleAfterFrames is applied, not dropped.
  const q2 = new RealtimeEventQueue();
  q2.enqueue(env({ seq: 1, kind: "noteOff", key: 60, value: 0, onsetSample: 0 }));
  q2.beginBlock(6000, 128);
  assert.equal(q2.nextDue()?.kind, "noteOff");
  assert.equal(q2.stats().rejectedStale, 0);
  assert.equal(q2.stats().expiredStale, 0);
  assert.equal(q2.stats().safetyStaleApplied, 1);
  // Non-safety stale event still expires (post-acceptance age-stale, distinct from enqueue refusals).
  const q3 = new RealtimeEventQueue();
  q3.enqueue(env({ seq: 1, kind: "noteOn", key: 60, value: 100, onsetSample: 0 }));
  q3.beginBlock(6000, 128);
  assert.equal(q3.nextDue(), null);
  assert.equal(q3.stats().rejectedStale, 0);
  assert.equal(q3.stats().expiredStale, 1);

  // Engine end-to-end: held note (sustain) then late noteOff + late CC64 release + late panic paths.
  const engine = makeEngine({ effects: undefined, staleAfterFrames: 4800 });
  engine.enqueueEvent(env({ seq: 1, kind: "noteOn", key: 60, value: 110, onsetSample: 0 }));
  engine.enqueueEvent(env({ seq: 2, kind: "controlChange", key: 64, value: 127, onsetSample: 1 }));
  engine.enqueueEvent(env({ seq: 3, kind: "noteOff", key: 60, value: 0, onsetSample: 2 }));
  runBlocks(engine, 1);
  assert.equal(engine.getState().activeVoices, 1, "sustain holds note");
  runBlocks(engine, 40); // advance ~5120 frames
  // Late controlChange CC64 release carrying an old onset: safety classified, still applied at block start.
  engine.enqueueEvent(env({ seq: 4, kind: "controlChange", key: 64, value: 0, onsetSample: 0 }));
  runBlocks(engine, 120);
  assert.equal(engine.getState().activeVoices, 0, "late sustain release still releases held note");
  assert.equal(engine.getState().queue.safetyLateApplied >= 1 || engine.getState().queue.safetyStaleApplied >= 1, true);

  // All-notes-off (CC123) releases sustain-held notes; panic releases everything and resets pedal.
  const e2 = makeEngine({ effects: undefined });
  e2.enqueueEvent(env({ seq: 1, kind: "noteOn", key: 60, value: 110, onsetSample: 0 }));
  e2.enqueueEvent(env({ seq: 2, kind: "controlChange", key: 64, value: 127, onsetSample: 1 }));
  e2.enqueueEvent(env({ seq: 3, kind: "noteOff", key: 60, value: 0, onsetSample: 2 }));
  runBlocks(e2, 1);
  assert.equal(e2.getState().activeVoices, 1);
  e2.enqueueEvent(env({ seq: 4, kind: "controlChange", key: 123, value: 0 }));
  runBlocks(e2, 120);
  assert.equal(e2.getState().activeVoices, 0, "CC123 releases all notes even under sustain");
  const e3 = makeEngine({ effects: undefined });
  e3.enqueueEvent(env({ seq: 1, kind: "noteOn", key: 60, value: 110, onsetSample: 0 }));
  e3.enqueueEvent(env({ seq: 2, kind: "controlChange", key: 64, value: 127, onsetSample: 1 }));
  runBlocks(e3, 1);
  e3.enqueueEvent(env({ seq: 3, kind: "panic", key: undefined, value: undefined }));
  runBlocks(e3, 20);
  assert.equal(e3.getState().activeVoices, 0);
  assert.equal(e3.getState().counts.panics, 1);
  // Panic must not leave the sustain pedal latched.
  e3.enqueueEvent(env({ seq: 4, kind: "noteOn", key: 62, value: 110 }));
  e3.enqueueEvent(env({ seq: 5, kind: "noteOff", key: 62, value: 0 }));
  runBlocks(e3, 120);
  assert.equal(e3.getState().activeVoices, 0, "noteOff after panic releases normally (pedal reset)");
});

// ---------------------------------------------------------------------------
// 5. Mute explicit state, pressure units, suspend/resume via envelope
// ---------------------------------------------------------------------------

test("repair-002 controls: explicit mute state (0/1), channelPressure vs polyPressure units, envelope suspend/resume", () => {
  const engine = makeEngine({ effects: undefined });
  const at = (): number => engine.getState().currentFrame;
  // canonical mute 1 = muted true; mute 0 = unmuted; no toggle semantics.
  engine.enqueueEvent(env({ seq: 1, kind: "mute", key: undefined, value: 1, onsetSample: at() }));
  runBlocks(engine, 1);
  assert.equal(engine.getState().muted, true);
  engine.enqueueEvent(env({ seq: 2, kind: "mute", key: undefined, value: 1, onsetSample: at() }));
  runBlocks(engine, 1);
  assert.equal(engine.getState().muted, true, "repeat mute 1 is idempotent (not a toggle)");
  engine.enqueueEvent(env({ seq: 3, kind: "mute", key: undefined, value: 0, onsetSample: at() }));
  runBlocks(engine, 1);
  assert.equal(engine.getState().muted, false);
  // legacy valueless mute button means muted=true
  engine.enqueueEvent({ kind: "mute" });
  runBlocks(engine, 1);
  assert.equal(engine.getState().muted, true);
  engine.setMuted(false);

  // Pressure units: channelPressure value 0..127; polyPressure value 0..16383.
  engine.enqueueEvent(env({ seq: 10, kind: "channelPressure", key: 60, value: 127, onsetSample: at() }));
  runBlocks(engine, 1);
  assert.equal(engine.getControl("engine.expression"), 1);
  engine.enqueueEvent(env({ seq: 11, kind: "channelPressure", key: 60, value: 0, onsetSample: at() }));
  runBlocks(engine, 1);
  assert.equal(engine.getControl("engine.expression"), 0.5);
  engine.enqueueEvent(env({ seq: 12, kind: "polyPressure", key: 60, value: 16383, onsetSample: at() }));
  runBlocks(engine, 1);
  assert.equal(engine.getControl("engine.expression"), 1);
  engine.enqueueEvent(env({ seq: 13, kind: "polyPressure", key: 60, value: 0, onsetSample: at() }));
  runBlocks(engine, 1);
  assert.equal(engine.getControl("engine.expression"), 0.5);

  // Envelope suspend freezes delivery/output; envelope resume unfreezes without direct host call.
  const s = makeEngine({ effects: undefined });
  s.enqueueEvent(env({ seq: 1, kind: "noteOn", key: 60, value: 120, onsetSample: 0 }));
  const before = runBlocks(s, 2);
  assert.ok(peakOf(before.left) > 0.001);
  s.enqueueEvent(env({ seq: 2, kind: "suspend", key: undefined, value: undefined, onsetSample: 256 }));
  const silent = runBlocks(s, 4);
  assert.equal(s.getState().suspended, true);
  assert.equal(peakOf(silent.left), 0, "suspended blocks are silent");
  // Queue an event while suspended: frozen and un-aged (not dropped as late).
  s.enqueueEvent(env({ seq: 3, kind: "controlChange", key: 1, value: 127, onsetSample: 512 }));
  runBlocks(s, 40);
  assert.equal(s.getState().queue.droppedLate, 0, "events frozen while suspended are not aged/dropped");
  // Resume arrives via envelope while suspended; it must be delivered.
  s.enqueueEvent(env({ seq: 4, kind: "resume", key: undefined, value: undefined, onsetSample: 5120 }));
  const after = runBlocks(s, 6);
  assert.equal(s.getState().suspended, false, "envelope resume delivered while suspended");
  assert.ok(peakOf(after.left) > 0.001, "audio resumes after envelope resume");
  // The frozen controlChange (now late, non-safety) follows the normal late policy after resume.
  assert.ok(s.getState().queue.processed >= 3);
});

// ---------------------------------------------------------------------------
// 6. AI-first contract/state discovery and grant-checked API
// ---------------------------------------------------------------------------

test("repair-002 AI-first: contract/state discovery, enriched descriptors, grant-checked host API", () => {
  const contract = describeRealtimeEventContract();
  assert.equal(contract.schema, LIVE_ENVELOPE_SCHEMA);
  assert.deepEqual(contract.priorityLadder, LIVE_ENVELOPE_PRIORITY);
  assert.deepEqual(contract.safetyCritical, ["noteOff", "controlChange CC64 sustain", "controlChange CC120 all-sound-off", "controlChange CC123 all-notes-off", "panic", "mute", "suspend", "resume"]);
  assert.ok(contract.limits && (contract.limits as Record<string, unknown>).maxBatchEvents === REALTIME_EVENT_LIMITS.maxBatchEvents);

  const engine = makeEngine();
  const controls = engine.listControls();
  for (const c of controls) {
    assert.equal(c.access, c.readOnly ? "read" : "readwrite");
    assert.ok(c.updateRate === "immediate" || c.updateRate === "smoothed");
  }
  // Capability catalogue and executors include state/contract discovery.
  assert.equal(REALTIME_CONTROL_CAPABILITIES.length, 13);
  const names = REALTIME_CONTROL_CAPABILITIES.map((c) => c.name);
  assert.ok(names.includes(REALTIME_CONTROL_CAPABILITY_NAMES.state));
  assert.ok(names.includes(REALTIME_CONTROL_CAPABILITY_NAMES.contract));
  const executors = createRealtimeCapabilityExecutors(engine);
  const stateOut = executors[REALTIME_CONTROL_CAPABILITY_NAMES.state]!([]) as ReturnType<RealtimeEngine["getState"]>;
  assert.equal(stateOut.sampleRate, 48_000);
  assert.ok(stateOut.queue.safetyReserve > 0);
  const contractOut = executors[REALTIME_CONTROL_CAPABILITY_NAMES.contract]!([]) as Record<string, unknown>;
  assert.equal(contractOut.schema, LIVE_ENVELOPE_SCHEMA);

  // Grant-checked host API: state and contract require explicit granted capabilities.
  const allNames = new Set(REALTIME_CONTROL_CAPABILITIES.map((c) => c.name));
  const host = createRealtimeControlHost(engine, { allowedCapabilities: allNames, allowedEffects: new Set(["sound_realtime"]), maxActions: 50, maxPayloadBytes: 4096 });
  assert.equal(host.getContract().schema, LIVE_ENVELOPE_SCHEMA);
  assert.ok(host.getEngineState().queue.capacity > 0);
  const limited = createRealtimeControlHost(engine, {
    allowedCapabilities: new Set([REALTIME_CONTROL_CAPABILITY_NAMES.list]),
    allowedEffects: new Set(["sound_realtime"]), maxActions: 5, maxPayloadBytes: 4096,
  });
  assert.throws(() => limited.getEngineState(), /not granted/);
  assert.throws(() => limited.getContract(), /not granted/);
});

test("repair-002 AI-first: real realtime manifest/descriptors project into the common SIMON catalogue with grant-refusal and accepted invocation", () => {
  const engine = makeEngine();
  assert.ok(BABY_SOUND_CONTRIBUTION.capabilities, "BABY_SOUND_CONTRIBUTION exposes the real manifest");
  assert.equal(BABY_SOUND_CONTRIBUTION.capabilities!.capabilities.size, REALTIME_CONTROL_CAPABILITIES.length);

  const moduleId = "cap.baby_sound_realtime";
  const manifest = BABY_SOUND_CONTRIBUTION.capabilities!;
  const ecosystem = buildEcosystemFromSources({
    includeBuiltins: true,
    pureLibraries: BABY_SOUND_CONTRIBUTION.pureLibraries,
    overlays: BABY_SOUND_CONTRIBUTION.overlays as never,
    capabilityModules: [{ moduleId, version: "1", manifest, meta: { domains: ["sound", "realtime"], summary: "Baby Sound realtime control and event-envelope capabilities" } }],
  });
  const validation = validateLibraryEcosystem(ecosystem, {
    pureLibraries: BABY_SOUND_CONTRIBUTION.pureLibraries,
    manifests: [{ moduleId, manifest }],
  });
  assert.equal(validation.ok, true, JSON.stringify(validation.issues));
  assert.equal(validation.issues.length, 0);

  // Restricted vs permitted discovery from the real shared index; never grants permission.
  const emptyGrants = { allowedCapabilities: new Set<string>(), allowedEffects: new Set<string>(), maxActions: 8, maxPayloadBytes: 4096 };
  const restricted = createLibraryIndex(ecosystem, { manifest, grants: emptyGrants });
  const hitsRestricted = restricted.searchSymbols({ moduleId, text: "realtime", limit: 50 });
  assert.equal(hitsRestricted.length, REALTIME_CONTROL_CAPABILITIES.length);
  for (const h of hitsRestricted) {
    assert.equal(h.entry.symbolKind, "capability");
    assert.equal(h.availability, "restricted");
    assert.equal(h.entry.authority.kind, "capability");
    assert.equal(h.entry.authority.requiresGrant, true);
  }
  const desc = restricted.describeSymbol(`${moduleId}#${REALTIME_CONTROL_CAPABILITY_NAMES.setNumber}`)!;
  assert.ok(desc.contract?.failureCodes.includes("UNAUTHORIZED_CAPABILITY"));
  assert.ok(desc.contract?.guarantees.some((g) => g.includes("grant-checked")));
  assert.equal(desc.availability, "restricted");

  const fullGrants = {
    allowedCapabilities: new Set(manifest.capabilities.keys()),
    allowedEffects: new Set(["sound_realtime", "control"]),
    maxActions: 16, maxPayloadBytes: 8192,
  };
  const permitted = createLibraryIndex(ecosystem, { manifest, grants: fullGrants });
  const setDesc = permitted.describeSymbol(`${moduleId}#${REALTIME_CONTROL_CAPABILITY_NAMES.setNumber}`)!;
  assert.equal(setDesc.availability, "permitted");
  assert.ok(setDesc.entry.signature.includes("realtime.set_number(path: text, value: num) -> action"));

  // Real SIMON entry point: type-check, plan and run a realtime action; denied without grant, accepted with grant.
  const executors = createRealtimeCapabilityExecutors(engine);
  const source = `on go() -> list<action> {\n  [realtime.set_number("master.gain", 0.5), realtime.get_control("master.gain")]\n}`;
  const checked = check(source, { manifest });
  assert.equal(checked.status, "valid");
  const planned = plan(checked, "go", null, null);
  assert.equal(planned.ok, true);
  const denied = run(planned, manifest, { ...emptyGrants }, executors);
  assert.equal(denied.status, "denied");
  assert.equal(denied.executedCount, 0);
  assert.equal(engine.getControl("master.gain"), 1, "denied invocation has no effect");
  const accepted = run(planned, manifest, { ...fullGrants }, executors);
  assert.equal(accepted.status, "ok");
  assert.equal(accepted.executedCount, 2);
  assert.equal(engine.getControl("master.gain"), 0.5);
  const listResult = (executors[REALTIME_CONTROL_CAPABILITY_NAMES.list]!([]) as { controls: { path: string; access: string; updateRate: string }[] }).controls;
  assert.ok(listResult.length > 80);
  assert.ok(listResult.every((c) => (c.access === "read" || c.access === "readwrite") && (c.updateRate === "immediate" || c.updateRate === "smoothed")));
});

test("repair-002 accounting: accepted/processed safety delta is explicit clearPending (panic), never a lost release; queue accounting identities hold", () => {
  const q = new RealtimeEventQueue({ capacity: 16, safetyReserve: 4 });
  assert.equal(q.enqueue(env({ seq: 1, kind: "noteOn", key: 60, value: 100, onsetSample: 0 })).accepted, true);
  assert.equal(q.enqueue(env({ seq: 2, kind: "noteOff", key: 60, value: 0, onsetSample: 500 })).accepted, true);
  assert.equal(q.enqueue(env({ seq: 3, kind: "noteOff", key: 61, value: 0, onsetSample: 500 })).accepted, true);
  q.beginBlock(0, 128);
  assert.equal(q.nextDue()?.kind, "noteOn");
  q.clearPending(); // engine panic() clears pending events (stronger immediate release)
  const s = q.stats();
  assert.equal(s.acceptedSafety, 2);
  assert.equal(s.processedSafety, 0);
  assert.equal(s.pendingSafety, 0);
  assert.equal(s.clearedPendingSafety, 2);
  assert.equal(s.clearedPendingNormal, 0);
  assert.equal(s.acceptedSafety, s.processedSafety + s.pendingSafety + s.clearedPendingSafety);
  assert.equal(s.enqueued, s.accepted + s.rejectedInvalid + s.rejectedStale + s.rejectedStaleEpoch + s.rejectedBatchLimit + s.overflowRejected + s.safetyOverflowRejected);
  assert.equal(s.accepted, s.processed + s.pending + s.droppedLate + s.rejectedLate + s.expiredStale + s.clearedPending + s.evictedOverflow);

  // Engine end-to-end: panic at frame 128 clears a pending safety noteOff at frame 200,
  // yet the voice is released by panic itself (no stuck note).
  const engine = makeEngine({ effects: undefined, queueCapacity: 16, safetyReserve: 4 });
  engine.enqueueEvent(env({ seq: 1, kind: "noteOn", key: 60, value: 110, onsetSample: 0 }));
  engine.enqueueEvent(env({ seq: 2, kind: "panic", key: undefined, value: undefined, onsetSample: 128 }));
  engine.enqueueEvent(env({ seq: 3, kind: "noteOff", key: 60, value: 0, onsetSample: 200 }));
  runBlocks(engine, 1);
  assert.equal(engine.getState().activeVoices, 1, "note started before panic");
  runBlocks(engine, 1); // panic at 128 clears the pending noteOff at 200
  const st = engine.getState();
  assert.equal(st.queue.clearedPendingSafety, 1);
  assert.equal(st.queue.acceptedSafety, st.queue.processedSafety + st.queue.pendingSafety + st.queue.clearedPendingSafety);
  assert.equal(st.queue.accepted, st.queue.processed + st.queue.pending + st.queue.droppedLate + st.queue.rejectedLate + st.queue.expiredStale + st.queue.clearedPending + st.queue.evictedOverflow);
  runBlocks(engine, 6);
  assert.equal(engine.getState().activeVoices, 0, "panic released the voice; cleared noteOff is not a lost release");
  assert.equal(engine.getState().counts.panics, 1);
});
