import assert from "node:assert/strict";
import test from "node:test";

import { makeRat } from "../src/core/rational.js";
import { analyseHarmony, buildScore, type BabyPattern } from "../src/baby/sound/index.js";
import { velvetFunkScore, tapeBreakScore, glassFieldScore } from "../src/baby/sound/index.js";

const rat = (n: number, d = 1) => makeRat(n, d, undefined, "DIVISION_BY_ZERO");
const triadScore = (steps: readonly number[], tuning: string) => {
  const pattern: BabyPattern = {
    id: "h", bars: 1, stepsPerBar: 4, subdivisionBeats: rat(1, 4), swing: 0, seed: 1,
    tracks: [{
      id: "k", presetId: "keys_soft_square", kind: "synth", lengthSteps: 4,
      steps: steps.map((s, i) => (i < 4 ? { on: true as const, step: s, velocity: 0.7 } : { on: false as const })),
      channel: 0,
    }],
  };
  return buildScore(pattern, tuning, rat(100, 1));
};

test("Baby Sound harmony: major triads are tension-free in 12-EDO and 19-EDO", () => {
  const c = analyseHarmony(triadScore([0, 4, 7, 0], "12-edo"));
  assert.deepEqual(c.pitchClasses, [0, 4, 7]);
  assert.deepEqual(c.intervalClasses, [0, 0, 0, 1, 1, 1, 0]); // ic0..ic6
  assert.equal(c.totalPairs, 3);
  assert.equal(c.tensionIndex, 0);
  const g = analyseHarmony(triadScore([0, 6, 11, 0], "19-edo"));
  assert.equal(g.octaveSteps, 19);
  assert.equal(g.tensionIndex, 0);
});

test("Baby Sound harmony: chromatic clusters score high tension", () => {
  const h = analyseHarmony(triadScore([0, 1, 2, 3], "12-edo"));
  assert.deepEqual(h.pitchClasses, [0, 1, 2, 3]);
  assert.ok(h.tensionIndex >= 0.5, "cluster tension=" + h.tensionIndex);
  const single = analyseHarmony(triadScore([5, 5, 5, 5], "12-edo"));
  assert.deepEqual(single.pitchClasses, [5]);
  assert.equal(single.totalPairs, 0);
  assert.equal(single.tensionIndex, 0);
});

test("Baby Sound harmony: demo scores analyse deterministically with bounded pairs", () => {
  for (const [name, score] of [
    ["funk", velvetFunkScore().score],
    ["tape", tapeBreakScore().score],
    ["glass", glassFieldScore().score],
  ] as const) {
    const a = analyseHarmony(score);
    const b = analyseHarmony(score);
    assert.deepEqual(a, b, name + " harmony must be deterministic");
    assert.ok(a.tensionIndex >= 0 && a.tensionIndex <= 1, name);
    assert.ok(a.totalPairs <= 120 * 119 / 2, name + " pairs bounded");
  }
  const funk = analyseHarmony(velvetFunkScore().score);
  const glass = analyseHarmony(glassFieldScore().score);
  assert.equal(glass.octaveSteps, 19);
  assert.ok(funk.pitchClasses.length >= 7, "jazz turnaround touches many pcs: " + funk.pitchClasses.length);
});

test("Baby Sound harmony: non-EDO tunings fail closed", () => {
  const s = triadScore([0, 4, 7, 0], "12-edo");
  assert.throws(() => analyseHarmony({ ...s, tuning: "just" }), /explicit <steps>-edo/);
  assert.throws(() => analyseHarmony({ ...s, tuning: "" }), /explicit <steps>-edo/);
});
