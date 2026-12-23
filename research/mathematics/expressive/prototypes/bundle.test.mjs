// SIMON-EXPRESSIVE-MATHS-001 — shared bundle, artifact reproducibility and sound evidence.
// Run: node --test research/mathematics/expressive/prototypes/bundle.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { buildAfterimageBundle, sampleChannel } from "./bundle.mjs";
import { buildCounterpointStudy, buildGestureStudy, buildImperfectMachineStudy } from "./studies.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const artifacts = path.join(here, "..", "artifacts");
const readJson = (name) => JSON.parse(fs.readFileSync(path.join(artifacts, name), "utf8"));
const canonicalFile = (value) => `${JSON.stringify(value, null, 2)}\n`;

test("shared bundle freezes eight independently addressable existing-wire channels", () => {
  const bundle = buildAfterimageBundle();
  assert.equal(bundle.schema, "simon.expressive.control-bundle.v1");
  assert.equal(bundle.id, "afterimage-counterpoint");
  assert.equal(bundle.tempoBpm.n / bundle.tempoBpm.d, 84);
  assert.equal(bundle.totalBeats.n, 8);
  assert.deepEqual(bundle.channels.gesture, { x: bundle.channels.gesture.x, velocity: bundle.channels.gesture.velocity });
  const leaves = [
    bundle.channels.gesture.x,
    bundle.channels.gesture.velocity,
    bundle.channels.memory.x,
    bundle.channels.memory.y,
    bundle.channels.memory.retention,
    bundle.channels.drift,
    bundle.channels.phase.x,
    bundle.channels.phase.y,
  ];
  assert.equal(leaves.length, 8);
  for (const signal of leaves) {
    assert.equal(signal.kind, "baby.maths.control-signal.v1");
    assert.equal(signal.sampleRateHz, 60);
    assert.equal(signal.control.length, 481);
    assert.ok(Object.isFrozen(signal));
    assert.ok(Object.isFrozen(signal.control));
    let last = -Infinity;
    for (const p of signal.control) {
      assert.ok(Object.isFrozen(p));
      assert.ok(p.t > last);
      assert.ok(Number.isFinite(p.x) && p.x >= -1 && p.x <= 1);
      assert.ok(Number.isFinite(p.envelope) && p.envelope >= 0 && p.envelope <= 1);
      last = p.t;
    }
  }
  assert.equal(bundle.cost.leafChannels, 8);
  assert.equal(bundle.cost.totalControlPoints, 3848);
  assert.ok(bundle.cost.jsonBytes < 300000, `fixture too large to embed: ${bundle.cost.jsonBytes}`);
  assert.ok(Object.isFrozen(bundle.channels));
  assert.ok(Object.isFrozen(bundle.events[0]));
});

test("bundle replay is byte-identical and its rational events agree with the control trace", () => {
  const a = buildAfterimageBundle();
  const b = buildAfterimageBundle();
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  const beatSeconds = 60 / (a.tempoBpm.n / a.tempoBpm.d);
  let previous = -1;
  for (const ev of a.events) {
    assert.ok(Number.isInteger(ev.beat.n) && Number.isInteger(ev.beat.d));
    assert.ok(ev.beat.n >= 0 && ev.beat.d >= 1);
    assert.ok(ev.beat.n / ev.beat.d > previous);
    assert.ok(ev.beat.n / ev.beat.d <= a.totalBeats.n / a.totalBeats.d);
    assert.ok(ev.value >= 0 && ev.value <= 1);
    previous = ev.beat.n / ev.beat.d;
    const t = (ev.beat.n / ev.beat.d) * beatSeconds;
    const sampled = sampleChannel(a.channels.gesture.x, t);
    const expected = Math.round(
      Math.max(0, Math.min(1, 0.5 + 0.38 * sampled.x + 0.08 * sampleChannel(a.channels.gesture.velocity, t).x)) * 1e6,
    ) / 1e6;
    assert.ok(Math.abs(ev.value - expected) <= 1e-6);
  }
  assert.equal(a.events.length, 5);
  assert.ok(a.metrics.memory.erodedSamples > 0);
  assert.ok(a.metrics.driftPhase.boundarySaturations >= 0);
});

