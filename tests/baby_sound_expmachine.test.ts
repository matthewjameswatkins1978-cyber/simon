import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import test from "node:test";

import {
  buildExpressiveMachine, expressiveMachineScore, encodeMidi,
  EXPRESSIVE_MACHINE_BPM,
} from "../src/baby/sound/index.js";
import { expressiveToUmp, sortExpressiveEvents } from "../src/baby/sound/expressive.js";
import { encodeMcf, decodeMcf } from "../src/baby/sound/mcf.js";
import {
  analysePocket, analyseSamples, renderBabyScore,
} from "../src/host/baby-sound-render.js";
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
  // All events have valid articulations and rational timing
  for (const e of a.events) {
    assert.ok(e.onset.d > 0);
    if (e.kind === "note") assert.ok(e.duration.d > 0);
    if (e.kind === "note") {
      assert.ok(e.note >= 0 && e.note <= 127);
      assert.ok(e.velocity >= 0 && e.velocity <= 0xFFFF);
      assert.ok(typeof e.articulation === "string");
      assert.ok(e.tuningCents >= -2400 && e.tuningCents <= 2400);
    }
  }
  // Microtonal movement present (non-zero tuningCents)
  const micro = a.events.filter((e) => e.kind === "note" && e.tuningCents !== 0);
  assert.ok(micro.length > 0, "microtonal events present");
  // Per-note pitch bend present (non-center)
  const bends = a.events.filter((e) => e.kind === "note" && e.pitchBend !== 0x80000000);
  assert.ok(bends.length > 0, "pitch bend events present");
  // Multiple articulations
  const arts = new Set(a.events.filter((e) => e.kind === "note").map((e) => (e as { articulation: string }).articulation));
  assert.ok(arts.size >= 5, "diverse articulations: " + [...arts].join(","));
  // Per-note modulation (control events)
  const controls = a.events.filter((e) => e.kind === "control");
  assert.ok(controls.length > 0, "per-note modulation present");
});

test("Baby Sound Expressive Machine: UMP and MCF round-trip", async () => {
  const piece = buildExpressiveMachine();
  const ump = expressiveToUmp(piece.events);
  assert.ok(ump.length > 200, "UMP messages generated: " + ump.length);
  // MCF encode/decode round-trip
  const { encodeUmp } = await import("../src/host/baby-sound-midi2.js");
  const mcfEvents = ump.map((m, i) => ({
    deltaTicks: i * 10,
    words: encodeUmp(m),
  }));
  const encoded = encodeMcf(mcfEvents);
  const decoded = decodeMcf(encoded);
  assert.equal(decoded.format, 2);
  assert.equal(decoded.events.length, mcfEvents.length);
  // Bit-exact round-trip (normalize to unsigned 32-bit)
  for (let i = 0; i < mcfEvents.length; i++) {
    assert.deepEqual(decoded.events[i]!.words.map((w) => w >>> 0), mcfEvents[i]!.words.map((w) => w >>> 0), `event ${i} words match`);
    assert.equal(decoded.events[i]!.deltaTicks, mcfEvents[i]!.deltaTicks);
  }
});

test("Baby Sound Expressive Machine: renders deterministically with all analyses", async () => {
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
  // Write artifacts
  const piece = buildExpressiveMachine();
  // MIDI 2.0 Clip File export (before trace so values are available)
  const { encodeMcf } = await import("../src/baby/sound/mcf.js");
  const { expressiveToUmp } = await import("../src/baby/sound/expressive.js");
  const { encodeUmp } = await import("../src/host/baby-sound-midi2.js");
  const umpMsgs = expressiveToUmp(piece.events);
  const mcfEvents = umpMsgs.map((m, i) => ({
    deltaTicks: i * 10,
    words: encodeUmp(m),
  }));
  const mcfBytes = encodeMcf(mcfEvents);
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
    midi1: { bytes: midi.length, sha256: createHash("sha256").update(midi).digest("hex") },
    midi2: { mcfBytes: mcfBytes.length, umpEvents: umpMsgs.length, mcfSha256: createHash("sha256").update(mcfBytes).digest("hex") },
    pocket: { hitRate: pocket.hitRate, sdOffsetMs: pocket.sdOffsetMs },
  };
  writeFileSync(outUrl("expressive_machine.mid"), midi);
  writeFileSync(outUrl("expressive_machine.mcf"), mcfBytes);
  writeFileSync(outUrl("expressive_machine.trace.json"), JSON.stringify(trace, null, 2));
});
