import assert from "node:assert/strict";
import test from "node:test";

import {
  convertToMidi10,
  decodeUmpStream,
  encodeUmp,
  encodeUmpStream,
  type UmpMessage,
  type UmpMidi1Message,
} from "../src/host/baby-sound-midi2.js";

test("Baby Sound MIDI2: MT=0x4 64-bit Note On/Off encode to 2 words and decode accurately", () => {
  const on: UmpMessage = { kind: "noteOn", group: 0, channel: 5, note: 60, velocity: 48000, attributeType: 0, attribute: 0 };
  const off: UmpMessage = { kind: "noteOff", group: 0, channel: 5, note: 60, velocity: 0, attributeType: 0, attribute: 0 };
  const words = encodeUmpStream([on, off]);
  assert.equal(words.length, 4, "two MT=0x4 messages = 4 x 32-bit words");
  assert.equal((words[0]! >>> 28) & 0xf, 0x4);
  assert.equal((words[2]! >>> 28) & 0xf, 0x4);
  const decoded = decodeUmpStream(words);
  assert.deepEqual(decoded, [on, off]);
});

test("Baby Sound MIDI2: Note On with attribute uses standard 64-bit (2-word) MT=0x4 packet", () => {
  const msg: UmpMessage = { kind: "noteOn", group: 3, channel: 0, note: 72, velocity: 65535, attributeType: 3, attribute: 1234 };
  const words = encodeUmp(msg);
  assert.equal(words.length, 2, "M2-104-UM Note On with attribute is 64 bits (2 words)");
  assert.deepEqual(words, [0x43904803, 0xffff04d2]);
  const decoded = decodeUmpStream(words);
  assert.deepEqual(decoded, [msg]);
});

test("Baby Sound MIDI2: Poly Pressure, CC, Pitch Bend, Program Change, Channel Pressure are 2-word MT=0x4", () => {
  const msgs: UmpMessage[] = [
    { kind: "polyPressure", group: 0, channel: 1, note: 60, pressure: 0x80000000 },
    { kind: "controlChange", group: 0, channel: 1, controller: 74, data: 0xdeadbeef },
    { kind: "pitchBend", group: 0, channel: 1, value: 0x80000000 },
    { kind: "programChange", group: 0, channel: 1, program: 42 },
    { kind: "channelPressure", group: 0, channel: 1, data: 0xa8ca0000 },
  ];
  const words = encodeUmpStream(msgs);
  assert.equal(words.length, 10, "5 x 64-bit packets = 10 words");
  const decoded = decodeUmpStream(words);
  assert.deepEqual(decoded, msgs);
});

test("Baby Sound MIDI2: MIDI 1.0 Channel Voice in UMP uses 1-word (32-bit) MT=0x2", () => {
  const msg: UmpMidi1Message = { kind: "midi1NoteOn", group: 0, channel: 3, note: 72, velocity: 100 };
  const words = encodeUmp(msg);
  assert.deepEqual(words, [0x20934864]);
  const decoded = decodeUmpStream(words);
  assert.deepEqual(decoded, [msg]);
});

test("Baby Sound MIDI2: malformed and out-of-range inputs fail closed", () => {
  // Truncated MT=0x4 Note On (missing word 1)
  assert.throws(() => decodeUmpStream([0x45903c00]), /requires 2 words/);
  // Unsupported MT=0x4 status 0xF
  assert.throws(() => decodeUmpStream([0x40f00000, 0]), /unsupported/);
  // Unsupported message type (0x3 = SysEx7)
  assert.throws(() => decodeUmpStream([0x30000000, 0]), /unsupported/);
  // Invalid velocity (> 65535)
  assert.throws(() => encodeUmp({ kind: "noteOn", group: 0, channel: 0, note: 60, velocity: 70000, attributeType: 0, attribute: 0 }), /velocity/);
  // Non-zero attribute when attributeType is 0
  assert.throws(() => encodeUmp({ kind: "noteOn", group: 0, channel: 0, note: 60, velocity: 100, attributeType: 0, attribute: 5 }), /attribute data must be 0/);
  // Partial bank select on Program Change
  assert.throws(() => encodeUmp({ kind: "programChange", group: 0, channel: 0, program: 1, bankMsb: 2 }), /both bankMsb and bankLsb/);
  // Invalid note
  assert.throws(() => encodeUmp({ kind: "noteOn", group: 0, channel: 0, note: 128, velocity: 100, attributeType: 0, attribute: 0 }), /note/);
  // Invalid channel
  assert.throws(() => encodeUmp({ kind: "noteOn", group: 0, channel: 16, note: 60, velocity: 100, attributeType: 0, attribute: 0 }), /channel/);
});

