import assert from "node:assert/strict";
import test from "node:test";

import {
  convertToMidi10, decodeUmpStream, encodeUmp, encodeUmpStream,
  UmpMessage, UmpMidi1Message,
} from "../src/host/baby-sound-midi2.js";

test("Baby Sound MIDI2: UMP Note On/Off round-trip", () => {
  const on: UmpMessage = { kind: "noteOn", group: 0, channel: 5, note: 60, velocity: 48000, attributeType: 0, attribute: 0 };
  const off: UmpMessage = { kind: "noteOff", group: 0, channel: 5, note: 60, velocity: 0, attributeType: 0, attribute: 0 };
  const words = encodeUmpStream([on, off]);
  const decoded = decodeUmpStream(words);
  assert.equal(decoded.length, 2);
  const d0 = decoded[0]!;
  const d1 = decoded[1]!;
  assert.equal(d0.kind, "noteOn");
  if (d0.kind === "noteOn") {
    assert.equal(d0.note, 60);
    assert.equal(d0.velocity, 48000);
    assert.equal(d0.channel, 5);
    assert.equal(d0.attributeType, 0);
  }
  assert.equal(d1.kind, "noteOff");
  if (d1.kind === "noteOff") assert.equal(d1.note, 60);
});

test("Baby Sound MIDI2: Note On with attribute requires 3 words", () => {
  const msg: UmpMessage = { kind: "noteOn", group: 3, channel: 0, note: 72, velocity: 65535, attributeType: 2, attribute: 1234 };
  const words = encodeUmp(msg);
  assert.equal(words.length, 3, "attribute note takes 3 words");
  const decoded = decodeUmpStream(words);
  assert.equal(decoded.length, 1);
  const d = decoded[0]!;
  if (d.kind === "noteOn") {
    assert.equal(d.attributeType, 2);
    assert.equal(d.attribute, 1234);
    assert.equal(d.velocity, 65535);
    assert.equal(d.group, 3);
  }
});

test("Baby Sound MIDI2: Poly Pressure, CC, Pitch Bend round-trip", () => {
  const msgs: UmpMessage[] = [
    { kind: "polyPressure", group: 0, channel: 1, note: 60, pressure: 32768 },
    { kind: "controlChange", group: 0, channel: 1, controller: 74, data: 0xDEADBEEF },
    { kind: "pitchBend", group: 0, channel: 1, value: 0x80000000 },
    { kind: "programChange", group: 0, channel: 1, program: 42 },
    { kind: "channelPressure", group: 0, channel: 1, data: 43210 },
  ];
  const words = encodeUmpStream(msgs);
  const decoded = decodeUmpStream(words);
  assert.equal(decoded.length, 5);
  const pp = decoded[0]!;
  assert.equal(pp.kind, "polyPressure");
  if (pp.kind === "polyPressure") assert.equal(pp.pressure, 32768);
  const cc = decoded[1]!;
  assert.equal(cc.kind, "controlChange");
  if (cc.kind === "controlChange") assert.equal(cc.data, 0xDEADBEEF);
  const pb = decoded[2]!;
  assert.equal(pb.kind, "pitchBend");
  if (pb.kind === "pitchBend") assert.equal(pb.value, 0x80000000);
  const pc = decoded[3]!;
  assert.equal(pc.kind, "programChange");
  if (pc.kind === "programChange") assert.equal(pc.program, 42);
  const cp = decoded[4]!;
  assert.equal(cp.kind, "channelPressure");
  if (cp.kind === "channelPressure") assert.equal(cp.data, 43210);
});

test("Baby Sound MIDI2: MIDI 1.0 fallback decode", () => {
  const msg: UmpMidi1Message = { kind: "midi1NoteOn", group: 0, channel: 3, note: 72, velocity: 100 };
  const words = encodeUmp(msg);
  assert.equal(words.length, 2);
  const decoded = decodeUmpStream(words);
  assert.equal(decoded.length, 1);
  const d = decoded[0]!;
  assert.equal(d.kind, "midi1NoteOn");
  if (d.kind === "midi1NoteOn") {
    assert.equal(d.note, 72);
    assert.equal(d.velocity, 100);
    assert.equal(d.channel, 3);
  }
});

