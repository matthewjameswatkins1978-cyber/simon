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
  biquadResponse,
  biquadSamples,
  biquadControl,
  biquadQForBandwidth,
  biquadBandwidthHz,
  biquadStepResponse,
  biquadTimeDesign,
  shelfQForSlope,
  shelfSlopeForQ,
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
type HandKind = "lowpass2" | "highpass2" | "bandpass" | "notch" | "allpass" | "peaking";
const handCoefficients = (fcHz: number, qv: number, kind: HandKind, gainDb = 0) => {
  const w0 = (2 * Math.PI * fcHz) / fs;
  const alpha = Math.sin(w0) / (2 * qv);
  const c0 = Math.cos(w0);
  let a0 = 1 + alpha;
  const a1n = -2 * c0;
  let a2n = 1 - alpha;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  if (kind === "lowpass2") {
    b0 = (1 - c0) / 2;
    b1 = 1 - c0;
    b2 = (1 - c0) / 2;
  } else if (kind === "highpass2") {
    b0 = (1 + c0) / 2;
    b1 = -(1 + c0);
    b2 = (1 + c0) / 2;
  } else if (kind === "bandpass") {
    b0 = alpha;
    b2 = -alpha;
  } else if (kind === "notch") {
    b0 = 1;
    b1 = -2 * c0;
    b2 = 1;
  } else if (kind === "allpass") {
    b0 = 1 - alpha;
    b1 = -2 * c0;
    b2 = 1 + alpha;
  } else {
    const A = Math.pow(10, gainDb / 40);
    a0 = 1 + alpha / A;
    b0 = 1 + alpha * A;
    b1 = -2 * c0;
    b2 = 1 - alpha * A;
    a2n = 1 - alpha / A;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1n / a0, a2: a2n / a0 };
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
    ["bogus kind", () => biquadSamples(good, { kind: "lowShelf", cutoffHz: fc, q, sampleRateHz: fs } as unknown as BiquadSpec & { sampleRateHz: number }), "BAD_INPUT"],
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

test("T8: notch, allpass and peaking coefficients match the hand cookbook", () => {
  for (const [kind, gainDb] of [["notch", 0], ["allpass", 0], ["peaking", 6], ["peaking", -9]] as const) {
    const spec: BiquadSpec = kind === "peaking" ? { kind, cutoffHz: fc, q, gainDb } : { kind, cutoffHz: fc, q };
    const c = biquadCoefficients(spec, fs);
    const h = handCoefficients(fc, q, kind, gainDb);
    for (const key of ["b0", "b1", "b2", "a1", "a2"] as const) {
      assert.ok(Math.abs(c[key] - h[key]) < 1e-15, `${kind}(${gainDb}dB).${key}: ${c[key]} vs ${h[key]}`);
    }
    assert.ok(Object.isFrozen(c));
  }
});

test("T9: notch and allpass shapes, allpass unit magnitude, peaking gain A^2", () => {
  const notchSpec: BiquadSpec & { sampleRateHz: number } = { kind: "notch", cutoffHz: fc, q: 2, sampleRateHz: fs };
  assert.ok(biquadGain(fc, notchSpec) < 1e-12, `notch zero at fc: ${biquadGain(fc, notchSpec)}`);
  assert.ok(Math.abs(biquadGain(0, notchSpec) - 1) < 1e-12, "notch passes DC");
  assert.ok(Math.abs(biquadGain(fs / 2, notchSpec) - 1) < 1e-12, "notch passes Nyquist");
  const apSpec: BiquadSpec & { sampleRateHz: number } = { kind: "allpass", cutoffHz: fc, q: 2, sampleRateHz: fs };
  for (const f of [0, 2, 8, 20, fs / 2]) {
    assert.ok(Math.abs(biquadGain(f, apSpec) - 1) < 1e-12, `allpass |H(${f})| = 1: ${biquadGain(f, apSpec)}`);
  }
  // peaking: |H(fc)| = A^2 = 10^(gainDb/20), DC/Nyquist unity
  for (const gainDb of [6, -9]) {
    const pk: BiquadSpec & { sampleRateHz: number } = { kind: "peaking", cutoffHz: fc, q: 2, gainDb, sampleRateHz: fs };
    const want = Math.pow(10, gainDb / 20);
    assert.ok(Math.abs(biquadGain(fc, pk) - want) < 1e-12 * want, `peaking ${gainDb}dB gain ${biquadGain(fc, pk)} vs ${want}`);
    assert.ok(Math.abs(biquadGain(0, pk) - 1) < 1e-12, "peaking passes DC");
    assert.ok(Math.abs(biquadGain(fs / 2, pk) - 1) < 1e-12, "peaking passes Nyquist");
    // time-domain demodulation agrees with the analytic gain at fc
    const n = 4000;
    const sine = Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * fc * i) / fs));
    const y = biquadSamples(sine, pk);
    const w = (2 * Math.PI * fc) / fs;
    let re = 0;
    let im = 0;
    for (let i = 2000; i < n; i++) {
      re += y[i]! * Math.cos(w * i);
      im -= y[i]! * Math.sin(w * i);
    }
    const got = (2 * Math.hypot(re, im)) / (n - 2000);
    assert.ok(Math.abs(got - want) < 0.02 * want, `peaking ${gainDb}dB demodulated ${got} vs ${want}`);
  }
});

test("T10: constants pass unchanged through notch/allpass/peaking (DC gain 1)", () => {
  const ones = Array.from({ length: 64 }, () => 1);
  const specs: Array<BiquadSpec & { sampleRateHz: number }> = [
    { kind: "notch", cutoffHz: fc, q, sampleRateHz: fs },
    { kind: "allpass", cutoffHz: fc, q, sampleRateHz: fs },
    { kind: "peaking", cutoffHz: fc, q, gainDb: 9, sampleRateHz: fs },
  ];
  for (const spec of specs) {
    const y = biquadSamples(ones, spec);
    for (let k = 0; k < ones.length; k++) {
      assert.ok(Math.abs(y[k]! - 1) < 1e-12, `${spec.kind} constant drift at k=${k}: ${y[k]}`);
    }
  }
});

test("T11: peaking gainDb validation refuses, and records carry dB in generator", () => {
  assert.throws(
    () => biquadCoefficients({ kind: "peaking", cutoffHz: fc, q }, fs),
    throwsCode("BAD_INPUT"),
    "peaking without gainDb refuses",
  );
  assert.throws(
    () => biquadCoefficients({ kind: "peaking", cutoffHz: fc, q, gainDb: Number.NaN }, fs),
    throwsCode("BAD_INPUT"),
    "peaking gainDb NaN refuses",
  );
  assert.throws(
    () => biquadCoefficients({ kind: "peaking", cutoffHz: fc, q, gainDb: BIQUAD_LIMITS.maxGainDb + 1 }, fs),
    throwsCode("RANGE"),
    "peaking gainDb over cap refuses",
  );
  assert.throws(
    () => biquadCoefficients({ kind: "peaking", cutoffHz: fc, q, gainDb: -BIQUAD_LIMITS.maxGainDb - 1 }, fs),
    throwsCode("RANGE"),
    "peaking gainDb under cap refuses",
  );
  assert.throws(
    () => biquadCoefficients({ kind: "lowpass2", cutoffHz: fc, q, gainDb: 3 }, fs),
    throwsCode("BAD_INPUT"),
    "gainDb on non-peaking refuses",
  );
  const sig = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / fs, steps: 255 });
  const out = biquadControl(sig, { kind: "peaking", cutoffHz: fc, q: 2, gainDb: 6 });
  assert.ok(out.generator.includes(`+ biquad:peaking@${fc}Hz Q2 dB6`), out.generator);
  assert.ok(out.method.includes("biquad peaking"));
  assert.ok(out.method.includes("envelope copied unfiltered"));
  for (let i = 0; i < out.control.length; i++) {
    assert.equal(out.control[i]!.t, sig.control[i]!.t);
    assert.equal(out.control[i]!.envelope, sig.control[i]!.envelope);
  }
  const again = biquadControl(sig, { kind: "peaking", cutoffHz: fc, q: 2, gainDb: 6 });
  assert.equal(JSON.stringify(again), JSON.stringify(out));
  const notchOut = biquadControl(sig, { kind: "notch", cutoffHz: fc, q: 2 });
  assert.ok(notchOut.generator.endsWith("Q2"), "non-peaking generator has no dB tag");
});

