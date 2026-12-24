/**
 * Simon Baby Connect — semantic lighting abstraction and protocol encoders.
 *
 * Representative connectors: DMX512 slot frame + Art-Net + sACN/E1.31 + DDP
 * (WLED-compatible addressable LEDs). Network/DMX byte transmission lives in
 * the host adapter (`src/live-host/lighting-node.ts`); this module is pure.
 *
 * Safety posture:
 * - Lasers, pyrotechnics and hazardous moving machinery are refused outright.
 * - Strobe is disabled unless an explicit operator override enables it within
 *   a bounded Hz limit; scenes never enable strobe by default.
 * - Output limits, blackout and operator override are always available.
 * - Disconnection behaviour is explicit per rig (`hold` | `safe` | `zero`).
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { LightingSafetyError } from "./errors.js";

export type LightingProtocol = "dmx512" | "artnet" | "sacn" | "ddp" | "wled";

export type FixtureKind = "dimmer" | "par" | "wash" | "moving_head" | "led_pixel" | "display" | "unknown";

const FORBIDDEN_KINDS = new Set(["laser", "pyrotechnic", "hazardous_moving_machinery", "fire", "pyro"]);

export interface FixtureChannelLayout {
  readonly intensity?: number;
  readonly red?: number;
  readonly green?: number;
  readonly blue?: number;
  readonly white?: number;
  readonly pan?: number;
  readonly tilt?: number;
  readonly panFine?: number;
  readonly tiltFine?: number;
}

export interface FixtureCapabilities {
  readonly dimmer: boolean;
  readonly color: boolean;
  readonly position: boolean;
  readonly strobe: boolean;
  readonly maxStrobeHz: number;
}

export interface FixtureDefinition {
  readonly id: string;
  readonly name: string;
  readonly kind: FixtureKind;
  readonly protocol: LightingProtocol;
  readonly universe: number;
  readonly address: number; // 1-based DMX address or DDP pixel index
  readonly channels: FixtureChannelLayout;
  readonly capabilities: FixtureCapabilities;
  readonly groupIds: readonly string[];
  /** Per-fixture output limit (norm [0,1]). */
  readonly maxOutput: number;
  /** Safe level written on disconnect/blackout for dimming fixtures. */
  readonly safeIntensity: number;
}

export interface FixtureState {
  readonly intensity: number; // [0,1]
  readonly color?: { readonly r: number; readonly g: number; readonly b: number; readonly w?: number };
  readonly position?: { readonly panDeg: number; readonly tiltDeg: number };
  readonly transitionMs?: number;
  readonly strobeHz?: number;
}

export interface SceneCue {
  readonly id: string;
  readonly fixtures: Readonly<Record<string, FixtureState>>;
  readonly transitionMs?: number;
}

export interface FixtureGroup {
  readonly id: string;
  readonly fixtureIds: readonly string[];
}

export type DisconnectPolicy = "hold" | "safe" | "zero";

export interface LightingRigOptions {
  readonly fixtures: readonly FixtureDefinition[];
  readonly groups?: readonly FixtureGroup[];
  readonly cues?: readonly SceneCue[];
  readonly masterLimit?: number;
  readonly disconnectPolicy?: DisconnectPolicy;
  /** Disconnect timeout before policy applies (ms). */
  readonly disconnectTimeoutMs?: number;
  /** Explicit operator override allowing bounded strobe (default false). */
  readonly allowStrobe?: boolean;
}

export const LIGHTING_LIMITS = Object.freeze({
  maxFixtures: 512,
  maxUniverseSlots: 512,
  maxUniverses: 64,
  maxStrobeHz: 25,
  maxDdpPixels: 480,
});

