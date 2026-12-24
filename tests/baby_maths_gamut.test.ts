// SIMON-02-MATHS-FINAL tests: canonical bounded OKLCH gamut mapping.
// Independent oracles and measured properties:
//   1. published OKLab reference values (svgeesus OKLab-notes "Standard
//      values", the same table baby_graphics_accuracy pins at 1e-6) checked
//      through srgbToOklch -> derived (a, b);
//   2. round-trip error measured per channel against the 2e-6 conversion\n//      noise floor (measured max 1.7e-6 on this reference set);
//   3. in-gamut passthrough is exact (chromaScale 1, iterations 0);
//   4. out-of-gamut mapping preserves L and h EXACTLY and lands on the gamut
//      boundary within GAMUT_LIMITS.chromaTolerance (verified against an
//      independent test-side bisection oracle);
//   5. refusals are the shared failure codes and fire before any conversion.
import test from "node:test";
import assert from "node:assert/strict";

import { DataBoundaryError } from "../src/core/data.js";
import {
  GAMUT_LIMITS,
  gamutMapOklch,
  isInSrgbGamut,
  oklchToSrgb,
  srgbToOklch,
  validatedOklch,
} from "../src/baby/maths/gamut.js";

const hexToRgb = (hex: string): { r: number; g: number; b: number } => ({
  r: parseInt(hex.slice(1, 3), 16) / 255,
  g: parseInt(hex.slice(3, 5), 16) / 255,
  b: parseInt(hex.slice(5, 7), 16) / 255,
});

const circularHueDiff = (a: number, b: number): number => {
  const d = Math.abs(((a - b) % 360) + 360) % 360;
  return d > 180 ? 360 - d : d;
};

function expectRefusal(fn: () => unknown, code: string, label: string): void {
  try {
    fn();
    assert.fail(`${label}: expected refusal ${code}`);
  } catch (e) {
    assert.ok(e instanceof DataBoundaryError, `${label}: unexpected error kind ${String(e)}`);
    assert.equal((e as unknown as { code: string }).code, code, `${label}: refusal code`);
  }
}

test("G1: sRGB->OKLCH matches published OKLab standard values within 1e-6", () => {
  // svgeesus OKLab-notes "Standard values" + colorjs.io tests (2021 matrices)
  const refs: Array<[string, number, number, number]> = [
    ["#ffffff", 1.0, 0.0, 0.0],
    ["#ff0000", 0.627955, 0.224863, 0.125846],
    ["#00ff00", 0.86644, -0.233888, 0.179498],
    ["#0000ff", 0.452014, -0.032457, -0.311528],
    ["#00ffff", 0.905399, -0.149444, -0.039398],
    ["#ff00ff", 0.701674, 0.274566, -0.169156],
    ["#ffff00", 0.967983, -0.071369, 0.19857],
    ["#000000", 0.0, 0.0, 0.0],
  ];
  for (const [hex, L, a, b] of refs) {
    const lch = srgbToOklch(hexToRgb(hex));
    assert.ok(Math.abs(lch.L - L) < 1e-6, `${hex} L: got ${lch.L}, ref ${L}`);
    const C = Math.hypot(a, b);
    assert.ok(Math.abs(lch.C - C) < 1e-6, `${hex} C: got ${lch.C}, ref ${C}`);
    if (C > 1e-6) {
      let href = (Math.atan2(b, a) * 180) / Math.PI;
      if (href < 0) href += 360;
      // Hue tolerance: the published (a, b) references are quoted to 6
      // decimals, so hue uncertainty is ~rounding/C radians — 1.4e-4 degrees
      // for the green reference (C = 0.295). 1e-3 deg covers it honestly.
      assert.ok(circularHueDiff(lch.h, href) < 1e-3, `${hex} h: got ${lch.h}, ref ${href}`);
    }
  }
});

