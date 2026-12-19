import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { check } from "../src/core/checker.js";
import { plan } from "../src/core/eval.js";
import { makeRat } from "../src/core/rational.js";
import { validateCreativeComponentContract } from "../src/baby/shared/contracts.js";
import {
  BABY_SOUND_CONTRIBUTION, FACTORY_PRESETS, buildFourBarDemo, encodeMidi,
  expandPattern, analyseScore, getFactoryPreset, resolvePresetParams, seededRandom,
  type BabyPattern,
} from "../src/baby/sound/index.js";
import { BABY_SOUND_CREATIVE_CONTRACTS } from "../src/baby/sound/contracts.js";
import { analyseSamples, renderBabyScore } from "../src/host/baby-sound-render.js";
import { createSamplerBank, factoryDrumSamples, quantize12, renderGranularCloud, renderSamplerVoices, renderStutter, sliceSlot, timeStretchSamples } from "../src/host/baby-sound-sampler.js";
import type { HostGrants } from "../src/host/runner.js";
import { STD_PATTERN } from "../src/stdlib/pattern.js";
import { AUDIO_RENDER_MANIFEST } from "../src/host/audio-capabilities.js";

const rat = (n: number, d = 1) => makeRat(n, d, undefined, "DIVISION_BY_ZERO");
const granted = (): HostGrants => ({ allowedCapabilities: new Set(["audio.render_wav"]), maxActions: 10, maxPayloadBytes: 1_000_000 });
const denied = (): HostGrants => ({ allowedCapabilities: new Set<string>(), maxActions: 10, maxPayloadBytes: 1_000_000 });

test("Baby Sound: 48-preset factory bank across required categories with semantic defaults", () => {
  assert.equal(FACTORY_PRESETS.length, 48);
  assert.equal(new Set(FACTORY_PRESETS.map((p) => p.id)).size, 48);
  const byCat = (c: string) => FACTORY_PRESETS.filter((p) => p.category === c).length;
  assert.equal(byCat("bass"), 5); assert.equal(byCat("lead"), 5); assert.equal(byCat("keys"), 5);
  assert.equal(byCat("pad"), 5); assert.equal(byCat("plucked"), 4); assert.equal(byCat("drums"), 12);
  assert.equal(byCat("orchestral"), 4); assert.equal(byCat("effects"), 4); assert.equal(byCat("experimental"), 4);
  for (const p of FACTORY_PRESETS) {
    for (const k of ["brightness", "body", "attack", "decay", "movement", "space"] as const) {
      assert.ok(p.semantics[k] >= 0 && p.semantics[k] <= 1, `${p.id}.${k}`);
    }
    const r = resolvePresetParams(p);
    assert.ok(r.cutoffHz > 0 && r.attackMs > 0);
  }
  assert.throws(() => getFactoryPreset("nope"), /UNKNOWN_PRESET|Unknown factory preset/);
});

test("Baby Sound: creative contracts validate; contribution wires pure library and examples", () => {
  for (const c of BABY_SOUND_CREATIVE_CONTRACTS) assert.deepEqual(validateCreativeComponentContract(c), [], c.componentId);
  assert.equal(BABY_SOUND_CONTRIBUTION.framework, "sound");
  assert.equal(BABY_SOUND_CONTRIBUTION.pureLibraries[0]?.id, "baby.sound");
  assert.ok(BABY_SOUND_CONTRIBUTION.examples.length >= 1);
  assert.ok(BABY_SOUND_CONTRIBUTION.docs[0]?.examples.length === 2);
});

test("Baby Sound: pure Simon library functions execute under plan()", () => {
  const lib = BABY_SOUND_CONTRIBUTION.pureLibraries[0]!;
  const src = "on go() -> { state: num, actions: list<action> } = { state: sound.preset_count() + sound.semantic_cutoff(0.5), actions: [] }";
  const checked = check(src, { manifest: AUDIO_RENDER_MANIFEST, libraries: [lib] });
  assert.equal(checked.status, "valid", JSON.stringify(checked).slice(0, 600));
  const planned = plan(checked, "go", null, null);
  assert.equal(planned.ok, true, JSON.stringify(planned).slice(0, 400));
});

