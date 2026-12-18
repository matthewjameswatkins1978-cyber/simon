/**
 * Optional host-granted offline audio synthesis capability (`audio.render_wav`).
 *
 * Browser + Node pure (zero node:*, eval, or Function).
 * Excluded from embedded/runtime/core-host profiles.
 *
 * Offline rendering only; NOT qualified for real-time audio callbacks.
 */
import { CapabilityContract, TYPE_NUM, TYPE_TEXT, typeList, typeRecord } from "../core/types.js";
import { createManifest } from "./registry.js";
import { CapabilityExecutor, HostGrants } from "./runner.js";
import {
  AUDIO_SYNTH_LIMITS,
  AudioRenderMode,
  AudioSynthEventInput,
  AudioTuningSpec,
  AudioWaveSpec,
  renderAudioEvents,
  SynthError,
} from "./audio-synth.js";

export const TYPE_AUDIO_EVENT = typeRecord({
  track: TYPE_TEXT,
  wave: TYPE_TEXT,
  param: TYPE_NUM,
  ratio: TYPE_NUM,
  step: TYPE_NUM,
  startSec: TYPE_NUM,
  durSec: TYPE_NUM,
  gain: TYPE_NUM,
});

export const AUDIO_RENDER_CAPABILITIES: readonly CapabilityContract[] = [
  {
    name: "audio.render_wav",
    version: "1",
    effect: "audio_render",
    description:
      "Render a bounded polyphonic score offline via ADAA2-LUT4096 (default) or 4x oversampled FIR into a host-owned WAV artifact",
    parameters: [
      { name: "artifactId", type: TYPE_TEXT, maxLength: 64 },
      { name: "mode", type: TYPE_TEXT, enum: ["adaa2-lut", "oversample", "naive"] },
      { name: "tuning", type: TYPE_TEXT, enum: ["12-edo", "19-edo", "31-edo"] },
      { name: "sampleRate", type: TYPE_NUM, min: 8000, max: 96000, integer: true },
      { name: "durationSec", type: TYPE_NUM, min: 0.05, max: 15 },
      { name: "events", type: typeList(TYPE_AUDIO_EVENT) },
    ],
    result: "action",
  },
];

export const AUDIO_RENDER_MANIFEST = createManifest(AUDIO_RENDER_CAPABILITIES);

export interface RenderedWavArtifact {
  readonly artifactId: string;
  readonly wav: Uint8Array;
  readonly wavBytes: number;
  readonly sha256: string;
  readonly sampleRate: number;
  readonly totalFrames: number;
  readonly mode: AudioRenderMode;
  readonly polyphonyPeak: number;
  readonly clippedSamples: number;
}

export interface AudioRenderHostOptions {
  readonly maxTotalArtifactBytes?: number;
  readonly maxWavBytes?: number;
  readonly maxWorkBytes?: number;
  readonly maxPolyphony?: number;
  readonly maxEvents?: number;
  readonly maxDurationSec?: number;
  readonly signal?: AbortSignal;
}

export interface AudioRenderHost {
  readonly manifest: typeof AUDIO_RENDER_MANIFEST;
  readonly grants: HostGrants;
  readonly executors: Readonly<Record<string, CapabilityExecutor>>;
  readonly artifacts: ReadonlyMap<string, RenderedWavArtifact>;
}

function assertPositiveIntOption(name: string, val: unknown, min: number, max: number): number {
  if (typeof val !== "number" || !Number.isSafeInteger(val) || val < min || val > max) {
    throw new SynthError("INVALID_CONFIG", `AudioRenderHostOptions.${name} must be safe integer in [${min}, ${max}], got ${String(val)}`);
  }
  return val;
}

function assertPositiveFiniteOption(name: string, val: unknown, max: number): number {
  if (typeof val !== "number" || !Number.isFinite(val) || val <= 0 || val > max) {
    throw new SynthError("INVALID_CONFIG", `AudioRenderHostOptions.${name} must be finite in (0, ${max}], got ${String(val)}`);
  }
  return val;
}

