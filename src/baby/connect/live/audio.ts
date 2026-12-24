/**
 * Simon Baby Connect — live audio host contract.
 *
 * Audio never travels through the SIMON interpreter. Host adapters own device
 * I/O and pass fixed-size blocks through bounded host-owned buffers; this module
 * defines the portable contract: device discovery, format negotiation, channel
 * routing, monitoring/loopback capability, bounded ring buffers, and measured
 * latency/dropout reporting.
 *
 * Backend investigation (WASAPI, ALSA, PipeWire/JACK, Core Audio, Web Audio /
 * AudioWorklet, miniaudio) is documented in docs/SIMON-CONNECT-LIVE-001.md.
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

export type AudioBackend = "wasapi" | "alsa" | "pipewire" | "jack" | "coreaudio" | "webaudio" | "miniaudio" | "file" | "virtual";

export type AudioDirection = "input" | "output" | "duplex";

export interface AudioDeviceInfo {
  readonly id: string;
  readonly name: string;
  readonly backend: AudioBackend;
  readonly direction: AudioDirection;
  readonly channelsIn: number;
  readonly channelsOut: number;
  readonly sampleRates: readonly number[];
  readonly bufferFrames: readonly number[];
  readonly supportsLoopback: boolean;
  readonly supportsDcCoupling: boolean;
  readonly isVirtual: boolean;
}

export interface AudioFormat {
  readonly sampleRate: number;
  readonly channelsIn: number;
  readonly channelsOut: number;
  readonly bufferFrames: number;
}

export type AudioNegotiation =
  | { readonly ok: true; readonly format: AudioFormat; readonly fallbacksUsed: readonly string[] }
  | { readonly ok: false; readonly code: "UNSUPPORTED_SAMPLE_RATE" | "UNSUPPORTED_BUFFER_SIZE" | "UNSUPPORTED_CHANNELS" | "INVALID_REQUEST"; readonly message: string };

export function negotiateAudioFormat(device: AudioDeviceInfo, requested: Partial<AudioFormat>): AudioNegotiation {
  const sampleRate = requested.sampleRate ?? device.sampleRates[0];
  const bufferFrames = requested.bufferFrames ?? device.bufferFrames[0];
  const channelsIn = requested.channelsIn ?? device.channelsIn;
  const channelsOut = requested.channelsOut ?? device.channelsOut;
  if (sampleRate === undefined || bufferFrames === undefined) {
    return { ok: false, code: "INVALID_REQUEST", message: "device advertises no usable default format" };
  }
  if (!device.sampleRates.includes(sampleRate)) {
    return { ok: false, code: "UNSUPPORTED_SAMPLE_RATE", message: `sampleRate ${sampleRate} not supported (${device.sampleRates.join(",")})` };
  }
  if (!device.bufferFrames.includes(bufferFrames)) {
    return { ok: false, code: "UNSUPPORTED_BUFFER_SIZE", message: `bufferFrames ${bufferFrames} not supported (${device.bufferFrames.join(",")})` };
  }
  if (!Number.isInteger(channelsIn) || channelsIn < 0 || channelsIn > device.channelsIn || !Number.isInteger(channelsOut) || channelsOut < 0 || channelsOut > device.channelsOut) {
    return { ok: false, code: "UNSUPPORTED_CHANNELS", message: `requested ${channelsIn}in/${channelsOut}out exceeds device ${device.channelsIn}in/${device.channelsOut}out` };
  }
  return { ok: true, format: { sampleRate, channelsIn, channelsOut, bufferFrames }, fallbacksUsed: [] };
}

export interface ChannelRoute {
  readonly sourceChannel: number;
  readonly destinationChannel: number;
  readonly gain: number; // linear, finite, bounded by host limit
}

export const AUDIO_LIMITS = Object.freeze({
  maxChannels: 64,
  maxBufferFrames: 16384,
  minSampleRate: 8000,
  maxSampleRate: 192000,
  maxGain: 4,
});

export function validateRoutes(routes: readonly ChannelRoute[], format: AudioFormat): { readonly ok: true } | { readonly ok: false; readonly code: string; readonly message: string } {
  for (const r of routes) {
    if (!Number.isInteger(r.sourceChannel) || r.sourceChannel < 0 || r.sourceChannel >= Math.max(format.channelsIn, format.channelsOut)) {
      return { ok: false, code: "INVALID_ROUTE", message: `source channel ${r.sourceChannel} out of range` };
    }
    if (!Number.isInteger(r.destinationChannel) || r.destinationChannel < 0 || r.destinationChannel >= Math.max(format.channelsIn, format.channelsOut)) {
      return { ok: false, code: "INVALID_ROUTE", message: `destination channel ${r.destinationChannel} out of range` };
    }
    if (!Number.isFinite(r.gain) || Math.abs(r.gain) > AUDIO_LIMITS.maxGain) {
      return { ok: false, code: "INVALID_GAIN", message: `gain ${r.gain} outside ±${AUDIO_LIMITS.maxGain}` };
    }
  }
  return { ok: true };
}

export interface AudioHostMetrics {
  /** Host-measured input latency in frames (0 if no input). */
  readonly inputLatencyFrames: number;
  readonly outputLatencyFrames: number;
  readonly measuredLatencyMs: number;
  readonly dropouts: number;
  readonly xruns: number;
  readonly callbacks: number;
  readonly lastCallbackMs: number;
  readonly maxCallbackMs: number;
}

