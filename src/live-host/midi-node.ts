/**
 * Simon Baby Connect — trusted Node host adapters for live MIDI I/O.
 *
 * Node-only (never imported by src/core, src/host or src/baby). Provides:
 * - VirtualMidiTransport (reuses the pure virtual endpoint pair)
 * - LinuxAlsaMidiTransport: raw ALSA sequencer-less /dev/snd/midiC*D* file I/O
 * - WindowsWinMidiTransport: WinMM bridge via bundled PowerShell/C# helper
 *
 * Hardware paths are implemented but NOT hardware-tested in this environment;
 * they fail closed and report errors rather than silently pretending success.
 */

import { promises as fs, existsSync, watch, type FSWatcher } from "node:fs";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  VirtualMidiEndpoint,
  VirtualMidiTransport,
  type MidiEndpointInfo,
  type MidiHotPlugEvent,
  type MidiPort,
  type MidiTransport,
} from "../baby/connect/live/midi.js";

export { VirtualMidiEndpoint, VirtualMidiTransport };

function validateBytes(bytes: readonly number[] | Uint8Array): void {
  for (const b of bytes) {
    if (!Number.isInteger(b) || b < 0 || b > 0xff) throw new Error(`invalid MIDI byte ${String(b)}`);
  }
}

/** Linux/Raspberry Pi raw ALSA MIDI device adapter (OS endpoints). */
export class LinuxAlsaMidiTransport implements MidiTransport {
  readonly kind = "os" as const;
  private readonly deviceDir: string;
  private readonly pollMs: number;
  private readonly ports = new Map<string, { close(): Promise<void> }>();
  private readonly hotPlug = new Set<(event: MidiHotPlugEvent) => void>();
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private known = new Map<string, MidiEndpointInfo>();
  private watcher: FSWatcher | null = null;

  constructor(options: { readonly deviceDir?: string; readonly pollMs?: number } = {}) {
    this.deviceDir = options.deviceDir ?? "/dev/snd";
    this.pollMs = options.pollMs ?? 1000;
  }

  async list(): Promise<readonly MidiEndpointInfo[]> {
    let names: string[];
    try {
      names = await fs.readdir(this.deviceDir);
    } catch {
      return [];
    }
    const out: MidiEndpointInfo[] = [];
    for (const name of names) {
      const m = /^midiC(\d+)D(\d+)$/.exec(name);
      if (!m) continue;
      const id = join(this.deviceDir, name);
      out.push({
        id,
        name: `ALSA raw MIDI C${m[1]}D${m[2]} (${name})`,
        direction: "bidirectional",
        kind: "os",
        connected: true,
      });
    }
    return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  async open(id: string): Promise<MidiPort> {
    const listed = await this.list();
    const info = listed.find((e) => e.id === id);
    if (!info) throw new Error(`ALSA MIDI endpoint '${id}' not found`);
    const handle = await fs.open(id, "r+");
    const listeners = new Set<(bytes: Uint8Array) => void>();
    const stream = handle.createReadStream({ autoClose: false, highWaterMark: 256 });
    let closed = false;
    stream.on("data", (chunk: Buffer) => {
      if (closed) return;
      const bytes = Uint8Array.from(chunk);
      // ALSA raw MIDI delivers raw bytes; deliver each chunk to listeners.
      for (const l of [...listeners]) l(bytes);
    });
    stream.on("error", () => {
      // Device removal: stop reading; host observes silence/close.
    });
    const port: MidiPort = {
      info,
      async send(bytes) {
        if (closed) return { ok: false, error: "endpoint closed" };
        try {
          validateBytes(bytes);
          await handle.write(Buffer.from(bytes as Uint8Array | readonly number[]));
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : String(err) };
        }
      },
      onBytes(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      async close() {
        if (closed) return;
        closed = true;
        listeners.clear();
        stream.destroy();
        await handle.close().catch(() => {});
      },
    };
    this.ports.set(`${id}`, { close: () => port.close() });
    return port;
  }

  onHotPlug(listener: (event: MidiHotPlugEvent) => void): () => void {
    this.hotPlug.add(listener);
    this.ensureWatchers();
    return () => {
      this.hotPlug.delete(listener);
      if (this.hotPlug.size === 0) this.stopWatchers();
    };
  }

  private ensureWatchers(): void {
    if (this.pollTimer === null) {
      this.list().then((list) => {
        for (const e of list) this.known.set(e.id, e);
      }).catch(() => {});
      this.pollTimer = setInterval(() => void this.poll(), this.pollMs);
      this.pollTimer.unref?.();
    }
    if (this.watcher === null && existsSync(this.deviceDir)) {
      try {
        this.watcher = watch(this.deviceDir, () => void this.poll());
        this.watcher.on("error", () => {});
      } catch {
        // Polling still covers hot-plug when watching is unavailable.
      }
    }
  }

  private async poll(): Promise<void> {
    const next = new Map<string, MidiEndpointInfo>();
    for (const e of await this.list()) next.set(e.id, e);
    for (const [id, e] of next) if (!this.known.has(id)) for (const l of [...this.hotPlug]) l({ type: "attached", endpoint: e });
    for (const id of this.known.keys()) if (!next.has(id)) {
      const p = this.ports.get(id);
      if (p) {
        await p.close().catch(() => {});
        this.ports.delete(id);
      }
      for (const l of [...this.hotPlug]) l({ type: "detached", endpointId: id });
    }
    this.known = next;
  }

  private stopWatchers(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.watcher?.close();
    this.watcher = null;
  }

  async close(): Promise<void> {
    this.stopWatchers();
    for (const p of this.ports.values()) await p.close().catch(() => {});
    this.ports.clear();
  }
}

/** Windows WinMM bridge adapter (spawns bundled PowerShell/C# helper). */
export class WindowsWinMidiTransport implements MidiTransport {
  readonly kind = "os" as const;
  private readonly scriptPath: string;
  private bridge: ChildProcessWithoutNullStreams | null = null;
  private buffer = "";
  private nextRequestId = 1;
  private pending = new Map<number, (value: unknown) => void>();
  private readonly openPorts = new Map<string, { listeners: Set<(bytes: Uint8Array) => void>; close(): Promise<void> }>();
  private readonly hotPlug = new Set<(event: MidiHotPlugEvent) => void>();

