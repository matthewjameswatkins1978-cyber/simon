import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  RealtimeEventQueue,
  LIVE_ENVELOPE_SCHEMA,
  ALL_REALTIME_EVENT_KINDS,
  defaultPriorityForKind,
  validateRealtimeEvent,
  type RealtimeScheduledEventInput,
} from "../src/host/baby-sound-realtime-events.js";
import { createRealtimeEngine } from "../src/host/baby-sound-realtime-engine.js";

interface EnvelopeFixture {
  contract: string;
  schema: string;
  provenance: { producer: string; producerModule: string; producerSha: string; producerWorktreeDirty: boolean; generatedBy: string };
  envelopes: readonly (RealtimeScheduledEventInput & { schema: string; seq: number; onsetSample: number })[];
}

function loadFixture(): EnvelopeFixture {
  const raw = readFileSync(join(process.cwd(), "tests", "fixtures", "connect-live-envelope-v1.json"), "utf8");
  return JSON.parse(raw) as EnvelopeFixture;
}

interface SharedConnectFixture {
  meta: { schema: string; source: string; commit: string };
  envelopes: readonly (RealtimeScheduledEventInput & { schema?: string; seq: number; onsetSample: number; id: string; epoch?: number })[];
}

test("connect shared fixture (Connect commit baf9954): every envelope validates and epoch/seq rules behave", () => {
  const shared = JSON.parse(readFileSync(join(process.cwd(), "tests", "fixtures", "connect-shared-live-envelope-v1-fixture.json"), "utf8")) as SharedConnectFixture;
  assert.equal(shared.meta.schema, LIVE_ENVELOPE_SCHEMA);
  assert.equal(shared.envelopes.length, 19);
  for (const env of shared.envelopes) {
    assert.equal(validateRealtimeEvent(env), null, `Sound accepts shared fixture envelope ${env.id} (${env.kind})`);
  }
  // Stream subset respecting Connect's epoch transition: epoch 1 noteOn → epoch 1 noteOff → epoch 2 noteOn (seq resets to 0).
  const byId = new Map(shared.envelopes.map((e) => [e.id, e]));
  const q = new RealtimeEventQueue({ capacity: 32, latePolicy: "applyAtBlockStart" });
  assert.equal(q.enqueue(byId.get("fx.noteOn.1")!).accepted, true);
  assert.equal(q.enqueue(byId.get("fx.noteOff.1")!).accepted, true);
  // Same source, same epoch, older seq rejected (panic fixture uses another source: connect.console).
  const staleSameEpoch = q.enqueue({ ...byId.get("fx.noteOff.1")!, seq: 0 });
  assert.equal(staleSameEpoch.accepted, false);
  assert.equal(staleSameEpoch.reason, "stale_seq");
  assert.equal(q.enqueue(byId.get("fx.epoch2.noteOn")!).accepted, true);
  assert.equal(byId.get("fx.epoch2.noteOn")!.seq, 0, "epoch 2 resets seq to 0");
  // Epoch 1 event after global epoch 2 is stale (canonical global epoch gate).
  const staleEpoch = q.enqueue({ ...byId.get("fx.noteOn.1")!, seq: 99, epoch: 1 });
  assert.equal(staleEpoch.accepted, false);
  assert.equal(staleEpoch.reason, "stale_epoch");
  // Even another source's epoch-1 envelope is stale after global epoch 2.
  const staleConsole = q.enqueue(byId.get("fx.panic.1")!);
  assert.equal(staleConsole.accepted, false);
  assert.equal(staleConsole.reason, "stale_epoch");
  // In its own stream, connect.console epoch 1 is accepted normally.
  const qConsole = new RealtimeEventQueue({ capacity: 8 });
  assert.equal(qConsole.enqueue(byId.get("fx.panic.1")!).accepted, true);
  // Legacy no-epoch event continues on the current (epoch 2) watermark, so seq 17 is accepted.
  assert.equal(q.enqueue(byId.get("fx.legacy.noepoch")!).accepted, true);
  // mute on/off/target semantics are explicit value 0|1; target is accepted and ignored.
  assert.equal(byId.get("fx.mute.on")!.value, 1);
  assert.equal(byId.get("fx.mute.off")!.value, 0);
  assert.equal(byId.get("fx.mute.target")!.target, "sound.rack.2");
  assert.equal(byId.get("fx.mute.target")!.value, 1);
});

