import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import test from "node:test";

import {
  buildExpressiveMachine,
  expressiveMachineScore,
  encodeMidi,
  EXPRESSIVE_MACHINE_BPM,
} from "../src/baby/sound/index.js";
import { expressiveToUmp } from "../src/baby/sound/expressive.js";
import { decodeExperimentalTimedUmp, encodeExperimentalTimedUmp } from "../src/baby/sound/mcf.js";
import { convertToMidi10, decodeUmpStream, encodeUmp, encodeUmpStream } from "../src/host/baby-sound-midi2.js";
import { analysePocket, renderBabyScore } from "../src/host/baby-sound-render.js";
import type { HostGrants } from "../src/host/runner.js";

const granted = (): HostGrants => ({ allowedCapabilities: new Set(["audio.render_wav"]), maxActions: 10, maxPayloadBytes: 1_000_000 });
const outUrl = (name: string) => new URL(`../../examples/baby/sound/${name}`, import.meta.url);

test("Baby Sound Expressive Machine: composition structure and determinism", () => {
  const a = buildExpressiveMachine();
  const b = buildExpressiveMachine();
  assert.deepEqual(a, b, "must be deterministic");
  assert.equal(a.tempoBpm.n, EXPRESSIVE_MACHINE_BPM);
  assert.equal(a.tuning, "12-edo");
  assert.deepEqual([a.totalBeats.n, a.totalBeats.d], [32, 1], "8 bars x 4 beats");
  assert.ok(a.events.length > 100, "substantial piece: " + a.events.length + " events");
  for (const e of a.events) {
    assert.ok(e.onset.d > 0);
    if (e.kind === "note") {
      assert.ok(e.duration.d > 0);
      assert.ok(e.note >= 0 && e.note <= 127);
      assert.ok(e.velocity >= 0 && e.velocity <= 0xffff);
      assert.ok(typeof e.articulation === "string");
      assert.ok(e.tuningCents >= -2400 && e.tuningCents <= 2400);
    }
  }
  const micro = a.events.filter((e) => e.kind === "note" && e.tuningCents !== 0);
  assert.ok(micro.length > 0, "microtonal events present");
  const bends = a.events.filter((e) => e.kind === "note" && e.pitchBend !== 0x80000000);
  assert.ok(bends.length > 0, "pitch bend events present");
  const arts = new Set(a.events.filter((e) => e.kind === "note").map((e) => (e as { articulation: string }).articulation));
  assert.ok(arts.size >= 5, "diverse articulations: " + [...arts].join(","));
  const controls = a.events.filter((e) => e.kind === "control");
  assert.ok(controls.length > 0, "per-note modulation present");
});

test("Baby Sound Expressive Machine: Standard M2-104-UM MT=0x4 UMP stream and MIDI 1.0 loss report", () => {
  const piece = buildExpressiveMachine();
  const ump = expressiveToUmp(piece.events);
  assert.ok(ump.length > 200, "UMP messages generated: " + ump.length);

  // Every MIDI 2.0 Channel Voice packet must be MT=0x4 and 2 words (64 bits)
  const streamWords = encodeUmpStream(ump);
  assert.equal(streamWords.length, ump.length * 2);
  for (let i = 0; i < streamWords.length; i += 2) {
    assert.equal((streamWords[i]! >>> 28) & 0xf, 0x4, `word[${i}] must have MT=0x4`);
  }
  const decodedUmp = decodeUmpStream(streamWords);
  assert.deepEqual(decodedUmp, ump);

  // Quarantined internal timed-UMP fixture check
  const timedEvents = ump.map((m, i) => ({
    deltaTicks: i * 10,
    words: encodeUmp(m),
  }));
  const encoded = encodeExperimentalTimedUmp(timedEvents);
  const decoded = decodeExperimentalTimedUmp(encoded);
  assert.equal(decoded.experimentalQuarantined, true);
  assert.equal(decoded.events.length, timedEvents.length);

  // Honest MIDI 1.0 conversion loss reporting
  const midi1Conv = convertToMidi10(ump);
  assert.ok(midi1Conv.losses.length > 0, "expressive nuances reported as losses in MIDI 1.0");
});

test("Baby Sound Expressive Machine: renders deterministically with all analyses", () => {
  const { score } = expressiveMachineScore();
  const settings = { sampleRate: 48000, maxSeconds: 30 };
  const r1 = renderBabyScore(score, granted(), settings);
  const r2 = renderBabyScore(score, granted(), settings);
  assert.equal(r1.sha256, r2.sha256, "deterministic");
  assert.equal(r1.clippedSamples, 0);
  assert.ok(r1.peak > 0.05 && r1.peak <= 0.951);
  assert.ok(r1.polyphonyPeak <= 16);
  const pocket = analysePocket(score, r1.samples, r1.sampleRate);
  assert.ok(pocket.hitRate >= 0.5, "pocket: " + pocket.hitRate);
  const midi = encodeMidi(score);
  assert.equal(new TextDecoder().decode(midi.subarray(0, 4)), "MThd");

  const piece = buildExpressiveMachine();
  const umpMsgs = expressiveToUmp(piece.events);
  const umpWords = encodeUmpStream(umpMsgs);
  const umpBytes = new Uint8Array(umpWords.length * 4);
  const umpView = new DataView(umpBytes.buffer);
  for (let i = 0; i < umpWords.length; i++) {
    umpView.setUint32(i * 4, umpWords[i]!, false);
  }
  const midi1Conv = convertToMidi10(umpMsgs);

  const trace = {
    id: piece.id,
    description: piece.description,
    tempoBpm: `${piece.tempoBpm.n}/${piece.tempoBpm.d}`,
    totalBeats: `${piece.totalBeats.n}/${piece.totalBeats.d}`,
    events: piece.events.length,
    expressive: {
      microtonalEvents: piece.events.filter((e) => e.kind === "note" && e.tuningCents !== 0).length,
      pitchBendEvents: piece.events.filter((e) => e.kind === "note" && e.pitchBend !== 0x80000000).length,
      articulations: [...new Set(piece.events.filter((e) => e.kind === "note").map((e) => (e as { articulation: string }).articulation))],
      controlEvents: piece.events.filter((e) => e.kind === "control").length,
    },
    renderSettings: settings,
    render: { sha256: r1.sha256, frames: r1.frames, peak: r1.peak, rms: r1.rms, clippedSamples: r1.clippedSamples },
    midi1: {
      bytes: midi.length,
      sha256: createHash("sha256").update(midi).digest("hex"),
      conversionLossesReported: midi1Conv.losses.length,
    },
    midi2Ump: {
      standard: "M2-104-UM (MT=0x4 64-bit Channel Voice)",
      umpPackets: umpMsgs.length,
      umpWords: umpWords.length,
      umpBytes: umpBytes.byteLength,
      umpSha256: createHash("sha256").update(umpBytes).digest("hex"),
      clipFileStatus: "M2-116-U SMF2CLIP deferred; internal timed-UMP fixture quarantined",
    },
    pocket: { hitRate: pocket.hitRate, sdOffsetMs: pocket.sdOffsetMs },
  };
  writeFileSync(outUrl("expressive_machine.mid"), midi);
  writeFileSync(outUrl("expressive_machine.trace.json"), JSON.stringify(trace, null, 2) + "\n");
});
