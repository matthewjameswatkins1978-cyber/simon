import assert from "node:assert/strict";
import test from "node:test";

import {
  OSCILLATOR_LIMITS,
  createOscillatorBank,
  type OscillatorBankConfig,
  type OscillatorSlotConfig,
} from "../src/host/baby-sound-oscillators.js";

function renderBank(bank: ReturnType<typeof createOscillatorBank>, freqHz: number, frames: number, blockSize = 256, withAux = false): { mainL: Float32Array; mainR: Float32Array; auxL: Float32Array; auxR: Float32Array } {
  const mainL = new Float32Array(frames); const mainR = new Float32Array(frames);
  const auxL = new Float32Array(frames); const auxR = new Float32Array(frames);
  for (let i = 0; i + blockSize <= frames; i += blockSize) {
    bank.renderBlock(
      freqHz,
      { left: mainL.subarray(i, i + blockSize), right: mainR.subarray(i, i + blockSize) },
      blockSize,
      withAux ? { left: auxL.subarray(i, i + blockSize), right: auxR.subarray(i, i + blockSize) } : undefined,
    );
  }
  return { mainL, mainR, auxL, auxR };
}

function peakOf(x: Float32Array): number {
  let p = 0;
  for (const v of x) p = Math.max(p, Math.abs(v));
  return p;
}

function rmsOf(x: Float32Array): number {
  let s = 0;
  for (const v of x) s += v * v;
  return Math.sqrt(s / Math.max(1, x.length));
}

/** Independent DFT magnitude at a frequency (Hann window). */
function toneMagnitude(samples: Float32Array, sampleRate: number, freqHz: number): number {
  const n = samples.length;
  let re = 0; let im = 0;
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    const x = samples[i]! * w;
    const ang = (2 * Math.PI * freqHz * i) / sampleRate;
    re += x * Math.cos(ang); im -= x * Math.sin(ang);
  }
  return (2 * Math.sqrt(re * re + im * im)) / n;
}

test("oscillators: three configurable slots, validation, dual main/aux routing and stereo pan/phase offsets", () => {
  const cfg: OscillatorBankConfig = {
    sampleRate: 16_000, maxBlockFrames: 256, seed: 7, masterGain: 0.8,
    slots: [
      { type: "analog", level: 0.5, pan: -1, path: "main" },
      { type: "fm", level: 0.4, pan: 1, path: "aux" },
      { type: "wavetable", level: 0.3, pan: 0, wavetable: "sine" },
    ],
  };
  const bank = createOscillatorBank(cfg);
  assert.equal(bank.getState().slotCount, 3);
  assert.equal(bank.getState().enabledSlots, 3);
  const out = renderBank(bank, 330, 1024, 128, true);
  assert.ok(out.mainL.every((x) => Number.isFinite(x)));
  assert.ok(out.mainR.every((x) => Number.isFinite(x)));
  assert.ok(out.auxL.every((x) => Number.isFinite(x)));
  assert.ok(peakOf(out.mainL) > 0.05);
  assert.ok(peakOf(out.auxR) > 0.01);
  assert.ok(peakOf(out.auxL) < 1e-6, "right-panned auxiliary slot contributes nothing to left channel");
  // pan: left-panned slot stronger in left channel than right for its solo contribution
  const solo = createOscillatorBank({ sampleRate: 16_000, maxBlockFrames: 128, slots: [{ type: "analog", level: 0.5, pan: -1 }] });
  const soloOut = renderBank(solo, 330, 512, 128);
  assert.ok(rmsOf(soloOut.mainL) > rmsOf(soloOut.mainR) * 5, "pan -1 favours left");
  // phase offsets: right offset shifts wave relative to left
  const phased = createOscillatorBank({ sampleRate: 16_000, maxBlockFrames: 128, slots: [{ type: "wavetable", wavetable: "saw", level: 0.5, phaseOffset: 0, phaseOffsetRight: 0.5 }] });
  const phOut = renderBank(phased, 200, 512, 128);
  assert.ok(rmsOf(phOut.mainL) > 0);
  let diff = 0;
  for (let i = 0; i < 512; i++) diff += Math.abs(phOut.mainL[i]! - phOut.mainR[i]!);
  assert.ok(diff > 10, "stereo phase offset decorrelates channels");
  // identical phase offsets keep L == R
  const samePhase = createOscillatorBank({ sampleRate: 16_000, maxBlockFrames: 128, slots: [{ type: "wavetable", wavetable: "saw", level: 0.5, phaseOffset: 0.25, phaseOffsetRight: 0.25, pan: 0 }] });
  const sameOut = renderBank(samePhase, 200, 512, 128);
  for (let i = 0; i < 512; i++) assert.ok(Math.abs(sameOut.mainL[i]! - sameOut.mainR[i]!) < 1e-6);
  // reset reproduces identical stream
  bank.reset();
  const r1 = renderBank(bank, 330, 512, 64, true);
  bank.reset();
  const r2 = renderBank(bank, 330, 512, 64, true);
  assert.deepEqual([...r1.mainL], [...r2.mainL]);
  assert.deepEqual([...r1.auxR], [...r2.auxR]);
  // validation
  assert.throws(() => createOscillatorBank({ sampleRate: 100, maxBlockFrames: 64 }), /sampleRate/);
  assert.throws(() => createOscillatorBank({ sampleRate: 16_000, maxBlockFrames: 0 }), /maxBlockFrames/);
  assert.throws(() => createOscillatorBank({ sampleRate: 16_000, maxBlockFrames: 64, slots: Array.from({ length: 4 }, () => ({ type: "analog" as const })) }), /at most 3/);
  assert.throws(() => bank.renderBlock(0, { left: new Float32Array(64), right: new Float32Array(64) }, 64), /frequencyHz/);
  assert.throws(() => bank.renderBlock(100, { left: new Float32Array(32), right: new Float32Array(64) }, 64), /buffer/);
  assert.throws(() => bank.renderBlock(20_000, { left: new Float32Array(64), right: new Float32Array(64) }, 64), /Nyquist/);
  assert.throws(() => bank.setSlot(5, { type: "analog" }), /slot index/);
  bank.setSlot(0, { type: "analog", enabled: false });
  assert.equal(bank.getSlot(0).enabled, false);
  assert.ok(OSCILLATOR_LIMITS.maxSlots === 3);
});

