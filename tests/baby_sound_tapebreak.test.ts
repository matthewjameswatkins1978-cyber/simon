import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import test from "node:test";

import { readFileSync } from "node:fs";
import { check } from "../src/core/checker.js";
import { AUDIO_RENDER_MANIFEST } from "../src/host/audio-capabilities.js";
import {
  analyseContrast, analyseHarmony, analyseScore, analyseSyncopation, BABY_SOUND_CONTRIBUTION, buildTapeBreak, encodeMidi, synthBreakBuffer,
  tapeBreakScore, TAPE_BREAK_SLICES,
} from "../src/baby/sound/index.js";
import {
  createSamplerBank, renderGranularCloud, renderStutter, sliceSlot, timeStretchSamples,
} from "../src/host/baby-sound-sampler.js";
import { analysePocket, analyseSamples, renderBabyScore } from "../src/host/baby-sound-render.js";
import type { HostGrants } from "../src/host/runner.js";
import { STD_PATTERN } from "../src/stdlib/pattern.js";

const granted2 = (): HostGrants => ({ allowedCapabilities: new Set(["audio.render_wav"]), maxActions: 10, maxPayloadBytes: 1_000_000 });
const outUrl2 = (name: string) => new URL(`../../examples/baby/sound/${name}`, import.meta.url);
const SPB = 60 / 100;
const SR = 22050;

function buildTapeBank() {
  const plan = buildTapeBreak();
  const { bank, addSlot } = createSamplerBank();
  const breakBuf = synthBreakBuffer(SR);
  addSlot({ id: "tape_break", sampleRate: SR, channels: 1, samples: breakBuf });
  const slot = bank.slots.get("tape_break")!;
  const slices = sliceSlot(slot, TAPE_BREAK_SLICES);
  const s6 = slices[6]!;
  addSlot({ id: "tape_stutter", sampleRate: SR, channels: 1, samples: renderStutter(slot.data, s6, 3) });
  const tail = slot.data.subarray(Math.floor(6 * SPB * SR), Math.floor(8 * SPB * SR));
  addSlot({ id: "tape_stretch", sampleRate: SR, channels: 1, samples: timeStretchSamples(tail, 2) });
  addSlot({
    id: "tape_grains", sampleRate: SR, channels: 1,
    samples: renderGranularCloud(slot.data, { outFrames: Math.floor(4 * SPB * SR), seed: 909, rate: 0.9 }),
  });
  const toFrame = (beat: { readonly n: number; readonly d: number }) => Math.floor((beat.n / beat.d) * SPB * SR);
  const voices = plan.voices.map((v) => {
    const base = { slotId: v.slotId, startFrame: toFrame(v.beat), rate: v.rate, gain: v.gain };
    if (v.slotId !== "tape_break") return base;
    const sl = slices[v.slice!]!;
    const withSlice = { ...base, slice: sl };
    if (!v.loopFrac) {
      if (v.reverse) return { ...withSlice, reverse: true as const };
      return withSlice;
    }
    const len = sl.end - sl.start;
    return {
      ...withSlice,
      loop: {
        start: sl.start + Math.floor(len * v.loopFrac.start),
        end: sl.start + Math.floor(len * v.loopFrac.end),
      },
    };
  });
  return { plan, bank, voices, slices, breakBuf };
}

test("Baby Sound SOUND-002: Tape Break recipe is deterministic, bounded and musical", () => {
  const a = buildTapeBreak();
  const b = buildTapeBreak();
  assert.deepEqual(a, b, "recipe must be deterministic");
  assert.deepEqual(a.sections, ["tape_back_A", "tape_back_B", "tape_back_C"]);
  assert.deepEqual([a.chained.totalBeats.n, a.chained.totalBeats.d], [32, 1], "8 bars x 4 beats");
  assert.ok(a.voicingCost > 0);
  for (const v of a.voices) {
    if (v.slice !== undefined) assert.ok(v.slice >= 0 && v.slice < TAPE_BREAK_SLICES, "slice in range");
    assert.ok(v.rate >= 0.125 && v.rate <= 8, "rate in range");
    assert.ok(v.gain >= 0 && v.gain <= 2, "gain in range");
    const beat = v.beat.n / v.beat.d;
    assert.ok(beat >= 0 && beat < 32, "voice onset inside piece");
  }
  // Breakdown bars (beats 16-24) carry no resequenced break slices: texture only.
  const breakInDown = a.voices.filter((v) => {
    const beat = v.beat.n / v.beat.d;
    return v.slotId === "tape_break" && beat >= 16 && beat < 24 && v.loopFrac === undefined;
  });
  assert.equal(breakInDown.length, 0, "breakdown must drop the break (space for stretch+grains)");
  const buf1 = synthBreakBuffer(SR);
  const buf2 = synthBreakBuffer(SR);
  assert.deepEqual(buf1, buf2, "break buffer must be deterministic");
  assert.equal(buf1.length, Math.floor(8 * SPB * SR), "2 bars @100bpm");
  let peak = 0;
  for (const s of buf1) peak = Math.max(peak, Math.abs(s));
  assert.ok(peak > 0.2, "break buffer must have content");
});

