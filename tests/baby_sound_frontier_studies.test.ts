// FRONTIER-001 creative studies — "Unmixing Machine" and "Elastic Time" —
// produced from original synthesized audio (existing creative-library scores),
// rendered through the host capability, processed by the new in-house DSP
// (separateHpss, wsolaStretch) and written as WAV + metrics artifacts under
// examples/baby/sound/. "Instrument That Remembers" is deferred: it needs
// audio-to-notes (Basic Pitch, Apache-2.0) which is out of scope this slice.
// Tests may use node:fs; src/core and src/host stay browser+node pure.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import test from "node:test";

import { velvetFunkScore } from "../src/baby/sound/index.js";
import { separateHpss } from "../src/host/baby-sound-separation.js";
import { encodeWavPcm16 } from "../src/host/audio-synth.js";
import { timeStretchSamples } from "../src/host/baby-sound-sampler.js";
import { wsolaStretch } from "../src/host/baby-sound-stretch.js";
import { detectTransients } from "../src/host/baby-sound-transients.js";
import { analyseSamples, renderBabyScore } from "../src/host/baby-sound-render.js";
import type { HostGrants } from "../src/host/runner.js";

const granted = (): HostGrants => ({ allowedCapabilities: new Set(["audio.render_wav"]), maxActions: 10, maxPayloadBytes: 1_000_000 });
const outUrl = (name: string) => new URL(`../../examples/baby/sound/${name}`, import.meta.url);
const SR = 22050;

function medianIoi(onsets: number[]): number | null {
  if (onsets.length < 3) return null;
  const iois: number[] = [];
  for (let i = 1; i < onsets.length; i++) iois.push(onsets[i]! - onsets[i - 1]!);
  iois.sort((a, b) => a - b);
  return iois[iois.length >> 1]!;
}

function meanPeakAround(x: ArrayLike<number>, onsets: number[]): number {
  if (onsets.length === 0) return 0;
  let sum = 0;
  for (const on of onsets) {
    let p = 0;
    for (let i = Math.max(0, on - 300); i < Math.min(x.length, on + 300); i++) p = Math.max(p, Math.abs(x[i]!));
    sum += p;
  }
  return sum / onsets.length;
}

test("FRONTIER study A — Unmixing Machine: HPSS splits a rendered funk mix into harmonic + percussive stems", () => {
  const { score } = velvetFunkScore();
  const r = renderBabyScore(score, granted(), { sampleRate: SR, maxSeconds: 30 });
  assert.equal(r.clippedSamples, 0);
  assert.ok(r.peak > 0.03);

  const hp = separateHpss(r.samples, { fftSize: 4096, masking: "soft" });
  assert.ok(hp.reconstructionError < 1e-9, `reconstruction error ${hp.reconstructionError}`);
  assert.ok(hp.peak > 0);

  const mixA = analyseSamples(r.samples, SR, r.clippedSamples);
  const harmA = analyseSamples(hp.harmonic, SR);
  const percA = analyseSamples(hp.percussive, SR);
  // Onset counts via the project's own detector (bounded, deterministic):
  // recorded as diagnostics only. Note attacks legitimately appear in both
  // stems, so raw onset counts are not asserted; the crest-factor split
  // below is the discriminating measurement.
  const onsetOpts = { minGapFrames: 500, maxTransients: 128 } as const;
  const harmTransient = detectTransients(hp.harmonic, onsetOpts).length;
  const percTransient = detectTransients(hp.percussive, onsetOpts).length;
  const mixTransient = detectTransients(r.samples, onsetOpts).length;
  // Percussive stem is spikier: higher crest factor (peak/rms in dB).
  const harmCrest = Number(harmA.metrics.crestFactorDb?.value ?? 0);
  const percCrest = Number(percA.metrics.crestFactorDb?.value ?? 0);
  assert.ok(percCrest > harmCrest,
    `percussive crest ${percCrest.toFixed(1)}dB should exceed harmonic ${harmCrest.toFixed(1)}dB (rms ${Number(harmA.metrics.rms?.value ?? 0).toFixed(4)}/${Number(percA.metrics.rms?.value ?? 0).toFixed(4)}, peaks ${Number(harmA.metrics.peak?.value ?? 0).toFixed(3)}/${Number(percA.metrics.peak?.value ?? 0).toFixed(3)})`);
  // Energy is split, not annihilated: both stems carry audible signal.
  assert.ok(Number(harmA.metrics.rms?.value ?? 0) > 0.001, `harmonic rms ${harmA.metrics.rms?.value}`);
  assert.ok(Number(percA.metrics.rms?.value ?? 0) > 0.001, `percussive rms ${percA.metrics.rms?.value}`);

  const meanShare = hp.harmonicSharePerFrame.reduce((s, v, i) => s + (hp.frameEnergy[i]! > 0 ? v : 0), 0)
    / Math.max(1, hp.harmonicSharePerFrame.filter((_, i) => hp.frameEnergy[i]! > 0).length);
  assert.ok(meanShare > 0.05 && meanShare < 0.95, `mean harmonic share ${meanShare.toFixed(3)} should be a real split`);

  writeFileSync(outUrl("frontier_unmix_harmonic.wav"), encodeWavPcm16(hp.harmonic, SR).wav);
  writeFileSync(outUrl("frontier_unmix_percussive.wav"), encodeWavPcm16(hp.percussive, SR).wav);
  writeFileSync(outUrl("frontier_unmix_metrics.json"), JSON.stringify({
    study: "unmixing-machine", source: "velvetFunkScore", sampleRate: SR,
    fftSize: hp.fftSize, hopSize: hp.hopSize,
    reconstructionError: hp.reconstructionError,
    meanHarmonicShareActive: meanShare,
    transients: { mix: mixTransient, harmonic: harmTransient, percussive: percTransient },
    crestFactorDb: { harmonic: harmCrest, percussive: percCrest },
    rms: { mix: mixA.metrics.rms?.value ?? 0, harmonic: harmA.metrics.rms?.value ?? 0, percussive: percA.metrics.rms?.value ?? 0 },
    centroidHz: { mix: mixA.metrics.spectralCentroidHz?.value ?? 0, harmonic: harmA.metrics.spectralCentroidHz?.value ?? 0, percussive: percA.metrics.spectralCentroidHz?.value ?? 0 },
  }, null, 2));
});

