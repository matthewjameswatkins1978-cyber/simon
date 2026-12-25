/**
 * Simon Baby Connect — Node host audio adapter (file-backed and virtual).
 *
 * Native real-time device backends (WASAPI/ALSA/PipeWire/JACK/Core Audio) are
 * NOT implemented in this zero-dependency build; the adapter contract in
 * `src/baby/connect/live/audio.ts` is ready for a compiled host bridge
 * (miniaudio candidate) and requires real-device qualification before any
 * live-latency claim. This module provides deterministic file/virtual I/O for
 * testing and offline monitoring through host-owned buffers.
 */

import { promises as fs } from "node:fs";
import {
  HostAudioRingBuffer,
  VirtualAudioHost,
  negotiateAudioFormat,
  type AudioBackend,
  type AudioBlockCallback,
  type AudioDeviceInfo,
  type AudioFormat,
  type AudioHostAdapter,
  type AudioHostMetrics,
  type AudioHostPort,
} from "../baby/connect/live/audio.js";

/** PCM16 WAV reader/writer for the Node file-backed audio host (bounded). */
export function decodeWavPcm16(bytes: Uint8Array): { readonly sampleRate: number; readonly channels: number; readonly frames: number; readonly planes: readonly Float32Array[] } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 44) throw new Error("WAV too short");
  const tag = (offset: number) => String.fromCharCode(bytes[offset]!, bytes[offset + 1]!, bytes[offset + 2]!, bytes[offset + 3]!);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("not a RIFF/WAVE file");
  let offset = 12;
  let sampleRate = 0;
  let channels = 0;
  let bits = 0;
  let dataStart = -1;
  let dataLength = 0;
  while (offset + 8 <= bytes.byteLength) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    if (id === "fmt ") {
      const format = view.getUint16(offset + 8, true);
      if (format !== 1) throw new Error(`unsupported WAV format ${format} (PCM16 only)`);
      channels = view.getUint16(offset + 10, true);
      sampleRate = view.getUint32(offset + 12, true);
      bits = view.getUint16(offset + 22, true);
      if (bits !== 16) throw new Error(`unsupported WAV bit depth ${bits} (PCM16 only)`);
    } else if (id === "data") {
      dataStart = offset + 8;
      dataLength = Math.min(size, bytes.byteLength - dataStart);
      break;
    }
    offset += 8 + size + (size & 1);
  }
  if (dataStart < 0 || channels < 1 || channels > 64) throw new Error("WAV missing data chunk or invalid channels");
  const frames = Math.floor(dataLength / (2 * channels));
  const planes = Array.from({ length: channels }, () => new Float32Array(frames));
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      const v = view.getInt16(dataStart + (i * channels + c) * 2, true);
      planes[c]![i] = v / 32768;
    }
  }
  return { sampleRate, channels, frames, planes };
}

/** File-backed audio host: deterministic block pulls from a WAV fixture. */
export class FileAudioHost implements AudioHostAdapter {
  readonly backend: AudioBackend = "file";
  private readonly path: string;
  private device: AudioDeviceInfo | null = null;

  constructor(options: { readonly path: string }) {
    this.path = options.path;
  }

  async listDevices(): Promise<readonly AudioDeviceInfo[]> {
    const bytes = await fs.readFile(this.path);
    const wav = decodeWavPcm16(Uint8Array.from(bytes));
    const info: AudioDeviceInfo = {
      id: `file:${this.path}`,
      name: `WAV file ${this.path} (offline fixture)`,
      backend: "file",
      direction: "input",
      channelsIn: wav.channels,
      channelsOut: wav.channels,
      sampleRates: [wav.sampleRate],
      bufferFrames: [64, 128, 256, 512, 1024],
      supportsLoopback: false,
      supportsDcCoupling: false,
      isVirtual: true,
    };
    this.device = info;
    return [info];
  }

  async open(deviceId: string, format: AudioFormat): Promise<AudioHostPort> {
    if (!this.device) await this.listDevices();
    if (!this.device || deviceId !== this.device.id) throw new Error(`file audio device '${deviceId}' not found`);
    const neg = negotiateAudioFormat(this.device, format);
    if (!neg.ok) throw new Error(`${neg.code}: ${neg.message}`);
    const wavBytes = await fs.readFile(this.path);
    const wav = decodeWavPcm16(Uint8Array.from(wavBytes));
    const negotiated = neg.format;
    let offset = 0;
    let running = false;
    let callback: AudioBlockCallback | null = null;
    const metrics = {
      inputLatencyFrames: 0,
      outputLatencyFrames: 0,
      measuredLatencyMs: 0,
      dropouts: 0,
      xruns: 0,
      callbacks: 0,
      lastCallbackMs: 0,
      maxCallbackMs: 0,
    } satisfies Record<keyof AudioHostMetrics, number>;
    const port: AudioHostPort & { pullBlock(hostMs: number): readonly Float32Array[]; readonly done: boolean } = {
      device: this.device,
      format: negotiated,
      loopback: false,
      async start(cb: AudioBlockCallback): Promise<void> {
        callback = cb;
        running = true;
      },
      async stop(): Promise<void> {
        running = false;
      },
      metrics: () => ({ ...metrics }),
      async close(): Promise<void> {
        running = false;
        callback = null;
      },
      pullBlock(hostMs: number): readonly Float32Array[] {
        if (!running || !callback) throw new Error("file audio port is not started");
        const inPlanes = Array.from({ length: negotiated.channelsIn }, (_, c) => {
          const out = new Float32Array(negotiated.bufferFrames);
          for (let i = 0; i < out.length; i++) out[i] = offset + i < wav.frames ? (wav.planes[c]?.[offset + i] ?? 0) : 0;
          return out;
        });
        const outPlanes = Array.from({ length: negotiated.channelsOut }, () => new Float32Array(negotiated.bufferFrames));
        const t0 = performance.now();
        callback(inPlanes, outPlanes, negotiated.bufferFrames, hostMs);
        const elapsed = performance.now() - t0;
        metrics.callbacks += 1;
        metrics.lastCallbackMs = elapsed;
        metrics.maxCallbackMs = Math.max(metrics.maxCallbackMs, elapsed);
        offset += negotiated.bufferFrames;
        return outPlanes;
      },
      get done(): boolean {
        return offset >= wav.frames;
      },
    };
    return port;
  }
}

export { HostAudioRingBuffer, VirtualAudioHost, negotiateAudioFormat };
