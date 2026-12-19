import assert from "node:assert/strict";
import test from "node:test";

import { synthBreakBuffer } from "../src/baby/sound/index.js";
import { detectTransients, transientSlices } from "../src/host/baby-sound-transients.js";
import { createSamplerBank, renderSamplerVoices } from "../src/host/baby-sound-sampler.js";

const SR = 22050;
const SPB = 60 / 100;
const toFrame = (beat: number) => Math.floor(beat * SPB * SR);

test("Baby Sound transients: break onsets found near true hits, deterministic, bounded", () => {
  const buf = synthBreakBuffer(SR);
  const a = detectTransients(buf);
  const b = detectTransients(buf);
  assert.deepEqual(a, b, "detection must be deterministic");
  assert.ok(a.length >= 8, "should resolve kicks/snares/hats, got " + a.length);
  assert.ok(a.length <= 64, "bounded onset count, got " + a.length);
  for (let i = 1; i < a.length; i++) assert.ok(a[i]! > a[i - 1]!, "ascending");
  // Anchor hits (skip beat 0: the buffer starts inside the opening kick, no rising edge).
  for (const beat of [1, 1.75, 2, 3, 4, 4.5, 5, 6, 6.75, 7]) {
    const f = toFrame(beat);
    const near = a.some((o) => Math.abs(o - f) <= 2000);
    assert.ok(near, "no onset near beat " + beat);
  }
});

test("Baby Sound transients: steady tones and silence yield no onsets; bad input fails closed", () => {
  const dc = new Float32Array(SR).fill(0.5);
  // Window-periodic tone (exactly one cycle per 512-sample window): steady energy, no flux.
  const sine = new Float32Array(SR);
  for (let i = 0; i < sine.length; i++) sine[i] = Math.sin(2 * Math.PI * (SR / 512) * (i / SR)) * 0.5;
  assert.deepEqual(detectTransients(sine), [], "steady tone has no flux peaks");
  assert.deepEqual(detectTransients(new Float32Array(4096)), [], "silence has no onsets");
  assert.throws(() => detectTransients(new Float32Array(10)), /two windows/);
  assert.throws(() => detectTransients(new Float32Array(4096), { windowFrames: 7 }), /windowFrames/);
  assert.throws(() => detectTransients(new Float32Array(4096), { threshold: 0 }), /threshold/);
  assert.throws(() => detectTransients(new Float32Array(4096), { threshold: NaN }), /threshold/);
  const bad = new Float32Array(4096);
  bad[100] = Number.NaN;
  assert.throws(() => detectTransients(bad), /NON_FINITE|finite/);
});

test("Baby Sound transients: slice boundaries wrap onsets and validate", () => {
  const slices = transientSlices(10000, [500, 500, 1500, 9000]);
  assert.deepEqual(slices, [
    { start: 0, end: 500 },
    { start: 500, end: 1500 },
    { start: 1500, end: 9000 },
    { start: 9000, end: 10000 },
  ]);
  assert.throws(() => transientSlices(0, []), /positive/);
  assert.deepEqual(transientSlices(100, []), [{ start: 0, end: 100 }]);
});

test("Baby Sound transients: transient-resliced bar renders deterministically", () => {
  const buf = synthBreakBuffer(SR);
  const onsets = detectTransients(buf);
  const slices = transientSlices(buf.length, onsets).slice(0, 8);
  assert.equal(slices.length, 8);
  const { bank, addSlot } = createSamplerBank();
  addSlot({ id: "trans_break", sampleRate: SR, channels: 1, samples: buf });
  const voices = slices.map((s, i) => ({ slotId: "trans_break", startFrame: toFrame(i * 0.5), rate: 1, gain: 0.5, slice: { start: s.start, end: s.end } }));
  const totalFrames = toFrame(4);
  const r1 = renderSamplerVoices(bank, voices, totalFrames);
  const r2 = renderSamplerVoices(bank, voices, totalFrames);
  assert.deepEqual(Array.from(r1.samples), Array.from(r2.samples), "resliced render deterministic");
  assert.ok(r1.peak > 0.05 && r1.peak <= 1, "audible and unclipped");
});
