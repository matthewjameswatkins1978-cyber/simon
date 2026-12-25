import assert from "node:assert/strict";
import test from "node:test";

import { RealtimeEventQueue, LIVE_ENVELOPE_SCHEMA, validateRealtimeEvent, type RealtimeScheduledEventInput } from "../src/host/baby-sound-realtime-events.js";
import { createRealtimeEngine, type RealtimeEngine, type RealtimeEngineConfig } from "../src/host/baby-sound-realtime-engine.js";
import {
  REALTIME_CONTROL_CAPABILITIES,
  REALTIME_CONTROL_CAPABILITY_NAMES,
  REALTIME_CONTROL_MANIFEST,
  createRealtimeCapabilityExecutors,
  createRealtimeControlHost,
} from "../src/host/baby-sound-realtime-controls.js";
import { check, plan } from "../src/core/index.js";
import { run } from "../src/host/index.js";

function env(over: Partial<RealtimeScheduledEventInput> & Record<string, unknown> = {}): RealtimeScheduledEventInput {
  return {
    schema: LIVE_ENVELOPE_SCHEMA,
    seq: 1,
    onsetSample: 0,
    kind: "noteOn",
    channel: 0,
    key: 60,
    value: 100,
    sourceId: "terrabat",
    ...over,
  } as RealtimeScheduledEventInput;
}

function mute(seq: number, onsetSample = 0): RealtimeScheduledEventInput {
  return env({ seq, kind: "mute", key: undefined, value: 1, onsetSample });
}

function noteOn(seq: number, key: number, onsetSample = 0, extra: Record<string, unknown> = {}): RealtimeScheduledEventInput {
  return env({ seq, kind: "noteOn", key, value: 100, onsetSample, ...extra });
}

function assertAccounting(q: RealtimeEventQueue): void {
  const s = q.stats();
  assert.ok(s.pending >= 0 && s.pendingNormal >= 0 && s.pendingSafety >= 0, "pending counts non-negative");
  assert.equal(s.pending, s.pendingNormal + s.pendingSafety);
  assert.ok(s.pending <= s.capacity, `pending ${s.pending} <= capacity ${s.capacity}`);
  assert.ok(s.pendingSafety <= s.capacity);
  assert.equal(s.acceptedSafety, s.processedSafety + s.pendingSafety + s.clearedPendingSafety, "accepted safety = processed + pending + cleared (never lost late/stale/overflow)");
  assert.equal(
    s.enqueued,
    s.accepted + s.rejectedInvalid + s.rejectedStale + s.rejectedStaleEpoch + s.rejectedBatchLimit + s.overflowRejected + s.safetyOverflowRejected,
    "enqueued identity",
  );
  assert.equal(
    s.accepted,
    s.processed + s.pending + s.droppedLate + s.rejectedLate + s.expiredStale + s.clearedPending + s.evictedOverflow,
    "accepted identity",
  );
  assert.equal(s.overflowDropped, s.overflowRejected + s.evictedOverflow, "overflow aggregate identity");
}

function drain(q: RealtimeEventQueue, blockStartFrame = 0, frames = 128): string[] {
  q.beginBlock(blockStartFrame, frames);
  const kinds: string[] = [];
  let slot;
  while ((slot = q.nextDue()) !== null) kinds.push(`${slot.kind}:${slot.key}:${slot.value}`);
  return kinds;
}

// ---------------------------------------------------------------------------
// 1. TerraBat safety-full queue underflow repair
// ---------------------------------------------------------------------------