// hand frequency response from the hand coefficients (independent of the module)
const wrapPi = (a: number): number => {
  let x = a;
  while (x > Math.PI) x -= 2 * Math.PI;
  while (x <= -Math.PI) x += 2 * Math.PI;
  return x;
};
const handResponse = (h: { b0: number; b1: number; b2: number; a1: number; a2: number }, fHz: number) => {
  const w = (2 * Math.PI * fHz) / fs;
  const nRe = h.b0 + h.b1 * Math.cos(w) + h.b2 * Math.cos(2 * w);
  const nIm = -(h.b1 * Math.sin(w) + h.b2 * Math.sin(2 * w));
  const dRe = 1 + h.a1 * Math.cos(w) + h.a2 * Math.cos(2 * w);
  const dIm = -(h.a1 * Math.sin(w) + h.a2 * Math.sin(2 * w));
  const d2 = dRe * dRe + dIm * dIm;
  const hRe = (nRe * dRe + nIm * dIm) / d2;
  const hIm = (nIm * dRe - nRe * dIm) / d2;
  return { mag: Math.hypot(nRe, nIm) / Math.hypot(dRe, dIm), phase: Math.atan2(hIm, hRe) };
};

test("T12: response phase and group delay match the hand central-difference oracle", () => {
  const cases: Array<{ kind: HandKind; gainDb: number }> = [
    { kind: "lowpass2", gainDb: 0 },
    { kind: "bandpass", gainDb: 0 },
    { kind: "peaking", gainDb: 6 },
    { kind: "highpass2", gainDb: 0 },
  ];
  for (const { kind, gainDb } of cases) {
    const spec: BiquadSpec & { sampleRateHz: number } =
      kind === "peaking" ? { kind, cutoffHz: fc, q: 2, gainDb, sampleRateHz: fs } : { kind, cutoffHz: fc, q: 2, sampleRateHz: fs };
    const h = handCoefficients(fc, 2, kind, gainDb);
    for (const f of [0.5, 2, 8, 14, 30]) {
      const r = biquadResponse(f, spec);
      const hand = handResponse(h, f);
      assert.ok(Math.abs(r.magnitude - hand.mag) < 1e-12, `${kind} mag at ${f} Hz: ${r.magnitude} vs ${hand.mag}`);
      assert.ok(Math.abs(wrapPi(r.phaseRad - hand.phase)) < 1e-12, `${kind} phase at ${f} Hz: ${r.phaseRad} vs ${hand.phase}`);
      // central difference on the hand phase, step 1e-6 rad
      const dw = 1e-6;
      const df = (dw * fs) / (2 * Math.PI);
      const dphi = wrapPi(handResponse(h, f + df).phase - handResponse(h, f - df).phase) / (2 * dw);
      const tau = -dphi;
      assert.ok(Math.abs(r.groupDelaySamples - tau) < 1e-3, `${kind} delay at ${f} Hz: ${r.groupDelaySamples} vs ${tau}`);
      assert.equal(r.groupDelaySeconds, r.groupDelaySamples / fs);
    }
  }
  const specOne: BiquadSpec & { sampleRateHz: number } = { kind: "lowpass2", cutoffHz: fc, q, sampleRateHz: fs };
  assert.ok(Object.isFrozen(biquadResponse(1, specOne)));
});

test("T13: structural response identities (allpass phase pi, bandpass delay closed form)", () => {
  // allpass passes all frequencies with unit magnitude; at fc its phase is pi
  const ap: BiquadSpec & { sampleRateHz: number } = { kind: "allpass", cutoffHz: fc, q: 2, sampleRateHz: fs };
  const rAp = biquadResponse(fc, ap);
  assert.ok(Math.abs(rAp.magnitude - 1) < 1e-12, `allpass magnitude at fc: ${rAp.magnitude}`);
  assert.ok(Math.abs(Math.abs(rAp.phaseRad) - Math.PI) < 1e-9, `allpass phase at fc: ${rAp.phaseRad}`);
  assert.ok(rAp.groupDelaySamples > 0, `allpass group delay positive: ${rAp.groupDelaySamples}`);
  // bandpass: unity gain and zero phase at fc, delay 2q/sin w0 = 1/alpha samples
  const bp: BiquadSpec & { sampleRateHz: number } = { kind: "bandpass", cutoffHz: fc, q: 2, sampleRateHz: fs };
  const rBp = biquadResponse(fc, bp);
  const w0 = (2 * Math.PI * fc) / fs;
  const wantTau = 4 / Math.sin(w0);
  assert.ok(Math.abs(rBp.magnitude - 1) < 1e-12, `bandpass magnitude at fc: ${rBp.magnitude}`);
  assert.ok(Math.abs(rBp.phaseRad) < 1e-12, `bandpass phase at fc: ${rBp.phaseRad}`);
  assert.ok(Math.abs(rBp.groupDelaySamples - wantTau) < 1e-9, `bandpass delay at fc: ${rBp.groupDelaySamples} vs ${wantTau}`);
  // DC phase of the lowpass is 0 and its delay is positive
  const lp: BiquadSpec & { sampleRateHz: number } = { kind: "lowpass2", cutoffHz: fc, q, sampleRateHz: fs };
  const rDc = biquadResponse(0, lp);
  assert.ok(Math.abs(rDc.magnitude - 1) < 1e-12 && Math.abs(rDc.phaseRad) < 1e-12, "lowpass DC response is +1, phase 0");
  assert.ok(rDc.groupDelaySamples > 0, "lowpass DC delay positive");
});

test("T14: response refusals (zero numerator, bad frequency, missing rate)", () => {
  const notch: BiquadSpec & { sampleRateHz: number } = { kind: "notch", cutoffHz: fc, q: 2, sampleRateHz: fs };
  assert.throws(() => biquadResponse(fc, notch), throwsCode("RANGE"), "notch zero refuses phase/delay");
  // away from the exact zero the notch response is well defined
  const ok = biquadResponse(fc * 0.5, notch);
  assert.ok(Number.isFinite(ok.phaseRad) && Number.isFinite(ok.groupDelaySamples));
  assert.throws(() => biquadResponse(-1, notch), throwsCode("RANGE"), "negative frequency refuses");
  assert.throws(() => biquadResponse(Number.NaN, notch), throwsCode("RANGE"), "NaN frequency refuses");
  assert.throws(
    () => biquadResponse(2, { kind: "lowpass2", cutoffHz: fc, q }),
    throwsCode("BAD_INPUT"),
    "missing explicit sample rate refuses",
  );
});

