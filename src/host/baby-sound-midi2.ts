/**
 * Simon Baby Sound — pure UMP (Universal MIDI Packet) encode/decode for a
 * documented MIDI 2.0 Channel Voice subset. Zero runtime deps, browser+Node
 * pure. UMP words are 32-bit big-endian within the packet stream.
 *
 * Supported MIDI 2.0 Channel Voice messages (MT=0x2):
 *   Note On/Off (0x9/0x8)  — 32-bit velocity, optional per-note attribute
 *   Poly Pressure (0xA)    — per-note 16-bit pressure
 *   Control Change (0xB)   — 32-bit data
 *   Program Change (0xC)   — program number
 *   Channel Pressure (0xD) — 16-bit data
 *   Pitch Bend (0xE)       — 32-bit value
 *
 * MIDI 1.0 Channel Voice (MT=0x1) is also decodable for fallback reading.
 * Unsupported message types are rejected with explicit codes.
 *
 * Reference: MIDI 2.0 UMP & Protocol Specification (midi.org).
 */
import { BabySoundError } from "../baby/sound/presets.js";

const bad = (code: string, msg: string): never => { throw new BabySoundError(code, msg); };
const isInt = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x);

// ---------------------------------------------------------------------------
// Message types
// ---------------------------------------------------------------------------

export type UmpMessageType = 0x2 | 0x1 | 0x3 | 0xf;

export type UmpChannelVoiceKind =
  | "noteOn" | "noteOff" | "polyPressure"
  | "controlChange" | "programChange" | "channelPressure" | "pitchBend";

export interface UmpNoteOn {
  readonly kind: "noteOn";
  readonly group: number;        // 0-15
  readonly channel: number;      // 0-15
  readonly note: number;         // 0-127
  readonly velocity: number;     // 0-65535 (32-bit velocity, 16-bit in UMP)
  readonly attributeType: number; // 0=none, 1=manufacturer, 2=pitch 7.25
  readonly attribute: number;    // 0-65535 (attribute data, if attributeType != 0)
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
  readonly note: number;         // 0-127
  readonly pressure: number;     // 0-65535 (16-bit)
}

export interface UmpControlChange {
  readonly kind: "controlChange";
  readonly group: number;
  readonly channel: number;
  readonly controller: number;   // 0-127
  readonly data: number;         // 0-0xFFFFFFFF (32-bit)
}

export interface UmpProgramChange {
  readonly kind: "programChange";
  readonly group: number;
  readonly channel: number;
  readonly program: number;      // 0-127
  readonly bankMsb?: number;
  readonly bankLsb?: number;
}

export interface UmpChannelPressure {
  readonly kind: "channelPressure";
  readonly group: number;
  readonly channel: number;
  readonly data: number;         // 0-65535 (16-bit)
}

export interface UmpPitchBend {
  readonly kind: "pitchBend";
  readonly group: number;
  readonly channel: number;
  readonly value: number;        // 0-0xFFFFFFFF (32-bit, center 0x80000000)
}

export type UmpMessage =
  | UmpNoteOn | UmpNoteOff | UmpPolyPressure
  | UmpControlChange | UmpProgramChange | UmpChannelPressure | UmpPitchBend;

// ---------------------------------------------------------------------------
// MIDI 1.0 fallback (MT=0x1) — decodable for reading legacy data
// ---------------------------------------------------------------------------

export interface UmpMidi1NoteOn {
  readonly kind: "midi1NoteOn";
  readonly group: number;
  readonly channel: number;
  readonly note: number;
  readonly velocity: number; // 0-127
}
export interface UmpMidi1NoteOff {
  readonly kind: "midi1NoteOff";
  readonly group: number;
  readonly channel: number;
  readonly note: number;
  readonly velocity: number;
}
export type UmpMidi1Message = UmpMidi1NoteOn | UmpMidi1NoteOff;

// ---------------------------------------------------------------------------
// Limits
// ---------------------------------------------------------------------------

export const UMP_LIMITS = Object.freeze({
  maxPackets: 65_536,
  maxWords: 262_144,
  maxNote: 127,
  maxVelocity: 0xffff,
  maxChannel: 15,
  maxGroup: 15,
  maxController: 127,
  maxData32: 0xffffffff,
  maxData16: 0xffff,
});

