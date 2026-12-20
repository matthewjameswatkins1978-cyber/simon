export type AudioClockSource = "audio-output-timestamp" | "audio-context-time" | "host-monotonic";
export type AudioClockState = "ready" | "playing" | "paused" | "stopped";

export interface AudioClockSample {
  readonly playheadSec: number;
  readonly clockSource: AudioClockSource;
  readonly signedSkewMs: number;
  readonly finished: boolean;
}

export interface AudioMasterClock {
  readonly state: () => AudioClockState;
  readonly start: (offsetSec?: number) => void;
  readonly pause: () => number;
  readonly resume: () => number;
  readonly stop: () => void;
  readonly reset: () => void;
  readonly seek: (tSec: number) => number;
  readonly sample: (visualPlayheadSec?: number) => AudioClockSample;
}

export function createAudioMasterClock(options: {
  readonly durationSec: number;
  readonly getAudioTime: () => number | null;
  readonly getOutputTimestamp?: () => { readonly contextTime?: number; readonly performanceTime?: number } | null;
  readonly getHostTimeMs: () => number;
}): AudioMasterClock {
  const durationSec = Math.max(0.001, options.durationSec);
  let state: AudioClockState = "ready";
  let anchorPlayheadSec = 0;
  let anchorAudioTimeSec: number | null = null;
  let anchorHostMs: number | null = null;

  function clampSec(t: number): number {
    if (!Number.isFinite(t)) return 0;
    return Math.min(Math.max(0, t), durationSec);
  }

  function readNow(): { readonly playheadSec: number; readonly clockSource: AudioClockSource } {
    if (state !== "playing") {
      return { playheadSec: anchorPlayheadSec, clockSource: "host-monotonic" };
    }
    const ts = options.getOutputTimestamp?.();
    const audioNow = options.getAudioTime();
    if (
      ts &&
      typeof ts.contextTime === "number" &&
      Number.isFinite(ts.contextTime) &&
      ts.contextTime > 0 &&
      typeof ts.performanceTime === "number" &&
      Number.isFinite(ts.performanceTime) &&
      anchorAudioTimeSec !== null
    ) {
      const hostDeltaSec = Math.max(0, (options.getHostTimeMs() - ts.performanceTime) / 1000);
      const effectiveAudioSec = ts.contextTime + Math.min(hostDeltaSec, 0.05);
      const raw = anchorPlayheadSec + Math.max(0, effectiveAudioSec - anchorAudioTimeSec);
      return { playheadSec: clampSec(raw), clockSource: "audio-output-timestamp" };
    }
    if (typeof audioNow === "number" && Number.isFinite(audioNow) && anchorAudioTimeSec !== null) {
      const raw = anchorPlayheadSec + Math.max(0, audioNow - anchorAudioTimeSec);
      return { playheadSec: clampSec(raw), clockSource: "audio-context-time" };
    }
    const hostElapsedSec = anchorHostMs !== null ? Math.max(0, (options.getHostTimeMs() - anchorHostMs) / 1000) : 0;
    return { playheadSec: clampSec(anchorPlayheadSec + hostElapsedSec), clockSource: "host-monotonic" };
  }

  function captureAnchors(): void {
    const a = options.getAudioTime();
    anchorAudioTimeSec = typeof a === "number" && Number.isFinite(a) ? a : null;
    anchorHostMs = options.getHostTimeMs();
  }

  return {
    state: () => state,

    start(offsetSec = 0) {
      anchorPlayheadSec = clampSec(offsetSec);
      state = "playing";
      captureAnchors();
    },

    pause() {
      if (state === "playing") {
        anchorPlayheadSec = readNow().playheadSec;
        state = "paused";
      }
      return anchorPlayheadSec;
    },

    resume() {
      if (state === "paused" || state === "ready") {
        state = "playing";
        captureAnchors();
      }
      return anchorPlayheadSec;
    },

    stop() {
      if (state === "playing") {
        anchorPlayheadSec = readNow().playheadSec;
      }
      state = "stopped";
    },

    reset() {
      anchorPlayheadSec = 0;
      anchorAudioTimeSec = null;
      anchorHostMs = null;
      state = "ready";
    },

    seek(tSec: number) {
      anchorPlayheadSec = clampSec(tSec);
      if (state === "playing") {
        captureAnchors();
      }
      return anchorPlayheadSec;
    },

    sample(visualPlayheadSec?: number): AudioClockSample {
      const { playheadSec, clockSource } = readNow();
      const finished = state === "playing" && playheadSec >= durationSec - 1e-4;
      const signedSkewMs =
        typeof visualPlayheadSec === "number" && Number.isFinite(visualPlayheadSec)
          ? Number(((visualPlayheadSec - playheadSec) * 1000).toFixed(3))
          : 0;
      return { playheadSec, clockSource, signedSkewMs, finished };
    },
  };
}

export type CuePart = "bass" | "kick" | "snare" | "hihat" | "keys" | "lead";
export type VelvetSection = "A" | "B" | "C" | "fill";

export interface MusicalCue {
  readonly tSec: number;
  readonly durSec: number;
  readonly part: CuePart;
  readonly pitch: number;
  readonly velocity: number;
  readonly section: VelvetSection;
}

