/**
 * Simon Baby Connect — live MIDI 1.0 / MPE / MIDI 2.0 UMP transport surface.
 *
 * Scope split (kept honest):
 * - This module owns the *live transport seam*: endpoints, enumeration,
 *   hot-plug, byte-stream framing, SysEx authorization/bounds, clock/transport,
 *   MPE channel allocation/voice recovery, and UMP endpoint/protocol state.
 * - Sound owns the expressive event model and the MIDI 2.0 UMP packet codec
 *   (`src/host/baby-sound-midi2.ts` on its branch). Connect never defines a
 *   competing UMP packet struct: messages are opaque and encoded/decoded by an
 *   injected `UmpCodec`, which also reports MIDI 2.0 -> MIDI 1.0 losses.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import type { RatValue } from "../../../core/rational.js";
import { makeRat } from "../../../core/rational.js";
import { MidiAuthorizationError } from "./errors.js";

// ---------------------------------------------------------------------------
// MIDI 1.0 live byte-stream messages
// ---------------------------------------------------------------------------

export type Midi1Channel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15;

export type Midi1Event =
  | { readonly kind: "noteOn"; readonly channel: number; readonly note: number; readonly velocity: number }
  | { readonly kind: "noteOff"; readonly channel: number; readonly note: number; readonly velocity: number }
  | { readonly kind: "polyPressure"; readonly channel: number; readonly note: number; readonly pressure: number }
  | { readonly kind: "controlChange"; readonly channel: number; readonly controller: number; readonly value: number }
  | { readonly kind: "programChange"; readonly channel: number; readonly program: number }
  | { readonly kind: "channelPressure"; readonly channel: number; readonly pressure: number }
  | { readonly kind: "pitchBend"; readonly channel: number; readonly value: number } // 0..16383, center 8192
  | { readonly kind: "clock" }
  | { readonly kind: "start" }
  | { readonly kind: "continue" }
  | { readonly kind: "stop" }
  | { readonly kind: "activeSensing" }
  | { readonly kind: "systemReset" }
  | { readonly kind: "sysex"; readonly payload: readonly number[] };

export const MIDI1_LIMITS = Object.freeze({
  maxPacketBytes: 1024,
  maxSysexBytes: 256,
  maxQueue: 2048,
  maxChannels: 16,
  maxValue14: 16383,
});

function midiByte(v: number, label: string): number {
  if (!Number.isInteger(v) || v < 0 || v > 127) throw new Error(`INVALID_MIDI: ${label} must be integer 0..127, got ${String(v)}`);
  return v;
}

function midiChannel(v: number): number {
  if (!Number.isInteger(v) || v < 0 || v > 15) throw new Error(`INVALID_MIDI: channel must be integer 0..15, got ${String(v)}`);
  return v;
}

/** Encode one live MIDI 1.0 event to bytes (SysEx includes F0/F7 framing). */
export function encodeMidi1(event: Midi1Event): readonly number[] {
  switch (event.kind) {
    case "noteOn":
      return [0x90 | midiChannel(event.channel), midiByte(event.note, "note"), midiByte(event.velocity, "velocity")];
    case "noteOff":
      return [0x80 | midiChannel(event.channel), midiByte(event.note, "note"), midiByte(event.velocity, "velocity")];
    case "polyPressure":
      return [0xa0 | midiChannel(event.channel), midiByte(event.note, "note"), midiByte(event.pressure, "pressure")];
    case "controlChange":
      return [0xb0 | midiChannel(event.channel), midiByte(event.controller, "controller"), midiByte(event.value, "value")];
    case "programChange":
      return [0xc0 | midiChannel(event.channel), midiByte(event.program, "program")];
    case "channelPressure":
      return [0xd0 | midiChannel(event.channel), midiByte(event.pressure, "pressure")];
    case "pitchBend": {
      midiChannel(event.channel);
      if (!Number.isInteger(event.value) || event.value < 0 || event.value > MIDI1_LIMITS.maxValue14) {
        throw new Error(`INVALID_MIDI: pitch bend must be integer 0..16383, got ${String(event.value)}`);
      }
      return [0xe0 | event.channel, event.value & 0x7f, (event.value >> 7) & 0x7f];
    }
    case "clock":
      return [0xf8];
    case "start":
      return [0xfa];
    case "continue":
      return [0xfb];
    case "stop":
      return [0xfc];
    case "activeSensing":
      return [0xfe];
    case "systemReset":
      return [0xff];
    case "sysex": {
      if (!Array.isArray(event.payload) || event.payload.length > MIDI1_LIMITS.maxSysexBytes) {
        throw new MidiAuthorizationError("SYSEX_LIMIT", `SysEx payload exceeds ${MIDI1_LIMITS.maxSysexBytes} bytes`);
      }
      const bytes = event.payload.map((b, i) => midiByte(b, `sysex[${i}]`));
      return [0xf0, ...bytes, 0xf7];
    }
  }
}

export interface Midi1DecodeResult {
  readonly events: readonly Midi1Event[];
  /** Bytes forming an incomplete message at the end of the chunk. */
  readonly remainder: readonly number[];
  /** Malformed byte sequences refused (never silently reinterpreted). */
  readonly errors: readonly string[];
  readonly sysexRefused: number;
}

