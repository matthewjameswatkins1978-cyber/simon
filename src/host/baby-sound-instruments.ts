/**
 * Simon Baby Sound — playable instrument models (host-owned offline render).
 * Pure TypeScript, browser + Node safe (no node:*, eval, Function, dependencies).
 *
 * Instruments: acoustic piano, tine electric piano, reed electric piano,
 * drawbar/tonewheel organ, synthesis drum kit, and sampled drum kit driven by
 * an authorised user-supplied sample library (velocity layers, round-robin,
 * choke groups). Offline rendering only; not real-time qualified.
 */
import { BabySoundError } from "../baby/sound/presets.js";
import { midiToHzExpressive } from "../baby/sound/theory/tunings.js";
import { sha256BytesHex } from "../core/hash.js";

const bad = (code: string, msg: string): never => { throw new BabySoundError(code, msg); };
const isInt = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x);

export const INSTRUMENT_LIMITS = Object.freeze({
  minSampleRate: 8_000,
  maxSampleRate: 96_000,
  defaultSampleRate: 44_100,
  maxSeconds: 30,
  maxEvents: 2048,
  maxVoices: 32,
  defaultMaxVoices: 16,
  maxSampleLayers: 8,
  maxRoundRobins: 8,
  maxLibraryFrames: 48_000 * 60,
  maxTuningCents: 100,
});

export type InstrumentId =
  | "acoustic_piano"
  | "tine_ep"
  | "reed_ep"
  | "drawbar_organ"
  | "tonewheel_organ"
  | "synth_drum_kit"
  | "sampled_drum_kit";

export interface InstrumentArticulation {
  readonly kind: "normal" | "staccato" | "tenuto" | "legato" | "accent" | "marcato";
  readonly gateRatio?: number;
}

export interface InstrumentEvent {
  readonly instrument?: InstrumentId;
  readonly note: number; // MIDI note or drum key mapping (see DRUM_MAP)
  readonly startBeat: number;
  readonly durationBeats: number;
  readonly velocity: number; // 0..1
  readonly tuningCents?: number; // microtuning offset
  readonly articulation?: InstrumentArticulation["kind"];
  readonly releaseVelocity?: number; // 0..1
  readonly pitchBendSemitones?: number;
  readonly drum?: DrumVoice; // for drum kits when note is not a GM-style key
  readonly chokeGroup?: string; // sampled kit: explicit choke group override
}

export type DrumVoice =
  | "kick" | "snare" | "closed_hat" | "open_hat" | "clap"
  | "tom_low" | "tom_mid" | "tom_high" | "rim" | "crash" | "ride" | "shaker";

export const DRUM_MAP: Readonly<Record<number, DrumVoice>> = Object.freeze({
  36: "kick", 38: "snare", 42: "closed_hat", 46: "open_hat", 39: "clap",
  41: "tom_low", 45: "tom_mid", 48: "tom_high", 37: "rim", 49: "crash", 51: "ride", 70: "shaker",
});

export interface InstrumentParams {
  readonly brightness?: number; // 0..1 timbral brightness (velocity-linked defaults)
  readonly sustain?: number; // 0..1 pedal amount (piano/EP/organ)
  readonly releaseMs?: number; // override release time
  readonly velocityCurve?: number; // exponent applied to velocity response (default 1)
  readonly polyphony?: number; // max simultaneous voices (bounded)
  readonly drawbars?: readonly number[]; // organ: 9 values 0..8
  readonly percussion?: number; // organ: 0..1
  readonly vibrato?: number; // organ/EP: 0..1
  readonly chorus?: number; // organ/EP: 0..1
  readonly tuningCents?: number; // global instrument tuning offset
  readonly stereoSpread?: number; // reserved; mono mix in v1
}

export interface InstrumentRequest {
  readonly instrument: InstrumentId;
  readonly events: readonly InstrumentEvent[];
  readonly bpm?: number; // quarter-beat duration in seconds = 60/bpm (default 120)
  readonly sampleRate?: number;
  readonly totalBeats?: number;
  readonly params?: InstrumentParams;
  readonly seed?: number;
  readonly library?: DrumSampleLibrary;
}

export interface VoiceAccounting {
  readonly triggeredVoices: number;
  readonly stolenVoices: number;
  readonly chokedVoices: number;
  readonly releasedVoices: number;
  readonly activeVoicesAtEnd: number;
  readonly maxPolyphonyReached: number;
}

export interface InstrumentRenderResult {
  readonly instrument: InstrumentId;
  readonly sampleRate: number;
  readonly frames: number;
  readonly samples: Float64Array;
  readonly peak: number;
  readonly rms: number;
  readonly clippedSamples: number;
  readonly tuning: { readonly centsOffset: number; readonly description: string };
  readonly voices: VoiceAccounting;
  readonly parameters: Readonly<Record<string, unknown>>;
  readonly digest: string;
}

