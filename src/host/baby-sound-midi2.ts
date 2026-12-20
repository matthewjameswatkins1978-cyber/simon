/**
 * Simon Baby Sound — pure UMP (Universal MIDI Packet) encode/decode for a
 * documented MIDI 2.0 & MIDI 1.0 Channel Voice subset per MIDI Association
 * M2-104-UM (UMP Format and MIDI 2.0 Protocol).
 *
 * Zero runtime dependencies, browser + Node pure. UMP words are unsigned
 * 32-bit integers (`0..0xFFFFFFFF`) ordered big-endian within a packet stream.
 *
 * Standard UMP packet sizes & message types implemented here:
 * - MIDI 1.0 Channel Voice (`MT = 0x2`): ALWAYS 32 bits (1 word).
 *   Word 0: `[31:28 = 0x2][27:24 = group][23:20 = status][19:16 = channel][15:8 = byte1][7:0 = byte2]`
 *   (2-byte MIDI 1.0 commands `0xC` Program Change and `0xD` Channel Pressure pad `byte2 = 0x00`.)
 *
 * - MIDI 2.0 Channel Voice (`MT = 0x4`): ALWAYS 64 bits (2 words).
 *   - Note Off (`0x8`) / Note On (`0x9`):
 *     Word 0: `[31:28 = 0x4][27:24 = group][23:20 = 0x8|0x9][19:16 = ch][15 = 0][14:8 = note][7:0 = attrType]`
 *     Word 1: `[31:16 = velocity16][15:0 = attrData16]`
 *   - Poly Pressure (`0xA`):
 *     Word 0: `[31:28 = 0x4][27:24 = group][23:20 = 0xA][19:16 = ch][15 = 0][14:8 = note][7:0 = 0]`
 *     Word 1: `[31:0 = data32]`
 *   - Control Change (`0xB`):
 *     Word 0: `[31:28 = 0x4][27:24 = group][23:20 = 0xB][19:16 = ch][15 = 0][14:8 = index][7:0 = 0]`
 *     Word 1: `[31:0 = data32]`
 *   - Program Change (`0xC`):
 *     Word 0: `[31:28 = 0x4][27:24 = group][23:20 = 0xC][19:16 = ch][15:8 = 0][7:0 = optionFlags (bit 0 = bankValid)]`
 *     Word 1: `[31 = 0][30:24 = program][23:16 = 0][15 = 0][14:8 = bankMsb][7 = 0][6:0 = bankLsb]`
 *   - Channel Pressure (`0xD`):
 *     Word 0: `[31:28 = 0x4][27:24 = group][23:20 = 0xD][19:16 = ch][15:0 = 0]`
 *     Word 1: `[31:0 = data32]`
 *   - Pitch Bend (`0xE`):
 *     Word 0: `[31:28 = 0x4][27:24 = group][23:20 = 0xE][19:16 = ch][15:0 = 0]`
 *     Word 1: `[31:0 = data32]` (unsigned bipolar, center = `0x80000000`)
 *
 * Unsupported UMP message types (Utility `0x0`, System `0x1`, SysEx7 `0x3`,
 * Data128 `0x5`, Flex Data `0xD`, UMP Stream `0xF`) and unsupported opcodes
 * (such as Registered/Assignable/Per-Note controllers `0x0..0x7`, `0xF`)
 * fail closed with explicit `UNSUPPORTED_UMP` or `MALFORMED_UMP` error codes.
 */
import { BabySoundError } from "../baby/sound/presets.js";

function bad(code: string, msg: string): never {
  throw new BabySoundError(code, msg);
}
const isInt = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x);

// ---------------------------------------------------------------------------
// Message types
// ---------------------------------------------------------------------------

/** Standard UMP Message Types supported by this codec (`0x2` = MIDI 1.0 CV, `0x4` = MIDI 2.0 CV). */
export type UmpMessageType = 0x2 | 0x4;

export type UmpChannelVoiceKind =
  | "noteOn"
  | "noteOff"
  | "polyPressure"
  | "controlChange"
  | "programChange"
  | "channelPressure"
  | "pitchBend";

export interface UmpNoteOn {
  readonly kind: "noteOn";
  readonly group: number;         // 0..15
  readonly channel: number;       // 0..15
  readonly note: number;          // 0..127
  readonly velocity: number;      // 0..65535 (16-bit)
  readonly attributeType: number; // 0..255 (0=none, 1=manufacturer, 2=profile, 3=pitch 7.9)
  readonly attribute: number;     // 0..65535 (must be 0 when attributeType === 0)
}