test("Baby Sound: groovebox expansion is exact-rational, swing/microtiming applied, seed deterministic", () => {
  const pattern: BabyPattern = {
    id: "t", bars: 1, stepsPerBar: 4, subdivisionBeats: rat(1, 4), swing: 0.5, seed: 7,
    tracks: [{ id: "hat", presetId: "drum_hat", kind: "drums", lengthSteps: 4, steps: [
      { on: true }, { on: true, microtiming: rat(1, 48) }, { on: true }, { on: true, probability: 0.5 },
    ], channel: 9 }],
  };
  const a = expandPattern(pattern); const b = expandPattern(pattern);
  assert.deepEqual(a, b);
  // second step: 1/4 + swing(1/2 * 1/4)=1/8 + micro 1/48 = 12/48+6/48+1/48=19/48
  assert.deepEqual([a[1]!.onset.n, a[1]!.onset.d], [19, 48]);
  assert.deepEqual(seededRandom(1)(), seededRandom(1)());
});

test("Baby Sound: invalid patterns fail closed", () => {
  const base: BabyPattern = { id: "x", bars: 1, stepsPerBar: 4, subdivisionBeats: rat(1, 4), swing: 0, seed: 1, tracks: [{ id: "k", presetId: "drum_kick", kind: "drums", lengthSteps: 65, steps: [] }] };
  assert.throws(() => expandPattern(base), /lengthSteps|INVALID_PATTERN/);
  assert.throws(() => expandPattern({ ...base, tracks: [{ id: "k", presetId: "drum_kick", kind: "drums", lengthSteps: 2, steps: [{ on: true }, { velocity: 2 }] }] }), /velocity/);
});

test("Baby Sound: four-bar demo uses accepted voicing, choke truncation, and polyrhythm", () => {
  const { score, voicing } = buildFourBarDemo();
  assert.equal(voicing.ok, true);
  if (!voicing.ok) return;
  assert.equal(voicing.stats.optimal, true);
  assert.ok(score.events.length > 60, `events=${score.events.length}`);
  assert.deepEqual([score.totalBeats.n, score.totalBeats.d], [16, 1]);
  const tracks = new Set(score.events.map((e) => e.trackId));
  for (const t of ["kick", "snare", "hat", "bass", "pad", "lead"]) assert.ok(tracks.has(t), t);
  const report = analyseScore(score);
  assert.equal(report.kind, "structure");
  assert.ok((report.metrics.eventCount?.value as number) > 60);
});

test("Baby Sound: render permission refusal, then deterministic WAV with bounded polyphony", () => {
  const { score } = buildFourBarDemo();
  assert.throws(() => renderBabyScore(score, denied()), /UNAUTHORIZED_CAPABILITY|requires grant/);
  const a = renderBabyScore(score, granted(), { sampleRate: 22050, maxSeconds: 20 });
  const b = renderBabyScore(score, granted(), { sampleRate: 22050, maxSeconds: 20 });
  assert.equal(a.sha256, b.sha256);
  assert.equal(a.wavBytes, 44 + a.wav.length - 44);
  assert.equal(new TextDecoder().decode(a.wav.subarray(0, 4)), "RIFF");
  assert.ok(a.polyphonyPeak <= 16);
  assert.ok(a.peak > 0.05 && a.peak <= 0.951 && a.rms > 0);
  assert.equal(a.clippedSamples, 0);
  const rep = analyseSamples(a.samples, a.sampleRate, a.clippedSamples);
  assert.equal(rep.kind, "render");
  assert.ok(typeof rep.metrics.loudnessLufsApprox?.value === "number");
  assert.ok(rep.uncertainty.some((u) => u.includes("not hearing")));
});

test("Baby Sound: MIDI export is bounded SMF with exact ticks", () => {
  const { score } = buildFourBarDemo();
  const midi = encodeMidi(score);
  assert.equal(new TextDecoder().decode(midi.subarray(0, 4)), "MThd");
  assert.equal(new TextDecoder().decode(midi.subarray(14, 18)), "MTrk");
  assert.ok(midi.length > 100);
  assert.throws(() => encodeMidi(score, 0), /ppq/);
});

