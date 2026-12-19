// SIMON-BABY-MATHS-002 batch 6 tests: one-pole recursive filters. Independent
// oracles only: expected values come from hand difference-equation iteration,
// closed forms (1-alpha)^k and hand complex-arithmetic gain, never from the
// module's own recursion or its own onePoleGain.
import test from "node:test";
import assert from "node:assert/strict";

import {
  onePoleAlpha,
  onePoleCutoffHz,
  onePoleRiseTimeSeconds,
  onePoleCutoffForRiseTime,
  onePoleSettlingTimeSeconds,
  onePoleCutoffForSettlingTime,
  onePoleTimeDesign,
  bandLimitSpanOctaves,
  bandLimitCorners,
  asymSmoothRiseDesign,
  slewLimitRiseTimeSeconds,
  slewLimitRateForRiseTime,
  onePoleGain,
  onePoleResponse,
  filterSamples,
  filterControl,
  bandLimitSamples,
  bandLimitControl,
  bandLimitGain,
  bandLimitResponse,
  asymSmoothSamples,
  asymSmoothControl,
  slewLimitSamples,
  slewLimitControl,
  stepResponseMetrics,
  onePoleStepResponse,
  asymSmoothStepResponse,
  asymSmoothFallResponse,
  asymSmoothTimeDesign,
  bandLimitTimeDesign,
  bandLimitResponseSummary,
  slewLimitStepResponse,
  FILTER_LIMITS,
  lfoControl,
  expSmooth,
  type ControlSignalV1,
  type OnePoleSpec,
  type BandLimitSpec,
  type AsymSmoothSpec,
  type SlewLimitSpec,
} from "../src/baby/maths/index.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean =>
  e instanceof DataBoundaryError && e.code === code;

const fs = 128; // Hz test grid
const fc = 8; // Hz cutoff
const alpha = 1 - Math.exp((-2 * Math.PI * fc) / fs);

test("T1: alpha matches the closed-form cutoff mapping", () => {
  assert.equal(onePoleAlpha(fc, fs), alpha);
  // hand: doubling the cutoff doubles the exponent's magnitude
  const alpha2 = onePoleAlpha(2 * fc, fs);
  assert.ok(alpha2 > alpha && alpha2 < 1);
  // at tiny cutoffs alpha ~ 2*pi*fc/fs (first-order expansion), hand-checked
  const tiny = onePoleAlpha(1e-6 * fs, fs);
  assert.ok(Math.abs(tiny - 2 * Math.PI * 1e-6) < 1e-8, `tiny=${tiny}`);
});

test("T2: lowpass step response matches 1 - (1-alpha)^k after a real edge", () => {
  // zero-delay priming means an all-constant stream passes unchanged, so the
  // transient oracle steps from 0 to 1 at k = 10
  const before = 10;
  const n = 64;
  const step = Array.from({ length: n }, (_, i) => (i < before ? 0 : 1));
  const y = filterSamples(step, { kind: "lowpass", cutoffHz: fc, sampleRateHz: fs });
  assert.equal(y.length, n);
  assert.equal(y[0], 0); // state primed from the first sample
  for (let k = 0; k < before; k++) assert.equal(y[k], 0);
  for (let k = before; k < n; k++) {
    const want = 1 - Math.pow(1 - alpha, k - before + 1); // hand closed form
    assert.ok(Math.abs(y[k]! - want) < 1e-12 + 1e-12 * k, `y[${k}]=${y[k]} want=${want}`);
  }
  assert.ok(Object.isFrozen(y));
});

test("T3: highpass decays as (1-alpha)^k after the edge and kills DC", () => {
  const before = 10;
  const n = 64;
  const step = Array.from({ length: n }, (_, i) => (i < before ? 0 : 1));
  const y = filterSamples(step, { kind: "highpass", cutoffHz: fc, sampleRateHz: fs });
  assert.equal(y[0], 0); // x[0] - primed state
  for (let k = 0; k < before; k++) assert.equal(y[k], 0);
  for (let k = before; k < n; k++) {
    const want = Math.pow(1 - alpha, k - before + 1); // hp[k] = x - lowpass state
    assert.ok(Math.abs(y[k]! - want) < 1e-12 + 1e-12 * k, `y[${k}]=${y[k]} want=${want}`);
  }
  // DC is annihilated: tail decayed by n=64
  assert.ok(Math.abs(y[n - 1]!) < 1e-6);
});

test("T4: sine attenuation matches the hand complex gain |H(e^jw)|", () => {
  // hand magnitude of the exact recursion, computed from scratch here
  const gainAt = (fHz: number, kind: "lowpass" | "highpass"): number => {
    const w = (2 * Math.PI * fHz) / fs;
    const beta = 1 - alpha;
    const d = (1 - beta * Math.cos(w)) ** 2 + (beta * Math.sin(w)) ** 2;
    const hRe = (alpha * (1 - beta * Math.cos(w))) / d;
    const hIm = (-alpha * beta * Math.sin(w)) / d;
    if (kind === "lowpass") return Math.hypot(hRe, hIm);
    return Math.hypot(1 - hRe, -hIm);
  };
  // expose consistency: module's onePoleGain must agree with the hand formula
  for (const f of [0.5, 2, 8, 16, 32, 60]) {
    const spec: OnePoleSpec = { kind: "lowpass", cutoffHz: fc, sampleRateHz: fs };
    assert.ok(Math.abs(onePoleGain(f, spec) - gainAt(f, "lowpass")) < 1e-12, `LP gain at ${f} Hz`);
    const specH: OnePoleSpec = { kind: "highpass", cutoffHz: fc, sampleRateHz: fs };
    assert.ok(Math.abs(onePoleGain(f, specH) - gainAt(f, "highpass")) < 1e-12, `HP gain at ${f} Hz`);
  }
  // time-domain check: steady-state amplitude of a filtered single-frequency
  // sine equals |H|; amplitude is measured by synchronous demodulation
  // (2/N)|sum y[i] e^{-j w i}| over the decayed tail, which is exact for a
  // single tone and immune to the sampled-phase peak-grid quantisation
  const ampAt = (y: readonly number[], from: number, w: number): number => {
    let re = 0;
    let im = 0;
    for (let i = from; i < y.length; i++) {
      re += y[i]! * Math.cos(w * i);
      im -= y[i]! * Math.sin(w * i);
    }
    return (2 * Math.hypot(re, im)) / (y.length - from);
  };
  for (const f of [2, 16]) {
    const n = 4000; // tail window only: transients decayed like beta^k
    const sine = Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * f * i) / fs));
    const w = (2 * Math.PI * f) / fs;
    const lp = filterSamples(sine, { kind: "lowpass", cutoffHz: fc, sampleRateHz: fs });
    const want = gainAt(f, "lowpass");
    const got = ampAt(lp, 2000, w);
    assert.ok(Math.abs(got - want) < 0.01 * want, `LP sine ${f} Hz: ${got} vs ${want}`);
    const hp = filterSamples(sine, { kind: "highpass", cutoffHz: fc, sampleRateHz: fs });
    const wantH = gainAt(f, "highpass");
    const gotH = ampAt(hp, 2000, w);
    assert.ok(Math.abs(gotH - wantH) < 0.01 * wantH, `HP sine ${f} Hz: ${gotH} vs ${wantH}`);
  }
});

test("T5: filterControl keeps the wire: same t, envelope unfiltered, x filtered", () => {
  const sig = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / fs, steps: 255 });
  const out = filterControl(sig, { kind: "lowpass", cutoffHz: fc });
  assert.equal(out.kind, "baby.maths.control-signal.v1");
  assert.ok(Object.isFrozen(out));
  assert.equal(out.sampleRateHz, fs);
  assert.ok(out.method.includes("one-pole lowpass"));
  assert.ok(out.method.includes("alpha = 1 - exp"));
  assert.ok(out.generator.includes("+ onePole:lowpass@8Hz"));
  assert.equal(out.control.length, sig.control.length);
  for (let i = 0; i < out.control.length; i++) {
    assert.equal(out.control[i]!.t, sig.control[i]!.t);
    assert.equal(out.control[i]!.envelope, sig.control[i]!.envelope); // copied unfiltered
  }
  // time-domain oracle: the lowpass output at the first samples equals the
  // hand-iterated difference equation on the source x stream
  const a = onePoleAlpha(fc, fs);
  const src = sig.control;
  let state = src[0]!.x;
  for (let i = 1; i < 20; i++) {
    state = state + a * (src[i]!.x - state);
    assert.ok(Math.abs(out.control[i]!.x - state) < 1e-15, `i=${i}`);
  }
  // cutoff far above the carrier (still below Nyquist) is nearly transparent
  const pass = filterControl(sig, { kind: "lowpass", cutoffHz: 60 });
  for (let i = 0; i < pass.control.length; i += 50) {
    assert.ok(Math.abs(pass.control[i]!.x - sig.control[i]!.x) < 0.02);
  }
});