test("terrabat queue: all-safety-full queue refuses normal events with structured queue_full under both policies (no underflow/corruption)", () => {
  for (const overflowPolicy of ["dropNew", "dropOldest"] as const) {
    const q = new RealtimeEventQueue({ capacity: 4, safetyReserve: 1, overflowPolicy });
    for (let seq = 0; seq < 4; seq++) assert.equal(q.enqueue(mute(seq)).accepted, true, `safety mute ${seq}`);
    assert.equal(q.stats().pendingSafety, 4);
    assert.equal(q.stats().pendingNormal, 0);
    // Previously threw TypeError (popFree on empty stack → slots[undefined]).
    const res = q.enqueue(noteOn(4, 60));
    assert.equal(res.accepted, false, `${overflowPolicy}: normal refused when safety occupies all slots`);
    assert.equal(res.reason, "queue_full");
    assert.match(res.detail ?? "", /safety/);
    const s = q.stats();
    assert.equal(s.overflowRejected, 1);
    assert.equal(s.evictedOverflow, 0);
    assert.equal(s.overflowDropped, 1);
    assert.equal(s.accepted, 4);
    assert.equal(s.pendingSafety, 4, "safety events untouched");
    assert.equal(s.pendingNormal, 0);
    assertAccounting(q);
    // Drain + full recovery: all safety processed, then normal/safety admission works again.
    const drained = drain(q, 0, 128);
    assert.equal(drained.length, 4, "all four safety events delivered");
    assert.ok(drained.every((d) => d.startsWith("mute:")));
    assert.equal(q.pending, 0);
    assertAccounting(q);
    assert.equal(q.enqueue(noteOn(5, 60, 128)).accepted, true, "normal recovery after drain");
    assert.equal(q.enqueue(mute(6, 128)).accepted, true, "safety recovery after drain");
    const drained2 = drain(q, 128, 128);
    assert.equal(drained2.length, 2);
    assert.equal(q.pending, 0);
    assertAccounting(q);
  }
});

test("terrabat queue: mixed full (safety occupying reserve plus extras) keeps safety intact; dropOldest evicts oldest normal only", () => {
  // Full by safety-first: capacity 6, reserve 2, normalCapacity 4. Two normal + four safety occupy every slot.
  for (const overflowPolicy of ["dropNew", "dropOldest"] as const) {
    const q = new RealtimeEventQueue({ capacity: 6, safetyReserve: 2, overflowPolicy });
    assert.equal(q.enqueue(noteOn(1, 60)).accepted, true);
    assert.equal(q.enqueue(noteOn(2, 62)).accepted, true);
    assert.equal(q.enqueue(mute(3)).accepted, true);
    assert.equal(q.enqueue(mute(4)).accepted, true);
    assert.equal(q.enqueue(mute(5)).accepted, true);
    assert.equal(q.enqueue(mute(6)).accepted, true);
    assert.equal(q.stats().pendingNormal, 2);
    assert.equal(q.stats().pendingSafety, 4);
    const before = q.stats();
    const res = q.enqueue(noteOn(7, 64));
    if (overflowPolicy === "dropNew") {
      assert.equal(res.accepted, false);
      assert.equal(res.reason, "queue_full");
      assert.equal(q.stats().evictedOverflow, 0);
      assert.equal(q.stats().pendingSafety, 4);
    } else {
      assert.equal(res.accepted, true, "dropOldest evicts the oldest normal when one exists");
      assert.equal(q.stats().evictedOverflow, 1);
      assert.equal(q.stats().overflowRejected, 0);
      assert.equal(q.stats().pendingSafety, 4, "no safety event may be sacrificed for normal admission");
      assert.equal(q.stats().pendingNormal, 2);
    }
    assert.equal(q.stats().overflowDropped, before.overflowDropped + 1);
    assertAccounting(q);
    // Drain all accepted events; remaining normal keys are deterministic.
    const drained = drain(q, 0, 128);
    assert.equal(q.pending, 0);
    assert.ok(drained.filter((d) => d.startsWith("mute:")).length === 4, "all four safety events survive and process");
    if (overflowPolicy === "dropOldest") {
      assert.deepEqual(drained.filter((d) => d.startsWith("noteOn:")).map((d) => d.split(":")[1]), ["62", "64"], "oldest admitted normal evicted, newer normals retained");
    }
    assertAccounting(q);
  }
});