export interface Midi1DecoderState {
  runningStatus: number;
  data: number[];
  sysex: number[] | null;
  sysexTooLong: boolean;
}

export function createMidi1DecoderState(): Midi1DecoderState {
  return { runningStatus: 0, data: [], sysex: null, sysexTooLong: false };
}

/**
 * Streaming MIDI 1.0 parser: handles running status, real-time interleaving,
 * chunk boundaries, bounded SysEx, and refuses malformed input explicitly.
 */
export function decodeMidi1Chunk(
  bytes: readonly number[] | Uint8Array,
  state: Midi1DecoderState = createMidi1DecoderState(),
  options: { readonly allowSysex?: boolean } = {}
): Midi1DecodeResult {
  const events: Midi1Event[] = [];
  const errors: string[] = [];
  let sysexRefused = 0;
  const allowSysex = options.allowSysex === true;

  const pushChannelData = (status: number): void => {
    const kind = status & 0xf0;
    const channel = status & 0x0f;
    const need = kind === 0xc0 || kind === 0xd0 ? 1 : 2;
    if (state.data.length < need) return;
    const d0 = state.data[0]!;
    const d1 = state.data[1] ?? 0;
    state.data = [];
    if (kind === 0x80) events.push({ kind: "noteOff", channel, note: d0, velocity: d1 });
    else if (kind === 0x90) events.push(d1 === 0 ? { kind: "noteOff", channel, note: d0, velocity: 0 } : { kind: "noteOn", channel, note: d0, velocity: d1 });
    else if (kind === 0xa0) events.push({ kind: "polyPressure", channel, note: d0, pressure: d1 });
    else if (kind === 0xb0) events.push({ kind: "controlChange", channel, controller: d0, value: d1 });
    else if (kind === 0xc0) events.push({ kind: "programChange", channel, program: d0 });
    else if (kind === 0xd0) events.push({ kind: "channelPressure", channel, pressure: d0 });
    else if (kind === 0xe0) events.push({ kind: "pitchBend", channel, value: d0 | (d1 << 7) });
  };

  for (const raw of bytes) {
    if (!Number.isInteger(raw) || raw < 0 || raw > 0xff) {
      errors.push(`byte out of range: ${String(raw)}`);
      continue;
    }
    const b = raw;
    // System real-time messages may appear anywhere, even inside SysEx.
    if (b >= 0xf8) {
      if (b === 0xf8) events.push({ kind: "clock" });
      else if (b === 0xfa) events.push({ kind: "start" });
      else if (b === 0xfb) events.push({ kind: "continue" });
      else if (b === 0xfc) events.push({ kind: "stop" });
      else if (b === 0xfe) events.push({ kind: "activeSensing" });
      else if (b === 0xff) events.push({ kind: "systemReset" });
      else errors.push(`unsupported real-time status 0x${b.toString(16)}`);
      continue;
    }
    if (state.sysex !== null) {
      if (b === 0xf7) {
        if (!allowSysex) {
          sysexRefused += 1;
          errors.push("SysEx refused: explicit authorization required");
        } else if (state.sysexTooLong) {
          sysexRefused += 1;
          errors.push(`SysEx refused: payload exceeds ${MIDI1_LIMITS.maxSysexBytes} bytes`);
        } else {
          events.push({ kind: "sysex", payload: [...state.sysex] });
        }
        state.sysex = null;
        state.sysexTooLong = false;
        continue;
      }
      if (b >= 0x80) {
        // Non-realtime status inside SysEx terminates it as malformed.
        errors.push(`SysEx interrupted by status 0x${b.toString(16)}`);
        state.sysex = null;
        state.sysexTooLong = false;
        // fall through to process status b
      } else {
        if (state.sysex.length >= MIDI1_LIMITS.maxSysexBytes) state.sysexTooLong = true;
        else state.sysex.push(b);
        continue;
      }
    }
    if (b === 0xf0) {
      state.sysex = [];
      state.sysexTooLong = false;
      state.data = [];
      state.runningStatus = 0;
      continue;
    }
    if (b >= 0xf1 && b <= 0xf6) {
      errors.push(`unsupported system common status 0x${b.toString(16)}`);
      state.runningStatus = 0;
      state.data = [];
      continue;
    }
    if (b >= 0x80) {
      state.runningStatus = b;
      state.data = [];
      if (b >= 0x80 && b <= 0xef) {
        // If previous status left a complete-but-unflushed message? Data is cleared.
        // One-byte channel messages (program/channel pressure) finish immediately
        // once their single data byte arrives below.
      }
      continue;
    }
    // data byte
    if (state.runningStatus === 0) {
      errors.push(`data byte 0x${b.toString(16)} without status`);
      continue;
    }
    state.data.push(b);
    pushChannelData(state.runningStatus);
    // Running status allows repeated channel messages; keep status.
  }
  const remainder: number[] = [];
  if (state.runningStatus >= 0x80 && state.runningStatus <= 0xef && state.data.length > 0) {
    remainder.push(...state.data);
  }
  return { events, remainder, errors, sysexRefused };
}

