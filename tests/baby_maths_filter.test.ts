// SIMON-BABY-MATHS-002 batch 6 tests: one-pole recursive filters. Independent
// oracles only: expected values come from hand difference-equation iteration,
// closed forms (1-alpha)^k and hand complex-arithmetic gain, never from the
// module's own recursion or its own onePoleGain.
import test from "node:test";
import assert from "node:assert/strict";

import {
  onePoleAlpha,
  onePoleGain,
  filterSamples,
  filterControl,
  FILTER_LIMITS,
  lfoControl,
  type ControlSignalV1,
  type OnePoleSpec,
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