export interface SpectralEnvelope {
  readonly dtSec: number;
  readonly rms: readonly number[];
  readonly brightness: readonly number[];
}

export interface CueFrameState {
  readonly t_sec: number;
  readonly beat: number;
  readonly section: VelvetSection;
  readonly bass_pitch: number;
  readonly bass_vel: number;
  readonly kick: number;
  readonly snare: number;
  readonly hihat: number;
  readonly lead_pitch: number;
  readonly lead_vel: number;
  readonly chord_energy: number;
  readonly rms_energy: number;
  readonly spectral_brightness: number;
}

function sectionAtBeat(beat: number): VelvetSection {
  if (beat < 16) return "A";
  if (beat < 24) return "B";
  if (beat < 32) return "C";
  return "fill";
}

function decayImpulse(dt: number, halfLifeSec: number, velocity: number): number {
  if (dt < 0 || dt > halfLifeSec * 6) return 0;
  return velocity * Math.exp(-dt / halfLifeSec);
}

function sampleEnvelopeArray(values: readonly number[], idxFloat: number): number {
  if (values.length === 0) return 0;
  if (idxFloat <= 0) return values[0]!;
  const maxIdx = values.length - 1;
  if (idxFloat >= maxIdx) return values[maxIdx]!;
  const i0 = Math.floor(idxFloat);
  const frac = idxFloat - i0;
  return values[i0]! * (1 - frac) + values[i0 + 1]! * frac;
}

/**
 * Deterministically evaluates all simultaneous & recent musical cues (plus optional
 * WAV-derived RMS energy and spectral brightness envelope) at tSec.
 * Handles multiple simultaneous events across parts without dropping cues.
 */
export function sampleCueFrame(
  cues: readonly MusicalCue[],
  tSec: number,
  bpm = 98,
  spectral?: SpectralEnvelope | null
): CueFrameState {
  const safeT = Math.max(0, tSec);
  const beat = (safeT * bpm) / 60;
  const section = sectionAtBeat(beat);

  let bassPitch = -12;
  let bassVel = 0;
  let kick = 0;
  let snare = 0;
  let hihat = 0;
  let leadPitch = 0;
  let leadVel = 0;
  let chordEnergy = 0;

  let latestBassT = -1;
  let latestLeadT = -1;

  for (let i = 0; i < cues.length; i++) {
    const c = cues[i]!;
    if (c.tSec > safeT) break; // cues are sorted by tSec
    const dt = safeT - c.tSec;

    switch (c.part) {
      case "bass": {
        const imp = decayImpulse(dt, 0.22, c.velocity);
        if (c.tSec >= latestBassT && imp > 0.01) {
          latestBassT = c.tSec;
          bassPitch = c.pitch;
        }
        if (imp > bassVel) bassVel = imp;
        break;
      }
      case "kick": {
        const imp = decayImpulse(dt, 0.14, c.velocity);
        if (imp > kick) kick = imp;
        break;
      }
      case "snare": {
        const imp = decayImpulse(dt, 0.12, c.velocity);
        if (imp > snare) snare = imp;
        break;
      }
      case "hihat": {
        const imp = decayImpulse(dt, 0.07, c.velocity);
        if (imp > hihat) hihat = imp;
        break;
      }
      case "lead": {
        const imp = decayImpulse(dt, Math.max(0.18, c.durSec * 0.75), c.velocity);
        if (c.tSec >= latestLeadT && imp > 0.01) {
          latestLeadT = c.tSec;
          leadPitch = c.pitch;
        }
        if (imp > leadVel) leadVel = imp;
        break;
      }
      case "keys": {
        const imp = decayImpulse(dt, Math.max(0.28, c.durSec * 0.8), c.velocity);
        chordEnergy = Math.min(1, chordEnergy + imp * 0.35);
        break;
      }
    }
  }

  let rmsEnergy: number;
  let spectralBrightness: number;
  if (spectral && spectral.dtSec > 0 && spectral.rms.length > 0 && spectral.brightness.length > 0) {
    const idx = safeT / spectral.dtSec;
    rmsEnergy = Math.min(1, Math.max(0, sampleEnvelopeArray(spectral.rms, idx)));
    spectralBrightness = Math.min(1, Math.max(0, sampleEnvelopeArray(spectral.brightness, idx)));
  } else {
    rmsEnergy = Math.min(1, bassVel * 0.35 + kick * 0.3 + snare * 0.2 + chordEnergy * 0.15 + leadVel * 0.2);
    spectralBrightness = Math.min(1, hihat * 0.45 + snare * 0.3 + leadVel * 0.25);
  }

  return {
    t_sec: Number(safeT.toFixed(4)),
    beat: Number(beat.toFixed(4)),
    section,
    bass_pitch: bassPitch,
    bass_vel: Number(bassVel.toFixed(4)),
    kick: Number(kick.toFixed(4)),
    snare: Number(snare.toFixed(4)),
    hihat: Number(hihat.toFixed(4)),
    lead_pitch: leadPitch,
    lead_vel: Number(leadVel.toFixed(4)),
    chord_energy: Number(chordEnergy.toFixed(4)),
    rms_energy: Number(rmsEnergy.toFixed(4)),
    spectral_brightness: Number(spectralBrightness.toFixed(4)),
  };
}
