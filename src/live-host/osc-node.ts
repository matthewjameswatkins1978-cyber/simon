/**
 * Simon Baby Connect — trusted Node host adapter for OSC over UDP.
 * Node-only; binding, allowlists and bounds come from the pure OscEndpoint.
 */

import dgram, { type Socket } from "node:dgram";
import { OscEndpoint, type OscEndpointPolicy, type OscMessage, type OscPacket } from "../baby/connect/live/osc.js";

export interface UdpOscHostOptions {
  readonly bindHost?: string;
  readonly bindPort?: number;
  readonly policy?: OscEndpointPolicy;
  readonly maxQueue?: number;
  readonly discoveryReply?: (peer: string) => OscMessage;
}

export class UdpOscHost {
  readonly endpoint: OscEndpoint;
  private socket: Socket | null = null;
  private readonly bindHost: string;
  private readonly bindPort: number;
  private bound: { address: string; port: number } | null = null;

  constructor(options: UdpOscHostOptions = {}) {
    this.bindHost = options.bindHost ?? "127.0.0.1";
    this.bindPort = options.bindPort ?? 0;
    this.endpoint = new OscEndpoint(
      async (bytes, peer) => this.sendBytes(bytes, peer),
      options.policy ?? { allowedEndpoints: [] },
      { maxQueue: options.maxQueue, discoveryReply: options.discoveryReply }
    );
  }

  async start(): Promise<{ readonly address: string; readonly port: number }> {
    if (this.socket) throw new Error("OSC host already started");
    const socket = dgram.createSocket("udp4");
    this.socket = socket;
    socket.on("error", () => {
      // Errors surface through send/receive refusal counters; never crash the host.
    });
    socket.on("message", (msg, rinfo) => {
      this.endpoint.receive(`${rinfo.address}:${rinfo.port}`, Uint8Array.from(msg), Date.now());
    });
    await new Promise<void>((resolve, reject) => {
      socket.once("error", reject);
      socket.bind(this.bindPort, this.bindHost, () => resolve());
    });
    const address = socket.address();
    this.bound = { address: address.address, port: address.port };
    return this.bound;
  }

  private async sendBytes(bytes: Uint8Array, peer: string): Promise<{ readonly ok: boolean; readonly error?: string }> {
    if (!this.socket) return { ok: false, error: "OSC host not started" };
    const idx = peer.lastIndexOf(":");
    if (idx < 1) return { ok: false, error: `invalid peer '${peer}'` };
    const host = peer.slice(0, idx);
    const port = Number(peer.slice(idx + 1));
    if (!Number.isInteger(port) || port < 1 || port > 65535) return { ok: false, error: `invalid peer port in '${peer}'` };
    return new Promise((resolve) => {
      this.socket!.send(Buffer.from(bytes), port, host, (err) => {
        if (err) resolve({ ok: false, error: err.message });
        else resolve({ ok: true });
      });
    });
  }

  /** Send an OSC packet through the pure endpoint policy. */
  async send(packet: OscPacket, peer: string): Promise<{ readonly ok: boolean; readonly error?: string }> {
    return this.endpoint.send(packet, peer);
  }

  get address(): { readonly address: string; readonly port: number } | null {
    return this.bound;
  }

  async close(): Promise<void> {
    if (!this.socket) return;
    const socket = this.socket;
    this.socket = null;
    await new Promise<void>((resolve) => socket.close(() => resolve()));
  }
}