// ---------------------------------------------------------------------------
// Endpoint model, enumeration and hot-plug
// ---------------------------------------------------------------------------

export type MidiEndpointDirection = "in" | "out" | "bidirectional";
export type MidiEndpointKind = "usb" | "os" | "virtual" | "browser";

export interface MidiEndpointInfo {
  readonly id: string;
  readonly name: string;
  readonly direction: MidiEndpointDirection;
  readonly kind: MidiEndpointKind;
  readonly manufacturer?: string;
  readonly connected: boolean;
  readonly sysexCapable?: boolean;
}

export interface MidiPort {
  readonly info: MidiEndpointInfo;
  /** Send raw bytes downstream (bounded by the transport). */
  send(bytes: readonly number[] | Uint8Array): Promise<{ readonly ok: boolean; readonly error?: string }>;
  /** Register a raw byte listener; returns unsubscribe. */
  onBytes(listener: (bytes: Uint8Array) => void): () => void;
  close(): Promise<void>;
}

export interface MidiTransport {
  readonly kind: MidiEndpointKind;
  list(): Promise<readonly MidiEndpointInfo[]>;
  open(id: string, authorization?: MidiAuthorization): Promise<MidiPort>;
  onHotPlug?(listener: (event: MidiHotPlugEvent) => void): () => void;
}

export type MidiHotPlugEvent =
  | { readonly type: "attached"; readonly endpoint: MidiEndpointInfo }
  | { readonly type: "detached"; readonly endpointId: string };

export interface MidiAuthorization {
  /** Explicit host grant required before SysEx is accepted/sent. */
  readonly sysex?: boolean;
  /** Host-defined allowlist of endpoint ids; empty/undefined = all enumerated. */
  readonly allowedEndpoints?: readonly string[];
}

/** Pure endpoint registry: enumeration, hot-plug state, bounded reconnect policy. */
export class MidiEndpointRegistry {
  private readonly transport: MidiTransport;
  private endpoints = new Map<string, MidiEndpointInfo>();
  private listeners = new Set<(event: MidiHotPlugEvent) => void>();
  private unsubscribeTransport: (() => void) | null = null;
  private hotPlugCount = 0;

  constructor(transport: MidiTransport) {
    this.transport = transport;
  }

  async refresh(): Promise<readonly MidiEndpointInfo[]> {
    const listed = await this.transport.list();
    const next = new Map<string, MidiEndpointInfo>();
    for (const e of listed) {
      next.set(e.id, e);
      const prev = this.endpoints.get(e.id);
      if (!prev && this.endpoints.size > 0) this.emit({ type: "attached", endpoint: e });
    }
    for (const [id, prev] of this.endpoints) {
      if (!next.has(id)) this.emit({ type: "detached", endpointId: id });
    }
    this.endpoints = next;
    return this.list();
  }

