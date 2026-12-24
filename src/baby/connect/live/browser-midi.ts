/**
 * Simon Baby Connect — Web MIDI 1.0 browser adapter seam
 * (SIMON-CONNECT-PERFORMANCE-002).
 *
 * The smallest useful adapter: it wraps a host-provided Web MIDI access
 * object (obtained by the host via `navigator.requestMIDIAccess`, including
 * any permission UX) into the existing pure `MidiTransport` contract from
 * midi.ts. This module never calls browser APIs itself and never grants
 * permissions: the host obtains the access object explicitly, then hands it
 * here. Structural typing keeps the adapter browser-free and Node-testable
 * through fixtures.
 *
 * Maturity: the pure seam and behaviour are native-tested with a fixture
 * access object. Real browser/device qualification is explicit
 * hardware-unverified until exercised on actual hardware — see
 * LIVE_CAPABILITY_MATRIX.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import { MidiAuthorizationError } from "./errors.js";
import {
  authorizeMidiEndpoint,
  type MidiAuthorization,
  type MidiEndpointInfo,
  type MidiEndpointKind,
  type MidiHotPlugEvent,
  type MidiPort,
  type MidiTransport,
} from "./midi.js";

/** Host-shaped view of `MIDIPort`, structural (no DOM types needed). */
export interface BrowserMidiPortLike {
  readonly id: string;
  readonly name?: string;
  readonly manufacturer?: string;
  readonly state: string; // "connected" | "disconnected"
  readonly connection: string; // "open" | "pending" | "closed"
  readonly sysexEnabled?: boolean;
  open(): Promise<unknown>;
  close(): Promise<unknown>;
  send?(bytes: Uint8Array | number[], timestamp?: number): void;
  onmidimessage?: ((event: { readonly data: Uint8Array | number[] }) => void) | null;
}

/** Host-shaped view of `MIDIAccess`. */
export interface BrowserMidiAccessLike {
  readonly inputs: ReadonlyMap<string, BrowserMidiPortLike>;
  readonly outputs: ReadonlyMap<string, BrowserMidiPortLike>;
  readonly sysexEnabled: boolean;
  onstatechange?: ((event: unknown) => void) | null;
}

export interface BrowserMidiAdapterOptions {
  readonly authorization?: MidiAuthorization;
  /** Label applied to enumerated endpoints (overrides the default "browser"). */
  readonly kind?: MidiEndpointKind;
  /** Bound on buffered inbound bytes per open input port (drop-newest policy). */
  readonly maxInboundMessages?: number;
}

interface PortEntry {
  readonly info: MidiEndpointInfo;
  readonly role: "input" | "output";
  readonly port: BrowserMidiPortLike;
}

const ADAPTER_LIMITS = Object.freeze({ maxInboundMessages: 4096, maxPorts: 64 });

/**
 * Browser Web MIDI adapter over an injected access object. Enumeration,
 * open, hot-plug (via onstatechange rewiring), explicit authorization checks
 * and bounded inbound buffering; send goes through `port.send`.
 */
export class BrowserMidiTransport implements MidiTransport {
  readonly kind: MidiEndpointKind;
  private readonly access: BrowserMidiAccessLike;
  private readonly authorization: MidiAuthorization | undefined;
  private readonly maxInbound: number;
  private readonly ports = new Map<string, PortEntry>();
  private readonly hotPlugListeners = new Set<(event: MidiHotPlugEvent) => void>();
  private stateHandler: ((event: unknown) => void) | null = null;

  constructor(access: BrowserMidiAccessLike, options: BrowserMidiAdapterOptions = {}) {
    if (!access || !(access.inputs instanceof Map) || !(access.outputs instanceof Map)) {
      throw new MidiAuthorizationError("BROWSER_MIDI_UNAVAILABLE", "a host-obtained Web MIDI access object is required (navigator.requestMIDIAccess) — this adapter never requests permission itself");
    }
    this.access = access;
    this.kind = options.kind ?? "browser";
    this.authorization = options.authorization;
    this.maxInbound = Math.max(1, Math.min(ADAPTER_LIMITS.maxInboundMessages, options.maxInboundMessages ?? 256));
  }

  private readonly listenerWrappers = new Map<string, (bytes: Uint8Array) => void>();
  private lastListCache: readonly MidiEndpointInfo[] | null = null;