test("T6: refusal matrix for samples, specs and records", () => {
  const good = [1, 2, 3];
  const attempts: Array<[string, () => unknown, string]> = [
    ["empty samples", () => filterSamples([], { kind: "lowpass", cutoffHz: fc, sampleRateHz: fs }), "EMPTY"],
    ["too many samples", () => filterSamples(Array.from({ length: FILTER_LIMITS.maxPoints + 1 }, () => 1), { kind: "lowpass", cutoffHz: fc, sampleRateHz: fs }), "BAD_COUNT"],
    ["non-finite sample", () => filterSamples([1, Number.NaN, 3], { kind: "lowpass", cutoffHz: fc, sampleRateHz: fs }), "NON_FINITE"],
    ["bogus kind", () => filterSamples(good, { kind: "notch", cutoffHz: fc, sampleRateHz: fs } as unknown as OnePoleSpec & { sampleRateHz: number }), "BAD_INPUT"],
    ["zero cutoff", () => filterSamples(good, { kind: "lowpass", cutoffHz: 0, sampleRateHz: fs }), "RANGE"],
    ["negative cutoff", () => filterSamples(good, { kind: "lowpass", cutoffHz: -1, sampleRateHz: fs }), "RANGE"],
    ["cutoff at Nyquist", () => filterSamples(good, { kind: "lowpass", cutoffHz: fs / 2, sampleRateHz: fs }), "RANGE"],
    ["zero sample rate", () => filterSamples(good, { kind: "lowpass", cutoffHz: fc, sampleRateHz: 0 }), "RANGE"],
    ["gain without rate", () => onePoleGain(2, { kind: "lowpass", cutoffHz: fc }), "BAD_INPUT"],
    ["negative freq gain", () => onePoleGain(-1, { kind: "lowpass", cutoffHz: fc, sampleRateHz: fs }), "RANGE"],
  ];
  for (const [name, fn, code] of attempts) {
    assert.throws(fn, throwsCode(code), name);
  }
  // records: wrong kind, empty, non-uniform
  assert.throws(
    () => filterControl({ kind: "nope" } as unknown as ControlSignalV1, { kind: "lowpass", cutoffHz: fc }),
    throwsCode("BAD_INPUT"),
  );
  assert.throws(
    () => filterControl({ kind: "baby.maths.control-signal.v1", control: [] } as unknown as ControlSignalV1, { kind: "lowpass", cutoffHz: fc }),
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
  assert.throws(() => filterControl(ragged, { kind: "lowpass", cutoffHz: fc }), throwsCode("BAD_INPUT"));
  const nonFinite = {
    kind: "baby.maths.control-signal.v1",
    control: [
      { t: 0, x: 0, envelope: 1 },
      { t: 1, x: Number.POSITIVE_INFINITY, envelope: 1 },
    ],
  } as unknown as ControlSignalV1;
  assert.throws(() => filterControl(nonFinite, { kind: "lowpass", cutoffHz: fc }), throwsCode("NON_FINITE"));
});

test("T7: determinism and JSON round-trip", () => {
  const sig = lfoControl({ waveform: "triangle", freqHz: 2, amp: 0.8, dt: 1 / fs, steps: 127 });
  const a = filterControl(sig, { kind: "highpass", cutoffHz: fc });
  const b = filterControl(sig, { kind: "highpass", cutoffHz: fc });
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  const back = JSON.parse(JSON.stringify(a)) as typeof a;
  assert.deepEqual(back.control, a.control);
  assert.equal(back.precision, "approximate");
  assert.ok(back.method.includes("envelope copied unfiltered"));
  // sample streams are deterministic too
  const s1 = filterSamples([0.2, -0.4, 0.9, 0.1, -0.7], { kind: "lowpass", cutoffHz: fc, sampleRateHz: fs });
  const s2 = filterSamples([0.2, -0.4, 0.9, 0.1, -0.7], { kind: "lowpass", cutoffHz: fc, sampleRateHz: fs });
  assert.deepEqual([...s1], [...s2]);
});

// hand response from the closed-form recursion, independent of the module
const wrapPi = (a: number): number => {
  let x = a;
  while (x > Math.PI) x -= 2 * Math.PI;
  while (x <= -Math.PI) x += 2 * Math.PI;
  return x;
};
const handResponse = (kind: "lowpass" | "highpass", fHz: number) => {
  const w = (2 * Math.PI * fHz) / fs;
  const beta = 1 - alpha;
  // H_lp = alpha / D, D = 1 - beta e^{-jw}; H_hp = beta(1 - e^{-jw}) / D
  const dRe = 1 - beta * Math.cos(w);
  const dIm = beta * Math.sin(w);
  const d2 = dRe * dRe + dIm * dIm;
  const lRe = (alpha * dRe) / d2;
  const lIm = (-alpha * dIm) / d2;
  if (kind === "lowpass") {
    return { mag: Math.hypot(lRe, lIm), phase: Math.atan2(lIm, lRe) };
  }
  const hRe = 1 - lRe;
  const hIm = -lIm;
  return { mag: Math.hypot(hRe, hIm), phase: Math.atan2(hIm, hRe) };
};

test("T8: response phase and group delay match the hand central-difference oracle", () => {
  for (const kind of ["lowpass", "highpass"] as const) {
    const spec: OnePoleSpec & { sampleRateHz: number } = { kind, cutoffHz: fc, sampleRateHz: fs };
    for (const f of [0.5, 2, 8, 16, 31]) {
      const resp = onePoleResponse(f, spec);
      const hand = handResponse(kind, f);
      assert.ok(Math.abs(resp.magnitude - hand.mag) < 1e-12, `${kind} mag at ${f} Hz: ${resp.magnitude} vs ${hand.mag}`);
      assert.ok(Math.abs(resp.magnitude - onePoleGain(f, spec)) < 1e-12, `${kind} mag vs onePoleGain at ${f} Hz`);
      assert.ok(Math.abs(wrapPi(resp.phaseRad - hand.phase)) < 1e-12, `${kind} phase at ${f} Hz: ${resp.phaseRad} vs ${hand.phase}`);
      const dw = 1e-6;
      const df = (dw * fs) / (2 * Math.PI);
      const dphi = wrapPi(handResponse(kind, f + df).phase - handResponse(kind, f - df).phase) / (2 * dw);
      const tau = -dphi;
      assert.ok(Math.abs(resp.groupDelaySamples - tau) < 1e-3, `${kind} delay at ${f} Hz: ${resp.groupDelaySamples} vs ${tau}`);
      assert.equal(resp.groupDelaySeconds, resp.groupDelaySamples / fs);
    }
  }
  const specLp: OnePoleSpec & { sampleRateHz: number } = { kind: "lowpass", cutoffHz: fc, sampleRateHz: fs };
  assert.ok(Object.isFrozen(onePoleResponse(2, specLp)));
});

test("T9: structural response identities and refusals", () => {
  // lowpass: DC is +1 with phase 0 and delay beta/(1-beta) = (1-alpha)/alpha
  const lp: OnePoleSpec & { sampleRateHz: number } = { kind: "lowpass", cutoffHz: fc, sampleRateHz: fs };
  const rDc = onePoleResponse(0, lp);
  const beta = 1 - alpha;
  assert.ok(Math.abs(rDc.magnitude - 1) < 1e-12 && Math.abs(rDc.phaseRad) < 1e-12);
  assert.ok(Math.abs(rDc.groupDelaySamples - beta / alpha) < 1e-9, `lowpass DC delay ${rDc.groupDelaySamples}`);
  // lowpass at Nyquist: magnitude alpha/(2-alpha), phase 0, delay -beta/(1+beta)
  const rNy = onePoleResponse(fs / 2, lp);
  assert.ok(Math.abs(rNy.magnitude - alpha / (2 - alpha)) < 1e-12);
  assert.ok(Math.abs(rNy.phaseRad) < 1e-12);
  assert.ok(Math.abs(rNy.groupDelaySamples + beta / (1 + beta)) < 1e-9, `lowpass Nyquist delay ${rNy.groupDelaySamples}`);
  // highpass: unit gain and phase 0 at Nyquist, delay alpha/(2(1+beta))
  const hp: OnePoleSpec & { sampleRateHz: number } = { kind: "highpass", cutoffHz: fc, sampleRateHz: fs };
  const rHp = onePoleResponse(fs / 2, hp);
  assert.ok(Math.abs(rHp.magnitude - 2 * beta / (1 + beta)) < 1e-12, `highpass Nyquist mag ${rHp.magnitude}`);
  assert.ok(Math.abs(rHp.phaseRad) < 1e-12);
  assert.ok(Math.abs(rHp.groupDelaySamples - alpha / (2 * (1 + beta))) < 1e-9, `highpass Nyquist delay ${rHp.groupDelaySamples}`);
  // refusals: highpass vanishes at DC and at the sample rate; bad freq; missing rate
  assert.throws(() => onePoleResponse(0, hp), throwsCode("RANGE"), "highpass at DC refuses");
  assert.throws(() => onePoleResponse(fs, hp), throwsCode("RANGE"), "highpass at fs refuses");
  assert.throws(() => onePoleResponse(-1, lp), throwsCode("RANGE"), "negative frequency refuses");
  assert.throws(() => onePoleResponse(Number.NaN, lp), throwsCode("RANGE"), "NaN frequency refuses");
  assert.throws(
    () => onePoleResponse(2, { kind: "lowpass", cutoffHz: fc }),
    throwsCode("BAD_INPUT"),
    "missing explicit sample rate refuses",
  );
});

test("T10: numerical quality: overflow refuses, tiny cutoffs refuse, subnormals stay finite", () => {
  // opposite extremes overflow the convex update: refuse RANGE, never return Infinity/NaN
  for (const kind of ["lowpass", "highpass"] as const) {
    assert.throws(
      () => filterSamples([1e308, -1e308], { kind, cutoffHz: fc, sampleRateHz: fs }),
      throwsCode("RANGE"),
      `${kind} overflow refuses`,
    );
  }
  // a cutoff whose alpha rounds to 0 refuses instead of silently doing nothing
  assert.throws(() => onePoleAlpha(1e-15, fs), throwsCode("RANGE"), "tiny cutoff refuses in onePoleAlpha");
  assert.throws(
    () => filterSamples([0, 1, 0], { kind: "lowpass", cutoffHz: 1e-15, sampleRateHz: fs }),
    throwsCode("RANGE"),
    "tiny cutoff refuses in filterSamples",
  );
  // just above the rounding edge alpha is still representable and positive
  assert.ok(onePoleAlpha(1e-12, fs) > 0);
  // subnormal inputs stay finite (priming keeps a constant subnormal stream exact)
  const tiny = Number.MIN_VALUE;
  const lpSub = filterSamples([tiny, tiny, tiny, tiny], { kind: "lowpass", cutoffHz: fc, sampleRateHz: fs });
  assert.ok([...lpSub].every((v) => Number.isFinite(v)) && lpSub.every((v) => v === tiny));
  const hpSub = filterSamples([tiny, tiny, tiny, tiny], { kind: "highpass", cutoffHz: fc, sampleRateHz: fs });
  assert.ok([...hpSub].every((v) => Number.isFinite(v)) && hpSub.every((v) => v === 0));
  // a decaying tail from a subnormal stays finite and non-negative
  const tail = filterSamples([tiny, 0, 0, 0, 0, 0, 0, 0], { kind: "lowpass", cutoffHz: fc, sampleRateHz: fs });
  assert.ok([...tail].every((v) => Number.isFinite(v) && v >= 0));
});
test("T11: design inverse: cutoff from alpha matches onePoleAlpha and the expSmooth recurrence", () => {
  const fsd = 128;
  // hand inverse: fc = -fs ln(1 - alpha) / (2 pi)
  for (const alpha of [0.01, 0.1, 0.25, 0.5, 0.9, 0.95]) {
    const fcD = onePoleCutoffHz(alpha, fsd);
    const hand = (-fsd * Math.log(1 - alpha)) / (2 * Math.PI);
    assert.ok(Math.abs(fcD - hand) < 1e-12, `cutoff oracle ${alpha}: ${fcD} vs ${hand}`);
    assert.ok(Math.abs(onePoleAlpha(fcD, fsd) - alpha) < 1e-12, `alpha round trip ${alpha}`);
    // the recursion on the control grid matches signal.expSmooth within rounding
    const x = [0, 1, -0.5, 0.25, 0.75, -1, 0.5, 0.1, -0.3, 0.9];
    const viaFilter = filterSamples(x, { kind: "lowpass", cutoffHz: fcD, sampleRateHz: fsd });
    const viaSmooth = expSmooth(x, alpha);
    for (let i = 0; i < x.length; i++) {
      assert.ok(Math.abs(viaFilter[i]! - viaSmooth[i]!) < 1e-12, `smooth match a=${alpha} i=${i}`);
    }
  }
  // the Nyquist edge 1 - exp(-pi) ~ 0.956786 is the largest admissible alpha
  const edge = 1 - Math.exp(-Math.PI);
  assert.ok(onePoleCutoffHz(edge - 1e-9, fsd) < fsd / 2);
  assert.throws(() => onePoleCutoffHz(edge + 1e-9, fsd), throwsCode("RANGE"), "above Nyquist edge refuses");
  assert.throws(() => onePoleCutoffHz(1, fsd), throwsCode("RANGE"), "alpha 1 refuses (infinite cutoff)");
  for (const [a, fsr] of [[0, fsd], [-0.2, fsd], [Number.NaN, fsd], [0.5, 0], [0.5, -1], [1e-300, fsd], [0.5, Number.NaN]] as const) {
    assert.throws(() => onePoleCutoffHz(a, fsr), throwsCode("RANGE"), `cutoff(${a}, ${fsr}) refuses`);
  }
});
test("T12: band-limit cascade matches chained one-pole sections and the hand recursion", () => {
  const fsd = 128;
  const x = [0.5, 1.5, -0.25, 0.75, 2.0, 1.0, -1.0, -2.0, -0.5, 0.25, 1.25, 0.0];
  const spec = { lowCutoffHz: 2, highCutoffHz: 12, sampleRateHz: fsd };
  const out = bandLimitSamples(x, spec);
  // hand recursion from the closed-form alphas
  const al = 1 - Math.exp((-2 * Math.PI * 2) / fsd);
  const ah = 1 - Math.exp((-2 * Math.PI * 12) / fsd);
  let lp = x[0]!;
  const y1: number[] = [0];
  for (let k = 1; k < x.length; k++) {
    lp = lp + al * (x[k]! - lp);
    y1.push(x[k]! - lp);
  }
  let y2 = y1[0]!;
  const hand = [y2];
  for (let k = 1; k < y1.length; k++) {
    y2 = y2 + ah * (y1[k]! - y2);
    hand.push(y2);
  }
  for (let i = 0; i < x.length; i++) assert.ok(Math.abs(out[i]! - hand[i]!) < 1e-12, `hand oracle i=${i}`);
  // equals the two shipped sections chained in order
  const chained = filterSamples(
    filterSamples(x, { kind: "highpass", cutoffHz: 2, sampleRateHz: fsd }),
    { kind: "lowpass", cutoffHz: 12, sampleRateHz: fsd },
  );
  for (let i = 0; i < x.length; i++) assert.ok(out[i] === chained[i], `chained equality i=${i}`);
  // constant streams come out identically zero (zero-delay highpass kills DC)
  const zeros = bandLimitSamples([1, 1, 1, 1, 1, 1], { lowCutoffHz: 2, highCutoffHz: 12, sampleRateHz: fsd });
  assert.ok([...zeros].every((v) => v === 0));
  const zeros2 = bandLimitSamples([7.5, 7.5, 7.5, 7.5], { lowCutoffHz: 0.001, highCutoffHz: 12, sampleRateHz: fsd });
  assert.ok([...zeros2].every((v) => v === 0));
});

test("T13: band-limit cascade frequency response matches the hand product of the two stages", () => {
  const fsd = 128;
  const low = 2;
  const high = 12;
  const al = 1 - Math.exp((-2 * Math.PI * low) / fsd);
  const ah = 1 - Math.exp((-2 * Math.PI * high) / fsd);
  const N = 2048;
  const f = 6;
  const xs = Array.from({ length: N }, (_, i) => Math.sin((2 * Math.PI * f * i) / fsd));
  const out = bandLimitSamples(xs, { lowCutoffHz: low, highCutoffHz: high, sampleRateHz: fsd });
  // steady-state amplitude over the second half via RMS*sqrt(2) (48 exact cycles)
  let acc = 0;
  let cnt = 0;
  for (let i = 1024; i < N; i++) {
    acc += out[i]! * out[i]!;
    cnt++;
  }
  const meas = Math.sqrt((2 * acc) / cnt);
  const w = (2 * Math.PI * f) / fsd;
  const dOf = (a: number): number => Math.sqrt(1 + (1 - a) * (1 - a) - 2 * (1 - a) * Math.cos(w));
  const analytic = (((1 - al) * 2 * Math.sin(w / 2)) / dOf(al)) * (ah / dOf(ah));
  assert.ok(analytic > 0.02 && analytic < 1, `analytic gain ${analytic}`);
  assert.ok(Math.abs(meas - analytic) / analytic < 0.01, `measured ${meas} vs analytic ${analytic}`);
  // the cascade gain equals the product of the shipped one-pole gains
  const prod =
    onePoleGain(f, { kind: "highpass", cutoffHz: low, sampleRateHz: fsd }) *
    onePoleGain(f, { kind: "lowpass", cutoffHz: high, sampleRateHz: fsd });
  assert.ok(Math.abs(prod - analytic) < 1e-12, `product vs analytic ${prod} ${analytic}`);
});

test("T14: band-limit refusals and control-record behaviour", () => {
  const fsd = 128;
  const R = throwsCode("RANGE");
  assert.throws(() => bandLimitSamples([1, 2, 3], { lowCutoffHz: 12, highCutoffHz: 12, sampleRateHz: fsd }), R, "equal corners refuse");
  assert.throws(() => bandLimitSamples([1, 2, 3], { lowCutoffHz: 20, highCutoffHz: 12, sampleRateHz: fsd }), R, "swapped corners refuse");
  assert.throws(() => bandLimitSamples([1, 2, 3], { lowCutoffHz: 0, highCutoffHz: 12, sampleRateHz: fsd }), R, "zero low corner refuses");
  assert.throws(() => bandLimitSamples([1, 2, 3], { lowCutoffHz: 2, highCutoffHz: 64, sampleRateHz: fsd }), R, "high corner at Nyquist refuses");
  assert.throws(() => bandLimitSamples([1, 2, 3], { lowCutoffHz: 2, highCutoffHz: 12, sampleRateHz: NaN }), throwsCode("BAD_INPUT"), "NaN rate refuses as BAD_INPUT like filterSamples");
  assert.throws(
    () => bandLimitSamples([1, 2, 3], { lowCutoffHz: 2, highCutoffHz: 12 } as BandLimitSpec & { sampleRateHz: number }),
    throwsCode("BAD_INPUT"),
    "missing explicit rate refuses",
  );
  // overflow refusal from extreme finite inputs (highpass state difference overflows at sample 1)
  assert.throws(
    () => bandLimitSamples([1.7e308, -1.7e308, 1.7e308], { lowCutoffHz: 2, highCutoffHz: 12, sampleRateHz: fsd }),
    R,
    "overflow refuses",
  );
  // control contract: same grid, envelope copied unfiltered, frozen record, named in method
  const sig = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / fsd, steps: 255 });
  const limited = bandLimitControl(sig, { lowCutoffHz: 2, highCutoffHz: 12 });
  assert.ok(Object.isFrozen(limited) && Object.isFrozen(limited.control[0]));
  assert.ok(limited.control.length === sig.control.length);
  assert.ok(limited.generator.includes("bandLimit:2..12Hz"));
  const rec = limited as unknown as Record<string, unknown>;
  assert.ok(typeof rec.method === "string" && (rec.method as string).includes("band-limit cascade"));
  for (let i = 0; i < sig.control.length; i++) {
    assert.ok(limited.control[i]!.t === sig.control[i]!.t);
    assert.ok(limited.control[i]!.envelope === sig.control[i]!.envelope);
  }
  // x channel matches chained filterControl
  const viaChain = filterControl(filterControl(sig, { kind: "highpass", cutoffHz: 2 }), { kind: "lowpass", cutoffHz: 12 });
  for (let i = 0; i < sig.control.length; i++) {
    assert.ok(limited.control[i]!.x === viaChain.control[i]!.x, `control x equality i=${i}`);
  }
  // refusals on the control path, and explicit rate agrees with the grid rate
  assert.throws(() => bandLimitControl(sig, { lowCutoffHz: 2, highCutoffHz: 64 }), R, "high corner at Nyquist refuses on control");
  const withRate = bandLimitControl(sig, { lowCutoffHz: 2, highCutoffHz: 12, sampleRateHz: fsd });
  for (let i = 0; i < sig.control.length; i++) assert.ok(withRate.control[i]!.x === limited.control[i]!.x);
});
test("T15: band-limit gain matches the hand stage product and the shipped one-pole gains", () => {
  const fsd = 128;
  const low = 2;
  const high = 12;
  const spec = { lowCutoffHz: low, highCutoffHz: high, sampleRateHz: fsd };
  const al = 1 - Math.exp((-2 * Math.PI * low) / fsd);
  const ah = 1 - Math.exp((-2 * Math.PI * high) / fsd);
  // the highpass stage vanishes exactly at DC
  assert.equal(bandLimitGain(0, spec), 0);
  for (const f of [0.5, 1, 2, 6, 12, 32, 64]) {
    const w = (2 * Math.PI * f) / fsd;
    const dOf = (a: number): number => Math.sqrt(1 + (1 - a) * (1 - a) - 2 * (1 - a) * Math.cos(w));
    const hand = (((1 - al) * 2 * Math.sin(w / 2)) / dOf(al)) * (ah / dOf(ah));
    const g = bandLimitGain(f, spec);
    assert.ok(Math.abs(g - hand) < 1e-12, `hand gain f=${f}: ${g} vs ${hand}`);
    const prod =
      onePoleGain(f, { kind: "highpass", cutoffHz: low, sampleRateHz: fsd }) *
      onePoleGain(f, { kind: "lowpass", cutoffHz: high, sampleRateHz: fsd });
    assert.ok(Math.abs(g - prod) < 1e-12, `one-pole product f=${f}`);
  }
});

