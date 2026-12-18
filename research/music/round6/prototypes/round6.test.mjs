import test from "node:test";
import assert from "node:assert/strict";

import {
  solveConstrained,
  solveRelaxedDP,
  solveGreedy,
  validateConfig,
  VoicingError,
  normalizeTuning,
  stepToHz as voiceStepToHz,
} from "./voicing.mjs";
import { oracleBrute, oracleDP, oracleValidate } from "./voicing_oracle.mjs";
import { SCENARIOS, seededKeyboard12, seededGuitar12, seededMicrotonal19 } from "./scenarios.mjs";
import {
  buildAdaaLut,
  buildAdaa2Lut,
  renderAdaaLutOscillator,
  renderAdaa2LutOscillator,
  renderNaiveOscillator,
  renderOscillator,
  measureAliasing,
  signalStats,
  createGlass78Pattern,
  renderEvents,
  writeWav,
  createSynthApi,
  SynthError,
} from "./synth.mjs";
import {
  oracleWaveValue,
  oracleAdaaLutOutput,
  oracleDftPowerMetrics,
  oracleSignalStats,
  oracleMaxAbsDiff,
} from "./synth_oracle.mjs";

test("fixed music-theory scenarios match independent oracle and satisfy constraints", () => {
  for (const s of Object.values(SCENARIOS)) {
    const result = solveConstrained(s.config, s.chords);
    const oracle = oracleDP(s.config, s.chords);
    const check = oracleValidate(s.config, s.chords, result.voicings);
    assert.equal(result.violations.length, 0, s.id);
    assert.equal(result.cost, oracle.cost, s.id);
    assert.equal(check.ok, true, s.id);
    assert.equal(check.cost, result.cost, s.id);
    assert.equal(result.stats.candidateCounts.length, s.chords.length);
    const again = solveConstrained(s.config, s.chords);
    assert.deepEqual(again.voicings, result.voicings);
    assert.equal(again.cost, result.cost);
  }
});

test("baselines show constraint violations and higher constrained cost", () => {
  for (const s of Object.values(SCENARIOS)) {
    const constrained = solveConstrained(s.config, s.chords);
    const relaxed = solveRelaxedDP(s.config, s.chords);
    const greedy = solveGreedy(s.config, s.chords);
    assert.equal(constrained.violations.length, 0, s.id);
    assert.ok(constrained.cost >= relaxed.cost, `${s.id}: constrained cost should not beat relaxed optimum`);
    const baselineViolations = Math.max(relaxed.violations.length, greedy.violations.length);
    assert.ok(baselineViolations > 0, `${s.id}: expected at least one baseline violation`);
    assert.equal(oracleValidate(s.config, s.chords, relaxed.voicings).ok, relaxed.violations.length === 0);
  }
});

test("seeded 19-EDO and guitar corpora solve exactly and deterministically", () => {
  for (const [label, maker] of [["keyboard12", seededKeyboard12], ["guitar12", seededGuitar12], ["micro19", seededMicrotonal19]]) {
    for (let seed = 1; seed <= 6; seed++) {
      const s = maker(seed);
      const r = solveConstrained(s.config, s.chords);
      const o = oracleDP(s.config, s.chords);
      const v = oracleValidate(s.config, s.chords, r.voicings);
      assert.equal(r.cost, o.cost, `${label} seed ${seed}`);
      assert.equal(v.ok, true, `${label} seed ${seed}`);
      assert.equal(r.violations.length, 0);
      if (label === "micro19") {
        assert.equal(r.tuning.octaveSteps, 19);
        assert.equal(r.tuning.name, "19-edo");
      }
      if (label === "guitar12") {
        for (const voicing of r.voicings) {
          assert.equal(voicing.frets.length, 4);
          const fretted = voicing.frets.filter((f) => f > 0);
          if (fretted.length) assert.ok(Math.max(...fretted) - Math.min(...fretted) <= 4);
          assert.ok(voicing.frets.every((f) => f >= 0 && f <= 15));
        }
      }
    }
  }
});

