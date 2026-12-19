import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import test from "node:test";

import { readFileSync } from "node:fs";
import { check } from "../src/core/checker.js";
import { AUDIO_RENDER_MANIFEST } from "../src/host/audio-capabilities.js";
import { BABY_SOUND_CONTRIBUTION } from "../src/baby/sound/index.js";
import { STD_PATTERN } from "../src/stdlib/pattern.js";
import { makeRat } from "../src/core/rational.js";
import {
  analyseContrast, analyseHarmony, analyseScore, analyseSyncopation, buildVelvetFunk, encodeMidi, velvetFunkScore,
} from "../src/baby/sound/index.js";
import { analysePocket, analyseSamples, renderBabyScore } from "../src/host/baby-sound-render.js";
import type { HostGrants } from "../src/host/runner.js";

const rat = (n: number, d = 1) => makeRat(n, d, undefined, "DIVISION_BY_ZERO");
const granted = (): HostGrants => ({ allowedCapabilities: new Set(["audio.render_wav"]), maxActions: 10, maxPayloadBytes: 1_000_000 });
const outUrl = (name: string) => new URL(`../../examples/baby/sound/${name}`, import.meta.url);

test("Baby Sound SOUND-002: Velvet Funk arrangement shape and musical development", () => {
  const a = buildVelvetFunk();
  const b = buildVelvetFunk();
  assert.deepEqual(a, b, "composition must be deterministic");
  assert.deepEqual(a.sections, ["velvet_funk_A", "velvet_funk_B", "velvet_funk_C", "snare_fill_fill"]);
  assert.deepEqual([a.chained.totalBeats.n, a.chained.totalBeats.d], [36, 1], "9 bars x 4 beats");
  assert.ok(a.chained.events.length > 200, `events=${a.chained.events.length}`);
  assert.ok(a.voicingCost > 0, `voicingCost=${a.voicingCost}`);

  const inWindow = (lo: number, hi: number) => a.chained.events.filter((e) => {
    const beat = e.onset.n / e.onset.d;
    return beat >= lo && beat < hi;
  });
  const sectionA = inWindow(0, 16);
  const sectionB = inWindow(16, 24);
  // Breakdown B is deliberately sparse: fewer kick hits, no pad at all.
  const kickA = sectionA.filter((e) => e.trackId === "kick").length;
  const kickB = sectionB.filter((e) => e.trackId === "kick").length;
  assert.ok(kickB < kickA, `breakdown kick ${kickB} should be sparser than A ${kickA}`);
  assert.equal(sectionB.filter((e) => e.trackId === "pad").length, 0, "breakdown must leave space (no pad)");
  // Lead motif develops: C section plays the motif an octave above A.
  const leadMax = (evs: typeof sectionA) => Math.max(...evs.filter((e) => e.trackId === "lead").map((e) => e.step));
  const maxA = leadMax(sectionA);
  const maxC = leadMax(inWindow(24, 32));
  assert.ok(maxC > maxA, `lead should develop upward: A max ${maxA}, C max ${maxC}`);
});

test("Baby Sound SOUND-002: Velvet Funk renders deterministically with analysis and artifacts", () => {
  const { score } = velvetFunkScore();
  const settings = { sampleRate: 22050, maxSeconds: 30 };
  const r1 = renderBabyScore(score, granted(), settings);
  const r2 = renderBabyScore(score, granted(), settings);
  assert.equal(r1.sha256, r2.sha256, "render must be deterministic");
  assert.equal(r1.clippedSamples, 0, "headroom normalization must prevent clipping");
  assert.ok(r1.peak > 0.05 && r1.peak <= 0.951 && r1.rms > 0);
  assert.ok(r1.polyphonyPeak <= 16);

  const struct = analyseScore(score);
  assert.equal(struct.kind, "structure");
  assert.ok((struct.metrics.eventCount?.value as number) > 200);
  const rendered = analyseSamples(r1.samples, r1.sampleRate, r1.clippedSamples);
  assert.equal(rendered.kind, "render");
  assert.ok(rendered.uncertainty.some((u) => u.includes("not hearing")));

  const midi = encodeMidi(score);
  assert.equal(new TextDecoder().decode(midi.subarray(0, 4)), "MThd");
  const midiSha = createHash("sha256").update(midi).digest("hex");
  const trace = {
    id: score.id,
    sections: buildVelvetFunk().sections,
    tuning: score.tuning,
    tempoBpm: `${score.tempoBpm.n}/${score.tempoBpm.d}`,
    totalBeats: `${score.totalBeats.n}/${score.totalBeats.d}`,
    events: score.events.length,
    renderSettings: settings,
    render: {
      sha256: r1.sha256, frames: r1.frames, peak: r1.peak, rms: r1.rms,
      clippedSamples: r1.clippedSamples, gainReductionDb: r1.gainReductionDb,
      polyphonyPeak: r1.polyphonyPeak, wavBytes: r1.wavBytes,
    },
    midi: { bytes: midi.length, sha256: midiSha },
    structure: struct.metrics,
    harmony: analyseHarmony(score),
    pocket: analysePocket(score, r1.samples, settings.sampleRate),
    arrangement: analyseContrast(buildVelvetFunk().sectionPatterns),
    syncopation: analyseSyncopation(score),
    renderedAnalysis: rendered.metrics,
    uncertainty: rendered.uncertainty,
  };
  writeFileSync(outUrl("velvet_funk.mid"), midi);
  writeFileSync(outUrl("velvet_funk.trace.json"), JSON.stringify(trace, null, 2));
});

test("Baby Sound SOUND-002: Velvet Funk Simon example parses against baby.sound library", () => {
  const src = readFileSync(new URL("../../examples/baby/sound/velvet_funk.simon", import.meta.url), "utf8");
  const lib = BABY_SOUND_CONTRIBUTION.pureLibraries[0]!;
  const checked = check(src, { manifest: AUDIO_RENDER_MANIFEST, libraries: [lib, STD_PATTERN] });
  assert.equal(checked.status, "valid", JSON.stringify(checked).slice(0, 600));
});