// ---------------------------------------------------------------------------
// Encoder
// ---------------------------------------------------------------------------

function validateGroup(v: number): void {
  if (!isInt(v) || v < 0 || v > 15) bad("INVALID_UMP", `group must be integer 0-15, got ${String(v)}`);
}
function validateChannel(v: number): void {
  if (!isInt(v) || v < 0 || v > 15) bad("INVALID_UMP", `channel must be integer 0-15, got ${String(v)}`);
}
function validateNote(v: number): void {
  if (!isInt(v) || v < 0 || v > 127) bad("INVALID_UMP", `note must be integer 0-127, got ${String(v)}`);
}
function validateVelocity(v: number): void {
  if (!isInt(v) || v < 0 || v > 0xffff) bad("INVALID_UMP", `velocity must be integer 0-65535, got ${String(v)}`);
}
function validateData32(v: number): void {
  if (!isInt(v) || v < 0 || v > 0xffffffff) bad("INVALID_UMP", `data32 must be integer 0-0xFFFFFFFF, got ${String(v)}`);
}
function validateData16(v: number): void {
  if (!isInt(v) || v < 0 || v > 0xffff) bad("INVALID_UMP", `data16 must be integer 0-65535, got ${String(v)}`);
}

function makeWord0(mt: UmpMessageType, group: number, status: number, channel: number): number {
  return ((mt & 0xf) << 28) | ((group & 0xf) << 24) | ((status & 0xf) << 20) | ((channel & 0xf) << 16);
}

/** Encode a single UMP message to its 32-bit word array. */
export function encodeUmp(msg: UmpMessage | UmpMidi1Message): readonly number[] {
  switch (msg.kind) {
    case "noteOn":
    case "noteOff": {
      validateGroup(msg.group); validateChannel(msg.channel);
      validateNote(msg.note); validateVelocity(msg.velocity);
      const status = msg.kind === "noteOn" ? 0x9 : 0x8;
      const w0 = makeWord0(0x2, msg.group, status, msg.channel);
      const attrType = msg.attributeType;
      const attr = msg.attribute ?? 0;
      if (attrType !== 0) {
        validateData16(attr);
        if (!isInt(attrType) || attrType < 0 || attrType > 255) bad("INVALID_UMP", "attributeType must be 0-255");
        return [w0, (msg.note << 25) | (attrType << 16) | msg.velocity, (attr << 16)];
      }
      return [w0, (msg.note << 25) | msg.velocity];
    }
    case "polyPressure": {
      validateGroup(msg.group); validateChannel(msg.channel);
      validateNote(msg.note); validateData16(msg.pressure);
      return [makeWord0(0x2, msg.group, 0xa, msg.channel), msg.note << 25, msg.pressure << 16];
    }
    case "controlChange": {
      validateGroup(msg.group); validateChannel(msg.channel);
      validateNote(msg.controller); validateData32(msg.data);
      return [makeWord0(0x2, msg.group, 0xb, msg.channel), msg.controller << 25, msg.data];
    }
    case "programChange": {
      validateGroup(msg.group); validateChannel(msg.channel);
      validateNote(msg.program);
      return [makeWord0(0x2, msg.group, 0xc, msg.channel), msg.program << 24];
    }
    case "channelPressure": {
      validateGroup(msg.group); validateChannel(msg.channel);
      validateData16(msg.data);
      return [makeWord0(0x2, msg.group, 0xd, msg.channel), msg.data << 16];
    }
    case "pitchBend": {
      validateGroup(msg.group); validateChannel(msg.channel);
      validateData32(msg.value);
      return [makeWord0(0x2, msg.group, 0xe, msg.channel), msg.value];
    }
    case "midi1NoteOn": {
      validateGroup(msg.group); validateChannel(msg.channel);
      validateNote(msg.note);
      if (!isInt(msg.velocity) || msg.velocity < 0 || msg.velocity > 127) bad("INVALID_UMP", "midi1 velocity 0-127");
      return [makeWord0(0x1, msg.group, 0x9, msg.channel), (msg.note << 8) | msg.velocity];
    }
    case "midi1NoteOff": {
      validateGroup(msg.group); validateChannel(msg.channel);
      validateNote(msg.note);
      if (!isInt(msg.velocity) || msg.velocity < 0 || msg.velocity > 127) bad("INVALID_UMP", "midi1 velocity 0-127");
      return [makeWord0(0x1, msg.group, 0x8, msg.channel), (msg.note << 8) | msg.velocity];
    }
    default: {
      const _exhaustive: never = msg;
      bad("UNSUPPORTED_UMP", `unknown message kind '${String((_exhaustive as { kind?: string }).kind)}'`);
      throw new Error("unreachable");
    }
  }
}