export function validateFixtureDefinition(def: FixtureDefinition): void {
  if (!def.id || !def.name) throw new LightingSafetyError("INVALID_FIXTURE", "fixture id and name are required");
  const kind = String(def.kind).toLowerCase();
  if (FORBIDDEN_KINDS.has(kind)) {
    throw new LightingSafetyError("FORBIDDEN_FIXTURE", `fixture kind '${def.kind}' is excluded from this commission`);
  }
  if (!Number.isInteger(def.universe) || def.universe < 0 || def.universe >= LIGHTING_LIMITS.maxUniverses) {
    throw new LightingSafetyError("INVALID_FIXTURE", `universe must be 0..${LIGHTING_LIMITS.maxUniverses - 1}`);
  }
  if (!Number.isInteger(def.address) || def.address < 0) throw new LightingSafetyError("INVALID_FIXTURE", "address must be a non-negative integer");
  if (!(def.maxOutput >= 0 && def.maxOutput <= 1)) throw new LightingSafetyError("INVALID_FIXTURE", "maxOutput must be in [0,1]");
  if (!(def.safeIntensity >= 0 && def.safeIntensity <= 1)) throw new LightingSafetyError("INVALID_FIXTURE", "safeIntensity must be in [0,1]");
  if (def.capabilities && def.capabilities.maxStrobeHz > LIGHTING_LIMITS.maxStrobeHz) {
    throw new LightingSafetyError("INVALID_FIXTURE", `maxStrobeHz exceeds safety bound ${LIGHTING_LIMITS.maxStrobeHz}`);
  }
}