/**
 * Fixed-capacity host-owned planar ring buffer. Pre-allocates every array so a
 * real-time callback can read/write without allocation or logging.
 */
export class HostAudioRingBuffer {
  readonly channels: number;
  readonly capacity: number;
  private readonly planes: Float32Array[];
  private readIndex = 0;
  private writeIndex = 0;
  private count = 0;
  private overflows = 0;
  private underflows = 0;

  constructor(channels: number, capacity: number) {
    if (!Number.isInteger(channels) || channels < 1 || channels > AUDIO_LIMITS.maxChannels) {
      throw new Error(`INVALID_AUDIO: channels must be 1..${AUDIO_LIMITS.maxChannels}, got ${String(channels)}`);
    }
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > AUDIO_LIMITS.maxBufferFrames) {
      throw new Error(`INVALID_AUDIO: capacity must be 1..${AUDIO_LIMITS.maxBufferFrames}, got ${String(capacity)}`);
    }
    this.channels = channels;
    this.capacity = capacity;
    this.planes = Array.from({ length: channels }, () => new Float32Array(capacity));
  }

  get available(): number {
    return this.count;
  }

  get free(): number {
    return this.capacity - this.count;
  }

  get stats(): { readonly overflows: number; readonly underflows: number } {
    return { overflows: this.overflows, underflows: this.underflows };
  }

  /** Push planar block; returns frames actually written (bounded, drops newest on overflow). */
  push(input: readonly Float32Array[]): number {
    const frames = Math.min(input[0]?.length ?? 0, this.free);
    if ((input[0]?.length ?? 0) > frames) this.overflows += (input[0]?.length ?? 0) - frames;
    for (let i = 0; i < frames; i++) {
      const slot = (this.writeIndex + i) % this.capacity;
      for (let c = 0; c < this.channels; c++) {
        const src = input[c];
        this.planes[c]![slot] = src ? (src[i] ?? 0) : 0;
      }
    }
    this.writeIndex = (this.writeIndex + frames) % this.capacity;
    this.count += frames;
    return frames;
  }

  /** Read planar block into provided arrays; returns frames read (zeros fill underflow). */
  pull(frames: number, output?: readonly Float32Array[]): { readonly frames: number; readonly planes: readonly Float32Array[] } {
    const want = Math.max(0, Math.min(frames, this.capacity));
    const planes = output ?? this.planes.map(() => new Float32Array(want));
    const got = Math.min(want, this.count);
    if (got < want) this.underflows += want - got;
    for (let i = 0; i < want; i++) {
      if (i < got) {
        const slot = (this.readIndex + i) % this.capacity;
        for (let c = 0; c < this.channels; c++) {
          if (planes[c]) planes[c]![i] = this.planes[c]![slot]!;
        }
      } else {
        for (let c = 0; c < this.channels; c++) if (planes[c]) planes[c]![i] = 0;
      }
    }
    this.readIndex = (this.readIndex + got) % this.capacity;
    this.count -= got;
    return { frames: want, planes };
  }

  reset(): void {
    this.readIndex = 0;
    this.writeIndex = 0;
    this.count = 0;
  }
}