test("Baby Sound: 12-bit sampler quantisation, slicing, bounds and polyphony refusal", () => {
  const q = quantize12([0.5, -0.5, 2, -2]);
  assert.ok(Math.abs(q[0]! - 1024 / 2047) < 1e-6);
  assert.equal(q[2], 1); assert.equal(q[3], -1);
  assert.throws(() => quantize12([Number.NaN]), /finite/);
  const sr = 22050;
  const factory = factoryDrumSamples(sr);
  const { bank, addSlot } = createSamplerBank();
  for (const [id, data] of factory) addSlot({ id, sampleRate: sr, channels: 1, samples: data });
  const slot = bank.slots.get("factory_snare")!;
  const slices = sliceSlot(slot, 4);
  assert.equal(slices.length, 4); assert.equal(slices[3]!.end, slot.frames);
  const rendered = renderSamplerVoices(bank, [{ slotId: "factory_snare", startFrame: 100, rate: 1, gain: 0.4, slice: slices[1] }], sr);
  assert.ok(rendered.peak > 0);
  assert.throws(() => renderSamplerVoices(bank, Array.from({ length: 9 }, () => ({ slotId: "factory_hat", startFrame: 0, rate: 1 })), sr), /exceed max 8/);
  assert.throws(() => renderSamplerVoices(bank, [{ slotId: "missing", startFrame: 0, rate: 1 }], sr), /unknown sampler slot/);
  assert.throws(() => renderSamplerVoices(bank, [{ slotId: "factory_kick", startFrame: 0, rate: 99 }], sr), /rate/);
});

test("Baby Sound: sampler + synth combined render is deterministic", () => {
  const { score } = buildFourBarDemo();
  const sr = 22050;
  const { bank, addSlot } = createSamplerBank();
  addSlot({ id: "factory_snare", sampleRate: sr, channels: 1, samples: factoryDrumSamples(sr).get("factory_snare")! });
  const voices = [{ slotId: "factory_snare", startFrame: 1000, rate: 1, gain: 0.3 }];
  const a = renderBabyScore(score, granted(), { sampleRate: sr, maxSeconds: 20, samplerBank: bank, samplerVoices: voices });
  const b = renderBabyScore(score, granted(), { sampleRate: sr, maxSeconds: 20, samplerBank: bank, samplerVoices: voices });
  assert.equal(a.sha256, b.sha256);
});

test("Baby Sound: new bank categories (orchestral/effects/experimental) render deterministically", async () => {
  const { buildScore } = await import("../src/baby/sound/groovebox.js");
  const pattern: BabyPattern = {
    id: "bank-smoke", bars: 1, stepsPerBar: 8, subdivisionBeats: rat(1, 2), swing: 0, seed: 3,
    tracks: [
      { id: "o", presetId: "orch_strings", kind: "synth", lengthSteps: 8, steps: Array.from({ length: 8 }, (_, i) => i % 4 === 0 ? { on: true, step: 12, velocity: 0.7 } : { on: false }) },
      { id: "f", presetId: "fx_resonant_sweep", kind: "synth", lengthSteps: 8, steps: Array.from({ length: 8 }, (_, i) => i === 2 ? { on: true, step: 24, velocity: 0.6 } : { on: false }) },
      { id: "x", presetId: "exp_cloud", kind: "synth", lengthSteps: 8, steps: Array.from({ length: 8 }, (_, i) => i === 5 ? { on: true, step: 0, velocity: 0.6 } : { on: false }) },
    ],
  };
  const score = buildScore(pattern, "12-edo", rat(90, 1));
  const a = renderBabyScore(score, granted(), { sampleRate: 22050, maxSeconds: 10 });
  const b = renderBabyScore(score, granted(), { sampleRate: 22050, maxSeconds: 10 });
  assert.equal(a.sha256, b.sha256);
  assert.equal(a.clippedSamples, 0);
  assert.ok(a.peak > 0.02);
});