test("T16: band-limit response phase and group delay match the hand analytic sums", () => {
  const fsd = 128;
  const low = 2;
  const high = 12;
  const spec = { lowCutoffHz: low, highCutoffHz: high, sampleRateHz: fsd };
  const R = throwsCode("RANGE");
  const al = 1 - Math.exp((-2 * Math.PI * low) / fsd);
  const ah = 1 - Math.exp((-2 * Math.PI * high) / fsd);
  const bl = 1 - al;
  const bh = 1 - ah;
  for (const f of [0.5, 1, 2, 6, 12, 32, 64]) {
    const w = (2 * Math.PI * f) / fsd;
    const cw = Math.cos(w);
    const sw = Math.sin(w);
    const d2L = (1 - bl * cw) ** 2 + (bl * sw) ** 2;
    const d2H = (1 - bh * cw) ** 2 + (bh * sw) ** 2;
    const tauDL = (bl * (cw - bl)) / d2L;
    const tauDH = (bh * (cw - bh)) / d2H;
    // arg D = atan2(beta sin w, 1 - beta cos w); highpass arg N = pi/2 - w/2
    const argDL = Math.atan2(bl * sw, 1 - bl * cw);
    const argDH = Math.atan2(bh * sw, 1 - bh * cw);
    let handPhase = Math.PI / 2 - w / 2 - argDH - argDL;
    if (handPhase > Math.PI) handPhase -= 2 * Math.PI;
    if (handPhase <= -Math.PI) handPhase += 2 * Math.PI;
    const handGd = 0.5 + tauDH + tauDL;
    const res = bandLimitResponse(f, spec);
    assert.ok(Object.isFrozen(res));
    assert.ok(Math.abs(res.magnitude - bandLimitGain(f, spec)) < 1e-12, `magnitude vs gain f=${f}`);
    assert.ok(Math.abs(res.phaseRad - handPhase) < 1e-12, `phase f=${f}: ${res.phaseRad} vs ${handPhase}`);
    assert.ok(Math.abs(res.groupDelaySamples - handGd) < 1e-12, `delay f=${f}: ${res.groupDelaySamples} vs ${handGd}`);
    assert.ok(Math.abs(res.groupDelaySeconds - handGd / fsd) < 1e-15, `delay seconds f=${f}`);
    // the cascade delay is the sum of the shipped stage delays
    const hpR = onePoleResponse(f, { kind: "highpass", cutoffHz: low, sampleRateHz: fsd });
    const lpR = onePoleResponse(f, { kind: "lowpass", cutoffHz: high, sampleRateHz: fsd });
    assert.ok(Math.abs(res.groupDelaySamples - (hpR.groupDelaySamples + lpR.groupDelaySamples)) < 1e-12);
  }
  // phase always normalised to (-pi, pi]
  for (const f of [0.01, 1, 20, 63.9]) {
    const p = bandLimitResponse(f, spec).phaseRad;
    assert.ok(p > -Math.PI && p <= Math.PI, `phase range f=${f}: ${p}`);
  }
  // refusals: highpass vanishing at DC, malformed spec/rate/corners
  assert.throws(() => bandLimitResponse(0, spec), R, "DC response undefined (highpass vanishes)");
  assert.throws(() => bandLimitGain(0, { ...spec, highCutoffHz: 2 }), R, "equal corners refuse on gain");
  assert.throws(
    () => bandLimitGain(6, { lowCutoffHz: 2, highCutoffHz: 12 } as BandLimitSpec & { sampleRateHz: number }),
    throwsCode("BAD_INPUT"),
    "missing explicit rate refuses on gain",
  );
  assert.throws(
    () => bandLimitResponse(6, { lowCutoffHz: 2, highCutoffHz: 12 } as BandLimitSpec & { sampleRateHz: number }),
    throwsCode("BAD_INPUT"),
    "missing explicit rate refuses on response",
  );
  assert.throws(() => bandLimitResponse(6, { lowCutoffHz: 2, highCutoffHz: 64, sampleRateHz: fsd }), R, "high corner at Nyquist refuses on response");
  assert.throws(() => bandLimitResponse(-1, spec), R, "negative freq refuses");
  assert.throws(() => bandLimitGain(Number.NaN, spec), R, "NaN freq refuses");
});
test("T17: asymmetric smoothing matches the hand recursion and the lowpass when alphas agree", () => {
  const fsd = 128;
  const attackCut = 2;
  const releaseCut = 12;
  const spec = { attackCutoffHz: attackCut, releaseCutoffHz: releaseCut, sampleRateHz: fsd };
  const x = [0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0.5, 0.5, 0.5];
  const out = asymSmoothSamples(x, spec);
  // hand recursion: attack alpha on rises (x[k] > state), release alpha otherwise
  const aa = 1 - Math.exp((-2 * Math.PI * attackCut) / fsd);
  const ar = 1 - Math.exp((-2 * Math.PI * releaseCut) / fsd);
  let state = x[0]!;
  const hand = [state];
  for (let k = 1; k < x.length; k++) {
    const alpha = x[k]! > state ? aa : ar;
    state = state + alpha * (x[k]! - state);
    hand.push(state);
  }
  for (let i = 0; i < x.length; i++) assert.ok(Math.abs(out[i]! - hand[i]!) < 1e-12, `hand oracle i=${i}`);
  // first sample of a 0->1 rise is attack alpha; first sample of a 1->0 fall is 1 - release alpha
  const rise = asymSmoothSamples([0, 1], spec)[1]!;
  const fallState = asymSmoothSamples([1, 0], spec)[1]!;
  assert.ok(aa < ar, `attack alpha ${aa} < release alpha ${ar}`);
  assert.ok(Math.abs(rise - aa) < 1e-15, `rise first sample ${rise} vs ${aa}`);
  assert.ok(Math.abs(fallState - (1 - ar)) < 1e-15, `fall first sample ${fallState} vs ${1 - ar}`);
  assert.ok(rise < 1 - fallState, `attack slower than release: ${rise} < ${1 - fallState}`);
  // equal cutoffs reduce exactly to the one-pole lowpass
  const eq = asymSmoothSamples(x, { attackCutoffHz: 4, releaseCutoffHz: 4, sampleRateHz: fsd });
  const lp = filterSamples(x, { kind: "lowpass", cutoffHz: 4, sampleRateHz: fsd });
  for (let i = 0; i < x.length; i++) assert.ok(eq[i] === lp[i], `equal-alpha lowpass i=${i}`);
  // constant stream passes unchanged; output never leaves the input range (no overshoot)
  const flat = asymSmoothSamples([3, 3, 3, 3, 3], spec);
  assert.ok([...flat].every((v) => v === 3));
  const noisy = [0, 5, -2, 4, 1, 3, -1, 2, 0];
  const sm = asymSmoothSamples(noisy, spec);
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of noisy) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  for (let i = 0; i < sm.length; i++) {
    assert.ok(sm[i]! >= lo && sm[i]! <= hi, `bounded at i=${i}: ${sm[i]}`);
    if (i > 0) {
      const prev = sm[i - 1]!;
      const cur = sm[i]!;
      assert.ok(Math.min(prev, noisy[i]!) <= cur && cur <= Math.max(prev, noisy[i]!), `no overshoot i=${i}`);
    }
  }
});

test("T18: asymmetric smoothing refusals and control-record behaviour", () => {
  const fsd = 128;
  const R = throwsCode("RANGE");
  assert.throws(() => asymSmoothSamples([1, 2], { attackCutoffHz: 0, releaseCutoffHz: 12, sampleRateHz: fsd }), R, "zero attack corner refuses");
  assert.throws(() => asymSmoothSamples([1, 2], { attackCutoffHz: 2, releaseCutoffHz: 64, sampleRateHz: fsd }), R, "release corner at Nyquist refuses");
  assert.throws(() => asymSmoothSamples([1, 2], { attackCutoffHz: Number.NaN, releaseCutoffHz: 12, sampleRateHz: fsd }), R, "NaN attack corner refuses");
  assert.throws(
    () => asymSmoothSamples([1, 2], { attackCutoffHz: 2, releaseCutoffHz: 12, sampleRateHz: 0 }),
    R,
    "zero rate refuses",
  );
  assert.throws(
    () => asymSmoothSamples([1, 2], { attackCutoffHz: 2, releaseCutoffHz: 12 } as AsymSmoothSpec & { sampleRateHz: number }),
    throwsCode("BAD_INPUT"),
    "missing explicit rate refuses",
  );
  // extreme finite inputs overflow the intermediate difference and refuse RANGE at sample 1
  assert.throws(
    () => asymSmoothSamples([1.7e308, -1.7e308], { attackCutoffHz: 2, releaseCutoffHz: 12, sampleRateHz: fsd }),
    R,
    "overflow refuses",
  );
  // control contract: same grid, envelope copied unfiltered, frozen record/points, method names both alphas
  const sig = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / fsd, steps: 255 });
  const smoothed = asymSmoothControl(sig, { attackCutoffHz: 2, releaseCutoffHz: 12 });
  assert.ok(Object.isFrozen(smoothed) && Object.isFrozen(smoothed.control[0]));
  assert.ok(smoothed.control.length === sig.control.length);
  assert.ok(smoothed.generator.includes("asymSmooth:2/12Hz"));
  const rec = smoothed as unknown as Record<string, unknown>;
  assert.ok(typeof rec.method === "string" && (rec.method as string).includes("asymmetric one-pole smoothing"));
  for (let i = 0; i < sig.control.length; i++) {
    assert.ok(smoothed.control[i]!.t === sig.control[i]!.t);
    assert.ok(smoothed.control[i]!.envelope === sig.control[i]!.envelope);
  }
  // x channel matches asymSmoothSamples on the same stream
  const xs = sig.control.map((p) => p.x);
  const viaSamples = asymSmoothSamples(xs, { attackCutoffHz: 2, releaseCutoffHz: 12, sampleRateHz: fsd });
  for (let i = 0; i < sig.control.length; i++) {
    assert.ok(smoothed.control[i]!.x === viaSamples[i], `control x equality i=${i}`);
  }
  // explicit rate agrees with the grid rate; malformed spec refuses on the control path too
  const withRate = asymSmoothControl(sig, { attackCutoffHz: 2, releaseCutoffHz: 12, sampleRateHz: fsd });
  for (let i = 0; i < sig.control.length; i++) assert.ok(withRate.control[i]!.x === smoothed.control[i]!.x);
  assert.throws(() => asymSmoothControl(sig, { attackCutoffHz: 2, releaseCutoffHz: 64 }), R, "Nyquist corner refuses on control");
});
test("T19: slew limiter clamps consecutive steps to maxRatePerSecond / sampleRateHz", () => {
  const fsd = 128;
  const spec = { maxRatePerSecond: 8, sampleRateHz: fsd };
  const maxStep = 8 / fsd;
  const x = [0, 1, 1, 1, 0, -1, -1, 0.5];
  const out = slewLimitSamples(x, spec);
  // hand clamp oracle: state moves at most maxStep toward each target
  let state = x[0]!;
  const hand = [state];
  for (let k = 1; k < x.length; k++) {
    const target = x[k]!;
    state = target > state + maxStep ? state + maxStep : target < state - maxStep ? state - maxStep : target;
    hand.push(state);
  }
  for (let i = 0; i < x.length; i++) assert.ok(out[i] === hand[i], `hand oracle i=${i}: ${out[i]} vs ${hand[i]}`);
  // the step vector [0, 1, 1, 1, 0, -1] at maxStep 0.0625 is exact in binary
  assert.deepEqual([...slewLimitSamples([0, 1, 1, 1, 0, -1], spec)], [0, 0.0625, 0.125, 0.1875, 0.125, 0.0625]);
  // every consecutive change is at most maxStep (with rounding slack)
  for (let i = 1; i < out.length; i++) {
    assert.ok(Math.abs(out[i]! - out[i - 1]!) <= maxStep + 1e-15, `step bound i=${i}`);
  }
  // constant stream passes unchanged; output stays within the input range
  assert.ok([...slewLimitSamples([2.5, 2.5, 2.5, 2.5], spec)].every((v) => v === 2.5));
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of x) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  for (const v of out) assert.ok(v >= lo && v <= hi, `range ${v}`);
  // a limit above every input jump passes the input through identically
  const pass = slewLimitSamples(x, { maxRatePerSecond: 1000, sampleRateHz: fsd });
  assert.ok([...pass].every((v, i) => v === x[i]), "pass-through when limit exceeds all jumps");
  // extreme finite inputs stay finite and respect the step bound (no overflow escape)
  const extreme = slewLimitSamples([1.7e308, -1.7e308, 1.7e308], spec);
  assert.ok(extreme.every((v) => Number.isFinite(v)));
  for (let i = 1; i < extreme.length; i++) {
    assert.ok(Math.abs(extreme[i]! - extreme[i - 1]!) <= maxStep + 1e-15, `extreme step bound i=${i}`);
  }
  // empty input still refuses EMPTY via shared validation
  assert.throws(() => slewLimitSamples([], spec), throwsCode("EMPTY"), "empty input refuses");
});