  list(): readonly MidiEndpointInfo[] {
    return [...this.endpoints.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  get(id: string): MidiEndpointInfo | undefined {
    return this.endpoints.get(id);
  }

  /** Begin observing transport hot-plug events (if available). */
  observe(): void {
    if (this.unsubscribeTransport || !this.transport.onHotPlug) return;
    this.unsubscribeTransport = this.transport.onHotPlug((event) => {
      if (event.type === "attached") {
        this.endpoints.set(event.endpoint.id, event.endpoint);
        this.emit(event);
      } else {
        this.endpoints.delete(event.endpointId);
        this.emit(event);
      }
    });
  }

  stopObserving(): void {
    this.unsubscribeTransport?.();
    this.unsubscribeTransport = null;
  }

  onHotPlug(listener: (event: MidiHotPlugEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  get observedHotPlugs(): number {
    return this.hotPlugCount;
  }

  private emit(event: MidiHotPlugEvent): void {
    this.hotPlugCount += 1;
    for (const l of [...this.listeners]) l(event);
  }
}

/** Check authorization for an endpoint / SysEx message. Never self-authorizes. */
export function authorizeMidiEndpoint(info: MidiEndpointInfo, authorization: MidiAuthorization | undefined, needsSysex: boolean): void {
  if (authorization?.allowedEndpoints && !authorization.allowedEndpoints.includes(info.id)) {
    throw new MidiAuthorizationError("ENDPOINT_NOT_ALLOWED", `endpoint '${info.id}' is not in the host allowlist`);
  }
  if (needsSysex && authorization?.sysex !== true) {
    throw new MidiAuthorizationError("SYSEX_NOT_AUTHORIZED", `SysEx to '${info.id}' requires explicit host authorization`);
  }
}

/**
 * In-process virtual MIDI endpoint pair. Clearly labelled `virtual`; it never
 * claims physical hardware and is the transport used by fixtures and the
 * vertical slice when no USB/OS device is present.
 */
export class VirtualMidiEndpoint {
  readonly info: MidiEndpointInfo;
  private listeners = new Set<(bytes: Uint8Array) => void>();
  private closed = false;
  private readonly allowSysex: boolean;
  private sentBytes = 0;
  private sentMessages = 0;
  private readonly maxMessageBytes: number;
  private _peer: VirtualMidiEndpoint | null = null;

  constructor(info: MidiEndpointInfo, options: { readonly allowSysex?: boolean; readonly maxMessageBytes?: number } = {}) {
    this.info = info;
    this.allowSysex = options.allowSysex === true;
    this.maxMessageBytes = options.maxMessageBytes ?? MIDI1_LIMITS.maxPacketBytes;
  }

  get peer(): VirtualMidiEndpoint | null {
    return this._peer;
  }

  static createPair(
    baseId: string,
    options: { readonly allowSysex?: boolean; readonly maxMessageBytes?: number } = {}
  ): { readonly controller: VirtualMidiEndpoint; readonly instrument: VirtualMidiEndpoint } {
    const a = new VirtualMidiEndpoint({ id: `${baseId}.controller`, name: `Virtual ${baseId} Controller`, direction: "bidirectional", kind: "virtual", connected: true, sysexCapable: options.allowSysex === true }, options);
    const b = new VirtualMidiEndpoint({ id: `${baseId}.instrument`, name: `Virtual ${baseId} Instrument`, direction: "bidirectional", kind: "virtual", connected: true, sysexCapable: options.allowSysex === true }, options);
    a._peer = b;
    b._peer = a;
    return { controller: a, instrument: b };
  }

  /** Deliver bytes to this endpoint's inbound listeners (simulates an inbound cable). */
  inject(bytes: Uint8Array | readonly number[]): void {
    if (this.closed) throw new Error(`MIDI endpoint '${this.info.id}' is disconnected`);
    const arr = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
    for (const l of [...this.listeners]) l(arr);
  }

  send(bytes: readonly number[] | Uint8Array): Promise<{ readonly ok: boolean; readonly error?: string }> {
    if (this.closed) return Promise.resolve({ ok: false, error: "endpoint disconnected" });
    if (bytes.length > this.maxMessageBytes) return Promise.resolve({ ok: false, error: `message exceeds ${this.maxMessageBytes} bytes` });
    if (!this.allowSysex && Array.prototype.includes.call(bytes, 0xf0)) return Promise.resolve({ ok: false, error: "SysEx not authorized" });
    this.sentBytes += bytes.length;
    this.sentMessages += 1;
    if (this._peer && !this._peer.closed) {
      this._peer.inject(Uint8Array.from(bytes));
    }
    return Promise.resolve({ ok: true });
  }

  onBytes(listener: (bytes: Uint8Array) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  disconnect(): void {
    this.closed = true;
  }

  reconnect(): void {
    this.closed = false;
  }

  close(): Promise<void> {
    this.closed = true;
    this.listeners.clear();
    return Promise.resolve();
  }

  get stats(): { readonly sentMessages: number; readonly sentBytes: number; readonly connected: boolean } {
    return { sentMessages: this.sentMessages, sentBytes: this.sentBytes, connected: !this.closed };
  }
}

/** Simple transport wrapping a single virtual endpoint (fixture/browser demo). */
export class VirtualMidiTransport implements MidiTransport {
  readonly kind: MidiEndpointKind = "virtual";
  private readonly endpoints = new Map<string, VirtualMidiEndpoint>();
  private readonly hotPlug = new Set<(event: MidiHotPlugEvent) => void>();
  private readonly authorizedSysex: boolean;

  constructor(endpoints: readonly VirtualMidiEndpoint[] = [], options: { readonly allowSysex?: boolean } = {}) {
    this.authorizedSysex = options.allowSysex === true;
    for (const e of endpoints) this.endpoints.set(e.info.id, e);
  }

  add(endpoint: VirtualMidiEndpoint): void {
    this.endpoints.set(endpoint.info.id, endpoint);
    for (const l of [...this.hotPlug]) l({ type: "attached", endpoint: endpoint.info });
  }

  remove(id: string): void {
    const e = this.endpoints.get(id);
    this.endpoints.delete(id);
    if (e) {
      e.disconnect();
      for (const l of [...this.hotPlug]) l({ type: "detached", endpointId: id });
    }
  }

  async list(): Promise<readonly MidiEndpointInfo[]> {
    return [...this.endpoints.values()].map((e) => ({ ...e.info, connected: e.stats.connected }));
  }

  async open(id: string): Promise<MidiPort> {
    const endpoint = this.endpoints.get(id);
    if (!endpoint) throw new Error(`MIDI endpoint '${id}' not found`);
    return {
      info: { ...endpoint.info, connected: endpoint.stats.connected },
      send: (bytes) => endpoint.send(bytes),
      onBytes: (listener) => endpoint.onBytes(listener),
      close: () => endpoint.close(),
    };
  }

  onHotPlug(listener: (event: MidiHotPlugEvent) => void): () => void {
    this.hotPlug.add(listener);
    return () => this.hotPlug.delete(listener);
  }
}

// ---------------------------------------------------------------------------
// Live MIDI session: bounded parsed stream + SysEx gate + clock follower
// ---------------------------------------------------------------------------

export interface MidiOutgoingWriter {
  send(event: Midi1Event): Promise<{ readonly ok: boolean; readonly error?: string }>;
}

export class LiveMidiSession {
  readonly port: MidiPort;
  readonly info: MidiEndpointInfo;
  private readonly decoderState = createMidi1DecoderState();
  private readonly authorization: MidiAuthorization | undefined;
  private readonly queue: Midi1Event[] = [];
  private readonly maxQueue: number;
  private readonly sendBytes: (bytes: readonly number[]) => Promise<{ readonly ok: boolean; readonly error?: string }>;
  private received = 0;
  private sent = 0;
  private errors = 0;
  private overflow = 0;
  private sysexRefused = 0;
  private unsub: () => void;

  constructor(port: MidiPort, options: { readonly authorization?: MidiAuthorization; readonly maxQueue?: number } = {}) {
    authorizeMidiEndpoint(port.info, options.authorization, false);
    this.port = port;
    this.info = port.info;
    this.authorization = options.authorization;
    this.maxQueue = options.maxQueue ?? MIDI1_LIMITS.maxQueue;
    this.sendBytes = (bytes) => port.send(bytes);
    this.unsub = port.onBytes((bytes) => this.ingest(bytes));
  }

  private ingest(bytes: Uint8Array): void {
    const result = decodeMidi1Chunk(bytes, this.decoderState, { allowSysex: this.authorization?.sysex === true });
    this.sysexRefused += result.sysexRefused;
    this.errors += result.errors.length;
    for (const ev of result.events) {
      if (this.queue.length >= this.maxQueue) {
        this.overflow += 1;
        // Explicit bounded policy: drop newest, never grow unbounded.
        continue;
      }
      this.queue.push(ev);
      this.received += 1;
    }
  }

  drain(limit = 256): readonly Midi1Event[] {
    return this.queue.splice(0, Math.max(0, limit));
  }

  async send(event: Midi1Event): Promise<{ readonly ok: boolean; readonly error?: string }> {
    let bytes: readonly number[];
    try {
      if (event.kind === "sysex") authorizeMidiEndpoint(this.info, this.authorization, true);
      bytes = encodeMidi1(event);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
    const result = await this.sendBytes(bytes);
    if (result.ok) this.sent += 1;
    return result;
  }

  async sendAll(events: readonly Midi1Event[]): Promise<{ readonly sent: number; readonly refused: number; readonly errors: readonly string[] }> {
    let sent = 0;
    let refused = 0;
    const errors: string[] = [];
    for (const ev of events) {
      const r = await this.send(ev);
      if (r.ok) sent += 1;
      else {
        refused += 1;
        if (r.error) errors.push(r.error);
      }
    }
    return { sent, refused, errors };
  }

  close(): Promise<void> {
    this.unsub();
    return this.port.close();
  }

  get stats(): { readonly received: number; readonly sent: number; readonly queued: number; readonly errors: number; readonly overflow: number; readonly sysexRefused: number } {
    return { received: this.received, sent: this.sent, queued: this.queue.length, errors: this.errors, overflow: this.overflow, sysexRefused: this.sysexRefused };
  }
}

// ---------------------------------------------------------------------------
// MPE: channel allocation and robust voice termination
// ---------------------------------------------------------------------------

export interface MpeZoneConfig {
  readonly id: "lower" | "upper";
  /** Master channel (0 for lower, 15 for upper by convention). */
  readonly masterChannel: number;
  /** Member channels owned by the zone, ascending. */
  readonly memberChannels: readonly number[];
  readonly pitchBendRangeSemitones?: number;
}

export interface MpeVoice {
  readonly channel: number;
  readonly note: number;
  readonly velocity: number;
  readonly startedOrder: number;
  readonly pitchBend: number;
  readonly pressure: number;
  readonly timbre: number;
  readonly released: boolean;
}

export type MpeAllocation =
  | { readonly ok: true; readonly voice: MpeVoice; readonly stolen: MpeVoice | null }
  | { readonly ok: false; readonly code: "NO_FREE_CHANNEL"; readonly message: string };

/** Deterministic MPE zone allocator with bounded voice steal and stuck-note recovery. */
export class MpeVoiceAllocator {
  readonly zone: MpeZoneConfig;
  private voices = new Map<string, MpeVoice>(); // key `${channel}:${note}`
  private readonly maxVoices: number;
  private counter = 0;

  constructor(zone: MpeZoneConfig) {
    if (!Number.isInteger(zone.masterChannel) || zone.masterChannel < 0 || zone.masterChannel > 15) {
      throw new Error("INVALID_MPE: masterChannel must be 0..15");
    }
    if (zone.memberChannels.length === 0 || zone.memberChannels.length > 15) {
      throw new Error("INVALID_MPE: zone needs 1..15 member channels");
    }
    for (const ch of zone.memberChannels) {
      if (!Number.isInteger(ch) || ch < 0 || ch > 15 || ch === zone.masterChannel) {
        throw new Error(`INVALID_MPE: member channel ${String(ch)} must be 0..15 and differ from master ${zone.masterChannel}`);
      }
    }
    if (new Set(zone.memberChannels).size !== zone.memberChannels.length) throw new Error("INVALID_MPE: duplicate member channel");
    this.zone = Object.freeze({ ...zone, memberChannels: Object.freeze([...zone.memberChannels].sort((a, b) => a - b)) });
    this.maxVoices = this.zone.memberChannels.length;
  }

  noteOn(channel: number, note: number, velocity: number): MpeAllocation {
    if (!this.zone.memberChannels.includes(channel)) {
      return { ok: false, code: "NO_FREE_CHANNEL", message: `channel ${channel} is not an MPE member channel` };
    }
    const existing = this.voices.get(`${channel}:${note}`);
    if (existing && !existing.released) {
      return { ok: true, voice: existing, stolen: null };
    }
    let stolen: MpeVoice | null = null;
    if ([...this.voices.values()].filter((v) => !v.released).length >= this.maxVoices) {
      // Prefer stealing the oldest released voice, else the oldest active voice.
      const ordered = [...this.voices.values()].sort((a, b) => {
        if (a.released !== b.released) return a.released ? -1 : 1;
        return a.startedOrder - b.startedOrder;
      });
      const victim = ordered[0];
      if (victim) {
        stolen = victim;
        this.voices.delete(`${victim.channel}:${victim.note}`);
      }
    }
    const voice: MpeVoice = Object.freeze({
      channel,
      note,
      velocity,
      startedOrder: ++this.counter,
      pitchBend: 8192,
      pressure: 0,
      timbre: 0,
      released: false,
    });
    this.voices.set(`${channel}:${note}`, voice);
    return { ok: true, voice, stolen };
  }

  noteOff(channel: number, note: number): MpeVoice | null {
    const key = `${channel}:${note}`;
    const v = this.voices.get(key);
    if (!v) return null;
    const released = Object.freeze({ ...v, released: true });
    this.voices.set(key, released);
    // Released voices are kept briefly for release-velocity/expression consumers,
    // but the channel can be reclaimed on the next noteOn.
    return released;
  }

  updateExpression(channel: number, note: number, update: { readonly pitchBend?: number; readonly pressure?: number; readonly timbre?: number }): MpeVoice | null {
    const key = `${channel}:${note}`;
    const v = this.voices.get(key);
    if (!v) return null;
    const next = Object.freeze({
      ...v,
      pitchBend: update.pitchBend ?? v.pitchBend,
      pressure: update.pressure ?? v.pressure,
      timbre: update.timbre ?? v.timbre,
    });
    this.voices.set(key, next);
    return next;
  }

  /** Apply channel-wide expression from the latest note on that channel. */
  applyChannelExpression(channel: number, update: { readonly pitchBend?: number; readonly pressure?: number; readonly timbre?: number }): readonly MpeVoice[] {
    const changed: MpeVoice[] = [];
    for (const [key, v] of this.voices) {
      if (v.channel !== channel) continue;
      const next = this.updateExpression(channel, v.note, update);
      if (next) changed.push(next);
      void key;
    }
    return changed;
  }

  /** All active (unreleased) voices. */
  activeVoices(): readonly MpeVoice[] {
    return [...this.voices.values()].filter((v) => !v.released).sort((a, b) => a.channel - b.channel || a.note - b.note);
  }

  allVoices(): readonly MpeVoice[] {
    return [...this.voices.values()].sort((a, b) => a.channel - b.channel || a.note - b.note);
  }

  /** Voice termination and recovery: produce note-offs for every held note and clear state. */
  releaseAll(reason: "disconnect" | "panic" | "zone-change" = "panic"): { readonly noteOffs: readonly (readonly number[])[]; readonly released: number; readonly reason: string } {
    const noteOffs: number[][] = [];
    const held = [...this.voices.values()].filter((v) => !v.released);
    for (const v of held) {
      noteOffs.push([0x80 | v.channel, v.note, 0]);
    }
    this.voices.clear();
    return { noteOffs, released: held.length, reason };
  }

  clearReleased(): number {
    let cleared = 0;
    for (const [key, v] of [...this.voices]) {
      if (v.released) {
        this.voices.delete(key);
        cleared += 1;
      }
    }
    return cleared;
  }

  get size(): number {
    return this.voices.size;
  }
}

// ---------------------------------------------------------------------------
// MIDI 2.0 UMP seam (opaque messages; Sound owns packet representation)
// ---------------------------------------------------------------------------

export interface UmpConversionLoss {
  readonly kind: string;
  readonly description: string;
  readonly originalValue: number;
  readonly convertedValue: number;
}

export interface UmpConversionResult<TMidi1> {
  readonly messages: readonly TMidi1[];
  readonly losses: readonly UmpConversionLoss[];
  readonly notes: readonly string[];
}

/**
 * Injected codec contract matching Sound's `encodeUmp` / `decodeUmpStream` /
 * `convertToMidi10`. Connect deliberately does not re-declare UMP message
 * structs: `TMessage` is supplied by Sound at integration time.
 */
export interface UmpCodec<TMessage> {
  encode(message: TMessage): readonly number[];
  decode(words: readonly number[]): readonly TMessage[];
  /** MIDI 2.0 -> MIDI 1.0 conversion with explicit losses. */
  toMidi1?(messages: readonly TMessage[]): UmpConversionResult<unknown>;
  /** Midpoint of message kind, used only for endpoint stats, never for semantics. */
  kindOf?(message: TMessage): string;
}

export type UmpProtocol = "midi-1.0" | "midi-2.0";

export interface UmpEndpointInfo {
  readonly id: string;
  readonly name: string;
  readonly kind: MidiEndpointKind;
  readonly groups: readonly number[];
  readonly protocol: UmpProtocol;
  readonly supportsMidiCi: boolean;
  readonly supportsPropertyExchange: boolean;
}

export interface UmpEndpointState {
  readonly info: UmpEndpointInfo;
  readonly negotiatedProtocol: UmpProtocol;
  readonly negotiatedGroups: readonly number[];
  readonly independentGroups: boolean;
  readonly midiCiEnabled: boolean;
  readonly propertyExchangeEnabled: boolean;
}

export interface UmpSessionResult {
  readonly ok: boolean;
  readonly error?: string;
}

/**
 * Bounded UMP endpoint/session manager. Words are 32-bit UMP words; the codec
 * injected by the host converts them to/from Sound's expressive messages.
 */
export class UmpEndpointSession<TMessage> {
  private readonly codec: UmpCodec<TMessage>;
  private readonly sendWords: (words: readonly number[]) => Promise<UmpSessionResult>;
  private state: UmpEndpointState;
  private readonly maxWords: number;
  private inbound: TMessage[] = [];
  private losses: UmpConversionLoss[] = [];
  private wordsSent = 0;
  private wordsReceived = 0;
  private malformed = 0;
  private lastError: string | null = null;

  constructor(info: UmpEndpointInfo, codec: UmpCodec<TMessage>, sendWords: (words: readonly number[]) => Promise<UmpSessionResult>, options: { readonly maxWords?: number } = {}) {
    this.codec = codec;
    this.sendWords = sendWords;
    this.maxWords = options.maxWords ?? 262_144;
    this.state = {
      info,
      negotiatedProtocol: info.protocol,
      negotiatedGroups: [...info.groups],
      independentGroups: false,
      midiCiEnabled: info.supportsMidiCi,
      propertyExchangeEnabled: info.supportsPropertyExchange,
    };
  }

  get endpoint(): UmpEndpointState {
    return this.state;
  }

  /** Protocol negotiation is explicit and recorded; unsupported protocols are refused. */
  negotiate(request: { readonly protocol?: UmpProtocol; readonly groups?: readonly number[]; readonly independentGroups?: boolean; readonly midiCi?: boolean; readonly propertyExchange?: boolean }): UmpSessionResult {
    if (request.protocol && request.protocol !== "midi-1.0" && request.protocol !== "midi-2.0") {
      return { ok: false, error: `UNSUPPORTED_PROTOCOL: ${String(request.protocol)}` };
    }
    if (request.protocol === "midi-2.0" && this.state.info.protocol !== "midi-2.0") return { ok: false, error: "UNSUPPORTED_PROTOCOL: endpoint does not expose MIDI 2.0 groups" };
    if (request.groups) {
      for (const g of request.groups) {
        if (!Number.isInteger(g) || g < 0 || g > 15) return { ok: false, error: `INVALID_UMP: group ${String(g)} must be 0..15` };
        if (!this.state.info.groups.includes(g)) return { ok: false, error: `UNKNOWN_GROUP: endpoint has no group ${g}` };
      }
    }
    if (request.midiCi && !this.state.info.supportsMidiCi) return { ok: false, error: "MIDI_CI_UNSUPPORTED" };
    if (request.propertyExchange && !this.state.info.supportsPropertyExchange) return { ok: false, error: "PROPERTY_EXCHANGE_UNSUPPORTED" };
    this.state = Object.freeze({
      ...this.state,
      negotiatedProtocol: request.protocol ?? this.state.negotiatedProtocol,
      negotiatedGroups: Object.freeze([...(request.groups ?? this.state.negotiatedGroups)]),
      independentGroups: request.independentGroups ?? this.state.independentGroups,
      midiCiEnabled: request.midiCi ?? this.state.midiCiEnabled,
      propertyExchangeEnabled: request.propertyExchange ?? this.state.propertyExchangeEnabled,
    });
    return { ok: true };
  }

  async send(messages: readonly TMessage[]): Promise<{ readonly ok: boolean; readonly words: number; readonly error?: string }> {
    const words: number[] = [];
    try {
      for (const m of messages) {
        const w = this.codec.encode(m);
        if (!Array.isArray(w) || w.length === 0) throw new Error("codec produced no words");
        for (const word of w) {
          if (!Number.isInteger(word) || word < 0 || word > 0xffffffff) throw new Error(`invalid UMP word ${String(word)}`);
          words.push(word >>> 0);
        }
        if (words.length > this.maxWords) throw new Error(`UMP stream exceeds ${this.maxWords} words`);
      }
    } catch (err) {
      return { ok: false, words: 0, error: err instanceof Error ? err.message : String(err) };
    }
    const r = await this.sendWords(words);
    if (!r.ok) return { ok: false, words: 0, error: r.error ?? "send failed" };
    this.wordsSent += words.length;
    return { ok: true, words: words.length };
  }

  /** Feed inbound UMP words; bounded, malformed input is refused and counted. */
  receiveWords(words: readonly number[]): { readonly messages: number; readonly error?: string } {
    if (!Array.isArray(words)) return { messages: 0, error: "words must be an array" };
    if (words.length > this.maxWords) {
      this.malformed += 1;
      this.lastError = `UMP stream exceeds ${this.maxWords} words`;
      return { messages: 0, error: this.lastError };
    }
    try {
      const msgs = this.codec.decode(words);
      for (const m of msgs) {
        if (this.inbound.length >= this.maxWords) break;
        this.inbound.push(m);
      }
      this.wordsReceived += words.length;
      return { messages: msgs.length };
    } catch (err) {
      this.malformed += 1;
      this.lastError = err instanceof Error ? err.message : String(err);
      return { messages: 0, error: this.lastError };
    }
  }

  /** Explicit MIDI 2.0 -> MIDI 1.0 conversion with Sound's loss report preserved. */
  convertToMidi1(messages: readonly TMessage[]): UmpConversionResult<unknown> {
    if (!this.codec.toMidi1) {
      return { messages: [], losses: [{ kind: "codec", description: "codec does not provide MIDI 1.0 conversion", originalValue: messages.length, convertedValue: 0 }], notes: ["conversion unavailable"] };
    }
    const result = this.codec.toMidi1(messages);
    this.losses = [...this.losses, ...result.losses];
    return result;
  }

  drainInbound(limit = 256): readonly TMessage[] {
    return this.inbound.splice(0, Math.max(0, limit));
  }

  get stats(): { readonly wordsSent: number; readonly wordsReceived: number; readonly queued: number; readonly malformed: number; readonly lossesRecorded: number; readonly lastError: string | null } {
    return {
      wordsSent: this.wordsSent,
      wordsReceived: this.wordsReceived,
      queued: this.inbound.length,
      malformed: this.malformed,
      lossesRecorded: this.losses.length,
      lastError: this.lastError,
    };
  }
}

/** MIDI-CI / Property Exchange request descriptors (framing delegated to codec/transport). */
export interface MidiCiMessage {
  readonly kind: "inquiry" | "inquiryReply" | "endpointInfo" | "propertyCapabilities" | "propertyGet" | "propertySet" | "propertyReply";
  readonly mpe?: boolean;
  readonly sourceMuid?: number;
  readonly targetMuid?: number;
  readonly requestId?: string;
  readonly resource?: string;
  readonly payload?: Readonly<Record<string, string | number | boolean>>;
}

export const MIDI_CI_LIMITS = Object.freeze({ maxPropertyBytes: 512, maxTransactions: 64 });

/**
 * Minimal bounded MIDI-CI / Property Exchange transaction tracker. It holds no
 * packet representation; host codec/transport frames and delivers descriptors.
 */
export class MidiCiTracker {
  private pending = new Map<string, { readonly request: MidiCiMessage; readonly sentAtMs: number }>();
  private completed: string[] = [];
  private readonly maxTransactions: number;

  constructor(options: { readonly maxTransactions?: number } = {}) {
    this.maxTransactions = options.maxTransactions ?? MIDI_CI_LIMITS.maxTransactions;
  }

  register(request: MidiCiMessage & { readonly requestId: string }, sentAtMs: number): { readonly ok: boolean; readonly error?: string } {
    if (!request.requestId) return { ok: false, error: "requestId required" };
    if (this.pending.size >= this.maxTransactions) return { ok: false, error: `MIDI_CI transaction bound (${this.maxTransactions}) reached` };
    const payload = request.payload ? JSON.stringify(request.payload) : "";
    if (payload.length > MIDI_CI_LIMITS.maxPropertyBytes) return { ok: false, error: `property payload exceeds ${MIDI_CI_LIMITS.maxPropertyBytes} bytes` };
    this.pending.set(request.requestId, { request, sentAtMs });
    return { ok: true };
  }

  resolve(message: MidiCiMessage, nowMs: number): { readonly ok: boolean; readonly latencyMs?: number; readonly error?: string } {
    if (!message.requestId) return { ok: false, error: "requestId required" };
    const entry = this.pending.get(message.requestId);
    if (!entry) return { ok: false, error: `no pending MIDI-CI transaction '${message.requestId}'` };
    this.pending.delete(message.requestId);
    this.completed.push(message.requestId);
    if (this.completed.length > this.maxTransactions * 4) this.completed.shift();
    return { ok: true, latencyMs: Math.max(0, nowMs - entry.sentAtMs) };
  }

  expire(nowMs: number, timeoutMs: number): readonly string[] {
    const expired: string[] = [];
    for (const [id, entry] of [...this.pending]) {
      if (nowMs - entry.sentAtMs > timeoutMs) {
        this.pending.delete(id);
        expired.push(id);
      }
    }
    return expired;
  }

  get pendingCount(): number {
    return this.pending.size;
  }
}

/** Convert a MIDI 1.0 pitch bend value (0..16383) to norm bipolar [-1,1]. */
export function pitchBendToNorm(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > MIDI1_LIMITS.maxValue14) return 0;
  return (value - 8192) / 8192;
}

/** Convert an MPE/semantic note + bend to a beat-quantized RatValue helper. */
export function midiClockToBeat(ticks: number): RatValue {
  return makeRat(ticks, 24);
}
