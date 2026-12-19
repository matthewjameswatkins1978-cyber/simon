// SIMON-BABY-MATHS-001 tests: bounded 1D signal primitives.
// Oracles: analytic single-bin sinusoid spectra, delta/DC spectra, an
// INDEPENDENT naive O(N^2) DFT written in this file, Parseval's identity,
// a naive-loop correlation oracle, and hand-computed smoothing cases.
import test from "node:test";
import assert from "node:assert/strict";

import {
  SIGNAL_LIMITS,
  fft,
  fftReal,
  ifft,
  correlate,
  convolve,
  movingAverage,
  expSmooth,
} from "../src/baby/maths/signal.js";
import { makeComplex, complexAbs } from "../src/baby/maths/complex.js";
import { sampleUniform } from "../src/baby/maths/stats.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean => e instanceof DataBoundaryError && e.code === code;

const toC = (x: readonly number[]) => x.map((v) => makeComplex(v, 0));

/** INDEPENDENT naive DFT oracle: O(N^2) direct evaluation of the definition. */
function naiveDft(x: readonly { re: number; im: number }[]): { re: number; im: number }[] {
  const n = x.length;
  const out: { re: number; im: number }[] = [];
  for (let m = 0; m < n; m++) {
    let re = 0;
    let im = 0;
    for (let k = 0; k < n; k++) {
      const ang = (-2 * Math.PI * m * k) / n;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      re += x[k]!.re * c - x[k]!.im * s;
      im += x[k]!.re * s + x[k]!.im * c;
    }
    out.push({ re, im });
  }
  return out;
}

test("S1: delta and DC spectra are analytic", () => {
  const n = 8;
  const delta = new Array(n).fill(0);
  delta[0] = 1;
  const X = fftReal(delta);
  assert.equal(X.length, n);
  for (const z of X) assert.ok(Math.abs(complexAbs(z) - 1) <= 1e-12, "flat unit spectrum");
  // DC: constant c -> bin 0 = n*c, rest 0
  const c = 2.5;
  const DC = fftReal(new Array(n).fill(c));
  assert.ok(Math.abs(DC[0]!.re - n * c) <= 1e-9 && Math.abs(DC[0]!.im) <= 1e-9);
  for (let m = 1; m < n; m++) assert.ok(Math.abs(DC[m]!.re) <= 1e-9 && Math.abs(DC[m]!.im) <= 1e-9);
});

test("S2: single-bin cosine and sine peak in the right bins (N=16, bin 3)", () => {
  const n = 16;
  const bin = 3;
  const cosX = fftReal(Array.from({ length: n }, (_, k) => Math.cos((2 * Math.PI * bin * k) / n)));
  assert.ok(Math.abs(cosX[bin]!.re - n / 2) <= 1e-9 && Math.abs(cosX[bin]!.im) <= 1e-9, "cos +bin");
  assert.ok(Math.abs(cosX[n - bin]!.re - n / 2) <= 1e-9, "cos mirror +bin");
  for (let m = 0; m < n; m++) {
    if (m !== bin && m !== n - bin) assert.ok(Math.abs(cosX[m]!.re) <= 1e-9 && Math.abs(cosX[m]!.im) <= 1e-9, `bin ${m} zero`);
  }
  const sinX = fftReal(Array.from({ length: n }, (_, k) => Math.sin((2 * Math.PI * bin * k) / n)));
  assert.ok(Math.abs(sinX[bin]!.im + n / 2) <= 1e-9, `sine -i n/2 in bin: ${sinX[bin]!.im}`);
  assert.ok(Math.abs(sinX[n - bin]!.im - n / 2) <= 1e-9, "sine mirror +i n/2");
});