test("T15: numerical quality: overflow refuses, tiny cutoffs refuse, subnormals stay finite", () => {
  // extreme finite inputs overflow the direct form: refuse RANGE
  assert.throws(
    () => biquadSamples([1.7e308, -1.7e308], { kind: "lowpass2", cutoffHz: fc, q: 1, sampleRateHz: fs }),
    throwsCode("RANGE"),
    "biquad overflow refuses",
  );
  // a cutoff whose 1 - cos w0 rounds to 0 would give 0/0 in the DC prime: refuse
  assert.throws(
    () => biquadCoefficients({ kind: "lowpass2", cutoffHz: 1e-8, q: 1 }, fs),
    throwsCode("RANGE"),
    "tiny cutoff refuses in biquadCoefficients",
  );
  assert.throws(
    () => biquadSamples([0.1, 0.2], { kind: "notch", cutoffHz: 1e-8, q: 1, sampleRateHz: fs }),
    throwsCode("RANGE"),
    "tiny cutoff refuses in biquadSamples",
  );
  // just above the rounding edge the section still exists and is finite
  const okC = biquadCoefficients({ kind: "lowpass2", cutoffHz: 1e-6, q: 1 }, fs);
  assert.ok(okC.b0 > 0 && okC.b0 < 0.1 && Math.abs(okC.a2) < 1, `edge coefficients ${JSON.stringify(okC)}`);
  // subnormal constant stream stays finite through every section kind
  const tiny = Number.MIN_VALUE;
  for (const kind of ["lowpass2", "highpass2", "bandpass", "notch", "allpass", "peaking"] as const) {
    const spec: BiquadSpec & { sampleRateHz: number } =
      kind === "peaking"
        ? { kind, cutoffHz: fc, q: 1, gainDb: 6, sampleRateHz: fs }
        : { kind, cutoffHz: fc, q: 1, sampleRateHz: fs };
    const out = biquadSamples([tiny, tiny, tiny, tiny], spec);
    assert.ok([...out].every((v) => Number.isFinite(v) && Math.abs(v) <= 4 * tiny), `${kind} subnormal out ${[...out]}`);
  }
});
test("T16: design helpers: bandwidth <-> q are exact inverses and match the hand cookbook value", () => {
  const fsd = 128;
  // closed-form cookbook value, computed independently in the test
  const handQ = (bwHz: number, fcv: number, fsr: number): number => {
    const w0 = (2 * Math.PI * fcv) / fsr;
    const bwOct = (2 / Math.LN2) * Math.asinh(bwHz / (2 * fcv));
    return 1 / (2 * Math.sinh((Math.LN2 / 2) * bwOct * (w0 / Math.sin(w0))));
  };
  for (const [bw, fcv] of [[2, 8], [0.5, 1.5], [4, 8], [8, 32], [0.25, 8]] as const) {
    const q = biquadQForBandwidth(bw, fcv, fsd);
    const hand = handQ(bw, fcv, fsd);
    assert.ok(Math.abs(q - hand) < 1e-12, `q oracle ${bw}@${fcv}: ${q} vs ${hand}`);
    assert.ok(Math.abs(biquadBandwidthHz(q, fcv, fsd) - bw) < 1e-12, `round trip ${bw}@${fcv}`);
  }
  // q -> bandwidth -> q round trip (up to just under the cap so the inverse stays admissible)
  for (const q of [0.5, 1, 2, 5, 10, 31]) {
    const bw = biquadBandwidthHz(q, 8, fsd);
    assert.ok(bw > 0 && Number.isFinite(bw), `bandwidth at q ${q} = ${bw}`);
    assert.ok(Math.abs(biquadQForBandwidth(bw, 8, fsd) - q) < 1e-12, `q round trip ${q}`);
  }
  assert.ok(biquadBandwidthHz(32, 8, fsd) > 0);
  // monotone: wider bands need lower q
  assert.ok(biquadQForBandwidth(1, 8, fsd) > biquadQForBandwidth(2, 8, fsd));
  assert.ok(biquadQForBandwidth(2, 8, fsd) > biquadQForBandwidth(4, 8, fsd));
  // cap edge: the bandpass at that q still has unit peak gain at fc
  const capEdgeQ = biquadQForBandwidth(0.25, 8, fsd);
  assert.ok(capEdgeQ < 32 && capEdgeQ > 30, `cap edge q ${capEdgeQ}`);
  assert.ok(Math.abs(biquadGain(8, { kind: "bandpass", cutoffHz: 8, q: capEdgeQ, sampleRateHz: fsd }) - 1) < 1e-12);
  // realised -3 dB width matches the request to ~1% with fc <= fs/4
  const measure = (fcv: number, q: number): number => {
    const target = Math.pow(10, -3 / 20);
    const N = 20000;
    let prevMag = Number.NaN;
    let prevF = 0;
    let lo = 0;
    let hi = 0;
    let haveLo = false;
    let haveHi = false;
    for (let i = 0; i <= N; i++) {
      const f = (i / N) * (fsd / 2);
      const mag = biquadGain(f, { kind: "bandpass", cutoffHz: fcv, q, sampleRateHz: fsd });
      if (i > 0 && (prevMag - target) * (mag - target) <= 0 && prevMag !== mag) {
        const edge = prevF + ((target - prevMag) / (mag - prevMag)) * (f - prevF);
        if (edge <= fcv && !haveLo) { lo = edge; haveLo = true; }
        if (edge > fcv && !haveHi) { hi = edge; haveHi = true; }
      }
      prevMag = mag;
      prevF = f;
    }
    return hi - lo;
  };
  const qNarrow = biquadQForBandwidth(2, 8, fsd);
  assert.ok(Math.abs(measure(8, qNarrow) - 2) / 2 < 0.01, "measured narrow bandwidth");
  const qWide = biquadQForBandwidth(8, 32, fsd);
  const wideMeas = measure(32, qWide);
  assert.ok(Math.abs(wideMeas - 8) / 8 < 0.02, `measured wide bandwidth ${wideMeas}`);
});

