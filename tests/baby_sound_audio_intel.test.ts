import assert from "node:assert/strict";
import test from "node:test";

import {
  AUDIO_INTEL_LIMITS,
  AUDIO_INTEL_INTEGRATIONS,
  createAudioIntelRegistry,
  estimateTempoFromOnsets,
  analyseBeats,
  trackMonophonicPitch,
} from "../src/host/baby-sound-audio-intel.js";
import { timeStretchSamples } from "../src/host/baby-sound-sampler.js";
import { separateHpss } from "../src/host/baby-sound-separation.js";

test("audio intel: integration matrix preserves FRONTIER-001 and records candidate decisions", () => {
  const ids = AUDIO_INTEL_INTEGRATIONS.map((i) => i.id);
  for (const id of ["signalsmith_stretch", "flucoma_core", "beat_this", "basic_pitch", "source_separation_research", "in_house_hpss_wsola"]) {
    assert.ok(ids.includes(id), `missing integration ${id}`);
  }
  const inHouse = AUDIO_INTEL_INTEGRATIONS.find((i) => i.id === "in_house_hpss_wsola")!;
  assert.equal(inHouse.disposition, "adopted_in_house");
  assert.equal(inHouse.heavyweight, false);
  for (const id of ["signalsmith_stretch", "flucoma_core", "beat_this", "basic_pitch", "source_separation_research"]) {
    const i = AUDIO_INTEL_INTEGRATIONS.find((x) => x.id === id)!;
    assert.equal(i.heavyweight, true);
    assert.equal(i.hostOwned, true);
    assert.ok(i.notes.length > 0);
    assert.ok(i.integrationPoint.length > 0);
  }
  assert.equal(AUDIO_INTEL_INTEGRATIONS.find((i) => i.id === "signalsmith_stretch")!.license, "MIT");
  assert.equal(AUDIO_INTEL_INTEGRATIONS.find((i) => i.id === "flucoma_core")!.license, "BSD-3-Clause");
  // FRONTIER-001 modules remain importable and functional
  assert.equal(typeof separateHpss, "function");
  assert.equal(typeof timeStretchSamples, "function");
  const tone = new Float32Array(2048);
  for (let i = 0; i < tone.length; i++) tone[i] = Math.sin((2 * Math.PI * 220 * i) / 8000);
  const stretched = timeStretchSamples(tone, 1);
  assert.equal(stretched.length, tone.length);
  for (let i = 0; i < 64; i++) assert.ok(Math.abs(stretched[i]! - tone[i]!) < 1e-6);
  assert.ok(AUDIO_INTEL_LIMITS.maxSeconds === 30);
});

test("audio intel: optional host adapter registry is bounded and explicit", () => {
  const registry = createAudioIntelRegistry();
  const descriptionBefore = registry.describe();
  assert.ok(descriptionBefore.some((d) => d.integrationId === "signalsmith_stretch" && d.registered === false));
  registry.register({
    id: "stretch-passthrough",
    integrationId: "signalsmith_stretch",
    run: (samples) => {
      const out = new Float32Array(samples.length);
      for (let i = 0; i < samples.length; i++) out[i] = samples[i]! * 0.5;
      return { samples: out, metadata: { mode: "passthrough" } };
    },
  });
  assert.equal(registry.adapters.length, 1);
  assert.ok(registry.describe().some((d) => d.integrationId === "signalsmith_stretch" && d.registered === true));
  const input = new Float32Array([1, -1, 0.5, -0.5]);
  const result = registry.invoke("stretch-passthrough", input, 44_100);
  assert.deepEqual([...result.samples], [0.5, -0.5, 0.25, -0.25]);
  assert.equal(result.metadata.adapter, "stretch-passthrough");
  assert.equal(result.metadata.mode, "passthrough");
  // Reject invalid adapters and inputs
  assert.throws(() => registry.register({ id: "dup", integrationId: "unknown", run: (s) => s }), /not in AUDIO_INTEL_INTEGRATIONS/);
  assert.throws(() => registry.register({ id: "stretch-passthrough", integrationId: "signalsmith_stretch", run: (s) => s }), /already registered/);
  assert.throws(() => registry.invoke("missing", input, 44_100), /no adapter registered/);
  assert.throws(() => registry.invoke("stretch-passthrough", input, 100), /sampleRate out of bounds/);
  const huge = new Float32Array(44_100 * 31);
  assert.throws(() => registry.invoke("stretch-passthrough", huge, 44_100), /exceeds 30 s/);
});

