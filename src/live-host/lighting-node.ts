/**
 * Simon Baby Connect — trusted Node host adapters for lighting transmission.
 * Node-only. Pure packet encoding and safety policy live in lighting.ts.
 */

import dgram, { type Socket } from "node:dgram";
import { promises as fs } from "node:fs";
import type { LightingProtocol, LightingTransport } from "../baby/connect/live/lighting.js";

/** UDP gateway transport for Art-Net / sACN / DDP (WLED). */
export class UdpLightingTransport implements LightingTransport {
  readonly kind: "artnet" | "sacn" | "ddp" | "wled";
  private socket: Socket | null = null;
  private readonly host: string;
  private readonly port: number;
  private sent = 0;
  private errors = 0;
  private lastError: string | null = null;

  constructor(options: { readonly protocol: "artnet" | "sacn" | "ddp" | "wled"; readonly host: string; readonly port?: number }) {
    this.kind = options.protocol;
    this.host = options.host;
    this.port = options.port ?? (options.protocol === "artnet" ? 6454 : options.protocol === "sacn" ? 5568 : 4048);
  }

  private ensureSocket(): Socket {
    if (this.socket) return this.socket;
    const socket = dgram.createSocket("udp4");
    socket.on("error", (err) => {
      this.errors += 1;
      this.lastError = err.message;
    });
    this.socket = socket;
    return socket;
  }

  async sendFrame(frame: { readonly protocol: LightingProtocol; readonly universe: number; readonly bytes: Uint8Array }): Promise<{ readonly ok: boolean; readonly error?: string }> {
    if (frame.bytes.length > 65507) return { ok: false, error: "UDP payload exceeds 65507 bytes" };
    const socket = this.ensureSocket();
    return new Promise((resolve) => {
      socket.send(Buffer.from(frame.bytes), this.port, this.host, (err) => {
        if (err) {
          this.errors += 1;
          this.lastError = err.message;
          resolve({ ok: false, error: err.message });
        } else {
          this.sent += 1;
          resolve({ ok: true });
        }
      });
    });
  }

  get stats(): { readonly sent: number; readonly errors: number; readonly lastError: string | null } {
    return { sent: this.sent, errors: this.errors, lastError: this.lastError };
  }

  async close(): Promise<void> {
    if (!this.socket) return;
    const socket = this.socket;
    this.socket = null;
    await new Promise<void>((resolve) => socket.close(() => resolve()));
  }
}

/**
 * Raw serial/device DMX adapter (Linux/device file or named pipe). DMX512
 * requires a suitable USB-DMX/RS-485 interface; this writes complete frames to
 * a host-opened character device and reports errors rather than pretending to
 * be a certified DMX controller. Hardware-unverified.
 */
export class SerialDmxTransport implements LightingTransport {
  readonly kind = "dmx512" as const;
  private handle: fs.FileHandle | null = null;
  private readonly path: string;
  private sent = 0;
  private lastError: string | null = null;

  constructor(options: { readonly path: string }) {
    this.path = options.path;
  }

  async sendFrame(frame: { readonly protocol: LightingProtocol; readonly universe: number; readonly bytes: Uint8Array }): Promise<{ readonly ok: boolean; readonly error?: string }> {
    if (frame.protocol !== "dmx512" && frame.protocol !== "artnet" && frame.protocol !== "sacn") {
      return { ok: false, error: `serial DMX cannot carry protocol '${frame.protocol}'` };
    }
    try {
      if (!this.handle) this.handle = await fs.open(this.path, "w");
      await this.handle.write(frame.bytes);
      this.sent += 1;
      return { ok: true };
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      return { ok: false, error: this.lastError };
    }
  }

  get stats(): { readonly sent: number; readonly lastError: string | null } {
    return { sent: this.sent, lastError: this.lastError };
  }

  async close(): Promise<void> {
    await this.handle?.close().catch(() => {});
    this.handle = null;
  }
}