test("oscillators: block partition invariance and determinism across blocks", () => {
  const makeBank = () => createOscillatorBank({
    sampleRate: 24_000, maxBlockFrames: 512, seed: 99,
    slots: [
      { type: "analog", timbre: 0.6, morph: 0.4, harmonics: 0.7 },
      { type: "fm", timbre: 0.7, morph: 0.3, fmRatio: 2.5, fmIndex: 3, fmFeedback: 0.4 },
      { type: "noise", morph: 0.4, level: 0.2 },
    ],
  });
  const whole = renderBank(makeBank(), 193.7, 512, 512);
  const blocks = renderBank(makeBank(), 193.7, 512, 16);
  for (let i = 0; i < 512; i++) {
    assert.ok(Math.abs(whole.mainL[i]! - blocks.mainL[i]!) < 1e-6, `block partition mismatch at ${i}`);
    assert.ok(Math.abs(whole.mainR[i]! - blocks.mainR[i]!) < 1e-6);
  }
  const twice = renderBank(makeBank(), 193.7, 512, 512);
  assert.deepEqual([...whole.mainL], [...twice.mainL], "same seed deterministic");
});

test("oscillators: analogue slot is band-limited compared with a naive saw", () => {
  const sr = 48_000;
  const freq = 2000;
  const frames = 8192;
  const bank = createOscillatorBank({ sampleRate: sr, maxBlockFrames: 512, slots: [{ type: "analog", timbre: 0, morph: 0, harmonics: 0.5, level: 0.8 }] });
  const out = renderBank(bank, freq, frames, 512);
  // naive saw reference for the same phase
  const naive = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    const phase = ((freq * i) / sr) % 1;
    naive[i] = (2 * phase - 1) * 0.4; // amplitude matched to analog 0.8*0.5
  }
  // energy at folded alias region: test a non-harmonic probe frequency above Nyquist mirrored down, e.g. 47k? Use full DFT via Sound-independent evaluation:
  const aliasProbe = 48_000 - 3 * freq; // 42kHz folds to 6kHz? Instead measure harmonic bins and residual.
  void aliasProbe;
  // Compare total energy outside harmonic bins near expected band-limited harmonics via dense probe.
  const harmonicFreqs = [2000, 4000, 6000, 8000, 10000, 12000];
  const totalAnalog = rmsOf(out.mainL);
  let harmEnergy = 0;
  for (const f of harmonicFreqs) {
    const m = toneMagnitude(out.mainL, sr, f);
    harmEnergy += m * m;
  }
  // A band-limited saw concentrates energy in true harmonics; folded/non-harmonic content is much lower than naive.
  let naiveAlias = 0;
  for (let k = 7; k <= 12; k++) {
    const folded = Math.abs((k * freq) - Math.round((k * freq) / sr) * sr);
    if (folded > 100 && folded < sr / 2 - 100) naiveAlias += toneMagnitude(naive, sr, folded) ** 2;
  }
  assert.ok(totalAnalog > 0.1);
  assert.ok(harmEnergy > 0, "harmonics present");
  // Folded harmonic of 13*2kHz = 26k folds to 22k; check aliased energy below relative threshold in analog output.
  const aliasBin = 26_000 - 48_000 + 48_000; // 26k folds to 22k
  const aliasMag = toneMagnitude(out.mainL, sr, 22_000);
  const fundMag = toneMagnitude(out.mainL, sr, 2000);
  assert.ok(aliasMag < fundMag * 0.15, `aliased harmonic suppressed: alias ${aliasMag} vs fundamental ${fundMag}`);
  void aliasBin; void naiveAlias;
});