test("T20: slew limiter refusals and control-record behaviour", () => {
  const fsd = 128;
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  assert.throws(() => slewLimitSamples([1, 2], { maxRatePerSecond: 0, sampleRateHz: fsd }), R, "zero limit refuses");
  assert.throws(() => slewLimitSamples([1, 2], { maxRatePerSecond: -4, sampleRateHz: fsd }), R, "negative limit refuses");
  assert.throws(() => slewLimitSamples([1, 2], { maxRatePerSecond: Number.NaN, sampleRateHz: fsd }), R, "NaN limit refuses");
  assert.throws(
    () => slewLimitSamples([1, 2], { maxRatePerSecond: Number.POSITIVE_INFINITY, sampleRateHz: fsd }),
    R,
    "infinite limit refuses",
  );
  assert.throws(() => slewLimitSamples([1, 2], { maxRatePerSecond: 8, sampleRateHz: 0 }), R, "zero rate refuses");
  assert.throws(() => slewLimitSamples([1, 2], { maxRatePerSecond: 8, sampleRateHz: Number.NaN }), B, "NaN rate refuses as BAD_INPUT like filterSamples");
  assert.throws(
    () => slewLimitSamples([1, 2], { maxRatePerSecond: 8 } as SlewLimitSpec & { sampleRateHz: number }),
    B,
    "missing explicit rate refuses",
  );
  assert.throws(
    () => slewLimitSamples([1, 2], { maxRatePerSecond: Number.MIN_VALUE, sampleRateHz: fsd }),
    R,
    "step underflowing to 0 refuses",
  );
  assert.throws(() => slewLimitSamples([1, 2], { maxRatePerSecond: 1e308, sampleRateHz: 1e-10 }), R, "step overflow refuses");
  // control contract: same grid, envelope copied unfiltered, frozen record/points, method names the clamp
  const sig = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / fsd, steps: 255 });
  const limited = slewLimitControl(sig, { maxRatePerSecond: 4 });
  assert.ok(Object.isFrozen(limited) && Object.isFrozen(limited.control[0]));
  assert.ok(limited.control.length === sig.control.length);
  assert.ok(limited.generator.includes("slewLimit:4/s"));
  const rec = limited as unknown as Record<string, unknown>;
  assert.ok(typeof rec.method === "string" && (rec.method as string).includes("slew-rate limiter"));
  for (let i = 0; i < sig.control.length; i++) {
    assert.ok(limited.control[i]!.t === sig.control[i]!.t);
    assert.ok(limited.control[i]!.envelope === sig.control[i]!.envelope);
  }
  const xs = sig.control.map((p) => p.x);
  const viaSamples = slewLimitSamples(xs, { maxRatePerSecond: 4, sampleRateHz: fsd });
  for (let i = 0; i < sig.control.length; i++) {
    assert.ok(limited.control[i]!.x === viaSamples[i], `control x equality i=${i}`);
  }
  const withRate = slewLimitControl(sig, { maxRatePerSecond: 4, sampleRateHz: fsd });
  for (let i = 0; i < sig.control.length; i++) assert.ok(withRate.control[i]!.x === limited.control[i]!.x);
  assert.throws(() => slewLimitControl(sig, { maxRatePerSecond: 0 }), R, "zero limit refuses on control");
});
// batch 19 tests appended below
test("T21: stepResponseMetrics hand oracles, mirrored sign, and refusals", () => {
  // synthetic trace with one overshoot and exact 2% band touch at sample 3
  const tr = [0, 0.5, 1.2, 0.985, 1.0];
  const m = stepResponseMetrics(tr, 1, 10);
  const t10 = 0.1 / 0.5;
  const t90 = 1 + (0.9 - 0.5) / (1.2 - 0.5);
  assert.ok(Math.abs(m.riseTimeSamples - (t90 - t10)) < 1e-12, `rise ${m.riseTimeSamples}`);
  assert.ok(Math.abs(m.riseTimeSeconds - (t90 - t10) / 10) < 1e-12);
  assert.equal(m.finalValue, 1);
  assert.equal(m.windowSamples, 5);
  assert.equal(m.peakSample, 2);
  assert.equal(m.peakValue, 1.2);
  assert.ok(Math.abs(m.overshootFraction - 0.2) < 1e-15);
  assert.equal(m.settlingSamples, 3);
  assert.ok(Math.abs(m.settlingSeconds - 0.3) < 1e-15);
  assert.equal(m.monotone, false);
  assert.ok(Object.isFrozen(m));
  // mirrored negative final value: identical magnitudes, mirrored peak
  const mn = stepResponseMetrics(tr.map((v) => -v), -1, 10);
  assert.ok(Math.abs(mn.riseTimeSamples - m.riseTimeSamples) < 1e-12);
  assert.equal(mn.peakSample, 2);
  assert.equal(mn.peakValue, -1.2);
  assert.ok(Math.abs(mn.overshootFraction - 0.2) < 1e-15);
  assert.equal(mn.settlingSamples, 3);
  assert.equal(mn.monotone, false);
  // monotone trace: hand rise and settling
  const mono = stepResponseMetrics([0, 0.25, 0.75, 1.0], 1, 10);
  assert.ok(Math.abs(mono.riseTimeSamples - (2.6 - 0.4)) < 1e-12, `mono rise ${mono.riseTimeSamples}`);
  assert.equal(mono.peakSample, 3);
  assert.equal(mono.peakValue, 1);
  assert.equal(mono.overshootFraction, 0);
  assert.equal(mono.settlingSamples, 3);
  assert.equal(mono.monotone, true);
  // refusal matrix
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  assert.throws(() => stepResponseMetrics([], 1, 10), throwsCode("EMPTY"));
  assert.throws(() => stepResponseMetrics([0, Number.NaN, 1], 1, 10), throwsCode("NON_FINITE"));
  assert.throws(() => stepResponseMetrics(new Array(4097).fill(1), 1, 10), throwsCode("BAD_COUNT"));
  assert.throws(() => stepResponseMetrics([0, 1], Number.NaN, 10), B);
  assert.throws(() => stepResponseMetrics([0, 1], 0, 10), R);
  assert.throws(() => stepResponseMetrics([0, 1], 1, 0), R);
  assert.throws(() => stepResponseMetrics([0, 1], 1, Number.NaN), R);
  assert.throws(() => stepResponseMetrics([0, 0.5], 1, 10), R, "never reaches 90%");
  assert.throws(() => stepResponseMetrics([0, 0.5, 1.2], 1, 10), R, "never settles within 2%");
});

test("T22: onePoleStepResponse matches the closed form and refuses zero-DC sections", () => {
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  const fsd = 128;
  const fcv = 4;
  const a = 1 - Math.exp((-2 * Math.PI * fcv) / fsd);
  const yk = (k: number): number => (k === 0 ? 0 : 1 - Math.pow(1 - a, k));
  let k90 = 1;
  while (yk(k90) < 0.9) k90++;
  const t90 = k90 - 1 + (0.9 - yk(k90 - 1)) / (yk(k90) - yk(k90 - 1));
  const t10 = 0.1 / yk(1);
  const kLast = Math.floor(Math.log(0.02) / Math.log(1 - a));
  const m = onePoleStepResponse({ kind: "lowpass", cutoffHz: fcv, sampleRateHz: fsd });
  assert.equal(m.kind, "lowpass");
  assert.equal(m.cutoffHz, fcv);
  assert.equal(m.sampleRateHz, fsd);
  assert.equal(m.alpha, a);
  assert.equal(m.finalValue, 1);
  assert.equal(m.windowSamples, 512);
  assert.ok(Math.abs(m.riseTimeSamples - (t90 - t10)) < 1e-12, `rise ${m.riseTimeSamples} vs ${t90 - t10}`);
  assert.ok(Math.abs(m.riseTimeSeconds - (t90 - t10) / fsd) < 1e-12);
  assert.ok(Math.abs(m.peakValue - 1) < 1e-12);
  assert.equal(m.overshootFraction, 0);
  assert.equal(m.settlingSamples, kLast + 1);
  assert.ok(Math.abs(m.settlingSeconds - (kLast + 1) / fsd) < 1e-15);
  assert.equal(m.monotone, true);
  assert.ok(Object.isFrozen(m));
  // window option: shorter windows keep the same hand-checked metrics
  const m2 = onePoleStepResponse({ kind: "lowpass", cutoffHz: fcv, sampleRateHz: fsd }, 256);
  assert.equal(m2.windowSamples, 256);
  assert.equal(m2.settlingSamples, m.settlingSamples);
  assert.equal(m2.riseTimeSamples, m.riseTimeSamples);
  // refusal matrix
  assert.throws(
    () => onePoleStepResponse({ kind: "highpass", cutoffHz: fcv, sampleRateHz: fsd }),
    R,
    "highpass has zero DC gain",
  );
  assert.throws(
    () => onePoleStepResponse({ kind: "bogus" as never, cutoffHz: fcv, sampleRateHz: fsd }),
    B,
  );
  assert.throws(() => onePoleStepResponse({ kind: "lowpass", cutoffHz: 0, sampleRateHz: fsd }), R);
  assert.throws(() => onePoleStepResponse({ kind: "lowpass", cutoffHz: fsd / 2, sampleRateHz: fsd }), R);
  assert.throws(() => onePoleStepResponse({ kind: "lowpass", cutoffHz: fcv }), B, "missing explicit rate");
  assert.throws(() => onePoleStepResponse({ kind: "lowpass", cutoffHz: fcv, sampleRateHz: Number.NaN }), B);
  assert.throws(() => onePoleStepResponse({ kind: "lowpass", cutoffHz: fcv, sampleRateHz: fsd }, 1), R);
  assert.throws(() => onePoleStepResponse({ kind: "lowpass", cutoffHz: fcv, sampleRateHz: fsd }, 4097), R);
  assert.throws(() => onePoleStepResponse({ kind: "lowpass", cutoffHz: fcv, sampleRateHz: fsd }, 10.5), B);
  assert.throws(() => onePoleStepResponse({ kind: "lowpass", cutoffHz: fcv, sampleRateHz: fsd }, Number.NaN), B);
  // rise refusal: very slow filter cannot reach 90% in a tiny window
  assert.throws(
    () => onePoleStepResponse({ kind: "lowpass", cutoffHz: 0.25, sampleRateHz: fsd }, 64),
    R,
    "slow filter never reaches 90%",
  );
  // settle refusal: 8 Hz reaches 90% by sample 6 (0.675^6 < 0.1) but is still~9.5% from final there
  assert.throws(
    () => onePoleStepResponse({ kind: "lowpass", cutoffHz: 8, sampleRateHz: fsd }, 7),
    R,
    "reaches 90% but does not settle within 2%",
  );
});

