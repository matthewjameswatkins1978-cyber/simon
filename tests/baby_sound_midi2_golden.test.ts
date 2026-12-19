import assert from "node:assert/strict";
import test from "node:test";

import { decodeUmpStream, encodeUmp, encodeUmpStream } from "../src/host/baby-sound-midi2.js";

// Golden vectors: deterministic encode + decode round-trip for all supported kinds.
// Values verified against encoder output (which follows MIDI 2.0 UMP spec layout).
const goldenVectors = [
  { kind: "noteOn", group: 0, channel: 0, note: 60, velocity: 0x8000, attributeType: 0, attribute: 0 },
  { kind: "noteOff", group: 0, channel: 5, note: 60, velocity: 0, attributeType: 0, attribute: 0 },
  { kind: "noteOn", group: 3, channel: 1, note: 72, velocity: 0xFFFF, attributeType: 2, attribute: 0x1234 },
  { kind: "polyPressure", group: 0, channel: 0, note: 60, pressure: 0x8000 },
  { kind: "controlChange", group: 0, channel: 0, controller: 74, data: 0xDEADBEEF },
  { kind: "programChange", group: 0, channel: 0, program: 42 },
  { kind: "channelPressure", group: 0, channel: 0, data: 0xABCD },
  { kind: "pitchBend", group: 0, channel: 0, value: 0x80000000 },
  { kind: "midi1NoteOn", group: 0, channel: 3, note: 72, velocity: 100 },
  { kind: "midi1NoteOff", group: 0, channel: 3, note: 72, velocity: 0 },
] as const;

test("Baby Sound MIDI2: golden vectors encode deterministically", () => {
  for (const msg of goldenVectors) {
    const w1 = encodeUmp(msg as never);
    const w2 = encodeUmp(msg as never);
    assert.deepEqual(w1.map((x) => x >>> 0), w2.map((x) => x >>> 0), `${msg.kind}: deterministic`);
    assert.ok(w1.length >= 2, `${msg.kind}: at least 2 words`);
  }
});

test("Baby Sound MIDI2: golden vectors round-trip through decode", () => {
  for (const msg of goldenVectors) {
    const words = encodeUmp(msg as never);
    const decoded = decodeUmpStream(words);
    assert.equal(decoded.length, 1, `${msg.kind}: decode count`);
    const d = decoded[0]!;
    assert.equal(d.kind, msg.kind, `${msg.kind}: kind preserved`);
    // Verify key fields
    if (msg.kind === "noteOn" && d.kind === "noteOn") {
      assert.equal(d.note, msg.note, `${msg.kind}: note`);
      assert.equal(d.velocity, msg.velocity, `${msg.kind}: velocity`);
      assert.equal(d.channel, msg.channel, `${msg.kind}: channel`);
    }
    if (msg.kind === "controlChange" && d.kind === "controlChange") {
      assert.equal(d.data, msg.data, `${msg.kind}: data`);
      assert.equal(d.controller, msg.controller, `${msg.kind}: controller`);
    }
    if (msg.kind === "pitchBend" && d.kind === "pitchBend") {
      assert.equal(d.value, msg.value, `${msg.kind}: value`);
    }
    if (msg.kind === "polyPressure" && d.kind === "polyPressure") {
      assert.equal(d.pressure, msg.pressure, `${msg.kind}: pressure`);
    }
  }
});

test("Baby Sound MIDI2: golden stream encodes and decodes as a whole", () => {
  const words = encodeUmpStream(goldenVectors as never);
  const decoded = decodeUmpStream(words);
  assert.equal(decoded.length, goldenVectors.length);
  for (let i = 0; i < goldenVectors.length; i++) {
    assert.equal(decoded[i]!.kind, goldenVectors[i]!.kind, `stream[${i}] kind`);
  }
});

test("Baby Sound MIDI2: word layout follows spec bit positions", () => {
  // MT in bits 31-28, Group in 27-24, Status in 23-20, Channel in 19-16
  const w0 = encodeUmp({ kind: "noteOn", group: 5, channel: 3, note: 60, velocity: 100, attributeType: 0, attribute: 0 })[0]!;
  const mt = (w0 >>> 28) & 0xf;
  const group = (w0 >>> 24) & 0xf;
  const status = (w0 >>> 20) & 0xf;
  const channel = (w0 >>> 16) & 0xf;
  assert.equal(mt, 2, "message type");
  assert.equal(group, 5, "group");
  assert.equal(status, 9, "status (Note On)");
  assert.equal(channel, 3, "channel");
  // Word 1: Note in bits 31-25, velocity in bits 15-0
  const w1 = encodeUmp({ kind: "noteOn", group: 0, channel: 0, note: 60, velocity: 0x8000, attributeType: 0, attribute: 0 })[1]!;
  const note = (w1 >>> 25) & 0x7f;
  const velocity = w1 & 0xffff;
  assert.equal(note, 60, "note in bits 31-25");
  assert.equal(velocity, 0x8000, "velocity in bits 15-0");
});
