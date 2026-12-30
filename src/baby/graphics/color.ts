/*
 * Simon Baby Graphics — perceptual colour (OKLab / OKLCH) and palette harmony.
 *
 * Ported and adapted from research/graphics R1 prototypes/lib/geom.js
 * (commit 8c0d1dc, MIT lane). OKLab matrices: Bjorn Ottosson, "OKLab" (2020),
 * public domain. Clean-room adaptation; zero runtime dependencies; browser +
 * Node pure (no node:*, no eval/Function).
 *
 * All functions are pure and deterministic. Colours are #rrggbb hex text
 * (matching std.scene conventions) or {r,g,b} records in 0..1 sRGB.
 */
import { DataBoundaryError } from "../../core/data.js";
import {
  PureFnContract,
  SimonValue,
  TYPE_BOOL,
  TYPE_NUM,
  TYPE_TEXT,
  typeList,
  typeRecord,
} from "../../core/types.js";

export const TYPE_RGB = typeRecord({ r: TYPE_NUM, g: TYPE_NUM, b: TYPE_NUM });
export const TYPE_OKLAB = typeRecord({ L: TYPE_NUM, a: TYPE_NUM, b: TYPE_NUM });
export const TYPE_OKLCH = typeRecord({ L: TYPE_NUM, C: TYPE_NUM, h: TYPE_NUM });

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function freezeRec<T extends Record<string, unknown>>(obj: T): T {
  return Object.freeze(Object.assign(Object.create(null), obj));
}

function assertFinite(v: unknown, label: string): number {
  if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > 100000) {
    throw new DataBoundaryError("INVALID_ARGUMENT", `${label} must be finite within [-100000, 100000], got ${String(v)}`);
  }
  return v === 0 ? 0 : v;
}

