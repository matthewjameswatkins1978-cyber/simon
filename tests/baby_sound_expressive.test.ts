import assert from "node:assert/strict";
import test from "node:test";

import { makeRat } from "../src/core/rational.js";
import {
  articulationToId, expressiveToUmp, makeControlEvent, makeNoteEvent,
  resolveOverlaps, sortExpressiveEvents, type ExpressiveEvent,
} from "../src/baby/sound/expressive.js";
import { decodeMcf, encodeMcf } from "../src/baby/sound/mcf.js";

const rat = (n: number, d = 1) => makeRat(n, d, undefined, "DIVISION_BY_ZERO");

test("Baby Sound expressive: note events round-trip with full fidelity", () => {
  const e = makeNoteEvent({
    onset: rat(1, 4), duration: rat(1, 2), note: 60,
    velocity: 65535, releaseVelocity: 32768,
    pitchBend: 0x80000000, pressure: 43210,
    articulation: "staccato", tuningCents: -50,
    expression: 0xDEADBEEF, group: 3, channel: 7, order: 1,
  });
  assert.equal(e.velocity, 65535);
  assert.equal(e.releaseVelocity, 32768);
  assert.equal(e.pressure, 43210);
  assert.equal(e.articulation, "staccato");
  assert.equal(e.tuningCents, -50);
  assert.equal(e.expression, 0xDEADBEEF);
  assert.equal(e.group, 3);
  assert.equal(e.channel, 7);
  assert.equal(articulationToId("staccato"), 2);
});

test("Baby Sound expressive: invalid events fail closed", () => {
  assert.throws(() => makeNoteEvent({ onset: rat(0, 1), duration: rat(0, 1), note: 60 }), /duration/);
  assert.throws(() => makeNoteEvent({ onset: rat(0, 1), duration: rat(1, 4), note: 128 }), /note/);
  assert.throws(() => makeNoteEvent({ onset: rat(0, 1), duration: rat(1, 4), note: 60, velocity: 70000 }), /velocity/);
  assert.throws(() => makeNoteEvent({ onset: rat(0, 1), duration: rat(1, 4), note: 60, articulation: "bogus" as never }), /articulation/);
  assert.throws(() => makeControlEvent({ onset: rat(0, 1), controller: 128, value: 0 }), /controller/);
  assert.throws(() => makeControlEvent({ onset: rat(0, 1), controller: 7, value: 0x100000000 }), /value/);
});

test("Baby Sound expressive: deterministic ordering with ties", () => {
  const events: ExpressiveEvent[] = [
    makeNoteEvent({ onset: rat(1, 2), duration: rat(1, 4), note: 60, order: 1 }),
    makeNoteEvent({ onset: rat(1, 2), duration: rat(1, 4), note: 62, order: 0 }),
    makeControlEvent({ onset: rat(1, 2), controller: 7, value: 0, order: 2 }),
    makeNoteEvent({ onset: rat(0, 1), duration: rat(1, 4), note: 55 }),
  ];
  const sorted = sortExpressiveEvents(events);
  assert.equal(sorted[0]!.kind, "note"); // onset 0
  assert.equal(sorted[1]!.kind, "control"); // onset 1/2, controls before notes
  if (sorted[2]!.kind === "note") assert.equal((sorted[2] as { note: number }).note, 62); // order 0 before order 1
  if (sorted[3]!.kind === "note") assert.equal((sorted[3] as { note: number }).note, 60);
});

test("Baby Sound expressive: overlapping same-note truncates earlier event", () => {
  const events: ExpressiveEvent[] = [
    makeNoteEvent({ onset: rat(0, 1), duration: rat(4, 1), note: 60 }),
    makeNoteEvent({ onset: rat(1, 1), duration: rat(2, 1), note: 60 }),
  ];
  const resolved = resolveOverlaps(events);
  const notes = resolved.filter((e) => e.kind === "note");
  assert.equal(notes.length, 2);
  if (notes[0]!.kind === "note") {
    // First note truncated to end at second note's onset (beat 1)
    assert.equal(notes[0]!.duration.n, 1);
    assert.equal(notes[0]!.duration.d, 1);
  }
});

test("Baby Sound expressive: UMP conversion produces correct messages", () => {
  const events: ExpressiveEvent[] = [
    makeNoteEvent({ onset: rat(0, 1), duration: rat(1, 4), note: 60, velocity: 48000, pressure: 10000 }),
    makeControlEvent({ onset: rat(0, 1), controller: 7, value: 0xDEADBEEF }),
    makeNoteEvent({ onset: rat(1, 2), duration: rat(1, 4), note: 62, pitchBend: 0x90000000 }),
  ];
  const ump = expressiveToUmp(events);
  // Event 1: noteOn + polyPressure + noteOff
  // Event 2: controlChange
  // Event 3: noteOn (with attribute) + noteOff + pitchBend
  const kinds = ump.map((m) => m.kind);
  assert.ok(kinds.includes("noteOn"), "has noteOn");
  assert.ok(kinds.includes("noteOff"), "has noteOff");
  assert.ok(kinds.includes("controlChange"), "has controlChange");
  assert.ok(kinds.includes("polyPressure"), "has polyPressure");
  assert.ok(kinds.includes("pitchBend"), "has pitchBend");
});

test("Baby Sound MCF: encode/decode round-trip preserves events", () => {
  const events = [
    { deltaTicks: 0, words: [0x20950000, 0x3C000000] }, // dummy Note On
    { deltaTicks: 240, words: [0x20850000, 0x3C000000] }, // dummy Note Off
    { deltaTicks: 0, words: [0x20B50000, 0x4A000000, 0xDEADBEEF] }, // CC
  ];
  const encoded = encodeMcf(events);
  const decoded = decodeMcf(encoded);
  assert.equal(decoded.format, 2);
  assert.equal(decoded.ppq, 480);
  assert.equal(decoded.events.length, 3);
  assert.deepEqual(decoded.events[0]!.words, [0x20950000, 0x3C000000]);
  assert.deepEqual(decoded.events[1]!.words, [0x20850000, 0x3C000000]);
  assert.deepEqual(decoded.events[2]!.words, [0x20B50000, 0x4A000000, 0xDEADBEEF]);
  assert.equal(decoded.events[0]!.deltaTicks, 0);
  assert.equal(decoded.events[1]!.deltaTicks, 240);
});

test("Baby Sound MCF: malformed data fails closed", () => {
  assert.throws(() => decodeMcf(new Uint8Array(5)), /too small|at least/);
  assert.throws(() => decodeMcf(new Uint8Array([0x58, 0x58, 0x58, 0x58, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])), /RMID/);
  assert.throws(() => encodeMcf([{ deltaTicks: -1, words: [0] }]), /deltaTicks/);
  assert.throws(() => encodeMcf([{ deltaTicks: 0, words: [] }]), /words/);
});