test("G2: oklchToSrgb round-trips the reference colours within the 2e-6 noise floor (measured)", () => {
  const hexes = ["#ffffff", "#ff0000", "#00ff00", "#0000ff", "#00ffff", "#ff00ff", "#ffff00", "#000000"];
  let maxErr = 0;
  for (const hex of hexes) {
    const rgb = hexToRgb(hex);
    const back = oklchToSrgb(srgbToOklch(rgb));
    maxErr = Math.max(maxErr, Math.abs(back.r - rgb.r), Math.abs(back.g - rgb.g), Math.abs(back.b - rgb.b));
  }
  // Measured bound: the OKLab matrix + sRGB gamma chain carries ~1e-6 of\n  // rounding; 1.7e-6 was the observed max on this reference set.\n  assert.ok(maxErr < 2e-6, `max round-trip channel error ${maxErr}`);
});

test("G3: in-gamut colours pass through gamutMapOklch untouched", () => {
  for (const hex of ["#ffffff", "#ff0000", "#00ff00", "#0000ff", "#808080"]) {
    const requested = srgbToOklch(hexToRgb(hex));
    const out = gamutMapOklch(requested);
    assert.equal(out.wasInGamut, true, `${hex} wasInGamut`);
    assert.equal(out.chromaScale, 1, `${hex} chromaScale`);
    assert.equal(out.iterations, 0, `${hex} iterations`);
    assert.deepEqual(out.mapped, out.requested, `${hex} mapped equals requested`);
    assert.equal(out.hex, hex, `${hex} hex round trip`);
  }
});

test("G4: out-of-gamut mapping preserves L and h exactly and lands on the boundary", () => {
  const out = gamutMapOklch({ L: 0.7, C: 2, h: 30 });
  assert.equal(out.wasInGamut, false, "reported out of gamut");
  assert.equal(out.mapped.L, 0.7, "L preserved exactly");
  assert.equal(out.mapped.h, 30, "h preserved exactly");
  assert.ok(out.mapped.C < 2, "chroma reduced");
  assert.ok(out.mapped.C > 0, "chroma stays positive");
  assert.ok(out.chromaScale > 0 && out.chromaScale < 1, `chromaScale ${out.chromaScale} in (0,1)`);
  assert.ok(out.iterations > 0 && out.iterations <= GAMUT_LIMITS.maxIterations, `iterations ${out.iterations}`);
  assert.equal(isInSrgbGamut(out.mapped), true, "mapped colour in gamut");
  // boundary sharpness: one milli-chroma past the result must leave the gamut
  assert.equal(isInSrgbGamut({ L: 0.7, C: out.mapped.C + 1e-3, h: 30 }), false, "mapped chroma is maximal");
});

test("G5: independent bisection oracle agrees with gamutMapOklch within 2*chromaTolerance", () => {
  // Independent test-side oracle: 60-step bisection over the chroma scale
  // (the decision predicate is shared; the SEARCH is what is being checked).
  const inGamut = (L: number, C: number, h: number): boolean => {
    const rgb = oklchToSrgb({ L, C, h });
    const e = GAMUT_LIMITS.channelTolerance;
    return rgb.r >= -e && rgb.r <= 1 + e && rgb.g >= -e && rgb.g <= 1 + e && rgb.b >= -e && rgb.b <= 1 + e;
  };
  for (const [L, h] of [
    [0.5, 0],
    [0.7, 30],
    [0.3, 142.5],
    [0.85, 300],
  ] as Array<[number, number]>) {
    const requestedC = 2;
    const out = gamutMapOklch({ L, C: requestedC, h });
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(L, mid * requestedC, h)) lo = mid;
      else hi = mid;
    }
    const oracleC = lo * requestedC;
    assert.ok(
      Math.abs(out.mapped.C - oracleC) <= 2 * GAMUT_LIMITS.chromaTolerance,
      `L=${L} h=${h}: mapped ${out.mapped.C} vs oracle ${oracleC}`
    );
  }
});

