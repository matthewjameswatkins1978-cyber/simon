// FRONTIER-001 — HPSS separation tests: Fitzgerald 2010 median-filter HPSS.
import test from "node:test";
import assert from "node:assert/strict";
import { separateHpss, SEPARATION_LIMITS } from "../src/host/baby-sound-separation.js";

const SR = 48_000;

/** Pure sine with deterministic unit amplitude. */
function sine(freqHz: number, seconds: number, sr = SR): Float64Array {
  const n = Math.round(seconds * sr);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.sin((2 * Math.PI * freqHz * i) / sr);
  return out;
}

/** Click train: short exponential decays at regular intervals. */
function clicks(count: number, spacingSamples: number, sr = SR): Float64Array {
  const len = count * spacingSamples + sr / 4;
  const out = new Float64Array(Math.round(len));
  for (let c = 0; c < count; c++) {
    const start = c * spacingSamples;
    for (let i = 0; i < 400; i++) {
      out[start + i] = (out[start + i] ?? 0) + Math.exp(-i / 40) * (i % 2 === 0 ? 1 : -1);
    }
  }
  return out;
}

function mix(a: ArrayLike<number>, b: ArrayLike<number>): Float64Array {
  const n = Math.min(a.length, b.length);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = a[i]! + b[i]!;
  return out;
}

function energy(x: ArrayLike<number>): number {
  let e = 0;
  for (let i = 0; i < x.length; i++) e += x[i]! * x[i]!;
  return e;
}

test("HPSS: sustained tone separates into harmonic, clicks into percussive", () => {
  const sig = mix(sine(440, 1.0), clicks(8, Math.round(SR / 4)));
  const r = separateHpss(sig, { fftSize: 2048, hopSize: 512 });
  // Tone energy concentrates in harmonic output; clicks in percussive output.
  assert.ok(energy(r.harmonic) > energy(r.percussive) * 4, `harmonic energy ${energy(r.harmonic)} vs percussive ${energy(r.percussive)}`);
  // Percussive share around a mid-signal click (the t=0 click is a median
  // edge-replication edge case and is excluded by design). Compare against a
  // sine-only control: the click must raise percussive content without
  // raising harmonic content.
  const clickIdx = 3;
  const clickStart = clickIdx * Math.round(SR / 4);
  let pPeak = 0;
  let hPeak = 0;
  for (let i = clickStart; i < clickStart + 400; i++) {
    pPeak = Math.max(pPeak, Math.abs(r.percussive[i]!));
    hPeak = Math.max(hPeak, Math.abs(r.harmonic[i]!));
  }
  const control = separateHpss(sine(440, 1.0), { fftSize: 2048, hopSize: 512 });
  let hControl = 0;
  for (let i = clickStart; i < clickStart + 400; i++) hControl = Math.max(hControl, Math.abs(control.harmonic[i]!));
  assert.ok(pPeak > 0.5, `click peak percussive ${pPeak} should capture the click`);
  assert.ok(hPeak < hControl * 1.5, `click-region harmonic peak ${hPeak.toFixed(3)} vs sine-only control ${hControl.toFixed(3)}: click leaked into harmonic`);
  // Reconstruction: H + P + R === input exactly (residual defined in time domain).
  for (let i = 0; i < sig.length; i++) {
    assert.ok(Math.abs(r.harmonic[i]! + r.percussive[i]! + r.residual[i]! - sig[i]!) < 1e-12, `consistency at ${i}`);
  }
});

test("HPSS: soft masks reconstruct input within FFT round-trip tolerance", () => {
  const sig = mix(sine(220, 0.8), clicks(6, Math.round(SR / 3)));
  const r = separateHpss(sig, { fftSize: 1024 });
  assert.ok(r.reconstructionError < 1e-6 * Math.max(1, r.peak), `reconstruction error ${r.reconstructionError} vs peak ${r.peak}`);
});

test("HPSS: percussive-only input yields harmonic share << 1", () => {
  const r = separateHpss(clicks(10, Math.round(SR / 5)), { fftSize: 512, hopSize: 128 });
  const maxE = Math.max(...r.frameEnergy);
  const active = r.harmonicSharePerFrame.filter((_, f) => r.frameEnergy[f]! > maxE * 1e-6);
  assert.ok(active.length > 0, "no active frames");
  const meanShare = active.reduce((a: number, b: number) => a + b, 0) / active.length;
  assert.ok(meanShare < 0.45, `mean harmonic share ${meanShare.toFixed(3)} should be below 0.45 for pure clicks (active frames ${active.length})`);
});

test("HPSS: deterministic — identical inputs produce bitwise identical outputs", () => {
  const sig = mix(sine(330, 0.5), clicks(4, Math.round(SR / 4)));
  const a = separateHpss(sig, { fftSize: 1024 });
  const b = separateHpss(sig, { fftSize: 1024 });
  assert.deepEqual(Array.from(a.harmonic), Array.from(b.harmonic));
  assert.deepEqual(Array.from(a.percussive), Array.from(b.percussive));
});

test("HPSS: binary masking also reconstructs and separates", () => {
  const sig = mix(sine(440, 0.6), clicks(5, Math.round(SR / 4)));
  const r = separateHpss(sig, { fftSize: 1024, masking: "binary" });
  assert.ok(energy(r.harmonic) > 0 && energy(r.percussive) > 0);
  for (let i = 0; i < sig.length; i++) {
    assert.ok(Math.abs(r.harmonic[i]! + r.percussive[i]! + r.residual[i]! - sig[i]!) < 1e-9);
  }
});

test("HPSS: explicit limits and error codes", () => {
  assert.throws(() => separateHpss(new Float64Array(10), { fftSize: 100 }), (e: Error) => (e as { code?: string }).code === "INVALID_FFT_SIZE");
  assert.throws(() => separateHpss(new Float64Array(200_000), { fftSize: 300 }), (e: Error) => (e as { code?: string }).code === "INVALID_FFT_SIZE");
  assert.throws(() => separateHpss(new Float64Array(1024), { hopSize: 0 }), (e: Error) => (e as { code?: string }).code === "INVALID_HOP_SIZE");
  assert.throws(() => separateHpss(new Float64Array(4096), { harmonicFilter: 16 }), (e: Error) => (e as { code?: string }).code === "INVALID_MEDIAN_FILTER");
  assert.throws(() => separateHpss(new Float64Array(4096), { masking: "nope" as never }), (e: Error) => (e as { code?: string }).code === "INVALID_MASKING");
  const nan = new Float64Array(4096);
  nan[100] = NaN;
  assert.throws(() => separateHpss(nan), (e: Error) => (e as { code?: string }).code === "INVALID_SEPARATION_INPUT");
  assert.equal(SEPARATION_LIMITS.maxFftSize, 16_384);
});
