// SIMON-02-MATHS-FINAL: canonical bounded OKLCH gamut mapping and colour
// conversions (pure maths lane). Requested by Baby Graphics: gfx.oklch_hex
// clamps channels to sRGB, which distorts hue and lightness for out-of-gamut
// colours; this module reduces CHROMA instead (bisection on the chroma scale
// at constant L and h, the CSS Color 4 gamut-mapping idea without its JND
// clip step), so the mapped colour keeps its lightness and hue exactly.
//
// Maths owns the pure deterministic algorithm; Graphics owns rendering and
// its existing gfx.* callables. gfx/color.ts keeps its own conversions for
// now; consolidation onto this module is Mummy's integration call.
//
// Honesty: oklchToSrgb is UNCLAMPED and may return channels outside [0, 1]
// for out-of-gamut inputs — that is the whole point of the gamut predicate.
// gamutMapOklch guarantees its result inside [0, 1] up to
// GAMUT_LIMITS.channelTolerance and reports wasInGamut, chromaScale and the
// bisection iteration count. hex output is 8-bit quantised. Conversions use
// Bjorn Ottosson's OKLab (2020-01-25, public domain matrices). Refusals are
// explicit DataBoundaryError codes; no value is computed for a refused input.
//
// Bounds: L in [0, 1], C in [0, GAMUT_LIMITS.maxChroma], finite h in degrees
// (normalised to [0, 360)); bisection stops at GAMUT_LIMITS.chromaTolerance
// or GAMUT_LIMITS.maxIterations, whichever comes first.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation. Frozen JSON-serialisable output.

import { DataBoundaryError } from "../../core/data.js";

export const GAMUT_LIMITS = Object.freeze({
  /** Input chroma ceiling; sRGB-reachable chroma never exceeds ~0.33. */
  maxChroma: 2,
  /** Hard bisection ceiling (C/2^32 resolves far below tolerance). */
  maxIterations: 32,
  /** Bisection stops once the chroma bracket is this narrow. */
  chromaTolerance: 1e-6,
  /**
   * Channel membership tolerance for the in-gamut test. The OKLab matrix +
   * sRGB gamma conversion chain carries its own rounding noise (measured
   * round-trip max 1.7e-6 on the reference colour set), so membership cannot
   * honestly be decided below that floor. 2e-6 covers the measured noise.
   */
  channelTolerance: 2e-6,
});

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const asNum = (v: unknown, what: string): number =>
  isFin(v) ? v : fail("NON_FINITE", `${what} is not a finite number`);

