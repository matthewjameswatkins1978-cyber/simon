/**
 * Simon Baby Connect — first complete live vertical slice.
 *
 * A clearly labelled virtual MIDI controller (no physical hardware required)
 * drives SIMON through a validated Connect live session, produces musical
 * events through Baby Sound (pattern -> score -> SMF MIDI + optional rendered
 * WAV), and controls a visual parameter through Baby Graphics (beat-domain
 * keyframe value + Bauhaus scene/SVG).
 *
 * The host drains the controller and drives the shared clock; no interpreter
 * runs inside a callback. Everything here is deterministic and pure.
 */

import { makeRat, type RatValue } from "../../../core/rational.js";
import { sha256Hex } from "../../../core/hash.js";
import type { PureFnContext, SimonValue } from "../../../core/types.js";
import { validateTimebase, type Timebase } from "../../shared/index.js";
import { buildScore, encodeMidi, type BabyEvent, type BabyPattern, type BabyScore } from "../../sound/groovebox.js";
import { ANIMATION_FUNCTIONS } from "../../graphics/animation.js";
import { GEOMETRY_FUNCTIONS } from "../../graphics/geometry.js";
import { SVG_FUNCTIONS } from "../../graphics/svg.js";
import { renderBabyScore, type BabyRenderResult } from "../../../host/baby-sound-render.js";
import type { HostGrants } from "../../../host/runner.js";
import {
  LiveMidiSession,
  VirtualMidiEndpoint,
  VirtualMidiTransport,
  MIDI1_LIMITS,
  encodeMidi1,
  type Midi1Event,
  type MidiPort,
} from "./midi.js";
import { SharedClock } from "./clock.js";
import {
  UniversalControllerRouter,
  type ControllerBinding,
  type ControllerInputEvent,
  type ControllerMapDocument,
  type MappedParamValue,
} from "./cv.js";
import { LightingRig, SimulatedLightingTransport, fixtureToDmxSlots, type FixtureDefinition } from "./lighting.js";

export interface LiveSliceOptions {
  readonly tempoBpm?: RatValue;
  readonly sampleRate?: number;
  readonly fps?: number;
  readonly renderAudio?: boolean;
  readonly title?: string;
}

export interface CapturedLiveNote {
  readonly note: number;
  readonly velocity: number; // 0..1
  readonly onsetBeat: RatValue;
  readonly durationBeats: RatValue;
  readonly channel: number;
}

export interface LiveSliceResult {
  readonly ok: boolean;
  readonly title: string;
  readonly controller: { readonly endpointId: string; readonly kind: string };
  readonly midi: {
    readonly eventsReceived: number;
    readonly noteOns: number;
    readonly noteOffs: number;
    readonly controls: number;
    readonly pitchBends: number;
    readonly clockTicks: number;
    readonly sysexAccepted: number;
    readonly sysexRefused: number;
    readonly errors: number;
  };
  readonly clock: { readonly beats: RatValue; readonly hostMs: number; readonly videoFrame: number; readonly audioSample: number };
  readonly sound: {
    readonly pattern: BabyPattern;
    readonly score: BabyScore;
    readonly midiBytes: number;
    readonly midiSha256: string;
    readonly wavBytes?: number;
    readonly wavSha256?: string;
    readonly audioFrames?: number;
    readonly peak?: number;
    readonly rms?: number;
  };
  readonly graphics: {
    readonly tension: number;
    readonly keyframeValue: number;
    readonly svg: string;
    readonly svgSha256: string;
  };
  readonly mapped: readonly MappedParamValue[];
  readonly lighting: { readonly dmxBytes: number; readonly frameBytes: readonly number[] };
}

const DEFAULT_MAP: ControllerMapDocument = {
  schema: "simon.connect.controller-map.v1",
  name: "live-slice-default",
  bindings: [
    {
      id: "cc1-sweep",
      source: { kind: "midi_cc", channel: 0, number: 1 },
      mode: "absolute",
      sensitivity: 1,
      smoothingMs: 20,
      maxRatePerSec: 8,
      mappings: [
        { id: "sound.brightness", target: "sound.brightness", outMin: 0.15, outMax: 0.95, unit: "norm", curve: "linear" },
        { id: "graphics.tension", target: "graphics.tension", outMin: 0, outMax: 1, unit: "norm", curve: "scurve" },
        { id: "lighting.intensity", target: "lighting.intensity", outMin: 0, outMax: 0.8, unit: "norm", curve: "linear" },
      ],
      feedback: { kind: "led" },
    },
  ],
};