export interface UmpNoteOff {
  readonly kind: "noteOff";
  readonly group: number;
  readonly channel: number;
  readonly note: number;
  readonly velocity: number;
  readonly attributeType: number;
  readonly attribute: number;
}

export interface UmpPolyPressure {
  readonly kind: "polyPressure";
  readonly group: number;
  readonly channel: number;
  readonly note: number;     // 0..127
  readonly pressure: number; // 0..0xFFFFFFFF (32-bit unsigned)
}

export interface UmpControlChange {
  readonly kind: "controlChange";
  readonly group: number;
  readonly channel: number;
  readonly controller: number; // 0..127
  readonly data: number;       // 0..0xFFFFFFFF (32-bit unsigned)
}

export interface UmpProgramChange {
  readonly kind: "programChange";
  readonly group: number;
  readonly channel: number;
  readonly program: number;  // 0..127
  readonly bankMsb?: number; // 0..127 (if set, bankLsb must also be 0..127)
  readonly bankLsb?: number; // 0..127
}

export interface UmpChannelPressure {
  readonly kind: "channelPressure";
  readonly group: number;
  readonly channel: number;
  readonly data: number; // 0..0xFFFFFFFF (32-bit unsigned)
}

export interface UmpPitchBend {
  readonly kind: "pitchBend";
  readonly group: number;
  readonly channel: number;
  readonly value: number; // 0..0xFFFFFFFF (32-bit unsigned, center 0x80000000)
}

export type UmpMessage =
  | UmpNoteOn
  | UmpNoteOff
  | UmpPolyPressure
  | UmpControlChange
  | UmpProgramChange
  | UmpChannelPressure
  | UmpPitchBend;

// ---------------------------------------------------------------------------
// MIDI 1.0 Channel Voice in UMP (MT = 0x2, single 32-bit word)
// ---------------------------------------------------------------------------

export interface UmpMidi1NoteOn {
  readonly kind: "midi1NoteOn";
  readonly group: number;
  readonly channel: number;
  readonly note: number;     // 0..127
  readonly velocity: number; // 0..127
}

export interface UmpMidi1NoteOff {
  readonly kind: "midi1NoteOff";
  readonly group: number;
  readonly channel: number;
  readonly note: number;     // 0..127
  readonly velocity: number; // 0..127
}

export interface UmpMidi1PolyPressure {
  readonly kind: "midi1PolyPressure";
  readonly group: number;
  readonly channel: number;
  readonly note: number;     // 0..127
  readonly pressure: number; // 0..127
}

export interface UmpMidi1ControlChange {
  readonly kind: "midi1ControlChange";
  readonly group: number;
  readonly channel: number;
  readonly controller: number; // 0..127
  readonly value: number;      // 0..127
}

export interface UmpMidi1ProgramChange {
  readonly kind: "midi1ProgramChange";
  readonly group: number;
  readonly channel: number;
  readonly program: number; // 0..127
}

export interface UmpMidi1ChannelPressure {
  readonly kind: "midi1ChannelPressure";
  readonly group: number;
  readonly channel: number;
  readonly data: number; // 0..127
}

export interface UmpMidi1PitchBend {
  readonly kind: "midi1PitchBend";
  readonly group: number;
  readonly channel: number;
  readonly value: number; // 0..16383 (14-bit unsigned, center 8192 = 0x2000)
}

export type UmpMidi1Message =
  | UmpMidi1NoteOn
  | UmpMidi1NoteOff
  | UmpMidi1PolyPressure
  | UmpMidi1ControlChange
  | UmpMidi1ProgramChange
  | UmpMidi1ChannelPressure
  | UmpMidi1PitchBend;

// ---------------------------------------------------------------------------
// Limits
// ---------------------------------------------------------------------------

export const UMP_LIMITS = Object.freeze({
  maxPackets: 65_536,
  maxWords: 262_144,
  maxNote: 127,
  maxVelocity16: 0xffff,
  maxVelocity7: 127,
  maxChannel: 15,
  maxGroup: 15,
  maxController: 127,
  maxData32: 0xffffffff,
  maxData16: 0xffff,
  maxData14: 0x3fff,
  maxData7: 127,
});

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