function mulberry32(seed: number): () => number {
  let a = (seed >>> 0) || 0x9e3779b9;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(v: number): number { return Math.max(0, Math.min(1, v)); }

function beatToSeconds(beat: number, bpm: number): number {
  return (beat * 60) / bpm;
}

interface VoiceState {
  readonly instrument: InstrumentId;
  readonly event: InstrumentEvent;
  readonly startFrame: number;
  readonly endFrame: number; // nominal note duration frames
  readonly noteOnFrames: number;
  sustained: boolean;
  stopped: boolean;
  released: boolean;
  totalFrames: number;
  readonly voicesIndex: number;
  readonly drumVoice?: string;
  readonly chokeGroup?: string;
  readonly sampleSlot?: CompiledSample;
  readonly sampleOffset?: number;
  readonly pitchHz: number;
  phaseSeed: number;
}


export interface DrumSampleLayer {
  readonly minVelocity: number; // 0..1 inclusive
  readonly maxVelocity: number; // 0..1 inclusive
  readonly samples: ArrayLike<number>;
  readonly sampleRate?: number; // defaults to request sampleRate
  readonly rootNote?: number;
}

export interface DrumSampleEntry {
  readonly id: string;
  readonly drum: DrumVoice | string;
  readonly chokeGroup?: string;
  readonly roundRobin?: boolean;
  readonly layers: readonly DrumSampleLayer[];
}

export interface DrumSampleLibrary {
  readonly id: string;
  readonly description?: string;
  readonly entries: readonly DrumSampleEntry[];
}

export interface CompiledSample {
  readonly id: string;
  readonly drum: string;
  readonly chokeGroup?: string;
  readonly roundRobin: boolean;
  readonly data: Float32Array;
  readonly sampleRate: number;
  readonly rootNote: number;
  readonly minVelocity: number;
  readonly maxVelocity: number;
  readonly order: number;
}

export interface CompiledDrumLibrary {
  readonly id: string;
  readonly description?: string;
  readonly entries: readonly CompiledSample[];
  readonly totalFrames: number;
  readonly chokeGroups: Readonly<Record<string, number>>;
}

/** Validate and compile an authorised user-supplied sample library (bounds: layers, round-robin, frames). */
export function compileDrumSampleLibrary(library: DrumSampleLibrary, defaultSampleRate = 44_100): CompiledDrumLibrary {
  if (!library || typeof library !== "object" || !Array.isArray(library.entries)) bad("INVALID_LIBRARY", "sample library requires entries[]");
  if (library.entries.length === 0) bad("INVALID_LIBRARY", "sample library has no entries");
  if (library.entries.length > 128) bad("LIBRARY_LIMIT", "sample library limited to 128 entries");
  let total = 0;
  const compiled: CompiledSample[] = [];
  const chokeCounts: Record<string, number> = {};
  let order = 0;
  for (const entry of library.entries) {
    if (!entry.id || typeof entry.id !== "string") bad("INVALID_LIBRARY", "sample entry requires string id");
    if (typeof entry.drum !== "string" || entry.drum.length === 0) bad("INVALID_LIBRARY", `entry '${entry.id}' requires drum name`);
    if (!Array.isArray(entry.layers) || entry.layers.length === 0) bad("INVALID_LIBRARY", `entry '${entry.id}' requires at least one velocity layer`);
    if (entry.layers.length > INSTRUMENT_LIMITS.maxSampleLayers) bad("LIBRARY_LIMIT", `entry '${entry.id}' exceeds ${INSTRUMENT_LIMITS.maxSampleLayers} velocity layers`);
    const layerOrder = [...entry.layers].sort((a, b) => a.minVelocity - b.minVelocity);
    for (const layer of layerOrder) {
      if (!(layer.minVelocity >= 0 && layer.maxVelocity <= 1 && layer.minVelocity <= layer.maxVelocity)) {
        bad("INVALID_LIBRARY", `entry '${entry.id}' has invalid velocity layer range [${layer.minVelocity}, ${layer.maxVelocity}]`);
      }
      const sr = layer.sampleRate ?? defaultSampleRate;
      if (!isInt(sr) || sr < INSTRUMENT_LIMITS.minSampleRate || sr > INSTRUMENT_LIMITS.maxSampleRate) bad("INVALID_SAMPLE_RATE", `layer sampleRate must be integer in [8000, 96000]`);
      const len = layer.samples.length;
      if (!isInt(len) || len < 1) bad("INVALID_SAMPLE", `layer samples must be non-empty`);
      if (total + len > INSTRUMENT_LIMITS.maxLibraryFrames) bad("LIBRARY_LIMIT", "sample library total frames exceed bound");
      const data = new Float32Array(len);
      let peak = 0;
      for (let i = 0; i < len; i++) {
        const v = layer.samples[i]!;
        if (!Number.isFinite(v)) bad("INVALID_SAMPLE", `sample layer '${entry.id}' contains non-finite value at ${i}`);
        data[i] = v;
        const a = Math.abs(v);
        if (a > peak) peak = a;
      }
      total += len;
      const rootNote = layer.rootNote ?? 60;
      compiled.push(Object.freeze({
        id: entry.id,
        drum: entry.drum,
        chokeGroup: entry.chokeGroup,
        roundRobin: entry.roundRobin === true,
        data,
        sampleRate: sr,
        rootNote,
        minVelocity: layer.minVelocity,
        maxVelocity: layer.maxVelocity,
        order: order++,
      }));
    }
    const key = entry.chokeGroup ?? entry.drum;
    chokeCounts[key] = (chokeCounts[key] ?? 0) + 1;
    void order;
  }
  return Object.freeze({
    id: library.id ?? "user_library",
    description: library.description,
    entries: Object.freeze(compiled),
    totalFrames: total,
    chokeGroups: Object.freeze(chokeCounts),
  });
}

/** Deterministic selection of a sample slot by drum, velocity and round-robin counter. */
export function selectSampleSlot(library: CompiledDrumLibrary, drum: string, velocity: number, rrCounter = 0): CompiledSample {
  const matching = library.entries.filter((e) => e.drum === drum);
  if (matching.length === 0) bad("UNKNOWN_DRUM", `sample library '${library.id}' has no entry for drum '${drum}'`);
  // Prefer an entry that supports roundRobin when multiple entries share the drum name.
  const rr = matching.filter((e) => e.roundRobin);
  let pool = rr.length > 0 ? rr : matching;
  // Velocity layer selection: find layer covering velocity, else closest range
  const covering = matching.filter((e) => velocity >= e.minVelocity - 1e-9 && velocity <= e.maxVelocity + 1e-9);
  if (covering.length > 0) pool = covering;
  else {
    let bestDist = Infinity;
    for (const e of matching) {
      const d = velocity < e.minVelocity ? e.minVelocity - velocity : velocity > e.maxVelocity ? velocity - e.maxVelocity : 0;
      if (d < bestDist) { bestDist = d; pool = [e]; }
    }
  }
  const idx = ((Math.floor(rrCounter) % pool.length) + pool.length) % pool.length;
  return pool[idx]!;
}

// ---------------------------------------------------------------------------
// Physical/synthesis instrument voices (sample-accurate offline)
// ---------------------------------------------------------------------------

function renderEvents(request: InstrumentRequest, renderVoice: (ctx: {
  readonly voice: VoiceState;
  readonly out: Float64Array;
  readonly sampleRate: number;
  readonly params: { brightness: number; sustain: number; releaseMs: number; velocityCurve: number; polyphony: number; drawbars: readonly number[]; percussion: number; vibrato: number; chorus: number; tuningCents: number; stereoSpread: number };
  readonly rng: () => number;
  readonly releaseStart: number;
  readonly releaseFrames: number;
  readonly dampScale: number;
}) => void): InstrumentRenderResult {
  const instrument = request.instrument;
  if (!Array.isArray(request.events)) bad("INVALID_EVENT", "events must be an array");
  if (request.events.length > INSTRUMENT_LIMITS.maxEvents) bad("EVENT_LIMIT", `events exceed ${INSTRUMENT_LIMITS.maxEvents}`);
  const sampleRate = request.sampleRate ?? INSTRUMENT_LIMITS.defaultSampleRate;
  if (!isInt(sampleRate) || sampleRate < INSTRUMENT_LIMITS.minSampleRate || sampleRate > INSTRUMENT_LIMITS.maxSampleRate) bad("INVALID_SAMPLE_RATE", `sampleRate must be integer in [8000, 96000]`);
  const bpm = request.bpm ?? 120;
  if (!Number.isFinite(bpm) || bpm < 20 || bpm > 400) bad("INVALID_TIMING", "bpm must be in [20,400]");
  const params = {
    brightness: clamp01(request.params?.brightness ?? 0.6),
    sustain: clamp01(request.params?.sustain ?? 0),
    releaseMs: Math.max(5, Math.min(8000, request.params?.releaseMs ?? 260)),
    velocityCurve: Math.max(0.25, Math.min(4, request.params?.velocityCurve ?? 1)),
    polyphony: Math.max(1, Math.min(INSTRUMENT_LIMITS.maxVoices, Math.floor(request.params?.polyphony ?? INSTRUMENT_LIMITS.defaultMaxVoices))),
    drawbars: request.params?.drawbars && request.params.drawbars.length === 9
      ? request.params.drawbars.map((d) => Math.max(0, Math.min(8, Number.isFinite(d) ? d : 0)))
      : (instrument === "drawbar_organ" || instrument === "tonewheel_organ" ? [8, 8, 8, 0, 0, 0, 0, 0, 0] : [0, 0, 0, 0, 0, 0, 0, 0, 0]),
    percussion: clamp01(request.params?.percussion ?? 0),
    vibrato: clamp01(request.params?.vibrato ?? 0),
    chorus: clamp01(request.params?.chorus ?? 0),
    tuningCents: (request.params?.tuningCents ?? 0) + 0,
    stereoSpread: clamp01(request.params?.stereoSpread ?? 0),
  };
  if (!Number.isFinite(params.tuningCents) || Math.abs(params.tuningCents) > INSTRUMENT_LIMITS.maxTuningCents) bad("INVALID_TUNING", `tuningCents must be finite within +/-${INSTRUMENT_LIMITS.maxTuningCents}`);
  // Validate events and compute timeline
  let lastEndBeat = 0;
  const voiceDrafts: VoiceState[] = [];
  let rrCounterByDrum: Record<string, number> = {};
  let compiledLib: CompiledDrumLibrary | null = null;
  if (instrument === "sampled_drum_kit") {
    if (!request.library) bad("INVALID_LIBRARY", "sampled_drum_kit requires an authorised sample library");
    compiledLib = compileDrumSampleLibrary(request.library!, sampleRate);
  }
  const rng = mulberry32((request.seed ?? 1) >>> 0);
  for (let i = 0; i < request.events.length; i++) {
    const e = request.events[i]!;
    if (!Number.isFinite(e.note) || e.note < 0 || e.note > 127) bad("INVALID_EVENT", `event[${i}].note must be in [0,127]`);
    if (!Number.isFinite(e.startBeat) || e.startBeat < 0) bad("INVALID_TIMING", `event[${i}].startBeat must be finite non-negative`);
    if (!Number.isFinite(e.durationBeats) || e.durationBeats <= 0) bad("INVALID_TIMING", `event[${i}].durationBeats must be finite positive`);
    if (!Number.isFinite(e.velocity) || e.velocity < 0 || e.velocity > 1) bad("INVALID_EVENT", `event[${i}].velocity must be in [0,1]`);
    const tuningCents = e.tuningCents ?? 0;
    if (!Number.isFinite(tuningCents) || Math.abs(tuningCents) > 2400) bad("INVALID_TUNING", `event[${i}].tuningCents must be in [-2400,2400]`);
    const gate = e.articulation === "staccato" ? 0.5 : e.articulation === "tenuto" ? 1.15 : e.articulation === "legato" ? 1.0 : 1.0;
    const durSec = beatToSeconds(e.durationBeats * gate, bpm);
    const startSec = beatToSeconds(e.startBeat, bpm);
    const startFrame = Math.round(startSec * sampleRate);
    const noteFrames = Math.max(1, Math.round(durSec * sampleRate));
    const isDrum = instrument === "synth_drum_kit" || instrument === "sampled_drum_kit";
    const releaseSec = isDrum ? 0.02 : params.releaseMs / 1000;
    let drumVoice: string | undefined;
    let sampleSlot: CompiledSample | undefined;
    let chokeGroup: string | undefined;
    let sampleOffset = 0;
    if (instrument === "synth_drum_kit") {
      drumVoice = e.drum ?? DRUM_MAP[Math.round(e.note)];
      if (!drumVoice) bad("UNKNOWN_DRUM", `event[${i}] has no drum mapping for note ${e.note}; supply drum`);
    }
    if (instrument === "sampled_drum_kit" && compiledLib) {
      const drumKey = e.drum ?? DRUM_MAP[Math.round(e.note)] ?? `note_${Math.round(e.note)}`;
      const rr = rrCounterByDrum[drumKey] ?? 0;
      sampleSlot = selectSampleSlot(compiledLib, drumKey, e.velocity, rr);
      rrCounterByDrum = { ...rrCounterByDrum, [drumKey]: rr + 1 };
      chokeGroup = e.chokeGroup ?? sampleSlot.chokeGroup ?? drumKey;
      drumVoice = chokeGroup;
    }
    const pitchHz = midiToHzExpressive(e.note + (e.pitchBendSemitones ?? 0), tuningCents + params.tuningCents, 440);
    // Piano/EP/organ sustain: when sustain > 0, notes ring to end of render unless released; approximate by extending to totalFrames at mix stage.
    let totalFrames = noteFrames + (isDrum ? Math.round(releaseSec * sampleRate) : Math.round(releaseSec * (1 + 4 * params.sustain) * sampleRate));
    if (instrument === "sampled_drum_kit" && sampleSlot) {
      // One-shot drum sample plays at native pitch; only explicit tuning shifts rate.
      const cents = tuningCents + params.tuningCents;
      const playRatio = (sampleSlot.sampleRate / sampleRate) * Math.pow(2, cents / 1200);
      const effectiveRatio = Math.max(0.25, Math.min(4, playRatio));
      const needed = Math.ceil(sampleSlot.data.length / effectiveRatio) + 2;
      totalFrames = needed;
    }
    if (instrument === "synth_drum_kit") totalFrames = noteFrames + Math.round(1.2 * sampleRate);
    lastEndBeat = Math.max(lastEndBeat, e.startBeat + e.durationBeats);
    voiceDrafts.push({
      instrument,
      event: e, startFrame, endFrame: startFrame + noteFrames, totalFrames, noteOnFrames: noteFrames,
      sustained: false, stopped: false, released: false, voicesIndex: i,
      drumVoice, chokeGroup, sampleSlot, sampleOffset, pitchHz, phaseSeed: (i * 2654435761) >>> 0,
    });
  }
  const isDrumKitTimeline = instrument === "synth_drum_kit" || instrument === "sampled_drum_kit";
  const defaultTailSec = isDrumKitTimeline ? 1.6 : (params.releaseMs / 1000) * (1 + 4 * params.sustain) + 0.1;
  const totalBeats = request.totalBeats !== undefined ? request.totalBeats : Math.max(lastEndBeat, 0) + (defaultTailSec * bpm) / 60;
  if (!Number.isFinite(totalBeats) || totalBeats <= 0) bad("INVALID_TIMING", "totalBeats must be finite positive");
  const totalFrames = Math.min(
    Math.round(INSTRUMENT_LIMITS.maxSeconds * sampleRate),
    Math.max(1, Math.round(beatToSeconds(totalBeats, bpm) * sampleRate)),
  );
  const out = new Float64Array(totalFrames);

  // Voice allocation with bounded polyphony and choke groups (drum kits).
  const active: VoiceState[] = [];
  const chokeKeyOf = (v: VoiceState): string | null => {
    if (instrument === "sampled_drum_kit" && v.sampleSlot) return v.chokeGroup ?? v.drumVoice ?? v.sampleSlot.drum;
    if (instrument === "synth_drum_kit" && v.drumVoice) {
      // closed_hat chokes open_hat; open_hat is choked by closed_hat.
      if (v.drumVoice === "closed_hat" || v.drumVoice === "open_hat") return "__hat__";
      if (v.drumVoice === "crash") return "__cymbals__";
    }
    return null;
  };
  let stolen = 0, choked = 0, released = 0, maxPoly = 0;
  let activeAtEnd = 0;
  // Process note-on events in deterministic time order; sustain/articulation handled per voice.
  const ordered = [...voiceDrafts].sort((a, b) => a.startFrame - b.startFrame || a.voicesIndex - b.voicesIndex);
  const sustainFrames = params.sustain > 0 ? Math.max(0, Math.round((params.sustain) * sampleRate)) : 0;
  // Precompute per-voice end frame (sustain extends release; drums one-shot).
  for (const v of ordered) {
    // Remove finished voices before triggering
    for (let i = active.length - 1; i >= 0; i--) {
      const a = active[i]!;
      if (a.startFrame + a.totalFrames <= v.startFrame) active.splice(i, 1);
    }
    // Choke group: stop earlier voices in the same choke group.
    const key = chokeKeyOf(v);
    if (key !== null) {
      for (let i = active.length - 1; i >= 0; i--) {
        const a = active[i]!;
        if (chokeKeyOf(a) === key && a.startFrame + a.totalFrames > v.startFrame) {
          // truncate the choked voice's end to this note's start (render up to choke point)
          const cut = Math.max(0, v.startFrame - a.startFrame);
          a.totalFrames = Math.min(a.totalFrames, cut);
          a.stopped = true;
          active.splice(i, 1);
          choked++;
        }
      }
    }
    // Polyphony: steal the oldest sounding voice if limit reached at this start frame.
    while (active.length >= params.polyphony) {
      const victim = active.shift()!;
      const cut = Math.max(0, v.startFrame - victim.startFrame);
      victim.totalFrames = Math.min(victim.totalFrames, cut);
      victim.stopped = true;
      stolen++;
    }
    active.push(v);
    if (active.length > maxPoly) maxPoly = active.length;
  }
  // Render each voice into its scheduled window; deterministic and independent per voice.
  const ctxParams = params;
  const isDrumKit = instrument === "synth_drum_kit" || instrument === "sampled_drum_kit";
  for (const v of ordered) {
    const start = v.startFrame;
    if (start >= totalFrames) continue;
    const avail = totalFrames - start;
    let len = Math.min(v.totalFrames, avail);
    if (isDrumKit) {
      // drums one-shot: ignore note duration gate; use full sample/synth tail bounded by stop/choke
      len = Math.min(v.totalFrames, avail);
      v.released = true;
      if (instrument === "sampled_drum_kit" && v.sampleSlot) {
        const slot = v.sampleSlot;
        const cents = (v.event.tuningCents ?? 0) + params.tuningCents;
        const ratio = (slot.sampleRate / sampleRate) * Math.pow(2, cents / 1200);
        // pitch/tuning on drums shifts playback; clamp ratio
        const clampedRatio = Math.max(0.25, Math.min(4, ratio));
        const fade = v.stopped ? Math.min(64, len) : 0;
        const velGain = Math.pow(v.event.velocity, params.velocityCurve);
        for (let i = 0; i < len; i++) {
          const srcPos = i * clampedRatio;
          if (srcPos >= slot.data.length - 1) break;
          const idx = Math.floor(srcPos);
          const frac = srcPos - idx;
          const sample = slot.data[idx]! * (1 - frac) + slot.data[idx + 1]! * frac;
          const env = fade > 0 && i >= len - fade ? (len - 1 - i) / fade : 1;
          out[start + i] = out[start + i]! + sample * env * velGain;
        }
      } else {
        const dv = (v.drumVoice ?? "kick") as DrumVoice;
        const vel = Math.pow(v.event.velocity, params.velocityCurve);
        const accent = v.event.articulation === "accent" || v.event.articulation === "marcato" ? 1.15 : 1;
        renderDrumVoice(out, start, len, sampleRate, dv, vel * accent, params.brightness, v.phaseSeed);
      }
      continue;
    }
    // Keyed instruments: extend release by sustain amount (damper pedal lifts later).
    const sustainFrames = Math.round((params.sustain / 1000) * sampleRate) + (params.sustain > 0 ? Math.round((params.releaseMs / 1000) * sampleRate * params.sustain * 3) : 0);
    const noteReleaseStart = Math.min(len, v.noteOnFrames);
    const mappedRelease = Math.min(len - noteReleaseStart, Math.round((params.releaseMs / 1000) * sampleRate));
    const releaseStart = v.stopped ? noteReleaseStart : noteReleaseStart;
    const releaseFrames = v.stopped ? 0 : Math.min(len - releaseStart, mappedRelease + sustainFrames);
    // If sustain pedal is held, damp slower (scaled by sustain, up to + sustain extension).
    const dampScale = 1 + params.sustain * 4;
    renderVoice({
      voice: v,
      out,
      sampleRate,
      params: ctxParams,
      rng: mulberry32(v.phaseSeed),
      releaseStart,
      releaseFrames,
      dampScale,
    });
    if (!v.stopped) released++;
    if (v.startFrame + len >= totalFrames && start + len > totalFrames - 1 && !v.stopped && len > 0) activeAtEnd++;
  }

  // Peak/rms/clipping and deterministic digest
  let peak = 0; let sumSq = 0; let clipped = 0;
  for (let i = 0; i < out.length; i++) {
    const x = out[i]!;
    const a = Math.abs(x);
    if (a > peak) peak = a;
    if (a > 1) clipped++;
    sumSq += x * x;
  }
  const rms = out.length > 0 ? Math.sqrt(sumSq / out.length) : 0;
  const bytes = new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
  void bytes;
  return Object.freeze({
    instrument,
    sampleRate,
    frames: totalFrames,
    samples: out,
    peak: Math.round(peak * 1e6) / 1e6,
    rms: Math.round(rms * 1e6) / 1e6,
    clippedSamples: clipped,
    tuning: Object.freeze({
      centsOffset: params.tuningCents,
      description: `12-EDO equal temperament with explicit global ${params.tuningCents >= 0 ? "+" : ""}${params.tuningCents} cent offset; per-event tuningCents applied per note.`,
    }),
    voices: Object.freeze({
      triggeredVoices: ordered.length,
      stolenVoices: stolen,
      chokedVoices: choked,
      releasedVoices: released,
      activeVoicesAtEnd: isDrumKit ? 0 : activeAtEnd,
      maxPolyphonyReached: maxPoly,
    }),
    parameters: Object.freeze({
      bpm, brightness: params.brightness, sustain: params.sustain, releaseMs: params.releaseMs,
      velocityCurve: params.velocityCurve, polyphony: params.polyphony,
      drawbars: Object.freeze([...params.drawbars]), percussion: params.percussion,
      vibrato: params.vibrato, chorus: params.chorus, tuningCents: params.tuningCents,
    }),
    digest: sha256BytesHex(new Uint8Array(out.buffer, out.byteOffset, Math.min(out.byteLength, 1 << 20))),
  });
}

interface VoiceRenderExtras {
  readonly releaseStart: number;
  readonly releaseFrames: number;
  readonly dampScale: number;
}

function renderVoice(ctx: {
  readonly voice: VoiceState;
  readonly out: Float64Array;
  readonly sampleRate: number;
  readonly params: {
    brightness: number; sustain: number; releaseMs: number; velocityCurve: number; polyphony: number;
    drawbars: readonly number[]; percussion: number; vibrato: number; chorus: number; tuningCents: number; stereoSpread: number;
  };
  readonly rng: () => number;
} & VoiceRenderExtras): void {
  const { voice, out, sampleRate, params } = ctx;
  const start = voice.startFrame;
  const len = Math.min(ctx.releaseStart + ctx.releaseFrames, voice.totalFrames, out.length - start);
  if (len <= 0) return;
  const vel = Math.pow(voice.event.velocity, params.velocityCurve);
  const articulation = voice.event.articulation ?? "normal";
  const accent = articulation === "accent" || articulation === "marcato" ? 1.15 : 1;
  const amp = vel * accent;
  const hz = voice.pitchHz;
  const rng = ctx.rng;
  // Determine instrument from context by presence of drum voice/sample
  const isOrgan = params.drawbars.some((d) => d !== 0) && voice.drumVoice === undefined && voice.sampleSlot === undefined && (voice.event.instrument === "drawbar_organ" || voice.event.instrument === "tonewheel_organ");
  // Instrument selection comes from the voice's request instrument.
  const instrument: InstrumentId = voice.instrument;
  const noiseAt = (i: number): number => rng() * 2 - 1;
  const envRelease = new Float64Array(ctx.releaseFrames + 2);
  if (ctx.releaseFrames > 0) for (let i = 0; i < envRelease.length; i++) envRelease[i] = 1 - i / ctx.releaseFrames;

  if (instrument === "synth_drum_kit") {
    const dv = (voice.drumVoice ?? "kick") as DrumVoice;
    renderDrumVoice(out, start, len, sampleRate, dv, amp, params.brightness, voice.phaseSeed);
    return;
  }
  if (instrument === "sampled_drum_kit") {
    // handled in caller (sample playback with ratio/env)
    return;
  }
  if (instrument === "drawbar_organ" || instrument === "tonewheel_organ" || isOrgan) {
    renderOrganVoice(out, start, len, sampleRate, hz, amp, params, voice.phaseSeed, envRelease);
    return;
  }
  if (instrument === "tine_ep") {
    renderTineVoice(out, start, len, sampleRate, hz, amp, params, voice.phaseSeed, envRelease);
    return;
  }
  if (instrument === "reed_ep") {
    renderReedVoice(out, start, len, sampleRate, hz, amp, params, voice.phaseSeed, envRelease);
    return;
  }
  renderPianoVoice(out, start, len, sampleRate, hz, amp, params, voice.phaseSeed, envRelease);
}

// ---------------------------------------------------------------------------
// Instrument voices
// ---------------------------------------------------------------------------

function renderPianoVoice(out: Float64Array, start: number, len: number, sr: number, hz: number, amp: number, params: { brightness: number; sustain: number; vibrato: number; chorus: number }, seed: number, envRelease: Float64Array): void {
  // Inharmonic additive piano: partials stretched by inharmonicity B, velocity-dependent brightness,
  // hammer-noise burst at onset, decay rates shorter for high partials.
  const B = 0.00035 + 0.00045 * Math.pow(Math.min(1, hz / 1200), 1.5);
  const partials = 12;
  const bright = params.brightness;
  const amps = new Float64Array(partials);
  const phs = new Float64Array(partials);
  const decays = new Float64Array(partials);
  const freqs = new Float64Array(partials);
  const rng = mulberry32(seed);
  for (let k = 1; k <= partials; k++) {
    const stretch = Math.sqrt(1 + B * k * k);
    const f = hz * k * stretch;
    freqs[k - 1] = f;
    const spectralRoll = 1 / Math.pow(k, 1.25 - 0.55 * bright - 0.15 * amp);
    // Even/odd shaping typical of struck strings
    const oddBoost = k % 2 === 0 ? 0.72 : 1;
    amps[k - 1] = spectralRoll * oddBoost;
    phs[k - 1] = rng() * Math.PI * 2;
    decays[k - 1] = (0.55 + 0.9 * bright) / Math.pow(k, 0.8) + 0.08 * (220 / Math.max(40, hz));
  }
  const hammerFrames = Math.round(0.012 * sr);
  const hammerGain = 0.35 * amp * (0.4 + 0.6 * bright);
  const hammerLp = 0.5 + 0.4 * bright;
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let s = 0;
    for (let k = 0; k < partials; k++) {
      const f = freqs[k]!;
      if (f > sr * 0.45) continue;
      s += amps[k]! * Math.exp(-t * decays[k]!) * Math.sin(2 * Math.PI * f * t + phs[k]!);
    }
    // gentle beating from two slightly detuned strings (octave pair)
    const beat = 0.5 + 0.5 * Math.sin(2 * Math.PI * (0.7 + hz * 0.0009) * t + phs[0]!);
    s *= 0.75 + 0.25 * beat;
    // hammer noise burst
    if (i < hammerFrames) {
      const n = (rng() * 2 - 1);
      lp = lp + (n - lp) * hammerLp;
      const hEnv = (1 - i / hammerFrames) * hammerGain;
      s += lp * hEnv;
    }
    // soft attack ramp 2ms
    const attack = Math.min(1, i / Math.max(1, Math.round(0.002 * sr)));
    const releaseMul = i >= envRelease.length && ctxSafeRelease(envRelease, i, len, 0) >= 0 ? 1 : 1;
    void releaseMul;
    const relIdx = i - (len - (envRelease.length - 2));
    const rel = relIdx >= 0 ? envRelease[Math.min(envRelease.length - 1, relIdx)]! : 1;
    out[start + i] = out[start + i]! + s * amp * attack * rel * 0.27;
  }
}

