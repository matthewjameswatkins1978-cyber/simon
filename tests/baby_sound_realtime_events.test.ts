import assert from "node:assert/strict";
import test from "node:test";

import {
  RealtimeEventQueue,
  DEFAULT_MIDI_CC_MAPPINGS,
  CAPTURE_EVENT_KINDS,
  REALTIME_CONTROL_EVENT_KINDS,
  validateMidiMappings,
  mapMidiCcValue,
  normalizePitchBend,
} from "../src/host/baby-sound-realtime-events.js";

test("realtime events: kind union preserves capture kinds and adds realtime control kinds", () => {
  assert.deepEqual([...CAPTURE_EVENT_KINDS], ["noteOn", "noteOff", "controlChange", "pitchBend", "channelPressure", "programChange", "polyPressure"]);
  for (const k of ["parameter", "patchChange", "panic", "mute", "suspend", "resume"]) assert.ok(REALTIME_CONTROL_EVENT_KINDS.includes(k as never));
  const q = new RealtimeEventQueue();
  assert.equal(q.enqueue({ kind: "bogus" as never }).accepted, false);
  assert.equal(q.enqueue({ kind: "noteOn", channel: 99, key: 60, value: 100 }).accepted, false);
  assert.equal(q.enqueue({ kind: "noteOn", key: 200, value: 100 }).accepted, false);
  assert.equal(q.enqueue({ kind: "noteOn", key: 60, value: Number.NaN }).accepted, false);
  assert.equal(q.enqueue({ kind: "parameter", target: "master.gain", value: 0.5 }).accepted, true);
  assert.equal(q.enqueue({ kind: "parameter", value: 0.5 }).accepted, false);
  assert.equal(q.enqueue({ kind: "noteOn", key: 60, value: 100, onsetSample: Number.POSITIVE_INFINITY }).accepted, false);
  assert.equal(q.stats().rejectedInvalid >= 6, true);
});

test("realtime events: deterministic ordering by offset, canonical priority ladder, seq and arrival", () => {
  const q = new RealtimeEventQueue();
  // Connect's canonical ladder: control 0, patch 1, notes 2 (noteOn+noteOff), expression 3, program 4;
  // same priority falls back to seq then arrival order.
  q.enqueue({ kind: "noteOn", seq: 1, key: 60, value: 100, onsetSample: 0, sourceId: "connect" });
  q.enqueue({ kind: "noteOff", seq: 2, key: 60, value: 0, onsetSample: 0, sourceId: "connect" });
  q.enqueue({ kind: "controlChange", seq: 3, key: 1, value: 64, onsetSample: 0, sourceId: "connect" });
  q.enqueue({ kind: "parameter", seq: 4, target: "master.gain", value: 0.5, onsetSample: 0, sourceId: "connect" });
  q.enqueue({ kind: "panic", seq: 5, onsetSample: 0, sourceId: "connect" });
  q.enqueue({ kind: "noteOn", seq: 6, key: 64, value: 90, onsetSample: 10, sourceId: "connect" });
  q.beginBlock(0, 128);
  const order: string[] = [];
  let s;
  while ((s = q.nextDue()) !== null) order.push(`${s.kind}:${s.seq}:${s.hasOnset ? s.onsetSample : "x"}`);
  assert.deepEqual(order, [
    "panic:5:0", "parameter:4:0", "noteOn:1:0", "noteOff:2:0", "controlChange:3:0", "noteOn:6:10",
  ]);
  assert.equal(q.stats().processed, 6);
  assert.equal(q.pending, 0);
});

test("realtime events: absolute onset sample and offsetInBlock delivery; future events stay queued", () => {
  const q = new RealtimeEventQueue();
  q.enqueue({ kind: "noteOn", key: 60, value: 100, onsetSample: 128 + 37, sourceId: "c" });
  q.enqueue({ kind: "noteOn", key: 62, value: 100, onsetSample: 400, sourceId: "c" });
  q.enqueue({ kind: "noteOn", key: 64, value: 100, offsetInBlock: 5, sourceId: "c" });
  q.beginBlock(128, 128);
  const got: number[] = [];
  let s;
  while ((s = q.nextDue()) !== null) got.push(s.key === 64 ? 5 : s.onsetSample! - 128);
  assert.deepEqual(got.sort((a, b) => a - b), [5, 37]);
  // Future event still pending and delivered in the block containing frame 400
  assert.equal(q.pending, 1);
  q.beginBlock(256, 128);
  assert.equal(q.nextDue(), null);
  q.beginBlock(384, 128);
  const fut = q.nextDue();
  assert.equal(fut?.key, 62);
  assert.equal(fut?.onsetSample, 400);
});