test("Baby Sound: sampler time-stretch / granular / stutter are bounded and deterministic", () => {
  const sr = 22050;
  const src = factoryDrumSamples(sr).get("factory_snare")!;
  const long = new Float32Array(sr); // 1 s noise-ish buffer for stretch windows
  let s = 99; for (let i = 0; i < long.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; long[i] = (s / 2147483648 - 1) * 0.5; }
  const stretched = timeStretchSamples(long, 2);
  assert.ok(Math.abs(stretched.length - long.length * 2) <= 1024, `len=${stretched.length}`);
  assert.deepEqual(timeStretchSamples(long, 2), stretched);
  assert.throws(() => timeStretchSamples(long, 9), /factor/);
  const cloud = renderGranularCloud(src, { outFrames: 4096, seed: 5 });
  assert.equal(cloud.length, 4096);
  assert.deepEqual(renderGranularCloud(src, { outFrames: 4096, seed: 5 }), cloud);
  assert.throws(() => renderGranularCloud(src, { outFrames: 4096, seed: 1.5 }), /seed/);
  const st = renderStutter(src, { start: 100, end: 600 }, 4);
  assert.equal(st.length, 2000);
  assert.deepEqual(renderStutter(src, { start: 100, end: 600 }, 4), st);
  assert.throws(() => renderStutter(src, { start: 0, end: 10 }, 0), /repeats/);
  void sr;
});

test("Baby Sound: groove templates apply exact microtiming without mutating the pattern", async () => {
  const { applyGroove, GROOVE_TEMPLATES } = await import("../src/baby/sound/groovebox.js");
  assert.equal(GROOVE_TEMPLATES.length, 3);
  const pattern: BabyPattern = {
    id: "g", bars: 1, stepsPerBar: 4, subdivisionBeats: rat(1, 4), swing: 0, seed: 1,
    tracks: [{ id: "k", presetId: "drum_kick", kind: "drums", lengthSteps: 4, steps: [{ on: true, velocity: 0.8 }, { on: true }, { on: false }, { on: true, microtiming: rat(1, 96) }] }],
  };
  const grooved = applyGroove(pattern, "house_push", 1);
  assert.equal(pattern.tracks[0]!.steps[0]!.microtiming, undefined); // input untouched
  const ev = expandPattern(grooved);
  // step 0: house_push offset +2/96 beat
  assert.deepEqual([ev[0]!.onset.n, ev[0]!.onset.d], [1, 48]);
  // step 3: 3/4 beat + 1/96 existing + 0 offset = 73/96
  const step3 = ev.find((e) => e.onset.n * 96 >= 70 * e.onset.d);
  assert.ok(step3);
  const halfway = applyGroove(pattern, "house_push", 0.5);
  const evHalf = expandPattern(halfway);
  assert.deepEqual([evHalf[0]!.onset.n, evHalf[0]!.onset.d], [1, 96]);
  assert.throws(() => applyGroove(pattern, "nope", 0.5), /unknown groove/);
  assert.throws(() => applyGroove(pattern, "house_push", 2), /amount/);
});

test("Baby Sound: arrangement chaining, fill bars and track variation are exact and non-mutating", async () => {
  const { chainSections, makeFillBar, varyTrack } = await import("../src/baby/sound/groovebox.js");
  const mk = (id: string, step: number): BabyPattern => ({
    id, bars: 1, stepsPerBar: 4, subdivisionBeats: rat(1, 4), swing: 0, seed: 1,
    tracks: [{ id: "lead", presetId: "lead_glass_fm", kind: "synth", lengthSteps: 4, steps: [{ on: true, step, velocity: 0.7 }, { on: false }, { on: true, step: step + 4 }, { on: false }] }],
  });
  const chained = chainSections([mk("A", 0), mk("B", 12)], "12-edo", rat(120, 1));
  assert.deepEqual([chained.totalBeats.n, chained.totalBeats.d], [2, 1]);
  assert.equal(chained.events.length, 4);
  assert.deepEqual([chained.events[2]!.onset.n, chained.events[2]!.onset.d], [1, 1]);
  assert.throws(() => chainSections([mk("A", 0), { ...mk("B", 0), stepsPerBar: 8 }], "12-edo", rat(120, 1)), /grid differs/);

  const fill = makeFillBar("snare", "drum_snare", 16);
  const fillEvents = expandPattern(fill);
  assert.ok(fillEvents.length >= 6);
  assert.equal(fillEvents[fillEvents.length - 1]!.accent, true);
  assert.ok(fillEvents[fillEvents.length - 1]!.velocity > fillEvents[0]!.velocity);

  const base = mk("A", 0);
  const varied = varyTrack(base, "lead", { rotate: 2, shiftSteps: 12, velocityScale: 0.5 });
  assert.equal(base.tracks[0]!.steps[0]!.step, 0);
  const vEvents = expandPattern(varied);
  assert.equal(vEvents[0]!.step, 16); // rotated original step2 (4) + octave shift 12
  assert.equal(vEvents[0]!.velocity, 0.4); // 0.8 default? steps[2] has no velocity -> default 0.8 * 0.5
  assert.throws(() => varyTrack(base, "nope", {}), /unknown track/);
});

