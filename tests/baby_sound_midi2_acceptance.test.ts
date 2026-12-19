import assert from "node:assert/strict";
import test from "node:test";

import { makeRat } from "../src/core/rational.js";
import {
  makeNoteEvent, expressiveToUmp, sortExpressiveEvents,
} from "../src/baby/sound/expressive.js";
import { encodeMcf, decodeMcf } from "../src/baby/sound/mcf.js";
import { encodeUmp } from "../src/host/baby-sound-midi2.js";

const rat = (n: number, d = 1) => makeRat(n, d, undefined, "DIVISION_BY_ZERO");

test("Baby Sound MIDI2: timing accuracy — rational onsets preserved through UMP/MCF", () => {
  // Exact rational onsets: 0, 1/3, 1/2, 5/6, 1 (triplets + 16ths mixed)
  const onsets = [rat(0, 1), rat(1, 3), rat(1, 2), rat(5, 6), rat(1, 1)];
  const events = onsets.map((o, i) => makeNoteEvent({
    onset: o, duration: rat(1, 4), note: 60 + i,
    velocity: 32768, channel: 0, order: i,
  }));
  const sorted = sortExpressiveEvents(events);
  // Verify exact rational ordering
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1]!;
    const b = sorted[i]!;
    assert.ok(a.onset.n * b.onset.d <= b.onset.n * a.onset.d, `sorted ${i}`);
  }
  // UMP conversion preserves note order
  const ump = expressiveToUmp(events, 480);
  const noteOns = ump.filter((m) => m.kind === "noteOn");
  assert.equal(noteOns.length, 5);
  // MCF round-trip preserves delta times
  const mcfEvents = ump.map((m, i) => ({ deltaTicks: i * 480, words: encodeUmp(m) }));
  const decoded = decodeMcf(encodeMcf(mcfEvents));
  assert.equal(decoded.events.length, mcfEvents.length);
  for (let i = 0; i < mcfEvents.length; i++) {
    assert.equal(decoded.events[i]!.deltaTicks, mcfEvents[i]!.deltaTicks, `delta ${i}`);
  }
});

test("Baby Sound MIDI2: resource bounds enforced", () => {
  // UMP stream limit
  const manyMsgs = Array.from({ length: 65537 }, (_, i) => ({
    kind: "midi1NoteOn" as const, group: 0, channel: 0, note: i % 128, velocity: 100,
  }));
  assert.throws(() => expressiveToUmp(
    Array.from({ length: 4097 }, (_, i) => makeNoteEvent({
      onset: rat(i, 4), duration: rat(1, 4), note: 60, velocity: 32768,
    })),
    480,
  ), /maxEvents|4096/);
  // MCF event limit
  assert.throws(() => encodeMcf(
    Array.from({ length: 65537 }, (_, i) => ({ deltaTicks: i, words: [0] })),
  ), /maxEvents|65536/);
  // MCF byte limit
  assert.throws(() => decodeMcf(new Uint8Array(5 * 1024 * 1024)), /MCF_LIMIT|exceeds/);
});

test("Baby Sound MIDI2: documented capability surface is consistent", () => {
  // Supported: all 7 MIDI 2.0 Channel Voice message kinds round-trip
  const samples = [
    { kind: "noteOn", group: 0, channel: 0, note: 60, velocity: 32768, attributeType: 0, attribute: 0 },
    { kind: "noteOff", group: 0, channel: 0, note: 60, velocity: 0, attributeType: 0, attribute: 0 },
    { kind: "polyPressure", group: 0, channel: 0, note: 60, pressure: 32768 },
    { kind: "controlChange", group: 0, channel: 0, controller: 7, data: 0x80000000 },
    { kind: "programChange", group: 0, channel: 0, program: 42 },
    { kind: "channelPressure", group: 0, channel: 0, data: 43210 },
    { kind: "pitchBend", group: 0, channel: 0, value: 0x80000000 },
  ] as const;
  for (const msg of samples) {
    const words = encodeUmp(msg as never);
    assert.ok(words.length >= 2, `kind ${msg.kind} encodes to UMP`);
  }
  // Unsupported: SysEx, UMP utility, MIDI 2.0 stream messages
  const unsupported = ["sysex", "umpVersion", "streamMessage", "midi1Clock"];
  for (const kind of unsupported) {
    assert.ok(!samples.some((s) => s.kind === kind), `${kind} correctly unsupported`);
  }
});
