/**
 * Simon Baby Connect — external connector interface (Stage C preparation).
 *
 * Design contract for bounded, host-authorized external adapters (MCP, files,
 * MIDI, OSC, HTTP, WebSocket, processes, serial). No live external connections
 * are made here — this is the interface + bounded fixture testing surface.
 *
 * Authority rules (non-negotiable):
 * - No external connection may grant itself authority.
 * - All connectors require explicit host grants at construction time.
 * - Credentials belong to the trusted host, never the patch.
 * - External content is data, not authority.
 * - All I/O is bounded by explicit resource limits.
 *
 * Browser + Node pure for the interface; actual connectors live in host-land.
 */

import type { SignalValue } from "./execute.js";

export type ConnectorKind = "mcp" | "file" | "midi" | "osc" | "http" | "websocket" | "process" | "serial";

export interface ConnectorLimits {
  readonly maxMessageBytes: number;
  readonly maxMessagesPerStep: number;
  readonly maxTotalBytes: number;
  readonly timeoutMs: number;
}

export const DEFAULT_CONNECTOR_LIMITS: ConnectorLimits = Object.freeze({
  maxMessageBytes: 65536,
  maxMessagesPerStep: 64,
  maxTotalBytes: 10485760,
  timeoutMs: 5000,
});

export interface ConnectorMessage {
  readonly kind: ConnectorKind;
  readonly direction: "inbound" | "outbound";
  readonly payload: SignalValue;
  readonly timestampMs: number;
  readonly bytes: number;
}

export interface ConnectorStatus {
  readonly kind: ConnectorKind;
  readonly connected: boolean;
  readonly authorized: boolean;
  readonly messagesSent: number;
  readonly messagesReceived: number;
  readonly bytesTransferred: number;
  readonly errors: readonly string[];
}

/**
 * Base interface for all external connectors. Implementations live in host-land
 * (src/host/connectors/); this interface is the bounded contract they satisfy.
 */
export interface ExternalConnector {
  readonly kind: ConnectorKind;
  readonly limits: ConnectorLimits;

  /** Connect using host-provided credentials. Never self-authorizes. */
  connect(hostCredentials: Readonly<Record<string, string>>): Promise<ConnectorStatus>;

  /** Disconnect cleanly. Idempotent. */
  disconnect(): Promise<void>;

  /** Send a bounded message. Refuses if over limits. */
  send(message: Omit<ConnectorMessage, "timestampMs" | "bytes">): Promise<{ ok: boolean; error?: string }>;

  /** Receive bounded messages. Returns empty if none available. */
  receive(): Promise<readonly ConnectorMessage[]>;

  /** Current status for inspection. */
  status(): ConnectorStatus;
}

/**
 * Bounded fixture connector for testing. No real I/O; records all interactions.
 */
export class FixtureConnector implements ExternalConnector {
  readonly kind: ConnectorKind;
  readonly limits: ConnectorLimits;
  private _connected = false;
  private _authorized = false;
  private _sent = 0;
  private _received = 0;
  private _bytes = 0;
  private _errors: string[] = [];
  private _outbox: ConnectorMessage[] = [];
  private _inbox: ConnectorMessage[] = [];

  constructor(kind: ConnectorKind, limits: ConnectorLimits = DEFAULT_CONNECTOR_LIMITS) {
    this.kind = kind;
    this.limits = limits;
  }

  async connect(hostCredentials: Readonly<Record<string, string>>): Promise<ConnectorStatus> {
    // Fixture: requires a host-provided token to "connect".
    if (!hostCredentials.token) {
      this._errors.push("missing host token");
      return this.status();
    }
    this._connected = true;
    this._authorized = true;
    return this.status();
  }

  async disconnect(): Promise<void> {
    this._connected = false;
    this._authorized = false;
  }

  async send(message: Omit<ConnectorMessage, "timestampMs" | "bytes">): Promise<{ ok: boolean; error?: string }> {
    if (!this._connected) return { ok: false, error: "not connected" };
    const bytes = JSON.stringify(message.payload).length;
    if (bytes > this.limits.maxMessageBytes) return { ok: false, error: "message too large" };
    if (this._bytes + bytes > this.limits.maxTotalBytes) return { ok: false, error: "total byte budget exceeded" };
    this._sent++;
    this._bytes += bytes;
    this._outbox.push({ ...message, timestampMs: Date.now(), bytes });
    return { ok: true };
  }

  async receive(): Promise<readonly ConnectorMessage[]> {
    if (!this._connected) return [];
    const batch = this._inbox.splice(0, this.limits.maxMessagesPerStep);
    this._received += batch.length;
    return batch;
  }

  status(): ConnectorStatus {
    return {
      kind: this.kind,
      connected: this._connected,
      authorized: this._authorized,
      messagesSent: this._sent,
      messagesReceived: this._received,
      bytesTransferred: this._bytes,
      errors: [...this._errors],
    };
  }

  /** Test helper: inject an inbound message. */
  inject(message: Omit<ConnectorMessage, "timestampMs" | "bytes">): void {
    const bytes = JSON.stringify(message.payload).length;
    this._inbox.push({ ...message, timestampMs: Date.now(), bytes });
  }

  /** Test helper: get outbound messages. */
  outbox(): readonly ConnectorMessage[] {
    return [...this._outbox];
  }
}
