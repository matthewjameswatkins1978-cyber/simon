import assert from "node:assert/strict";
import test from "node:test";

import { makeRat } from "../src/core/rational.js";
import {
  makeNoteEvent, sortExpressiveEvents, analyseExpression,
  type ExpressiveEvent,
} from "../src/baby/sound/expressive.js";

const rat = (n: number, d = 1) => makeRat(n, d, undefined, "DIVISION_BY_ZERO");

test("Baby Sound expression: analysis describes articulation, pitch, dynamics", () => {
  const events: ExpressiveEvent[] = [
    makeNoteEvent({ onset: rat(0, 1), duration: rat(1, 4), note: 60, velocity: 32768, articulation: "legato" }),
    makeNoteEvent({ onset: rat(1, 4), duration: rat(1, 4), note: 62, velocity: 48000, articulation: "staccato", pitchBend: 0x90000000 }),
    makeNoteEvent({ onset: rat(1, 2), duration: rat(1, 4), note: 64, velocity: 16384, articulation: "vibrato", tuningCents: -25 }),
    makeNoteEvent({ onset: rat(3, 4), duration: rat(1, 4), note: 65, velocity: 65535, articulation: "accent", pressure: 32768 }),
  ];
  const report = analyseExpression(events);
  assert.equal(report.totalNotes, 4);
  assert.equal(report.pitchBendCount, 1);
  assert.equal(report.microtonalCount, 1);
  assert.equal(report.pressureCount, 1);
  assert.equal(report.articulationCounts.legato, 1);
  assert.equal(report.articulationCounts.staccato, 1);
  assert.equal(report.velocityRange.min, 16384);
  assert.equal(report.velocityRange.max, 65535);
  assert.equal(report.tuningCentsRange.min, -25);
  assert.ok(report.note.includes("pitch-bend"));
  assert.ok(report.note.includes("microtonal"));
});

test("Baby Sound expression: empty stream reports honestly", () => {
  const report = analyseExpression([]);
  assert.equal(report.totalNotes, 0);
  assert.equal(report.pitchBendCount, 0);
  assert.equal(report.microtonalCount, 0);
  assert.equal(report.velocityRange.min, 0xFFFF, "empty min is sentinel");
});

test("Baby Sound expression: deterministic", () => {
  const events: ExpressiveEvent[] = [
    makeNoteEvent({ onset: rat(0, 1), duration: rat(1, 4), note: 60, velocity: 32768, articulation: "legato" }),
    makeNoteEvent({ onset: rat(1, 4), duration: rat(1, 4), note: 62, velocity: 48000, articulation: "staccato" }),
  ];
  assert.deepEqual(analyseExpression(events), analyseExpression(events));
});