test("T17: design helper refusals", () => {
  const fsd = 128;
  const R = throwsCode("RANGE");
  // bandwidth needs q above the cap 32: 0.2 Hz at 8 Hz -> q ~ 38.98
  assert.throws(() => biquadQForBandwidth(0.2, 8, fsd), R, "narrow band above cap refuses");
  for (const [bw, fcv, fsr] of [
    [0, 8, fsd],
    [-1, 8, fsd],
    [Number.NaN, 8, fsd],
    [2, 0, fsd],
    [2, 64, fsd],
    [2, 8, 0],
    [1e308, 8, fsd],
  ] as const) {
    assert.throws(() => biquadQForBandwidth(bw, fcv, fsr), R, `qForBandwidth(${bw}, ${fcv}, ${fsr}) refuses`);
  }
  for (const [q, fcv, fsr] of [
    [0, 8, fsd],
    [-1, 8, fsd],
    [Number.NaN, 8, fsd],
    [33, 8, fsd],
    [1, 0, fsd],
    [1, 64, fsd],
    [1, 8, 0],
  ] as const) {
    assert.throws(() => biquadBandwidthHz(q, fcv, fsr), R, `bandwidthHz(${q}, ${fcv}, ${fsr}) refuses`);
  }
});
test("T18: shelf coefficients match the hand RBJ Q-variant and hit DC, fc and Nyquist gains", () => {
  const fsd = 128;
  for (const kind of ["lowshelf", "highshelf"] as const) {
    for (const gainDb of [-9, 0, 6, 12]) {
      for (const qv of [0.5, Math.SQRT1_2, 2]) {
        for (const fcv of [4, 8, 20]) {
          const spec: BiquadSpec = { kind, cutoffHz: fcv, q: qv, gainDb };
          const got = biquadCoefficients(spec, fsd);
          // hand RBJ Q-variant shelf formulas
          const A = Math.pow(10, gainDb / 40);
          const w0 = (2 * Math.PI * fcv) / fsd;
          const c = Math.cos(w0);
          const alpha = Math.sin(w0) / (2 * qv);
          const s = 2 * Math.sqrt(A) * alpha;
          const ap1 = A + 1;
          const am1 = A - 1;
          let b0: number, b1: number, b2: number, a0: number, a1n: number, a2n: number;
          if (kind === "lowshelf") {
            a0 = ap1 + am1 * c + s;
            b0 = A * (ap1 - am1 * c + s);
            b1 = 2 * A * (am1 - ap1 * c);
            b2 = A * (ap1 - am1 * c - s);
            a1n = -2 * (am1 + ap1 * c);
            a2n = ap1 + am1 * c - s;
          } else {
            a0 = ap1 - am1 * c + s;
            b0 = A * (ap1 + am1 * c + s);
            b1 = -2 * A * (am1 + ap1 * c);
            b2 = A * (ap1 + am1 * c - s);
            a1n = 2 * (am1 - ap1 * c);
            a2n = ap1 - am1 * c - s;
          }
          const want = { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1n / a0, a2: a2n / a0 };
          for (const key of ["b0", "b1", "b2", "a1", "a2"] as const) {
            assert.ok(
              Math.abs(got[key] - want[key]) < 1e-12 * Math.max(1, Math.abs(want[key])),
              `${kind} ${gainDb}dB q=${qv} fc=${fcv} ${key}: ${got[key]} vs ${want[key]}`,
            );
          }
          const full: BiquadSpec & { sampleRateHz: number } = { ...spec, sampleRateHz: fsd };
          const g0 = biquadGain(0, full);
          const gc = biquadGain(fcv, full);
          const gn = biquadGain(fsd / 2, full);
          const wantDC = kind === "lowshelf" ? A * A : 1;
          const wantNyq = kind === "lowshelf" ? 1 : A * A;
          assert.ok(Math.abs(g0 - wantDC) < 1e-12 * A * A, `${kind} ${gainDb}dB DC gain ${g0} vs ${wantDC}`);
          assert.ok(Math.abs(gc - A) < 1e-12 * A, `${kind} ${gainDb}dB fc gain ${gc} vs A=${A}`);
          assert.ok(Math.abs(gn - wantNyq) < 1e-12 * A * A, `${kind} ${gainDb}dB Nyquist gain ${gn} vs ${wantNyq}`);
        }
      }
    }
  }
  // Butterworth-q shelf (q = 1/sqrt2): monotone transition with no overshoot
  // beyond the plateau gain, and constant streams primed to the exact DC gain
  const bw: BiquadSpec & { sampleRateHz: number } = {
    kind: "lowshelf",
    cutoffHz: 8,
    q: Math.SQRT1_2,
    gainDb: 12,
    sampleRateHz: 128,
  };
  const A = Math.pow(10, 12 / 40);
  let prev = biquadGain(0, bw);
  assert.ok(Math.abs(prev - A * A) < 1e-9 * A * A, `low shelf DC ${prev} vs ${A * A}`);
  for (const f of [0.5, 1, 2, 4, 6, 8, 10, 12, 16, 24, 32, 48, 64]) {
    const g = biquadGain(f, bw);
    assert.ok(g <= prev + 1e-12, `low shelf monotone nonincreasing at ${f} Hz: ${g} vs ${prev}`);
    assert.ok(g >= 1 - 1e-12 && g <= A * A + 1e-12, `low shelf bounded at ${f} Hz: ${g}`);
    prev = g;
  }
  const flat = [1, 1, 1, 1, 1, 1, 1, 1];
  const lowOut = biquadSamples(flat, bw);
  assert.ok(Math.abs(lowOut[0]! - A * A) < 1e-9, `low shelf constant primed to DC gain: ${lowOut[0]} vs ${A * A}`);
  const hi: BiquadSpec & { sampleRateHz: number } = { ...bw, kind: "highshelf" };
  let prevHi = biquadGain(0, hi);
  for (const f of [0.5, 1, 2, 4, 6, 8, 10, 12, 16, 24, 32, 48, 64]) {
    const g = biquadGain(f, hi);
    assert.ok(g + 1e-12 >= prevHi, `high shelf monotone nondecreasing at ${f} Hz: ${g} vs ${prevHi}`);
    assert.ok(g >= 1 - 1e-12 && g <= A * A + 1e-12, `high shelf bounded at ${f} Hz: ${g}`);
    prevHi = g;
  }
  const hiOut = biquadSamples(flat, hi);
  assert.ok(Math.abs(hiOut[0]! - 1) < 1e-9, `high shelf constant primed to DC gain 1: ${hiOut[0]}`);
});

