import assert from "node:assert/strict";
import test from "node:test";

import { makeRat, type RatValue } from "../src/core/rational.js";
import { analyseContrast, type BabyPattern } from "../src/baby/sound/index.js";

const rat = (n: number, d = 1): RatValue => makeRat(n, d, undefined, "DIVISION_BY_ZERO");
const sec = (id: string, hits: readonly number[]): BabyPattern => ({
  id, bars: 1, stepsPerBar: 8, subdivisionBeats: rat(1, 2), swing: 0, seed: 11,
  tracks: [{
    id: "d", presetId: "drum_kick", kind: "drums", lengthSteps: 8,
    steps: Array.from({ length: 8 }, (_, i) => (hits.includes(i) ? { on: true as const, velocity: 0.9 } : { on: false as const })),
    channel: 9,
  }],
});

test("Baby Sound contrast: dense vs sparse vs silent sections", () => {
  const dense = sec("A", [0, 1, 2, 3, 4, 5, 6, 7]);
  const sparse = sec("B", [0, 4]);
  const silent = sec("C", []);
  const c = analyseContrast([dense, sparse, silent]);
  assert.deepEqual(c.sections.map((s) => s.events), [8, 2, 0]);
  assert.ok(c.sections.every((s) => s.beats === 4), "1 bar x 8 steps x 1/2 beat");
  assert.deepEqual(c.sections.map((s) => s.densityPerBeat), [2, 0.5, 0]);
  assert.equal(c.sparsestId, "C");
  assert.equal(c.densestId, "A");
  assert.equal(c.contrastRatio, -1, "silent section is the documented maximum-contrast sentinel");
  assert.ok(c.note.includes("silent"));
  const c2 = analyseContrast([dense, sparse]);
  assert.equal(c2.contrastRatio, 4);
  assert.ok(c2.note.includes("4.00"));
});

test("Baby Sound contrast: deterministic, bounded, fail-closed", () => {
  const dense = sec("A", [0, 1, 2, 3, 4, 5, 6, 7]);
  const sparse = sec("B", [0, 4]);
  assert.deepEqual(analyseContrast([dense, sparse]), analyseContrast([dense, sparse]));
  assert.throws(() => analyseContrast([]), /1..64 patterns/);
  assert.throws(() => analyseContrast(new Array(65).fill(dense)), /1..64 patterns/);
});
