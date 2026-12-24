// FRONTIER-001 — WSOLA stretch tests: transient-preserving stretch beside the
// preserved OLA texture mode (`timeStretchSamples`).
import test from "node:test";
import assert from "node:assert/strict";
import { wsolaStretch, WSOLA_LIMITS } from "../src/host/baby-sound-stretch.js";
import { timeStretchSamples } from "../src/host/baby-sound-sampler.js";
import { detectTransients } from "../src/host/baby-sound-transients.js";

const SR = 48_000;

function sine(freqHz: number, seconds: number, sr = SR): Float64Array {
  const n = Math.round(seconds * sr);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.sin((2 * Math.PI * freqHz * i) / sr);
  return out;
}

function clickTrain(count: number, spacing: number, sr = SR): Float64Array {
  const out = new Float64Array(count * spacing + sr / 4);
  for (let c = 0; c < count; c++) {
    const start = c * spacing;
    for (let i = 0; i < 400; i++) {
      out[start + i] = Math.exp(-i / 40) * (i % 2 === 0 ? 1 : -1);
    }
  }
  return out;
}

function energy(x: ArrayLike<number>): number {
  let e = 0;
  for (let i = 0; i < x.length; i++) e += x[i]! * x[i]!;
  return e;
}

/** Dominant frequency via zero-crossing rate (robust for pure sines). */
function zeroCrossingHz(x: ArrayLike<number>, sr = SR): number {
  let crossings = 0;
  for (let i = 1; i < x.length; i++) {
    if (x[i - 1]! <= 0 && x[i]! > 0) crossings++;
  }
  return (crossings * sr) / x.length;
}

/** Median inter-onset interval (detector-bias-free grid measure). */
function medianIoi(onsets: number[]): number | null {
  if (onsets.length < 3) return null;
  const iois: number[] = [];
  for (let i = 1; i < onsets.length; i++) iois.push(onsets[i]! - onsets[i - 1]!);
  iois.sort((a, b) => a - b);
  return iois[iois.length >> 1]!;
}

/** Mean max|sample| in a +/-600-sample window around each onset. */
function meanPeakAround(x: ArrayLike<number>, onsets: number[]): number {
  if (onsets.length === 0) return 0;
  let sum = 0;
  for (const on of onsets) {
    let p = 0;
    for (let i = Math.max(0, on - 600); i < Math.min(x.length, on + 600); i++) p = Math.max(p, Math.abs(x[i]!));
    sum += p;
  }
  return sum / onsets.length;
}

test("WSOLA: output length matches factor, pitch preserved", () => {
  const sig = sine(440, 1.0);
  const r = wsolaStretch(sig, 2);
  assert.equal(r.samples.length, Math.ceil(sig.length * 2));
  const inHz = zeroCrossingHz(sig);
  const outHz = zeroCrossingHz(r.samples);
  assert.ok(Math.abs(outHz - inHz) < inHz * 0.05, `pitch drift ${inHz.toFixed(1)} -> ${outHz.toFixed(1)} Hz`);
  const rHalf = wsolaStretch(sig, 0.5);
  assert.equal(rHalf.samples.length, Math.ceil(sig.length * 0.5));
});

test("WSOLA: factor 1 reproduces the input (weighted OLA identity)", () => {
  const sig = sine(220, 0.5);
  const r = wsolaStretch(sig, 1);
  assert.equal(r.samples.length, sig.length);
  let maxErr = 0;
  for (let i = 0; i < sig.length; i++) maxErr = Math.max(maxErr, Math.abs(r.samples[i]! - sig[i]!));
  assert.ok(maxErr < 1e-9, `factor-1 identity error ${maxErr}`);
});