test("T19: shelf refusals, boundary acceptance, and control-record records", () => {
  const fsd = 128;
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  // requiring a finite gainDb, the shared +/-36 dB cap, and the shared Q cap
  assert.throws(() => biquadCoefficients({ kind: "lowshelf", cutoffHz: 8, q: 1 }, fsd), B, "lowshelf without gainDb");
  assert.throws(() => biquadCoefficients({ kind: "highshelf", cutoffHz: 8, q: 1 }, fsd), B, "highshelf without gainDb");
  assert.throws(
    () => biquadCoefficients({ kind: "lowshelf", cutoffHz: 8, q: 1, gainDb: Number.NaN }, fsd),
    B,
    "shelf NaN gainDb",
  );
  assert.throws(
    () => biquadCoefficients({ kind: "lowshelf", cutoffHz: 8, q: 1, gainDb: BIQUAD_LIMITS.maxGainDb + 1 }, fsd),
    R,
    "lowshelf gainDb over cap",
  );
  assert.throws(
    () => biquadCoefficients({ kind: "highshelf", cutoffHz: 8, q: 1, gainDb: -BIQUAD_LIMITS.maxGainDb - 1 }, fsd),
    R,
    "highshelf gainDb under cap",
  );
  assert.throws(() => biquadCoefficients({ kind: "lowpass2", cutoffHz: 8, q: 1, gainDb: 6 }, fsd), B, "gainDb still refused on lowpass2");
  assert.throws(() => biquadCoefficients({ kind: "lowshelf", cutoffHz: 8, q: 33, gainDb: 6 }, fsd), R, "shelf q over cap");
  assert.throws(() => biquadCoefficients({ kind: "lowshelf", cutoffHz: 64, q: 1, gainDb: 6 }, fsd), R, "shelf at Nyquist");
  assert.throws(() => biquadCoefficients({ kind: "lowshelf", cutoffHz: 8, q: 0, gainDb: 6 }, fsd), R, "shelf q zero");
  assert.throws(
    () => biquadCoefficients({ kind: "shelf" as never, cutoffHz: 8, q: 1, gainDb: 6 }, fsd),
    B,
    "unknown shelf kind refuses",
  );
  // boundary acceptance: +/-36 dB at Butterworth q is stable and finite
  const edge = biquadCoefficients({ kind: "lowshelf", cutoffHz: 8, q: Math.SQRT1_2, gainDb: BIQUAD_LIMITS.maxGainDb }, fsd);
  for (const v of [edge.b0, edge.b1, edge.b2, edge.a1, edge.a2]) assert.ok(Number.isFinite(v));
  // control record: generator carries the dB tag, method names the shelf kind,
  // envelope is copied unfiltered, record and points are frozen
  const sig = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / fsd, steps: 255 });
  const out = biquadControl(sig, { kind: "lowshelf", cutoffHz: 8, q: 2, gainDb: 6 });
  assert.ok(out.generator.includes("+ biquad:lowshelf@8Hz Q2 dB6"), out.generator);
  assert.ok(out.method.includes("biquad lowshelf"));
  assert.ok(Object.isFrozen(out) && Object.isFrozen(out.control));
  for (let i = 0; i < sig.control.length; i++) {
    assert.ok(out.control[i]!.t === sig.control[i]!.t);
    assert.ok(out.control[i]!.envelope === sig.control[i]!.envelope);
  }
  const viaSamples = biquadSamples(
    sig.control.map((p) => p.x),
    { kind: "lowshelf", cutoffHz: 8, q: 2, gainDb: 6, sampleRateHz: fsd },
  );
  for (let i = 0; i < sig.control.length; i++) assert.ok(out.control[i]!.x === viaSamples[i], `shelf control x i=${i}`);
});
// batch 19 test appended below
test("T20: biquadStepResponse matches a hand recursion and names zero-DC refusals", () => {
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  const fsd = 128;
  const cases: readonly { spec: BiquadSpec; final: number; oversized?: boolean }[] = [
    { spec: { kind: "lowpass2", cutoffHz: 8, q: Math.SQRT1_2 }, final: 1 },
    { spec: { kind: "lowpass2", cutoffHz: 8, q: 4 }, final: 1 },
    { spec: { kind: "notch", cutoffHz: 8, q: 2 }, final: 1 },
    { spec: { kind: "allpass", cutoffHz: 8, q: 2 }, final: 1 },
    { spec: { kind: "peaking", cutoffHz: 8, q: 4, gainDb: 12 }, final: 1 },
    { spec: { kind: "lowshelf", cutoffHz: 8, q: Math.SQRT1_2, gainDb: 12 }, final: Math.pow(10, 12 / 20) },
    { spec: { kind: "highshelf", cutoffHz: 8, q: Math.SQRT1_2, gainDb: 12 }, final: 1 },
  ];
  for (const { spec, final } of cases) {
    const full = { ...spec, sampleRateHz: fsd };
    const m = biquadStepResponse(full, 1024);
    // independent hand DF2T-free difference equation from the oracle'd coefficients
    const c = biquadCoefficients(spec, fsd);
    const n = 1024;
    const x = new Array<number>(n).fill(1);
    x[0] = 0;
    const y = new Array<number>(n).fill(0);
    let peak = -Infinity;
    let peakIdx = 0;
    for (let k = 1; k < n; k++) {
      const x1 = x[k - 1]!;
      const x2 = k >= 2 ? x[k - 2]! : 0;
      const y1 = y[k - 1]!;
      const y2 = k >= 2 ? y[k - 2]! : 0;
      y[k] = c.b0 * x[k]! + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
      if (y[k]! > peak) {
        peak = y[k]!;
        peakIdx = k;
      }
    }
    assert.ok(Math.abs(m.finalValue - final) < 1e-12 * final, `${spec.kind} final ${m.finalValue} vs ${final}`);
    assert.equal(m.kind, spec.kind);
    assert.equal(m.cutoffHz, spec.cutoffHz);
    assert.equal(m.q, spec.q);
    assert.equal(m.sampleRateHz, fsd);
    assert.equal(m.windowSamples, n);
    assert.equal(m.peakSample, peakIdx, `${spec.kind} peak index`);
    assert.ok(Math.abs(m.peakValue - peak) < 1e-9 * Math.max(1, Math.abs(peak)), `${spec.kind} peak ${m.peakValue} vs ${peak}`);
    const handOver = Math.max(0, (peak - final) / final);
    assert.ok(Math.abs(m.overshootFraction - handOver) < 1e-9, `${spec.kind} overshoot ${m.overshootFraction} vs ${handOver}`);
    const band = 0.02 * final;
    let lastOutside = -1;
    let handMono = true;
    for (let k = 0; k < n; k++) {
      if (Math.abs(y[k]! - final) > band) lastOutside = k;
      if (k > 0 && y[k]! - y[k - 1]! < -1e-12 * final) handMono = false;
    }
    assert.equal(m.settlingSamples, lastOutside + 1, `${spec.kind} settling`);
    assert.equal(m.monotone, handMono, `${spec.kind} monotone`);
    if (spec.gainDb !== undefined) assert.equal(m.gainDb, spec.gainDb);
    else assert.ok(!("gainDb" in m) || (m as unknown as Record<string, unknown>).gainDb === undefined);
    assert.ok(Object.isFrozen(m));
  }
  // resonant sections ring: overshoot must be positive and non-monotone
  const lp4 = biquadStepResponse({ kind: "lowpass2", cutoffHz: 8, q: 4, sampleRateHz: fsd }, 1024);
  assert.ok(lp4.overshootFraction > 0.6, `resonant overshoot ${lp4.overshootFraction}`);
  assert.equal(lp4.monotone, false);
  const ap2 = biquadStepResponse({ kind: "allpass", cutoffHz: 8, q: 2, sampleRateHz: fsd }, 1024);
  assert.ok(ap2.overshootFraction > 0, `allpass overshoot ${ap2.overshootFraction}`);
  // honest finding: a monotone shelf magnitude curve still overshoots slightly
  // in the time domain at Butterworth q (measured ~3.9%)
  const sh = biquadStepResponse(
    { kind: "lowshelf", cutoffHz: 8, q: Math.SQRT1_2, gainDb: 12, sampleRateHz: fsd },
    1024,
  );
  assert.ok(sh.overshootFraction > 0 && sh.overshootFraction < 0.1, `shelf step overshoot ${sh.overshootFraction}`);
  // zero DC gain sections refuse RANGE; missing/non-finite rate and bad window refuse
  assert.throws(
    () => biquadStepResponse({ kind: "highpass2", cutoffHz: 8, q: 1, sampleRateHz: fsd }),
    R,
    "highpass2 has zero DC gain",
  );
  assert.throws(
    () => biquadStepResponse({ kind: "bandpass", cutoffHz: 8, q: 1, sampleRateHz: fsd }),
    R,
    "bandpass has zero DC gain",
  );
  assert.throws(() => biquadStepResponse({ kind: "lowpass2", cutoffHz: 8, q: 1 } as never), B, "missing rate");
  assert.throws(
    () => biquadStepResponse({ kind: "lowpass2", cutoffHz: 8, q: 1, sampleRateHz: Number.NaN }),
    B,
    "NaN rate",
  );
  assert.throws(() => biquadStepResponse({ kind: "bogus" as never, cutoffHz: 8, q: 1, sampleRateHz: fsd }), B);
  assert.throws(() => biquadStepResponse({ kind: "lowpass2", cutoffHz: 8, q: 1, sampleRateHz: fsd }, 1), R);
  assert.throws(() => biquadStepResponse({ kind: "lowpass2", cutoffHz: 8, q: 1, sampleRateHz: fsd }, 10.5), B);
  assert.throws(
    () => biquadStepResponse({ kind: "lowpass2", cutoffHz: 8, q: 1, sampleRateHz: fsd }, BIQUAD_LIMITS.maxPoints + 1),
    R,
  );
  // high q rings long enough to fail settling inside a short window
  assert.throws(
    () => biquadStepResponse({ kind: "lowpass2", cutoffHz: 8, q: 32, sampleRateHz: fsd }, 64),
    R,
    "high-q ring does not settle in 64 samples",
  );
});