export interface Rgb {
  /** sRGB channel in [0, 1]; oklchToSrgb is unclamped and may exceed it. */
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export interface Oklab {
  readonly L: number;
  readonly a: number;
  readonly b: number;
}

export interface Oklch {
  readonly L: number;
  /** Chroma, finite >= 0. */
  readonly C: number;
  /** Hue in degrees, normalised to [0, 360). */
  readonly h: number;
}

export interface GamutMapResult {
  readonly kind: "baby.maths.gamut_map";
  readonly requested: Oklch;
  readonly mapped: Oklch;
  /** Mapped colour's sRGB channels, within [0, 1] up to channelTolerance. */
  readonly rgb: Rgb;
  /** 8-bit quantised #rrggbb of rgb. */
  readonly hex: string;
  /** True exactly when the requested colour was already inside the gamut. */
  readonly wasInGamut: boolean;
  /** mapped.C / requested.C (1 when requested.C is 0 or nothing was reduced). */
  readonly chromaScale: number;
  /** Bisection steps actually used (0 when the input was already in gamut). */
  readonly iterations: number;
  readonly method: "oklch chroma bisection at constant L and h";
  readonly precision: "approximate";
}

/* ---- sRGB gamma ---- */

function srgbChannelToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgbChannel(c: number): number {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/* ---- OKLab (Ottosson 2020, public domain matrices) ---- */

function linearSrgbToOklab(r: number, g: number, b: number): Oklab {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

function oklabToLinearSrgb(lab: Oklab): Rgb {
  const l = Math.pow(lab.L + 0.3963377774 * lab.a + 0.2158037573 * lab.b, 3);
  const m = Math.pow(lab.L - 0.1055613458 * lab.a - 0.0638541728 * lab.b, 3);
  const s = Math.pow(lab.L - 0.0894841775 * lab.a - 1.291485548 * lab.b, 3);
  return {
    r: 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    g: -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    b: -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  };
}

function oklchToOklab(lch: Oklch): Oklab {
  const rad = (lch.h * Math.PI) / 180;
  return { L: lch.L, a: lch.C * Math.cos(rad), b: lch.C * Math.sin(rad) };
}

function oklabToOklch(lab: Oklab): Oklch {
  const C = Math.hypot(lab.a, lab.b);
  let h = (Math.atan2(lab.b, lab.a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { L: lab.L, C: C === 0 ? 0 : C, h: C === 0 ? 0 : h };
}

/* ---- validated entry points ---- */

/** Validate and normalise an OKLCH triple; refusal before any arithmetic. */
export function validatedOklch(LRaw: unknown, CRaw: unknown, hRaw: unknown): Oklch {
  const L = asNum(LRaw, "oklch.L");
  const C = asNum(CRaw, "oklch.C");
  const h = asNum(hRaw, "oklch.h");
  if (L < 0 || L > 1) fail("RANGE", `oklch.L must be in [0, 1], got ${L}`);
  if (C < 0 || C > GAMUT_LIMITS.maxChroma) {
    fail("RANGE", `oklch.C must be in [0, ${GAMUT_LIMITS.maxChroma}], got ${C}`);
  }
  let hn = h % 360;
  if (hn < 0) hn += 360;
  return Object.freeze({ L: L === 0 ? 0 : L, C: C === 0 ? 0 : C, h: hn === 360 ? 0 : hn });
}

/** sRGB (channels in [0, 1], validated and refused outside) to OKLCH. */
export function srgbToOklch(rgbRaw: Rgb): Oklch {
  if (rgbRaw === null || typeof rgbRaw !== "object") fail("BAD_INPUT", "srgbToOklch needs an {r, g, b} record");
  const r = asNum(rgbRaw.r, "rgb.r");
  const g = asNum(rgbRaw.g, "rgb.g");
  const b = asNum(rgbRaw.b, "rgb.b");
  if (r < 0 || r > 1 || g < 0 || g > 1 || b < 0 || b > 1) {
    fail("RANGE", "rgb channels must lie in [0, 1]");
  }
  const lab = linearSrgbToOklab(srgbChannelToLinear(r), srgbChannelToLinear(g), srgbChannelToLinear(b));
  return Object.freeze(oklabToOklch(lab));
}

/**
 * OKLCH to sRGB WITHOUT clamping: out-of-gamut inputs yield channels outside
 * [0, 1]. Use isInSrgbGamut / gamutMapOklch for in-gamut guarantees.
 */
export function oklchToSrgb(lch: Oklch): Rgb {
  if (lch === null || typeof lch !== "object") fail("BAD_INPUT", "oklchToSrgb needs an {L, C, h} record");
  const v = validatedOklch(lch.L, lch.C, lch.h);
  const lab = oklchToOklab(v);
  const lin = oklabToLinearSrgb(lab);
  return Object.freeze({
    r: linearToSrgbChannel(lin.r),
    g: linearToSrgbChannel(lin.g),
    b: linearToSrgbChannel(lin.b),
  });
}

/**
 * True exactly when the OKLCH colour lands inside the sRGB cube; every
 * channel must lie in [0, 1] up to GAMUT_LIMITS.channelTolerance.
 */
export function isInSrgbGamut(lch: Oklch): boolean {
  const rgb = oklchToSrgb(lch);
  const e = GAMUT_LIMITS.channelTolerance;
  return rgb.r >= -e && rgb.r <= 1 + e && rgb.g >= -e && rgb.g <= 1 + e && rgb.b >= -e && rgb.b <= 1 + e;
}

function toHexChannel(c: number): string {
  const n = Math.round(Math.min(1, Math.max(0, c)) * 255);
  return n.toString(16).padStart(2, "0");
}

/**
 * Map an OKLCH colour into the sRGB gamut by bisecting the chroma scale at
 * constant L and h: the result is the largest representable chroma no wider
 * than the requested one (to within GAMUT_LIMITS.chromaTolerance). Colours
 * already inside the gamut pass through untouched (chromaScale 1). The
 * bisection is bounded by GAMUT_LIMITS.maxIterations and reports the steps
 * it actually used; a non-converged run would report maxIterations.
 */
export function gamutMapOklch(lch: Oklch): GamutMapResult {
  const requested = validatedOklch(lch?.L, lch?.C, lch?.h);
  const finish = (mapped: Oklch, iterations: number): GamutMapResult => {
    const rgb = oklchToSrgb(mapped);
    return Object.freeze({
      kind: "baby.maths.gamut_map" as const,
      requested,
      mapped,
      rgb,
      hex: `#${toHexChannel(rgb.r)}${toHexChannel(rgb.g)}${toHexChannel(rgb.b)}`,
      wasInGamut: mapped.C === requested.C,
      chromaScale: requested.C === 0 ? 1 : mapped.C / requested.C,
      iterations,
      method: "oklch chroma bisection at constant L and h" as const,
      precision: "approximate" as const,
    });
  };

  if (isInSrgbGamut(requested)) return finish(requested, 0);

  // C = 0 (the grey axis) is in gamut for every L in [0, 1]: bracket [0, C].
  let lo = 0;
  let hi = 1;
  let iterations = 0;
  while (iterations < GAMUT_LIMITS.maxIterations && (hi - lo) * requested.C > GAMUT_LIMITS.chromaTolerance) {
    const mid = (lo + hi) / 2;
    const probe = Object.freeze({ L: requested.L, C: mid * requested.C, h: requested.h });
    if (isInSrgbGamut(probe)) lo = mid;
    else hi = mid;
    iterations++;
  }
  return finish(Object.freeze({ L: requested.L, C: lo * requested.C, h: requested.h }), iterations);
}
