/**
 * Optional host-granted offline audio synthesis capability (`audio.render_wav`).
 *
 * Browser + Node pure (zero node:*, eval, or Function).
 * Excluded from embedded/runtime/core-host profiles.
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

function parseWaveSpec(kind: string, param: number, ratio: number): AudioWaveSpec {
  if (kind === "sine") return { kind: "sine" };
  if (kind === "pd") return { kind: "pd", break: param };
  if (kind === "fm") return { kind: "fm", index: param, ratio };
  throw new SynthError("INVALID_WAVE", `Unsupported wave kind '${kind}' (expected sine, pd, or fm)`);
}

export function createAudioRenderHost(options: AudioRenderHostOptions = {}): AudioRenderHost {
  const maxTotalArtifactBytes = options.maxTotalArtifactBytes ?? 16 * 1024 * 1024;
  const maxWavBytes = options.maxWavBytes ?? AUDIO_SYNTH_LIMITS.defaultMaxWavBytes;
  const maxWorkBytes = options.maxWorkBytes ?? AUDIO_SYNTH_LIMITS.defaultMaxWorkBytes;
  const maxPolyphony = options.maxPolyphony ?? AUDIO_SYNTH_LIMITS.defaultMaxPolyphony;
  const maxEvents = options.maxEvents ?? AUDIO_SYNTH_LIMITS.defaultMaxEvents;
  const maxDurationSec = options.maxDurationSec ?? AUDIO_SYNTH_LIMITS.defaultMaxSeconds;

  const artifacts = new Map<string, RenderedWavArtifact>();
  let totalStoredBytes = 0;

  const executors: Record<string, CapabilityExecutor> = {
    "audio.render_wav": ([artifactIdRaw, modeRaw, tuningRaw, sampleRateRaw, durationSecRaw, eventsRaw]) => {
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

      if (!artifactId || !/^[a-zA-Z0-9._-]+$/.test(artifactId)) {
        throw new SynthError("INVALID_CONFIG", `Invalid artifactId '${String(artifactId)}'`);
      }

      const totalFrames = Math.round(durationSec * sampleRate);
      const events: AudioSynthEventInput[] = rawEvents.map((e, idx) => {
        if (!Number.isFinite(e.startSec) || !Number.isFinite(e.durSec) || e.startSec < 0 || e.durSec <= 0) {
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

      const prev = artifacts.get(artifactId);
      const nextTotal = totalStoredBytes - (prev ? prev.wavBytes : 0) + res.wavBytes;
      if (nextTotal > maxTotalArtifactBytes) {
        throw new SynthError(
          "WAV_SIZE_LIMIT",
          `Artifact store limit exceeded (${nextTotal} B > ${maxTotalArtifactBytes} B)`
        );
      }
      totalStoredBytes = nextTotal;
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