function validateGroup(v: number): void {
  if (!isInt(v) || v < 0 || v > 15) bad("INVALID_UMP", `group must be integer 0-15, got ${String(v)}`);
}
function validateChannel(v: number): void {
  if (!isInt(v) || v < 0 || v > 15) bad("INVALID_UMP", `channel must be integer 0-15, got ${String(v)}`);
}
function validateData7(v: number, label: string): void {
  if (!isInt(v) || v < 0 || v > 127) bad("INVALID_UMP", `${label} must be integer 0-127, got ${String(v)}`);
}
function validateData14(v: number, label: string): void {
  if (!isInt(v) || v < 0 || v > 0x3fff) bad("INVALID_UMP", `${label} must be integer 0-16383, got ${String(v)}`);
}
function validateData16(v: number, label: string): void {
  if (!isInt(v) || v < 0 || v > 0xffff) bad("INVALID_UMP", `${label} must be integer 0-65535, got ${String(v)}`);
}
function validateData32(v: number, label: string): void {
  if (!isInt(v) || v < 0 || v > 0xffffffff) bad("INVALID_UMP", `${label} must be integer 0-0xFFFFFFFF, got ${String(v)}`);
}
function validateU32Word(w: unknown, index: number): number {
  if (!isInt(w) || w < 0 || w > 0xffffffff) {
    return bad("MALFORMED_UMP", `UMP word at offset ${index} must be unsigned 32-bit integer 0..0xFFFFFFFF`);
  }
  return w >>> 0;
}

function makeHeader16(mt: UmpMessageType, group: number, status: number, channel: number, low16: number): number {
  return ((((mt & 0xf) << 28) | ((group & 0xf) << 24) | ((status & 0xf) << 20) | ((channel & 0xf) << 16) | (low16 & 0xffff)) >>> 0);
}

// ---------------------------------------------------------------------------
// Encoder
// ---------------------------------------------------------------------------

/**
 * Encode a single UMP Channel Voice message to unsigned 32-bit UMP words.
 * - MIDI 2.0 Channel Voice (`MT = 0x4`) always returns exactly 2 words (64 bits).
 * - MIDI 1.0 Channel Voice (`MT = 0x2`) always returns exactly 1 word (32 bits).
 */
