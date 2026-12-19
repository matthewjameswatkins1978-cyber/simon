// SIMON-BABY-MATHS-002 batch 7 tests: second-order resonant (biquad) filters.
// Independent oracles only: expected values come from an in-test re-derivation
// of the published RBJ cookbook formulas, hand difference-equation iteration,
// exact steady-DC algebra, and time-domain synchronous demodulation — never
// from the module's own recursion or its own biquadGain.
import test from "node:test";
import assert from "node:assert/strict";

import {
  biquadCoefficients,
  biquadGain,
  biquadSamples,
  biquadControl,
  BIQUAD_LIMITS,
  lfoControl,
  type ControlSignalV1,
  type BiquadSpec,
} from "../src/baby/maths/index.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean =>
  e instanceof DataBoundaryError && e.code === code;

const fs = 128; // Hz test grid
const fc = 8; // Hz cutoff
const q = Math.SQRT1_2; // Butterworth

// hand re-derivation of the RBJ cookbook, independent of the module
const handCoefficients = (fcHz: number, qv: number, kind: "lowpass2" | "highpass2" | "bandpass") => {
  const w0 = (2 * Math.PI * fcHz) / fs;
  const alpha = Math.sin(w0) / (2 * qv);
  const a0 = 1 + alpha;
  const c0 = Math.cos(w0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  if (kind === "lowpass2") {
    b0 = ((1 - c0) / 2) / a0;
    b1 = (1 - c0) / a0;
    b2 = ((1 - c0) / 2) / a0;
  } else if (kind === "highpass2") {
    b0 = ((1 + c0) / 2) / a0;
    b1 = -(1 + c0) / a0;
    b2 = ((1 + c0) / 2) / a0;
  } else {
    b0 = alpha / a0;
    b2 = -alpha / a0;
  }
  return { b0, b1, b2, a1: (-2 * c0) / a0, a2: (1 - alpha) / a0 };
};

test("T1: coefficients match the published RBJ cookbook re-derived by hand", () => {
  for (const kind of ["lowpass2", "highpass2", "bandpass"] as const) {
    const c = biquadCoefficients({ kind, cutoffHz: fc, q }, fs);
    const h = handCoefficients(fc, q, kind);
    for (const key of ["b0", "b1", "b2", "a1", "a2"] as const) {
      assert.ok(Math.abs(c[key] - h[key]) < 1e-15, `${kind}.${key}: ${c[key]} vs ${h[key]}`);
    }
    assert.ok(Object.isFrozen(c));
    // monic-denominator convention of the cookbook: y[k] uses a1, a2 as given
    assert.ok(Number.isFinite(c.a1) && Number.isFinite(c.a2));
    void c;
  }
});

const dcExpect = (kind: string): number => (kind === "lowpass2" ? 1 : 0);

const biquadDcGain = (c: { b0: number; b1: number; b2: number; a1: number; a2: number }): number =>
  (c.b0 + c.b1 + c.b2) / (1 + c.a1 + c.a2);

test("T1b: DC gains are exact: lowpass2 -> 1, highpass2/bandpass -> 0", () => {
  for (const kind of ["lowpass2", "highpass2", "bandpass"] as const) {
    const h = handCoefficients(fc, q, kind);
    assert.ok(Math.abs(biquadDcGain(h) - dcExpect(kind)) < 1e-15, `${kind} DC gain ${biquadDcGain(h)}`);
  }
});

test("T2: lowpass2 passes a constant exactly (steady-DC priming, zero delay)", () => {
  const n = 64;
  const y = biquadSamples(Array.from({ length: n }, () => 1), { kind: "lowpass2", cutoffHz: fc, q, sampleRateHz: fs });
  assert.ok(Math.abs(y[0]! - 1) < 1e-15, `y[0] holds the exact DC steady state within one ulp: ${y[0]}`);
  // DF2T residue states accumulate pure rounding drift, never algorithmic
  // error: the record honestly says "approximate double arithmetic"
  for (let k = 0; k < n; k++) assert.ok(Math.abs(y[k]! - 1) < 1e-12, `y[${k}] drifts only by rounding: ${y[k]}`);
  assert.ok(Object.isFrozen(y));
  // scaled constant too: DC gain is 1, amplitude is preserved to rounding
  const y5 = biquadSamples(Array.from({ length: 8 }, () => 0.5), { kind: "lowpass2", cutoffHz: fc, q, sampleRateHz: fs });
  for (let k = 0; k < 8; k++) assert.ok(Math.abs(y5[k]! - 0.5) < 1e-13);
});

test("T3: highpass2 and bandpass annihilate DC exactly", () => {
  const n = 64;
  const ones = Array.from({ length: n }, () => 1);
  const hp = biquadSamples(ones, { kind: "highpass2", cutoffHz: fc, q, sampleRateHz: fs });
  const bp = biquadSamples(ones, { kind: "bandpass", cutoffHz: fc, q, sampleRateHz: fs });
  for (let k = 0; k < n; k++) {
    assert.equal(hp[k], 0, `highpass2 dc ${hp[k]} at k=${k} (numerator sums to 0, priming is exact)`);
    assert.equal(bp[k], 0, `bandpass dc ${bp[k]} at k=${k}`);
  }
});

test("T4: step response after a real edge matches hand-iterated difference equation", () => {
  const before = 16;
  const n = 128;
  const step = Array.from({ length: n }, (_, i) => (i < before ? 0 : 1));
  const y = biquadSamples(step, { kind: "lowpass2", cutoffHz: fc, q, sampleRateHz: fs });
  // the step starts at 0, so the steady-DC priming states are zero and the
  // primed output must equal the plain hand-iterated recursion very nearly
  const c = handCoefficients(fc, q, "lowpass2");
  const ys: number[] = [];
  for (let k = 0; k < n; k++) {
    const xm1 = k >= 1 ? step[k - 1]! : 0;
    const xm2 = k >= 2 ? step[k - 2]! : 0;
    const ym1 = k >= 1 ? ys[k - 1]! : 0;
    const ym2 = k >= 2 ? ys[k - 2]! : 0;
    ys.push(c.b0 * step[k]! + c.b1 * xm1 + c.b2 * xm2 - c.a1 * ym1 - c.a2 * ym2);
  }
  for (let k = 0; k < n; k++) {
    assert.ok(Math.abs(y[k]! - ys[k]!) < 1e-12 + 1e-12 * k, `k=${k}: module ${y[k]} vs hand ${ys[k]}`);
  }
  for (let k = 0; k < before; k++) assert.equal(y[k], 0);
  // Butterworth settling to the DC value 1 (envelope decays like
  // exp(-w0/(2Q) * k): after 112 samples the residue is e^-44)
  assert.ok(Math.abs(y[n - 1]! - 1) < 1e-9, `settles to DC: ${y[n - 1]}`);
});

test("T5: steady-state gain at fc matches Q (lowpass2) and 1 (bandpass) by demodulation", () => {
  // batch-6 lesson: peak-picking on a coarse phase grid is dishonest;
  // amplitude is measured by synchronous demodulation over the decayed tail
  const ampAt = (y: readonly number[], from: number, w: number): number => {
    let re = 0;
    let im = 0;
    for (let i = from; i < y.length; i++) {
      re += y[i]! * Math.cos(w * i);
      im -= y[i]! * Math.sin(w * i);
    }
    return (2 * Math.hypot(re, im)) / (y.length - from);
  };
  const n = 4000;
  const sine = Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * fc * i) / fs));
  const w = (2 * Math.PI * fc) / fs;
  const lv = 2; // resonance under test
  const lp = biquadSamples(sine, { kind: "lowpass2", cutoffHz: fc, q: lv, sampleRateHz: fs });
  const gotLp = ampAt(lp, 2000, w);
  assert.ok(Math.abs(gotLp - lv) < 0.02 * lv, `lowpass2 gain at fc should be Q=${lv}: ${gotLp}`);
  const bp = biquadSamples(sine, { kind: "bandpass", cutoffHz: fc, q: lv, sampleRateHz: fs });
  const gotBp = ampAt(bp, 2000, w);
  assert.ok(Math.abs(gotBp - 1) < 0.02, `bandpass peak should be 0dB (gain 1): ${gotBp}`);
  // module's analytic gain must agree with the measured steady state
  const specLp: BiquadSpec & { sampleRateHz: number } = { kind: "lowpass2", cutoffHz: fc, q: lv, sampleRateHz: fs };
  assert.ok(Math.abs(biquadGain(fc, specLp) - gotLp) < 0.02, `biquadGain ${biquadGain(fc, specLp)} vs measured ${gotLp}`);
  // a detuned tone is attenuated (bandpass shape): |H(4Hz)| < 0.8*|H(fc)|
  const off = Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * 4 * i) / fs));
  const bpOff = biquadSamples(off, { kind: "bandpass", cutoffHz: fc, q: lv, sampleRateHz: fs });
  const gotOff = ampAt(bpOff, 2000, (2 * Math.PI * 4) / fs);
  assert.ok(gotOff < gotBp * 0.8, `detuned 4Hz ${gotOff} << tuned ${gotBp}`);
});