function ctxSafeRelease(_e: Float64Array, _i: number, _len: number, _x: number): number { return 1; }

function renderTineVoice(out: Float64Array, start: number, len: number, sr: number, hz: number, amp: number, params: { brightness: number; sustain: number; vibrato: number; chorus: number }, seed: number, envRelease: Float64Array): void {
  // FM tine piano: 1:1 tine body + higher inharmonic "bell/tine" FM partial and attack bark.
  const rng = mulberry32(seed);
  const bright = params.brightness;
  const tineRatio = 1 + 0.5 * (0.4 + 0.6 * bright); // harmonic tine partial around 1.5–2
  const modIndex = 1.1 + 2.4 * amp * (0.4 + 0.6 * bright);
  const tineIndex = 0.5 + 2.2 * amp * bright;
  const tineHz = hz * (5 + 2 * bright); // bell-like inharmonic tine attack
  const decay = 0.75 + 0.8 * bright + 0.6 * (220 / Math.max(40, hz));
  const attackFrames = Math.round(0.0025 * sr);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const env = Math.exp(-t / decay) + 0.25 * Math.exp(-t / (decay * 0.18));
    const mod = Math.sin(2 * Math.PI * hz * tineRatio * t) * modIndex * Math.exp(-t * 4);
    let carrier = Math.sin(2 * Math.PI * hz * t + mod);
    // bark attack transient
    const bark = Math.sin(2 * Math.PI * tineHz * t) * tineIndex * Math.exp(-t * 18);
    // subtle chorus/vibrato pitch modulation
    if (params.chorus > 0 || params.vibrato > 0) {
      const lfo = Math.sin(2 * Math.PI * (4.5 + params.vibrato * 2) * t);
      carrier *= 1 + params.chorus * 0.06 * Math.sin(2 * Math.PI * 0.6 * t + lfo * 2);
      carrier += params.vibrato * 0.06 * Math.sin(2 * Math.PI * hz * 2 * t + lfo);
    }
    const attack = Math.min(1, i / Math.max(1, attackFrames));
    const relIdx = i - (len - (envRelease.length - 2));
    const rel = relIdx >= 0 ? envRelease[Math.min(envRelease.length - 1, relIdx)]! : 1;
    const noise = i < attackFrames ? (rng() * 2 - 1) * 0.08 * (1 - i / attackFrames) : 0;
    out[start + i] = out[start + i]! + (carrier * env * 0.62 + bark * 0.35 + noise) * amp * attack * rel * 0.34;
  }
}