test("T23: asymSmoothStepResponse rises with attackAlpha and ignores release on an upward step", () => {
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  const fsd = 128;
  const rel = (a: number, b: number, tol = 1e-11) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
  const spec = { attackCutoffHz: 4, releaseCutoffHz: 12, sampleRateHz: fsd };
  const aA = 1 - Math.exp((-2 * Math.PI * 4) / fsd);
  const aR = 1 - Math.exp((-2 * Math.PI * 12) / fsd);
  const out = asymSmoothStepResponse(spec, 128);
  assert.equal(out.kind, "asymSmooth");
  assert.equal(out.attackCutoffHz, 4);
  assert.equal(out.releaseCutoffHz, 12);
  assert.equal(out.sampleRateHz, fsd);
  assert.ok(rel(out.attackAlpha, aA));
  assert.ok(rel(out.releaseAlpha, aR));
  assert.ok(Object.isFrozen(out));
  // hand trace y[k] = 1 - (1 - aA)^k; metrics match the independently built trace
  const hand = Array.from({ length: 128 }, (_, k) => 1 - Math.pow(1 - aA, k));
  const hm = stepResponseMetrics(hand, 1, fsd);
  assert.ok(rel(out.riseTimeSamples, hm.riseTimeSamples, 1e-9));
  assert.ok(rel(out.settlingSamples, hm.settlingSamples, 1e-9));
  assert.equal(out.peakSample, hm.peakSample);
  assert.ok(rel(out.peakValue, hm.peakValue));
  assert.equal(out.overshootFraction, 0);
  assert.ok(Math.abs(out.overshootFraction - hm.overshootFraction) < 1e-12);
  assert.equal(out.monotone, true);
  assert.ok(rel(out.riseTimeSeconds, out.riseTimeSamples / fsd));
  assert.ok(rel(out.settlingSeconds, out.settlingSamples / fsd));
  // release parameter does not touch an upward step
  const otherRelease = asymSmoothStepResponse(
    { attackCutoffHz: 4, releaseCutoffHz: 0.5, sampleRateHz: fsd },
    128,
  );
  assert.equal(otherRelease.riseTimeSamples, out.riseTimeSamples);
  assert.equal(otherRelease.settlingSamples, out.settlingSamples);
  assert.equal(otherRelease.peakSample, out.peakSample);
  assert.equal(otherRelease.peakValue, out.peakValue);
  // equal corners reduce to the one-pole lowpass step response
  const one = onePoleStepResponse({ kind: "lowpass", cutoffHz: 4, sampleRateHz: fsd }, 128);
  const eq = asymSmoothStepResponse({ attackCutoffHz: 4, releaseCutoffHz: 4, sampleRateHz: fsd }, 128);
  assert.ok(rel(eq.riseTimeSamples, one.riseTimeSamples, 1e-9));
  assert.ok(rel(eq.settlingSamples, one.settlingSamples, 1e-9));
  assert.ok(rel(eq.peakValue, one.peakValue));
  assert.equal(eq.monotone, one.monotone);
  // shorter window still settles here and repeats deterministically
  const shorter = asymSmoothStepResponse(spec, 32);
  assert.equal(shorter.settlingSamples <= 32 ? shorter.settlingSamples : -1, out.settlingSamples);
  assert.deepEqual(asymSmoothStepResponse(spec, 128), out);
  // refusals
  assert.throws(() => asymSmoothStepResponse({ attackCutoffHz: 4, releaseCutoffHz: 12 } as never), B);
  assert.throws(() => asymSmoothStepResponse({ attackCutoffHz: 4, releaseCutoffHz: 12, sampleRateHz: Number.NaN }), B);
  assert.throws(() => asymSmoothStepResponse(null as never), B);
  assert.throws(() => asymSmoothStepResponse(spec, 1), R);
  assert.throws(() => asymSmoothStepResponse(spec, FILTER_LIMITS.maxPoints + 1), R);
  assert.throws(() => asymSmoothStepResponse(spec, 10.5), B);
  assert.throws(() => asymSmoothStepResponse(spec, Number.NaN), B);
  // cutoffs are validated before any sample is drawn
  assert.throws(() => asymSmoothStepResponse({ attackCutoffHz: 0, releaseCutoffHz: 12, sampleRateHz: fsd }), R);
  assert.throws(() => asymSmoothStepResponse({ attackCutoffHz: 4, releaseCutoffHz: 64, sampleRateHz: fsd }), R);
  // unrisen and unsettled windows refuse
  assert.throws(
    () => asymSmoothStepResponse({ attackCutoffHz: 0.25, releaseCutoffHz: 12, sampleRateHz: fsd }, 64),
    R,
    "slow attack never reaches 90%",
  );
  assert.throws(
    () => asymSmoothStepResponse({ attackCutoffHz: 8, releaseCutoffHz: 12, sampleRateHz: fsd }, 7),
    R,
    "reaches 90% but does not settle within 2%",
  );
});

test("T24: slewLimitStepResponse is the exact linear ramp with closed-form metrics", () => {
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  const fsd = 128;
  const rel = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
  const cases = [
    { m: 1 / 128, win: 256 },
    { m: 0.125, win: 32 },
    { m: 0.25, win: 16 },
    { m: 1 / 32, win: 64 },
    { m: 1, win: 8 },
    { m: 2, win: 8 },
  ];
  for (const { m, win } of cases) {
    const out = slewLimitStepResponse({ maxRatePerSecond: m * fsd, sampleRateHz: fsd }, win);
    assert.equal(out.kind, "slewLimit");
    assert.equal(out.sampleRateHz, fsd);
    assert.ok(rel(out.maxStep, m, 1e-12));
    assert.ok(rel(out.maxRatePerSecond, m * fsd, 1e-12));
    assert.ok(Object.isFrozen(out));
    // closed forms for min(k*m, 1):
    const expectedRise = m >= 1 ? 0.8 : 0.8 / m;
    const expectedSettle = m >= 1 ? 1 : Math.ceil(0.98 / m);
    const expectedPeak = m >= 1 ? 1 : Math.ceil(1 / m);
    assert.ok(rel(out.riseTimeSamples, expectedRise, 1e-9), `rise m=${m}: ${out.riseTimeSamples} vs ${expectedRise}`);
    assert.equal(out.settlingSamples, expectedSettle, `settle m=${m}`);
    assert.equal(out.peakSample, expectedPeak, `peak m=${m}`);
    assert.ok(rel(out.peakValue, 1));
    assert.equal(out.overshootFraction, 0);
    assert.equal(out.monotone, true);
    assert.ok(rel(out.riseTimeSeconds, out.riseTimeSamples / fsd));
    assert.ok(rel(out.settlingSeconds, out.settlingSamples / fsd));
    // independent hand ramp trace agrees with the wrapper through the shared metrics
    const hand = Array.from({ length: win }, (_, k) => Math.min(k * m, 1));
    const hm = stepResponseMetrics(hand, 1, fsd);
    assert.ok(rel(out.riseTimeSamples, hm.riseTimeSamples));
    assert.equal(out.settlingSamples, hm.settlingSamples);
    assert.equal(out.peakSample, hm.peakSample);
    assert.deepEqual(slewLimitStepResponse({ maxRatePerSecond: m * fsd, sampleRateHz: fsd }, win), out);
  }
  // step smaller than maxStep finishes in one sample: y = [0, 1, 1, ...]
  const jump = slewLimitStepResponse({ maxRatePerSecond: 4 * fsd, sampleRateHz: fsd }, 8);
  assert.equal(jump.peakSample, 1);
  assert.equal(jump.settlingSamples, 1);
  assert.ok(rel(jump.riseTimeSamples, 0.8));
  // refusals
  assert.throws(() => slewLimitStepResponse({ maxRatePerSecond: 64 } as never), B);
  assert.throws(() => slewLimitStepResponse({ maxRatePerSecond: 64, sampleRateHz: Number.NaN }), B);
  assert.throws(() => slewLimitStepResponse(null as never), B);
  assert.throws(() => slewLimitStepResponse({ maxRatePerSecond: 0, sampleRateHz: fsd }), R);
  assert.throws(() => slewLimitStepResponse({ maxRatePerSecond: -1, sampleRateHz: fsd }), R);
  assert.throws(() => slewLimitStepResponse({ maxRatePerSecond: Number.NaN, sampleRateHz: fsd }), R);
  assert.throws(() => slewLimitStepResponse({ maxRatePerSecond: Number.POSITIVE_INFINITY, sampleRateHz: fsd }), R);
  assert.throws(() => slewLimitStepResponse({ maxRatePerSecond: 64, sampleRateHz: fsd }, 1), R);
  assert.throws(() => slewLimitStepResponse({ maxRatePerSecond: 64, sampleRateHz: fsd }, FILTER_LIMITS.maxPoints + 1), R);
  assert.throws(() => slewLimitStepResponse({ maxRatePerSecond: 64, sampleRateHz: fsd }, 10.5), B);
  // unrisen: 0.05 units/s at 128 Hz climbs only ~0.003 per sample, far from 90% in 64 samples
  assert.throws(() => slewLimitStepResponse({ maxRatePerSecond: 0.05, sampleRateHz: fsd }, 64), R);
  // unsettled: maxStep 0.115 reaches 90% inside 9 samples (at 8 -> 0.92) but the
  // remaining distance at the last sample is 0.08 > 0.02 (settling needs index 9)
  assert.throws(() => slewLimitStepResponse({ maxRatePerSecond: 0.115 * fsd, sampleRateHz: fsd }, 9), R);
});

test("T25: one-pole rise-time design helpers are closed-form inverses", () => {
  const R = throwsCode("RANGE");
  const fs = 128;
  const ln9 = Math.log(9);
  for (const fc of [0.5, 4, 12, 40]) {
    const rise = onePoleRiseTimeSeconds(fc, fs);
    assert.ok(Math.abs(rise - ln9 / (2 * Math.PI * fc)) <= 1e-15 * rise, `rise ${fc}`);
    assert.ok(Math.abs(rise * fc - ln9 / (2 * Math.PI)) <= 1e-15, `invariant ${fc}`);
    const back = onePoleCutoffForRiseTime(rise, fs);
    assert.ok(Math.abs(back - fc) <= 1e-12 * fc, `roundtrip ${fc}`);
    assert.equal(onePoleRiseTimeSeconds(fc, 256), rise, "rise in seconds is rate-independent");
  }
  // measured step rise approximates the analytic continuous rise within linear interpolation error
  const sp = onePoleStepResponse({ kind: "lowpass", cutoffHz: 4, sampleRateHz: fs }, 256);
  const analytic = onePoleRiseTimeSeconds(4, fs);
  assert.ok(Math.abs(sp.riseTimeSeconds - analytic) <= 0.05 / fs, "step rise close to analytic");
  // one-pole alpha at the design cutoff matches the continuous tau relation
  const alpha = onePoleAlpha(4, fs);
  assert.ok(Math.abs(-Math.log(1 - alpha) / (2 * Math.PI * 4) - 1 / fs) <= 1e-15);
  // refusals: rate, cutoff and rise validation
  assert.throws(() => onePoleRiseTimeSeconds(4, 0), R);
  assert.throws(() => onePoleRiseTimeSeconds(4, -1), R);
  assert.throws(() => onePoleRiseTimeSeconds(4, Number.NaN), R);
  assert.throws(() => onePoleRiseTimeSeconds(4, Number.POSITIVE_INFINITY), R);
  assert.throws(() => onePoleRiseTimeSeconds(4, undefined as never), R);
  assert.throws(() => onePoleRiseTimeSeconds(0, fs), R);
  assert.throws(() => onePoleRiseTimeSeconds(-1, fs), R);
  assert.throws(() => onePoleRiseTimeSeconds(Number.NaN, fs), R);
  assert.throws(() => onePoleRiseTimeSeconds(fs / 2, fs), R);
  assert.throws(() => onePoleRiseTimeSeconds(fs / 2 + 1e-9, fs), R);
  assert.throws(() => onePoleRiseTimeSeconds(1e-320, fs), R);
  assert.throws(() => onePoleCutoffForRiseTime(0.05, 0), R);
  assert.throws(() => onePoleCutoffForRiseTime(0.05, Number.NaN), R);
  assert.throws(() => onePoleCutoffForRiseTime(0, fs), R);
  assert.throws(() => onePoleCutoffForRiseTime(-0.05, fs), R);
  assert.throws(() => onePoleCutoffForRiseTime(Number.NaN, fs), R);
  assert.throws(() => onePoleCutoffForRiseTime(Number.POSITIVE_INFINITY, fs), R);
  // too-fast rise needs cutoff at/above Nyquist, too-slow rise underflows cutoff to 0
  assert.throws(() => onePoleCutoffForRiseTime(1e-4, fs), R);
  assert.throws(() => onePoleCutoffForRiseTime(1e300, fs), R);
  // admissible boundary: rise just above ln9/(pi*fs) gives cutoff just below Nyquist
  const edgeRise = ln9 / (Math.PI * fs) + 1e-9;
  const edgeFc = onePoleCutoffForRiseTime(edgeRise, fs);
  assert.ok(edgeFc > 0 && edgeFc < fs / 2);
  assert.throws(() => onePoleCutoffForRiseTime(ln9 / (Math.PI * fs) - 1e-9, fs), R);
});