test("audio intel: tempo estimation from onset trains is deterministic and octave-honest", () => {
  const sr = 8000;
  const onsets120 = Array.from({ length: 9 }, (_, i) => Math.round(i * 0.5 * sr));
  const est = estimateTempoFromOnsets(onsets120, sr, { minBpm: 60, maxBpm: 180 });
  assert.equal(est.bpm, 120);
  assert.ok(est.confidence > 0.5);
  assert.ok(est.candidates.some((c) => c.bpm === 120));
  const again = estimateTempoFromOnsets(onsets120, sr, { minBpm: 60, maxBpm: 180 });
  assert.deepEqual(est, again);
  assert.throws(() => estimateTempoFromOnsets([0, 1], 100), /sampleRate out of bounds/);
  const single = estimateTempoFromOnsets([100], sr);
  assert.equal(single.bpm, 0);
  assert.equal(single.confidence, 0);
  // Eighth-note onsets at 120 BPM still identify a 60/120/240 pulse family
  const eighths = Array.from({ length: 17 }, (_, i) => Math.round(i * 0.25 * sr));
  const est8 = estimateTempoFromOnsets(eighths, sr, { minBpm: 80, maxBpm: 200 });
  assert.ok(est8.bpm === 120 || est8.candidates.some((c) => c.bpm === 120), `eighth-note pulse ambiguity: ${est8.bpm}`);
});

test("audio intel: beat analysis detects a synthetic click train tempo", () => {
  const sr = 8000;
  const frames = sr * 4;
  const samples = new Float32Array(frames);
  // Deterministic noise burst click every 0.5 s with a simple LCG
  let state = 12345;
  for (let beat = 0; beat < 8; beat++) {
    const start = Math.round(beat * 0.5 * sr);
    for (let i = 0; i < 320 && start + i < frames; i++) {
      state = (Math.imul(state, 1103515245) + 12345) >>> 0;
      const noise = (state / 0xffffffff) * 2 - 1;
      samples[start + i] = noise * Math.exp(-i / 90) * 0.8;
    }
  }
  const analysis = analyseBeats(samples, sr, { transient: { windowFrames: 128, hopFrames: 64, minGapFrames: 2000, threshold: 0.5 } });
  assert.ok(analysis.onsetsSamples.length >= 4, `onsets ${analysis.onsetsSamples.length}`);
  assert.ok(analysis.tempo.bpm > 0);
  // Tempo should be in the 120-BPM family (allow octave ambiguity)
  const bpm = analysis.tempo.bpm;
  assert.ok(Math.abs(bpm - 120) < 3 || Math.abs(bpm - 60) < 3 || Math.abs(bpm - 240) < 3 || analysis.tempo.candidates.some((c) => Math.abs(c.bpm - 120) < 3), `estimated bpm ${bpm} candidates ${JSON.stringify(analysis.tempo.candidates)}`);
  assert.ok(analysis.beatGridSamples.length > 0);
  assert.ok(analysis.facts.length >= 3);
  assert.throws(() => analyseBeats(new Float32Array(100), sr), /at least 1024 samples/);
});

test("audio intel: monophonic pitch tracker identifies synthetic tones and labels limits", () => {
  const sr = 16_000;
  const mkTone = (hz: number, sec: number, amp: number): Float32Array => {
    const a = new Float32Array(Math.round(sec * sr));
    for (let i = 0; i < a.length; i++) a[i] = Math.sin((2 * Math.PI * hz * i) / sr) * amp;
    return a;
  };
  const a4 = trackMonophonicPitch(mkTone(440, 0.4, 0.5), sr, { windowFrames: 1024, hopFrames: 256 });
  assert.ok(a4.notes.length >= 1);
  const n = a4.notes[0]!;
  assert.equal(n.midi, 69);
  assert.ok(Math.abs(n.hz - 440) < 3, `tracked hz ${n.hz}`);
  assert.ok(a4.notes.every((x) => x.confidence > 0.5));
  assert.ok(a4.limitations.includes("Monophonic only"));
  // Two sequential notes: C4 (261.63) then E4 (329.63), separated by a rest
  const concat = new Float32Array(Math.round(1.2 * sr));
  const c4 = mkTone(261.6256, 0.5, 0.5);
  const rest = new Float32Array(Math.round(0.15 * sr));
  const e4 = mkTone(329.6276, 0.5, 0.5);
  concat.set(c4, 0); concat.set(rest, c4.length); concat.set(e4, c4.length + rest.length);
  const track = trackMonophonicPitch(concat, sr, { windowFrames: 1024, hopFrames: 256 });
  const midis = [...new Set(track.notes.map((x) => x.midi))];
  assert.ok(midis.includes(60), `expected C4 in ${JSON.stringify(midis)}`);
  assert.ok(midis.includes(64), `expected E4 in ${JSON.stringify(midis)}`);
  // Silence yields no notes
  const silent = trackMonophonicPitch(new Float32Array(4096), sr);
  assert.equal(silent.notes.length, 0);
  assert.throws(() => trackMonophonicPitch(new Float32Array(100), sr), /at least 512 samples/);
});