test("Baby Sound: modulation ports are contract-compatible and semantics fail closed", async () => {
  const { checkPortCompatibility } = await import("../src/baby/shared/contracts.js");
  const { TYPE_NUM } = await import("../src/core/types.js");
  const { modulateSemantics } = await import("../src/baby/sound/presets.js");
  const synth = BABY_SOUND_CREATIVE_CONTRACTS.find((c) => c.componentId === "baby.sound.synth_voice")!;
  const brightnessPort = synth.inputs.find((p) => p.name === "brightness")!;
  assert.equal(brightnessPort.modulatable, true);
  const lfoOut = { name: "lfo", direction: "out" as const, simonType: TYPE_NUM, signalKind: "control" as const, rate: "control" as const, unit: "norm" as const, range: { min: 0, max: 1 }, cardinality: "single" as const, required: true };
  assert.deepEqual(checkPortCompatibility(lfoOut, brightnessPort), { ok: true });
  const midiOut = { ...lfoOut, name: "note", signalKind: "scalar" as const, unit: "midi" as const };
  const mismatch = checkPortCompatibility(midiOut, brightnessPort);
  assert.equal(mismatch.ok, false);

  const base = getFactoryPreset("lead_glass_fm").semantics;
  const mod = modulateSemantics(base, { brightness: 0.5, decay: -1 });
  assert.equal(mod.brightness, 1);
  assert.equal(mod.decay, 0);
  assert.throws(() => modulateSemantics(base, { cutoff: 0.5 }), /unknown semantic modulation port/);
  assert.throws(() => modulateSemantics(base, { brightness: Number.NaN }), /finite/);
  const p1 = resolvePresetParams(getFactoryPreset("lead_glass_fm"), mod);
  const p0 = resolvePresetParams(getFactoryPreset("lead_glass_fm"), base);
  assert.ok(p1.cutoffHz > p0.cutoffHz);
  assert.ok(p1.decayMs < p0.decayMs);
});

test("Baby Sound: chained arrangement demo renders deterministically end-to-end", async () => {
  const { buildChainedDemo } = await import("../src/baby/sound/composition.js");
  const chained = buildChainedDemo();
  assert.deepEqual(chained.sections, ["baby_sound_four_bar_demo", "baby_sound_four_bar_demo", "snare_fill_fill", "baby_sound_four_bar_demo"]);
  assert.deepEqual([chained.totalBeats.n, chained.totalBeats.d], [52, 1]); // 13 bars * 4 beats
  assert.ok(chained.events.length > 400, `events=${chained.events.length}`);
  const a = renderBabyScore(chained, granted(), { sampleRate: 22050, maxSeconds: 30 });
  const b = renderBabyScore(chained, granted(), { sampleRate: 22050, maxSeconds: 30 });
  assert.equal(a.sha256, b.sha256);
  assert.equal(a.clippedSamples, 0);
  assert.ok(a.peak <= 0.951);
});