test("S3: FFT matches the independent naive DFT oracle (N=64, seeded stream)", () => {
  const n = 64;
  const xs = sampleUniform(9, n, -1, 1).values;
  const fast = fft(toC(xs));
  const oracle = naiveDft(toC(xs));
  for (let m = 0; m < n; m++) {
    const scale = Math.max(1, complexAbs(oracle[m]!));
    assert.ok(
      Math.abs(fast[m]!.re - oracle[m]!.re) <= 1e-12 * scale && Math.abs(fast[m]!.im - oracle[m]!.im) <= 1e-12 * scale,
      `bin ${m}: (${fast[m]!.re},${fast[m]!.im}) vs (${oracle[m]!.re},${oracle[m]!.im})`,
    );
  }
  // complex input too: re + i*im stream with n/2 phase twist
  const zc = xs.map((v, k) => makeComplex(v, xs[(k + n / 2) % n]! * 0.5));
  const fastZ = fft(zc);
  const oracleZ = naiveDft(zc);
  for (let m = 0; m < n; m++) {
    const scale = Math.max(1, complexAbs(oracleZ[m]!));
    assert.ok(
      Math.abs(fastZ[m]!.re - oracleZ[m]!.re) <= 1e-12 * scale && Math.abs(fastZ[m]!.im - oracleZ[m]!.im) <= 1e-12 * scale,
      `complex bin ${m}`,
    );
  }
});

test("S4: ifft(fft(x)) = x and fft(ifft(X)) = X at the boundary size 4096", () => {
  const n = 4096;
  const xs = sampleUniform(77, n, -2, 2).values;
  const X = fftReal(xs);
  const back = ifft(X);
  for (let k = 0; k < n; k++) {
    assert.ok(Math.abs(back[k]!.re - xs[k]!) <= 1e-9, `ifft round-trip re at ${k}`);
    assert.ok(Math.abs(back[k]!.im) <= 1e-9, `ifft round-trip im at ${k}`);
  }
  const Y = ifft(X);
  const XB = fft(Y);
  const firstFew = [0, 1, n / 2, n - 1];
  for (const m of firstFew) {
    assert.ok(Math.abs(XB[m]!.re - X[m]!.re) <= 1e-6, `fft(ifft).re bin ${m}`);
    assert.ok(Math.abs(XB[m]!.im - X[m]!.im) <= 1e-6, `fft(ifft).im bin ${m}`);
  }
  // n = 1 identity
  const one = fftReal([3.25]);
  assert.deepEqual(one, [{ re: 3.25, im: 0 }]);
  assert.deepEqual(ifft(one), [{ re: 3.25, im: 0 }]);
});

test("S5: Parseval: sum |x|^2 = (1/N) sum |X|^2", () => {
  const n = 128;
  const xs = sampleUniform(21, n, -1, 1).values;
  const X = fftReal(xs);
  let xEnergy = 0;
  for (const v of xs) xEnergy += v * v;
  let sEnergy = 0;
  for (const z of X) sEnergy += complexAbs(z) ** 2;
  assert.ok(Math.abs(xEnergy - sEnergy / n) <= 1e-9 * Math.max(1, xEnergy), `Parseval: ${xEnergy} vs ${sEnergy / n}`);
});

test("S6: circular correlation convention asserted against a naive oracle", () => {
  const n = 64;
  const a = sampleUniform(4, n, -1, 1).values;
  const b = sampleUniform(5, n, -1, 1).values;
  const r = correlate(a, b);
  assert.equal(r.length, n);
  for (let m = 0; m < n; m++) {
    // naive oracle for r[m] = sum_j a[j] * b[(j - m) mod N]
    let acc = 0;
    for (let j = 0; j < n; j++) acc += a[j]! * b[(j - m + n) % n]!;
    const scale = Math.max(1, Math.abs(acc));
    assert.ok(Math.abs(r[m]! - acc) <= 1e-9 * scale, `correlate[${m}]: ${r[m]} vs ${acc}`);
  }
  // delta autocorrelation is the delta
  const delta = new Array(n).fill(0);
  delta[0] = 1;
  const ad = correlate(delta, delta);
  assert.ok(ad[0]! > 0.999);
  for (let m = 1; m < n; m++) assert.ok(Math.abs(ad[m]!) <= 1e-9);
  // single-frequency cosine autocorrelation is (N/2) cos(2*pi*f*m/N)
  const bin = 5;
  const cosv = Array.from({ length: n }, (_, k) => Math.cos((2 * Math.PI * bin * k) / n));
  const ac = correlate(cosv, cosv);
  for (let m = 0; m < n; m += 7) {
    const want = (n / 2) * Math.cos((2 * Math.PI * bin * m) / n);
    assert.ok(Math.abs(ac[m]! - want) <= 1e-9 * Math.max(1, Math.abs(want)), `cos autocorr at ${m}`);
  }
});