function renderReedVoice(out: Float64Array, start: number, len: number, sr: number, hz: number, amp: number, params: { brightness: number; sustain: number; vibrato: number; chorus: number }, seed: number, envRelease: Float64Array): void {
  // Reed electric piano: odd-heavy reed spectrum with formant-like bandpass and bell attack.
  const bright = params.brightness;
  const partials = 10;
  const sway = 4.8 + params.vibrato * 3.2;
  const formantHz = 900 + 2200 * bright;
  const formantQ = 2.5 + 4 * bright;
  let lp = 0, bp = 0;
  const alpha = Math.min(0.5, 0.05 + 0.45 * bright);
  const decay = 0.9 + 0.7 * bright + 0.5 * (220 / Math.max(40, hz));
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const vib = params.vibrato * 0.006 * Math.sin(2 * Math.PI * sway * t);
    let s = 0;
    for (let k = 1; k <= partials; k++) {
      const f = hz * k * (1 + vib);
      if (f > sr * 0.45) break;
      // reed-like odd emphasis (1, 0.35, 0.7, 0.2...)
      const a = (k % 2 === 1 ? 1 : 0.38) / Math.pow(k, 1.35 - 0.5 * bright);
      // formant boost
      const fdist = Math.abs(f - formantHz) / (formantHz / formantQ);
      const formant = 1 + 0.9 * Math.exp(-fdist * fdist);
      s += a * formant * Math.sin(2 * Math.PI * f * t) * Math.exp(-t * (0.45 + k * 0.22));
    }
    // attack bell
    s += 0.35 * amp * bright * Math.sin(2 * Math.PI * hz * 4.02 * t) * Math.exp(-t * 28);
    // gentle one-pole tone shaping
    lp = lp + (s - lp) * (0.15 + 0.35 * bright);
    bp = bp + (lp - bp) * alpha;
    let y = bp;
    if (params.chorus > 0) y *= 1 + params.chorus * 0.08 * Math.sin(2 * Math.PI * 0.7 * t + 1.3);
    const env = Math.exp(-t / decay);
    const attack = Math.min(1, i / Math.max(1, Math.round(0.004 * sr)));
    const relIdx = i - (len - (envRelease.length - 2));
    const rel = relIdx >= 0 ? envRelease[Math.min(envRelease.length - 1, relIdx)]! : 1;
    out[start + i] = out[start + i]! + y * env * 0.26 * amp * attack * rel;
  }
}