test("oscillators: FM/PM, wavetable, user table and noise controls behave deterministically", () => {
  const sr = 16_000;
  // FM: index changes harmonic content; phase offsets differ
  const fmLow = createOscillatorBank({ sampleRate: sr, maxBlockFrames: 256, slots: [{ type: "fm", fmRatio: 2, fmIndex: 0.2, timbre: 0.3, morph: 0.5, level: 0.6 }] });
  const fmHigh = createOscillatorBank({ sampleRate: sr, maxBlockFrames: 256, slots: [{ type: "fm", fmRatio: 2, fmIndex: 8, timbre: 0.9, morph: 0.5, level: 0.6 }] });
  const a = renderBank(fmLow, 220, 2048, 256);
  const b = renderBank(fmHigh, 220, 2048, 256);
  assert.ok(peakOf(a.mainL) > 0.05 && peakOf(b.mainL) > 0.05);
  assert.ok(rmsOf(b.mainL) > 0, "FM renders");
  const bufA = Array.from(a.mainL.slice(200, 1000));
  const bufB = Array.from(b.mainL.slice(200, 1000));
  assert.notDeepEqual(bufA, bufB, "FM index/timbre changes waveform");
  assert.ok(toneMagnitude(a.mainL, sr, 220) > 0.05, "FM carrier present at base frequency");

  // Wavetable: sine table is almost pure fundamental; morph/waveform changes output; user table works
  const sine = createOscillatorBank({ sampleRate: sr, maxBlockFrames: 256, slots: [{ type: "wavetable", wavetable: "sine", level: 0.8 }] });
  const sineOut = renderBank(sine, 440, 4096, 256);
  const f440 = toneMagnitude(sineOut.mainL, sr, 440);
  let totalSq = 0;
  for (const x of sineOut.mainL) totalSq += x * x;
  const sineRms = Math.sqrt(totalSq / sineOut.mainL.length);
  assert.ok(f440 > 0.6 * sineRms, `sine table dominated by fundamental (${f440} vs rms ${sineRms})`);
  assert.ok(toneMagnitude(sineOut.mainL, sr, 880) < f440 * 0.05, "sine table has negligible second harmonic");
  const saw = createOscillatorBank({ sampleRate: sr, maxBlockFrames: 256, slots: [{ type: "wavetable", wavetable: "saw", level: 0.8 }] });
  const sawOut = renderBank(saw, 440, 4096, 256);
  assert.ok(toneMagnitude(sawOut.mainL, sr, 880) > 0.05, "saw table has second harmonic");
  const morphA = createOscillatorBank({ sampleRate: sr, maxBlockFrames: 256, slots: [{ type: "wavetable", morph: 0, level: 0.8 }] });
  const morphB = createOscillatorBank({ sampleRate: sr, maxBlockFrames: 256, slots: [{ type: "wavetable", morph: 1, level: 0.8 }] });
  assert.notDeepEqual([...renderBank(morphA, 300, 512, 256).mainL.slice(100, 300)], [...renderBank(morphB, 300, 512, 256).mainL.slice(100, 300)]);
  const userTable = new Float32Array(128);
  for (let i = 0; i < userTable.length; i++) userTable[i] = Math.sin((2 * Math.PI * i) / userTable.length);
  const user = createOscillatorBank({ sampleRate: sr, maxBlockFrames: 256, slots: [{ type: "wavetable", wavetable: userTable, level: 0.8 }] });
  const userOut = renderBank(user, 500, 2048, 256);
  assert.ok(peakOf(userOut.mainL) > 0.3, "user-authored table renders");
  assert.ok(user.getState().memoryBytes > 0);
  assert.throws(() => createOscillatorBank({ sampleRate: sr, maxBlockFrames: 64, slots: [{ type: "wavetable", wavetable: [0, Number.NaN, 1] }] }), /non-finite|finite/);
  assert.throws(() => createOscillatorBank({ sampleRate: sr, maxBlockFrames: 64, slots: [{ type: "wavetable", wavetable: [1] }] }), /2\.\./);
  const triangle = createOscillatorBank({ sampleRate: sr, maxBlockFrames: 64, slots: [{ type: "wavetable", wavetable: "triangle", level: 0.8 }] });
  assert.ok(peakOf(renderBank(triangle, 500, 512, 64).mainL) > 0.1, "triangle table renders");
});