function clampNorm(v: number, label: string): number {
  if (!Number.isFinite(v)) throw new LightingSafetyError("INVALID_LEVEL", `${label} must be finite`);
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function channelByte(value: number, limit: number): number {
  const clamped = Math.max(0, Math.min(1, value * limit));
  return Math.round(clamped * 255);
}

/** Convert a semantic fixture state to DMX slots for that fixture (address 1-based). */
export function fixtureToDmxSlots(def: FixtureDefinition, state: FixtureState, options: { readonly masterLimit: number; readonly allowStrobe?: boolean; readonly operatorStrobeHz?: number }): { readonly address: number; readonly slots: readonly number[]; readonly warnings: readonly string[] } {
  validateFixtureDefinition(def);
  const warnings: string[] = [];
  const limit = Math.max(0, Math.min(def.maxOutput, options.masterLimit));
  const intensity = clampNorm(state.intensity, "intensity");
  if (state.strobeHz !== undefined && state.strobeHz > 0) {
    if (options.allowStrobe !== true) {
      warnings.push(`strobe refused on '${def.id}': disabled by default (operator override required)`);
    } else if (!def.capabilities.strobe) {
      warnings.push(`strobe ignored on '${def.id}': fixture has no strobe capability`);
    } else if (state.strobeHz > Math.min(def.capabilities.maxStrobeHz, LIGHTING_LIMITS.maxStrobeHz)) {
      warnings.push(`strobe rate clamped to safety limit`);
    }
  }
  const slots: number[] = [];
  const base = def.channels;
  const maxChannel = Math.max(
    base.intensity ?? -1,
    base.red ?? -1,
    base.green ?? -1,
    base.blue ?? -1,
    base.white ?? -1,
    base.pan ?? -1,
    base.tilt ?? -1,
    base.panFine ?? -1,
    base.tiltFine ?? -1
  );
  if (maxChannel < 0) throw new LightingSafetyError("INVALID_FIXTURE", `fixture '${def.id}' declares no channels`);
  const arr = new Array<number>(maxChannel + 1).fill(0);
  if (base.intensity !== undefined) arr[base.intensity] = channelByte(intensity, limit);
  if (state.color) {
    if (base.red !== undefined) arr[base.red] = channelByte(clampNorm(state.color.r, "color.r"), limit * intensity);
    if (base.green !== undefined) arr[base.green] = channelByte(clampNorm(state.color.g, "color.g"), limit * intensity);
    if (base.blue !== undefined) arr[base.blue] = channelByte(clampNorm(state.color.b, "color.b"), limit * intensity);
    if (base.white !== undefined) arr[base.white] = channelByte(clampNorm(state.color.w ?? 0, "color.w"), limit * intensity);
  }
  if (state.position) {
    const pan = ((state.position.panDeg % 360) + 360) % 360;
    const tilt = ((state.position.tiltDeg % 360) + 360) % 360;
    if (base.pan !== undefined) arr[base.pan] = Math.round((pan / 360) * 255);
    if (base.tilt !== undefined) arr[base.tilt] = Math.round((tilt / 360) * 255);
    if (base.panFine !== undefined) arr[base.panFine] = Math.round((((pan / 360) * 255) % 1) * 255);
    if (base.tiltFine !== undefined) arr[base.tiltFine] = Math.round((((tilt / 360) * 255) % 1) * 255);
  }
  return { address: def.address, slots: arr, warnings };
}

/** Build a 513-byte DMX512 packet: start code 0 + 512 slots. */
export function encodeDmx512Frame(slots: readonly number[] | Uint8Array, startCode = 0): Uint8Array {
  if (!Number.isInteger(startCode) || startCode < 0 || startCode > 255) throw new LightingSafetyError("INVALID_DMX", "start code must be 0..255");
  if (slots.length > LIGHTING_LIMITS.maxUniverseSlots) throw new LightingSafetyError("INVALID_DMX", `DMX universe supports at most ${LIGHTING_LIMITS.maxUniverseSlots} slots`);
  for (const s of slots) {
    if (!Number.isInteger(s) || s < 0 || s > 255) throw new LightingSafetyError("INVALID_DMX", `slot value out of range: ${String(s)}`);
  }
  const out = new Uint8Array(513);
  out[0] = startCode;
  out.set(slots, 1);
  return out;
}

/** Art-Net 4 ArtDmx packet (little-endian OpDmx, big-endian ProtVer). */
export function encodeArtNetDmx(universe: number, slots: readonly number[] | Uint8Array, options: { readonly sequence?: number; readonly physical?: number } = {}): Uint8Array {
  if (!Number.isInteger(universe) || universe < 0 || universe > 0x7fff) throw new LightingSafetyError("INVALID_ARTNET", "universe must be 0..32767");
  if (slots.length === 0 || slots.length > 512 || slots.length % 2 !== 0) throw new LightingSafetyError("INVALID_ARTNET", "ArtDmx requires an even slot count 2..512");
  if (slots.length > 512) throw new LightingSafetyError("INVALID_ARTNET", "slot count exceeds 512");
  for (const s of slots) if (!Number.isInteger(s) || s < 0 || s > 255) throw new LightingSafetyError("INVALID_ARTNET", "slot out of range");
  const out = new Uint8Array(18 + slots.length);
  const header = "Art-Net\0";
  for (let i = 0; i < header.length; i++) out[i] = header.charCodeAt(i);
  // OpDmx = 0x5000 little-endian
  out[8] = 0x00;
  out[9] = 0x50;
  // ProtVer 14 big-endian
  out[10] = 0x00;
  out[11] = 14;
  out[12] = (options.sequence ?? 0) & 0xff;
  out[13] = options.physical ?? 0;
  out[14] = universe & 0xff; // SubUni
  out[15] = (universe >> 8) & 0x7f; // Net
  const len = slots.length;
  out[16] = (len >> 8) & 0xff;
  out[17] = len & 0xff;
  out.set(slots, 18);
  return out;
}

export interface SacnSource {
  readonly cid: Uint8Array; // 16 bytes
  readonly name: string;
}

/** sACN / ANSI E1.31 Data Packet (universe 1-based in the wire field). */
export function encodeSacnDataPacket(universe: number, slots: readonly number[] | Uint8Array, source: SacnSource, options: { readonly sequence?: number; readonly priority?: number; readonly sourceName?: string } = {}): Uint8Array {
  if (!Number.isInteger(universe) || universe < 1 || universe > 63999) throw new LightingSafetyError("INVALID_SACN", "sACN universe must be 1..63999");
  if (!(source.cid instanceof Uint8Array) || source.cid.length !== 16) throw new LightingSafetyError("INVALID_SACN", "CID must be 16 bytes");
  if (slots.length === 0 || slots.length > 512) throw new LightingSafetyError("INVALID_SACN", "sACN slots must be 1..512");
  for (const s of slots) if (!Number.isInteger(s) || s < 0 || s > 255) throw new LightingSafetyError("INVALID_SACN", "slot out of range");
  const name = (options.sourceName ?? source.name ?? "").slice(0, 63);
  const count = slots.length;
  const out = new Uint8Array(125 + count);
  // Root layer: preamble 0x0010, postamble 0x0000
  out[0] = 0x00; out[1] = 0x10; out[2] = 0x00; out[3] = 0x00;
  // ACN Packet Identifier "ASC-E1.17\0\0\0"
  const acn = [0x41, 0x53, 0x43, 0x2d, 0x45, 0x31, 0x2e, 0x31, 0x37, 0x00, 0x00, 0x00];
  out.set(acn, 4);
  const total = out.length;
  // ACN flags & length fields span from their own offset to the packet end.
  const rootLen = total - 16;
  out[16] = (0x7000 | rootLen) >> 8;
  out[17] = (0x7000 | rootLen) & 0xff;
  // 4-byte vector V1 = 0x00000004 at 18
  out[18] = 0x00; out[19] = 0x00; out[20] = 0x00; out[21] = 0x04;
  out.set(source.cid, 22);
  // Framing layer at 38
  const frameLen = total - 38;
  out[38] = (0x7000 | frameLen) >> 8;
  out[39] = (0x7000 | frameLen) & 0xff;
  // vector V1 = 0x00000002 at 40
  out[40] = 0x00; out[41] = 0x00; out[42] = 0x00; out[43] = 0x02;
  for (let i = 0; i < 64; i++) out[44 + i] = i < name.length ? name.charCodeAt(i) : 0;
  out[108] = options.priority ?? 100;
  out[109] = 0x00; // sync address
  out[110] = (options.sequence ?? 0) & 0xff;
  out[111] = 0x00; // options
  // Universe 2 bytes big-endian at 112
  out[112] = (universe >> 8) & 0xff;
  out[113] = universe & 0xff;
  // DMP layer at 114
  const dmpLen = total - 114;
  out[114] = (0x7000 | dmpLen) >> 8;
  out[115] = (0x7000 | dmpLen) & 0xff;
  out[116] = 0x02; // vector
  out[117] = 0xa1; // address & data type
  out[118] = 0x00; out[119] = 0x00; // first property address
  out[120] = 0x00; out[121] = 0x01; // address increment
  // property value count = count + 1 (start code included)
  out[122] = ((count + 1) >> 8) & 0xff;
  out[123] = (count + 1) & 0xff;
  out[124] = 0x00; // DMX start code
  out.set(slots, 125);
  return out;
}

/** DDP (Distributed Display Protocol, WLED-compatible) RGB pixel packet. */
export function encodeDdpPacket(pixels: readonly (readonly [number, number, number])[], options: { readonly sequence?: number; readonly offset?: number } = {}): Uint8Array {
  if (pixels.length === 0 || pixels.length > LIGHTING_LIMITS.maxDdpPixels) throw new LightingSafetyError("INVALID_DDP", `DDP packets support 1..${LIGHTING_LIMITS.maxDdpPixels} pixels`);
  const len = pixels.length * 3;
  const out = new Uint8Array(12 + len);
  out[0] = 0x44; out[1] = 0x44; out[2] = 0x50; // "DDP"
  out[3] = 0x40; // version 1 (bits 7-6 = 01)
  out[4] = (((options.sequence ?? 0) & 0x0f) << 4) | 0x01; // sequence + RGB data type
  out[5] = 0x01; // destination id (default)
  const offset = options.offset ?? 0;
  out[6] = (offset >> 24) & 0xff;
  out[7] = (offset >> 16) & 0xff;
  out[8] = (offset >> 8) & 0xff;
  out[9] = offset & 0xff;
  out[10] = (len >> 8) & 0xff;
  out[11] = len & 0xff;
  let pos = 12;
  for (const p of pixels) {
    for (const c of p) {
      if (!Number.isInteger(c) || c < 0 || c > 255) throw new LightingSafetyError("INVALID_DDP", "pixel component must be 0..255");
      out[pos++] = c;
    }
  }
  return out;
}

export interface UniverseFrame {
  readonly universe: number;
  readonly slots: Uint8Array; // 512
}

export interface LightingTransport {
  readonly kind: "simulated" | "dmx512" | "artnet" | "sacn" | "ddp" | "wled";
  sendFrame(frame: { readonly protocol: LightingProtocol; readonly universe: number; readonly bytes: Uint8Array; readonly slots?: Uint8Array; readonly pixels?: readonly (readonly [number, number, number])[] }): Promise<{ readonly ok: boolean; readonly error?: string }>;
}

/** In-memory transport for tests and previews (records frames). */
export class SimulatedLightingTransport implements LightingTransport {
  readonly kind = "simulated" as const;
  readonly sent: { protocol: LightingProtocol; universe: number; bytes: Uint8Array }[] = [];
  failNext = false;
  private calls = 0;

  async sendFrame(frame: { readonly protocol: LightingProtocol; readonly universe: number; readonly bytes: Uint8Array }): Promise<{ readonly ok: boolean; readonly error?: string }> {
    this.calls += 1;
    if (this.failNext) {
      this.failNext = false;
      return { ok: false, error: "simulated transport failure" };
    }
    this.sent.push(frame);
    return { ok: true };
  }

  get count(): number {
    return this.calls;
  }
}

interface FadeTrack {
  readonly from: FixtureState;
  readonly to: FixtureState;
  readonly startMs: number;
  readonly durationMs: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixState(a: FixtureState, b: FixtureState, t: number): FixtureState {
  if (t >= 1) return b;
  const color = a.color || b.color
    ? {
        r: lerp(a.color?.r ?? 0, b.color?.r ?? 0, t),
        g: lerp(a.color?.g ?? 0, b.color?.g ?? 0, t),
        b: lerp(a.color?.b ?? 0, b.color?.b ?? 0, t),
        w: lerp(a.color?.w ?? 0, b.color?.w ?? 0, t),
      }
    : undefined;
  const position = a.position || b.position
    ? {
        panDeg: lerp(a.position?.panDeg ?? 0, b.position?.panDeg ?? 0, t),
        tiltDeg: lerp(a.position?.tiltDeg ?? 0, b.position?.tiltDeg ?? 0, t),
      }
    : undefined;
  return { intensity: lerp(a.intensity, b.intensity, t), color, position };
}

/**
 * Semantic lighting rig: fixtures/groups, scene recall/fades, cue scheduling,
 * preview, blackout, operator override, output limits and disconnect behaviour.
 */
export class LightingRig {
  private readonly fixtures = new Map<string, FixtureDefinition>();
  private readonly groups = new Map<string, FixtureGroup>();
  private readonly cues = new Map<string, SceneCue>();
  private readonly transport: LightingTransport;
  private readonly masterLimit: number;
  private readonly disconnectPolicy: DisconnectPolicy;
  private readonly disconnectTimeoutMs: number;
  private readonly allowStrobe: boolean;
  private masterOverride = 1;
  private blackedOut = false;
  private connected = true;
  private disconnectedAtMs: number | null = null;
  private current = new Map<string, FixtureState>();
  private fades = new Map<string, FadeTrack>();
  private readonly baseStates = new Map<string, FixtureState>();
  private lastHostMs = 0;
  private framesSent = 0;
  private warnings: string[] = [];
  private sequence = 0;

  constructor(options: LightingRigOptions, transport: LightingTransport = new SimulatedLightingTransport()) {
    if (options.fixtures.length > LIGHTING_LIMITS.maxFixtures) throw new LightingSafetyError("LIGHTING_LIMIT", `at most ${LIGHTING_LIMITS.maxFixtures} fixtures`);
    for (const f of options.fixtures) {
      validateFixtureDefinition(f);
      if (this.fixtures.has(f.id)) throw new LightingSafetyError("INVALID_FIXTURE", `duplicate fixture id '${f.id}'`);
      this.fixtures.set(f.id, f);
      this.current.set(f.id, { intensity: 0 });
      this.baseStates.set(f.id, { intensity: 0 });
    }
    for (const g of options.groups ?? []) {
      for (const id of g.fixtureIds) if (!this.fixtures.has(id)) throw new LightingSafetyError("INVALID_GROUP", `group '${g.id}' references unknown fixture '${id}'`);
      this.groups.set(g.id, g);
    }
    for (const c of options.cues ?? []) {
      for (const id of Object.keys(c.fixtures)) if (!this.fixtures.has(id)) throw new LightingSafetyError("INVALID_CUE", `cue '${c.id}' references unknown fixture '${id}'`);
      this.cues.set(c.id, c);
    }
    this.transport = transport;
    this.masterLimit = Math.max(0, Math.min(1, options.masterLimit ?? 1));
    this.disconnectPolicy = options.disconnectPolicy ?? "safe";
    this.disconnectTimeoutMs = options.disconnectTimeoutMs ?? 500;
    this.allowStrobe = options.allowStrobe === true;
  }

  listFixtures(): readonly FixtureDefinition[] {
    return [...this.fixtures.values()];
  }

  listCues(): readonly string[] {
    return [...this.cues.keys()];
  }

  /** Operator override: master level and optional strobe authorization. */
  operatorOverride(update: { readonly master?: number; readonly blackout?: boolean }): void {
    if (update.master !== undefined) {
      if (!Number.isFinite(update.master) || update.master < 0 || update.master > 1) throw new LightingSafetyError("INVALID_OVERRIDE", "master must be in [0,1]");
      this.masterOverride = update.master;
    }
    if (update.blackout !== undefined) this.blackedOut = update.blackout;
  }

  blackout(): void {
    // Operator override: output is zeroed while programmed state is preserved
    // so clearing a momentary blackout restores the last cue safely.
    this.blackedOut = true;
  }

  clearBlackout(): void {
    this.blackedOut = false;
  }

  /** Connection state updates from the host adapter; disconnect policy applies after timeout. */
  setConnected(connected: boolean, nowMs: number): void {
    this.connected = connected;
    if (!connected) {
      this.disconnectedAtMs = nowMs;
    } else {
      this.disconnectedAtMs = null;
    }
  }

  /** Recall a cue/scene with an optional fade (ms). */
  applyCue(cueId: string, nowMs: number, transitionMs?: number): { readonly ok: true } | { readonly ok: false; readonly code: "UNKNOWN_CUE"; readonly message: string } {
    const cue = this.cues.get(cueId);
    if (!cue) return { ok: false, code: "UNKNOWN_CUE", message: `no cue '${cueId}'` };
    const duration = transitionMs ?? cue.transitionMs ?? 0;
    for (const [id, start] of this.current) {
      const target = cue.fixtures[id] ?? { intensity: 0 };
      if (duration > 0) {
        this.fades.set(id, { from: start, to: target, startMs: nowMs, durationMs: duration });
      } else {
        this.current.set(id, target);
        this.fades.delete(id);
      }
      this.baseStates.set(id, target);
    }
    this.blackedOut = false;
    return { ok: true };
  }

  /** Apply a live state to a fixture or group (no cue required). */
  setFixture(fixtureId: string, state: FixtureState): void {
    if (!this.fixtures.has(fixtureId)) throw new LightingSafetyError("UNKNOWN_FIXTURE", `no fixture '${fixtureId}'`);
    this.current.set(fixtureId, state);
    this.baseStates.set(fixtureId, state);
    this.fades.delete(fixtureId);
  }

  setGroup(groupId: string, state: FixtureState): void {
    const group = this.groups.get(groupId);
    if (!group) throw new LightingSafetyError("UNKNOWN_GROUP", `no group '${groupId}'`);
    for (const id of group.fixtureIds) this.setFixture(id, state);
  }

  /** Preview a scene/cue as semantic fixture states without sending any frames. */
  previewCue(cueId: string): Readonly<Record<string, FixtureState>> {
    const cue = this.cues.get(cueId);
    if (!cue) throw new LightingSafetyError("UNKNOWN_CUE", `no cue '${cueId}'`);
    const out: Record<string, FixtureState> = {};
    for (const id of this.fixtures.keys()) out[id] = cue.fixtures[id] ?? { intensity: 0 };
    return out;
  }

  /** Advance fades to `nowMs` and compute semantic fixture states (no send). */
  computeStates(nowMs: number): Readonly<Record<string, FixtureState>> {
    this.lastHostMs = nowMs;
    if (!this.connected && this.disconnectedAtMs !== null && nowMs - this.disconnectedAtMs >= this.disconnectTimeoutMs) {
      for (const id of this.fixtures.keys()) {
        const def = this.fixtures.get(id)!;
        if (this.disconnectPolicy === "safe") this.current.set(id, { intensity: def.safeIntensity });
        else if (this.disconnectPolicy === "zero") this.current.set(id, { intensity: 0 });
        this.fades.delete(id);
      }
    }
    for (const [id, fade] of [...this.fades]) {
      const t = fade.durationMs <= 0 ? 1 : Math.min(1, Math.max(0, (nowMs - fade.startMs) / fade.durationMs));
      this.current.set(id, mixState(fade.from, fade.to, t));
      if (t >= 1) this.fades.delete(id);
    }
    if (this.blackedOut) {
      const out: Record<string, FixtureState> = {};
      for (const id of this.fixtures.keys()) out[id] = { intensity: 0 };
      return out;
    }
    const limit = this.masterLimit * this.masterOverride;
    const out: Record<string, FixtureState> = {};
    for (const id of this.fixtures.keys()) {
      const st = this.current.get(id) ?? { intensity: 0 };
      out[id] = { ...st, intensity: st.intensity * limit };
    }
    return out;
  }

  /**
   * Render and transmit one frame for all universes. Frames are encoded per the
   * rig's protocol and bounded; transport failures mark the rig disconnected.
   */
  async renderFrame(nowMs: number): Promise<{ readonly ok: boolean; readonly frames: number; readonly warnings: readonly string[] }> {
    const states = this.computeStates(nowMs);
    const warnings: string[] = [];
    // Group by protocol/universe.
    const byProtocolUniverse = new Map<string, { protocol: LightingProtocol; universe: number; slots: Map<number, number>; pixels: Map<number, [number, number, number]> }>();
    for (const def of this.fixtures.values()) {
      const key = `${def.protocol}:${def.universe}`;
      let entry = byProtocolUniverse.get(key);
      if (!entry) {
        entry = { protocol: def.protocol, universe: def.universe, slots: new Map(), pixels: new Map() };
        byProtocolUniverse.set(key, entry);
      }
      const st = states[def.id] ?? { intensity: 0 };
      if (def.protocol === "ddp" || def.protocol === "wled") {
        const c = st.color ?? { r: st.intensity, g: st.intensity, b: st.intensity };
        const limit = Math.max(0, Math.min(def.maxOutput, this.masterLimit * this.masterOverride));
        entry.pixels.set(def.address, [Math.round(clampNorm(c.r, "r") * limit * 255), Math.round(clampNorm(c.g, "g") * limit * 255), Math.round(clampNorm(c.b, "b") * limit * 255)]);
      } else {
        const rendered = fixtureToDmxSlots(def, st, { masterLimit: this.masterLimit * this.masterOverride, allowStrobe: this.allowStrobe });
        warnings.push(...rendered.warnings);
        for (let i = 0; i < rendered.slots.length; i++) {
          const absolute = def.address + i; // addresses are 1-based on input
          if (absolute < 1 || absolute > LIGHTING_LIMITS.maxUniverseSlots) {
            warnings.push(`fixture '${def.id}' slot ${absolute} outside universe`);
            continue;
          }
          entry.slots.set(absolute - 1, rendered.slots[i]!);
        }
      }
    }
    let frames = 0;
    this.sequence = (this.sequence + 1) & 0x0f;
    for (const entry of byProtocolUniverse.values()) {
      let bytes: Uint8Array;
      if (entry.protocol === "ddp" || entry.protocol === "wled") {
        const indices = [...entry.pixels.keys()].sort((a, b) => a - b);
        if (indices.length === 0) continue;
        const maxIdx = indices[indices.length - 1]!;
        const ordered: [number, number, number][] = [];
        for (let i = 0; i <= maxIdx; i++) ordered.push(entry.pixels.get(i) ?? [0, 0, 0]);
        bytes = encodeDdpPacket(ordered, { sequence: this.sequence });
      } else {
        const slots = new Uint8Array(LIGHTING_LIMITS.maxUniverseSlots);
        for (const [slot, value] of entry.slots) slots[slot] = value;
        if (entry.protocol === "dmx512") bytes = encodeDmx512Frame(slots);
        else if (entry.protocol === "artnet") bytes = encodeArtNetDmx(entry.universe, slots, { sequence: this.sequence });
        else if (entry.protocol === "sacn") {
          const cid = new Uint8Array(16);
          cid[0] = 0x53; cid[1] = 0x49; cid[2] = 0x4d; cid[3] = 0x4f; cid[4] = 0x4e; // stable "SIMON" prefix
          bytes = encodeSacnDataPacket(Math.max(1, entry.universe), slots, { cid, name: "SIMON Connect" }, { sequence: this.sequence });
        } else {
          bytes = encodeDmx512Frame(slots);
        }
      }
      const r = await this.transport.sendFrame({ protocol: entry.protocol, universe: entry.universe, bytes });
      if (!r.ok) {
        this.setConnected(false, nowMs);
        warnings.push(`transport failure: ${r.error ?? "unknown"}`);
        break;
      }
      frames += 1;
    }
    this.framesSent += frames;
    this.warnings = warnings;
    return { ok: this.connected, frames, warnings };
  }

  get stats(): { readonly framesSent: number; readonly connected: boolean; readonly fixtures: number; readonly masterLimit: number; readonly masterOverride: number; readonly blackedOut: boolean; readonly warnings: readonly string[] } {
    return { framesSent: this.framesSent, connected: this.connected, fixtures: this.fixtures.size, masterLimit: this.masterLimit, masterOverride: this.masterOverride, blackedOut: this.blackedOut, warnings: [...this.warnings] };
  }
}
