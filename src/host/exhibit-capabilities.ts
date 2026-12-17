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

function escapeXmlAttr(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export const EXHIBIT_CAPABILITIES: readonly CapabilityContract[] = [
  {
    name: "gfx.segment",
    version: "1",
    effect: "graphics",
    description: "Emit a styled 2D vector line segment",
    parameters: [
      { name: "x1", type: TYPE_NUM, min: -1000, max: 1000 },
      { name: "y1", type: TYPE_NUM, min: -1000, max: 1000 },
      { name: "x2", type: TYPE_NUM, min: -1000, max: 1000 },
      { name: "y2", type: TYPE_NUM, min: -1000, max: 1000 },
      { name: "color", type: TYPE_TEXT, maxLength: 7, format: "hex_color" },
      { name: "width", type: TYPE_NUM, min: 0.1, max: 20 },
    ],
    result: "action",
  },
  {
    name: "music.tone",
    version: "1",
    effect: "audio",
    description: "Schedule a tuned musical tone at exact rational beat time",
    parameters: [
      { name: "hz", type: TYPE_NUM, min: 20, max: 20000 },
      { name: "start_n", type: TYPE_NUM, min: -100000, max: 100000, integer: true },
      { name: "start_d", type: TYPE_NUM, min: 1, max: 100000, integer: true },
      { name: "dur_n", type: TYPE_NUM, min: 1, max: 100000, integer: true },
      { name: "dur_d", type: TYPE_NUM, min: 1, max: 100000, integer: true },
      { name: "velocity", type: TYPE_NUM, min: 0, max: 1 },
      { name: "step", type: TYPE_NUM, min: -60, max: 60, integer: true },
      { name: "tuning", type: TYPE_TEXT, enum: ["12-edo", "19-edo", "31-edo", "just-5limit"] },
    ],
    result: "action",
  },
  {
    name: "anim.keyframe",
    version: "1",
    effect: "animation",
    description: "Schedule a finite animation keyframe at exact rational beat time",
    parameters: [
      { name: "t_n", type: TYPE_NUM, min: -100000, max: 100000, integer: true },
      { name: "t_d", type: TYPE_NUM, min: 1, max: 100000, integer: true },
      { name: "x", type: TYPE_NUM, min: -1000, max: 1000 },
      { name: "y", type: TYPE_NUM, min: -1000, max: 1000 },
      { name: "scale", type: TYPE_NUM, min: 0.05, max: 10 },
      { name: "rotation_deg", type: TYPE_NUM, min: -3600, max: 3600 },
      { name: "color", type: TYPE_TEXT, maxLength: 7, format: "hex_color" },
    ],
    result: "action",
  },
];

export const EXHIBIT_MANIFEST = createManifest(EXHIBIT_CAPABILITIES);

export function createExhibitHost() {
  const segments: { x1: number; y1: number; x2: number; y2: number; color: string; width: number }[] = [];
  const tones: { hz: number; startN: number; startD: number; durN: number; durD: number; velocity: number; step: number; tuning: string }[] = [];
  const keyframes: { tN: number; tD: number; x: number; y: number; scale: number; rotationDeg: number; color: string }[] = [];

  const executors: Record<string, CapabilityExecutor> = {
    "gfx.segment": ([x1, y1, x2, y2, color, width]) => {
      const safeColor = assertHexColor(color, "gfx.segment.color");
      const seg = { x1: x1 as number, y1: y1 as number, x2: x2 as number, y2: y2 as number, color: safeColor, width: width as number };
      segments.push(seg);
      return seg;
    },
    "music.tone": ([hz, startN, startD, durN, durD, velocity, step, tuning]) => {
      const tone = {
        hz: hz as number,
        startN: startN as number,
        startD: startD as number,
        durN: durN as number,
        durD: durD as number,
        velocity: velocity as number,
        step: step as number,
        tuning: tuning as string,
      };
      tones.push(tone);
      return tone;
    },
    "anim.keyframe": ([tN, tD, x, y, scale, rotationDeg, color]) => {
      const safeColor = assertHexColor(color, "anim.keyframe.color");
      const kf = {
        tN: tN as number,
        tD: tD as number,
        x: x as number,
        y: y as number,
        scale: scale as number,
        rotationDeg: rotationDeg as number,
        color: safeColor,
      };
      keyframes.push(kf);
      return kf;
    },
  };

  const grants: HostGrants = {
    allowedCapabilities: new Set(EXHIBIT_CAPABILITIES.map((c) => c.name)),
    allowedEffects: new Set(["graphics", "audio", "animation"]),
    maxActions: 500,
    maxPayloadBytes: 65_536,
  };

  const toSvg = () => {
    const MAX_SVG_SEGMENTS = 500;
    const MAX_SVG_BYTES = 65_536;
    if (segments.length > MAX_SVG_SEGMENTS) {
      throw new Error(`SVG_ELEMENT_LIMIT: ${segments.length} segments exceeds max ${MAX_SVG_SEGMENTS}`);
    }
    const lines = segments.map((s) => {
      const safeColor = escapeXmlAttr(assertHexColor(s.color, "gfx.segment.color"));
      return `  <line x1="${s.x1.toFixed(2)}" y1="${s.y1.toFixed(2)}" x2="${s.x2.toFixed(2)}" y2="${s.y2.toFixed(2)}" stroke="${safeColor}" stroke-width="${s.width.toFixed(2)}" stroke-linecap="round"/>`;
    });
    const svg = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-120 -120 240 240" width="360" height="360">`,
      `  <rect x="-120" y="-120" width="240" height="240" fill="#111318"/>`,
      ...lines,
      `</svg>`,
    ].join("\n");
    if (new TextEncoder().encode(svg).byteLength > MAX_SVG_BYTES) {
      throw new Error(`SVG_BYTE_LIMIT: serialized SVG exceeds ${MAX_SVG_BYTES} bytes`);
    }
    return svg;
  };

  return { segments, tones, keyframes, executors, grants, manifest: EXHIBIT_MANIFEST, toSvg };
}
