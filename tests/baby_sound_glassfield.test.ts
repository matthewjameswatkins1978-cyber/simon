import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import test from "node:test";

import { readFileSync } from "node:fs";
import { check } from "../src/core/checker.js";
import { AUDIO_RENDER_MANIFEST } from "../src/host/audio-capabilities.js";
import {
  analyseContrast, analyseHarmony, analyseScore, analyseSyncopation, BABY_SOUND_CONTRIBUTION, buildGlassField, encodeMidi,
  GLASS_FIELD_TUNING, glassFieldScore, glassSeedScore,
} from "../src/baby/sound/index.js";
import { createSamplerBank, renderGranularCloud, timeStretchSamples } from "../src/host/baby-sound-sampler.js";
import { analysePocket, analyseSamples, renderBabyScore } from "../src/host/baby-sound-render.js";
import type { HostGrants } from "../src/host/runner.js";
import { STD_PATTERN } from "../src/stdlib/pattern.js";

const granted2 = (): HostGrants => ({ allowedCapabilities: new Set(["audio.render_wav"]), maxActions: 10, maxPayloadBytes: 1_000_000 });
const outUrl2 = (name: string) => new URL(`../../examples/baby/sound/${name}`, import.meta.url);
const SR = 22050;
const SPB = 60 / 72;

test("Baby Sound SOUND-002: Glass Field is 19-EDO, structured, and deterministic", () => {
  const a = buildGlassField();
  const b = buildGlassField();
  assert.deepEqual(a, b, "composition must be deterministic");
  assert.deepEqual(a.sections, ["glass_A", "glass_B", "glass_C"]);
  assert.deepEqual([a.chained.totalBeats.n, a.chained.totalBeats.d], [32, 1], "8 bars x 4 beats");
  assert.equal(a.chained.tuning, GLASS_FIELD_TUNING);
  assert.ok(a.voicingCost > 0);
  const inWindow = (lo: number, hi: number) => a.chained.events.filter((e) => {
    const beat = e.onset.n / e.onset.d;
    return beat >= lo && beat < hi;
  });
  // B section: bells rest entirely (space for the stretched seed + grains).
  assert.equal(inWindow(16, 24).filter((e) => e.trackId === "bells").length, 0, "bells must rest in B");
  assert.ok(inWindow(16, 24).filter((e) => e.trackId === "pad").length > 0, "pad carries B");
  // C section: bells return a fourth higher (development, not repetition).
  const leadMax = (evs: { step: number }[]) => Math.max(...evs.filter((e) => "trackId" in e && (e as { trackId: string }).trackId === "bells").map((e) => e.step));
  assert.ok(leadMax(inWindow(24, 32)) > leadMax(inWindow(0, 16)), "C bells a fourth above A");
  // No drums anywhere in this piece.
  assert.equal(a.chained.events.filter((e) => e.trackId === "kick" || e.trackId === "snare" || e.trackId === "hat").length, 0);
});

test("Baby Sound SOUND-002: Glass Field self-sampling render with artifacts", () => {
  const plan = buildGlassField();
  const { bank, addSlot } = createSamplerBank();
  const seedScore = glassSeedScore().score;
  const seedRender = renderBabyScore(seedScore, granted2(), { sampleRate: SR, maxSeconds: 10 });
  assert.equal(seedRender.clippedSamples, 0);
  addSlot({ id: "glass_stretch", sampleRate: SR, channels: 1, samples: timeStretchSamples(seedRender.samples, plan.stretchFactor) });
  addSlot({
    id: "glass_grains", sampleRate: SR, channels: 1,
    samples: renderGranularCloud(seedRender.samples, { outFrames: Math.floor(plan.grainBeats * SPB * SR), seed: 31337, rate: 0.9 }),
  });
  const voices = [
    { slotId: "glass_stretch", startFrame: Math.floor(16 * SPB * SR), rate: 1, gain: 0.3 },
    { slotId: "glass_grains", startFrame: 0, rate: 1, gain: 0.14 },
  ];
  const { score } = glassFieldScore();
  const settings = { sampleRate: SR, maxSeconds: 30, samplerBank: bank, samplerVoices: voices };
  const r1 = renderBabyScore(score, granted2(), settings);
  const r2 = renderBabyScore(score, granted2(), settings);
  assert.equal(r1.sha256, r2.sha256, "render must be deterministic");
  assert.equal(r1.clippedSamples, 0);
  assert.ok(r1.peak > 0.03 && r1.peak <= 0.951 && r1.rms > 0);
  const struct = analyseScore(score);
  assert.ok((struct.metrics.eventCount?.value as number) > 10, "sparse but non-empty");
  const rendered = analyseSamples(r1.samples, r1.sampleRate, r1.clippedSamples);
  assert.ok(rendered.uncertainty.some((u) => u.includes("not hearing")));
  const midi = encodeMidi(score);
  assert.equal(new TextDecoder().decode(midi.subarray(0, 4)), "MThd");
  const midiSha = createHash("sha256").update(midi).digest("hex");
  const trace = {
    id: "glass_field",
    sections: plan.sections,
    tempoBpm: "72/1",
    totalBeats: "32/1",
    tuning: GLASS_FIELD_TUNING,
    voicingCost: plan.voicingCost,
    synthEvents: score.events.length,
    selfSampling: {
      seedRenderSha: seedRender.sha256,
      seedFrames: seedRender.frames,
      stretch: { factor: plan.stretchFactor, atBeat: "16/1" },
      grains: { seed: 31337, rate: 0.9, beats: plan.grainBeats },
    },
    renderSettings: { sampleRate: SR, maxSeconds: 30 },
    render: {
      sha256: r1.sha256, frames: r1.frames, peak: r1.peak, rms: r1.rms,
      clippedSamples: r1.clippedSamples, gainReductionDb: r1.gainReductionDb,
      polyphonyPeak: r1.polyphonyPeak, wavBytes: r1.wavBytes,
    },
    midi: { bytes: midi.length, sha256: midiSha },
    structure: struct.metrics,
    pocket: analysePocket(score, r1.samples, SR),
    arrangement: analyseContrast(plan.sectionPatterns),
    syncopation: analyseSyncopation(score),
    harmony: analyseHarmony(score),
    renderedAnalysis: rendered.metrics,
    uncertainty: rendered.uncertainty,
  };
  writeFileSync(outUrl2("glass_field.mid"), midi);
  writeFileSync(outUrl2("glass_field.trace.json"), JSON.stringify(trace, null, 2));
});

test("Baby Sound SOUND-002: Glass Field Simon example parses against baby.sound library", () => {
  const src = readFileSync(new URL("../../examples/baby/sound/glass_field.simon", import.meta.url), "utf8");
  const lib = BABY_SOUND_CONTRIBUTION.pureLibraries[0]!;
  const checked = check(src, { manifest: AUDIO_RENDER_MANIFEST, libraries: [lib, STD_PATTERN] });
  assert.equal(checked.status, "valid", JSON.stringify(checked).slice(0, 600));
});