export function encodeUmp(msg: UmpMessage | UmpMidi1Message): readonly number[] {
  if (!msg || typeof msg !== "object") bad("INVALID_UMP", "message must be an object");

  switch (msg.kind) {
    case "noteOn":
    case "noteOff": {
      validateGroup(msg.group);
      validateChannel(msg.channel);
      validateData7(msg.note, "note");
      validateData16(msg.velocity, "velocity");
      const attrType = msg.attributeType;
      const attr = msg.attribute ?? 0;
      if (!isInt(attrType) || attrType < 0 || attrType > 255) {
        bad("INVALID_UMP", `attributeType must be integer 0-255, got ${String(attrType)}`);
      }
      validateData16(attr, "attribute");
      if (attrType === 0 && attr !== 0) {
        bad("INVALID_UMP", "attribute data must be 0 when attributeType is 0");
      }
      const status = msg.kind === "noteOn" ? 0x9 : 0x8;
      const w0 = makeHeader16(0x4, msg.group, status, msg.channel, ((msg.note & 0x7f) << 8) | (attrType & 0xff));
      const w1 = ((((msg.velocity & 0xffff) << 16) | (attr & 0xffff)) >>> 0);
      return [w0, w1];
    }
    case "polyPressure": {
      validateGroup(msg.group);
      validateChannel(msg.channel);
      validateData7(msg.note, "note");
      validateData32(msg.pressure, "pressure");
      const w0 = makeHeader16(0x4, msg.group, 0xa, msg.channel, (msg.note & 0x7f) << 8);
      return [w0, msg.pressure >>> 0];
    }
    case "controlChange": {
      validateGroup(msg.group);
      validateChannel(msg.channel);
      validateData7(msg.controller, "controller");
      validateData32(msg.data, "data");
      const w0 = makeHeader16(0x4, msg.group, 0xb, msg.channel, (msg.controller & 0x7f) << 8);
      return [w0, msg.data >>> 0];
    }
    case "programChange": {
      validateGroup(msg.group);
      validateChannel(msg.channel);
      validateData7(msg.program, "program");
      const hasMsb = msg.bankMsb !== undefined;
      const hasLsb = msg.bankLsb !== undefined;
      if (hasMsb !== hasLsb) {
        bad("INVALID_UMP", "programChange bank selection requires both bankMsb and bankLsb");
      }
      let bankBits = 0;
      let optionFlags = 0;
      if (hasMsb && hasLsb) {
        validateData7(msg.bankMsb!, "bankMsb");
        validateData7(msg.bankLsb!, "bankLsb");
        optionFlags = 0x01;
        bankBits = ((msg.bankMsb! & 0x7f) << 8) | (msg.bankLsb! & 0x7f);
      }
      const w0 = makeHeader16(0x4, msg.group, 0xc, msg.channel, optionFlags);
      const w1 = ((((msg.program & 0x7f) << 24) | bankBits) >>> 0);
      return [w0, w1];
    }
    case "channelPressure": {
      validateGroup(msg.group);
      validateChannel(msg.channel);
      validateData32(msg.data, "data");
      const w0 = makeHeader16(0x4, msg.group, 0xd, msg.channel, 0);
      return [w0, msg.data >>> 0];
    }
    case "pitchBend": {
      validateGroup(msg.group);
      validateChannel(msg.channel);
      validateData32(msg.value, "value");
      const w0 = makeHeader16(0x4, msg.group, 0xe, msg.channel, 0);
      return [w0, msg.value >>> 0];
    }
    case "midi1NoteOn":
    case "midi1NoteOff": {
      validateGroup(msg.group);
      validateChannel(msg.channel);
      validateData7(msg.note, "note");
      validateData7(msg.velocity, "midi1 velocity");
      const status = msg.kind === "midi1NoteOn" ? 0x9 : 0x8;
      return [makeHeader16(0x2, msg.group, status, msg.channel, ((msg.note & 0x7f) << 8) | (msg.velocity & 0x7f))];
    }
    case "midi1PolyPressure": {
      validateGroup(msg.group);
      validateChannel(msg.channel);
      validateData7(msg.note, "note");
      validateData7(msg.pressure, "midi1 pressure");
      return [makeHeader16(0x2, msg.group, 0xa, msg.channel, ((msg.note & 0x7f) << 8) | (msg.pressure & 0x7f))];
    }
    case "midi1ControlChange": {
      validateGroup(msg.group);
      validateChannel(msg.channel);
      validateData7(msg.controller, "controller");
      validateData7(msg.value, "midi1 control value");
      return [makeHeader16(0x2, msg.group, 0xb, msg.channel, ((msg.controller & 0x7f) << 8) | (msg.value & 0x7f))];
    }
    case "midi1ProgramChange": {
      validateGroup(msg.group);
      validateChannel(msg.channel);
      validateData7(msg.program, "program");
      return [makeHeader16(0x2, msg.group, 0xc, msg.channel, (msg.program & 0x7f) << 8)];
    }
    case "midi1ChannelPressure": {
      validateGroup(msg.group);
      validateChannel(msg.channel);
      validateData7(msg.data, "midi1 channel pressure");
      return [makeHeader16(0x2, msg.group, 0xd, msg.channel, (msg.data & 0x7f) << 8)];
    }
    case "midi1PitchBend": {
      validateGroup(msg.group);
      validateChannel(msg.channel);
      validateData14(msg.value, "midi1 pitchBend");
      const lsb = msg.value & 0x7f;
      const msb = (msg.value >>> 7) & 0x7f;
      return [makeHeader16(0x2, msg.group, 0xe, msg.channel, (lsb << 8) | msb)];
    }
    default: {
      const _exhaustive: never = msg;
      return bad("UNSUPPORTED_UMP", `unknown message kind '${String((_exhaustive as { kind?: string }).kind)}'`);
    }
  }
}

/** Encode multiple UMP messages into a flat unsigned 32-bit word array. */
export function encodeUmpStream(messages: readonly (UmpMessage | UmpMidi1Message)[]): readonly number[] {
  if (!Array.isArray(messages) || messages.length > UMP_LIMITS.maxPackets) {
    bad("INVALID_UMP", `messages must be an array of at most ${UMP_LIMITS.maxPackets}`);
  }
  const words: number[] = [];
  for (const msg of messages) {
    for (const w of encodeUmp(msg)) words.push(w);
    if (words.length > UMP_LIMITS.maxWords) bad("UMP_LIMIT", `stream exceeds ${UMP_LIMITS.maxWords} words`);
  }
  return words;
}