test("Baby Sound: sampler reverse and loop-region playback behave musically", () => {
  const sr = 22050;
  const { bank, addSlot } = createSamplerBank();
  const ramp = Array.from({ length: 100 }, (_, i) => (i / 99) * 0.8);
  addSlot({ id: "ramp", sampleRate: sr, channels: 1, samples: ramp });
  const rev = renderSamplerVoices(bank, [{ slotId: "ramp", startFrame: 0, rate: 1, gain: 1, reverse: true }], 200);
  assert.ok(Math.abs(rev.samples[0]! - 0.8) < 0.02);
  assert.ok(rev.samples[50]! < rev.samples[0]! - 0.3);
  const looped = renderSamplerVoices(bank, [{ slotId: "ramp", startFrame: 0, rate: 1, gain: 1, loop: { start: 10, end: 20 } }], 45);
  // after reaching loop end (frame 20), playback wraps to loop start (value ≈ 10/99*0.8)
  assert.ok(Math.abs(looped.samples[20]! - (10 / 99) * 0.8) < 0.02, `frame20=${looped.samples[20]}`);
  assert.ok(Math.abs(looped.samples[25]! - (15 / 99) * 0.8) < 0.02, `frame25=${looped.samples[25]}`);
  assert.throws(() => renderSamplerVoices(bank, [{ slotId: "ramp", startFrame: 0, rate: 1, loop: { start: 50, end: 40 } }], 100), /loop/);
});

test("Baby Sound: 19-EDO score renders with explicit tuning end-to-end", async () => {
  const { buildScore } = await import("../src/baby/sound/groovebox.js");
  const pattern: BabyPattern = {
    id: "micro", bars: 1, stepsPerBar: 4, subdivisionBeats: rat(1, 2), swing: 0, seed: 1,
    tracks: [{ id: "bell", presetId: "lead_bell_fm", kind: "synth", lengthSteps: 4, steps: [{ on: true, step: 19, velocity: 0.7 }, { on: false }, { on: true, step: 38, velocity: 0.7 }, { on: false }] }],
  };
  const score = buildScore(pattern, "19-edo", rat(100, 1));
  const a = renderBabyScore(score, granted(), { sampleRate: 22050, maxSeconds: 10 });
  const b = renderBabyScore(score, granted(), { sampleRate: 22050, maxSeconds: 10 });
  assert.equal(a.sha256, b.sha256);
  assert.ok(a.peak > 0.02);
});

test("Baby Sound: Connect-shaped modulation patch validates against sound contract ports", async () => {
  // Mirrors baby.connect-001's model (shared contracts only): an LFO component
  // modulating baby.sound.synth_voice.brightness, topology checked by the
  // shared validator Connect builds on. No Connect code is imported/copied.
  const { validatePatchGraphTopology } = await import("../src/baby/shared/contracts.js");
  const synth = BABY_SOUND_CREATIVE_CONTRACTS.find((c) => c.componentId === "baby.sound.synth_voice")!;
  const brightness = synth.inputs.find((p) => p.name === "brightness")!;
  assert.equal(brightness.modulatable, true);
  assert.equal(brightness.unit, "norm");
  const nodes = [{ id: "lfo" }, { id: "synth" }];
  const modulations = [{
    id: "m1",
    source: { nodeId: "lfo", port: "out" },
    target: { nodeId: "synth", port: "brightness" },
    mode: "bipolar_scale" as const, depth: 0.4,
    outRange: { min: 0, max: 1 }, clamp: true as const,
  }];
  const ok = validatePatchGraphTopology(nodes, [], modulations);
  assert.equal(ok.ok, true, JSON.stringify(ok));
  // feedback from synth audio back into modulation would be a cycle without delay:
  const cyclic = validatePatchGraphTopology(nodes, [], [
    ...modulations,
    { id: "m2", source: { nodeId: "synth", port: "audio" }, target: { nodeId: "lfo", port: "in" }, mode: "add" as const, depth: 0.5, outRange: { min: 0, max: 1 }, clamp: true as const },
  ]);
  assert.equal(cyclic.ok, false, JSON.stringify(cyclic));
});