test("realtime events: stale seq per source and staleAfterFrames age rejection", () => {
  const q = new RealtimeEventQueue();
  assert.equal(q.enqueue({ kind: "noteOn", seq: 10, key: 60, value: 100, onsetSample: 0, sourceId: "connect" }).accepted, true);
  const stale = q.enqueue({ kind: "noteOn", seq: 9, key: 62, value: 100, onsetSample: 0, sourceId: "connect" });
  assert.equal(stale.accepted, false);
  assert.equal(stale.reason, "replay_or_reorder"); // no epoch present: canonical Connect gate refuses replay/reorder
  const duplicate = q.enqueue({ kind: "noteOn", seq: 10, key: 62, value: 100, onsetSample: 0, sourceId: "connect" });
  assert.equal(duplicate.accepted, false);
  // independent source has own seq watermark
  assert.equal(q.enqueue({ kind: "noteOn", seq: 1, key: 64, value: 100, onsetSample: 0, sourceId: "other" }).accepted, true);
  // age stale: onset 0, block starts at 6000, default staleAfter 4800
  q.beginBlock(6000, 128);
  while (q.nextDue() !== null) { /* drained? age stale should remove before due */ }
  assert.equal(q.stats().expiredStale >= 1, true);
  // late event inside stale window is dropped by default policy
  const q2 = new RealtimeEventQueue({ latePolicy: "drop" });
  q2.enqueue({ kind: "controlChange", key: 1, value: 64, onsetSample: 100, sourceId: "c" });
  q2.beginBlock(200, 128);
  assert.equal(q2.nextDue(), null);
  assert.equal(q2.stats().droppedLate, 1);
});

test("realtime events: late policies drop/applyAtBlockStart/reject and overflow policies", () => {
  for (const policy of ["drop", "applyAtBlockStart", "reject"] as const) {
    const q = new RealtimeEventQueue({ latePolicy: policy });
    q.enqueue({ kind: "controlChange", key: 1, value: 64, onsetSample: 100, sourceId: "c" });
    q.beginBlock(200, 128);
    const due = q.nextDue();
    if (policy === "applyAtBlockStart") {
      assert.ok(due);
      assert.equal(due!.hasOffset, true);
      assert.equal(due!.offsetInBlock, 0);
    } else {
      assert.equal(due, null);
    }
    assert.equal(q.stats().droppedLate + q.stats().rejectedLate, policy === "applyAtBlockStart" ? 0 : 1);
  }
  // overflow dropNew
  const qNew = new RealtimeEventQueue({ capacity: 2, overflowPolicy: "dropNew" });
  assert.equal(qNew.enqueue({ kind: "noteOn", seq: 1, key: 60, value: 100, onsetSample: 0, sourceId: "c" }).accepted, true);
  assert.equal(qNew.enqueue({ kind: "noteOn", seq: 2, key: 62, value: 100, onsetSample: 0, sourceId: "c" }).accepted, true);
  const full = qNew.enqueue({ kind: "noteOn", seq: 3, key: 64, value: 100, onsetSample: 0, sourceId: "c" });
  assert.equal(full.accepted, false);
  assert.equal(full.reason, "queue_full");
  assert.equal(qNew.stats().overflowDropped, 1);
  // overflow dropOldest evicts oldest
  const qOld = new RealtimeEventQueue({ capacity: 2, overflowPolicy: "dropOldest" });
  qOld.enqueue({ kind: "noteOn", seq: 1, key: 60, value: 100, onsetSample: 0, sourceId: "c" });
  qOld.enqueue({ kind: "noteOn", seq: 2, key: 62, value: 100, onsetSample: 0, sourceId: "c" });
  assert.equal(qOld.enqueue({ kind: "noteOn", seq: 3, key: 64, value: 100, onsetSample: 0, sourceId: "c" }).accepted, true);
  qOld.beginBlock(0, 128);
  const keys: number[] = [];
  let s;
  while ((s = qOld.nextDue()) !== null) keys.push(s.key);
  assert.deepEqual(keys.sort((a, b) => a - b), [62, 64]);
  assert.equal(qOld.stats().overflowDropped, 1);
  assert.equal(qOld.stats().maxPending <= 2, true);
});

test("realtime events: MIDI mapping table, default CCs, pitch bend normalisation", () => {
  const defaults = validateMidiMappings(DEFAULT_MIDI_CC_MAPPINGS);
  assert.ok(defaults.some((m) => m.cc === 64 && m.target === "engine.sustain"));
  assert.ok(defaults.some((m) => m.cc === 120 && m.action === "panic"));
  assert.equal(mapMidiCcValue({ cc: 1, target: "x", min: 0, max: 1 }, 127), 1);
  assert.equal(mapMidiCcValue({ cc: 64, target: "engine.sustain", min: 0, max: 1, threshold: 64 }, 63), 0);
  assert.equal(mapMidiCcValue({ cc: 64, target: "engine.sustain", min: 0, max: 1, threshold: 64 }, 64), 1);
  const expMap = { cc: 74, target: "x", min: 20, max: 20000, curve: "exp" as const };
  const mid = mapMidiCcValue(expMap, 64);
  assert.ok(mid > 20 && mid < 20000);
  assert.throws(() => validateMidiMappings([{ cc: 1, target: "a", min: 0, max: 1 }, { cc: 1, target: "b", min: 0, max: 1 }]), /duplicate/);
  assert.throws(() => validateMidiMappings([{ cc: 200, target: "a", min: 0, max: 1 }]), /0\.\.127/);
  assert.equal(normalizePitchBend(8192), 0);
  assert.equal(normalizePitchBend(16383), 1);
  assert.equal(normalizePitchBend(0), -1);
});