// ---------------------------------------------------------------------------
// Decoder
// ---------------------------------------------------------------------------

/** Decode one UMP message from `words` at `offset`. Returns `null` cleanly at `offset === words.length`. */
export function decodeUmpAt(
  words: readonly number[],
  offset: number
): { readonly msg: UmpMessage | UmpMidi1Message; readonly wordsUsed: number } | null {
  if (!isInt(offset) || offset < 0) bad("INVALID_UMP", "offset must be non-negative integer");
  if (offset >= words.length) return null;

  const w0 = validateU32Word(words[offset], offset);
  const mt = (w0 >>> 28) & 0xf;
  const group = (w0 >>> 24) & 0xf;
  const status = (w0 >>> 20) & 0xf;
  const channel = (w0 >>> 16) & 0xf;

  // MT = 0x4: MIDI 2.0 Channel Voice (64-bit = 2 words)
  if (mt === 0x4) {
    if (offset + 1 >= words.length) {
      bad("MALFORMED_UMP", `truncated MIDI 2.0 Channel Voice packet (MT=0x4 status=0x${status.toString(16)} requires 2 words)`);
    }
    const w1 = validateU32Word(words[offset + 1], offset + 1);

    switch (status) {
      case 0x8:
      case 0x9: {
        if ((w0 & 0x8000) !== 0) bad("MALFORMED_UMP", "MIDI 2.0 Note On/Off reserved bit 15 must be 0");
        const note = (w0 >>> 8) & 0x7f;
        const attributeType = w0 & 0xff;
        const velocity = (w1 >>> 16) & 0xffff;
        const attribute = w1 & 0xffff;
        if (attributeType === 0 && attribute !== 0) {
          bad("MALFORMED_UMP", "MIDI 2.0 Note On/Off attribute data must be 0 when attributeType is 0");
        }
        return {
          msg: {
            kind: status === 0x9 ? "noteOn" : "noteOff",
            group,
            channel,
            note,
            velocity,
            attributeType,
            attribute,
          },
          wordsUsed: 2,
        };
      }
      case 0xa: {
        if ((w0 & 0x80ff) !== 0) bad("MALFORMED_UMP", "MIDI 2.0 Poly Pressure reserved bits must be 0");
        const note = (w0 >>> 8) & 0x7f;
        return {
          msg: { kind: "polyPressure", group, channel, note, pressure: w1 >>> 0 },
          wordsUsed: 2,
        };
      }
      case 0xb: {
        if ((w0 & 0x80ff) !== 0) bad("MALFORMED_UMP", "MIDI 2.0 Control Change reserved bits must be 0");
        const controller = (w0 >>> 8) & 0x7f;
        return {
          msg: { kind: "controlChange", group, channel, controller, data: w1 >>> 0 },
          wordsUsed: 2,
        };
      }
      case 0xc: {
        if ((w0 & 0xfffe) !== 0) bad("MALFORMED_UMP", "MIDI 2.0 Program Change reserved header bits must be 0");
        if ((w1 & 0x80ff8080) !== 0) bad("MALFORMED_UMP", "MIDI 2.0 Program Change reserved payload bits must be 0");
        const bankValid = (w0 & 0x01) === 1;
        const program = (w1 >>> 24) & 0x7f;
        const bankMsb = (w1 >>> 8) & 0x7f;
        const bankLsb = w1 & 0x7f;
        if (!bankValid && (bankMsb !== 0 || bankLsb !== 0)) {
          bad("MALFORMED_UMP", "MIDI 2.0 Program Change bank bytes must be 0 when bankValid is 0");
        }
        return {
          msg: bankValid
            ? { kind: "programChange", group, channel, program, bankMsb, bankLsb }
            : { kind: "programChange", group, channel, program },
          wordsUsed: 2,
        };
      }
      case 0xd: {
        if ((w0 & 0xffff) !== 0) bad("MALFORMED_UMP", "MIDI 2.0 Channel Pressure reserved bits must be 0");
        return {
          msg: { kind: "channelPressure", group, channel, data: w1 >>> 0 },
          wordsUsed: 2,
        };
      }
      case 0xe: {
        if ((w0 & 0xffff) !== 0) bad("MALFORMED_UMP", "MIDI 2.0 Pitch Bend reserved bits must be 0");
        return {
          msg: { kind: "pitchBend", group, channel, value: w1 >>> 0 },
          wordsUsed: 2,
        };
      }
      default:
        return bad("UNSUPPORTED_UMP", `unsupported MIDI 2.0 Channel Voice status 0x${status.toString(16)}`);
    }
  }

  // MT = 0x2: MIDI 1.0 Channel Voice (32-bit = 1 word)
  if (mt === 0x2) {
    if ((w0 & 0x8080) !== 0) {
      bad("MALFORMED_UMP", "MIDI 1.0 Channel Voice data bytes must have MSB 0 (7-bit values)");
    }
    const byte1 = (w0 >>> 8) & 0x7f;
    const byte2 = w0 & 0x7f;
    switch (status) {
      case 0x8:
      case 0x9:
        return {
          msg: {
            kind: status === 0x9 ? "midi1NoteOn" : "midi1NoteOff",
            group,
            channel,
            note: byte1,
            velocity: byte2,
          },
          wordsUsed: 1,
        };
      case 0xa:
        return {
          msg: { kind: "midi1PolyPressure", group, channel, note: byte1, pressure: byte2 },
          wordsUsed: 1,
        };
      case 0xb:
        return {
          msg: { kind: "midi1ControlChange", group, channel, controller: byte1, value: byte2 },
          wordsUsed: 1,
        };
      case 0xc:
        if (byte2 !== 0) bad("MALFORMED_UMP", "MIDI 1.0 Program Change padding byte must be 0");
        return {
          msg: { kind: "midi1ProgramChange", group, channel, program: byte1 },
          wordsUsed: 1,
        };
      case 0xd:
        if (byte2 !== 0) bad("MALFORMED_UMP", "MIDI 1.0 Channel Pressure padding byte must be 0");
        return {
          msg: { kind: "midi1ChannelPressure", group, channel, data: byte1 },
          wordsUsed: 1,
        };
      case 0xe:
        return {
          msg: { kind: "midi1PitchBend", group, channel, value: ((byte2 << 7) | byte1) },
          wordsUsed: 1,
        };
      default:
        return bad("UNSUPPORTED_UMP", `unsupported MIDI 1.0 Channel Voice status 0x${status.toString(16)}`);
    }
  }

  return bad("UNSUPPORTED_UMP", `unsupported UMP message type 0x${mt.toString(16)}`);
}