test("T26: one-pole settling-time design helpers are closed-form inverses", () => {
  const R = throwsCode("RANGE");
  const fs = 128;
  const ln50 = Math.log(50);
  for (const fc of [0.5, 4, 12, 40]) {
    const t = onePoleSettlingTimeSeconds(fc, fs);
    assert.ok(Math.abs(t - ln50 / (2 * Math.PI * fc)) <= 1e-15 * t, `settle ${fc}`);
    assert.ok(Math.abs(t * fc - ln50 / (2 * Math.PI)) <= 1e-15, `invariant ${fc}`);
    const back = onePoleCutoffForSettlingTime(t, fs);
    assert.ok(Math.abs(back - fc) <= 1e-12 * fc, `roundtrip ${fc}`);
    assert.equal(onePoleSettlingTimeSeconds(fc, 256), t, "settling seconds are rate-independent");
    // measured settling sample is ceil of analytic time in samples for these non-boundary points
    const sp = onePoleStepResponse({ kind: "lowpass", cutoffHz: fc, sampleRateHz: fs }, 256);
    const analyticSamples = t * fs;
    assert.equal(sp.settlingSamples, Math.ceil(analyticSamples), `settle sample ${fc}`);
    assert.ok(sp.settlingSeconds >= t && sp.settlingSeconds < t + 1 / fs, "within one sample of analytic");
  }
  // rise vs settling closed forms: same tau, constants ln(9) and ln(50)
  assert.ok(
    Math.abs(onePoleSettlingTimeSeconds(4, fs) / onePoleRiseTimeSeconds(4, fs) - Math.log(50) / Math.log(9)) <=
      1e-14,
  );
  // refusals: rate, cutoff and settling validation
  assert.throws(() => onePoleSettlingTimeSeconds(4, 0), R);
  assert.throws(() => onePoleSettlingTimeSeconds(4, -1), R);
  assert.throws(() => onePoleSettlingTimeSeconds(4, Number.NaN), R);
  assert.throws(() => onePoleSettlingTimeSeconds(4, Number.POSITIVE_INFINITY), R);
  assert.throws(() => onePoleSettlingTimeSeconds(4, undefined as never), R);
  assert.throws(() => onePoleSettlingTimeSeconds(0, fs), R);
  assert.throws(() => onePoleSettlingTimeSeconds(-1, fs), R);
  assert.throws(() => onePoleSettlingTimeSeconds(Number.NaN, fs), R);
  assert.throws(() => onePoleSettlingTimeSeconds(fs / 2, fs), R);
  assert.throws(() => onePoleSettlingTimeSeconds(1e-320, fs), R);
  assert.throws(() => onePoleCutoffForSettlingTime(0.05, 0), R);
  assert.throws(() => onePoleCutoffForSettlingTime(0.05, Number.NaN), R);
  assert.throws(() => onePoleCutoffForSettlingTime(0, fs), R);
  assert.throws(() => onePoleCutoffForSettlingTime(-0.05, fs), R);
  assert.throws(() => onePoleCutoffForSettlingTime(Number.NaN, fs), R);
  assert.throws(() => onePoleCutoffForSettlingTime(Number.POSITIVE_INFINITY, fs), R);
  assert.throws(() => onePoleCutoffForSettlingTime(1e-4, fs), R);
  assert.throws(() => onePoleCutoffForSettlingTime(1e300, fs), R);
  // Nyquist edge for settling requires t > ln(50)/(pi*fs)
  const edge = ln50 / (Math.PI * fs);
  assert.ok(onePoleCutoffForSettlingTime(edge + 1e-9, fs) < fs / 2);
  assert.throws(() => onePoleCutoffForSettlingTime(edge - 1e-9, fs), R);
});

test("T27: onePoleTimeDesign bundles the closed-form time quantities and refuses like its helpers", () => {
  const R = throwsCode("RANGE");
  const fs = 128;
  const fc = 4;
  const d = onePoleTimeDesign(fc, fs);
  assert.ok(Object.isFrozen(d));
  assert.equal(d.cutoffHz, fc);
  assert.equal(d.sampleRateHz, fs);
  assert.equal(d.alpha, onePoleAlpha(fc, fs));
  assert.equal(d.riseTimeSeconds, onePoleRiseTimeSeconds(fc, fs));
  assert.equal(d.settlingTimeSeconds, onePoleSettlingTimeSeconds(fc, fs));
  assert.equal(d.nyquistHz, fs / 2);
  assert.equal(d.cutoffFractionOfNyquist, fc / (fs / 2));
  assert.ok(Math.abs(d.tauSeconds - 1 / (2 * Math.PI * fc)) <= 1e-15 * d.tauSeconds);
  // alpha -> tau identity: -1/(fs ln(1-alpha)) equals 1/(2*pi*fc)
  assert.ok(Math.abs(-1 / (fs * Math.log(1 - d.alpha)) - d.tauSeconds) <= 1e-12 * d.tauSeconds);
  assert.ok(Math.abs(d.riseTimeSeconds - d.tauSeconds * Math.log(9)) <= 1e-14 * d.riseTimeSeconds);
  assert.ok(Math.abs(d.settlingTimeSeconds - d.tauSeconds * Math.log(50)) <= 1e-14 * d.settlingTimeSeconds);
  assert.ok(d.cutoffFractionOfNyquist > 0 && d.cutoffFractionOfNyquist < 1);
  // deterministic and rate changes only touch rate-dependent fields
  assert.deepEqual(onePoleTimeDesign(fc, fs), d);
  const half = onePoleTimeDesign(fc, fs * 2);
  assert.equal(half.alpha, onePoleAlpha(fc, fs * 2));
  assert.equal(half.tauSeconds, d.tauSeconds);
  assert.equal(half.riseTimeSeconds, d.riseTimeSeconds);
  assert.equal(half.settlingTimeSeconds, d.settlingTimeSeconds);
  assert.equal(half.nyquistHz, fs);
  assert.equal(half.cutoffFractionOfNyquist, fc / fs);
  // boundary just below Nyquist stays in (0, 1)
  const edge = onePoleTimeDesign(fs / 2 - 1e-9, fs);
  assert.ok(edge.cutoffFractionOfNyquist < 1 && edge.cutoffFractionOfNyquist > 0.999999);
  // refusals propagate as RANGE
  assert.throws(() => onePoleTimeDesign(0, fs), R);
  assert.throws(() => onePoleTimeDesign(-1, fs), R);
  assert.throws(() => onePoleTimeDesign(Number.NaN, fs), R);
  assert.throws(() => onePoleTimeDesign(fs / 2, fs), R);
  assert.throws(() => onePoleTimeDesign(fs / 2 + 1e-9, fs), R);
  assert.throws(() => onePoleTimeDesign(1e-320, fs), R);
  assert.throws(() => onePoleTimeDesign(fc, 0), R);
  assert.throws(() => onePoleTimeDesign(fc, -1), R);
  assert.throws(() => onePoleTimeDesign(fc, Number.NaN), R);
  assert.throws(() => onePoleTimeDesign(fc, Number.POSITIVE_INFINITY), R);
  assert.throws(() => onePoleTimeDesign(fc, undefined as never), R);
});

test("T28: band-limit octave-span design helpers are closed-form inverses", () => {
  const R = throwsCode("RANGE");
  const fs = 128;
  const c = bandLimitCorners(8, 2, fs);
  assert.ok(Object.isFrozen(c));
  assert.equal(c.centerHz, 8);
  assert.equal(c.spanOctaves, 2);
  assert.equal(c.sampleRateHz, fs);
  assert.ok(Math.abs(c.lowCutoffHz - 4) <= 1e-12);
  assert.ok(Math.abs(c.highCutoffHz - 16) <= 1e-12);
  // geometric identities
  assert.ok(Math.abs(Math.sqrt(c.lowCutoffHz * c.highCutoffHz) - c.centerHz) <= 1e-12 * c.centerHz);
  assert.ok(Math.abs(c.lowCutoffHz / c.centerHz - c.centerHz / c.highCutoffHz) <= 1e-12);
  // inverse and round-trips
  const back = bandLimitSpanOctaves(c.lowCutoffHz, c.highCutoffHz, fs);
  assert.ok(Math.abs(back - c.spanOctaves) <= 1e-12 * c.spanOctaves);
  for (const [center, span] of [
    [4, 0.5],
    [8, 2],
    [20, 1.25],
    [30, 0.25],
  ] as const) {
    const cc = bandLimitCorners(center, span, fs);
    assert.ok(cc.lowCutoffHz < center && center < cc.highCutoffHz);
    const sBack = bandLimitSpanOctaves(cc.lowCutoffHz, cc.highCutoffHz, fs);
    assert.ok(Math.abs(sBack - span) <= 1e-12 * span);
    assert.ok(Math.abs(Math.sqrt(cc.lowCutoffHz * cc.highCutoffHz) - center) <= 1e-12 * center);
    const again = bandLimitCorners(center, Math.log2(cc.highCutoffHz / cc.lowCutoffHz), fs);
    assert.ok(Math.abs(again.lowCutoffHz - cc.lowCutoffHz) <= 1e-12 * cc.lowCutoffHz);
  }
  // span value is rate-independent; rate doubling only allows a wider range
  const wide = bandLimitCorners(8, 2, fs * 2);
  assert.ok(Math.abs(wide.lowCutoffHz - c.lowCutoffHz) <= 1e-12);
  assert.ok(Math.abs(wide.highCutoffHz - c.highCutoffHz) <= 1e-12);
  assert.equal(bandLimitSpanOctaves(4, 16, fs * 2), bandLimitSpanOctaves(4, 16, fs));
  // corners record is directly a valid BandLimitSpec
  const out = bandLimitSamples([0, 1, 1, 0], c);
  assert.equal(out.length, 4);
  assert.ok(out.every((v) => Number.isFinite(v)));
  // refusals: corners/span helpers
  assert.throws(() => bandLimitCorners(0, 2, fs), R);
  assert.throws(() => bandLimitCorners(-1, 2, fs), R);
  assert.throws(() => bandLimitCorners(Number.NaN, 2, fs), R);
  assert.throws(() => bandLimitCorners(8, 0, fs), R);
  assert.throws(() => bandLimitCorners(8, -1, fs), R);
  assert.throws(() => bandLimitCorners(8, Number.NaN, fs), R);
  assert.throws(() => bandLimitCorners(8, Number.POSITIVE_INFINITY, fs), R);
  assert.throws(() => bandLimitCorners(8, 2, 0), R);
  assert.throws(() => bandLimitCorners(8, 2, -1), R);
  assert.throws(() => bandLimitCorners(8, 2, Number.NaN), R);
  assert.throws(() => bandLimitCorners(8, 2, undefined as never), R);
  assert.throws(() => bandLimitCorners(60, 2, fs), R); // high corner 120 Hz >= Nyquist 64
  assert.throws(() => bandLimitCorners(1e-320, 2, fs), R); // low corner underflows / alpha 0
  assert.throws(() => bandLimitCorners(8, 1e6, fs), R); // unrepresentable corners
  assert.throws(() => bandLimitSpanOctaves(0, 16, fs), R);
  assert.throws(() => bandLimitSpanOctaves(-4, 16, fs), R);
  assert.throws(() => bandLimitSpanOctaves(Number.NaN, 16, fs), R);
  assert.throws(() => bandLimitSpanOctaves(4, 0, fs), R);
  assert.throws(() => bandLimitSpanOctaves(4, -16, fs), R);
  assert.throws(() => bandLimitSpanOctaves(4, Number.NaN, fs), R);
  assert.throws(() => bandLimitSpanOctaves(4, 64, fs), R); // high at Nyquist
  assert.throws(() => bandLimitSpanOctaves(4, 16, 0), R);
  assert.throws(() => bandLimitSpanOctaves(4, 16, -1), R);
  assert.throws(() => bandLimitSpanOctaves(4, 16, Number.NaN), R);
  assert.throws(() => bandLimitSpanOctaves(4, 16, undefined as never), R);
  assert.throws(() => bandLimitSpanOctaves(16, 4, fs), R); // reversed corners
  assert.throws(() => bandLimitSpanOctaves(4, 4, fs), R); // equal corners
  assert.throws(() => bandLimitSpanOctaves(1e-320, 16, fs), R); // low alpha underflow
});

test("T29: asymSmoothRiseDesign maps analytic 10-90% times to a usable asymmetric spec", () => {
  const R = throwsCode("RANGE");
  const fs = 128;
  const attackSec = 0.02;
  const releaseSec = 0.2;
  const d = asymSmoothRiseDesign(attackSec, releaseSec, fs);
  assert.ok(Object.isFrozen(d));
  assert.equal(d.sampleRateHz, fs);
  assert.equal(d.attackRiseSeconds, attackSec);
  assert.equal(d.releaseRiseSeconds, releaseSec);
  // closed forms: fc = ln(9)/(2*pi*seconds), alpha = 1 - exp(-2*pi*fc/fs)
  const aFcHand = Math.log(9) / (2 * Math.PI * attackSec);
  const rFcHand = Math.log(9) / (2 * Math.PI * releaseSec);
  assert.ok(Math.abs(d.attackCutoffHz - aFcHand) <= 1e-14 * aFcHand);
  assert.ok(Math.abs(d.releaseCutoffHz - rFcHand) <= 1e-14 * rFcHand);
  assert.equal(d.attackAlpha, onePoleAlpha(d.attackCutoffHz, fs));
  assert.equal(d.releaseAlpha, onePoleAlpha(d.releaseCutoffHz, fs));
  assert.ok(Math.abs(d.attackAlpha - (1 - Math.exp(-2 * Math.PI * d.attackCutoffHz / fs))) <= 1e-15);
  // exact round-trip back to the requested rise/fall times
  assert.ok(Math.abs(onePoleRiseTimeSeconds(d.attackCutoffHz, fs) - attackSec) <= 1e-12 * attackSec);
  assert.ok(Math.abs(onePoleRiseTimeSeconds(d.releaseCutoffHz, fs) - releaseSec) <= 1e-12 * releaseSec);
  assert.ok(Math.abs(onePoleCutoffForRiseTime(d.attackRiseSeconds, fs) - d.attackCutoffHz) <= 1e-12 * d.attackCutoffHz);
  // equal targets collapse to the one-pole lowpass cutoffs (no ordering imposed)
  const same = asymSmoothRiseDesign(0.05, 0.05, fs);
  assert.equal(same.attackCutoffHz, same.releaseCutoffHz);
  assert.equal(same.attackAlpha, same.releaseAlpha);
  const swapped = asymSmoothRiseDesign(releaseSec, attackSec, fs);
  assert.equal(swapped.attackCutoffHz, d.releaseCutoffHz);
  assert.equal(swapped.releaseCutoffHz, d.attackCutoffHz);
  // record is directly accepted as an AsymSmoothSpec / step spec
  const out = asymSmoothSamples([0, 1, 1, 0, 0], d);
  assert.ok(out.every((v) => Number.isFinite(v)));
  const step = asymSmoothStepResponse(d, 512);
  // measured linear-interpolated rise approximates the analytic target within interpolation error
  assert.ok(Math.abs(step.riseTimeSeconds - attackSec) <= 0.05 / fs);
  // refusals propagate as RANGE
  assert.throws(() => asymSmoothRiseDesign(0, releaseSec, fs), R);
  assert.throws(() => asymSmoothRiseDesign(-0.02, releaseSec, fs), R);
  assert.throws(() => asymSmoothRiseDesign(Number.NaN, releaseSec, fs), R);
  assert.throws(() => asymSmoothRiseDesign(attackSec, 0, fs), R);
  assert.throws(() => asymSmoothRiseDesign(attackSec, -0.2, fs), R);
  assert.throws(() => asymSmoothRiseDesign(attackSec, Number.NaN, fs), R);
  assert.throws(() => asymSmoothRiseDesign(attackSec, releaseSec, 0), R);
  assert.throws(() => asymSmoothRiseDesign(attackSec, releaseSec, -1), R);
  assert.throws(() => asymSmoothRiseDesign(attackSec, releaseSec, Number.NaN), R);
  assert.throws(() => asymSmoothRiseDesign(attackSec, releaseSec, undefined as never), R);
  assert.throws(() => asymSmoothRiseDesign(1e-4, releaseSec, fs), R); // needs cutoff >= Nyquist
  assert.throws(() => asymSmoothRiseDesign(attackSec, 1e300, fs), R); // cutoff underflows to 0
});