const DRAWBAR_HARMONICS: readonly number[] = Object.freeze([
  0.5, // 16'
  1.5, // 5 1/3'
  1,   // 8'
  2,   // 4'
  3,   // 2 2/3'
  4,   // 2'
  5,   // 1 3/5'
  6,   // 1 1/3'
  8,   // 1'
]);

function renderOrganVoice(out: Float64Array, start: number, len: number, sr: number, hz: number, amp: number, params: { drawbars: readonly number[]; percussion: number; vibrato: number; chorus: number; brightness: number }, seed: number, envRelease: Float64Array): void {
  // 9-drawbar tonewheel/additive organ with chorus/vibrato scanner, key click and percussion.
  const rng = mulberry32(seed);
  const bars = params.drawbars;
  const vibratoRate = 6.2 + params.vibrato * 0.8;
  const clickFrames = Math.round(0.006 * sr);
  const percHz = hz * 3; // 3rd harmonic percussion default
  const percDecay = 0.14 + 0.2 * (1 - params.brightness);
  let keyClickLp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const vib = params.vibrato * 0.0045 * Math.sin(2 * Math.PI * vibratoRate * t);
    const detune = params.chorus * 0.003 * Math.sin(2 * Math.PI * 0.8 * t + 0.7);
    const f = hz * (1 + vib + detune);
    let s = 0;
    for (let k = 0; k < 9; k++) {
      const level = bars[k]! / 8;
      if (level <= 0) continue;
      const fk = f * DRAWBAR_HARMONICS[k]!;
      if (fk > sr * 0.45) continue;
      // tonewheel leakage: small phase wander / non-ideal waveform
      s += level * 0.24 * Math.sin(2 * Math.PI * fk * t + 0.02 * Math.sin(2 * Math.PI * 0.33 * t + k));
    }
    // tube drive / warmth (tanh-like soft saturation)
    s = Math.tanh(s * (0.9 + 0.5 * params.brightness));
    // percussion click: decaying harmonic burst on note onset
    if (params.percussion > 0) {
      s += params.percussion * 0.5 * Math.sin(2 * Math.PI * percHz * t) * Math.exp(-t / percDecay);
    }
    // key click noise at onset
    if (i < clickFrames) {
      const n = rng() * 2 - 1;
      keyClickLp += (n - keyClickLp) * 0.5;
      s += keyClickLp * (1 - i / clickFrames) * 0.25;
    }
    const attack = Math.min(1, i / Math.max(1, Math.round(0.0025 * sr)));
    const relIdx = i - (len - (envRelease.length - 2));
    const rel = relIdx >= 0 ? envRelease[Math.min(envRelease.length - 1, relIdx)]! : 1;
    out[start + i] = out[start + i]! + s * amp * attack * rel * 0.28;
  }
}