// batch 21 tests appended below
test("T21: shelfQForSlope matches the hand S-variant radicand and shelf coefficients", () => {
  const R = throwsCode("RANGE");
  const rel = (a: number, b: number) => Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b));
  const gains = [-24, -9, 0, 6, 12, 36];
  const slopes = [0.25, 0.5, 1, 1.5, 2, 3];
  for (const g of gains) {
    const A = Math.pow(10, g / 40);
    const ainv = A + 1 / A;
    for (const s of slopes) {
      const handRad = ainv * (1 / s - 1) + 2;
      if (handRad > 0 && 1 / Math.sqrt(handRad) <= BIQUAD_LIMITS.maxQ) {
        const q = shelfQForSlope(g, s);
        assert.ok(rel(q, 1 / Math.sqrt(handRad)), `q gain ${g} slope ${s}: ${q} vs ${1 / Math.sqrt(handRad)}`);
        // inverse identity back to slope
        const back = shelfSlopeForQ(g, q);
        assert.ok(rel(back, s), `round-trip slope gain ${g} slope ${s}: ${back}`);
      } else if (handRad <= 0) {
        assert.throws(() => shelfQForSlope(g, s), R, `non-positive radicand g=${g} s=${s}`);
      } else {
        assert.throws(() => shelfQForSlope(g, s), R, `cap exceeded g=${g} s=${s}`);
      }
    }
    // slope 1 is Butterworth q = 1/sqrt2 at every gain
    assert.ok(Math.abs(shelfQForSlope(g, 1) - Math.SQRT1_2) < 1e-15, `slope 1 gain ${g}`);
  }
  // gain 0: hand closed forms Q = sqrt(slope/2), slope = 2 q^2
  for (const s of [0.1, 0.5, 1, 2, 5]) {
    assert.ok(rel(shelfQForSlope(0, s), Math.sqrt(s / 2)));
  }
  for (const q of [0.1, 0.5, Math.SQRT1_2, 1, 3, 10]) {
    assert.ok(rel(shelfSlopeForQ(0, q), 2 * q * q));
  }
  // coefficient equivalence: Q-variant at shelfQForSlope(g, S) equals the
  // cookbook S-variant coefficients computed by hand (both shelf kinds)
  const fsd = 128;
  for (const kind of ["lowshelf", "highshelf"] as const) {
    for (const g of [6, 12, -9]) {
      for (const S of [0.5, 1, 2]) {
        const A = Math.pow(10, g / 40);
        const ainv = A + 1 / A;
        const w0 = (2 * Math.PI * 8) / fsd;
        const sinw = Math.sin(w0);
        const cosw = Math.cos(w0);
        const alpha = (sinw / 2) * Math.sqrt(ainv * (1 / S - 1) + 2);
        const ap1 = A + 1;
        const am1 = A - 1;
        // cookbook S-variant shelf coefficients (normalised by a0)
        let a0: number, b0n: number, b1n: number, b2n: number, a1n: number, a2n: number;
        if (kind === "lowshelf") {
          // RBJ S-variant: alpha_S = sin(w0)/2 * sqrt((A+1/A)(1/S-1)+2),
          // beta = 2*sqrt(A)*alpha_S; at our q, alpha_Q = sin(w0)/(2q) = alpha_S
          const beta = 2 * Math.sqrt(A) * alpha;
          a0 = ap1 + am1 * cosw + beta;
          b0n = A * (ap1 - am1 * cosw + beta);
          b1n = 2 * A * (am1 - ap1 * cosw);
          b2n = A * (ap1 - am1 * cosw - beta);
          a1n = -2 * (am1 + ap1 * cosw);
          a2n = ap1 + am1 * cosw - beta;
        } else {
          const beta = 2 * Math.sqrt(A) * alpha;
          a0 = ap1 - am1 * cosw + beta;
          b0n = A * (ap1 + am1 * cosw + beta);
          b1n = -2 * A * (am1 + ap1 * cosw);
          b2n = A * (ap1 + am1 * cosw - beta);
          a1n = 2 * (am1 - ap1 * cosw);
          a2n = ap1 - am1 * cosw - beta;
        }
        // our Q-variant shelf uses s = 2*sqrt(A)*alpha_Q where alpha_Q = sin(w0)/(2Q)
        // With S-variant alpha equal to alpha_Q, beta above already equals our s.
        const q = shelfQForSlope(g, S);
        const c = biquadCoefficients({ kind, cutoffHz: 8, q, gainDb: g }, fsd);
        assert.ok(rel(c.b0, b0n / a0), `${kind} ${g} ${S} b0`);
        assert.ok(rel(c.b1, b1n / a0), `${kind} ${g} ${S} b1`);
        assert.ok(rel(c.b2, b2n / a0), `${kind} ${g} ${S} b2`);
        assert.ok(rel(c.a1, a1n / a0), `${kind} ${g} ${S} a1`);
        assert.ok(rel(c.a2, a2n / a0), `${kind} ${g} ${S} a2`);
      }
    }
  }
});

test("T22: shelf design helpers refuse out-of-domain inputs with RANGE", () => {
  const R = throwsCode("RANGE");
  // shelfQForSlope
  assert.throws(() => shelfQForSlope(Number.NaN, 1), R);
  assert.throws(() => shelfQForSlope(36.1, 1), R);
  assert.throws(() => shelfQForSlope(-36.1, 1), R);
  assert.throws(() => shelfQForSlope(6, 0), R);
  assert.throws(() => shelfQForSlope(6, -1), R);
  assert.throws(() => shelfQForSlope(6, Number.NaN), R);
  assert.throws(() => shelfQForSlope(6, Number.POSITIVE_INFINITY), R);
  // 12 dB, slope 6: radicand = 2.496*(1/6 - 1) + 2 < 0
  assert.throws(() => shelfQForSlope(12, 6), R);
  // tiny slope overflows the radicand
  assert.throws(() => shelfQForSlope(0, 1e-320), R);
  // 0 dB, slope 4096: q = sqrt(2048) > 32 cap
  assert.throws(() => shelfQForSlope(0, 4096), R);
  // boundary gains +-36 are admissible at slope 1
  assert.ok(Math.abs(shelfQForSlope(36, 1) - Math.SQRT1_2) < 1e-15);
  assert.ok(Math.abs(shelfQForSlope(-36, 1) - Math.SQRT1_2) < 1e-15);
  // shelfSlopeForQ
  assert.throws(() => shelfSlopeForQ(Number.NaN, 1), R);
  assert.throws(() => shelfSlopeForQ(37, 1), R);
  assert.throws(() => shelfSlopeForQ(-37, 1), R);
  assert.throws(() => shelfSlopeForQ(6, 0), R);
  assert.throws(() => shelfSlopeForQ(6, -1), R);
  assert.throws(() => shelfSlopeForQ(6, Number.NaN), R);
  assert.throws(() => shelfSlopeForQ(6, Number.POSITIVE_INFINITY), R);
  assert.throws(() => shelfSlopeForQ(6, 33), R);
  // q at the cap returns a finite positive slope
  const topSlope = shelfSlopeForQ(0, BIQUAD_LIMITS.maxQ);
  assert.ok(Number.isFinite(topSlope) && topSlope > 0);
  assert.ok(Math.abs(topSlope - 2 * 32 * 32) < 1e-9);
  // tiny q makes slope underflow to 0
  assert.throws(() => shelfSlopeForQ(12, 1e-200), R);
});

test("T30: biquadTimeDesign bundles coefficients, DC gain and step metrics without new arithmetic", () => {
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  const spec = { kind: "lowpass2" as const, cutoffHz: 8, q, sampleRateHz: fs };
  const d = biquadTimeDesign(spec, 256);
  assert.ok(Object.isFrozen(d));
  assert.ok(Object.isFrozen(d.coefficients));
  assert.ok(Object.isFrozen(d.stepResponse));
  assert.equal(d.kind, "lowpass2");
  assert.equal(d.cutoffHz, 8);
  assert.equal(d.q, q);
  assert.equal(d.sampleRateHz, fs);
  assert.equal(d.gainDb, undefined);
  // coefficients match independent hand RBJ re-derivation
  const h = handCoefficients(8, q, "lowpass2");
  for (const key of ["b0", "b1", "b2", "a1", "a2"] as const) {
    assert.ok(Math.abs(d.coefficients[key] - h[key]) < 1e-15, `${key}: ${d.coefficients[key]} vs ${h[key]}`);
  }
  // DC gain matches hand steady-state algebra and finalValue of the step response
  const dcHand = biquadDcGain(h);
  assert.ok(Math.abs(d.dcGain - dcHand) < 1e-15);
  assert.ok(Math.abs(d.dcGain - 1) < 1e-12);
  assert.equal(d.stepResponse.finalValue, d.dcGain);
  // step response replays identically from the shipped helper
  const replay = biquadStepResponse(spec, 256);
  assert.equal(d.stepResponse.riseTimeSamples, replay.riseTimeSamples);
  assert.equal(d.stepResponse.settlingSamples, replay.settlingSamples);
  assert.equal(d.stepResponse.overshootFraction, replay.overshootFraction);
  assert.equal(d.stepResponse.monotone, replay.monotone);
  // deterministic
  const again = biquadTimeDesign(spec, 256);
  assert.deepEqual(again, d);
  // optional gainDb carried for peaking and shelf kinds
  const pk = biquadTimeDesign({ kind: "peaking", cutoffHz: 8, q: 1, gainDb: 6, sampleRateHz: fs }, 256);
  assert.equal(pk.gainDb, 6);
  assert.ok(Math.abs(pk.dcGain - 1) < 1e-12);
  assert.equal(pk.stepResponse.gainDb, 6);
  const shelf = biquadTimeDesign({ kind: "lowshelf", cutoffHz: 8, q, gainDb: 12, sampleRateHz: fs }, 256);
  const A = Math.pow(10, 12 / 40);
  assert.ok(Math.abs(shelf.dcGain - A * A) < 1e-12 * A * A);
  assert.equal(shelf.stepResponse.finalValue, shelf.dcGain);
  // refusals: same family as biquadStepResponse
  assert.throws(() => biquadTimeDesign(null as never), B);
  assert.throws(() => biquadTimeDesign({ kind: "lowpass2", cutoffHz: 8, q } as never), B);
  assert.throws(() => biquadTimeDesign({ kind: "lowpass2", cutoffHz: 8, q, sampleRateHz: Number.NaN } as never), B);
  assert.throws(() => biquadTimeDesign({ ...spec, kind: "highpass2" }, 256), R); // zero DC gain
  assert.throws(() => biquadTimeDesign({ ...spec, kind: "bandpass" }, 256), R); // zero DC gain
  assert.throws(() => biquadTimeDesign(spec, 1), R);
  assert.throws(() => biquadTimeDesign(spec, 4097), R);
  assert.throws(() => biquadTimeDesign(spec, 12.5), B);
  assert.throws(() => biquadTimeDesign({ ...spec, q: 33 }, 256), R);
  assert.throws(() => biquadTimeDesign({ ...spec, cutoffHz: 64 }, 256), R);
});