interface AdmissionVector {
  id: string;
  description?: string;
  set: Record<string, unknown>;
  remove: string[];
  expected: "accept" | "reject";
  value?: unknown;
}

interface AdmissionVectorFixture {
  contract: string;
  schema: string;
  connectFinalPin: string;
  base: Record<string, unknown>;
  vectors: readonly AdmissionVector[];
  rawVectors: readonly AdmissionVector[];
}

test("connect R1 admission vectors: canonical valid + refused vectors match Sound admission (and Connect final pin)", () => {
  const fixture = JSON.parse(readFileSync(join(process.cwd(), "tests", "fixtures", "connect-admission-r1-vectors.json"), "utf8")) as AdmissionVectorFixture;
  assert.equal(fixture.contract, "simon.sound.connect-admission-r1-vectors.v1");
  assert.equal(fixture.schema, LIVE_ENVELOPE_SCHEMA);
  assert.equal(fixture.connectFinalPin, "0ccf68ae564a17cc69a7a2481e2ba03e58b3c906");
  assert.ok(fixture.vectors.length >= 60);
  let accepts = 0; let rejects = 0;
  for (const v of fixture.vectors) {
    const ev: Record<string, unknown> = { ...fixture.base };
    for (const k of v.remove) delete ev[k];
    Object.assign(ev, v.set);
    const err = validateRealtimeEvent(ev);
    const accepted = err === null;
    assert.equal(accepted, v.expected === "accept", `${v.id} expected ${v.expected} but got ${err ?? "accept"}`);
    if (accepted) accepts++; else rejects++;
  }
  for (const v of fixture.rawVectors) {
    assert.equal(validateRealtimeEvent(v.value) === null, false, `${v.id} must be rejected`);
  }
  // undefined raw input (not representable in JSON) is also rejected.
  assert.notEqual(validateRealtimeEvent(undefined), null);
  assert.ok(accepts > 10 && rejects > 30, `fixture has both valid (${accepts}) and refused (${rejects}) vectors`);
  // The R1-F02 base and four one-at-a-time mutations are represented explicitly.
  const byId = new Map(fixture.vectors.map((v) => [v.id, v]));
  for (const id of ["base-valid", "sourceId-empty", "stale-neg", "priority-1e12", "id-1024"]) assert.ok(byId.has(id), `fixture includes ${id}`);
  assert.equal(byId.get("base-valid")!.expected, "accept");
  for (const id of ["sourceId-empty", "stale-neg", "priority-1e12", "id-1024"]) assert.equal(byId.get(id)!.expected, "reject");
});

test("connect interop fixture: actual Connect producer envelopes validate against Sound's consumer contract", () => {
  const fixture = loadFixture();
  assert.equal(fixture.contract, "simon.sound.connect-live-envelope.fixture.v1");
  assert.equal(fixture.schema, LIVE_ENVELOPE_SCHEMA);
  assert.equal(fixture.schema, "simon.connect.live-envelope.v1");
  assert.ok(fixture.provenance.producerSha.length >= 7, "fixture records the Connect producer SHA");
  assert.ok(fixture.envelopes.length >= 12);
  let lastSeq = -1;
  for (const env of fixture.envelopes) {
    assert.equal(env.schema, LIVE_ENVELOPE_SCHEMA);
    assert.ok(ALL_REALTIME_EVENT_KINDS.includes(env.kind), `kind ${env.kind}`);
    assert.ok(env.seq > lastSeq, "Connect-minted seq is monotonically increasing in the fixture");
    lastSeq = env.seq;
    assert.equal(validateRealtimeEvent(env), null, `Sound must accept Connect envelope ${env.id} (${env.kind})`);
    // Every fixture envelope carries Connect's kind-ladder priority.
    assert.equal((env as { priority?: number }).priority, defaultPriorityForKind(env.kind));
  }
  // Fixture covers the canonical kinds needed for Wave-1 alignment.
  const kinds = new Set(fixture.envelopes.map((e) => e.kind));
  for (const k of ["noteOn", "noteOff", "controlChange", "pitchBend", "channelPressure", "polyPressure", "programChange", "parameter", "patchChange", "mute", "suspend", "resume", "panic"] as const) {
    assert.ok(kinds.has(k), `fixture covers ${k}`);
  }
});