/** Decode a flat unsigned 32-bit word array into UMP messages. */
export function decodeUmpStream(words: readonly number[]): readonly (UmpMessage | UmpMidi1Message)[] {
  if (!Array.isArray(words)) bad("INVALID_UMP", "words must be an array");
  if (words.length > UMP_LIMITS.maxWords) bad("UMP_LIMIT", `stream exceeds ${UMP_LIMITS.maxWords} words`);
  const msgs: (UmpMessage | UmpMidi1Message)[] = [];
  let offset = 0;
  while (offset < words.length) {
    const result = decodeUmpAt(words, offset);
    if (!result) break;
    msgs.push(result.msg);
    offset += result.wordsUsed;
  }
  return msgs;
}

// ---------------------------------------------------------------------------
// MIDI 2.0 (MT=0x4) → MIDI 1.0 in UMP (MT=0x2) conversion with loss reporting
// ---------------------------------------------------------------------------

export interface Midi10ConversionLoss {
  readonly kind: "velocity" | "pitch" | "attribute" | "controller32" | "pressure" | "pitchBend32" | "bankSelect";
  readonly description: string;
  readonly originalValue: number;
  readonly convertedValue: number;
}

export interface Midi10ConversionResult {
  readonly messages: readonly UmpMidi1Message[];
  readonly losses: readonly Midi10ConversionLoss[];
  readonly notes: readonly string[];
}

/**
 * Convert MIDI 2.0 Channel Voice messages (`MT=0x4`) to standard 1-word MIDI 1.0
 * Channel Voice UMP equivalents (`MT=0x2`), reporting every precision or attribute loss.
 */
