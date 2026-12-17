import {
  CapabilityContract,
  TYPE_BOOL,
  TYPE_NUM,
  TYPE_TEXT,
  typeRecord,
} from "../core/types.js";
import { createManifest } from "./registry.js";
import { CapabilityExecutor, HostGrants } from "./runner.js";

export const TURTLE_CAPABILITIES: readonly CapabilityContract[] = [
  {
    name: "turtle.forward",
    version: "1",
    effect: "graphics",
    description: "Move turtle forward by distance units",
    parameters: [{ name: "distance", type: TYPE_NUM, min: -1000, max: 1000 }],
    result: "action",
  },
  {
    name: "turtle.turn",
    version: "1",
    effect: "graphics",
    description: "Turn turtle clockwise by degrees",
    parameters: [{ name: "degrees", type: TYPE_NUM, min: -360, max: 360 }],
    result: "action",
  },
  {
    name: "turtle.pen",
    version: "1",
    effect: "graphics",
    description: "Set pen down (true) or up (false)",
    parameters: [{ name: "down", type: TYPE_BOOL }],
    result: "action",
  },
  {
    name: "turtle.move",
    version: "1",
    effect: "graphics",
    description: "Move turtle to coordinates without drawing",
    parameters: [
      { name: "x", type: TYPE_NUM, min: -1000, max: 1000 },
      { name: "y", type: TYPE_NUM, min: -1000, max: 1000 },
    ],
    result: "action",
  },
  {
    name: "turtle.color",
    version: "1",
    effect: "graphics",
    description: "Set ink color name",
    parameters: [{ name: "name", type: TYPE_TEXT, maxLength: 32, enum: ["ink", "blue", "grey", "rust"] }],
    result: "action",
  },
];

export const MUSIC_CAPABILITIES: readonly CapabilityContract[] = [
  {
    name: "music.note",
    version: "1",
    effect: "audio",
    description: "Schedule a MIDI note event",
    parameters: [
      { name: "pitch", type: TYPE_NUM, min: 0, max: 127, integer: true },
      { name: "start", type: TYPE_NUM, min: 0, max: 10000 },
      { name: "duration", type: TYPE_NUM, min: 0.01, max: 64 },
      { name: "velocity", type: TYPE_NUM, min: 0, max: 1 },
    ],
    result: "action",
  },
  {
    name: "music.tempo",
    version: "1",
    effect: "audio",
    description: "Set playback tempo in BPM",
    parameters: [{ name: "bpm", type: TYPE_NUM, min: 20, max: 300 }],
    result: "action",
  },
];

export const UI_CAPABILITIES: readonly CapabilityContract[] = [
  {
    name: "ui.text",
    version: "1",
    effect: "ui",
    description: "Set text of a named UI slot",
    parameters: [
      { name: "slot", type: TYPE_TEXT, maxLength: 64 },
      { name: "value", type: TYPE_TEXT, maxLength: 512 },
    ],
    result: "action",
  },
  {
    name: "ui.badge",
    version: "1",
    effect: "ui",
    description: "Set badge label and tone",
    parameters: [
      { name: "slot", type: TYPE_TEXT, maxLength: 64 },
      { name: "label", type: TYPE_TEXT, maxLength: 64 },
      { name: "tone", type: TYPE_TEXT, enum: ["neutral", "ok", "warn"] },
    ],
    result: "action",
  },
  {
    name: "ui.enable",
    version: "1",
    effect: "ui",
    description: "Enable or disable a UI control",
    parameters: [
      { name: "control", type: TYPE_TEXT, maxLength: 64 },
      { name: "enabled", type: TYPE_BOOL },
    ],
    result: "action",
  },
];

export const DATA_CAPABILITIES: readonly CapabilityContract[] = [
  {
    name: "data.emit",
    version: "1",
    effect: "data",
    description: "Emit a labeled numeric/text summary record",
    parameters: [
      { name: "channel", type: TYPE_TEXT, maxLength: 64 },
      { name: "payload", type: typeRecord({ label: TYPE_TEXT, value: TYPE_NUM }) },
    ],
    result: "action",
  },
];