test("terrabat queue: deadlock-free safety admission when safety fills full queue; safety_overflow transition remains intact; normal retained", () => {
  const q = new RealtimeEventQueue({ capacity: 5, safetyReserve: 2, overflowPolicy: "dropOldest" });
  assert.equal(q.enqueue(noteOn(1, 60)).accepted, true);
  assert.equal(q.enqueue(noteOn(2, 62)).accepted, true);
  assert.equal(q.enqueue(mute(3)).accepted, true);
  assert.equal(q.enqueue(mute(4)).accepted, true);
  assert.equal(q.enqueue(mute(5)).accepted, true); // capacity full: 2 normal + 3 safety
  assertAccounting(q);
  // Safety event when no physical free slot: evicts oldest normal (normal 1 gone), never another safety.
  const s1 = q.enqueue(env({ seq: 6, kind: "noteOff", key: 60, value: 0 }));
  assert.equal(s1.accepted, true);
  assert.equal(q.stats().safetyEvictions, 1);
  assert.equal(q.stats().pendingNormal, 1);
  assert.equal(q.stats().pendingSafety, 4);
  assertAccounting(q);
  // Normal admission while full with no? There is one normal left: dropOldest evicts it and accepts new normal.
  const n1 = q.enqueue(noteOn(7, 66));
  assert.equal(n1.accepted, true);
  assert.equal(q.stats().pendingNormal, 1);
  assert.equal(q.stats().pendingSafety, 4);
  assertAccounting(q);
  // Full safety queue (no normal victims): further safety raises safety_overflow transition (never underflows).
  const q2 = new RealtimeEventQueue({ capacity: 3, safetyReserve: 1, overflowPolicy: "dropOldest" });
  assert.equal(q2.enqueue(mute(1)).accepted, true);
  assert.equal(q2.enqueue(mute(2)).accepted, true);
  assert.equal(q2.enqueue(mute(3)).accepted, true);
  const over = q2.enqueue(mute(4));
  assert.equal(over.accepted, false);
  assert.equal(over.reason, "safety_overflow");
  assert.equal(q2.consumeSafetyTransition(), true);
  assert.equal(q2.stats().safetyTransitions, 1);
  assertAccounting(q2);
});

// ---------------------------------------------------------------------------
// 2. TerraBat canonical arrivalOrder tie-order repair
// ---------------------------------------------------------------------------

function paramEnv(over: Record<string, unknown>): RealtimeScheduledEventInput {
  return {
    schema: LIVE_ENVELOPE_SCHEMA, seq: 1, onsetSample: 0, offsetInBlock: 0, priority: 1,
    kind: "parameter", channel: 0, target: "master.gain", value: 0.5, sourceId: "terrabat", ...over,
  } as RealtimeScheduledEventInput;
}

test("terrabat order: explicit canonical arrivalOrder decides ties (both present) matching Connect compareLiveEnvelopes; replay state differs", () => {
  // Mummy/TerraBat repro: same onset/offset/priority/seq, distinct sources a/b.
  // Admitted last (explicit arrivalOrder 20, value .8) first, then first (10, .3).
  const q = new RealtimeEventQueue();
  assert.equal(q.enqueue(paramEnv({ id: "last", value: 0.8, arrivalOrder: 20, sourceId: "b" })).accepted, true);
  assert.equal(q.enqueue(paramEnv({ id: "first", value: 0.3, arrivalOrder: 10, sourceId: "a" })).accepted, true);
  q.beginBlock(0, 128);
  const got: string[] = [];
  let slot;
  while ((slot = q.nextDue()) !== null) got.push(`${slot.id}:${slot.value}`);
  assert.deepEqual(got, ["first:0.3", "last:0.8"], "explicit arrivalOrder 10 runs before 20 regardless of admission order");

  // Engine replay: parameter first .3 then last .8 → final master.gain target .8 (old buggy order gave .3).
  const engine = createRealtimeEngine({ sampleRate: 48_000, maxBlockFrames: 128, maxVoices: 4, patchId: "house_synth", effects: undefined });
  engine.enqueueEvent(paramEnv({ id: "last", value: 0.8, arrivalOrder: 20, sourceId: "b" }));
  engine.enqueueEvent(paramEnv({ id: "first", value: 0.3, arrivalOrder: 10, sourceId: "a" }));
  const l = new Float32Array(128), r = new Float32Array(128);
  engine.process(l, r, 128);
  assert.equal(engine.getControl("master.gain"), 0.8, "canonical order yields final value .8");

  // Signed arrivalOrder (negative sorts first), when both present.
  const qSigned = new RealtimeEventQueue();
  assert.equal(qSigned.enqueue(paramEnv({ id: "pos", value: 0.8, arrivalOrder: 10, sourceId: "b" })).accepted, true);
  assert.equal(qSigned.enqueue(paramEnv({ id: "neg", value: 0.3, arrivalOrder: -5, sourceId: "a" })).accepted, true);
  assert.equal(validateRealtimeEvent(paramEnv({ id: "neg", value: 0.3, arrivalOrder: -5, sourceId: "a" })), null);
  qSigned.beginBlock(0, 128);
  assert.equal(qSigned.nextDue()?.id, "neg");
  assert.equal(qSigned.nextDue()?.id, "pos");

  // Explicit arrivalOrder equal on both → id fallback (Connect rule).
  const qId = new RealtimeEventQueue();
  assert.equal(qId.enqueue(paramEnv({ id: "b", sourceId: "b", arrivalOrder: 5 })).accepted, true);
  assert.equal(qId.enqueue(paramEnv({ id: "a", sourceId: "a", arrivalOrder: 5 })).accepted, true);
  qId.beginBlock(0, 128);
  const ids: string[] = [];
  while ((slot = qId.nextDue()) !== null) ids.push(slot.id);
  assert.deepEqual(ids, ["a", "b"], "equal explicit arrivalOrder falls back to id");

  // Only one carries arrivalOrder → id fallback (the explicit arrival value is not used unless BOTH present).
  const qMissing = new RealtimeEventQueue();
  assert.equal(qMissing.enqueue(paramEnv({ id: "b", sourceId: "b", arrivalOrder: 5 })).accepted, true);
  assert.equal(qMissing.enqueue(paramEnv({ id: "a", sourceId: "a" })).accepted, true);
  qMissing.beginBlock(0, 128);
  assert.equal(qMissing.nextDue()?.id, "a");
  assert.equal(qMissing.nextDue()?.id, "b");

  // Reverse admission order with both explicit: lower arrivalOrder still runs first.
  const qReverse = new RealtimeEventQueue();
  assert.equal(qReverse.enqueue(paramEnv({ id: "first", value: 0.3, arrivalOrder: 10, sourceId: "a" })).accepted, true);
  assert.equal(qReverse.enqueue(paramEnv({ id: "last", value: 0.8, arrivalOrder: 20, sourceId: "b" })).accepted, true);
  qReverse.beginBlock(0, 128);
  assert.equal(qReverse.nextDue()?.id, "first");
  assert.equal(qReverse.nextDue()?.id, "last");
});