function assertHex(hex: unknown, label: string): string {
  if (typeof hex !== "string" || !HEX_RE.test(hex)) {
    throw new DataBoundaryError("INVALID_HEX_COLOR", `${label} must be #rrggbb, got '${String(hex)}'`);
  }
  return hex.toLowerCase();
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/* ---- sRGB <-> linear ---- */
function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function linearToSrgb(c: number): number {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/* ---- hex <-> rgb ---- */
function hexToRgb(hex: string): { r: number; g: number; b: number } {
  return {
    r: parseInt(hex.slice(1, 3), 16) / 255,
    g: parseInt(hex.slice(3, 5), 16) / 255,
    b: parseInt(hex.slice(5, 7), 16) / 255,
  };
}
function rgbToHex(r: number, g: number, b: number): string {
  const q = (v: number): string => {
    const n = Math.round(clamp01(v) * 255);
    return (n < 16 ? "0" : "") + n.toString(16);
  };
  return "#" + q(r) + q(g) + q(b);
}

/* ---- OKLab (Ottosson 2020, public domain matrices) ---- */
function rgbToOklab(rgb: { r: number; g: number; b: number }): { L: number; a: number; b: number } {
  const r = srgbToLinear(rgb.r), g = srgbToLinear(rgb.g), b = srgbToLinear(rgb.b);
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
  const l_ = Math.cbrt(l), m_ = Math.cbrt(m), s_ = Math.cbrt(s);
  return {
    L: 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    a: 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
  };
}
function oklabToRgb(lab: { L: number; a: number; b: number }): { r: number; g: number; b: number } {
  const l_ = lab.L + 0.3963377774 * lab.a + 0.2158037573 * lab.b;
  const m_ = lab.L - 0.1055613458 * lab.a - 0.0638541728 * lab.b;
  const s_ = lab.L - 0.0894841775 * lab.a - 1.2914855480 * lab.b;
  const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
  return {
    r: linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s),
  };
}
function oklabToOklch(lab: { L: number; a: number; b: number }): { L: number; C: number; h: number } {
  const C = Math.sqrt(lab.a * lab.a + lab.b * lab.b);
  let h = (Math.atan2(lab.b, lab.a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { L: lab.L, C, h };
}
function oklchToOklab(lch: { L: number; C: number; h: number }): { L: number; a: number; b: number } {
  const rad = (lch.h * Math.PI) / 180;
  return { L: lch.L, a: lch.C * Math.cos(rad), b: lch.C * Math.sin(rad) };
}

/* ---- WCAG 2.x relative luminance and contrast (exact spec formulas) ---- */
function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  return (
    0.2126 * srgbToLinear(rgb.r) + 0.7152 * srgbToLinear(rgb.g) + 0.0722 * srgbToLinear(rgb.b)
  );
}

export const COLOR_FUNCTIONS: readonly PureFnContract[] = Object.freeze([
  {
    name: "gfx.rgb_hex",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "r", type: TYPE_NUM },
      { name: "g", type: TYPE_NUM },
      { name: "b", type: TYPE_NUM },
    ],
    returnType: TYPE_TEXT,
    summary: "Convert sRGB components in [0,1] to a #rrggbb hex string",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const r = clamp01(assertFinite(args[0], "gfx.rgb_hex.r"));
      const g = clamp01(assertFinite(args[1], "gfx.rgb_hex.g"));
      const b = clamp01(assertFinite(args[2], "gfx.rgb_hex.b"));
      return rgbToHex(r, g, b);
    },
  },
  {
    name: "gfx.hex_rgb",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "hex", type: TYPE_TEXT }],
    returnType: TYPE_RGB,
    summary: "Convert a #rrggbb hex string to {r,g,b} in 0..1 sRGB",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const hex = assertHex(args[0], "gfx.hex_rgb.hex");
      const rgb = hexToRgb(hex);
      return freezeRec({ r: rgb.r, g: rgb.g, b: rgb.b });
    },
  },
  {
    name: "gfx.oklab_hex",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "L", type: TYPE_NUM },
      { name: "a", type: TYPE_NUM },
      { name: "b", type: TYPE_NUM },
    ],
    returnType: TYPE_TEXT,
    summary: "Convert OKLab (L in [0,1]) to the nearest sRGB #rrggbb (clamped)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const L = assertFinite(args[0], "gfx.oklab_hex.L");
      const a = assertFinite(args[1], "gfx.oklab_hex.a");
      const b = assertFinite(args[2], "gfx.oklab_hex.b");
      const rgb = oklabToRgb({ L, a, b });
      return rgbToHex(rgb.r, rgb.g, rgb.b);
    },
  },
  {
    name: "gfx.hex_oklab",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "hex", type: TYPE_TEXT }],
    returnType: TYPE_OKLAB,
    summary: "Convert a #rrggbb hex string to OKLab {L,a,b}",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const hex = assertHex(args[0], "gfx.hex_oklab.hex");
      const lab = rgbToOklab(hexToRgb(hex));
      return freezeRec({ L: lab.L, a: lab.a, b: lab.b });
    },
  },
  {
    name: "gfx.oklch_hex",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "L", type: TYPE_NUM },
      { name: "C", type: TYPE_NUM },
      { name: "h", type: TYPE_NUM },
    ],
    returnType: TYPE_TEXT,
    summary: "Convert OKLCH (L in [0,1], C >= 0, h in degrees) to nearest sRGB #rrggbb (clamped)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const L = assertFinite(args[0], "gfx.oklch_hex.L");
      const C = assertFinite(args[1], "gfx.oklch_hex.C");
      const h = assertFinite(args[2], "gfx.oklch_hex.h");
      const rgb = oklabToRgb(oklchToOklab({ L, C, h }));
      return rgbToHex(rgb.r, rgb.g, rgb.b);
    },
  },
  {
    name: "gfx.hex_oklch",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "hex", type: TYPE_TEXT }],
    returnType: TYPE_OKLCH,
    summary: "Convert a #rrggbb hex string to OKLCH {L,C,h} with h in [0,360)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const hex = assertHex(args[0], "gfx.hex_oklch.hex");
      const lch = oklabToOklch(rgbToOklab(hexToRgb(hex)));
      return freezeRec({ L: lch.L, C: lch.C, h: lch.h });
    },
  },
  {
    name: "gfx.mix_oklch",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "hexA", type: TYPE_TEXT },
      { name: "hexB", type: TYPE_TEXT },
      { name: "t", type: TYPE_NUM },
    ],
    returnType: TYPE_TEXT,
    summary: "Interpolate two hex colours in OKLCH (shortest hue arc, t in [0,1]) to sRGB hex",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const hexA = assertHex(args[0], "gfx.mix_oklch.hexA");
      const hexB = assertHex(args[1], "gfx.mix_oklch.hexB");
      const t = clamp01(assertFinite(args[2], "gfx.mix_oklch.t"));
      const A = oklabToOklch(rgbToOklab(hexToRgb(hexA)));
      const B = oklabToOklch(rgbToOklab(hexToRgb(hexB)));
      let dh = B.h - A.h;
      if (dh > 180) dh -= 360;
      if (dh < -180) dh += 360;
      const M = { L: A.L + (B.L - A.L) * t, C: A.C + (B.C - A.C) * t, h: (A.h + dh * t + 360) % 360 };
      const rgb = oklabToRgb(oklchToOklab(M));
      return rgbToHex(rgb.r, rgb.g, rgb.b);
    },
  },
  {
    name: "gfx.palette_harmony",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "baseHex", type: TYPE_TEXT },
      { name: "scheme", type: TYPE_TEXT },
      { name: "count", type: TYPE_NUM },
    ],
    returnType: typeList(TYPE_TEXT),
    summary:
      "Generate a seeded-free deterministic palette in OKLCH: scheme 'analogous'|'complementary'|'triadic'|'split'|'monochrome'; count in [2,16]",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const hex = assertHex(args[0], "gfx.palette_harmony.baseHex");
      const scheme = args[1];
      const count = Math.round(assertFinite(args[2], "gfx.palette_harmony.count"));
      if (count < 2 || count > 16) {
        throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.palette_harmony.count must be in [2,16], got ${count}`);
      }
      const base = oklabToOklch(rgbToOklab(hexToRgb(hex)));
      const offsets: number[] =
        scheme === "analogous" ? Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * 30) :
        scheme === "complementary" ? Array.from({ length: count }, (_, i) => (i % 2 === 0 ? 0 : 180) + Math.floor(i / 2) * 8) :
        scheme === "triadic" ? Array.from({ length: count }, (_, i) => (i % 3) * 120 + Math.floor(i / 3) * 8) :
        scheme === "split" ? Array.from({ length: count }, (_, i) => ([0, 150, 210][i % 3] ?? 0) + Math.floor(i / 3) * 8) :
        scheme === "monochrome" ? Array.from({ length: count }, () => 0) :
        (() => {
          throw new DataBoundaryError("INVALID_ARGUMENT", `gfx.palette_harmony.scheme must be analogous|complementary|triadic|split|monochrome, got '${String(scheme)}'`);
        })();
      const out: string[] = [];
      for (let i = 0; i < count; i++) {
        const lightShift = scheme === "monochrome" ? ((i - (count - 1) / 2) * 0.8) / Math.max(1, count - 1) : 0;
        const L = Math.min(Math.max(base.L + lightShift, 0.12), 0.97);
        const rgb = oklabToRgb(oklchToOklab({ L, C: base.C, h: (base.h + offsets[i]! + 360) % 360 }));
        out.push(rgbToHex(rgb.r, rgb.g, rgb.b));
      }
      return Object.freeze(out);
    },
  },
  {
    name: "gfx.luminance",
    library: "baby.graphics",
    version: "1",
    params: [{ name: "hex", type: TYPE_TEXT }],
    returnType: TYPE_NUM,
    summary: "WCAG 2.x relative luminance of a #rrggbb colour",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const hex = assertHex(args[0], "gfx.luminance.hex");
      return relativeLuminance(hex);
    },
  },
  {
    name: "gfx.contrast_wcag",
    library: "baby.graphics",
    version: "1",
    params: [
      { name: "hexA", type: TYPE_TEXT },
      { name: "hexB", type: TYPE_TEXT },
    ],
    returnType: TYPE_NUM,
    summary: "WCAG 2.x contrast ratio between two colours (1..21)",
    impl: (args: readonly SimonValue[]): SimonValue => {
      const hexA = assertHex(args[0], "gfx.contrast_wcag.hexA");
      const hexB = assertHex(args[1], "gfx.contrast_wcag.hexB");
      const la = relativeLuminance(hexA), lb = relativeLuminance(hexB);
      const hi = Math.max(la, lb), lo = Math.min(la, lb);
      return (hi + 0.05) / (lo + 0.05);
    },
  },
]);

export { srgbToLinear, linearToSrgb, rgbToHex, hexToRgb, rgbToOklab, oklabToRgb, oklabToOklch, oklchToOklab, relativeLuminance, assertHex, assertFinite, clamp01, freezeRec };