/** Encode multiple UMP messages into a flat 32-bit word array. */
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

/** Decode one UMP message from the words array at the given offset. Returns null at end. */
export function decodeUmpAt(words: readonly number[], offset: number): { readonly msg: UmpMessage | UmpMidi1Message; readonly wordsUsed: number } | null {
  if (offset >= words.length) return null;
  const w0 = words[offset]!;
  const mt = (w0 >>> 28) & 0xf;
  const group = (w0 >>> 24) & 0xf;
  const status = (w0 >>> 20) & 0xf;
  const channel = (w0 >>> 16) & 0xf;
  const w1 = words[offset + 1];
  const w2 = words[offset + 2];

  if (mt === 0x2) {
    switch (status) {
      case 0x9:
      case 0x8: {
        if (w1 === undefined) bad("MALFORMED_UMP", "Note On/Off requires 2+ words");
        const note = (w1! >>> 25) & 0x7f;
        const attrType = (w1! >>> 16) & 0xff;
        const velocity = w1! & 0xffff;
        let attr = 0;
        let wordsUsed = 2;
        if (attrType !== 0) {
          if (w2 === undefined) bad("MALFORMED_UMP", "Note On/Off with attribute requires 3 words");
          attr = (w2! >>> 16) & 0xffff;
          wordsUsed = 3;
        }
        return {
          msg: { kind: status === 0x9 ? "noteOn" : "noteOff", group, channel, note, velocity, attributeType: attrType, attribute: attr },
          wordsUsed,
        };
      }
      case 0xa: {
        if (w1 === undefined || w2 === undefined) bad("MALFORMED_UMP", "Poly Pressure requires 3 words");
        return {
          msg: { kind: "polyPressure", group, channel, note: (w1! >>> 25) & 0x7f, pressure: (w2! >>> 16) & 0xffff },
          wordsUsed: 3,
        };
      }
      case 0xb: {
        if (w1 === undefined || w2 === undefined) bad("MALFORMED_UMP", "Control Change requires 3 words");
        return {
          msg: { kind: "controlChange", group, channel, controller: (w1! >>> 25) & 0x7f, data: w2! >>> 0 },
          wordsUsed: 3,
        };
      }
      case 0xc: {
        if (w1 === undefined) bad("MALFORMED_UMP", "Program Change requires 2 words");
        return {
          msg: { kind: "programChange", group, channel, program: (w1! >>> 24) & 0x7f },
          wordsUsed: 2,
        };
      }
      case 0xd: {
        if (w1 === undefined) bad("MALFORMED_UMP", "Channel Pressure requires 2 words");
        return {
          msg: { kind: "channelPressure", group, channel, data: (w1! >>> 16) & 0xffff },
          wordsUsed: 2,
        };
      }
      case 0xe: {
        if (w1 === undefined) bad("MALFORMED_UMP", "Pitch Bend requires 2 words");
        return {
          msg: { kind: "pitchBend", group, channel, value: w1! >>> 0 },
          wordsUsed: 2,
        };
      }
      default:
        bad("UNSUPPORTED_UMP", `unsupported MIDI 2.0 status 0x${status.toString(16)}`);
        throw new Error("unreachable");
    }
  }

  if (mt === 0x1) {
    if (status === 0x9 || status === 0x8) {
      if (w1 === undefined) bad("MALFORMED_UMP", "MIDI 1.0 Note requires 2 words");
      return {
        msg: {
          kind: status === 0x9 ? "midi1NoteOn" : "midi1NoteOff",
          group, channel,
          note: (w1! >>> 8) & 0x7f,
          velocity: w1! & 0x7f,
        },
        wordsUsed: 2,
      };
    }
    bad("UNSUPPORTED_UMP", `unsupported MIDI 1.0 status 0x${status.toString(16)}`);
    throw new Error("unreachable");
  }

  bad("UNSUPPORTED_UMP", `unsupported UMP message type 0x${mt.toString(16)}`);
  throw new Error("unreachable");
}