test("T30: slewLimitRiseTimeSeconds and slewLimitRateForRiseTime are closed-form inverses", () => {
  const R = throwsCode("RANGE");
  // analytic 10-90% span of a linear ramp is 0.8 units: rate 16/s -> 0.05 s
  assert.ok(Math.abs(slewLimitRiseTimeSeconds(16) - 0.05) < 1e-15);
  assert.ok(Math.abs(slewLimitRiseTimeSeconds(64) - 0.0125) < 1e-15);
  assert.ok(Math.abs(slewLimitRiseTimeSeconds(1e-3) - 800) < 1e-12);
  // design at 0.05 s / 128 Hz -> rate 16/s, maxStep 0.125, frozen record usable as spec
  const d = slewLimitRateForRiseTime(0.05, 128);
  assert.ok(Object.isFrozen(d));
  assert.ok(Math.abs(d.maxRatePerSecond - 16) < 1e-12);
  assert.equal(d.sampleRateHz, 128);
  assert.ok(Math.abs(d.riseTimeSeconds - 0.05) < 1e-15);
  assert.ok(Math.abs(d.maxStep - 0.125) < 1e-15);
  assert.ok(Math.abs(slewLimitRiseTimeSeconds(d.maxRatePerSecond) - d.riseTimeSeconds) < 1e-15);
  // direct use as a SlewLimitSpec on the shipped runner and step response
  const ramp = slewLimitSamples([0, 1, 1, 1], d);
  assert.ok(Array.isArray(ramp) || typeof ramp === "object");
  assert.equal(ramp[0], 0);
  assert.equal(ramp[1], 0.125);
  assert.equal(ramp[2], 0.25);
  assert.equal(ramp[3], 0.375);
  const step = slewLimitStepResponse(d, 64);
  assert.equal(step.maxStep, 0.125);
  // linear interpolation between ramp samples gives the exact analytic 0.8/rate
  assert.ok(Math.abs(step.riseTimeSeconds - 0.05) < 1e-12, `measured rise ${step.riseTimeSeconds}`);
  assert.ok(Math.abs(step.riseTimeSamples - 6.4) < 1e-12);
  // rate-independent values: same target/rate gives same rate and rise, maxStep scales with 1/fs
  const d2 = slewLimitRateForRiseTime(0.05, 256);
  assert.equal(d2.maxRatePerSecond, d.maxRatePerSecond);
  assert.equal(d2.riseTimeSeconds, d.riseTimeSeconds);
  assert.ok(Math.abs(d2.maxStep - 0.0625) < 1e-15);
  // inverse round-trips across targets
  for (const target of [0.001, 0.02, 0.25, 1.5, 10]) {
    const rate = 0.8 / target;
    assert.ok(Math.abs(slewLimitRiseTimeSeconds(rate) - target) < 1e-12 * target + 1e-15);
    const dd = slewLimitRateForRiseTime(target, 128);
    assert.ok(Math.abs(dd.maxRatePerSecond - rate) < 1e-12 * rate + 1e-15);
  }
  // refusal matrix: all RANGE
  for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 1e-320]) {
    assert.throws(() => slewLimitRiseTimeSeconds(bad), R, `rate ${bad}`);
  }
  for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => slewLimitRateForRiseTime(bad, 128), R, `rise ${bad}`);
    assert.throws(() => slewLimitRateForRiseTime(0.05, bad), R, `rate ${bad}`);
  }
  // rise too fast -> rate overflows / non-finite; rise too tiny -> rate overflow
  assert.throws(() => slewLimitRateForRiseTime(1e-320, 128), R);
  assert.throws(() => slewLimitRateForRiseTime(1e-309, 1e308), R); // maxStep underflows to 0? or representable
  // rise so large that rate underflows to 0
  assert.throws(() => slewLimitRateForRiseTime(1e309, 128), R);
  // tiny rate over high sample rate making maxStep underflow to 0
  assert.throws(() => slewLimitRateForRiseTime(1e100, 1e300), R);
});

test("T31: asymSmoothFallResponse exercises releaseAlpha on a downward step", () => {
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  const fs = 128;
  const attackCutoffHz = 20;
  const releaseCutoffHz = 4;
  const spec = { attackCutoffHz, releaseCutoffHz, sampleRateHz: fs };
  const f = asymSmoothFallResponse(spec, 512);
  assert.ok(Object.isFrozen(f));
  assert.equal(f.kind, "asymSmoothFall");
  assert.equal(f.finalValue, 0);
  assert.equal(f.attackCutoffHz, attackCutoffHz);
  assert.equal(f.releaseCutoffHz, releaseCutoffHz);
  assert.equal(f.sampleRateHz, fs);
  const handReleaseAlpha = 1 - Math.exp((-2 * Math.PI * releaseCutoffHz) / fs);
  const handAttackAlpha = 1 - Math.exp((-2 * Math.PI * attackCutoffHz) / fs);
  assert.ok(Math.abs(f.releaseAlpha - handReleaseAlpha) < 1e-15);
  assert.ok(Math.abs(f.attackAlpha - handAttackAlpha) < 1e-15);
  // independent analytic fall: time constant of one-pole recursion -> 90-10% span ln(9)/(2*pi*fc)
  const analyticFall = Math.log(9) / (2 * Math.PI * releaseCutoffHz);
  assert.ok(Math.abs(f.fallTimeSeconds - analyticFall) < 0.002, `fall ${f.fallTimeSeconds} vs ${analyticFall}`);
  assert.ok(Math.abs(f.fallTimeSamples - analyticFall * fs) < 0.25);
  // exact discrete relation: alpha_release <=> onePoleAlpha(releaseCutoffHz)
  assert.ok(Math.abs(f.releaseAlpha - (1 - Math.exp((-2 * Math.PI * releaseCutoffHz) / fs))) < 1e-15);
  // settling band around zero matches |y| <= 0.02: k = ceil(ln(50)/(-ln(1-alpha)))
  const handSettle = Math.ceil(Math.log(50) / -Math.log(1 - f.releaseAlpha));
  assert.equal(f.settlingSamples, handSettle);
  assert.ok(Math.abs(f.settlingTimeSeconds - handSettle / fs) < 1e-15);
  assert.equal(f.monotone, true);
  // release controls it: swapping attack and release swaps the fall time
  const swapped = asymSmoothFallResponse({ ...spec, attackCutoffHz: releaseCutoffHz, releaseCutoffHz: attackCutoffHz }, 512);
  assert.ok(Math.abs(swapped.fallTimeSeconds - Math.log(9) / (2 * Math.PI * attackCutoffHz)) < 0.002);
  // equal corners collapse to one-pole shape; upward step uses attack instead
  const up = asymSmoothStepResponse(spec, 512);
  assert.ok(Math.abs(up.riseTimeSeconds - analyticFall) > 0.001 * 1);
  assert.ok(Math.abs(up.riseTimeSeconds - Math.log(9) / (2 * Math.PI * attackCutoffHz)) < 0.002);
  // validations / refusals mirror asymSmoothStepResponse
  assert.throws(() => asymSmoothFallResponse(null as never), B);
  assert.throws(() => asymSmoothFallResponse({ attackCutoffHz, releaseCutoffHz } as never), B);
  assert.throws(() => asymSmoothFallResponse({ ...spec, sampleRateHz: Number.NaN } as never), B);
  assert.throws(() => asymSmoothFallResponse(spec, 12.5), B);
  assert.throws(() => asymSmoothFallResponse(spec, 1), R);
  assert.throws(() => asymSmoothFallResponse(spec, 4097), R);
  assert.throws(() => asymSmoothFallResponse({ ...spec, releaseCutoffHz: 0 }, 512), R);
  assert.throws(() => asymSmoothFallResponse({ ...spec, releaseCutoffHz: 64 }, 512), R);
  assert.throws(() => asymSmoothFallResponse({ ...spec, attackCutoffHz: 0 }, 512), R);
  // window too short to reach fall 90% / settle -> RANGE
  assert.throws(() => asymSmoothFallResponse(spec, 2), R);
});

test("T32: asymSmoothTimeDesign bundles rise/fall design and analytic time constants", () => {
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  const fs = 128;
  const d = asymSmoothTimeDesign(0.02, 0.2, fs, 512);
  assert.ok(Object.isFrozen(d));
  assert.ok(Object.isFrozen(d.upwardStep));
  assert.ok(Object.isFrozen(d.downwardStep));
  assert.equal(d.kind, "asymSmoothTimeDesign");
  assert.equal(d.attackRiseSeconds, 0.02);
  assert.equal(d.releaseRiseSeconds, 0.2);
  assert.equal(d.sampleRateHz, fs);
  assert.equal(d.nyquistHz, 64);
  // hand cutoffs from fc = ln(9)/(2*pi*seconds)
  const handAttackFc = Math.log(9) / (2 * Math.PI * 0.02);
  const handReleaseFc = Math.log(9) / (2 * Math.PI * 0.2);
  assert.ok(Math.abs(d.attackCutoffHz - handAttackFc) < 1e-12);
  assert.ok(Math.abs(d.releaseCutoffHz - handReleaseFc) < 1e-12);
  assert.ok(Math.abs(d.attackAlpha - (1 - Math.exp((-2 * Math.PI * handAttackFc) / fs))) < 1e-15);
  assert.ok(Math.abs(d.releaseAlpha - (1 - Math.exp((-2 * Math.PI * handReleaseFc) / fs))) < 1e-15);
  // analytic time constants and Nyquist fractions
  assert.ok(Math.abs(d.tauAttackSeconds - 1 / (2 * Math.PI * d.attackCutoffHz)) < 1e-15);
  assert.ok(Math.abs(d.tauReleaseSeconds - 1 / (2 * Math.PI * d.releaseCutoffHz)) < 1e-15);
  assert.ok(Math.abs(d.tauAttackSeconds - d.attackRiseSeconds / Math.log(9)) < 1e-15);
  assert.ok(Math.abs(d.tauReleaseSeconds - d.releaseRiseSeconds / Math.log(9)) < 1e-15);
  assert.ok(Math.abs(d.attackCutoffFractionOfNyquist - d.attackCutoffHz / 64) < 1e-15);
  assert.ok(Math.abs(d.releaseCutoffFractionOfNyquist - d.releaseCutoffHz / 64) < 1e-15);
  assert.ok(d.attackCutoffFractionOfNyquist > d.releaseCutoffFractionOfNyquist);
  // nested step records come from the shipped helpers with the designed corners
  const up = asymSmoothStepResponse(
    { attackCutoffHz: d.attackCutoffHz, releaseCutoffHz: d.releaseCutoffHz, sampleRateHz: fs },
    512
  );
  const down = asymSmoothFallResponse(
    { attackCutoffHz: d.attackCutoffHz, releaseCutoffHz: d.releaseCutoffHz, sampleRateHz: fs },
    512
  );
  assert.equal(d.upwardStep.riseTimeSeconds, up.riseTimeSeconds);
  assert.equal(d.upwardStep.settlingSamples, up.settlingSamples);
  assert.equal(d.downwardStep.fallTimeSeconds, down.fallTimeSeconds);
  assert.equal(d.downwardStep.settlingSamples, down.settlingSamples);
  assert.equal(d.downwardStep.finalValue, 0);
  // measured rise approximates attack target, measured fall approximates release target
  assert.ok(Math.abs(d.upwardStep.riseTimeSeconds - 0.02) < 0.002);
  assert.ok(Math.abs(d.downwardStep.fallTimeSeconds - 0.2) < 0.002);
  // equal targets collapse to matching constants
  const eq = asymSmoothTimeDesign(0.05, 0.05, fs, 512);
  assert.equal(eq.attackCutoffHz, eq.releaseCutoffHz);
  assert.equal(eq.attackAlpha, eq.releaseAlpha);
  assert.equal(eq.tauAttackSeconds, eq.tauReleaseSeconds);
  assert.equal(eq.attackCutoffFractionOfNyquist, eq.releaseCutoffFractionOfNyquist);
  // deterministic
  assert.deepEqual(asymSmoothTimeDesign(0.02, 0.2, fs, 512), d);
  // refusal matrix: propagated from rise design and step helpers
  assert.throws(() => asymSmoothTimeDesign(0, 0.2, fs, 512), R);
  assert.throws(() => asymSmoothTimeDesign(0.02, -1, fs, 512), R);
  assert.throws(() => asymSmoothTimeDesign(Number.NaN, 0.2, fs, 512), R);
  assert.throws(() => asymSmoothTimeDesign(0.02, 0.2, 0, 512), R);
  assert.throws(() => asymSmoothTimeDesign(0.02, 0.2, fs, 12.5), B);
  assert.throws(() => asymSmoothTimeDesign(0.02, 0.2, fs, 1), R);
  assert.throws(() => asymSmoothTimeDesign(0.02, 0.2, fs, 4097), R);
  assert.throws(() => asymSmoothTimeDesign(1e-4, 0.2, fs, 512), R); // cutoff at/above Nyquist
  assert.throws(() => asymSmoothTimeDesign(0.02, 0.2, fs, 2), R); // window too short
});