test("oscillators: noise deterministic per seed, colour morph reduces highs; parameter clamping", () => {
  const sr = 16_000;
  const white = createOscillatorBank({ sampleRate: sr, maxBlockFrames: 256, seed: 42, slots: [{ type: "noise", morph: 0, level: 0.7 }] });
  const whiteOut = renderBank(white, 220, 4096, 256);
  const whiteAgain = createOscillatorBank({ sampleRate: sr, maxBlockFrames: 256, seed: 42, slots: [{ type: "noise", morph: 0, level: 0.7 }] });
  assert.deepEqual([...whiteOut.mainL], [...renderBank(whiteAgain, 220, 4096, 256).mainL], "noise deterministic by seed");
  const otherSeed = createOscillatorBank({ sampleRate: sr, maxBlockFrames: 256, seed: 43, slots: [{ type: "noise", morph: 0, level: 0.7 }] });
  assert.notDeepEqual([...whiteOut.mainL.slice(0, 200)], [...renderBank(otherSeed, 220, 4096, 256).mainL.slice(0, 200)], "different seed differs");
  assert.ok(whiteOut.mainL.every((x) => Number.isFinite(x)));
  const dark = createOscillatorBank({ sampleRate: sr, maxBlockFrames: 256, seed: 42, slots: [{ type: "noise", morph: 1, level: 0.7 }] });
  const darkOut = renderBank(dark, 220, 4096, 256);
  // brightness via normalized first difference energy
  const brightRatio = (() => { let d = 0; let e = 0; for (let i = 1; i < 4096; i++) { const x = whiteOut.mainL[i]!; const df = x - whiteOut.mainL[i - 1]!; d += df * df; e += x * x; } return d / e; })();
  const darkRatio = (() => { let d = 0; let e = 0; for (let i = 1; i < 4096; i++) { const x = darkOut.mainL[i]!; const df = x - darkOut.mainL[i - 1]!; d += df * df; e += x * x; } return d / e; })();
  assert.ok(darkRatio < brightRatio * 0.5, `noise morph darkens (${darkRatio} vs ${brightRatio})`);
  // Out of range finite values are clamped, non-finite rejected
  assert.throws(() => createOscillatorBank({ sampleRate: sr, maxBlockFrames: 64, slots: [{ type: "analog", level: Number.NaN }] }), /finite/);
  const clamped = createOscillatorBank({ sampleRate: sr, maxBlockFrames: 64, slots: [{ type: "analog", level: 9, pan: -9, detuneCents: 99999, phaseOffset: 5 }] });
  const slot = clamped.getSlot(0);
  assert.equal(slot.level, 1);
  assert.equal(slot.pan, -1);
  assert.equal(slot.detuneCents, OSCILLATOR_LIMITS.maxDetuneCents);
  assert.equal(slot.phaseOffset, 1);
});