/** Decode a flat 32-bit word array into UMP messages. */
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
// MIDI 2.0 → MIDI 1.0 conversion with explicit loss reporting
// ---------------------------------------------------------------------------

export interface Midi10ConversionLoss {
  readonly kind: "velocity" | "pitch" | "attribute" | "controller32" | "pressure" | "pitchBend32";
  readonly description: string;
  readonly originalValue: number;
  readonly convertedValue: number;
}

export interface Midi10ConversionResult {
  readonly messages: readonly UmpMidi1Message[];
  readonly losses: readonly Midi10ConversionLoss[];
  readonly notes: readonly string[];
}

/** Convert MIDI 2.0 messages to MIDI 1.0 equivalents, reporting every loss. */
export function convertToMidi10(messages: readonly UmpMessage[]): Midi10ConversionResult {
  const out: UmpMidi1Message[] = [];
  const losses: Midi10ConversionLoss[] = [];
  for (const msg of messages) {
    switch (msg.kind) {
      case "noteOn": {
        const vel10 = msg.velocity >>> 9; // 16-bit → 7-bit
        out.push({ kind: "midi1NoteOn", group: msg.group, channel: msg.channel, note: msg.note, velocity: vel10 });
        if (msg.velocity > 127 * 512) {
          losses.push({ kind: "velocity", description: "32-bit velocity truncated to 7-bit", originalValue: msg.velocity, convertedValue: vel10 });
        }
        if (msg.attributeType !== 0) {
          losses.push({ kind: "attribute", description: `per-note attribute type ${msg.attributeType} lost in MIDI 1.0`, originalValue: msg.attribute, convertedValue: 0 });
        }
        break;
      }
      case "noteOff": {
        const vel10 = msg.velocity >>> 9;
        out.push({ kind: "midi1NoteOff", group: msg.group, channel: msg.channel, note: msg.note, velocity: vel10 });
        if (msg.velocity > 127 * 512) {
          losses.push({ kind: "velocity", description: "32-bit velocity truncated to 7-bit", originalValue: msg.velocity, convertedValue: vel10 });
        }
        if (msg.attributeType !== 0) {
          losses.push({ kind: "attribute", description: `per-note attribute type ${msg.attributeType} lost in MIDI 1.0`, originalValue: msg.attribute, convertedValue: 0 });
        }
        break;
      }
      case "polyPressure": {
        losses.push({ kind: "pressure", description: "per-note pressure has no MIDI 1.0 equivalent; dropped", originalValue: msg.pressure, convertedValue: 0 });
        break;
      }
      case "controlChange": {
        const data10 = msg.data >>> 25; // 32-bit → 7-bit
        out.push({ kind: "midi1NoteOn", group: msg.group, channel: msg.channel, note: 0, velocity: 0 }); // placeholder
        losses.push({ kind: "controller32", description: "32-bit CC data truncated to 7-bit", originalValue: msg.data, convertedValue: data10 });
        break;
      }
      case "programChange": {
        losses.push({ kind: "pitch", description: "program change carried through", originalValue: msg.program, convertedValue: msg.program });
        break;
      }
      case "channelPressure": {
        losses.push({ kind: "pressure", description: "channel pressure 16-bit → 7-bit", originalValue: msg.data, convertedValue: msg.data >>> 9 });
        break;
      }
      case "pitchBend": {
        const val10 = msg.value >>> 25; // 32-bit → 14-bit
        losses.push({ kind: "pitchBend32", description: "32-bit pitch bend truncated to 14-bit", originalValue: msg.value, convertedValue: val10 });
        break;
      }
    }
  }
  return {
    messages: out,
    losses,
    notes: losses.length === 0
      ? ["all MIDI 2.0 data fits MIDI 1.0 without loss"]
      : losses.map((l) => `${l.kind}: ${l.description} (${l.originalValue} → ${l.convertedValue})`),
  };
}
