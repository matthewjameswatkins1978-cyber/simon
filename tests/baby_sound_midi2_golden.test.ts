import assert from "node:assert/strict";
import test from "node:test";

import {
  decodeUmpAt,
  decodeUmpStream,
  encodeUmp,
  encodeUmpStream,
  type UmpMessage,
  type UmpMidi1Message,
} from "../src/host/baby-sound-midi2.js";

/**
 * Independent M2-104-UM Standard UMP reference vectors.
 * Every 32-bit hex word below is hand-derived directly from the MIDI Association
 * M2-104-UM bit tables — NOT copied from encoder output:
 *
 * - MIDI 1.0 Channel Voice: MT = 0x2, ALWAYS 1 word (32 bits).
 * - MIDI 2.0 Channel Voice: MT = 0x4, ALWAYS 2 words (64 bits).
 */
const STANDARD_UMP_VECTORS: ReadonlyArray<{
  readonly name: string;
  readonly msg: UmpMessage | UmpMidi1Message;
  readonly words: readonly number[];
}> = [
  {
    name: "M2-104-UM MT=0x2 MIDI 1.0 Note On (grp=0, ch=3, note=72/0x48, vel=100/0x64)",
    msg: { kind: "midi1NoteOn", group: 0, channel: 3, note: 72, velocity: 100 },
    words: [0x20934864],
  },
  {
    name: "M2-104-UM MT=0x2 MIDI 1.0 Note Off (grp=0, ch=3, note=72/0x48, vel=0)",
    msg: { kind: "midi1NoteOff", group: 0, channel: 3, note: 72, velocity: 0 },
    words: [0x20834800],
  },
  {
    name: "M2-104-UM MT=0x2 MIDI 1.0 Poly Pressure (grp=2, ch=1, note=60/0x3C, press=96/0x60)",
    msg: { kind: "midi1PolyPressure", group: 2, channel: 1, note: 60, pressure: 96 },
    words: [0x22a13c60],
  },
  {
    name: "M2-104-UM MT=0x2 MIDI 1.0 Control Change (grp=1, ch=4, cc=74/0x4A, val=127/0x7F)",
    msg: { kind: "midi1ControlChange", group: 1, channel: 4, controller: 74, value: 127 },
    words: [0x21b44a7f],
  },
  {
    name: "M2-104-UM MT=0x2 MIDI 1.0 Program Change (grp=1, ch=2, prog=42/0x2A, pad=0x00)",
    msg: { kind: "midi1ProgramChange", group: 1, channel: 2, program: 42 },
    words: [0x21c22a00],
  },
  {
    name: "M2-104-UM MT=0x2 MIDI 1.0 Channel Pressure (grp=0, ch=9, data=85/0x55, pad=0x00)",
    msg: { kind: "midi1ChannelPressure", group: 0, channel: 9, data: 85 },
    words: [0x20d95500],
  },
  {
    name: "M2-104-UM MT=0x2 MIDI 1.0 Pitch Bend center 8192 (lsb=0x00, msb=0x40)",
    msg: { kind: "midi1PitchBend", group: 0, channel: 0, value: 0x2000 },
    words: [0x20e00040],
  },
  {
    name: "M2-104-UM MT=0x4 MIDI 2.0 Note On (grp=5, ch=3, note=60/0x3C, attrType=0, vel=0x8000, attr=0)",
    msg: { kind: "noteOn", group: 5, channel: 3, note: 60, velocity: 0x8000, attributeType: 0, attribute: 0 },
    words: [0x45933c00, 0x80000000],
  },
  {
    name: "M2-104-UM MT=0x4 MIDI 2.0 Note On w/ Pitch 7.9 (grp=3, ch=1, note=72/0x48, attrType=3, vel=0xFFFF, attr=0x9080)",
    msg: { kind: "noteOn", group: 3, channel: 1, note: 72, velocity: 0xffff, attributeType: 3, attribute: 0x9080 },
    words: [0x43914803, 0xffff9080],
  },
  {
    name: "M2-104-UM MT=0x4 MIDI 2.0 Note Off (grp=0, ch=5, note=60/0x3C, attrType=0, vel=0, attr=0)",
    msg: { kind: "noteOff", group: 0, channel: 5, note: 60, velocity: 0, attributeType: 0, attribute: 0 },
    words: [0x40853c00, 0x00000000],
  },
  {
    name: "M2-104-UM MT=0x4 MIDI 2.0 Poly Pressure (grp=0, ch=0, note=60/0x3C, pressure=0x80000000)",
    msg: { kind: "polyPressure", group: 0, channel: 0, note: 60, pressure: 0x80000000 },
    words: [0x40a03c00, 0x80000000],
  },
  {
    name: "M2-104-UM MT=0x4 MIDI 2.0 Control Change (grp=0, ch=0, cc=74/0x4A, data=0xDEADBEEF)",
    msg: { kind: "controlChange", group: 0, channel: 0, controller: 74, data: 0xdeadbeef },
    words: [0x40b04a00, 0xdeadbeef],
  },
  {
    name: "M2-104-UM MT=0x4 MIDI 2.0 Program Change no bank (grp=0, ch=0, prog=42/0x2A)",
    msg: { kind: "programChange", group: 0, channel: 0, program: 42 },
    words: [0x40c00000, 0x2a000000],
  },
  {
    name: "M2-104-UM MT=0x4 MIDI 2.0 Program Change w/ Bank Valid (grp=2, ch=4, prog=5, bankMsb=1, bankLsb=2)",
    msg: { kind: "programChange", group: 2, channel: 4, program: 5, bankMsb: 1, bankLsb: 2 },
    words: [0x42c40001, 0x05000102],
  },
  {
    name: "M2-104-UM MT=0x4 MIDI 2.0 Channel Pressure (grp=0, ch=0, data=0xABCD0000)",
    msg: { kind: "channelPressure", group: 0, channel: 0, data: 0xabcd0000 },
    words: [0x40d00000, 0xabcd0000],
  },
  {
    name: "M2-104-UM MT=0x4 MIDI 2.0 Pitch Bend center (grp=0, ch=0, value=0x80000000)",
    msg: { kind: "pitchBend", group: 0, channel: 0, value: 0x80000000 },
    words: [0x40e00000, 0x80000000],
  },
];