test("WSOLA: click train keeps onset grid under 2x stretch with sharper transients than OLA", () => {
  const spacing = Math.round(SR / 6); // 8000 samples
  const clicks = clickTrain(10, spacing);
  const factor = 2;
  const wsola = wsolaStretch(clicks, factor);
  const ola = timeStretchSamples(clicks, factor);

  const detectorOpts = { minGapFrames: 4000, maxTransients: 64 } as const;
  const rawOnsets = detectTransients(clicks, detectorOpts);
  const wsolaOnsets = detectTransients(wsola.samples, detectorOpts);
  const olaOnsets = detectTransients(ola, detectorOpts);

  // (1) Grid preservation: median inter-onset interval doubles with the
  // stretch factor (detector reporting bias cancels in the interval ratio).
  const rawIoi = medianIoi(rawOnsets);
  const wsolaIoi = medianIoi(wsolaOnsets);
  const olaIoi = medianIoi(olaOnsets);
  assert.ok(rawIoi !== null && wsolaIoi !== null && olaIoi !== null, `onsets: raw ${rawOnsets.length}, wsola ${wsolaOnsets.length}, ola ${olaOnsets.length}`);
  assert.ok(Math.abs(wsolaIoi! - rawIoi! * factor) < rawIoi! * 0.05, `WSOLA IOI ${wsolaIoi} vs expected ${rawIoi! * factor}`);
  assert.ok(Math.abs(olaIoi! - rawIoi! * factor) < rawIoi! * 0.05, `OLA IOI ${olaIoi} vs expected ${rawIoi! * factor}`);

  // (2) Transient sharpness: WSOLA's similarity search keeps click peaks
  // tall; plain fixed-hop OLA smears them across frame joins.
  const wsolaPeak = meanPeakAround(wsola.samples, wsolaOnsets);
  const olaPeak = meanPeakAround(ola, olaOnsets);
  assert.ok(wsolaPeak > olaPeak * 1.25, `WSOLA onset peak ${wsolaPeak.toFixed(3)} should clearly beat OLA ${olaPeak.toFixed(3)}`);
  assert.ok(wsolaPeak > 0.6, `WSOLA onset peak ${wsolaPeak.toFixed(3)} should stay close to the input peak 1.0`);
});

test("WSOLA: energy conserved within stretch bounds (no runaway)", () => {
  const sig = sine(440, 0.5);
  const inE = energy(sig) / sig.length;
  const r = wsolaStretch(sig, 2);
  const outE = energy(r.samples) / r.samples.length;
  assert.ok(outE > inE * 0.5 && outE < inE * 2, `mean energy in ${inE.toFixed(4)} out ${outE.toFixed(4)}`);
});

test("WSOLA: deterministic — identical inputs produce bitwise identical outputs", () => {
  const sig = clickTrain(6, Math.round(SR / 6));
  const a = wsolaStretch(sig, 1.75);
  const b = wsolaStretch(sig, 1.75);
  assert.deepEqual(Array.from(a.samples), Array.from(b.samples));
  assert.equal(a.meanAlignmentOffset, b.meanAlignmentOffset);
});

test("WSOLA: explicit limits and error codes", () => {
  assert.throws(() => wsolaStretch(new Float64Array(1024), 5), (e: Error) => (e as { code?: string }).code === "INVALID_STRETCH");
  assert.throws(() => wsolaStretch(new Float64Array(1024), 1, { window: 100 }), (e: Error) => (e as { code?: string }).code === "INVALID_WSOLA_WINDOW");
  assert.throws(() => wsolaStretch(new Float64Array(1024), 1, { window: 2048, tolerance: 600 }), (e: Error) => (e as { code?: string }).code === "INVALID_WSOLA_TOLERANCE");
  const nan = new Float64Array(4096);
  nan[50] = NaN;
  assert.throws(() => wsolaStretch(nan, 1), (e: Error) => (e as { code?: string }).code === "INVALID_WSOLA_INPUT");
  assert.throws(() => wsolaStretch(new Float64Array(0), 1), (e: Error) => (e as { code?: string }).code === "INVALID_WSOLA_INPUT");
  assert.equal(WSOLA_LIMITS.maxFactor, 4);
});