test("terrabat order: overflow age eviction still uses internal admission serial, and documented legacy ordering is preserved", () => {
  // Two normal events with reversed explicit arrivalOrder; capacity 2 (no safety reserve) so third normal evicts oldest ADMITTED.
  const q = new RealtimeEventQueue({ capacity: 2, overflowPolicy: "dropOldest", safetyReserve: 0 });
  assert.equal(q.enqueue(noteOn(1, 60, 0, { arrivalOrder: 20, id: "admitted-first" })).accepted, true);
  assert.equal(q.enqueue(noteOn(2, 62, 0, { arrivalOrder: 10, id: "admitted-second" })).accepted, true);
  assert.equal(q.enqueue(noteOn(3, 64, 0, { arrivalOrder: 30, id: "third" })).accepted, true);
  assert.equal(q.stats().evictedOverflow, 1);
  assert.equal(q.stats().pendingNormal, 2);
  const keys: string[] = [];
  q.beginBlock(0, 128);
  let slot;
  while ((slot = q.nextDue()) !== null) keys.push(`${slot.key}:${slot.id}`);
  assert.deepEqual(keys, ["62:admitted-second", "64:third"], "oldest admitted evicted even though its explicit arrivalOrder was higher");
  assertAccounting(q);

  // Legacy events without schema/id/explicit arrivalOrder keep deterministic admission-order ordering.
  const legacy = new RealtimeEventQueue();
  assert.equal(legacy.enqueue({ kind: "noteOn", key: 60, value: 100 }).accepted, true);
  assert.equal(legacy.enqueue({ kind: "noteOff", key: 60, value: 0 }).accepted, true);
  legacy.beginBlock(0, 128);
  assert.equal(legacy.nextDue()?.kind, "noteOn");
  assert.equal(legacy.nextDue()?.kind, "noteOff");
});

// ---------------------------------------------------------------------------
// 3. TerraBat per-capability effect authorization repair
// ---------------------------------------------------------------------------

function makeControlEngine(): RealtimeEngine {
  return createRealtimeEngine({ sampleRate: 48_000, maxBlockFrames: 128, maxVoices: 4, patchId: "house_synth", effects: undefined });
}