test("brute-force oracle differential on small keyboard and guitar cases", () => {
  const kbConfig = {
    tuning: "12-edo",
    voices: [
      { id: "bass", min: -12, max: 0, maxLeap: 5 },
      { id: "tenor", min: 0, max: 12, maxLeap: 5 },
      { id: "soprano", min: 5, max: 19, maxLeap: 5 },
    ],
    maxSpacing: 12,
    style: { forbidParallelIntervals: [7, 0] },
  };
  const gtrConfig = {
    tuning: "12-edo",
    voices: [
      { id: "d", min: -10, max: 10, maxLeap: 7 },
      { id: "g", min: -5, max: 12, maxLeap: 7 },
      { id: "b", min: -1, max: 14, maxLeap: 7 },
    ],
    guitar: { openSteps: [-10, -5, -1], maxFret: 5, maxSpan: 3 },
    style: { forbidParallelIntervals: [7, 0] },
  };
  const chords = [
    { name: "I", pcs: [0, 4, 7] },
    { name: "IV", pcs: [5, 9, 0] },
    { name: "I", pcs: [0, 4, 7] },
  ];
  for (const config of [kbConfig, gtrConfig]) {
    const constrained = solveConstrained(config, chords);
    const brute = oracleBrute(config, chords, { maxSequences: 200000 });
    const oracle = oracleDP(config, chords);
    assert.equal(brute.feasible, true);
    assert.equal(brute.cost, constrained.cost);
    assert.equal(oracle.cost, constrained.cost);
    assert.equal(oracleValidate(config, chords, constrained.voicings).ok, true);
    const relaxed = solveRelaxedDP(config, chords);
    const bruteRelaxed = oracleBrute(config, chords, { enforceConstraints: false, maxSequences: 200000 });
    assert.equal(relaxed.cost, bruteRelaxed.cost);
  }
});

test("music-theory failure modes fail closed with explicit codes", () => {
  const base = {
    tuning: "19-edo",
    voices: [
      { id: "low", min: -19, max: 0 },
      { id: "high", min: 1, max: 19 },
    ],
  };
  const chords = [{ name: "I", pcs: [0, 6, 11] }, { name: "V", pcs: [11, 17, 3] }];
  assert.throws(() => validateConfig({ ...base, tuning: undefined }), (e) => e.code === "INVALID_TUNING");
  assert.throws(() => validateConfig({ ...base, tuning: "17-edo" }), (e) => e.code === "INVALID_TUNING");
  assert.throws(
    () => validateConfig({ ...base, voices: Array.from({ length: 7 }, (_, i) => ({ id: `v${i}`, min: i * 5, max: i * 5 + 10 })) }),
    (e) => e.code === "INVALID_VOICES",
  );
  assert.throws(() => solveConstrained(base, Array.from({ length: 33 }, () => chords[0])), (e) => e.code === "INVALID_CHORDS");
  assert.throws(() => solveConstrained(base, [{ name: "none", pcs: [5] }]), (e) => e.code === "EMPTY_CANDIDATE_SET");
  const infeasible = {
    tuning: "12-edo",
    voices: [
      { id: "bass", min: -12, max: 0, maxLeap: 0 },
      { id: "soprano", min: 0, max: 12, maxLeap: 0 },
    ],
    style: { forbidParallelIntervals: [7, 0] },
  };
  assert.throws(() => solveConstrained(infeasible, [{ name: "I", pcs: [0, 4, 7] }, { name: "ii", pcs: [2, 5, 9] }]), (e) => e.code === "INFEASIBLE");
  assert.equal(normalizeTuning("19-edo").octaveSteps, 19);
  assert.ok(Math.abs(voiceStepToHz(19, "19-edo") - 2 * voiceStepToHz(0, "19-edo")) < 1e-9);
});

test("synth waveform, LUT, and ADAA outputs match independent oracle", () => {
  const sr = 48000;
  const waves = [{ kind: "sine" }, { kind: "pd", break: 0.25 }, { kind: "pd", break: 0.4 }, { kind: "fm", index: 1.6, ratio: 3 }];
  for (const wave of waves) {
    const naive = renderNaiveOscillator(wave, 375, sr, 64);
    for (let n = 0; n < 64; n++) {
      assert.ok(Math.abs(naive[n] - oracleWaveValue(wave, (n * 375) / sr)) < 1e-12);
    }
    const lut = buildAdaaLut(wave, 2048);
    const adaa = renderAdaaLutOscillator(lut, 375, sr, 64);
    const oracle = oracleAdaaLutOutput(wave, 375, sr, 64, 2048);
    assert.ok(oracleMaxAbsDiff(adaa, oracle) < 1e-12, JSON.stringify(wave));
    const lut2 = buildAdaa2Lut(wave, 2048);
    assert.equal(lut2.order, 2);
    assert.equal(lut2.F.length, 2048);
    const adaa2 = renderAdaa2LutOscillator(lut2, 375, sr, 64);
    assert.ok(Number.isFinite(adaa2[0]) && Math.abs(adaa2[0]) < 3);
    const st = signalStats(adaa2);
    assert.ok(st.peak < 3 && st.rms > 0);
  }
});