test("sampleChannel implements linear interpolation and endpoint hold without mutation", () => {
  const bundle = buildAfterimageBundle();
  const signal = bundle.channels.gesture.x;
  const dt = 1 / 60;
  const t = 10.25 * dt;
  const out = sampleChannel(signal, t);
  assert.equal(out.clamped, false);
  const expected = signal.control[10].x + (signal.control[11].x - signal.control[10].x) * 0.25;
  assert.ok(Math.abs(out.x - expected) < 1e-15);
  assert.equal(sampleChannel(signal, -1).x, signal.control[0].x);
  assert.equal(sampleChannel(signal, -1).clamped, true);
  assert.equal(sampleChannel(signal, 100).x, signal.control.at(-1).x);
  assert.equal(sampleChannel(signal, 100).clamped, true);
});

test("generated artifacts replay exactly from source and frozen bundle file matches", () => {
  const gesture = buildGestureStudy();
  const imperfect = buildImperfectMachineStudy();
  const counterpoint = buildCounterpointStudy();
  const files = {
    "gesture-study.json": gesture,
    "gesture-score.json": gesture.soundScore,
    "imperfect-machine-study.json": imperfect,
    "imperfect-machine-score.json": imperfect.soundScore,
    "counterpoint-bundle.json": counterpoint.bundle,
    "counterpoint-score.json": counterpoint.soundScore,
    "counterpoint-study.json": counterpoint,
  };
  for (const [name, value] of Object.entries(files)) {
    const disk = fs.readFileSync(path.join(artifacts, name), "utf8");
    assert.equal(disk, canonicalFile(value), `${name} differs from generator; run studies.mjs`);
  }
});

test("each study has one sound score with bounded exact-rational events and sparse counterpoint", () => {
  const gesture = readJson("gesture-study.json");
  const imperfect = readJson("imperfect-machine-study.json");
  const counterpoint = readJson("counterpoint-bundle.json");
  const scores = [
    ["gesture-score.json", gesture.soundScore, 6],
    ["imperfect-machine-score.json", imperfect.soundScore, 12],
    ["counterpoint-score.json", readJson("counterpoint-score.json"), 5],
  ];
  for (const [name, score, count] of scores) {
    assert.equal(score.events.length, count, name);
    assert.equal(score.tempoBpm.d, 1);
    for (const ev of score.events) {
      assert.ok(Number.isInteger(ev.onset.n) && Number.isInteger(ev.onset.d));
      assert.ok(ev.onset.n >= 0 && ev.onset.d >= 1);
      assert.ok(ev.duration.n > 0 && ev.duration.d >= 1);
      assert.ok(ev.velocity >= 0 && ev.velocity <= 1);
      assert.ok(ev.presetId.length > 0);
    }
  }
  assert.equal(gesture.soundScore.events.filter((e) => e.onset.n / e.onset.d > 2.75 && e.onset.n / e.onset.d < 5).length, 0);
  const imperfectScore = readJson("imperfect-machine-score.json");
  assert.ok(imperfectScore.events.some((e) => e.onset.d === 960), "microtimed repeated notes must exist");
  assert.ok(new Set(imperfectScore.events.map((e) => e.velocity)).size > 3, "repetition must acquire dynamic individuality");
  const counterScore = readJson("counterpoint-score.json");
  const beats = counterScore.events.map((e) => e.onset.n / e.onset.d);
  assert.ok(beats.every((b, i) => i === 0 || b - beats[i - 1] >= 0.75), "counterpoint must not flash on every beat");
  assert.equal(counterpoint.events.length, 5);
});

test("rendered WAV artifacts match their recorded sizes, headers, hashes and resource bounds", () => {
  const report = readJson("sound-renders.json");
  assert.equal(report.schema, "simon.expressive.sound-renders.v1");
  assert.equal(report.renders.length, 3);
  for (const r of report.renders) {
    const wav = fs.readFileSync(path.join(artifacts, r.wavFile));
    assert.equal(wav.length, r.wavBytes);
    assert.equal(wav.subarray(0, 4).toString("ascii"), "RIFF");
    assert.equal(wav.subarray(8, 12).toString("ascii"), "WAVE");
    const actual = crypto.createHash("sha256").update(wav).digest("hex");
    assert.equal(actual, r.sha256);
    assert.equal(r.sampleRate, 48000);
    assert.equal(r.clippedSamples, 0);
    assert.ok(r.peak <= 0.95 + 1e-12);
    assert.ok(r.polyphonyPeak <= 16);
    assert.ok(r.frames > 0 && r.wavBytes < 1_000_000);
    assert.ok(r.elapsedMs > 0 && r.elapsedMs < 5000);
    assert.ok(r.analysis.metrics && r.analysis.metrics.peak.value > 0);
  }
});
