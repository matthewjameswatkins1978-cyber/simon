/**
 * Simon Baby Connect — OSC 1.0 wire codec + bounded endpoint contract.
 *
 * Pure, dependency-free OSC 1.0 encoding/decoding with explicit bounds:
 * typed messages, bundles, timetags (NTP fixed point), blobs, 64-bit ints,
 * endpoint allowlists and packet size limits. Network I/O lives in the trusted
 * host adapter (`src/live-host/osc-node.ts`).
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { OscError } from "./errors.js";

export const OSC_LIMITS = Object.freeze({
  maxPacketBytes: 65536,
  maxBundleMessages: 256,
  maxArgsPerMessage: 64,
  maxStringBytes: 1024,
  maxBlobBytes: 16384,
});

export type OscArg =
  | { readonly type: "i"; readonly value: number }
  | { readonly type: "f"; readonly value: number }
  | { readonly type: "d"; readonly value: number }
  | { readonly type: "s"; readonly value: string }
  | { readonly type: "b"; readonly value: Uint8Array }
  | { readonly type: "h"; readonly value: bigint }
  | { readonly type: "t"; readonly value: bigint }
  | { readonly type: "T" }
  | { readonly type: "F" }
  | { readonly type: "N" };

export interface OscMessage {
  readonly address: string;
  readonly args: readonly OscArg[];
}

export interface OscBundle {
  readonly timetag: bigint;
  readonly elements: readonly (OscMessage | OscBundle)[];
}

export type OscPacket = OscMessage | OscBundle;

export interface OscEndpointPolicy {
  /** Host allowlist of `<ip>:<port>` or bare IP entries. Empty = refuse all inbound. */
  readonly allowedEndpoints?: readonly string[];
  readonly maxPacketBytes?: number;
  readonly allowBroadcast?: boolean;
}

export interface OscStatus {
  readonly messagesSent: number;
  readonly messagesReceived: number;
  readonly bytesSent: number;
  readonly bytesReceived: number;
  readonly refused: number;
  readonly lastError: string | null;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: false });

function assertAddress(address: string): void {
  if (typeof address !== "string" || !address.startsWith("/") || address.length > OSC_LIMITS.maxStringBytes) {
    throw new OscError("INVALID_ADDRESS", `OSC address must start with '/' and be <= ${OSC_LIMITS.maxStringBytes} bytes`);
  }
  if (address.includes("\0")) throw new OscError("INVALID_ADDRESS", "OSC address contains NUL");
}

function padLength(n: number): number {
  return (4 - (n % 4)) % 4;
}

function writeString(out: number[], value: string): void {
  const bytes = encoder.encode(value);
  if (bytes.length > OSC_LIMITS.maxStringBytes) throw new OscError("OSC_LIMIT", `string exceeds ${OSC_LIMITS.maxStringBytes} bytes`);
  for (const b of bytes) out.push(b);
  out.push(0);
  const pad = padLength(bytes.length + 1);
  for (let i = 0; i < pad; i++) out.push(0);
}

function writeInt32(out: number[], value: number): void {
  if (!Number.isInteger(value) || value < -2147483648 || value > 2147483647) throw new OscError("INVALID_ARG", `int32 out of range: ${String(value)}`);
  out.push((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff);
}

function writeUint32(out: number[], value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) throw new OscError("INVALID_ARG", `uint32 out of range: ${String(value)}`);
  out.push((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff);
}

function writeFloat32(out: number[], value: number): void {
  if (!Number.isFinite(value)) throw new OscError("INVALID_ARG", "float32 must be finite");
  const buf = new ArrayBuffer(4);
  new DataView(buf).setFloat32(0, value, false);
  for (const b of new Uint8Array(buf)) out.push(b);
}

function writeFloat64(out: number[], value: number): void {
  if (!Number.isFinite(value)) throw new OscError("INVALID_ARG", "float64 must be finite");
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, value, false);
  for (const b of new Uint8Array(buf)) out.push(b);
}

function writeInt64(out: number[], value: bigint): void {
  const min = -(1n << 63n);
  const max = (1n << 63n) - 1n;
  if (value < min || value > max) throw new OscError("INVALID_ARG", "int64 out of range");
  const buf = new ArrayBuffer(8);
  new DataView(buf).setBigInt64(0, value, false);
  for (const b of new Uint8Array(buf)) out.push(b);
}