test("ADAA-LUT and ADAA2-LUT reduce seeded aliasing versus naive; 4x oversampling is stronger", () => {
  const sr = 48000;
  const N = 2048;
  const df = sr / 8192;
  const cases = [
    { wave: { kind: "pd", break: 0.1 }, freq: 173 * df },
    { wave: { kind: "pd", break: 0.25 }, freq: 383 * df },
    { wave: { kind: "fm", index: 2.5, ratio: 3 }, freq: 601 * df },
    { wave: { kind: "fm", index: 1.6, ratio: 3 }, freq: 883 * df },
  ];
  const rows = [];
  for (const c of cases) {
    const naive = renderOscillator(c.wave, c.freq, sr, N, { mode: "naive" });
    const adaa1 = renderOscillator(c.wave, c.freq, sr, N, { mode: "adaa-lut", tableSize: 4096 });
    const adaa2 = renderOscillator(c.wave, c.freq, sr, N, { mode: "adaa2-lut", tableSize: 4096 });
    const os4 = renderOscillator(c.wave, c.freq, sr, N, { mode: "oversample", oversample: 4, taps: 63 });
    const mnaive = measureAliasing(naive, sr, c.freq).aliasDb;
    const m1 = measureAliasing(adaa1, sr, c.freq).aliasDb;
    const m2 = measureAliasing(adaa2, sr, c.freq).aliasDb;
    const mos = measureAliasing(os4, sr, c.freq).aliasDb;
    rows.push({ mnaive, m1, m2, mos });
    assert.ok(m1 < mnaive, `ADAA1 should beat naive: ${JSON.stringify(c)} ${mnaive} -> ${m1}`);
    assert.ok(m2 < m1, `ADAA2 should beat ADAA1: ${JSON.stringify(c)} ${m1} -> ${m2}`);
    assert.ok(mos < m2, `4x oversampling should beat ADAA2: ${JSON.stringify(c)} ${m2} -> ${mos}`);
  }
  assert.equal(rows.length, 4);
});

test("alias metric matches independent DFT oracle on a known harmonic signal", () => {
  const sr = 48000;
  const N = 256;
  const freq = 1500;
  const signal = new Float64Array(N);
  for (let n = 0; n < N; n++) {
    const t = n / sr;
    signal[n] = Math.sin(2 * Math.PI * freq * t) + 0.3 * Math.sin(2 * Math.PI * 2 * freq * t) + 0.02 * Math.sin(2 * Math.PI * 2.37 * freq * t);
  }
  const a = measureAliasing(signal, sr, freq);
  const o = oracleDftPowerMetrics(signal, sr, freq);
  const b = oracleDftPowerMetrics(signal, sr, freq);
  assert.equal(o.aliasDb, b.aliasDb);
  assert.ok(Math.abs(a.aliasDb - o.aliasDb) < 0.25, `${a.aliasDb} vs ${o.aliasDb}`);
  const st = signalStats(signal);
  const ost = oracleSignalStats(signal);
  assert.ok(Math.abs(st.peak - ost.peak) < 1e-12);
  assert.ok(Math.abs(st.rms - ost.rms) < 1e-12);
});