test("M2-104-UM standard vectors: exact word counts and bit-exact hex layout", () => {
  for (const v of STANDARD_UMP_VECTORS) {
    const actual = encodeUmp(v.msg);
    const expectedLen = v.msg.kind.startsWith("midi1") ? 1 : 2;
    assert.equal(actual.length, expectedLen, `${v.name}: expected ${expectedLen} word(s)`);
    assert.deepEqual(actual, v.words, `${v.name}: exact hex word layout mismatch`);

    const decoded = decodeUmpStream(v.words);
    assert.equal(decoded.length, 1, `${v.name}: decode single packet`);
    assert.deepEqual(decoded[0], v.msg, `${v.name}: decoded structure mismatch`);
  }
});

test("M2-104-UM standard vectors: mixed MT=0x2 (32-bit) and MT=0x4 (64-bit) stream framing", () => {
  const flatWords = STANDARD_UMP_VECTORS.flatMap((v) => v.words);
  const encodedStream = encodeUmpStream(STANDARD_UMP_VECTORS.map((v) => v.msg));
  assert.deepEqual(encodedStream, flatWords);

  const decodedStream = decodeUmpStream(flatWords);
  assert.equal(decodedStream.length, STANDARD_UMP_VECTORS.length);
  for (let i = 0; i < STANDARD_UMP_VECTORS.length; i++) {
    assert.deepEqual(decodedStream[i], STANDARD_UMP_VECTORS[i]!.msg, `packet[${i}]`);
  }
});

test("M2-104-UM negative vectors: word-count errors, reserved bits, and invalid types fail closed", () => {
  // 1. Truncated 64-bit MT=0x4 packet (only 1 word provided)
  assert.throws(() => decodeUmpStream([0x40903c00]), /requires 2 words/);
  // 2. Valid MT=0x2 packet followed by truncated MT=0x4 packet
  assert.throws(() => decodeUmpStream([0x20934864, 0x40e00000]), /requires 2 words/);
  // 3. Old non-standard MT=0x1 (System Common/RT) rejected by Channel Voice codec
  assert.throws(() => decodeUmpStream([0x10934864]), /unsupported UMP message type 0x1/);
  // 4. Non-zero reserved bit 15 on MT=0x4 Note On
  assert.throws(() => decodeUmpStream([0x4090bc00, 0x80000000]), /reserved bit 15/);
  // 5. Non-zero attribute data when attributeType === 0
  assert.throws(() => decodeUmpStream([0x40903c00, 0x80000001]), /attribute data must be 0/);
  // 6. Non-zero reserved low byte on MT=0x4 Control Change
  assert.throws(() => decodeUmpStream([0x40b04a01, 0x12345678]), /reserved bits/);
  // 7. Non-zero bank bytes when Program Change bankValid === 0
  assert.throws(() => decodeUmpStream([0x40c00000, 0x2a000100]), /bank bytes must be 0/);
  // 8. Non-zero reserved bits on MT=0x4 Pitch Bend
  assert.throws(() => decodeUmpStream([0x40e00001, 0x80000000]), /reserved bits/);
  // 9. MIDI 1.0 (MT=0x2) data byte with MSB set (>= 128)
  assert.throws(() => decodeUmpStream([0x20908064]), /MSB 0/);
  assert.throws(() => decodeUmpStream([0x20903c80]), /MSB 0/);
  // 10. MIDI 1.0 Program Change with non-zero padding byte
  assert.throws(() => decodeUmpStream([0x20c02a01]), /padding byte must be 0/);
  // 11. Non-u32 words (negative, > 0xFFFFFFFF, NaN)
  assert.throws(() => decodeUmpAt([-1], 0), /unsigned 32-bit/);
  assert.throws(() => decodeUmpAt([0x1_0000_0000], 0), /unsigned 32-bit/);
  assert.throws(() => decodeUmpAt([Number.NaN], 0), /unsigned 32-bit/);
});