function renderDrumVoice(out: Float64Array, start: number, len: number, sr: number, drum: DrumVoice, amp: number, brightness: number, seed: number): void {
  // Digital synthesis drum kit: deterministic one-shot voices with pitch envelope, filtered noise, choke handled in caller.
  const rng = mulberry32(seed);
  const bright = brightness;
  const dur = drum === "kick" ? 0.45 : drum === "snare" ? 0.32 : drum === "closed_hat" ? 0.09 : drum === "open_hat" ? 0.42 : drum === "clap" ? 0.3 : drum === "rim" ? 0.07 : drum === "crash" ? 1.6 : drum === "ride" ? 1.2 : drum === "shaker" ? 0.2 : drum === "tom_low" ? 0.45 : drum === "tom_mid" ? 0.36 : drum === "tom_high" ? 0.28 : 0.35;
  const n = Math.min(len, Math.round(dur * sr));
  let lp = 0, hpPrev = 0, hp = 0;
  const lpCoeff = 0.08 + 0.75 * bright;
  const hpCoeff = 0.92 - 0.5 * bright;
  const clapBursts = drum === "clap" ? [0, 0.011, 0.023] : [];
  const tomHz = drum === "tom_low" ? 90 : drum === "tom_mid" ? 120 : drum === "tom_high" ? 160 : 100;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const w = rng() * 2 - 1;
    // one-pole lowpass and simple highpass
    lp += (w - lp) * lpCoeff;
    hp = hpCoeff * (hp + lp - hpPrev);
    hpPrev = lp;
    let s = 0;
    switch (drum) {
      case "kick": {
        const f = tomHz + 120 * Math.exp(-t * 32);
        const env = Math.exp(-t * 9);
        s = Math.sin(2 * Math.PI * f * t) * env * 0.95 + lp * Math.exp(-t * 160) * 0.25;
        break;
      }
      case "snare": {
        const body = Math.sin(2 * Math.PI * (185 + 20 * Math.exp(-t * 40)) * t) * Math.exp(-t * 26);
        const wires = (hp * 1.1 + lp * 0.6) * Math.exp(-t * 16);
        s = body * 0.55 + wires * 0.9;
        break;
      }
      case "closed_hat":
      case "open_hat": {
        const decay = drum === "closed_hat" ? 70 : 13;
        s = (hp * 1.15 + lp * 0.25) * Math.exp(-t * decay) * 0.8;
        break;
      }
      case "clap": {
        let env = 0;
        for (const b of clapBursts) if (t >= b) env += Math.exp(-(t - b) * 55) * 0.6;
        s = (hp * 1.0 + lp * 0.5) * Math.min(1, env) * 0.85;
        break;
      }
      case "tom_low": case "tom_mid": case "tom_high": {
        const f = tomHz * (1 + 0.45 * Math.exp(-t * 22));
        s = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 12) * 0.9 + lp * Math.exp(-t * 60) * 0.2;
        break;
      }
      case "rim": {
        s = (Math.sin(2 * Math.PI * 1750 * t) * 0.5 + hp * 0.7) * Math.exp(-t * 95);
        break;
      }
      case "crash": case "ride": {
        const base = drum === "crash" ? 64 : 42;
        const env = Math.exp(-t * (drum === "crash" ? 2.2 : 3.0));
        s = (hp * 0.85 + lp * 0.35) * env * 0.75;
        void base;
        break;
      }
      case "shaker": {
        const env = Math.sin(Math.PI * Math.min(1, t / dur)) ** 2;
        s = hp * env * 0.5;
        break;
      }
    }
    const attack = Math.min(1, i / Math.max(1, Math.round(0.0015 * sr)));
    out[start + i] = out[start + i]! + s * amp * attack * 0.75;
  }
}