function writeUint64(out: number[], value: bigint): void {
  if (value < 0n || value > 0xffffffffffffffffn) throw new OscError("INVALID_ARG", "uint64 timetag out of range");
  const buf = new ArrayBuffer(8);
  new DataView(buf).setBigUint64(0, value, false);
  for (const b of new Uint8Array(buf)) out.push(b);
}

/** Encode an OSC message to bytes (no bundle framing). */
export function encodeOscMessage(message: OscMessage): Uint8Array {
  assertAddress(message.address);
  if (!Array.isArray(message.args) || message.args.length > OSC_LIMITS.maxArgsPerMessage) {
    throw new OscError("OSC_LIMIT", `message supports at most ${OSC_LIMITS.maxArgsPerMessage} args`);
  }
  const out: number[] = [];
  writeString(out, message.address);
  let tags = ",";
  for (const arg of message.args) tags += arg.type;
  writeString(out, tags);
  for (const arg of message.args) {
    switch (arg.type) {
      case "i":
        writeInt32(out, arg.value);
        break;
      case "f":
        writeFloat32(out, arg.value);
        break;
      case "d":
        writeFloat64(out, arg.value);
        break;
      case "s":
        writeString(out, arg.value);
        break;
      case "b": {
        const blob = arg.value;
        if (!(blob instanceof Uint8Array)) throw new OscError("INVALID_ARG", "blob must be a Uint8Array");
        if (blob.length > OSC_LIMITS.maxBlobBytes) throw new OscError("OSC_LIMIT", `blob exceeds ${OSC_LIMITS.maxBlobBytes} bytes`);
        writeInt32(out, blob.length);
        for (const b of blob) out.push(b);
        const pad = padLength(blob.length);
        for (let i = 0; i < pad; i++) out.push(0);
        break;
      }
      case "h":
        writeInt64(out, arg.value);
        break;
      case "t":
        writeUint64(out, arg.value);
        break;
      case "T":
      case "F":
      case "N":
        break;
    }
  }
  if (out.length > OSC_LIMITS.maxPacketBytes) throw new OscError("OSC_LIMIT", `packet exceeds ${OSC_LIMITS.maxPacketBytes} bytes`);
  return Uint8Array.from(out);
}

/** Build an OSC timetag from seconds since the Unix epoch (NTP epoch = 1900). */
export function unixSecondsToOscTimetag(unixSeconds: number): bigint {
  if (!Number.isFinite(unixSeconds) || unixSeconds < 0) throw new OscError("INVALID_TIMETAG", "seconds must be finite and >= 0");
  const ntpSeconds = unixSeconds + 2208988800;
  const whole = Math.floor(ntpSeconds);
  const frac = Math.round((ntpSeconds - whole) * 4294967296);
  return (BigInt(whole) << 32n) | BigInt(frac >>> 0);
}

export function oscTimetagToUnixSeconds(timetag: bigint): number {
  if (timetag < 0n || timetag > 0xffffffffffffffffn) throw new OscError("INVALID_TIMETAG", "timetag out of range");
  const whole = Number(timetag >> 32n);
  const frac = Number(timetag & 0xffffffffn) / 4294967296;
  return whole - 2208988800 + frac;
}

export const OSC_IMMEDIATE = 1n;

/** Encode an OSC bundle with explicit timetag and bounded element count. */
export function encodeOscBundle(bundle: OscBundle): Uint8Array {
  if (bundle.elements.length === 0 || bundle.elements.length > OSC_LIMITS.maxBundleMessages) {
    throw new OscError("OSC_LIMIT", `bundle needs 1..${OSC_LIMITS.maxBundleMessages} elements`);
  }
  const out: number[] = [];
  writeString(out, "#bundle");
  writeUint64(out, bundle.timetag);
  for (const el of bundle.elements) {
    const encoded = "elements" in el ? encodeOscBundle(el) : encodeOscMessage(el);
    writeInt32(out, encoded.length);
    for (const b of encoded) out.push(b);
  }
  if (out.length > OSC_LIMITS.maxPacketBytes) throw new OscError("OSC_LIMIT", `bundle exceeds ${OSC_LIMITS.maxPacketBytes} bytes`);
  return Uint8Array.from(out);
}

export function encodeOscPacket(packet: OscPacket): Uint8Array {
  return "elements" in packet ? encodeOscBundle(packet) : encodeOscMessage(packet);
}