function parseWaveSpec(kind: string, param: number, ratio: number): AudioWaveSpec {
  if (kind === "sine") return { kind: "sine" };
  if (kind === "pd") return { kind: "pd", break: param };
  if (kind === "fm") return { kind: "fm", index: param, ratio };
  throw new SynthError("INVALID_WAVE", `Unsupported wave kind '${kind}' (expected sine, pd, or fm)`);
}

export function createAudioRenderHost(options: AudioRenderHostOptions = {}): AudioRenderHost {
  if (!options || typeof options !== "object") {
    throw new SynthError("INVALID_CONFIG", "AudioRenderHostOptions must be an object");
  }
  const maxTotalArtifactBytes = assertPositiveIntOption(
    "maxTotalArtifactBytes",
    options.maxTotalArtifactBytes !== undefined ? options.maxTotalArtifactBytes : 16 * 1024 * 1024,
    46,
    Number.MAX_SAFE_INTEGER
  );
  const maxWavBytes = assertPositiveIntOption(
    "maxWavBytes",
    options.maxWavBytes !== undefined ? options.maxWavBytes : AUDIO_SYNTH_LIMITS.defaultMaxWavBytes,
    46,
    Number.MAX_SAFE_INTEGER
  );
  const maxWorkBytes = assertPositiveIntOption(
    "maxWorkBytes",
    options.maxWorkBytes !== undefined ? options.maxWorkBytes : AUDIO_SYNTH_LIMITS.defaultMaxWorkBytes,
    1024,
    Number.MAX_SAFE_INTEGER
  );
  const maxPolyphony = assertPositiveIntOption(
    "maxPolyphony",
    options.maxPolyphony !== undefined ? options.maxPolyphony : AUDIO_SYNTH_LIMITS.defaultMaxPolyphony,
    1,
    AUDIO_SYNTH_LIMITS.maxPolyphony
  );
  const maxEvents = assertPositiveIntOption(
    "maxEvents",
    options.maxEvents !== undefined ? options.maxEvents : AUDIO_SYNTH_LIMITS.defaultMaxEvents,
    1,
    AUDIO_SYNTH_LIMITS.maxEvents
  );
  const maxDurationSec = assertPositiveFiniteOption(
    "maxDurationSec",
    options.maxDurationSec !== undefined ? options.maxDurationSec : AUDIO_SYNTH_LIMITS.defaultMaxSeconds,
    AUDIO_SYNTH_LIMITS.maxSeconds
  );

  const artifacts = new Map<string, RenderedWavArtifact>();
  let totalStoredBytes = 0;

  const executors: Record<string, CapabilityExecutor> = {
    "audio.render_wav": ([artifactIdRaw, modeRaw, tuningRaw, sampleRateRaw, durationSecRaw, eventsRaw]) => {
      if (options.signal?.aborted) {
        throw new SynthError("CANCELLED", "Audio render cancelled before start");
      }

      const artifactId = artifactIdRaw as string;
      const mode = modeRaw as AudioRenderMode;
      const tuning = tuningRaw as AudioTuningSpec;
      const sampleRate = sampleRateRaw as number;
      const durationSec = durationSecRaw as number;
      const rawEvents = eventsRaw as ReadonlyArray<{
        track: string;
        wave: string;
        param: number;
        ratio: number;
        step: number;
        startSec: number;
        durSec: number;
        gain: number;
      }>;

      if (typeof artifactId !== "string" || artifactId.length === 0 || !/^[a-zA-Z0-9._-]+$/.test(artifactId)) {
        throw new SynthError("INVALID_CONFIG", `Invalid artifactId '${String(artifactId)}'`);
      }
      if (!Number.isSafeInteger(sampleRate) || sampleRate < AUDIO_SYNTH_LIMITS.minSampleRate || sampleRate > AUDIO_SYNTH_LIMITS.maxSampleRate) {
        throw new SynthError("INVALID_SAMPLE_RATE", `Invalid sampleRate '${String(sampleRate)}'`);
      }
      if (typeof durationSec !== "number" || !Number.isFinite(durationSec) || durationSec <= 0) {
        throw new SynthError("INVALID_DURATION", `Invalid durationSec '${String(durationSec)}'`);
      }
      if (durationSec > maxDurationSec) {
        throw new SynthError("DURATION_LIMIT", `durationSec (${durationSec}) exceeds maxDurationSec (${maxDurationSec})`);
      }
      if (!Array.isArray(rawEvents) || rawEvents.length === 0) {
        throw new SynthError("INVALID_EVENTS", "events must be a non-empty array");
      }
      if (rawEvents.length > maxEvents) {
        throw new SynthError("EVENT_LIMIT", `events count (${rawEvents.length}) exceeds maxEvents (${maxEvents})`);
      }

      const totalFrames = Math.round(durationSec * sampleRate);
      if (!Number.isSafeInteger(totalFrames) || totalFrames < 1) {
        throw new SynthError("INVALID_DURATION", `Computed totalFrames invalid (${String(totalFrames)})`);
      }
      const estimatedWavBytes = 44 + totalFrames * 2;
      if (estimatedWavBytes > maxWavBytes) {
        throw new SynthError("WAV_SIZE_LIMIT", `WAV output size (${estimatedWavBytes} B) exceeds maxWavBytes (${maxWavBytes} B)`);
      }

      // Preflight artifact store capacity BEFORE allocating or rendering
      const prev = artifacts.get(artifactId);
      const projectedTotal = totalStoredBytes - (prev ? prev.wavBytes : 0) + estimatedWavBytes;
      if (projectedTotal > maxTotalArtifactBytes) {
        throw new SynthError(
          "WAV_SIZE_LIMIT",
          `Artifact store limit exceeded (${projectedTotal} B > ${maxTotalArtifactBytes} B)`
        );
      }

      const events: AudioSynthEventInput[] = rawEvents.map((e, idx) => {
        if (!e || typeof e !== "object" || typeof e.startSec !== "number" || typeof e.durSec !== "number" || !Number.isFinite(e.startSec) || !Number.isFinite(e.durSec) || e.startSec < 0 || e.durSec <= 0) {
          throw new SynthError("INVALID_TIMING", `Event ${idx} startSec/durSec invalid`);
        }
        const startFrame = Math.round(e.startSec * sampleRate);
        const endFrame = Math.round((e.startSec + e.durSec) * sampleRate);
        return {
          track: e.track,
          wave: parseWaveSpec(e.wave, e.param, e.ratio),
          step: e.step,
          startFrame,
          endFrame,
          gain: e.gain,
        };
      });

      const res = renderAudioEvents(
        {
          mode,
          tuning,
          sampleRate,
          totalFrames,
          maxPolyphony,
        },
        events,
        {
          maxWavBytes,
          maxWorkBytes,
          maxEvents,
          maxSeconds: maxDurationSec,
          maxPolyphony,
          signal: options.signal,
        }
      );

      totalStoredBytes = totalStoredBytes - (prev ? prev.wavBytes : 0) + res.wavBytes;
      artifacts.set(artifactId, {
        artifactId,
        wav: res.wav,
        wavBytes: res.wavBytes,
        sha256: res.sha256,
        sampleRate: res.sampleRate,
        totalFrames: res.totalFrames,
        mode: res.mode,
        polyphonyPeak: res.polyphonyPeak,
        clippedSamples: res.clippedSamples,
      });

      return {
        artifactId,
        mode: res.mode,
        sampleRate: res.sampleRate,
        totalFrames: res.totalFrames,
        wavBytes: res.wavBytes,
        sha256: res.sha256,
        polyphonyPeak: res.polyphonyPeak,
        clippedSamples: res.clippedSamples,
        lutBytes: res.lutBytes,
        oversampleBufferBytes: res.oversampleBufferBytes,
        estimatedWorkBytes: res.estimatedWorkBytes,
        retainedArtifactBytes: totalStoredBytes,
      };
    },
  };

  return {
    manifest: AUDIO_RENDER_MANIFEST,
    grants: {
      allowedCapabilities: new Set(Object.keys(executors)),
      maxActions: 32,
      maxPayloadBytes: 262_144,
    },
    executors,
    artifacts,
  };
}
