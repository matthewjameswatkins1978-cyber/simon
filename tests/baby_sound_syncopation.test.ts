import assert from "node:assert/strict";
import test from "node:test";

import { makeRat, type RatValue } from "../src/core/rational.js";
import { analyseSyncopation, buildScore, type BabyPattern } from "../src/baby/sound/index.js";
import { velvetFunkScore, tapeBreakScore, glassFieldScore } from "../src/baby/sound/index.js";

const rat = (n: number, d = 1): RatValue => makeRat(n, d, undefined, "DIVISION_BY_ZERO");
const gridScore = (hits: readonly number[]): ReturnType<typeof buildScore> => {
  const pattern: BabyPattern = {
    id: "s", bars: 1, stepsPerBar: 16, subdivisionBeats: rat(1, 4), swing: 0, seed: 5,
    tracks: [{
      id: "d", presetId: "drum_kick", kind: "drums", lengthSteps: 16,
      steps: Array.from({ length: 16 }, (_, i) => (hits.includes(i) ? { on: true as const, velocity: 0.9 } : { on: false as const })),
      channel: 9,
    }],
  };
  return buildScore(pattern, "12-edo", rat(100, 1));
};

test("Baby Sound syncopation: straight quarters score 0, off-16ths score 1", () => {
  const straight = analyseSyncopation(gridScore([0, 4, 8, 12]));
  assert.equal(straight.stepsPerBeat, 4);
  assert.equal(straight.totalEvents, 4);
  assert.equal(straight.offBeatShare, 0);
  const off = analyseSyncopation(gridScore([2, 6, 10, 14]));
  assert.equal(off.offBeatShare, 1);
  const mixed = analyseSyncopation(gridScore([0, 2, 4, 6]));
  assert.equal(mixed.offBeatShare, 0.5);
});

test("Baby Sound syncopation: groove push within half a step stays on-beat", () => {
  const pushed: BabyPattern = {
    id: "p", bars: 2, stepsPerBar: 4, subdivisionBeats: rat(1, 4), swing: 0, seed: 5,
    tracks: [{
      id: "d", presetId: "drum_kick", kind: "drums", lengthSteps: 8,
      steps: [
        { on: true, velocity: 0.9, microtiming: rat(1, 96) },
        { on: false },
        { on: false },
        { on: false },
        { on: true, velocity: 0.9, microtiming: rat(-1, 96) },
        { on: false },
        { on: false },
        { on: false },
      ],
      channel: 9,
    }],
  };
  const r = analyseSyncopation(buildScore(pushed, "12-edo", rat(100, 1)));
  assert.equal(r.offBeatShare, 0, "1/96 push is within half a 1/4-beat step");
});

test("Baby Sound syncopation: demos deterministic; non-integral grids fail closed", () => {
  for (const [name, s] of [
    ["funk", velvetFunkScore().score],
    ["tape", tapeBreakScore().score],
    ["glass", glassFieldScore().score],
  ] as const) {
    const a = analyseSyncopation(s);
    const b = analyseSyncopation(s);
    assert.deepEqual(a, b, name + " deterministic");
    assert.ok(a.offBeatShare >= 0 && a.offBeatShare <= 1, name);
  }
  const funk = analyseSyncopation(velvetFunkScore().score);
  assert.ok(funk.offBeatShare > 0.3, "syncopated funk must read high: " + funk.offBeatShare);
  const weird: BabyPattern = {
    id: "w", bars: 1, stepsPerBar: 7, subdivisionBeats: rat(2, 3), swing: 0, seed: 5,
    tracks: [{
      id: "d", presetId: "drum_kick", kind: "drums", lengthSteps: 7,
      steps: Array.from({ length: 7 }, () => ({ on: true as const, velocity: 0.9 })),
      channel: 9,
    }],
  };
  assert.throws(() => analyseSyncopation(buildScore(weird, "12-edo", rat(100, 1))), /divide one beat evenly/);
});