class Reader {
  private offset = 0;
  constructor(private readonly bytes: Uint8Array) {}

  get remaining(): number {
    return this.bytes.length - this.offset;
  }

  get position(): number {
    return this.offset;
  }

  readString(): string {
    const start = this.offset;
    let end = start;
    while (end < this.bytes.length && this.bytes[end] !== 0) end++;
    if (end >= this.bytes.length) throw new OscError("MALFORMED_OSC", "unterminated string");
    if (end - start > OSC_LIMITS.maxStringBytes) throw new OscError("OSC_LIMIT", "string exceeds bound");
    const str = decoder.decode(this.bytes.subarray(start, end));
    this.offset = end + 1 + padLength(end + 1 - start);
    if (this.offset > this.bytes.length) throw new OscError("MALFORMED_OSC", "string padding overruns packet");
    return str;
  }

  readInt32(): number {
    if (this.remaining < 4) throw new OscError("MALFORMED_OSC", "truncated int32");
    const v = new DataView(this.bytes.buffer, this.bytes.byteOffset + this.offset, 4).getInt32(0, false);
    this.offset += 4;
    return v;
  }

  readFloat32(): number {
    if (this.remaining < 4) throw new OscError("MALFORMED_OSC", "truncated float32");
    const v = new DataView(this.bytes.buffer, this.bytes.byteOffset + this.offset, 4).getFloat32(0, false);
    this.offset += 4;
    return v;
  }

  readFloat64(): number {
    if (this.remaining < 8) throw new OscError("MALFORMED_OSC", "truncated float64");
    const v = new DataView(this.bytes.buffer, this.bytes.byteOffset + this.offset, 8).getFloat64(0, false);
    this.offset += 8;
    return v;
  }

  readBigInt64(signed: boolean): bigint {
    if (this.remaining < 8) throw new OscError("MALFORMED_OSC", "truncated int64");
    const dv = new DataView(this.bytes.buffer, this.bytes.byteOffset + this.offset, 8);
    const v = signed ? dv.getBigInt64(0, false) : dv.getBigUint64(0, false);
    this.offset += 8;
    return v;
  }

  readBytes(n: number): Uint8Array {
    if (n < 0 || this.remaining < n) throw new OscError("MALFORMED_OSC", "truncated blob");
    const out = this.bytes.slice(this.offset, this.offset + n);
    this.offset += n;
    return out;
  }

  skip(n: number): void {
    if (n < 0 || this.remaining < n) throw new OscError("MALFORMED_OSC", "padding overruns packet");
    this.offset += n;
  }
}

function decodeMessageAt(reader: Reader): OscMessage {
  const address = reader.readString();
  assertAddress(address);
  const tags = reader.readString();
  if (!tags.startsWith(",")) throw new OscError("MALFORMED_OSC", "type tag string must start with ','");
  if (tags.length - 1 > OSC_LIMITS.maxArgsPerMessage) throw new OscError("OSC_LIMIT", "too many args");
  const args: OscArg[] = [];
  for (let i = 1; i < tags.length; i++) {
    const t = tags[i]!;
    switch (t) {
      case "i":
        args.push({ type: "i", value: reader.readInt32() });
        break;
      case "f":
        args.push({ type: "f", value: reader.readFloat32() });
        break;
      case "d":
        args.push({ type: "d", value: reader.readFloat64() });
        break;
      case "s":
        args.push({ type: "s", value: reader.readString() });
        break;
      case "b": {
        const len = reader.readInt32();
        if (len < 0 || len > OSC_LIMITS.maxBlobBytes) throw new OscError("OSC_LIMIT", "blob exceeds bound or negative length");
        const value = reader.readBytes(len);
        reader.skip(padLength(len));
        args.push({ type: "b", value });
        break;
      }
      case "h":
        args.push({ type: "h", value: reader.readBigInt64(true) });
        break;
      case "t":
        args.push({ type: "t", value: reader.readBigInt64(false) });
        break;
      case "T":
        args.push({ type: "T" });
        break;
      case "F":
        args.push({ type: "F" });
        break;
      case "N":
        args.push({ type: "N" });
        break;
      default:
        throw new OscError("UNSUPPORTED_OSC_TYPE", `unsupported OSC type tag '${t}'`);
    }
  }
  return { address, args };
}

/**
 * Decode one or more OSC packets from a UDP datagram or stream chunk.
 * Explicitly rejects malformed bytes and over-bound packets.
 */