test("connect interop fixture: Sound queue accepts and orders the producer envelopes canonically", () => {
  const fixture = loadFixture();
  const q = new RealtimeEventQueue({ capacity: 128 });
  const rejects: string[] = [];
  for (const env of fixture.envelopes) {
    const res = q.enqueue(env);
    if (!res.accepted) rejects.push(`${env.id}:${res.reason}:${res.detail}`);
  }
  assert.deepEqual(rejects, []);
  // Block [0,128): onset 0 noteOn, onset 1 controlChange, onset 2 noteOff in sample order.
  q.beginBlock(0, 128);
  const first: string[] = [];
  let s;
  while ((s = q.nextDue()) !== null) first.push(`${s.kind}@${s.onsetSample}`);
  assert.deepEqual(first, ["noteOn@0", "controlChange@1", "noteOff@2"]);
  // Block [128,256): all same offset — canonical ladder: parameter(1), noteOn(2), pitchBend/channelPressure/polyPressure(3), programChange(4).
  q.beginBlock(128, 128);
  const second: string[] = [];
  while ((s = q.nextDue()) !== null) second.push(`${s.kind}:${s.seq}`);
  const expectedSecond = fixture.envelopes
    .filter((e) => e.onsetSample >= 128 && e.onsetSample < 256)
    .slice()
    .sort((a, b) => defaultPriorityForKind(a.kind) - defaultPriorityForKind(b.kind) || a.seq - b.seq)
    .map((e) => `${e.kind}:${e.seq}`);
  assert.deepEqual(second, expectedSecond);
  assert.equal(second[0]!.startsWith("parameter:"), true, "patch class runs before notes/expression/program");
  assert.equal(second[second.length - 1]!.startsWith("programChange:"), true, "program class runs last");
  assert.equal(q.stats().rejectedInvalid, 0);
});

test("connect interop fixture: Sound engine consumes the producer sequence (mute explicit state, suspend/resume, panic, finite audio)", () => {
  const fixture = loadFixture();
  const engine = createRealtimeEngine({ sampleRate: 48_000, maxBlockFrames: 128, maxVoices: 8, patchId: "house_synth", effects: undefined });
  for (const env of fixture.envelopes) {
    const res = engine.enqueueEvent(env);
    assert.equal(res.accepted, true, `${env.id} accepted: ${res.detail ?? ""}`);
  }
  const l = new Float32Array(128), r = new Float32Array(128);
  let peak = 0;
  const snapshots: { muted: boolean; suspended: boolean; active: number; rms: number }[] = [];
  const totalBlocks = 16;
  for (let b = 0; b < totalBlocks; b++) {
    engine.process(l, r, 128);
    for (let i = 0; i < 128; i++) { assert.ok(Number.isFinite(l[i]!) && Number.isFinite(r[i]!)); peak = Math.max(peak, Math.abs(l[i]!)); }
    const st = engine.getState();
    snapshots.push({ muted: st.muted, suspended: st.suspended, active: st.activeVoices, rms: st.meters.rmsLeft });
  }
  assert.ok(peak > 0.001, `live audio rendered (peak=${peak})`);
  // Block 2 starts at frame 256: mute value 1 → muted true. Block 3 starts 384: mute value 0 → false.
  assert.equal(snapshots[1]!.muted, false, "before mute onset");
  assert.equal(snapshots[2]!.muted, true, "explicit mute value 1 applied");
  assert.equal(snapshots[3]!.muted, false, "explicit mute value 0 applied (no toggle)");
  // Block 4 starts 512: suspend → suspended true and silence; block 5 starts 640: resume delivered via envelope.
  assert.equal(snapshots[4]!.suspended, true, "envelope suspend applied");
  assert.equal(snapshots[5]!.suspended, false, "envelope resume delivered while suspended");
  // Block 6 starts 768: panic releases voices; by the end voices are gone.
  assert.equal(snapshots[totalBlocks - 1]!.active, 0, "panic cleared all voices (no stuck notes)");
  const counts = engine.getState().counts;
  assert.ok(counts.noteOns >= 2);
  assert.equal(counts.panics, 1);
  assert.equal(engine.getState().queue.rejectedInvalid, 0);
  // Target-based parameter/patchChange and numeric-key parameter all validate; only the
  // key-based parameter has no Sound control path and is reported as dropped.
  assert.equal(counts.droppedEvents, 1);
  // Same-offset patchChange (priority 1) runs before programChange (priority 4); program 1 maps to analog_synth.
  assert.equal(engine.getState().activePatchId, "analog_synth", "patchChange then programChange applied in canonical order");
  assert.equal(engine.getControl("instrument.patch"), "analog_synth");
});