test("T33: bandLimitTimeDesign summarises both corners and the octave span", () => {
  const R = throwsCode("RANGE");
  const d = bandLimitTimeDesign(4, 16, 128);
  assert.ok(Object.isFrozen(d));
  assert.ok(Object.isFrozen(d.lowCorner));
  assert.ok(Object.isFrozen(d.highCorner));
  assert.equal(d.kind, "bandLimitTimeDesign");
  assert.equal(d.lowCutoffHz, 4);
  assert.equal(d.highCutoffHz, 16);
  assert.equal(d.sampleRateHz, 128);
  // span from the shipped helper, and the hand oracle log2(16/4) = 2
  assert.equal(d.spanOctaves, bandLimitSpanOctaves(4, 16, 128));
  assert.equal(d.spanOctaves, 2);
  assert.equal(d.spanOctaves, Math.log2(16 / 4));
  // nested corners equal the shipped one-pole time designs exactly
  assert.deepEqual(d.lowCorner, onePoleTimeDesign(4, 128));
  assert.deepEqual(d.highCorner, onePoleTimeDesign(16, 128));
  assert.equal(d.lowCorner.cutoffHz, 4);
  assert.equal(d.highCorner.cutoffHz, 16);
  assert.equal(d.lowCorner.alpha, onePoleAlpha(4, 128));
  assert.equal(d.lowCorner.tauSeconds, 1 / (2 * Math.PI * 4));
  assert.equal(d.lowCorner.riseTimeSeconds, Math.log(9) / (2 * Math.PI * 4));
  assert.equal(d.lowCorner.settlingTimeSeconds, Math.log(50) / (2 * Math.PI * 4));
  assert.equal(d.lowCorner.cutoffFractionOfNyquist, 4 / 64);
  assert.equal(d.highCorner.cutoffFractionOfNyquist, 16 / 64);
  assert.equal(d.highCorner.nyquistHz, 64);
  // the low corner is slower: larger tau, rise and settling
  assert.ok(d.lowCorner.tauSeconds > d.highCorner.tauSeconds);
  assert.ok(d.lowCorner.riseTimeSeconds > d.highCorner.riseTimeSeconds);
  assert.ok(d.lowCorner.settlingTimeSeconds > d.highCorner.settlingTimeSeconds);
  // deterministic
  assert.deepEqual(bandLimitTimeDesign(4, 16, 128), d);
  // refusal matrix: order, bounds, rate (RANGE family)
  assert.throws(() => bandLimitTimeDesign(16, 4, 128), R);
  assert.throws(() => bandLimitTimeDesign(4, 4, 128), R);
  assert.throws(() => bandLimitTimeDesign(0, 16, 128), R);
  assert.throws(() => bandLimitTimeDesign(-4, 16, 128), R);
  assert.throws(() => bandLimitTimeDesign(4, Number.NaN, 128), R);
  assert.throws(() => bandLimitTimeDesign(4, 64, 128), R); // high corner at Nyquist
  assert.throws(() => bandLimitTimeDesign(64, 100, 128), R); // low corner at Nyquist
  assert.throws(() => bandLimitTimeDesign(4, 16, 0), R);
  assert.throws(() => bandLimitTimeDesign(4, 16, -128), R);
  assert.throws(() => bandLimitTimeDesign(4, 16, Number.NaN), R);
  // non-object-ish inputs still refuse through the shipped validators
  assert.throws(() => bandLimitTimeDesign(undefined as never, 16, 128), R);
  assert.throws(() => bandLimitTimeDesign(4, 16, undefined as never), R);
});

test("T34: bandLimitResponseSummary reports shipped anchor gains and centre response", () => {
  const R = throwsCode("RANGE");
  const d = bandLimitResponseSummary(2, 24, 128);
  assert.ok(Object.isFrozen(d));
  assert.equal(d.kind, "bandLimitResponseSummary");
  assert.equal(d.lowCutoffHz, 2);
  assert.equal(d.highCutoffHz, 24);
  assert.equal(d.sampleRateHz, 128);
  // span and geometric centre: shipped helper + hand oracle
  assert.equal(d.spanOctaves, bandLimitSpanOctaves(2, 24, 128));
  assert.equal(d.spanOctaves, Math.log2(24 / 2));
  assert.equal(d.centerHz, Math.sqrt(2 * 24));
  // DC gain is exactly 0 (the highpass kills DC); gains are shipped values
  assert.equal(d.dcGain, 0);
  assert.equal(d.centerGain, bandLimitGain(Math.sqrt(48), { lowCutoffHz: 2, highCutoffHz: 24, sampleRateHz: 128 }));
  assert.equal(d.nyquistGain, bandLimitGain(64, { lowCutoffHz: 2, highCutoffHz: 24, sampleRateHz: 128 }));
  assert.ok(Number.isFinite(d.nyquistGain) && d.nyquistGain > 0 && d.nyquistGain < 1, `nyquistGain ${d.nyquistGain}`);
  // centre triple equals the shipped bandLimitResponse exactly, and the gain
  // helpers agree within 1e-12 (established contract, not bit-identical)
  const centre = bandLimitResponse(Math.sqrt(48), { lowCutoffHz: 2, highCutoffHz: 24, sampleRateHz: 128 });
  assert.equal(d.centerMagnitude, centre.magnitude);
  assert.equal(d.centerPhaseRad, centre.phaseRad);
  assert.equal(d.centerGroupDelaySamples, centre.groupDelaySamples);
  assert.equal(d.centerGroupDelaySeconds, centre.groupDelaySeconds);
  assert.ok(Math.abs(d.centerGain - d.centerMagnitude) < 1e-12, `gain ${d.centerGain} vs magnitude ${d.centerMagnitude}`);
  assert.equal(d.centerGroupDelaySeconds, d.centerGroupDelaySamples / 128);
  assert.ok(d.centerPhaseRad > -Math.PI && d.centerPhaseRad <= Math.PI);
  // deterministic
  assert.deepEqual(bandLimitResponseSummary(2, 24, 128), d);
  // refusal matrix through bandLimitSpanOctaves (RANGE family)
  assert.throws(() => bandLimitResponseSummary(24, 2, 128), R);
  assert.throws(() => bandLimitResponseSummary(2, 2, 128), R);
  assert.throws(() => bandLimitResponseSummary(0, 24, 128), R);
  assert.throws(() => bandLimitResponseSummary(2, 64, 128), R);
  assert.throws(() => bandLimitResponseSummary(2, 24, 0), R);
  assert.throws(() => bandLimitResponseSummary(2, 24, Number.NaN), R);
  assert.throws(() => bandLimitResponseSummary(Number.NaN, 24, 128), R);
  // a different corner pair summarises to its own shipped anchors
  const wide = bandLimitResponseSummary(1, 32, 128);
  assert.equal(wide.spanOctaves, 5);
  assert.equal(wide.centerHz, Math.sqrt(32));
  assert.equal(wide.dcGain, 0);
  assert.notEqual(wide.centerGain, d.centerGain);
});

test("T35: extreme step responses for one-pole, asym and slew stages", () => {
  const R = throwsCode("RANGE");
  const fsx = 128;
  // one-pole at the Nyquist edge: fast, exact DC, monotone
  const fast = onePoleStepResponse({ kind: "lowpass", cutoffHz: 63.999, sampleRateHz: fsx }, 512);
  assert.ok(
    [fast.finalValue, fast.riseTimeSamples, fast.riseTimeSeconds, fast.settlingSamples].every(Number.isFinite),
    `fast one-pole ${JSON.stringify(fast)}`,
  );
  assert.equal(fast.finalValue, 1);
  assert.ok(fast.riseTimeSamples > 0 && fast.riseTimeSamples < 2, `rise ${fast.riseTimeSamples}`);
  assert.ok(fast.settlingSamples >= 1 && fast.settlingSamples <= 5, `settle ${fast.settlingSamples}`);
  assert.equal(fast.monotone, true);
  // a 1e-4 Hz corner cannot reach 10% of finalValue inside 512 samples
  assert.throws(() => onePoleStepResponse({ kind: "lowpass", cutoffHz: 1e-4, sampleRateHz: fsx }, 512), R);
  // asym smoothing: the upward step follows the attack corner only
  const asymFast = asymSmoothStepResponse({ attackCutoffHz: 63.999, releaseCutoffHz: 1e-4, sampleRateHz: fsx }, 512);
  assert.ok(Number.isFinite(asymFast.riseTimeSamples) && asymFast.riseTimeSamples < 2, `asym rise ${asymFast.riseTimeSamples}`);
  assert.ok(asymFast.settlingSamples >= 1 && asymFast.settlingSamples <= 5, `asym settle ${asymFast.settlingSamples}`);
  assert.equal(asymFast.finalValue, 1);
  assert.throws(() => asymSmoothStepResponse({ attackCutoffHz: 1e-4, releaseCutoffHz: 63.999, sampleRateHz: fsx }, 512), R);
  // slew limiter at 1e9 per second: one-sample ramp, exact 0.8-sample rise
  const slewFast = slewLimitStepResponse({ maxRatePerSecond: 1e9, sampleRateHz: fsx }, 512);
  assert.ok(Math.abs(slewFast.riseTimeSamples - 0.8) < 1e-12, `slew rise ${slewFast.riseTimeSamples}`);
  assert.equal(slewFast.riseTimeSeconds, slewFast.riseTimeSamples / fsx);
  assert.equal(slewFast.settlingSamples, 1);
  assert.equal(slewFast.peakSample, 1);
  assert.equal(slewFast.peakValue, 1);
  assert.equal(slewFast.overshootFraction, 0);
  assert.equal(slewFast.monotone, true);
  assert.equal(slewFast.finalValue, 1);
  // a 1e-6 per second slew cannot reach 10% inside the window
  assert.throws(() => slewLimitStepResponse({ maxRatePerSecond: 1e-6, sampleRateHz: fsx }, 512), R);
  // deterministic at the extremes
  assert.deepEqual(
    slewLimitStepResponse({ maxRatePerSecond: 1e9, sampleRateHz: fsx }, 512),
    slewFast,
  );
  // window refusals still hold
  assert.throws(() => slewLimitStepResponse({ maxRatePerSecond: 1e9, sampleRateHz: fsx }, 1), R);
  assert.throws(() => onePoleStepResponse({ kind: "lowpass", cutoffHz: 63.999, sampleRateHz: fsx }, 1), R);
});

test("T36: control filters on the minimal 2-point grid stay finite and keep the wire", () => {
  const sig = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / 128, steps: 1 });
  assert.equal(sig.control.length, 2);
  const expectWire = (r: ControlSignalV1, suffix: string): void => {
    assert.equal(r.control.length, 2, `${suffix}: point count`);
    assert.ok(Object.isFrozen(r), `${suffix}: record frozen`);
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
  // one-pole family: record and points frozen, array not (batch contract)
  const fp = filterControl(sig, { kind: "lowpass", cutoffHz: 4 });
  expectWire(fp, "onePole:lowpass@4Hz");
  assert.ok(Object.isFrozen(fp.control[0]), "one-pole point frozen");
  assert.ok(!Object.isFrozen(fp.control), "one-pole array not frozen");
  const fpEdge = filterControl(sig, { kind: "lowpass", cutoffHz: 63.999 });
  expectWire(fpEdge, "onePole:lowpass@63.999Hz");
  // band-limit family: same freeze contract, both corners at the edges
  const bl = bandLimitControl(sig, { lowCutoffHz: 1e-4, highCutoffHz: 63.999, sampleRateHz: 128 });
  expectWire(bl, "bandLimit:0.0001..63.999Hz");
  assert.ok(Object.isFrozen(bl.control[0]), "bandLimit point frozen");
  // asym family: record and points frozen, array not; extreme corners finite
  const asym = asymSmoothControl(sig, { attackCutoffHz: 63.999, releaseCutoffHz: 1e-4, sampleRateHz: 128 });
  expectWire(asym, "asymSmooth:63.999/0.0001Hz");
  assert.ok(Object.isFrozen(asym.control[0]), "asym point frozen");
  assert.ok(!Object.isFrozen(asym.control), "asym array not frozen");
  // slew family: extreme rates stay finite on two points
  const slewTiny = slewLimitControl(sig, { maxRatePerSecond: 1e-6, sampleRateHz: 128 });
  expectWire(slewTiny, "slewLimit:0.000001/s");
  assert.ok(Object.isFrozen(slewTiny.control[0]), "slew point frozen");
  const slewHuge = slewLimitControl(sig, { maxRatePerSecond: 1e9, sampleRateHz: 128 });
  expectWire(slewHuge, "slewLimit:1000000000/s");
  // the huge-rate slew passes the second sample through, the tiny one barely moves
  assert.equal(slewHuge.control[1]!.x, sig.control[1]!.x, "huge slew passes through");
  assert.ok(Math.abs(slewTiny.control[1]!.x) <= 1e-6 / 128 + 1e-15, `tiny slew step ${slewTiny.control[1]!.x}`);
  // deterministic at the edge
  assert.deepEqual(filterControl(sig, { kind: "lowpass", cutoffHz: 4 }), fp);
  assert.deepEqual(asymSmoothControl(sig, { attackCutoffHz: 63.999, releaseCutoffHz: 1e-4, sampleRateHz: 128 }), asym);
  // stage refusals still fire on the minimal grid
  assert.throws(() => filterControl(sig, { kind: "lowpass", cutoffHz: 64 }), throwsCode("RANGE"));
  assert.throws(() => slewLimitControl(sig, { maxRatePerSecond: -1, sampleRateHz: 128 }), throwsCode("RANGE"));
});