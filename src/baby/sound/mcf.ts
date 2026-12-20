/**
 * QUARANTINED EXPERIMENTAL TRANSPORT — NOT A STANDARD M2-116-U (`SMF2CLIP`) FILE.
 *
 * This module implements an internal, bounded timed-UMP test container (`"SUMP"` magic)
 * for deterministic round-trip testing of timed M2-104-UM UMP packets (`MT=0x2` 1-word
 * and `MT=0x4` 2-word Channel Voice packets) inside Simon's test suite.
 *
 * Standards note (Simon 0.1):
 * - Do NOT export `.mcf` or `.midi2` files from this module or claim external DAW /
 *   M2-116-U `SMF2CLIP` compatibility. Official M2-116-U (`SMF2CLIP` header + Utility
 *   `DCTPQ`/`DC` + Stream `Start of Clip` / `End of Clip`) is deferred beyond Simon 0.1.
 */
import { BabySoundError } from "./presets.js";

export const EXPERIMENTAL_TIMED_UMP_QUARANTINED = true as const;
export const EXPERIMENTAL_TIMED_UMP_MAGIC = "SUMP" as const;

const bad = (code: string, msg: string): never => {
  throw new BabySoundError(code, msg);
};
const isInt = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x);

export const MCF_LIMITS = Object.freeze({
  maxBytes: 4 * 1024 * 1024,
  maxEvents: 65_536,
});

function umpExpectedWordCount(w0: number): number {
  const mt = (w0 >>> 28) & 0xf;
  if (mt === 0x2) return 1;
  if (mt === 0x4) return 2;
  return bad("UNSUPPORTED_UMP", `quarantined timed-UMP container only accepts MT=0x2 (1 word) or MT=0x4 (2 words), got MT=0x${mt.toString(16)}`);
}

function encodeVlq(value: number): number[] {
  if (!isInt(value) || value < 0) bad("INVALID_MCF", "delta time must be non-negative integer");
  const bytes: number[] = [value & 0x7f];
  let v = value >>> 7;
  while (v > 0) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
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
  return bad("MALFORMED_MCF", "variable-length quantity exceeds 4 bytes or truncated");
}

export interface McfEvent {
  readonly deltaTicks: number;
  readonly words: readonly number[];
}

export interface McfDecodeResult {
  readonly experimentalQuarantined: true;
  readonly ppq: number;
  readonly events: readonly McfEvent[];
}

/** Encode timed UMP packets into Simon's quarantined internal `"SUMP"` byte container. */
export function encodeExperimentalTimedUmp(events: readonly McfEvent[], ppq = 480): Uint8Array {
  if (!Array.isArray(events) || events.length > MCF_LIMITS.maxEvents) {
    bad("INVALID_MCF", `events must be array of at most ${MCF_LIMITS.maxEvents}`);
  }
  if (!isInt(ppq) || ppq < 1 || ppq > 9600) bad("INVALID_MCF", "ppq must be integer 1-9600");

  const body: number[] = [];
  for (const ev of events) {
    if (!isInt(ev.deltaTicks) || ev.deltaTicks < 0) bad("INVALID_MCF", "deltaTicks must be non-negative integer");
    if (!Array.isArray(ev.words) || ev.words.length === 0) {
      bad("INVALID_MCF", "words must be non-empty UMP word array");
    }
    for (const w of ev.words) {
      if (!isInt(w) || w < 0 || w > 0xffffffff) bad("INVALID_MCF", "each UMP word must be unsigned 32-bit integer");
    }
    const expected = umpExpectedWordCount(ev.words[0]!);
    if (ev.words.length !== expected) {
      bad("INVALID_MCF", `UMP packet word count mismatch: expected ${expected}, got ${ev.words.length}`);
    }
    body.push(...encodeVlq(ev.deltaTicks));
    for (const w of ev.words) {
      body.push((w >>> 24) & 0xff, (w >>> 16) & 0xff, (w >>> 8) & 0xff, w & 0xff);
    }
  }

  // Header: "SUMP" (4B) + version=1 (2B BE) + ppq (2B BE) + eventCount (4B BE) = 12 bytes
  const totalBytes = 12 + body.length;
  if (totalBytes > MCF_LIMITS.maxBytes) bad("MCF_LIMIT", `encoded container exceeds ${MCF_LIMITS.maxBytes} bytes`);
  const out = new Uint8Array(totalBytes);
  const view = new DataView(out.buffer);
  out[0] = 0x53; out[1] = 0x55; out[2] = 0x4d; out[3] = 0x50; // "SUMP"
  view.setUint16(4, 1, false);
  view.setUint16(6, ppq, false);
  view.setUint32(8, events.length, false);
  out.set(body, 12);
  return out;
}

/** Decode Simon's quarantined internal `"SUMP"` timed-UMP byte container. */
export function decodeExperimentalTimedUmp(data: Uint8Array): McfDecodeResult {
  if (!(data instanceof Uint8Array) || data.length < 12) {
    bad("INVALID_MCF", "data must be Uint8Array with at least 12 bytes");
  }
  if (data.length > MCF_LIMITS.maxBytes) bad("MCF_LIMIT", `data exceeds ${MCF_LIMITS.maxBytes} bytes`);
  const magic = String.fromCharCode(data[0]!, data[1]!, data[2]!, data[3]!);
  if (magic !== EXPERIMENTAL_TIMED_UMP_MAGIC) {
    bad("MALFORMED_MCF", `expected '${EXPERIMENTAL_TIMED_UMP_MAGIC}' header, got '${magic}'`);
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const version = view.getUint16(4, false);
  if (version !== 1) bad("MALFORMED_MCF", `unsupported SUMP version ${version}`);
  const ppq = view.getUint16(6, false);
  const expectedEvents = view.getUint32(8, false);
  if (expectedEvents > MCF_LIMITS.maxEvents) bad("MCF_LIMIT", `event count exceeds ${MCF_LIMITS.maxEvents}`);

  const events: McfEvent[] = [];
  let p = 12;
  for (let idx = 0; idx < expectedEvents; idx++) {
    if (p >= data.length) bad("MALFORMED_MCF", "truncated SUMP event stream");
    const delta = decodeVlq(data, p);
    p += delta.bytesRead;
    if (p + 4 > data.length) bad("MALFORMED_MCF", "truncated UMP header word");
    const w0 = view.getUint32(p, false);
    const wordCount = umpExpectedWordCount(w0);
    if (p + wordCount * 4 > data.length) bad("MALFORMED_MCF", "truncated UMP packet payload");
    const words: number[] = [];
    for (let i = 0; i < wordCount; i++) {
      words.push(view.getUint32(p, false));
      p += 4;
    }
    events.push({ deltaTicks: delta.value, words });
  }
  if (p !== data.length) bad("MALFORMED_MCF", "trailing bytes after declared SUMP events");
  return { experimentalQuarantined: true, ppq, events };
}