test("terrabat auth: per-capability effect grants follow canonical manifest + runner semantics (deny before mutation, undefined allowedEffects preserved)", () => {
  // Manifest effect map sanity.
  const effectOf = (name: string): string => REALTIME_CONTROL_MANIFEST.capabilities.get(name)!.effect;
  assert.equal(effectOf(REALTIME_CONTROL_CAPABILITY_NAMES.set), "control");
  assert.equal(effectOf(REALTIME_CONTROL_CAPABILITY_NAMES.get), "sound_realtime");
  assert.equal(effectOf(REALTIME_CONTROL_CAPABILITY_NAMES.panic), "control");
  assert.equal(effectOf(REALTIME_CONTROL_CAPABILITY_NAMES.state), "sound_realtime");
  assert.equal(REALTIME_CONTROL_CAPABILITIES.every((c) => effectOf(c.name) === c.effect), true);

  // Mummy repro 1: capability realtime.set_control (effect control) with only sound_realtime allowed → denied, no mutation, no action consumed.
  const engine = makeControlEngine();
  const grantSetControlWrongEffect = createRealtimeControlHost(engine, {
    allowedCapabilities: new Set([REALTIME_CONTROL_CAPABILITY_NAMES.set]),
    allowedEffects: new Set(["sound_realtime"]),
    maxActions: 5, maxPayloadBytes: 4096,
  });
  assert.throws(() => grantSetControlWrongEffect.setControl("master.gain", 0.5), /UNAUTHORIZED_CAPABILITY|effect 'control'/);
  assert.equal(engine.getControl("master.gain"), 1, "denied setControl did not mutate engine");
  assert.equal(grantSetControlWrongEffect.actionsUsed, 0, "denied capability does not consume maxActions");

  // Mummy repro 2: read capability (effect sound_realtime) with only control allowed → denied.
  const grantReadWrongEffect = createRealtimeControlHost(engine, {
    allowedCapabilities: new Set([REALTIME_CONTROL_CAPABILITY_NAMES.get]),
    allowedEffects: new Set(["control"]),
    maxActions: 5, maxPayloadBytes: 4096,
  });
  assert.throws(() => grantReadWrongEffect.getControl("master.gain"), /UNAUTHORIZED_CAPABILITY|effect 'sound_realtime'/);
  assert.equal(grantReadWrongEffect.actionsUsed, 0);

  // Correct effect pairing succeeds.
  const grantSetControlRightEffect = createRealtimeControlHost(engine, {
    allowedCapabilities: new Set([REALTIME_CONTROL_CAPABILITY_NAMES.set]),
    allowedEffects: new Set(["control"]),
    maxActions: 5, maxPayloadBytes: 4096,
  });
  assert.equal(grantSetControlRightEffect.setControl("master.gain", 0.5).after, 0.5);
  assert.equal(engine.getControl("master.gain"), 0.5);
  const grantReadRightEffect = createRealtimeControlHost(engine, {
    allowedCapabilities: new Set([REALTIME_CONTROL_CAPABILITY_NAMES.get]),
    allowedEffects: new Set(["sound_realtime"]),
    maxActions: 5, maxPayloadBytes: 4096,
  });
  assert.equal(grantReadRightEffect.getControl("master.gain"), 0.5);

  // undefined allowedEffects preserves documented capability-only behavior.
  const noEffects = createRealtimeControlHost(engine, {
    allowedCapabilities: new Set([REALTIME_CONTROL_CAPABILITY_NAMES.set, REALTIME_CONTROL_CAPABILITY_NAMES.get]),
    maxActions: 5, maxPayloadBytes: 4096,
  });
  assert.equal(noEffects.setControl("master.gain", 0.4).after, 0.4);
  assert.equal(noEffects.getControl("master.gain"), 0.4);

  // Deny-before-mutation for control-effect operations: panic/mute/patch/fxPatch with wrong effect.
  const active = makeControlEngine();
  active.enqueueEvent(env({ seq: 1, kind: "noteOn", key: 60, value: 110, onsetSample: 0 }));
  const l = new Float32Array(128), r = new Float32Array(128);
  active.process(l, r, 128);
  assert.equal(active.getState().activeVoices, 1);
  const wrongControlEffects = createRealtimeControlHost(active, {
    allowedCapabilities: new Set([
      REALTIME_CONTROL_CAPABILITY_NAMES.panic, REALTIME_CONTROL_CAPABILITY_NAMES.mute,
      REALTIME_CONTROL_CAPABILITY_NAMES.patch, REALTIME_CONTROL_CAPABILITY_NAMES.fxPatch,
      REALTIME_CONTROL_CAPABILITY_NAMES.set,
    ]),
    allowedEffects: new Set(["sound_realtime"]),
    maxActions: 10, maxPayloadBytes: 4096,
  });
  assert.throws(() => wrongControlEffects.panic(), /UNAUTHORIZED_CAPABILITY|effect 'control'/);
  assert.throws(() => wrongControlEffects.setMuted(true), /UNAUTHORIZED_CAPABILITY|effect 'control'/);
  assert.throws(() => wrongControlEffects.applyPatch("fm_synth"), /UNAUTHORIZED_CAPABILITY|effect 'control'/);
  assert.throws(() => wrongControlEffects.applyFxPatch("warm_room"), /UNAUTHORIZED_CAPABILITY|effect 'control'/);
  assert.throws(() => wrongControlEffects.setControl("master.gain", 0.1), /UNAUTHORIZED_CAPABILITY|effect 'control'/);
  const state = active.getState();
  assert.equal(state.activeVoices, 1, "denied panic left active voice untouched");
  assert.equal(state.counts.panics, 0);
  assert.equal(state.muted, false, "denied mute left muted false");
  assert.equal(state.activePatchId, "house_synth", "denied patch left active patch unchanged");
  assert.equal(active.getControl("master.gain"), 1);
  assert.equal(wrongControlEffects.actionsUsed, 0);

  // Mixed per-effect grants in the same host: capability+effect match allows only that operation.
  const mixed = createRealtimeControlHost(active, {
    allowedCapabilities: new Set([REALTIME_CONTROL_CAPABILITY_NAMES.panic, REALTIME_CONTROL_CAPABILITY_NAMES.get]),
    allowedEffects: new Set(["sound_realtime"]),
    maxActions: 10, maxPayloadBytes: 4096,
  });
  assert.equal(mixed.getControl("master.gain"), 1, "read effect sound_realtime allowed");
  assert.throws(() => mixed.panic(), /UNAUTHORIZED_CAPABILITY|effect 'control'/, "panic effect control denied under sound_realtime-only");
  assert.equal(active.getState().counts.panics, 0);
  assert.equal(active.getState().activeVoices, 1);
  assert.equal(mixed.actionsUsed, 1, "only the allowed read consumed an action");

  // SIMON runner effect semantics parity: same capability + wrong effect is denied with zero execution;
  // matching effect executes through check→plan→run with the canonical manifest contract.
  const runnerEngine = makeControlEngine();
  const executors = createRealtimeCapabilityExecutors(runnerEngine);
  const source = `on go() -> list<action> {\n  [realtime.set_number("master.gain", 0.5)]\n}`;
  const checked = check(source, { manifest: REALTIME_CONTROL_MANIFEST });
  assert.equal(checked.status, "valid");
  const planned = plan(checked, "go", null, null);
  assert.equal(planned.ok, true);
  const wrongRunnerEffect = run(planned, REALTIME_CONTROL_MANIFEST, {
    allowedCapabilities: new Set([REALTIME_CONTROL_CAPABILITY_NAMES.setNumber]),
    allowedEffects: new Set(["sound_realtime"]), maxActions: 4, maxPayloadBytes: 4096,
  }, executors);
  assert.equal(wrongRunnerEffect.status, "denied");
  assert.equal(wrongRunnerEffect.executedCount, 0);
  assert.equal(runnerEngine.getControl("master.gain"), 1, "runner denied before mutation");
  const rightRunnerEffect = run(planned, REALTIME_CONTROL_MANIFEST, {
    allowedCapabilities: new Set([REALTIME_CONTROL_CAPABILITY_NAMES.setNumber]),
    allowedEffects: new Set(["control"]), maxActions: 4, maxPayloadBytes: 4096,
  }, executors);
  assert.equal(rightRunnerEffect.status, "ok");
  assert.equal(rightRunnerEffect.executedCount, 1);
  assert.equal(runnerEngine.getControl("master.gain"), 0.5);
});