export function convertToMidi10(messages: readonly UmpMessage[]): Midi10ConversionResult {
  const out: UmpMidi1Message[] = [];
  const losses: Midi10ConversionLoss[] = [];
  for (const msg of messages) {
    switch (msg.kind) {
      case "noteOn": {
        // M2-104-UM MIDI 2.0 -> MIDI 1.0 Note On velocity downscale: top 7 bits,
        // clamping non-zero 16-bit velocities >= 1 to at least 1 so Note On does not become silent vel=0.
        let vel7 = (msg.velocity >>> 9) & 0x7f;
        if (msg.velocity > 0 && vel7 === 0) vel7 = 1;
        out.push({ kind: "midi1NoteOn", group: msg.group, channel: msg.channel, note: msg.note, velocity: vel7 });
        if ((vel7 << 9) !== msg.velocity) {
          losses.push({ kind: "velocity", description: "16-bit velocity quantized to 7-bit", originalValue: msg.velocity, convertedValue: vel7 });
        }
        if (msg.attributeType !== 0) {
          losses.push({ kind: "attribute", description: `per-note attribute type ${msg.attributeType} lost in MIDI 1.0`, originalValue: msg.attribute, convertedValue: 0 });
        }
        break;
      }
      case "noteOff": {
        const vel7 = (msg.velocity >>> 9) & 0x7f;
        out.push({ kind: "midi1NoteOff", group: msg.group, channel: msg.channel, note: msg.note, velocity: vel7 });
        if ((vel7 << 9) !== msg.velocity) {
          losses.push({ kind: "velocity", description: "16-bit release velocity quantized to 7-bit", originalValue: msg.velocity, convertedValue: vel7 });
        }
        if (msg.attributeType !== 0) {
          losses.push({ kind: "attribute", description: `per-note attribute type ${msg.attributeType} lost in MIDI 1.0`, originalValue: msg.attribute, convertedValue: 0 });
        }
        break;
      }
      case "polyPressure": {
        const press7 = (msg.pressure >>> 25) & 0x7f;
        out.push({ kind: "midi1PolyPressure", group: msg.group, channel: msg.channel, note: msg.note, pressure: press7 });
        if (((press7 << 25) >>> 0) !== (msg.pressure >>> 0)) {
          losses.push({ kind: "pressure", description: "32-bit poly pressure quantized to 7-bit", originalValue: msg.pressure >>> 0, convertedValue: press7 });
        }
        break;
      }
      case "controlChange": {
        const val7 = (msg.data >>> 25) & 0x7f;
        out.push({ kind: "midi1ControlChange", group: msg.group, channel: msg.channel, controller: msg.controller, value: val7 });
        if (((val7 << 25) >>> 0) !== (msg.data >>> 0)) {
          losses.push({ kind: "controller32", description: "32-bit CC data quantized to 7-bit", originalValue: msg.data >>> 0, convertedValue: val7 });
        }
        break;
      }
      case "programChange": {
        if (msg.bankMsb !== undefined && msg.bankLsb !== undefined) {
          out.push({ kind: "midi1ControlChange", group: msg.group, channel: msg.channel, controller: 0, value: msg.bankMsb });
          out.push({ kind: "midi1ControlChange", group: msg.group, channel: msg.channel, controller: 32, value: msg.bankLsb });
        }
        out.push({ kind: "midi1ProgramChange", group: msg.group, channel: msg.channel, program: msg.program });
        break;
      }
      case "channelPressure": {
        const press7 = (msg.data >>> 25) & 0x7f;
        out.push({ kind: "midi1ChannelPressure", group: msg.group, channel: msg.channel, data: press7 });
        if (((press7 << 25) >>> 0) !== (msg.data >>> 0)) {
          losses.push({ kind: "pressure", description: "32-bit channel pressure quantized to 7-bit", originalValue: msg.data >>> 0, convertedValue: press7 });
        }
        break;
      }
      case "pitchBend": {
        const val14 = (msg.value >>> 18) & 0x3fff;
        out.push({ kind: "midi1PitchBend", group: msg.group, channel: msg.channel, value: val14 });
        if (((val14 << 18) >>> 0) !== (msg.value >>> 0)) {
          losses.push({ kind: "pitchBend32", description: "32-bit pitch bend quantized to 14-bit", originalValue: msg.value >>> 0, convertedValue: val14 });
        }
        break;
      }
    }
  }
  return {
    messages: out,
    losses,
    notes:
      losses.length === 0
        ? ["all MIDI 2.0 data fits MIDI 1.0 without loss"]
        : losses.map((l) => `${l.kind}: ${l.description} (${l.originalValue} → ${l.convertedValue})`),
  };
}