/** Describe the playable instrument set and parameter surfaces (machine-readable). */
export const INSTRUMENT_DEFINITIONS = Object.freeze([
  {
    id: "acoustic_piano",
    label: "Acoustic piano",
    controls: ["brightness", "sustain", "releaseMs", "velocityCurve", "polyphony", "tuningCents"],
    expression: ["velocity-dependent brightness and hammer noise", "inharmonic stretched partials", "sustain pedal damping", "per-note tuningCents"],
    model: "Additive inharmonic string partials + hammer-noise burst + octave-pair beating (offline approximation, not sampled).",
  },
  {
    id: "tine_ep",
    label: "Tine electric piano",
    controls: ["brightness", "sustain", "releaseMs", "velocityCurve", "polyphony", "vibrato", "chorus", "tuningCents"],
    expression: ["FM tine body with velocity-scaled modulation", "inharmonic bell attack", "chorus/vibrato", "per-note tuningCents"],
    model: "Two-operator-style FM carrier/modulator plus tine bell transient (offline approximation).",
  },
  {
    id: "reed_ep",
    label: "Reed electric piano",
    controls: ["brightness", "sustain", "releaseMs", "velocityCurve", "polyphony", "vibrato", "chorus", "tuningCents"],
    expression: ["odd-weighted reed partials with formant emphasis", "bell attack", "vibrato/chorus"],
    model: "Additive reed partial bank with formant filter and attack transient.",
  },
  {
    id: "drawbar_organ",
    label: "Drawbar/tonewheel organ",
    controls: ["drawbars[9]", "percussion", "vibrato", "chorus", "brightness", "releaseMs", "polyphony", "tuningCents"],
    expression: ["9 drawbar levels", "key click", "percussion harmonic", "scanner vibrato/chorus", "velocity is tracked but organ level is drawbar-controlled"],
    model: "9 sine drawbar harmonics (16'–1') with soft saturation, key click and percussion.",
  },
  {
    id: "synth_drum_kit",
    label: "Digital synthesis drum kit",
    controls: ["brightness", "velocityCurve", "polyphony", "tuningCents"],
    expression: ["velocity-scaled level and brightness", "pitch envelopes for tom/kick", "choke groups (closed hat chokes open hat)"],
    model: "Deterministic sine/noise synthetic kit: kick, snare, closed/open hat, clap, toms, rim, crash, ride, shaker.",
  },
  {
    id: "sampled_drum_kit",
    label: "Sampled acoustic drum kit",
    controls: ["velocity layers", "round-robin", "choke groups", "polyphony", "tuningCents"],
    expression: ["velocity-layer selection", "round-robin rotation", "choke group voice truncation", "pitch ratio follows tuning/note"],
    model: "Plays only authorised user-supplied sample libraries; validates ranges/limits before compile.",
  },
] as const);