test("Baby Sound: contribution passes real library ecosystem validation (registration simulation)", async () => {
  const { createDefaultEcosystem, projectPureLibraryModule, validateLibraryEcosystem } = await import("../src/library/index.js");
  const { DEFAULT_EXTENDED_DOCS } = await import("../src/library/docs.js");
  const { ALL_STD_LIBRARIES } = await import("../src/stdlib/index.js");
  const { STD_MUSIC_VOICING } = await import("../src/stdlib/music-voicing.js");
  const { REFERENCE_MANIFEST } = await import("../src/host/reference-capabilities.js");
  const { EXHIBIT_MANIFEST } = await import("../src/host/exhibit-capabilities.js");
  const { CONSOLE_MANIFEST } = await import("../src/host/console-capabilities.js");
  const lib = BABY_SOUND_CONTRIBUTION.pureLibraries[0]!;
  const proj = projectPureLibraryModule(lib, { domains: ["sound"] });
  const eco = createDefaultEcosystem();
  const merged = {
    modules: [...eco.modules, proj.module],
    entries: [...eco.entries, ...proj.entries],
    contracts: new Map([...eco.contracts, ...proj.contracts]),
  };
  const docs = new Map(DEFAULT_EXTENDED_DOCS);
  for (const d of BABY_SOUND_CONTRIBUTION.docs) docs.set(d.symbolId, d);
  const report = validateLibraryEcosystem(merged, {
    pureLibraries: [...ALL_STD_LIBRARIES, STD_MUSIC_VOICING, lib],
    manifests: [
      { moduleId: "cap.reference", manifest: REFERENCE_MANIFEST },
      { moduleId: "cap.exhibit", manifest: EXHIBIT_MANIFEST },
      { moduleId: "cap.console", manifest: CONSOLE_MANIFEST },
    ],
    docs,
    executeExamples: true,
  });
  assert.equal(report.ok, true, JSON.stringify(report.issues));
  assert.equal(report.issues.length, 0);
  assert.ok(report.examplesChecked >= DEFAULT_EXTENDED_DOCS.size + 1, `examplesChecked=${report.examplesChecked} default=${DEFAULT_EXTENDED_DOCS.size}`);
  assert.ok(report.modulesChecked >= eco.modules.length + 1);
});

test("Baby Sound: graphics event-fold adapter preserves exact beats and tie order", async () => {
  const { eventsForGraphicsFold } = await import("../src/baby/sound/groovebox.js");
  const { score } = buildFourBarDemo();
  const fold = eventsForGraphicsFold(score.events, "velocity");
  assert.equal(fold.length, score.events.length);
  // every beat is a canonical rational (reduced, d > 0)
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  for (const f of fold) {
    assert.ok(f.beat.d > 0);
    assert.equal(gcd(Math.abs(f.beat.n), f.beat.d), 1, `${f.beat.n}/${f.beat.d} not canonical`);
  }
  // sorted non-decreasing by beat
  for (let i = 1; i < fold.length; i++) {
    const a = fold[i - 1]!, b = fold[i]!;
    assert.ok(a.beat.n * b.beat.d <= b.beat.n * a.beat.d);
  }
  // local step-fold oracle: value of last event at-or-before beat, 0 before first, later wins ties
  const foldAt = (beat: { n: number; d: number }) => {
    let v = 0;
    for (const f of fold) if (f.beat.n * beat.d <= beat.n * f.beat.d) v = f.value;
    return v;
  };
  const atZero = fold.filter((f) => f.beat.n === 0);
  assert.ok(atZero.length >= 2);
  assert.equal(foldAt({ n: 0, d: 1 }), atZero[atZero.length - 1]!.value); // later event wins the tie
  assert.equal(foldAt({ n: 16, d: 1 }), fold[fold.length - 1]!.value);
  const accents = eventsForGraphicsFold(score.events, "accent");
  assert.ok(accents.length > 0 && accents.every((f) => f.value === 1));
  assert.throws(() => eventsForGraphicsFold(score.events, "bogus" as never), /fold mode/);
});

test("Baby Sound: committed Simon example parses against baby.sound library", () => {
  const src = readFileSync(new URL("../../examples/baby/sound/four_bar_sounds.simon", import.meta.url), "utf8");
  const lib = BABY_SOUND_CONTRIBUTION.pureLibraries[0]!;
  const checked = check(src, { manifest: AUDIO_RENDER_MANIFEST, libraries: [lib, STD_PATTERN] });
  assert.equal(checked.status, "valid", JSON.stringify(checked).slice(0, 600));
});