export interface AudioBlockCallback {
  /** Real-time safe contract: no interpreter, no allocation, no logging. */
  (inbound: readonly Float32Array[], outbound: readonly Float32Array[], frames: number, hostMs: number): void;
}

export interface AudioHostAdapter {
  readonly backend: AudioBackend;
  listDevices(): Promise<readonly AudioDeviceInfo[]>;
  open(deviceId: string, format: AudioFormat, options?: { readonly loopback?: boolean }): Promise<AudioHostPort>;
}

export interface AudioHostPort {
  readonly device: AudioDeviceInfo;
  readonly format: AudioFormat;
  readonly loopback: boolean;
  start(callback: AudioBlockCallback): Promise<void>;
  stop(): Promise<void>;
  metrics(): AudioHostMetrics;
  close(): Promise<void>;
}

/**
 * Virtual audio host for fixtures and the vertical slice. Runs deterministic
 * block processing at supplied host timestamps; clearly labelled virtual.
 */
export class VirtualAudioHost implements AudioHostAdapter {
  readonly backend: AudioBackend = "virtual";
  readonly devices: readonly AudioDeviceInfo[];

  constructor(devices?: readonly AudioDeviceInfo[]) {
    this.devices = devices ?? [
      {
        id: "virtual.duplex",
        name: "Virtual SIMON Duplex (fixture, not hardware)",
        backend: "virtual",
        direction: "duplex",
        channelsIn: 2,
        channelsOut: 2,
        sampleRates: [44100, 48000, 96000],
        bufferFrames: [64, 128, 256, 512, 1024],
        supportsLoopback: true,
        supportsDcCoupling: false,
        isVirtual: true,
      },
    ];
  }

  async listDevices(): Promise<readonly AudioDeviceInfo[]> {
    return [...this.devices];
  }

  async open(deviceId: string, format: AudioFormat): Promise<AudioHostPort> {
    const device = this.devices.find((d) => d.id === deviceId);
    if (!device) throw new Error(`audio device '${deviceId}' not found`);
    const neg = negotiateAudioFormat(device, format);
    if (!neg.ok) throw new Error(`${neg.code}: ${neg.message}`);
    const negotiated = neg.format;
    let callback: AudioBlockCallback | null = null;
    let running = false;
    let metrics: AudioHostMetrics = {
      inputLatencyFrames: negotiated.bufferFrames,
      outputLatencyFrames: negotiated.bufferFrames,
      measuredLatencyMs: (negotiated.bufferFrames * 2 / negotiated.sampleRate) * 1000,
      dropouts: 0,
      xruns: 0,
      callbacks: 0,
      lastCallbackMs: 0,
      maxCallbackMs: 0,
    };
    return {
      device,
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
      // Test/demo helper: process deterministic frames.
      process(inbound: readonly Float32Array[], hostMs: number): readonly Float32Array[] {
        if (!running || !callback) throw new Error("audio port is not started");
        const outbound = Array.from({ length: negotiated.channelsOut }, () => new Float32Array(negotiated.bufferFrames));
        const t0 = Date.now();
        const safeIn = Array.from({ length: negotiated.channelsIn }, (_, c) => inbound[c] ?? new Float32Array(negotiated.bufferFrames));
        callback(safeIn, outbound, negotiated.bufferFrames, hostMs);
        const elapsed = Date.now() - t0;
        metrics = {
          ...metrics,
          callbacks: metrics.callbacks + 1,
          lastCallbackMs: elapsed,
          maxCallbackMs: Math.max(metrics.maxCallbackMs, elapsed),
        };
        return outbound;
      },
    } as AudioHostPort & { process(inbound: readonly Float32Array[], hostMs: number): readonly Float32Array[] };
  }
}

/** Test whether a device may be used for DC-coupled control voltage output. */
export function checkDcSuitability(device: AudioDeviceInfo): { readonly ok: boolean; readonly reason: string } {
  if (!device.supportsDcCoupling) {
    return { ok: false, reason: `device '${device.id}' does not advertise DC coupling; do not assume an ordinary audio interface supports CV/output` };
  }
  return { ok: true, reason: "device advertises DC coupling; still verify electrical compatibility and safe voltage range" };
}