export const ALL_REFERENCE_CAPABILITIES: readonly CapabilityContract[] = [
  ...TURTLE_CAPABILITIES,
  ...MUSIC_CAPABILITIES,
  ...UI_CAPABILITIES,
  ...DATA_CAPABILITIES,
];

export const REFERENCE_MANIFEST = createManifest(ALL_REFERENCE_CAPABILITIES);

export function createTurtleHost() {
  const state = { x: 0, y: 0, heading: 0, penDown: true, color: "ink" };
  const segments: { x1: number; y1: number; x2: number; y2: number; color: string }[] = [];

  const executors: Record<string, CapabilityExecutor> = {
    "turtle.forward": ([dist]) => {
      const d = dist as number;
      const rad = (state.heading * Math.PI) / 180;
      const nx = state.x + d * Math.cos(rad);
      const ny = state.y + d * Math.sin(rad);
      if (state.penDown) {
        segments.push({ x1: state.x, y1: state.y, x2: nx, y2: ny, color: state.color });
      }
      state.x = nx;
      state.y = ny;
      return { x: nx, y: ny };
    },
    "turtle.turn": ([deg]) => {
      state.heading = (state.heading + (deg as number)) % 360;
      return { heading: state.heading };
    },
    "turtle.pen": ([down]) => {
      state.penDown = down as boolean;
      return { penDown: state.penDown };
    },
    "turtle.move": ([x, y]) => {
      state.x = x as number;
      state.y = y as number;
      return { x: state.x, y: state.y };
    },
    "turtle.color": ([name]) => {
      state.color = name as string;
      return { color: state.color };
    },
  };

  return { state, segments, executors };
}

export function createMusicHost() {
  let tempo = 120;
  const notes: { pitch: number; start: number; duration: number; velocity: number }[] = [];
  const executors: Record<string, CapabilityExecutor> = {
    "music.tempo": ([bpm]) => {
      tempo = bpm as number;
      return { tempo };
    },
    "music.note": ([pitch, start, duration, velocity]) => {
      const note = {
        pitch: pitch as number,
        start: start as number,
        duration: duration as number,
        velocity: velocity as number,
      };
      notes.push(note);
      return note;
    },
  };
  return { getTempo: () => tempo, notes, executors };
}

export function createUiHost() {
  const texts: Record<string, string> = {};
  const badges: Record<string, { label: string; tone: string }> = {};
  const enabled: Record<string, boolean> = {};
  const executors: Record<string, CapabilityExecutor> = {
    "ui.text": ([slot, value]) => {
      texts[slot as string] = value as string;
      return { slot, value };
    },
    "ui.badge": ([slot, label, tone]) => {
      badges[slot as string] = { label: label as string, tone: tone as string };
      return { slot, label, tone };
    },
    "ui.enable": ([control, flag]) => {
      enabled[control as string] = flag as boolean;
      return { control, enabled: flag };
    },
  };
  return { texts, badges, enabled, executors };
}

export function createDataHost() {
  const records: { channel: string; payload: { label: string; value: number } }[] = [];
  const executors: Record<string, CapabilityExecutor> = {
    "data.emit": ([channel, payload]) => {
      const rec = {
        channel: channel as string,
        payload: payload as { label: string; value: number },
      };
      records.push(rec);
      return rec;
    },
  };
  return { records, executors };
}

export function createCombinedReferenceHost() {
  const turtle = createTurtleHost();
  const music = createMusicHost();
  const ui = createUiHost();
  const data = createDataHost();
  const executors: Record<string, CapabilityExecutor> = {
    ...turtle.executors,
    ...music.executors,
    ...ui.executors,
    ...data.executors,
  };
  const grants: HostGrants = {
    allowedCapabilities: new Set(ALL_REFERENCE_CAPABILITIES.map((c) => c.name)),
    allowedEffects: new Set(["graphics", "audio", "ui", "data"]),
    maxActions: 1000,
    maxPayloadBytes: 65_536,
  };
  return { turtle, music, ui, data, executors, grants, manifest: REFERENCE_MANIFEST };
}
