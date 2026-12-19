import assert from "node:assert/strict";
import test from "node:test";

import { analyseSamples, renderBabyScore } from "../src/host/baby-sound-render.js";
import { buildTapeBreak, tapeBreakScore, velvetFunkScore } from "../src/baby/sound/index.js";
import type { HostGrants } from "../src/host/runner.js";

const granted2 = (): HostGrants => ({ allowedCapabilities: new Set(["audio.render_wav"]), maxActions: 10, maxPayloadBytes: 1_000_000 });

const sine = (hz: number, sr: number, secs: number, gain = 0.5): Float64Array => {
  const n = Math.floor(secs * sr);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.sin(2 * Math.PI * hz * (i / sr)) * gain;
  return out;
};

test("Baby Sound SOUND-002 ears: band balance flags bass-heavy and bright signals honestly", () => {
  const sr = 22050;
  const bass = analyseSamples(sine(55, sr, 2), sr);
  assert.equal(bass.metrics.dominantBand?.value, "sub");
  assert.ok((bass.metrics.bandDominanceDb?.value as number) > 9);
  assert.ok(bass.warnings.some((w) => w.includes("masking risk")), JSON.stringify(bass.warnings));
  assert.ok(bass.uncertainty.some((u) => u.includes("not hearing") || u.includes("mix judgement")));

  const bright = analyseSamples(sine(8000, sr, 2), sr);
  assert.equal(bright.metrics.dominantBand?.value, "high");
  assert.ok(bright.warnings.some((w) => w.includes("masking risk")));

  const air = sine(1000, sr, 2);
  const mid = analyseSamples(air, sr);
  assert.equal(mid.metrics.dominantBand?.value, "mid");
});

test("Baby Sound SOUND-002 ears: both demos carry band metrics deterministically", () => {
  const sr = 22050;
  const { score: funk } = velvetFunkScore();
  const { score: tape } = tapeBreakScore();
  const rf = renderBabyScore(funk, granted2(), { sampleRate: sr, maxSeconds: 30 });
  const rt = renderBabyScore(tape, granted2(), { sampleRate: sr, maxSeconds: 30 });
  const af1 = analyseSamples(rf.samples, sr, rf.clippedSamples);
  const af2 = analyseSamples(rf.samples, sr, rf.clippedSamples);
  const at1 = analyseSamples(rt.samples, sr, rt.clippedSamples);
  assert.deepEqual(af1.metrics, af2.metrics, "ears must be deterministic");
  for (const rep of [af1, at1]) {
    for (const k of ["bandSubDb", "bandLowDb", "bandMidDb", "bandHighDb", "dominantBand", "bandDominanceDb"] as const) {
      assert.ok(rep.metrics[k] !== undefined, k);
    }
    assert.ok(typeof rep.metrics.dominantBand?.value === "string");
  }
  void buildTapeBreak;
});

test("Baby Sound SOUND-002 ears: invalid sample buffers fail closed", () => {
  assert.throws(() => analyseSamples("nope" as never, 22050), /Float64Array/);
  const bad = new Float64Array([0.1, Number.NaN]);
  assert.throws(() => analyseSamples(bad, 22050), /NON_FINITE|non-finite/);
});
