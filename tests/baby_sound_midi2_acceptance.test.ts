import assert from "node:assert/strict";
import test from "node:test";

import { makeRat } from "../src/core/rational.js";
import { makeNoteEvent, expressiveToUmp, sortExpressiveEvents } from "../src/baby/sound/expressive.js";
import { decodeExperimentalTimedUmp, encodeExperimentalTimedUmp } from "../src/baby/sound/mcf.js";
import { encodeUmp, encodeUmpStream } from "../src/host/baby-sound-midi2.js";

const rat = (n: number, d = 1) => makeRat(n, d, undefined, "DIVISION_BY_ZERO");

test("Baby Sound MIDI2: timing accuracy — rational onsets preserved through Standard UMP", () => {
  const onsets = [rat(0, 1), rat(1, 3), rat(1, 2), rat(5, 6), rat(1, 1)];
  const events = onsets.map((o, i) =>
    makeNoteEvent({
      onset: o,
      duration: rat(1, 4),
      note: 60 + i,
      velocity: 32768,
      channel: 0,
      order: i,
    }),
  );
  const sorted = sortExpressiveEvents(events);
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1]!;
    const b = sorted[i]!;
    assert.ok(a.onset.n * b.onset.d <= b.onset.n * a.onset.d, `sorted ${i}`);
  }
  const ump = expressiveToUmp(events, 480);
  const noteOns = ump.filter((m) => m.kind === "noteOn");
  assert.equal(noteOns.length, 5);
  const timedEvents = ump.map((m, i) => ({ deltaTicks: i * 480, words: encodeUmp(m) }));
  const decoded = decodeExperimentalTimedUmp(encodeExperimentalTimedUmp(timedEvents));
  assert.equal(decoded.events.length, timedEvents.length);
  for (let i = 0; i < timedEvents.length; i++) {
    assert.equal(decoded.events[i]!.deltaTicks, timedEvents[i]!.deltaTicks, `delta ${i}`);
    assert.deepEqual(decoded.events[i]!.words, timedEvents[i]!.words, `words ${i}`);
  }
});

test("Baby Sound MIDI2: resource bounds enforced", () => {
  const manyMsgs = Array.from({ length: 65537 }, (_, i) => ({
    kind: "midi1NoteOn" as const,
    group: 0,
    channel: 0,
    note: i % 128,
    velocity: 100,
  }));
  assert.throws(() => encodeUmpStream(manyMsgs), /65536/);
  assert.throws(
    () =>
      expressiveToUmp(
        Array.from({ length: 4097 }, (_, i) =>
          makeNoteEvent({
            onset: rat(i, 4),
            duration: rat(1, 4),
            note: 60,
            velocity: 32768,
          }),
        ),
        480,
      ),
    /maxEvents|4096/,
  );
  assert.throws(
    () => encodeExperimentalTimedUmp(Array.from({ length: 65537 }, (_, i) => ({ deltaTicks: i, words: [0x20903c64] }))),
    /65536/,
  );
  assert.throws(() => decodeExperimentalTimedUmp(new Uint8Array(5 * 1024 * 1024)), /MCF_LIMIT|exceeds/);
});

test("Baby Sound MIDI2: documented M2-104-UM capability surface is consistent (64-bit MT=0x4)", () => {
  const samples = [
    { kind: "noteOn", group: 0, channel: 0, note: 60, velocity: 32768, attributeType: 0, attribute: 0 },
    { kind: "noteOff", group: 0, channel: 0, note: 60, velocity: 0, attributeType: 0, attribute: 0 },
    { kind: "polyPressure", group: 0, channel: 0, note: 60, pressure: 0x80000000 },
    { kind: "controlChange", group: 0, channel: 0, controller: 7, data: 0x80000000 },
    { kind: "programChange", group: 0, channel: 0, program: 42 },
    { kind: "channelPressure", group: 0, channel: 0, data: 0xa8ca0000 },
    { kind: "pitchBend", group: 0, channel: 0, value: 0x80000000 },
  ] as const;
  for (const msg of samples) {
    const words = encodeUmp(msg as never);
    assert.equal(words.length, 2, `MIDI 2.0 CV kind ${msg.kind} encodes to 2 UMP words (64 bits)`);
    assert.equal((words[0]! >>> 28) & 0xf, 0x4, `MIDI 2.0 CV kind ${msg.kind} has MT=0x4`);
  }
});