test("T31: extreme Q/cutoff numerics — half-angle numerators, bounded anchors, finite responses", () => {
  const R = throwsCode("RANGE");
  const allKinds: readonly BiquadSpec["kind"][] = [
    "lowpass2",
    "highpass2",
    "bandpass",
    "notch",
    "allpass",
    "peaking",
    "lowshelf",
    "highshelf",
  ];
  const gainKinds = new Set(["peaking", "lowshelf", "highshelf"]);
  const extremeFc = [1e-4, 0.5, 63.999];
  const extremeQ = [0.01, 0.04, Math.SQRT1_2, 2, 32];
  const probeF = [0, 1e-6, 63.999, 64];
  // 1) every extreme-grid coefficient is finite and every non-refusing probe
  //    returns a finite, phase-normalised, delay-consistent response; any
  //    refusal is the documented zero-numerator RANGE, never a crash.
  for (const kind of allKinds) {
    for (const cutoffHz of extremeFc) {
      for (const qv of extremeQ) {
        const spec: BiquadSpec & { sampleRateHz: number } = gainKinds.has(kind)
          ? { kind, cutoffHz, q: qv, gainDb: kind === "peaking" ? 6 : -6, sampleRateHz: fs }
          : { kind, cutoffHz, q: qv, sampleRateHz: fs };
        const c = biquadCoefficients(spec, fs);
        assert.ok(
          [c.b0, c.b1, c.b2, c.a1, c.a2].every(Number.isFinite),
          `${kind} fc=${cutoffHz} q=${qv} coefficients ${JSON.stringify(c)}`,
        );
        for (const f of probeF) {
          try {
            const r = biquadResponse(f, spec);
            assert.ok(
              [r.magnitude, r.phaseRad, r.groupDelaySamples, r.groupDelaySeconds].every(Number.isFinite),
              `${kind} fc=${cutoffHz} q=${qv} f=${f} response ${JSON.stringify(r)}`,
            );
            assert.ok(r.phaseRad > -Math.PI && r.phaseRad <= Math.PI, `${kind} f=${f} phase ${r.phaseRad}`);
            assert.ok(
              Math.abs(r.groupDelaySeconds - r.groupDelaySamples / fs) < 1e-15,
              `${kind} f=${f} delay relation`,
            );
          } catch (e) {
            assert.ok(
              e instanceof DataBoundaryError && e.code === "RANGE",
              `${kind} fc=${cutoffHz} q=${qv} f=${f} unexpected error ${String(e)}`,
            );
          }
        }
      }
    }
  }
  // 2) documented zero-numerator refusals at fc = 0.5 Hz, q = 32 stay RANGE,
  //    and the corresponding finite anchors are exact where claimed.
  const rep = (kind: BiquadSpec["kind"], gainDb?: number): BiquadSpec & { sampleRateHz: number } =>
    gainDb === undefined
      ? { kind, cutoffHz: 0.5, q: 32, sampleRateHz: fs }
      : { kind, cutoffHz: 0.5, q: 32, gainDb, sampleRateHz: fs };
  assert.throws(() => biquadResponse(64, rep("lowpass2")), R, "lowpass2 at Nyquist");
  assert.throws(() => biquadResponse(0, rep("highpass2")), R, "highpass2 at DC");
  assert.throws(() => biquadResponse(0, rep("bandpass")), R, "bandpass at DC");
  assert.throws(() => biquadResponse(64, rep("bandpass")), R, "bandpass at Nyquist");
  assert.throws(() => biquadResponse(0.5, rep("notch")), R, "notch at fc");
  const lp = biquadResponse(0, rep("lowpass2"));
  assert.ok(Math.abs(lp.magnitude - 1) < 1e-12, `lowpass2 DC ${lp.magnitude}`);
  const ap = biquadResponse(0.5, rep("allpass"));
  assert.ok(Math.abs(ap.magnitude - 1) < 1e-9, `allpass unit magnitude ${ap.magnitude}`);
  for (const kind of ["peaking", "lowshelf", "highshelf"] as const) {
    const r = biquadResponse(0.5, rep(kind, 6));
    assert.ok(Number.isFinite(r.magnitude) && r.magnitude > 0, `${kind} fc magnitude ${r.magnitude}`);
  }
  // 3) anchor accuracy at cutoffs >= 1e-4 Hz stays within 1e-3 relative
  //    (measured worst on this grid: 8.5e-5 at highshelf -36 dB, fc 1e-4, q 0.04).
  for (const kind of ["peaking", "lowshelf", "highshelf"] as const) {
    for (const g of [-36, 0, 36]) {
      for (const cutoffHz of [1e-4, 0.5, 63.999]) {
        for (const qv of [0.04, 32]) {
          const spec = { kind, cutoffHz, q: qv, gainDb: g, sampleRateHz: fs };
          const A = Math.pow(10, g / 40);
          const anchors: readonly (readonly [number, number])[] =
            kind === "peaking"
              ? [[0, 1], [fs / 2, 1]]
              : kind === "lowshelf"
                ? [[0, A * A], [fs / 2, 1]]
                : [[0, 1], [fs / 2, A * A]];
          for (const [f, want] of anchors) {
            const got = biquadGain(f, spec);
            const rel = Math.abs(got - want) / Math.max(1, Math.abs(want));
            assert.ok(rel < 1e-3, `${kind} g=${g} fc=${cutoffHz} q=${qv} f=${f} got ${got} want ${want} rel ${rel}`);
          }
        }
      }
    }
  }
  // 4) tiny-cutoff lowpass2 numerator uses the half-angle form: it matches the
  //    closed form sin^2(w0/2) / (1 + alpha) to 1e-9, where the plain
  //    1 - cos(w0) expression loses ~1.4% at this cutoff.
  const tinyFc = 1e-6;
  const w0 = (2 * Math.PI * tinyFc) / fs;
  const closed = Math.pow(Math.sin(w0 / 2), 2) / (1 + Math.sin(w0) / (2 * Math.SQRT1_2));
  const tiny = biquadCoefficients({ kind: "lowpass2", cutoffHz: tinyFc, q: Math.SQRT1_2 }, fs);
  assert.ok(tiny.b0 > 0, `tiny-cutoff b0 ${tiny.b0}`);
  const rel = Math.abs(tiny.b0 - closed) / closed;
  assert.ok(rel < 1e-9, `tiny-cutoff b0 ${tiny.b0} vs closed ${closed} rel ${rel}`);
  // deterministic
  assert.deepEqual(biquadCoefficients({ kind: "lowpass2", cutoffHz: tinyFc, q: Math.SQRT1_2 }, fs), tiny);
});