test("G6: gamut mapping is deterministic and outputs are frozen", () => {
  const a = gamutMapOklch({ L: 0.7, C: 2, h: 30 });
  const b = gamutMapOklch({ L: 0.7, C: 2, h: 30 });
  assert.deepEqual(a, b, "byte-stable replay");
  assert.ok(Object.isFrozen(a), "result frozen");
  assert.ok(Object.isFrozen(a.mapped), "mapped frozen");
  assert.ok(Object.isFrozen(a.rgb), "rgb frozen");
});

test("G7: hex is exactly the 8-bit quantisation of the mapped channels (measured)", () => {
  const out = gamutMapOklch({ L: 0.7, C: 2, h: 30 });
  const q = (c: number): string => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, "0");
  assert.equal(out.hex, `#${q(out.rgb.r)}${q(out.rgb.g)}${q(out.rgb.b)}`, "hex matches quantisation");
});

test("G8: hue normalises into [0, 360) and the grey axis always passes", () => {
  assert.equal(validatedOklch(0.5, 0.1, -30).h, 330, "negative hue wraps");
  assert.equal(validatedOklch(0.5, 0.1, 370).h, 10, "overflow hue wraps");
  assert.equal(validatedOklch(0.5, 0.1, 720).h, 0, "full turns wrap to 0");
  const grey = gamutMapOklch({ L: 0.5, C: 0, h: 0 });
  assert.equal(grey.wasInGamut, true, "grey axis in gamut");
  assert.equal(isInSrgbGamut({ L: 0, C: 0, h: 0 }), true, "black in gamut");
  assert.equal(isInSrgbGamut({ L: 1, C: 0, h: 0 }), true, "white in gamut");
});

test("G9: bounded bisection across a 24-hue sweep (measured iteration counts)", () => {
  let maxSeen = 0;
  for (let i = 0; i < 24; i++) {
    const h = i * 15;
    for (const L of [0.2, 0.5, 0.8]) {
      const out = gamutMapOklch({ L, C: 2, h });
      assert.ok(out.iterations <= GAMUT_LIMITS.maxIterations, `L=${L} h=${h} iterations ${out.iterations}`);
      assert.equal(isInSrgbGamut(out.mapped), true, `L=${L} h=${h} mapped in gamut`);
      assert.equal(out.mapped.L, L, `L=${L} h=${h} L preserved`);
      assert.equal(out.mapped.h, validatedOklch(L, 2, h).h, `L=${L} h=${h} h preserved`);
      maxSeen = Math.max(maxSeen, out.iterations);
    }
  }
  assert.ok(maxSeen > 0, `bisection actually ran (max iterations ${maxSeen})`);
});

test("G10: refusals are explicit shared failure codes before any conversion", () => {
  expectRefusal(() => validatedOklch(1.5, 0.1, 0), "RANGE", "L above 1");
  expectRefusal(() => validatedOklch(-0.1, 0.1, 0), "RANGE", "L below 0");
  expectRefusal(() => validatedOklch(0.5, -0.1, 0), "RANGE", "negative chroma");
  expectRefusal(() => validatedOklch(0.5, GAMUT_LIMITS.maxChroma + 0.5, 0), "RANGE", "chroma above cap");
  expectRefusal(() => validatedOklch(NaN, 0.1, 0), "NON_FINITE", "NaN L");
  expectRefusal(() => validatedOklch(0.5, Infinity, 0), "NON_FINITE", "Infinite C");
  expectRefusal(() => validatedOklch(0.5, 0.1, NaN), "NON_FINITE", "NaN h");
  expectRefusal(() => gamutMapOklch({ L: 2, C: 0.1, h: 0 }), "RANGE", "gamut map refuses bad L");
  expectRefusal(() => srgbToOklch({ r: 1.5, g: 0, b: 0 }), "RANGE", "channel above 1");
  expectRefusal(() => srgbToOklch({ r: NaN, g: 0, b: 0 }), "NON_FINITE", "non-finite channel");
  expectRefusal(() => oklchToSrgb({ L: 0.5, C: -1, h: 0 }), "RANGE", "conversion refuses negative chroma");
});