test("T6: refusal matrix for specs, samples and records", () => {
  const good = [1, 2, 3];
  const attempts: Array<[string, () => unknown, string]> = [
    ["empty samples", () => biquadSamples([], { kind: "lowpass2", cutoffHz: fc, q, sampleRateHz: fs }), "EMPTY"],
    ["too many samples", () => biquadSamples(Array.from({ length: BIQUAD_LIMITS.maxPoints + 1 }, () => 1), { kind: "lowpass2", cutoffHz: fc, q, sampleRateHz: fs }), "BAD_COUNT"],
    ["non-finite sample", () => biquadSamples([1, Number.NaN, 3], { kind: "lowpass2", cutoffHz: fc, q, sampleRateHz: fs }), "NON_FINITE"],
    ["bogus kind", () => biquadSamples(good, { kind: "notch", cutoffHz: fc, q, sampleRateHz: fs } as unknown as BiquadSpec & { sampleRateHz: number }), "BAD_INPUT"],
    ["zero q", () => biquadCoefficients({ kind: "lowpass2", cutoffHz: fc, q: 0 }, fs), "RANGE"],
    ["negative q", () => biquadCoefficients({ kind: "lowpass2", cutoffHz: fc, q: -1 }, fs), "RANGE"],
    ["q over cap", () => biquadCoefficients({ kind: "lowpass2", cutoffHz: fc, q: BIQUAD_LIMITS.maxQ + 1 }, fs), "RANGE"],
    ["zero cutoff", () => biquadCoefficients({ kind: "lowpass2", cutoffHz: 0, q }, fs), "RANGE"],
    ["cutoff at Nyquist", () => biquadCoefficients({ kind: "lowpass2", cutoffHz: fs / 2, q }, fs), "RANGE"],
    ["zero sample rate", () => biquadCoefficients({ kind: "lowpass2", cutoffHz: fc, q }, 0), "RANGE"],
    ["gain without rate", () => biquadGain(2, { kind: "lowpass2", cutoffHz: fc, q }), "BAD_INPUT"],
    ["negative freq gain", () => biquadGain(-1, { kind: "lowpass2", cutoffHz: fc, q, sampleRateHz: fs }), "RANGE"],
  ];
  for (const [name, fn, code] of attempts) {
    assert.throws(fn, throwsCode(code), name);
  }
  assert.throws(
    () => biquadControl({ kind: "nope" } as unknown as ControlSignalV1, { kind: "lowpass2", cutoffHz: fc, q }),
    throwsCode("BAD_INPUT"),
  );
  assert.throws(
    () => biquadControl({ kind: "baby.maths.control-signal.v1", control: [] } as unknown as ControlSignalV1, { kind: "lowpass2", cutoffHz: fc, q }),
    throwsCode("EMPTY"),
  );
  const ragged = {
    kind: "baby.maths.control-signal.v1",
    control: [
      { t: 0, x: 0, envelope: 1 },
      { t: 0.01, x: 0.5, envelope: 1 },
      { t: 0.05, x: 1, envelope: 1 },
    ],
  } as unknown as ControlSignalV1;
  assert.throws(() => biquadControl(ragged, { kind: "lowpass2", cutoffHz: fc, q }), throwsCode("BAD_INPUT"));
  const nonFinite = {
    kind: "baby.maths.control-signal.v1",
    control: [
      { t: 0, x: 0, envelope: 1 },
      { t: 1, x: Number.POSITIVE_INFINITY, envelope: 1 },
    ],
  } as unknown as ControlSignalV1;
  assert.throws(() => biquadControl(nonFinite, { kind: "lowpass2", cutoffHz: fc, q }), throwsCode("NON_FINITE"));
});