export function decodeOscPacket(bytes: Uint8Array): OscPacket {
  if (!(bytes instanceof Uint8Array)) throw new OscError("INVALID_PACKET", "packet must be a Uint8Array");
  if (bytes.length === 0) throw new OscError("MALFORMED_OSC", "empty packet");
  if (bytes.length > OSC_LIMITS.maxPacketBytes) throw new OscError("OSC_LIMIT", `packet exceeds ${OSC_LIMITS.maxPacketBytes} bytes`);
  return decodePacketWithReader(new Reader(bytes), 0);
}

function decodePacketWithReader(reader: Reader, depth: number): OscPacket {
  if (depth > 8) throw new OscError("OSC_LIMIT", "bundle nesting exceeds 8");
  // Read the leading string to determine packet kind. Messages start with an address.
  const startOffset = reader.position;
  const first = reader.readString();
  if (first === "#bundle") {
    const timetag = reader.readBigInt64(false);
    const elements: (OscMessage | OscBundle)[] = [];
    while (reader.remaining > 0) {
      if (elements.length >= OSC_LIMITS.maxBundleMessages) throw new OscError("OSC_LIMIT", "too many bundle elements");
      const size = reader.readInt32();
      if (size < 0 || size > OSC_LIMITS.maxPacketBytes || size > reader.remaining) throw new OscError("MALFORMED_OSC", "bundle element size invalid");
      const slice = reader.readBytes(size);
      elements.push(decodePacketWithReader(new Reader(slice), depth + 1));
    }
    if (elements.length === 0) throw new OscError("MALFORMED_OSC", "empty bundle");
    return { timetag, elements };
  }
  // Message: decode from the start with a reader positioned before the address.
  assertAddress(first);
  void startOffset;
  // Reader already consumed address + padding; parse tags and args.
  // We need a specialised path that decodes args after an address.
  const tags = reader.readString();
  if (!tags.startsWith(",")) throw new OscError("MALFORMED_OSC", "type tag string must start with ','");
  if (tags.length - 1 > OSC_LIMITS.maxArgsPerMessage) throw new OscError("OSC_LIMIT", "too many args");
  const args: OscArg[] = [];
  for (let i = 1; i < tags.length; i++) {
    const t = tags[i]!;
    switch (t) {
      case "i": args.push({ type: "i", value: reader.readInt32() }); break;
      case "f": args.push({ type: "f", value: reader.readFloat32() }); break;
      case "d": args.push({ type: "d", value: reader.readFloat64() }); break;
      case "s": args.push({ type: "s", value: reader.readString() }); break;
      case "b": {
        const len = reader.readInt32();
        if (len < 0 || len > OSC_LIMITS.maxBlobBytes) throw new OscError("OSC_LIMIT", "blob exceeds bound or negative length");
        const value = reader.readBytes(len);
        reader.skip(padLength(len));
        args.push({ type: "b", value });
        break;
      }
      case "h": args.push({ type: "h", value: reader.readBigInt64(true) }); break;
      case "t": args.push({ type: "t", value: reader.readBigInt64(false) }); break;
      case "T": args.push({ type: "T" }); break;
      case "F": args.push({ type: "F" }); break;
      case "N": args.push({ type: "N" }); break;
      default: throw new OscError("UNSUPPORTED_OSC_TYPE", `unsupported OSC type tag '${t}'`);
    }
  }
  return { address: first, args };
}

/** Check an inbound UDP peer string against the host allowlist (fails closed). */
export function isOscPeerAllowed(peer: string, policy: OscEndpointPolicy): boolean {
  const allow = policy.allowedEndpoints ?? [];
  if (allow.length === 0) return false;
  return allow.some((entry) => entry === peer || entry === "*" || peer.startsWith(`${entry}:`));
}

export interface OscInboundPacket {
  readonly peer: string;
  readonly packet: OscPacket;
  readonly receivedMs: number;
}

/** Bounded OSC endpoint state: allowlist, counters, malformed refusal, discovery. */
export class OscEndpoint {
  readonly policy: Required<Pick<OscEndpointPolicy, "maxPacketBytes">> & OscEndpointPolicy;
  private status: {
    messagesSent: number;
    messagesReceived: number;
    bytesSent: number;
    bytesReceived: number;
    refused: number;
    lastError: string | null;
  } = { messagesSent: 0, messagesReceived: 0, bytesSent: 0, bytesReceived: 0, refused: 0, lastError: null };
  private readonly sendFn: (bytes: Uint8Array, peer: string) => Promise<{ readonly ok: boolean; readonly error?: string }>;
  private readonly inbound: OscInboundPacket[] = [];
  private readonly maxQueue: number;
  private readonly discoveryReply: ((peer: string) => OscMessage) | null;

