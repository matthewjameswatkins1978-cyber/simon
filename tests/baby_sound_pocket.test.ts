import assert from "node:assert/strict";
import test from "node:test";

import { makeRat, type RatValue } from "../src/core/rational.js";
import type { BabyScore } from "../src/baby/sound/index.js";
import { analysePocket } from "../src/host/baby-sound-render.js";
import { velvetFunkScore, tapeBreakScore } from "../src/baby/sound/index.js";
import { renderBabyScore } from "../src/host/baby-sound-render.js";
import type { HostGrants } from "../src/host/runner.js";

const granted2 = (): HostGrants => ({ allowedCapabilities: new Set(["audio.render_wav"]), maxActions: 10, maxPayloadBytes: 1_000_000 });
const rat = (n: number, d = 1): RatValue => makeRat(n, d, undefined, "DIVISION_BY_ZERO");

const impulseScore = (beats: readonly number[], tempo: number): BabyScore => ({
  id: "click", tempoBpm: rat(tempo, 1), tuning: "12-edo",
  pattern: {
    id: "click", bars: 1, stepsPerBar: 4, subdivisionBeats: rat(1, 4),
    swing: 0, seed: 1, tracks: [],
  },
  events: beats.map((b, i) => ({
    trackId: "tick", presetId: "drum_rim", kind: "drums" as const,
    onset: rat(Math.round(b * 4), 4), duration: rat(1, 8), step: 0,
    velocity: 0.9, accent: true, ratchet: 1, channel: 9,
  })),
  totalBeats: rat(4, 1),
});

test("Baby Sound pocket: impulses land exactly with tight spread", () => {
  const sr = 22050;
  const score = impulseScore([0.5, 1.5, 2.5, 3.5], 120);
  const totalFrames = Math.floor(4 * 0.5 * sr);
  const samples = new Float64Array(totalFrames);
  for (const e of score.events) {
    const f = Math.floor((e.onset.n / e.onset.d) * 0.5 * sr);
    samples[f] = 0.9;
  }
  const p = analysePocket(score, samples, sr);
  assert.equal(p.expectedGroups, 4);
  assert.equal(p.hits, 4, JSON.stringify(p));
  assert.equal(p.hitRate, 1);
  assert.ok(p.maxAbsOffsetMs <= 25, "detection within one window: " + p.maxAbsOffsetMs);
  assert.ok(p.sdOffsetMs <= 12, "impulses share one pocket: " + p.sdOffsetMs);
});

test("Baby Sound pocket: misses and drum-less scores report honestly", () => {
  const sr = 22050;
  const score = impulseScore([0, 2], 120);
  const silent = new Float64Array(Math.floor(4 * 0.5 * sr));
  const p = analysePocket(score, silent, sr);
  assert.equal(p.hits, 0);
  assert.equal(p.misses, 2);
  assert.equal(p.hitRate, 0);
  const nodrums: BabyScore = { ...score, events: [] };
  const q = analysePocket(nodrums, silent, sr);
  assert.equal(q.expectedGroups, 0);
  assert.ok(q.note.includes("not applicable"));
  assert.throws(() => analysePocket(score, silent, sr, { toleranceSec: 0 }), /toleranceSec/);
  assert.throws(() => analysePocket(score, silent, 0), /sampleRate/);
});

test("Baby Sound pocket: Velvet Funk pocket is tight; sampler-led Tape Break scores N/A", () => {
  const sr = 22050;
  const { score } = velvetFunkScore();
  const r = renderBabyScore(score, granted2(), { sampleRate: sr, maxSeconds: 30 });
  const p = analysePocket(score, r.samples, sr);
  assert.ok(p.hits >= 60, "most onset groups found: " + p.hits + "/" + p.expectedGroups);
  assert.ok(p.hitRate >= 0.9, "hitRate=" + p.hitRate);
  assert.ok(p.sdOffsetMs <= 10, "tight pocket sdMs=" + p.sdOffsetMs);
  const { score: tape } = tapeBreakScore();
  const q = analysePocket(tape, r.samples, sr);
  assert.equal(q.expectedGroups, 0, "tape drums live in sampler voices, not score events");
});
