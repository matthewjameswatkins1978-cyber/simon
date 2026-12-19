/**
 * Simon Baby Sound — MIDI Clip File (MCF) import/export for the UMP subset.
 * Spec: midi.org/midi-clip-file-specification-smf-midi-2-0
 * Format: RIFF "RMID" container with "MThd" (format 2) + "MTrk" chunks
 * containing UMP messages with variable-length delta times.
 */
import { BabySoundError } from "./presets.js";

const bad = (code: string, msg: string): never => { throw new BabySoundError(code, msg); };
const isInt = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x);

export const MCF_LIMITS = Object.freeze({
  maxBytes: 4 * 1024 * 1024,
  maxEvents: 65_536,
});

// ---------------------------------------------------------------------------
// Variable-length quantity (same as MIDI 1.0 SMF)
// ---------------------------------------------------------------------------

function encodeVlq(value: number): number[] {
  if (!isInt(value) || value < 0) bad("INVALID_MCF", "delta time must be non-negative integer");
  const bytes: number[] = [value & 0x7f];
  let v = value >> 7;
  while (v > 0) {
    bytes.push((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes.reverse();
}

function decodeVlq(data: Uint8Array, offset: number): { value: number; bytesRead: number } {
  let value = 0;
  let bytesRead = 0;
  while (bytesRead < 4 && offset + bytesRead < data.length) {
    const byte = data[offset + bytesRead]!;
    bytesRead++;
    value = (value << 7) | (byte & 0x7f);
    if ((byte & 0x80) === 0) return { value, bytesRead };
  }
  bad("MALFORMED_MCF", "variable-length quantity exceeds 4 bytes");
  throw new Error("unreachable");
}

// ---------------------------------------------------------------------------
// MCF event (delta time + UMP words)
// ---------------------------------------------------------------------------

export interface McfEvent {
  /** Delta time in ticks from previous event. */
  readonly deltaTicks: number;
  /** UMP 32-bit words. */
  readonly words: readonly number[];
}

// ---------------------------------------------------------------------------
// Encoder
// ---------------------------------------------------------------------------

/** Encode UMP messages into a MIDI Clip File byte array (RIFF "RMID"). */
export function encodeMcf(events: readonly McfEvent[], format: 0 | 2 = 2): Uint8Array {
  if (!Array.isArray(events) || events.length > MCF_LIMITS.maxEvents) {
    bad("INVALID_MCF", `events must be array of at most ${MCF_LIMITS.maxEvents}`);
  }
  if (format !== 0 && format !== 2) bad("INVALID_MCF", "format must be 0 (MIDI 1.0) or 2 (MIDI 2.0)");
  const ppq = 480;

  // Build MTrk chunk data: delta + UMP words for each event, then end-of-track
  const trackBytes: number[] = [];
  for (const ev of events) {
    if (!isInt(ev.deltaTicks) || ev.deltaTicks < 0) bad("INVALID_MCF", "deltaTicks must be non-negative integer");
    if (!Array.isArray(ev.words) || ev.words.length === 0 || ev.words.length > 4) {
      bad("INVALID_MCF", "words must be 1-4 32-bit words");
    }
    trackBytes.push(...encodeVlq(ev.deltaTicks));
    for (const w of ev.words) {
      trackBytes.push((w >>> 24) & 0xff, (w >>> 16) & 0xff, (w >>> 8) & 0xff, w & 0xff);
    }
  }
  // End-of-track: delta 0 + status 0xFF 0x2F 0x00
  trackBytes.push(...encodeVlq(0), 0xff, 0x2f, 0x00);

  // Build MThd: format, ntrks=1, ppq
  const headerBytes = [
    (format >> 8) & 0xff, format & 0xff,
    0x00, 0x01, // ntrks = 1
    (ppq >> 8) & 0xff, ppq & 0xff,
  ];

  // Build RIFF "RMID" container
  const totalChunks = 4 + 4 + 6 + 4 + 4 + trackBytes.length; // "MThd" + size + header + "MTrk" + size + data
  const fileSize = 4 + totalChunks; // "RMID" + size + data
  const out = new Uint8Array(4 + 4 + totalChunks);
  const view = new DataView(out.buffer);
  let pos = 0;

  // RIFF header
  out[pos++] = 0x52; out[pos++] = 0x4d; out[pos++] = 0x49; out[pos++] = 0x44; // "RMID"
  view.setUint32(pos, fileSize, true); pos += 4;

  // MThd chunk
  out[pos++] = 0x4d; out[pos++] = 0x54; out[pos++] = 0x68; out[pos++] = 0x64; // "MThd"
  view.setUint32(pos, 6, true); pos += 4;
  for (const b of headerBytes) out[pos++] = b;

  // MTrk chunk
  out[pos++] = 0x4d; out[pos++] = 0x54; out[pos++] = 0x72; out[pos++] = 0x6b; // "MTrk"
  view.setUint32(pos, trackBytes.length, true); pos += 4;
  for (const b of trackBytes) out[pos++] = b;

  return out;
}

// ---------------------------------------------------------------------------
// Decoder
// ---------------------------------------------------------------------------

export interface McfDecodeResult {
  readonly format: number;
  readonly ppq: number;
  readonly events: readonly McfEvent[];
}

/** Decode a MIDI Clip File byte array into UMP events. */
export function decodeMcf(data: Uint8Array): McfDecodeResult {
  if (!(data instanceof Uint8Array) || data.length < 14) bad("INVALID_MCF", "data must be Uint8Array with at least 14 bytes");
  if (data.length > MCF_LIMITS.maxBytes) bad("MCF_LIMIT", `data exceeds ${MCF_LIMITS.maxBytes} bytes`);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);

  // Check RIFF header
  const riff = String.fromCharCode(data[0]!, data[1]!, data[2]!, data[3]!);
  if (riff !== "RMID") bad("MALFORMED_MCF", `expected 'RMID' header, got '${riff}'`);

  let pos = 8; // skip "RMID" + size
  let format = -1;
  let ppq = 480;
  const events: McfEvent[] = [];

  while (pos < data.length - 8) {
    const chunkId = String.fromCharCode(data[pos]!, data[pos + 1]!, data[pos + 2]!, data[pos + 3]!);
    const chunkSize = view.getUint32(pos + 4, true);
    pos += 8;

    if (chunkId === "MThd") {
      if (chunkSize < 6) bad("MALFORMED_MCF", "MThd chunk too short");
      format = view.getUint16(pos, false);
      ppq = view.getUint16(pos + 4, false);
    } else if (chunkId === "MTrk") {
      let trackEnd = pos + chunkSize;
      if (trackEnd > data.length) trackEnd = data.length;
      let p = pos;
      while (p < trackEnd) {
        // Check for end-of-track (0xFF 0x2F 0x00) before parsing UMP
        if (p + 3 <= trackEnd && data[p] === 0xFF && data[p + 1] === 0x2F && data[p + 2] === 0x00) {
          break;
        }
        // Read delta time
        const delta = decodeVlq(data, p);
        p += delta.bytesRead;
        // Check for end-of-track again after delta
        if (p + 3 <= trackEnd && data[p] === 0xFF && data[p + 1] === 0x2F && data[p + 2] === 0x00) {
          break;
        }
        // Read UMP words (based on message type)
        if (p + 4 > trackEnd) break;
        const w0 = view.getUint32(p, false);
        const mt = (w0 >>> 28) & 0xf;
        p += 4;

        // Determine word count from message type
        let extraWords = 0;
        if (mt === 0x2) {
          const status = (w0 >>> 20) & 0xf;
          if (status === 0x9 || status === 0x8) {
            if (p + 4 > trackEnd) break;
            const w1 = view.getUint32(p, false);
            const attrType = (w1 >>> 16) & 0xff;
            extraWords = attrType !== 0 ? 2 : 1;
          } else if (status === 0xa || status === 0xb) {
            extraWords = 2;
          } else {
            extraWords = 1;
          }
        } else {
          extraWords = 1;
        }

        const words: number[] = [w0];
        for (let i = 0; i < extraWords && p + 4 <= trackEnd; i++) {
          words.push(view.getUint32(p, false));
          p += 4;
        }

        events.push({ deltaTicks: delta.value, words });
      }
    }
    pos += chunkSize;
  }

  return { format, ppq, events };
}