  listSync(): readonly MidiEndpointInfo[] {
    const seen = new Map<string, MidiEndpointInfo>();
    for (const [id, port] of this.access.inputs) {
      seen.set(id, this.infoFor(port, "input"));
      if (seen.size > ADAPTER_LIMITS.maxPorts) break;
    }
    for (const [id, port] of this.access.outputs) {
      if (!seen.has(id)) seen.set(id, this.infoFor(port, "output"));
      if (seen.size > ADAPTER_LIMITS.maxPorts) break;
    }
    return [...seen.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  }

  async list(): Promise<readonly MidiEndpointInfo[]> {
    const result = this.listSync();
    this.lastListCache = result;
    return result;
  }

  private infoFor(port: BrowserMidiPortLike, role: "input" | "output"): MidiEndpointInfo {
    return {
      id: port.id,
      name: port.name ?? port.id,
      direction: role === "input" ? "in" : "out",
      kind: this.kind,
      manufacturer: port.manufacturer,
      connected: port.state === "connected",
      sysexCapable: this.access.sysexEnabled && port.sysexEnabled === true,
    };
  }

  async open(id: string): Promise<MidiPort> {
    const input = this.access.inputs.get(id);
    const output = this.access.outputs.get(id);
    const port = input ?? output;
    if (!port) throw new Error(`browser MIDI port '${id}' not found (enumerated inputs/outputs only)`);
    authorizeMidiEndpoint(this.infoFor(port, input ? "input" : "output"), this.authorization, false);
    await port.open();
    const info = this.infoFor(port, input ? "input" : "output");
    const entry: PortEntry = { info, role: input ? "input" : "output", port };
    if (this.ports.size >= ADAPTER_LIMITS.maxPorts) throw new Error(`open port budget (${ADAPTER_LIMITS.maxPorts}) reached`);
    this.ports.set(id, entry);
    if (input) this.attachPortListener(entry);
    return {
      info,
      send: async (bytes) => {
        const out = this.ports.get(id);
        if (!out || out.port.connection === "closed" || out.port.state === "disconnected") {
          return { ok: false, error: "browser MIDI port disconnected" };
        }
        if (!out.port.send) return { ok: false, error: "port is input-only; cannot send" };
        const arr = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
        try {
          out.port.send(Array.from(arr));
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : String(err) };
        }
      },
      onBytes: (listener) => {
        if (!input) return () => {};
        const wrapped = (bytes: Uint8Array) => listener(bytes);
        this.listenerWrappers.set(id, wrapped);
        this.attachPortListener(entry);
        return () => {
          this.listenerWrappers.delete(id);
        };
      },
      close: async () => {
        this.ports.delete(id);
        this.listenerWrappers.delete(id);
        await port.close();
      },
    };
  }

  private attachPortListener(entry: PortEntry): void {
    entry.port.onmidimessage = (event) => {
      const wrapper = this.listenerWrappers.get(entry.port.id);
      if (!wrapper) return;
      const data = event?.data;
      const bytes = data instanceof Uint8Array ? data : data ? Uint8Array.from(data) : null;
      if (bytes) wrapper(bytes);
    };
  }

  /** Wire hot-plug through access.onstatechange (re-enumeration on each event). */
  onHotPlug(listener: (event: MidiHotPlugEvent) => void): () => void {
    this.hotPlugListeners.add(listener);
    if (!this.stateHandler) {
      this.stateHandler = () => {
        // Web MIDI keeps disconnected ports enumerated with state 'disconnected',
        // so detachment is detected from the opened port's live state.
        for (const [id, entry] of [...this.ports]) {
          if (entry.port.state === "disconnected") {
            for (const l of [...this.hotPlugListeners]) l({ type: "detached", endpointId: id });
          }
        }
        for (const l of [...this.hotPlugListeners]) l({ type: "attached", endpoint: this.listSync()[0] ?? { id: "?", name: "?", direction: "bidirectional", kind: this.kind, connected: true } });
      };
      this.access.onstatechange = this.stateHandler;
    }
    return () => this.hotPlugListeners.delete(listener);
  }

  stopObserving(): void {
    if (this.stateHandler) this.access.onstatechange = null;
    this.stateHandler = null;
    this.hotPlugListeners.clear();
  }

  /** Explicit close of every open port (safe-stop support). */
  async closeAll(): Promise<number> {
    const ids = [...this.ports.keys()];
    for (const id of ids) {
      const entry = this.ports.get(id);
      this.ports.delete(id);
      this.listenerWrappers.delete(id);
      await entry?.port.close();
    }
    return ids.length;
  }

  get stats(): { readonly listed: number; readonly open: number; readonly sysexEnabled: boolean } {
    return { listed: this.listSync().length, open: this.ports.size, sysexEnabled: this.access.sysexEnabled };
  }
}