test("FRONTIER study B — Elastic Time: WSOLA stretches a rendered groove with the onset grid intact", () => {
  const { score } = velvetFunkScore();
  const r = renderBabyScore(score, granted(), { sampleRate: SR, maxSeconds: 30 });
  const factor = 1.5;

  const wsola = wsolaStretch(r.samples, factor, { window: 1024, tolerance: 128 });
  const ola = timeStretchSamples(r.samples, factor);
  assert.equal(wsola.samples.length, Math.ceil(r.samples.length * factor));

  const detectorOpts = { minGapFrames: 1000, maxTransients: 128 } as const;
  const rawOnsets = detectTransients(r.samples, detectorOpts);
  const wsolaOnsets = detectTransients(wsola.samples, detectorOpts);
  const olaOnsets = detectTransients(ola, detectorOpts);
  const rawIoi = medianIoi(rawOnsets);
  const wsolaIoi = medianIoi(wsolaOnsets);
  const olaIoi = medianIoi(olaOnsets);
  assert.ok(rawIoi !== null && wsolaIoi !== null && olaIoi !== null, `onsets raw ${rawOnsets.length}, wsola ${wsolaOnsets.length}, ola ${olaOnsets.length}`);
  assert.ok(Math.abs(wsolaIoi! - rawIoi! * factor) < rawIoi! * 0.05, `WSOLA IOI ${wsolaIoi} vs expected ${rawIoi! * factor}`);
  assert.ok(Math.abs(olaIoi! - rawIoi! * factor) < rawIoi! * 0.05, `OLA IOI ${olaIoi} vs expected ${rawIoi! * factor}`);

  const wsolaPeak = meanPeakAround(wsola.samples, wsolaOnsets);
  const olaPeak = meanPeakAround(ola, olaOnsets);

  writeFileSync(outUrl("frontier_elastic_time_15x.wav"), encodeWavPcm16(wsola.samples, SR).wav);
  writeFileSync(outUrl("frontier_elastic_time_metrics.json"), JSON.stringify({
    study: "elastic-time", source: "velvetFunkScore", sampleRate: SR, factor,
    medianIoiSamples: { raw: rawIoi, wsola: wsolaIoi, ola: olaIoi },
    onsetPeakAround: { wsola: wsolaPeak, ola: olaPeak },
    meanAlignmentOffset: wsola.meanAlignmentOffset,
    window: wsola.window, tolerance: wsola.tolerance,
  }, null, 2));
});