test("T7: control wire preservation, documented-priming oracle, determinism", () => {
  const sig = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / fs, steps: 255 });
  const out = biquadControl(sig, { kind: "lowpass2", cutoffHz: fc, q });
  assert.equal(out.kind, "baby.maths.control-signal.v1");
  assert.ok(Object.isFrozen(out));
  assert.equal(out.sampleRateHz, fs);
  assert.ok(out.method.includes("biquad lowpass2"));
  assert.ok(out.method.includes("RBJ cookbook"));
  assert.ok(out.method.includes("envelope copied unfiltered"));
  assert.ok(out.generator.includes(`+ biquad:lowpass2@${fc}Hz Q${q}`));
  assert.equal(out.control.length, sig.control.length);
  for (let i = 0; i < out.control.length; i++) {
    assert.equal(out.control[i]!.t, sig.control[i]!.t);
    assert.equal(out.control[i]!.envelope, sig.control[i]!.envelope); // copied unfiltered
  }
  // documented-priming oracle: the header states y[0] = g0*x0 and
  // y[1] = b0*x1 + (b1 - a1*g0)*x0 + (b2 - a2*g0)*x0 (DF2T residue states).
  // Both are re-derived here from the hand coefficients.
  const c = handCoefficients(fc, q, "lowpass2");
  const g0 = biquadDcGain(c); // 1 for lowpass2
  const src = sig.control;
  assert.ok(Math.abs(out.control[0]!.x - g0 * src[0]!.x) < 1e-15, "y[0] = g0 * x0 (documented zero-delay priming)");
  const want1 = c.b0 * src[1]!.x + (c.b1 - c.a1 * g0) * src[0]!.x + (c.b2 - c.a2 * g0) * src[0]!.x;
  assert.ok(Math.abs(out.control[1]!.x - want1) < 1e-15, `y[1]: ${out.control[1]!.x} vs ${want1}`);
  // determinism + JSON round-trip
  const again = biquadControl(sig, { kind: "lowpass2", cutoffHz: fc, q });
  assert.equal(JSON.stringify(again), JSON.stringify(out));
  const back = JSON.parse(JSON.stringify(out)) as typeof out;
  assert.deepEqual(back.control, out.control);
  assert.equal(back.precision, "approximate");
});
