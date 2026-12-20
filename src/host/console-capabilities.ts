import { CapabilityContract, TYPE_NUM, TYPE_TEXT } from "../core/types.js";
import { createManifest } from "./registry.js";
import { CapabilityExecutor, HostGrants } from "./runner.js";

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function assertHexColor(val: unknown, label: string): string {
  if (typeof val !== "string" || !HEX_COLOR_RE.test(val)) {
    throw new Error(`${label}: invalid hex color '${String(val)}'`);
  }
  return val;
}

export const CONSOLE_CAPABILITIES: readonly CapabilityContract[] = [
  {
    name: "console.draw_circle",
    version: "1",
    effect: "graphics",
    description: "Draw a circle on the active console canvas",
    parameters: [
      { name: "cx", type: TYPE_NUM, min: -1000, max: 1000 },
      { name: "cy", type: TYPE_NUM, min: -1000, max: 1000 },
      { name: "r", type: TYPE_NUM, min: 0, max: 1000 },
      { name: "color", type: TYPE_TEXT, maxLength: 7, format: "hex_color" },
    ],
    result: "action",
  },
  {
    name: "console.draw_rect",
    version: "1",
    effect: "graphics",
    description: "Draw a rectangle on the active console canvas",
    parameters: [
      { name: "x", type: TYPE_NUM, min: -1000, max: 1000 },
      { name: "y", type: TYPE_NUM, min: -1000, max: 1000 },
      { name: "width", type: TYPE_NUM, min: 0, max: 1000 },
      { name: "height", type: TYPE_NUM, min: 0, max: 1000 },
      { name: "color", type: TYPE_TEXT, maxLength: 7, format: "hex_color" },
    ],
    result: "action",
  },
  {
    name: "console.draw_line",
    version: "1",
    effect: "graphics",
    description: "Draw a line segment on the active console canvas",
    parameters: [
      { name: "x1", type: TYPE_NUM, min: -1000, max: 1000 },
      { name: "y1", type: TYPE_NUM, min: -1000, max: 1000 },
      { name: "x2", type: TYPE_NUM, min: -1000, max: 1000 },
      { name: "y2", type: TYPE_NUM, min: -1000, max: 1000 },
      { name: "color", type: TYPE_TEXT, maxLength: 7, format: "hex_color" },
    ],
    result: "action",
  },
  {
    name: "console.play_tone",
    version: "1",
    effect: "audio",
    description: "Schedule a bounded tone on the console audio engine",
    parameters: [
      { name: "hz", type: TYPE_NUM, min: 20, max: 16000 },
      { name: "dur_n", type: TYPE_NUM, integer: true, min: 1, max: 1000 },
      { name: "dur_d", type: TYPE_NUM, integer: true, min: 1, max: 1000 },
      { name: "waveform", type: TYPE_TEXT, enum: ["sine", "triangle", "square", "sawtooth", "noise"] },
      { name: "gain", type: TYPE_NUM, min: 0, max: 1 },
    ],
    result: "action",
  },
  {
    name: "console.clear",
    version: "1",
    effect: "graphics",
    description: "Clear the console canvas",
    parameters: [],
    result: "action",
  },
];

export const CONSOLE_MANIFEST = createManifest(CONSOLE_CAPABILITIES);

export function createConsoleHost() {
  const shapes: Record<string, unknown>[] = [];
  const tones: { readonly hz: number; readonly durN: number; readonly durD: number; readonly waveform: string; readonly gain: number }[] = [];

  const grants: HostGrants = {
    allowedCapabilities: new Set(CONSOLE_CAPABILITIES.map((c) => c.name)),
    allowedEffects: new Set(["graphics", "audio"]),
    maxActions: 256,
    maxPayloadBytes: 65536,
  };

  const executors: Record<string, CapabilityExecutor> = {
    "console.draw_circle": ([cx, cy, r, color]) => {
      shapes.push({ type: "circle", cx, cy, r, fill: assertHexColor(color, "color"), stroke: "none" });
      return "ok";
    },
    "console.draw_rect": ([x, y, width, height, color]) => {
      shapes.push({ type: "rect", x, y, width, height, fill: assertHexColor(color, "color"), stroke: "none" });
      return "ok";
    },
    "console.draw_line": ([x1, y1, x2, y2, color]) => {
      shapes.push({ type: "line", x1, y1, x2, y2, stroke: assertHexColor(color, "color"), strokeWidth: 2 });
      return "ok";
    },
    "console.play_tone": ([hz, durN, durD, waveform, gain]) => {
      tones.push({
        hz: hz as number,
        durN: durN as number,
        durD: durD as number,
        waveform: String(waveform),
        gain: gain as number,
      });
      return "ok";
    },
    "console.clear": () => {
      shapes.length = 0;
      return "ok";
    },
  };

  return { manifest: CONSOLE_MANIFEST, grants, executors, shapes, tones };
}