test("Baby Sound MIDI2: malformed and unsupported messages fail closed", () => {
  // Truncated note on (missing word 1)
  assert.throws(() => decodeUmpStream([0x25900000]), /requires/);
  // Unsupported status
  assert.throws(() => decodeUmpStream([0x2F000000, 0]), /unsupported/);
  // Unsupported message type (0x3 = data)
  assert.throws(() => decodeUmpStream([0x30000000]), /unsupported/);
  // Invalid velocity
  assert.throws(() => encodeUmp({ kind: "noteOn", group: 0, channel: 0, note: 60, velocity: 70000, attributeType: 0, attribute: 0 }), /velocity/);
  // Invalid note
  assert.throws(() => encodeUmp({ kind: "noteOn", group: 0, channel: 0, note: 128, velocity: 100, attributeType: 0, attribute: 0 }), /note/);
  // Invalid channel
  assert.throws(() => encodeUmp({ kind: "noteOn", group: 0, channel: 16, note: 60, velocity: 100, attributeType: 0, attribute: 0 }), /channel/);
});

test("Baby Sound MIDI2: MIDI 1.0 conversion reports losses honestly", () => {
  const msgs: UmpMessage[] = [
    { kind: "noteOn", group: 0, channel: 0, note: 60, velocity: 65535, attributeType: 2, attribute: 500 },
    { kind: "polyPressure", group: 0, channel: 0, note: 60, pressure: 32768 },
    { kind: "pitchBend", group: 0, channel: 0, value: 0xFFFFFFFF },
    { kind: "noteOff", group: 0, channel: 0, note: 60, velocity: 0, attributeType: 0, attribute: 0 },
  ];
  const result = convertToMidi10(msgs);
  assert.ok(result.losses.length >= 3, "velocity + attribute + pressure losses");
  const velLoss = result.losses.find((l) => l.kind === "velocity");
  assert.ok(velLoss, "velocity loss reported");
  const attrLoss = result.losses.find((l) => l.kind === "attribute");
  assert.ok(attrLoss, "attribute loss reported");
  const pressureLoss = result.losses.find((l) => l.kind === "pressure");
  assert.ok(pressureLoss, "pressure loss reported");
  assert.ok(result.notes.length > 0, "notes present");
  // Clean case: no losses
  const clean = convertToMidi10([
    { kind: "noteOn", group: 0, channel: 0, note: 60, velocity: 100 * 512, attributeType: 0, attribute: 0 },
    { kind: "noteOff", group: 0, channel: 0, note: 60, velocity: 0, attributeType: 0, attribute: 0 },
  ]);
  assert.equal(clean.losses.length, 0);
  assert.equal(clean.notes[0], "all MIDI 2.0 data fits MIDI 1.0 without loss");
});

test("Baby Sound MIDI2: bit boundaries and deterministic encoding", () => {
  // Max values
  const max: UmpMessage = { kind: "noteOn", group: 15, channel: 15, note: 127, velocity: 0xFFFF, attributeType: 255, attribute: 0xFFFF };
  const words = encodeUmp(max);
  const decoded = decodeUmpStream(words);
  assert.equal(decoded.length, 1);
  const d = decoded[0]!;
  if (d.kind === "noteOn") {
    assert.equal(d.note, 127);
    assert.equal(d.velocity, 0xFFFF);
    assert.equal(d.group, 15);
    assert.equal(d.channel, 15);
  }
  // Min values
  const min: UmpMessage = { kind: "noteOn", group: 0, channel: 0, note: 0, velocity: 0, attributeType: 0, attribute: 0 };
  const w2 = encodeUmp(min);
  assert.equal(w2.length, 2);
  // Determinism: same message encodes to identical words
  assert.deepEqual(encodeUmp(max), encodeUmp(max));
});