test("four-track Glass '78 pattern renders deterministically with exact frame timing and bounded polyphony", () => {
  const pattern = createGlass78Pattern({ sampleRate: 48000, tempoBpm: 120 });
  assert.equal(pattern.tracks.length, 4);
  assert.equal(pattern.events.length, 44);
  assert.equal(pattern.totalFrames, 192000);
  assert.equal(pattern.tuning.name, "12-edo");
  const tracks = new Map();
  for (const ev of pattern.events) {
    assert.ok(Number.isInteger(ev.startFrame) && Number.isInteger(ev.endFrame));
    assert.ok(ev.startFrame >= 0 && ev.endFrame > ev.startFrame && ev.endFrame <= pattern.totalFrames);
    if (!tracks.has(ev.track)) tracks.set(ev.track, []);
    tracks.get(ev.track).push(ev);
  }
  for (const [, list] of tracks) {
    list.sort((a, b) => a.startFrame - b.startFrame);
    for (let i = 1; i < list.length; i++) assert.ok(list[i].startFrame >= list[i - 1].endFrame, "track monophonic timing");
  }
  const cfg = { tuning: pattern.tuning, sampleRate: 48000, mode: "adaa2-lut", tableSize: 4096, totalFrames: pattern.totalFrames, maxPolyphony: 4, attackFrames: 96, releaseFrames: 128 };
  const r1 = renderEvents(cfg, pattern.events);
  const r2 = renderEvents(cfg, pattern.events);
  assert.equal(r1.render.polyphonyPeak, 4);
  assert.equal(r1.render.events, 44);
  assert.deepEqual(Array.from(r1.samples.slice(0, 128)), Array.from(r2.samples.slice(0, 128)));
  assert.equal(r1.render.lutCount, 4);
  assert.ok(r1.stats.peak < 1);
  assert.ok(r1.stats.peak > 0.2);
  const wav = writeWav(r1.samples, 48000);
  assert.equal(String.fromCharCode(...wav.bytes.slice(0, 4)), "RIFF");
  assert.equal(String.fromCharCode(...wav.bytes.slice(8, 12)), "WAVE");
  assert.equal(wav.byteLength, 44 + pattern.totalFrames * 2);
  assert.equal(wav.clipped, 0);
  const naive = renderEvents({ ...cfg, mode: "naive" }, pattern.events);
  assert.equal(naive.render.events, 44);
  assert.ok(Math.abs(naive.stats.rms - r1.stats.rms) < 0.02);
});

test("synthesis failure modes and friendly API behave explicitly", () => {
  assert.throws(
    () => renderEvents({ sampleRate: 48000, mode: "naive", totalFrames: 100 }, [
      { track: "x", wave: { kind: "sine" }, freq: 100, startFrame: 0, endFrame: 10 },
    ]),
    (e) => e.code === "INVALID_TUNING",
  );
  assert.throws(() => renderOscillator({ kind: "fm", index: 1, ratio: 2.5 }, 440, 48000, 64, { mode: "naive" }), (e) => e.code === "NON_PERIODIC_FM_RATIO");
  assert.throws(() => renderOscillator({ kind: "sine" }, 24000, 48000, 64, { mode: "naive" }), (e) => e.code === "INVALID_FREQUENCY");
  const pattern = createGlass78Pattern({ sampleRate: 48000, tempoBpm: 120 });
  const tooFewVoices = [...pattern.events.slice(0, 6)].map((e, i) => ({ ...e, track: `t${i % 5}`, startFrame: i * 100, endFrame: i * 100 + 500 }));
  assert.throws(
    () => renderEvents({ tuning: pattern.tuning, sampleRate: 48000, mode: "naive", totalFrames: 2000, maxPolyphony: 4 }, tooFewVoices),
    (e) => e.code === "POLYPHONY_LIMIT",
  );
  const api = createSynthApi({ tuning: pattern.tuning, sampleRate: 48000, mode: "adaa2-lut", tableSize: 4096, maxPolyphony: 4, totalFrames: pattern.totalFrames });
  const direct = renderOscillator(pattern.tracks[0].wave, 375, 48000, 32, { mode: "adaa2-lut", tableSize: 4096 });
  const viaApi = api.oscillatorAtHz(pattern.tracks[0].wave, 375, 32);
  assert.ok(oracleMaxAbsDiff(direct, viaApi) < 1e-12);
  const viaStep = api.oscillatorAtStep({ kind: "sine" }, 12, 32);
  assert.ok(oracleMaxAbsDiff(viaStep, renderOscillator({ kind: "sine" }, voiceStepToHz(12, "12-edo"), 48000, 32, { mode: "adaa2-lut", tableSize: 4096 })) < 1e-12);
});
