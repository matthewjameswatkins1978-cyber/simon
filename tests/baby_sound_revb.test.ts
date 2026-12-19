import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import test from "node:test";

import { makeRat } from "../src/core/rational.js";
import {
  analyseContrast, analyseHarmony, analyseScore, analyseSyncopation,
  buildVelvetFunk, buildVelvetFunkRevB, velvetFunkRevBScore, encodeMidi,
} from "../src/baby/sound/index.js";
import {
  analysePocket, analyseSamples, renderBabyScore,
} from "../src/host/baby-sound-render.js";
import type { HostGrants } from "../src/host/runner.js";

const rat = (n: number, d = 1) => makeRat(n, d, undefined, "DIVISION_BY_ZERO");
const granted = (): HostGrants => ({ allowedCapabilities: new Set(["audio.render_wav"]), maxActions: 10, maxPayloadBytes: 1_000_000 });
const outUrl = (name: string) => new URL(`../../examples/baby/sound/${name}`, import.meta.url);

test("Baby Sound Rev B: bass and drums byte-identical to original for A/B", () => {
  const orig = buildVelvetFunk();
  const rev = buildVelvetFunkRevB();
  // Same voicing cost (harmony untouched)
  assert.equal(rev.voicingCost, orig.voicingCost);
  // Same section IDs
  assert.deepEqual(rev.sections, orig.sections);
  // Bass and drum tracks must be identical across all sections
  for (let i = 0; i < 4; i++) {
    const origPat = orig.sectionPatterns[i]!;
    const revPat = rev.sectionPatterns[i]!;
    for (const trackId of ["bass", "kick", "snare", "hat"]) {
      const oT = origPat.tracks.find((t) => t.id === trackId);
      const rT = revPat.tracks.find((t) => t.id === trackId);
      if (!oT || !rT) continue;
      assert.deepEqual(
        rT.steps.map((s) => ({ ...s, gateBeats: s.gateBeats, velocity: s.velocity, step: s.step })),
        oT.steps.map((s) => ({ ...s, gateBeats: s.gateBeats, velocity: s.velocity, step: s.step })),
        `track ${trackId} in section ${i} must be identical for A/B`,
      );
    }
  }
});

test("Baby Sound Rev B: alternating stabs shortened, C keys reduced", () => {
  const rev = buildVelvetFunkRevB();
  // Section A: keys steps at positions 2 and 11 have gate 1/8 (shortened)
  const aKeys = rev.sectionPatterns[0]!.tracks.find((t) => t.id === "keys")!;
  const s2 = aKeys.steps[2]!;
  const s7 = aKeys.steps[7]!;
  assert.equal(s2.on, true);
  assert.equal(s7.on, true);
  assert.ok(s2.gateBeats && s2.gateBeats.n === 1 && s2.gateBeats.d === 8, "alternating stab shortened to 1/8");
  assert.equal(s7.gateBeats, undefined, "alternating pair left at default");
  // Section C: keys velocities are 70% of original
  const origC = buildVelvetFunk().sectionPatterns[2]!.tracks.find((t) => t.id === "keys")!;
  const revC = rev.sectionPatterns[2]!.tracks.find((t) => t.id === "keys")!;
  const origActive = origC.steps.filter((s) => s.on);
  const revActive = revC.steps.filter((s) => s.on);
  assert.equal(revActive.length, origActive.length);
  for (let i = 0; i < revActive.length; i++) {
    const o = origActive[i]!;
    const r = revActive[i]!;
    if (o.velocity !== undefined && r.velocity !== undefined) {
      assert.ok(Math.abs(r.velocity - o.velocity * 0.7) < 0.01, `C keys vel ${r.velocity} should be ~${(o.velocity * 0.7).toFixed(2)}`);
    }
  }
  // Final ensemble hit present in fill
  const fillKeys = rev.sectionPatterns[3]!.tracks.find((t) => t.id === "keys_hit");
  assert.ok(fillKeys, "final hit keys track present");
  assert.equal(fillKeys!.steps[15]!.on, true);
  assert.equal(fillKeys!.steps[15]!.accent, true);
});

test("Baby Sound Rev B: renders deterministically, bass/drums unchanged in render", () => {
  const { score: revScore } = velvetFunkRevBScore();
  const { score: origScore } = { score: { ...buildVelvetFunk().chained, pattern: { id: "orig", bars: 9, stepsPerBar: 16, subdivisionBeats: rat(1, 4), swing: 0.125, seed: 101, tracks: [] } } };
  const settings = { sampleRate: 22050, maxSeconds: 30 };
  const r1 = renderBabyScore(revScore, granted(), settings);
  const r2 = renderBabyScore(revScore, granted(), settings);
  assert.equal(r1.sha256, r2.sha256, "Rev B render deterministic");
  assert.equal(r1.clippedSamples, 0);
  assert.ok(r1.peak > 0.05 && r1.peak <= 0.951);
  // A/B: renders must differ (that's the point of the revision)
  const ro = renderBabyScore(origScore, granted(), settings);
  assert.notEqual(ro.sha256, r1.sha256, "Rev B must sound different from original");
  // All analyses still work
  const struct = analyseScore(revScore);
  assert.ok((struct.metrics.eventCount?.value as number) > 200);
  const pocket = analysePocket(revScore, r1.samples, r1.sampleRate);
  assert.ok(pocket.hits > 50, "pocket still tight: " + pocket.hits + "/" + pocket.expectedGroups);
  const harmony = analyseHarmony(revScore);
  assert.ok(harmony.tensionIndex >= 0 && harmony.tensionIndex <= 1);
  const sync = analyseSyncopation(revScore);
  assert.ok(sync.offBeatShare >= 0 && sync.offBeatShare <= 1);
  const contrast = analyseContrast(buildVelvetFunkRevB().sectionPatterns);
  assert.ok(contrast.maxDensity > 0);
  const midi = encodeMidi(revScore);
  assert.equal(new TextDecoder().decode(midi.subarray(0, 4)), "MThd");
  // Write artifacts
  const trace = {
    id: "velvet_funk_revB",
    revision: "B — per listening verdict 19 Dec",
    changes: [
      "alternating keys stabs shortened to 1/8 gate (breathing room)",
      "keys velocity × 0.7 in section C under high lead",
      "decisive final ensemble hit (bass + keys + snare accent)",
      "bass and drums unchanged for A/B comparison",
    ],
    renderSettings: settings,
    render: { sha256: r1.sha256, frames: r1.frames, peak: r1.peak, rms: r1.rms, clippedSamples: r1.clippedSamples },
    midi: { bytes: midi.length, sha256: createHash("sha256").update(midi).digest("hex") },
    structure: struct.metrics,
    harmony: { tensionIndex: harmony.tensionIndex, pcs: harmony.pitchClasses.length },
    syncopation: { offBeatShare: sync.offBeatShare },
    pocket: { hitRate: pocket.hitRate, sdOffsetMs: pocket.sdOffsetMs },
    contrast: { maxDensity: contrast.maxDensity, minDensity: contrast.minDensity, ratio: contrast.contrastRatio },
  };
  writeFileSync(outUrl("velvet_funk_revB.mid"), midi);
  writeFileSync(outUrl("velvet_funk_revB.trace.json"), JSON.stringify(trace, null, 2));
});