  constructor(
    sendFn: (bytes: Uint8Array, peer: string) => Promise<{ readonly ok: boolean; readonly error?: string }>,
    policy: OscEndpointPolicy = {},
    options: { readonly maxQueue?: number; readonly discoveryReply?: (peer: string) => OscMessage } = {}
  ) {
    this.sendFn = sendFn;
    this.policy = { ...policy, maxPacketBytes: policy.maxPacketBytes ?? OSC_LIMITS.maxPacketBytes };
    this.maxQueue = options.maxQueue ?? 1024;
    this.discoveryReply = options.discoveryReply ?? null;
  }

  async send(packet: OscPacket, peer: string): Promise<{ readonly ok: boolean; readonly error?: string; readonly bytes?: number }> {
    if (!isOscPeerAllowed(peer, this.policy)) {
      this.status.refused += 1;
      this.status.lastError = `peer '${peer}' not in allowlist`;
      return { ok: false, error: this.status.lastError };
    }
    try {
      const bytes = encodeOscPacket(packet);
      if (bytes.length > this.policy.maxPacketBytes) {
        this.status.refused += 1;
        this.status.lastError = `outbound packet exceeds ${this.policy.maxPacketBytes} bytes`;
        return { ok: false, error: this.status.lastError };
      }
      const r = await this.sendFn(bytes, peer);
      if (r.ok) {
        this.status.messagesSent += 1;
        this.status.bytesSent += bytes.length;
      } else {
        this.status.refused += 1;
        this.status.lastError = r.error ?? "send failed";
      }
      return { ...r, bytes: bytes.length };
    } catch (err) {
      this.status.refused += 1;
      this.status.lastError = err instanceof Error ? err.message : String(err);
      return { ok: false, error: this.status.lastError };
    }
  }

  /** Feed a datagram from a host adapter; malformed or disallowed packets are refused. */
  receive(peer: string, bytes: Uint8Array, receivedMs: number): { readonly ok: boolean; readonly messages: number; readonly error?: string } {
    if (!isOscPeerAllowed(peer, this.policy)) {
      this.status.refused += 1;
      this.status.lastError = `peer '${peer}' not in allowlist`;
      return { ok: false, messages: 0, error: this.status.lastError };
    }
    if (bytes.length > this.policy.maxPacketBytes) {
      this.status.refused += 1;
      this.status.lastError = `packet exceeds ${this.policy.maxPacketBytes} bytes`;
      return { ok: false, messages: 0, error: this.status.lastError };
    }
    try {
      const packet = decodeOscPacket(bytes);
      const flat = flattenPacket(packet);
      let accepted = 0;
      for (const msg of flat) {
        if (this.inbound.length >= this.maxQueue) {
          this.status.refused += 1;
          this.status.lastError = "inbound OSC queue overflow";
          break;
        }
        this.inbound.push({ peer, packet: msg, receivedMs });
        accepted += 1;
        this.status.messagesReceived += 1;
        if (msg.address === "/simon/discover" && this.discoveryReply) {
          const reply = this.discoveryReply(peer);
          void this.send(reply, peer);
        }
      }
      this.status.bytesReceived += bytes.length;
      return { ok: true, messages: accepted };
    } catch (err) {
      this.status.refused += 1;
      this.status.lastError = err instanceof Error ? err.message : String(err);
      return { ok: false, messages: 0, error: this.status.lastError };
    }
  }

  drain(limit = 256): readonly OscInboundPacket[] {
    return this.inbound.splice(0, Math.max(0, limit));
  }

  get stats(): OscStatus {
    return { ...this.status };
  }
}

function flattenPacket(packet: OscPacket): readonly OscMessage[] {
  if ("elements" in packet) {
    const out: OscMessage[] = [];
    for (const el of packet.elements) out.push(...flattenPacket(el));
    return out;
  }
  return [packet];
}

export function oscMessage(address: string, args: readonly OscArg[] = []): OscMessage {
  return { address, args };
}