test("T32: extreme step responses — fast sections measure, slow sections refuse honestly", () => {
  const R = throwsCode("RANGE");
  const fsx = 128;
  // near-Nyquist q=32 lowpass2: fast, finite metrics, tiny measured overshoot
  const fastLp = biquadStepResponse({ kind: "lowpass2", cutoffHz: 63.999, q: 32, sampleRateHz: fsx }, 512);
  assert.ok(
    [fastLp.finalValue, fastLp.riseTimeSamples, fastLp.riseTimeSeconds, fastLp.peakValue, fastLp.overshootFraction, fastLp.settlingSamples].every(Number.isFinite),
    `fast lp ${JSON.stringify(fastLp)}`,
  );
  assert.ok(Math.abs(fastLp.finalValue - 1) < 1e-12, `final ${fastLp.finalValue}`);
  assert.equal(fastLp.finalValue, biquadGain(0, { kind: "lowpass2", cutoffHz: 63.999, q: 32, sampleRateHz: fsx }));
  assert.ok(fastLp.riseTimeSamples > 0 && fastLp.riseTimeSamples < 2, `rise ${fastLp.riseTimeSamples}`);
  assert.ok(fastLp.settlingSamples >= 1 && fastLp.settlingSamples <= 5, `settle ${fastLp.settlingSamples}`);
  assert.ok(fastLp.overshootFraction >= 0 && fastLp.overshootFraction < 0.01, `overshoot ${fastLp.overshootFraction}`);
  assert.equal(fastLp.monotone, false, "q=32 section is not monotone");
  // the same section at a 1e-4 Hz cutoff cannot reach 10% inside the window
  assert.throws(
    () => biquadStepResponse({ kind: "lowpass2", cutoffHz: 1e-4, q: 32, sampleRateHz: fsx }, 512),
    R,
    "slow extreme section refuses honestly",
  );
  // -36 dB lowshelf near Nyquist: final value is the shipped DC gain
  const shelf = biquadStepResponse({ kind: "lowshelf", cutoffHz: 63.999, q: 0.01, gainDb: -36, sampleRateHz: fsx }, 512);
  const shelfA = Math.pow(10, -36 / 40);
  assert.ok(Math.abs(shelf.finalValue - shelfA * shelfA) < 1e-12 * shelfA * shelfA, `shelf final ${shelf.finalValue}`);
  assert.equal(shelf.finalValue, biquadGain(0, { kind: "lowshelf", cutoffHz: 63.999, q: 0.01, gainDb: -36, sampleRateHz: fsx }));
  assert.ok(shelf.riseTimeSamples > 0 && shelf.riseTimeSamples < 2, `shelf rise ${shelf.riseTimeSamples}`);
  assert.ok(shelf.overshootFraction >= 0 && shelf.overshootFraction < 0.1, `shelf overshoot ${shelf.overshootFraction}`);
  assert.ok(Number.isFinite(shelf.peakValue));
  // +36 dB peaking near Nyquist: DC unity, finite fast metrics
  const pk = biquadStepResponse({ kind: "peaking", cutoffHz: 63.999, q: 32, gainDb: 36, sampleRateHz: fsx }, 512);
  assert.ok(Math.abs(pk.finalValue - 1) < 1e-12, `peaking final ${pk.finalValue}`);
  assert.ok(pk.riseTimeSamples > 0 && pk.riseTimeSamples < 2, `peaking rise ${pk.riseTimeSamples}`);
  assert.ok(pk.overshootFraction >= 0 && pk.overshootFraction < 0.01, `peaking overshoot ${pk.overshootFraction}`);
  // deterministic at the extremes
  assert.deepEqual(
    biquadStepResponse({ kind: "lowpass2", cutoffHz: 63.999, q: 32, sampleRateHz: fsx }, 512),
    fastLp,
  );
  // window and spec refusals still hold at the extremes
  assert.throws(() => biquadStepResponse({ kind: "lowpass2", cutoffHz: 63.999, q: 32, sampleRateHz: fsx }, 1), R);
  assert.throws(() => biquadStepResponse({ kind: "lowpass2", cutoffHz: 64, q: 32, sampleRateHz: fsx }, 512), R);
  assert.throws(() => biquadStepResponse({ kind: "lowpass2", cutoffHz: 63.999, q: 33, sampleRateHz: fsx }, 512), R);
});

test("T33: biquadControl on the minimal 2-point grid stays finite and keeps the wire", () => {
  const sig = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / 128, steps: 1 });
  assert.equal(sig.control.length, 2);
  const expectWire = (r: ControlSignalV1, suffix: string): void => {
    assert.equal(r.control.length, 2, `${suffix}: point count`);
    assert.ok(Object.isFrozen(r), `${suffix}: record frozen`);
    assert.ok(Object.isFrozen(r.control), `${suffix}: array frozen`);
    assert.ok(
      r.control.every((p) => Number.isFinite(p.x) && Number.isFinite(p.t) && Number.isFinite(p.envelope)),
      `${suffix}: finite points ${JSON.stringify(r.control)}`,
    );
    assert.ok(
      r.control.every((p, i) => p.envelope === sig.control[i]!.envelope),
      `${suffix}: envelope preserved point for point`,
    );
    assert.equal(r.kind, "baby.maths.control-signal.v1", `${suffix}: kind`);
    assert.equal(r.precision, "approximate", `${suffix}: precision`);
    assert.equal(r.sampleRateHz, sig.sampleRateHz, `${suffix}: rate`);
    assert.equal(r.generator, `lfo + ${suffix}`, `${suffix}: generator suffix`);
    assert.ok(typeof r.method === "string" && r.method.length > 0, `${suffix}: method line`);
    assert.deepEqual(r, JSON.parse(JSON.stringify(r)), `${suffix}: JSON round trip`);
  };
  // batch contract: biquadControl freezes record + control array but NOT the points
  const normal = biquadControl(sig, { kind: "lowpass2", cutoffHz: 4, q: Math.SQRT1_2, sampleRateHz: 128 });
  expectWire(normal, "biquad:lowpass2@4Hz Q0.7071067811865476");
  assert.ok(!Object.isFrozen(normal.control[0]), "biquad point not frozen (batch contract)");
  // extreme q and cutoff on two points stay finite
  const edge = biquadControl(sig, { kind: "lowpass2", cutoffHz: 63.999, q: 32, sampleRateHz: 128 });
  expectWire(edge, "biquad:lowpass2@63.999Hz Q32");
  // extreme tiny cutoff with maximum gain stays finite
  const tiny = biquadControl(sig, { kind: "peaking", cutoffHz: 1e-4, q: 32, gainDb: 36, sampleRateHz: 128 });
  expectWire(tiny, "biquad:peaking@0.0001Hz Q32 dB36");
  // deterministic at the edge
  assert.deepEqual(biquadControl(sig, { kind: "lowpass2", cutoffHz: 63.999, q: 32, sampleRateHz: 128 }), edge);
  // stage refusals still fire on the minimal grid
  assert.throws(
    () => biquadControl(sig, { kind: "lowpass2", cutoffHz: 64, q: 2, sampleRateHz: 128 }),
    throwsCode("RANGE"),
  );
  assert.throws(
    () => biquadControl(sig, { kind: "lowpass2", cutoffHz: 4, q: 33, sampleRateHz: 128 }),
    throwsCode("RANGE"),
  );
  assert.throws(
    () => biquadControl(sig, { kind: "lowpass2", cutoffHz: 4, q: 2, sampleRateHz: 128, gainDb: 6 } as never),
    throwsCode("BAD_INPUT"),
  );
});