const SLICE_FIXTURE: FixtureDefinition = {
  id: "slice-wash",
  name: "Virtual Wash (fixture, not hardware)",
  kind: "wash",
  protocol: "dmx512",
  universe: 0,
  address: 1,
  channels: { intensity: 0, red: 1, green: 2, blue: 3 },
  capabilities: { dimmer: true, color: true, position: false, strobe: false, maxStrobeHz: 0 },
  groupIds: ["slice"],
  maxOutput: 0.8,
  safeIntensity: 0,
};

function invokeGfx(name: string, args: readonly SimonValue[]): SimonValue {
  const fn = [...ANIMATION_FUNCTIONS, ...GEOMETRY_FUNCTIONS, ...SVG_FUNCTIONS].find((f) => f.name === name);
  if (!fn) throw new Error(`graphics function '${name}' not found`);
  return fn.impl(args, {} as PureFnContext);
}

/**
 * Build a Sound pattern from captured live notes (bounded to one 16-step bar
 * for the slice; notes outside the bar are folded by onset step).
 */
export function notesToSoundPattern(notes: readonly CapturedLiveNote[], seed = 20261223): BabyPattern {
  const steps: Array<{ on: boolean; step: number; velocity: number; gateBeats: RatValue; accent?: boolean }> = Array.from({ length: 16 }, () => ({ on: false, step: 0, velocity: 0.8, gateBeats: makeRat(1, 4) }));
  for (const n of notes) {
    const stepIndex = Math.min(15, Math.max(0, Math.floor((n.onsetBeat.n / n.onsetBeat.d) * 4)));
    const prev = steps[stepIndex]!;
    steps[stepIndex] = {
      on: true,
      step: n.note - 60,
      velocity: prev.on ? Math.max(prev.velocity, Math.min(1, n.velocity)) : Math.min(1, Math.max(0.05, n.velocity)),
      gateBeats: n.durationBeats.n > 0 && n.durationBeats.d > 0 ? n.durationBeats : makeRat(1, 4),
      accent: n.velocity > 0.8,
    };
  }
  // Ensure at least one sounding step so the slice always renders musical events.
  if (!steps.some((s) => s.on)) {
    steps[0] = { on: true, step: 0, velocity: 0.8, gateBeats: makeRat(1, 4) };
    steps[8] = { on: true, step: 7, velocity: 0.65, gateBeats: makeRat(1, 4) };
  }
  return {
    id: "live-slice",
    bars: 1,
    stepsPerBar: 16,
    subdivisionBeats: makeRat(1, 4),
    swing: 0,
    seed,
    tracks: [
      {
        id: "lead",
        presetId: "lead_glass_fm",
        kind: "synth",
        lengthSteps: 16,
        steps,
        channel: 0,
        rootStep: 0,
      },
    ],
  };
}

/**
 * Run the complete virtual-controller -> SIMON -> Sound + Graphics slice.
 * The `drive` callback receives the controller endpoint so a host/demo can
 * send raw MIDI 1.0 bytes at explicit monotonic host times.
 */