/** Convenience wrappers for the five priority instruments. */
export function renderAcousticPiano(events: readonly InstrumentEvent[], options: Omit<InstrumentRequest, "instrument" | "events"> = {}): InstrumentRenderResult {
  return renderEvents({ ...options, instrument: "acoustic_piano", events: events.map((e) => ({ ...e, instrument: "acoustic_piano" as const })) }, renderVoice);
}
export function renderTineEP(events: readonly InstrumentEvent[], options: Omit<InstrumentRequest, "instrument" | "events"> = {}): InstrumentRenderResult {
  return renderEvents({ ...options, instrument: "tine_ep", events: events.map((e) => ({ ...e, instrument: "tine_ep" as const })) }, renderVoice);
}
export function renderReedEP(events: readonly InstrumentEvent[], options: Omit<InstrumentRequest, "instrument" | "events"> = {}): InstrumentRenderResult {
  return renderEvents({ ...options, instrument: "reed_ep", events: events.map((e) => ({ ...e, instrument: "reed_ep" as const })) }, renderVoice);
}
export function renderOrgan(events: readonly InstrumentEvent[], options: Omit<InstrumentRequest, "instrument" | "events"> = {}): InstrumentRenderResult {
  return renderEvents({ ...options, instrument: "drawbar_organ", events: events.map((e) => ({ ...e, instrument: "drawbar_organ" as const })) }, renderVoice);
}
export function renderSynthDrumKit(events: readonly InstrumentEvent[], options: Omit<InstrumentRequest, "instrument" | "events"> = {}): InstrumentRenderResult {
  return renderEvents({ ...options, instrument: "synth_drum_kit", events: events.map((e) => ({ ...e, instrument: "synth_drum_kit" as const })) }, renderVoice);
}
export function renderSampledDrumKit(events: readonly InstrumentEvent[], library: DrumSampleLibrary, options: Omit<InstrumentRequest, "instrument" | "events" | "library"> = {}): InstrumentRenderResult {
  return renderEvents({ ...options, instrument: "sampled_drum_kit", events: events.map((e) => ({ ...e, instrument: "sampled_drum_kit" as const })), library }, renderVoice);
}

/** Generic entry point. */
export function renderInstrument(request: InstrumentRequest): InstrumentRenderResult {
  return renderEvents(request, renderVoice);
}