test("S7: convolution and smoothing versus direct oracles", () => {
  const xs = [1, 2, 3, 4, 5];
  const taps = [1, -1];
  // hand-computed full convolution [1, 1, 1, 1, 1, -5]
  assert.deepEqual(convolve(xs, taps), [1, 1, 1, 1, 1, -5]);
  // direct oracle on a seeded stream
  const a = sampleUniform(31, 40, -2, 2).values;
  const t = sampleUniform(32, 7, -0.5, 0.5).values;
  const conv = convolve(a, t);
  assert.equal(conv.length, a.length + t.length - 1);
  for (let i = 0; i < conv.length; i++) {
    let acc = 0;
    for (let k = 0; k < t.length; k++) {
      const j = i - k;
      if (j >= 0 && j < a.length) acc += t[k]! * a[j]!;
    }
    assert.ok(Math.abs(conv[i]! - acc) <= 1e-12 * Math.max(1, Math.abs(acc)), `convolve[${i}]`);
  }
  // moving average: honest warm-up divisors
  const mv = movingAverage([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3);
  assert.deepEqual(mv, [1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9]);
  // exponential smoothing: constant input is a fixed point; alpha=1 is identity
  const flat = expSmooth([7, 7, 7, 7], 0.25);
  assert.deepEqual(flat, [7, 7, 7, 7]);
  assert.deepEqual(expSmooth([3, -1, 4], 1), [3, -1, 4]);
  // step response is monotone toward the step for alpha in (0,1)
  const step = expSmooth([0, 0, 0, 0, 1, 1, 1, 1], 0.5);
  for (let k = 4; k < 8; k++) assert.ok(step[k]! >= step[k - 1]!, "monotone approach");
  assert.ok(step[4]! === 0.5);
});

test("S8: refusals: sizes, non-power-of-two, non-finite, dims, windows, alpha", () => {
  assert.throws(() => fftReal(new Array(12).fill(0)), throwsCode("NOT_POWER_OF_TWO"));
  assert.throws(() => fftReal(new Array(0)), throwsCode("BAD_INPUT"));
  assert.throws(() => fftReal(new Array(8192).fill(0)), throwsCode("SIZE_LIMIT")); // power of two but too big
  assert.throws(() => fftReal([1, Number.NaN, 3, 4]), throwsCode("NON_FINITE"));
  assert.throws(() => correlate([1, 2, 3, 4], [1, 2]), throwsCode("BAD_DIM"));
  assert.throws(() => correlate([1, 2, 3], [1, 2, Number.POSITIVE_INFINITY]), throwsCode("NOT_POWER_OF_TWO"));
  assert.throws(() => correlate([1, 2, 3, 4], [1, 2, 4, Number.POSITIVE_INFINITY]), throwsCode("NON_FINITE"));
  assert.throws(() => convolve([], [1]), throwsCode("BAD_INPUT"));
  assert.throws(() => convolve([1], []), throwsCode("BAD_INPUT"));
  assert.throws(() => convolve(new Array(4097).fill(0), [1]), throwsCode("SIZE_LIMIT"));
  assert.throws(() => convolve([1], new Array(SIGNAL_LIMITS.maxTaps + 1).fill(0)), throwsCode("SIZE_LIMIT"));
  assert.throws(() => movingAverage([1, 2, 3], 1), throwsCode("BAD_WINDOW"));
  assert.throws(() => movingAverage([1, 2, 3], 4), throwsCode("BAD_WINDOW"));
  assert.throws(() => expSmooth([1, 2], 0), throwsCode("BAD_ALPHA"));
  assert.throws(() => expSmooth([1, 2], 1.5), throwsCode("BAD_ALPHA"));
  // frozen + JSON-serialisable outputs
  const X = fftReal([1, 0, -1, 0]);
  assert.ok(Object.isFrozen(X) && X.every(Object.isFrozen));
  assert.deepEqual(JSON.parse(JSON.stringify(X)), X);
});