export async function runLiveVerticalSlice(
  options: LiveSliceOptions & {
    readonly drive: (controller: {
      readonly send: (event: Midi1Event) => Promise<{ readonly ok: boolean; readonly error?: string }>;
      readonly advance: (ms: number) => void;
      readonly endpoint: VirtualMidiEndpoint;
      readonly hostMs: () => number;
    }) => Promise<void>;
  }
): Promise<LiveSliceResult> {
  const tempoBpm = options.tempoBpm ?? makeRat(120, 1);
  const sampleRate = options.sampleRate ?? 48_000;
  const fps = options.fps ?? 24;
  const timebase: Timebase = validateTimebase({ tempoBpm, meter: { num: 4, den: 4, beatUnit: "quarter" }, ppq: 960, sampleRate, fps });
  const clock = new SharedClock<unknown>(timebase, { owner: "host", lateToleranceMs: 50 });
  const router = new UniversalControllerRouter(DEFAULT_MAP);

  const { controller, instrument } = VirtualMidiEndpoint.createPair("slice", { allowSysex: false });
  const transport = new VirtualMidiTransport([controller, instrument]);
  // The host session listens on the instrument side; the virtual controller sends to it.
  const port: MidiPort = await transport.open(instrument.info.id);
  const controllerPort: MidiPort = await transport.open(controller.info.id);
  const session = new LiveMidiSession(port, { authorization: { sysex: false }, maxQueue: MIDI1_LIMITS.maxQueue });

  let hostNow = 0;
  clock.start(hostNow);

  const notes: CapturedLiveNote[] = [];
  const pending = new Map<string, { readonly note: number; readonly velocity: number; readonly onsetBeat: RatValue; readonly channel: number; readonly order: number }>();
  let order = 0;
  let eventsReceived = 0;
  let noteOns = 0;
  let noteOffs = 0;
  let controls = 0;
  let pitchBends = 0;
  let clockTicks = 0;
  let pitchBendNorm = 0;
  const mapped: MappedParamValue[] = [];

  const processEvents = (): void => {
    for (const ev of session.drain(256)) {
      eventsReceived += 1;
      if (ev.kind === "clock") {
        clockTicks += 1;
      } else if (ev.kind === "noteOn") {
        noteOns += 1;
        const onBeat = clock.snapshot(hostNow).beats;
        pending.set(`${ev.channel}:${ev.note}`, { note: ev.note, velocity: ev.velocity / 127, onsetBeat: onBeat, channel: ev.channel, order: order++ });
      } else if (ev.kind === "noteOff") {
        noteOffs += 1;
        const key = `${ev.channel}:${ev.note}`;
        const p = pending.get(key);
        if (p) {
          // Exact rational duration: use max(1/16, now - onset) via snapshot beats.
          const nowBeat = clock.snapshot(hostNow).beats;
          const deltaNum = nowBeat.n * p.onsetBeat.d - p.onsetBeat.n * nowBeat.d;
          const duration = deltaNum > 0
            ? makeRat(deltaNum, nowBeat.d * p.onsetBeat.d)
            : makeRat(1, 16);
          notes.push({ note: p.note, velocity: p.velocity, onsetBeat: p.onsetBeat, durationBeats: duration, channel: p.channel });
          pending.delete(key);
        }
      } else if (ev.kind === "controlChange") {
        controls += 1;
        const input: ControllerInputEvent = { source: { kind: "midi_cc", channel: ev.channel, number: ev.controller }, value: ev.value / 127, hostMs: hostNow };
        mapped.push(...router.handleInput(input));
      } else if (ev.kind === "pitchBend") {
        pitchBends += 1;
        pitchBendNorm = (ev.value - 8192) / 8192;
      } else if (ev.kind === "sysex") {
        // Refused upstream because this transport has sysex:false.
      }
    }
  };

  await options.drive({
    send: async (event) => {
      const r = await controllerPort.send(encodeMidi1(event));
      processEvents();
      return r;
    },
    advance: (ms: number) => {
      if (!Number.isFinite(ms) || ms < 0) throw new Error("advance(ms) requires a non-negative finite duration");
      hostNow += ms;
      processEvents();
    },
    endpoint: controller,
    hostMs: () => hostNow,
  });

  processEvents();
  // Close any still-held notes deterministically (stuck-note recovery at disconnection).
  for (const [key, p] of pending) {
    notes.push({ note: p.note, velocity: p.velocity, onsetBeat: p.onsetBeat, durationBeats: makeRat(1, 4), channel: p.channel });
    pending.delete(key);
  }
  // Advance transport to capture a short timeline for the visual/audio snapshot.
  hostNow += 1000;
  processEvents();
  const snap = clock.snapshot(hostNow);

  // ---- Sound: live notes -> pattern -> score -> SMF MIDI (+ optional WAV) ----
  const pattern = notesToSoundPattern(notes);
  const score = buildScore(pattern, "12-edo", tempoBpm);
  const midi = encodeMidi(score, 480);
  let wav: BabyRenderResult | undefined;
  if (options.renderAudio) {
    const grants: HostGrants = { allowedCapabilities: new Set(["audio.render_wav"]), maxActions: 16, maxPayloadBytes: 1_048_576 };
    wav = renderBabyScore(score, grants, { sampleRate, maxSeconds: 10 });
  }

  // ---- Graphics: beat keyframe + controller-driven tension scene/SVG ----
  const beatKeys = [
    { beat: makeRat(0, 1), value: 0.2, ease: "linear" },
    { beat: makeRat(1, 4), value: 0.85, ease: "cosine" },
    { beat: makeRat(1, 2), value: 0.35, ease: "cosine" },
    { beat: makeRat(1, 1), value: 0.9, ease: "linear" },
  ];
  const keyframeValue = Number(invokeGfx("gfx.beat_keyframe_value", [beatKeys as unknown as SimonValue, tempoBpm as unknown as SimonValue, fps, snap.beats as unknown as SimonValue]) as number);
  const latestTension = [...mapped].reverse().find((m) => m.target === "graphics.tension")?.value;
  const tension = Math.max(0, Math.min(1, (latestTension ?? 0.35) * 0.7 + keyframeValue * 0.3 + pitchBendNorm * 0.05));
  const scene = invokeGfx("gfx.geometry_bauhaus", [320, 320, ["#1b1b1b", "#d94f30", "#2b59c3", "#e8d8b0"] as unknown as SimonValue, tension, 42]);
  const svg = String(invokeGfx("gfx.scene_svg", [scene, 320, 320]));

  // ---- Lighting: same controller coherently drives a semantic fixture ----
  const lightingTransport = new SimulatedLightingTransport();
  const rig = new LightingRig({ fixtures: [SLICE_FIXTURE], disconnectPolicy: "safe" }, lightingTransport);
  const lightIntensity = Math.max(0, Math.min(0.8, mapped.filter((m) => m.target === "lighting.intensity").at(-1)?.value ?? 0.4));
  rig.setFixture("slice-wash", { intensity: lightIntensity, color: { r: tension, g: 0.4, b: 1 - tension } });
  await rig.renderFrame(hostNow);
  const dmxFrame = lightingTransport.sent.at(-1)?.bytes ?? new Uint8Array(0);

  const stats = session.stats;
  const result: LiveSliceResult = {
    ok: stats.errors === 0,
    title: options.title ?? "SIMON Live Vertical Slice",
    controller: { endpointId: controller.info.id, kind: controller.info.kind },
    midi: {
      eventsReceived,
      noteOns,
      noteOffs,
      controls,
      pitchBends,
      clockTicks,
      sysexAccepted: 0,
      sysexRefused: stats.sysexRefused,
      errors: stats.errors,
    },
    clock: { beats: snap.beats, hostMs: snap.hostMs, videoFrame: snap.videoFrame, audioSample: snap.audioSample },
    sound: {
      pattern,
      score,
      midiBytes: midi.length,
      midiSha256: sha256Hex(Array.from(midi).map((b) => b.toString(16).padStart(2, "0")).join("")),
      wavBytes: wav?.wavBytes,
      wavSha256: wav?.sha256,
      audioFrames: wav?.frames,
      peak: wav?.peak,
      rms: wav?.rms,
    },
    graphics: {
      tension,
      keyframeValue,
      svg,
      svgSha256: sha256Hex(svg),
    },
    mapped,
    lighting: { dmxBytes: dmxFrame.length, frameBytes: Array.from(dmxFrame.slice(0, 8)) },
  };
  return result;
}