test("Baby Sound SOUND-002: Tape Break renders deterministically with sampler and artifacts", () => {
  const { plan, bank, voices } = buildTapeBank();
  // Polyphony honesty: sweep scheduled windows, peak simultaneous voices <= 8.
  const totalBeats = 32;
  const totalFrames = Math.floor(totalBeats * SPB * SR);
  const slotLen = (id: string) => bank.slots.get(id)!.frames;
  const marks: { f: number; d: number }[] = [];
  for (const v of voices) {
    const s = (v as { startFrame: number }).startFrame;
    const id = (v as { slotId: string }).slotId;
    let end: number;
    if (id === "tape_stretch" || id === "tape_grains") end = s + slotLen(id);
    else if (id === "tape_stutter") end = s + slotLen(id);
    else {
      const hasLoop = "loop" in v;
      end = hasLoop ? totalFrames : s + Math.ceil(slotLen("tape_break") / TAPE_BREAK_SLICES / (v as { rate: number }).rate) + 64;
    }
    marks.push({ f: s, d: 1 }, { f: Math.min(end, totalFrames), d: -1 });
  }
  marks.sort((x, y) => x.f - y.f || y.d - x.d);
  let cur = 0;
  let peakVoices2 = 0;
  for (const m of marks) { cur += m.d; peakVoices2 = Math.max(peakVoices2, cur); }
  assert.ok(peakVoices2 <= 8, "scheduled sampler polyphony within bound: " + peakVoices2);

  const { score } = tapeBreakScore();
  const settings = { sampleRate: SR, maxSeconds: 30, samplerBank: bank, samplerVoices: voices };
  const r1 = renderBabyScore(score, granted2(), settings);
  const r2 = renderBabyScore(score, granted2(), settings);
  assert.equal(r1.sha256, r2.sha256, "render must be deterministic");
  assert.equal(r1.clippedSamples, 0, "headroom normalization must prevent clipping");
  assert.ok(r1.peak > 0.05 && r1.peak <= 0.951 && r1.rms > 0);
  const struct = analyseScore(score);
  assert.ok((struct.metrics.eventCount?.value as number) > 20, "synth backing must have events");
  const rendered = analyseSamples(r1.samples, r1.sampleRate, r1.clippedSamples);
  assert.ok(rendered.uncertainty.some((u) => u.includes("not hearing")));
  const midi = encodeMidi(score);
  assert.equal(new TextDecoder().decode(midi.subarray(0, 4)), "MThd");
  const midiSha = createHash("sha256").update(midi).digest("hex");
  const trace = {
    id: "tape_break",
    sections: plan.sections,
    tempoBpm: "100/1",
    totalBeats: "32/1",
    tuning: "12-edo",
    voicingCost: plan.voicingCost,
    synthEvents: score.events.length,
    sampler: {
      slots: ["tape_break", "tape_stutter", "tape_stretch", "tape_grains"].map((id) => ({ id, frames: bank.slots.get(id)!.frames })),
      sliceCount: TAPE_BREAK_SLICES,
      orders: { A: plan.sliceOrderA, B: plan.sliceOrderB, C: plan.sliceOrderC },
      voices: plan.voices.map((v) => ({ ...v })),
      scheduledPolyphonyPeak: peakVoices2,
      derivations: {
        stutter: "slice 6 x3 repeats",
        stretch: "break beats 6-8, OLA factor 2",
        grains: "whole break, 4 beats out, seed 909, rate 0.9",
        freeze: "slice 11 fragment 0.4-0.6, rate 0.5, drones from beat 24",
      },
    },
    renderSettings: { sampleRate: SR, maxSeconds: 30 },
    render: {
      sha256: r1.sha256, frames: r1.frames, peak: r1.peak, rms: r1.rms,
      clippedSamples: r1.clippedSamples, gainReductionDb: r1.gainReductionDb,
      polyphonyPeak: r1.polyphonyPeak, wavBytes: r1.wavBytes,
    },
    midi: { bytes: midi.length, sha256: midiSha },
    structure: struct.metrics,
    pocket: analysePocket(score, r1.samples, SR),
    arrangement: analyseContrast(plan.sectionPatterns),
    syncopation: analyseSyncopation(score),
    harmony: analyseHarmony(score),
    renderedAnalysis: rendered.metrics,
    uncertainty: rendered.uncertainty,
  };
  writeFileSync(outUrl2("tape_break.mid"), midi);
  writeFileSync(outUrl2("tape_break.trace.json"), JSON.stringify(trace, null, 2));
});

test("Baby Sound SOUND-002: Tape Break Simon example parses against baby.sound library", () => {
  const src = readFileSync(new URL("../../examples/baby/sound/tape_break.simon", import.meta.url), "utf8");
  const lib = BABY_SOUND_CONTRIBUTION.pureLibraries[0]!;
  const checked = check(src, { manifest: AUDIO_RENDER_MANIFEST, libraries: [lib, STD_PATTERN] });
  assert.equal(checked.status, "valid", JSON.stringify(checked).slice(0, 600));
});