test("Baby Sound MIDI2: MIDI 1.0 conversion produces real MT=0x2 messages and reports losses honestly", () => {
  const msgs: UmpMessage[] = [
    { kind: "noteOn", group: 0, channel: 0, note: 60, velocity: 65535, attributeType: 3, attribute: 0x7800 },
    { kind: "polyPressure", group: 0, channel: 0, note: 60, pressure: 0x80001234 },
    { kind: "controlChange", group: 0, channel: 0, controller: 74, data: 0x40100000 },
    { kind: "pitchBend", group: 0, channel: 0, value: 0xffffffff },
    { kind: "noteOff", group: 0, channel: 0, note: 60, velocity: 0, attributeType: 0, attribute: 0 },
  ];
  const result = convertToMidi10(msgs);
  assert.equal(result.messages.length, 5);
  assert.equal(result.messages[1]?.kind, "midi1PolyPressure");
  assert.equal(result.messages[2]?.kind, "midi1ControlChange");
  assert.equal(result.messages[3]?.kind, "midi1PitchBend");
  // Every converted message encodes to a 1-word MT=0x2 UMP
  for (const m1 of result.messages) {
    const w = encodeUmp(m1);
    assert.equal(w.length, 1);
    assert.equal((w[0]! >>> 28) & 0xf, 0x2);
  }
  assert.ok(result.losses.some((l) => l.kind === "velocity"));
  assert.ok(result.losses.some((l) => l.kind === "attribute"));
  assert.ok(result.losses.some((l) => l.kind === "pressure"));
  assert.ok(result.losses.some((l) => l.kind === "controller32"));
  assert.ok(result.losses.some((l) => l.kind === "pitchBend32"));

  // Lossless case: exact 7-bit-aligned values and no attributes
  const clean = convertToMidi10([
    { kind: "noteOn", group: 0, channel: 0, note: 60, velocity: 100 << 9, attributeType: 0, attribute: 0 },
    { kind: "pitchBend", group: 0, channel: 0, value: 0x80000000 },
    { kind: "noteOff", group: 0, channel: 0, note: 60, velocity: 0, attributeType: 0, attribute: 0 },
  ]);
  assert.equal(clean.losses.length, 0);
  assert.equal(clean.notes[0], "all MIDI 2.0 data fits MIDI 1.0 without loss");
});

test("Baby Sound MIDI2: boundary values (min/max) encode deterministically", () => {
  const max: UmpMessage = { kind: "noteOn", group: 15, channel: 15, note: 127, velocity: 0xffff, attributeType: 255, attribute: 0xffff };
  const wordsMax = encodeUmp(max);
  assert.deepEqual(wordsMax, [0x4f9f7fff, 0xffffffff]);
  assert.deepEqual(decodeUmpStream(wordsMax), [max]);

  const min: UmpMessage = { kind: "noteOn", group: 0, channel: 0, note: 0, velocity: 0, attributeType: 0, attribute: 0 };
  const wordsMin = encodeUmp(min);
  assert.deepEqual(wordsMin, [0x40900000, 0x00000000]);
  assert.deepEqual(decodeUmpStream(wordsMin), [min]);
});