/** Convenience demo driver: a deterministic sequence of virtual controller moves. */
export async function driveVirtualControllerDemo(controller: {
  readonly send: (event: Midi1Event) => Promise<{ readonly ok: boolean; readonly error?: string }>;
  readonly advance: (ms: number) => void;
  readonly hostMs: () => number;
}): Promise<void> {
  const send = async (ev: Midi1Event): Promise<void> => {
    const r = await controller.send(ev);
    if (!r.ok) throw new Error(`virtual controller send failed: ${r.error ?? "unknown"}`);
  };
  const advance = controller.advance;
  await send({ kind: "start" });
  advance(50);
  await send({ kind: "clock" });
  advance(20);
  await send({ kind: "controlChange", channel: 0, controller: 1, value: 104 });
  advance(20);
  await send({ kind: "noteOn", channel: 0, note: 60, velocity: 112 });
  advance(125);
  await send({ kind: "clock" });
  await send({ kind: "pitchBend", channel: 0, value: 9000 });
  advance(125);
  await send({ kind: "noteOff", channel: 0, note: 60, velocity: 0 });
  advance(50);
  await send({ kind: "noteOn", channel: 0, note: 64, velocity: 96 });
  advance(125);
  await send({ kind: "clock" });
  advance(125);
  await send({ kind: "noteOff", channel: 0, note: 64, velocity: 0 });
  advance(50);
  await send({ kind: "noteOn", channel: 0, note: 67, velocity: 120 });
  advance(250);
  await send({ kind: "noteOff", channel: 0, note: 67, velocity: 0 });
  await send({ kind: "stop" });
}