  constructor(options: { readonly scriptPath?: string; readonly requestTimeoutMs?: number } = {}) {
    // Resolution order (no caller-cwd dependence, release repair F02):
    // 1. explicit option; 2. beside this module (packaged dist/live-host/bridges);
    // 3. this package's own src tree, located via module URL (walks up to repo root),
    // never process.cwd().
    const beside = join(dirname(fileURLToPath(import.meta.url)), "bridges", "winmm-midi-bridge.ps1");
    const moduleRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
    const source = join(moduleRoot, "src", "live-host", "bridges", "winmm-midi-bridge.ps1");
    this.scriptPath = options.scriptPath ?? (existsSync(beside) ? beside : existsSync(source) ? source : beside);
    const timeout = options.requestTimeoutMs;
    this.requestTimeoutMs = typeof timeout === 'number' && Number.isFinite(timeout) && timeout > 0 ? timeout : 10000;
  }

  private ensureBridge(): ChildProcessWithoutNullStreams {
    if (this.bridge) return this.bridge;
    const child = spawn("pwsh", ["-NoProfile", "-NonInteractive", "-File", this.scriptPath], { stdio: ["pipe", "pipe", "pipe"] });
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      this.buffer += chunk;
      let idx: number;
      while ((idx = this.buffer.indexOf("\n")) >= 0) {
        const line = this.buffer.slice(0, idx).trim();
        this.buffer = this.buffer.slice(idx + 1);
        if (!line) continue;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(line) as Record<string, unknown>;
        } catch {
          continue;
        }
        if (typeof msg.reqId === "number") {
          const resolve = this.pending.get(msg.reqId);
          if (resolve) {
            this.pending.delete(msg.reqId);
            resolve(msg);
          }
        } else if (msg.event === "midi" && typeof msg.data === "string") {
          const portId = String(msg.port);
          const port = this.openPorts.get(portId);
          if (port) {
            const bytes = Buffer.from(msg.data, "hex");
            for (const l of [...port.listeners]) l(Uint8Array.from(bytes));
          }
        } else if (msg.event === "attach" || msg.event === "detach") {
          for (const l of [...this.hotPlug]) {
            if (msg.event === "attach") l({ type: "attached", endpoint: msg.endpoint as MidiEndpointInfo });
            else l({ type: "detached", endpointId: String(msg.endpointId) });
          }
        }
      }
    });
    child.on("exit", () => {
      for (const resolve of this.pending.values()) resolve({ ok: false, error: "WinMM bridge exited" });
      this.pending.clear();
      this.bridge = null;
    });
    this.bridge = child;
    return child;
  }

  /** Bounded request timeout; requests carry an independent reqId so an endpoint
   * string payload (`id`) can never collide with the correlation field.
   * setRequestTimeoutMs(ms) adjusts it for host-owned bounded waiting. */
  private requestTimeoutMs: number;
  setRequestTimeoutMs(ms: number): void {
    if (Number.isFinite(ms) && ms > 0) this.requestTimeoutMs = ms;
  }

  async request(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const child = this.ensureBridge();
    const reqId = this.nextRequestId++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const pending = this.pending.get(reqId);
        if (pending) {
          this.pending.delete(reqId);
          pending({ ok: false, error: `WinMM bridge request timeout after ${this.requestTimeoutMs}ms (cmd ${String(payload.cmd ?? "?")})` });
        }
      }, this.requestTimeoutMs);
      this.pending.set(reqId, (v) => {
        clearTimeout(timer);
        resolve(v as Record<string, unknown>);
      });
      // reqId is written LAST-wins-proof: it is a distinct key, never shadowed by payload fields.
      child.stdin.write(`${JSON.stringify({ cmd: payload.cmd, ...payload, reqId })}\n`);
    });
  }

  async list(): Promise<readonly MidiEndpointInfo[]> {
    if (process.platform !== "win32") return [];
    if (!existsSync(this.scriptPath)) return [];
    const reply: Record<string, unknown> = await this.request({ cmd: "list" }).catch(() => ({ ok: false }));
    const endpoints = reply["endpoints"];
    if (reply["ok"] !== true || !Array.isArray(endpoints)) return [];
    return endpoints as MidiEndpointInfo[];
  }

  async open(id: string): Promise<MidiPort> {
    const reply = await this.request({ cmd: "open", id });
    if (reply.ok !== true) throw new Error(String(reply.error ?? `cannot open MIDI endpoint '${id}'`));
    const listeners = new Set<(bytes: Uint8Array) => void>();
    const handle = {
      listeners,
      close: async () => {
        listeners.clear();
        this.openPorts.delete(id);
        await this.request({ cmd: "close", id }).catch(() => {});
      },
    };
    this.openPorts.set(id, handle);
    const transport = this;
    return {
      info: (reply["info"] as MidiEndpointInfo) ?? { id, name: id, direction: "bidirectional", kind: "os", connected: true },
      async send(bytes) {
        validateBytes(bytes);
        const r = await transport.request({ cmd: "send", id, data: Buffer.from(bytes as Uint8Array | readonly number[]).toString("hex") }).catch((e: unknown) => ({ ok: false, error: String(e) }));
        return r["ok"] === true ? { ok: true } : { ok: false, error: String(r["error"] ?? "send failed") };
      },
      onBytes(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      close: () => handle.close(),
    };
  }

  onHotPlug(listener: (event: MidiHotPlugEvent) => void): () => void {
    this.hotPlug.add(listener);
    return () => this.hotPlug.delete(listener);
  }

  async close(): Promise<void> {
    for (const id of [...this.openPorts.keys()]) await this.request({ cmd: "close", id }).catch(() => {});
    this.openPorts.clear();
    this.bridge?.kill();
    this.bridge = null;
  }
}

/** Platform dispatch: chooses OS MIDI transport on Windows/Linux, else virtual only. */
export function createOsMidiTransport(): MidiTransport | null {
  if (process.platform === "linux") return new LinuxAlsaMidiTransport();
  if (process.platform === "win32") {
    const beside = join(dirname(fileURLToPath(import.meta.url)), "bridges", "winmm-midi-bridge.ps1");
    const moduleRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
    const source = join(moduleRoot, "src", "live-host", "bridges", "winmm-midi-bridge.ps1");
    const script = existsSync(beside) ? beside : existsSync(source) ? source : beside;
    if (existsSync(script)) return new WindowsWinMidiTransport({ scriptPath: script });
  }
  return null;
}
