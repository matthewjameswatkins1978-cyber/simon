import assert from "node:assert/strict";
import test from "node:test";

import {
  INSTRUMENT_LIMITS,
  INSTRUMENT_DEFINITIONS,
  DRUM_MAP,
  compileDrumSampleLibrary,
  selectSampleSlot,
  renderInstrument,
  renderAcousticPiano,
  renderTineEP,
  renderReedEP,
  renderOrgan,
  renderSynthDrumKit,
  renderSampledDrumKit,
  type DrumSampleLibrary,
  type InstrumentEvent,
} from "../src/host/baby-sound-instruments.js";
import { FACTORY_PRESETS } from "../src/baby/sound/index.js";

function rmsWindow(samples: Float64Array, start: number, end: number): number {
  let sum = 0;
  const a = Math.max(0, Math.floor(start));
  const b = Math.min(samples.length, Math.floor(end));
  if (b <= a) return 0;
  for (let i = a; i < b; i++) sum += samples[i]! * samples[i]!;
  return Math.sqrt(sum / (b - a));
}

function brightness(samples: Float64Array, start: number, end: number): number {
  let diff = 0; let energy = 0;
  for (let i = start + 1; i < end; i++) {
    const x = samples[i]!;
    const d = x - samples[i - 1]!;
    diff += d * d;
    energy += x * x;
  }
  return energy > 0 ? diff / energy : 0;
}

function estimateFrequencyZeroCrossings(samples: Float64Array, start: number, end: number, sampleRate: number): number {
  let crossings = 0;
  for (let i = start + 1; i < end; i++) {
    const a = samples[i - 1]!;
    const b = samples[i]!;
    if (a <= 0 && b > 0) crossings++;
  }
  return (crossings * sampleRate) / (end - start);
}

const simplePhrase: InstrumentEvent[] = [
  { note: 60, startBeat: 0, durationBeats: 0.5, velocity: 0.55 },
  { note: 64, startBeat: 0.5, durationBeats: 0.5, velocity: 0.75 },
  { note: 67, startBeat: 1, durationBeats: 1, velocity: 0.9, articulation: "tenuto" },
  { note: 72, startBeat: 2, durationBeats: 0.25, velocity: 0.45, articulation: "staccato" },
];

const thirdPartyIntact = (): void => {
  // Existing 48-preset collection must be preserved by the instruments commission.
  assert.equal(FACTORY_PRESETS.length, 48);
};

test("instruments: definitions cover the five priority instruments and existing presets are preserved", () => {
  thirdPartyIntact();
  const ids = INSTRUMENT_DEFINITIONS.map((d) => d.id);
  for (const id of ["acoustic_piano", "tine_ep", "reed_ep", "drawbar_organ", "synth_drum_kit", "sampled_drum_kit"]) {
    assert.ok(ids.includes(id as never), `missing definition ${id}`);
  }
  for (const d of INSTRUMENT_DEFINITIONS) {
    assert.ok(d.controls.length > 0);
    assert.ok(d.expression.length > 0);
    assert.ok(d.model.length > 0);
  }
  assert.equal(DRUM_MAP[36], "kick");
  assert.equal(DRUM_MAP[46], "open_hat");
});

test("instruments: keyed instruments render deterministic bounded audio with voice cleanup", () => {
  for (const instrument of ["acoustic_piano", "tine_ep", "reed_ep", "drawbar_organ", "tonewheel_organ"] as const) {
    const request = {
      instrument,
      events: simplePhrase,
      bpm: 120,
      totalBeats: 5,
      sampleRate: 16_000,
      params: { sustain: 0.3, releaseMs: 120 },
      seed: 11,
    };
    const a = renderInstrument(request);
    const b = renderInstrument(request);
    assert.equal(a.digest, b.digest, `${instrument} deterministic digest`);
    assert.equal(a.frames, 5 * 0.5 * 16_000);
    assert.ok(a.peak > 0.01, `${instrument} produced audible signal`);
    assert.ok(a.peak <= 1, `${instrument} peak ${a.peak} stays within bounds`);
    assert.equal(a.clippedSamples, 0, `${instrument} no clipping`);
    assert.equal(a.voices.triggeredVoices, 4);
    assert.ok(a.voices.maxPolyphonyReached <= 4);
    assert.equal(a.voices.activeVoicesAtEnd, 0);
    assert.ok(a.tuning.description.includes("12-EDO"));
  }
});

test("instruments: wrappers render each instrument and reject invalid parameters", () => {
  const ev: InstrumentEvent[] = [{ note: 60, startBeat: 0, durationBeats: 1, velocity: 0.8 }];
  assert.ok(renderAcousticPiano(ev, { sampleRate: 8000, seed: 1 }).peak > 0);
  assert.ok(renderTineEP(ev, { sampleRate: 8000, seed: 1 }).peak > 0);
  assert.ok(renderReedEP(ev, { sampleRate: 8000, seed: 1 }).peak > 0);
  assert.ok(renderOrgan(ev, { sampleRate: 8000, seed: 1 }).peak > 0);
  assert.ok(renderSynthDrumKit([{ note: 36, startBeat: 0, durationBeats: 0.25, velocity: 0.9 }], { sampleRate: 8000, seed: 1 }).peak > 0);
  assert.throws(() => renderInstrument({ instrument: "acoustic_piano", events: [{ note: 200, startBeat: 0, durationBeats: 1, velocity: 0.5 }] }), /note must be in \[0,127\]/);
  assert.throws(() => renderInstrument({ instrument: "acoustic_piano", events: [{ note: 60, startBeat: 0, durationBeats: 1, velocity: 1.5 }] }), /velocity/);
  assert.throws(() => renderInstrument({ instrument: "acoustic_piano", events: ev, sampleRate: 100 }), /sampleRate/);
  assert.throws(() => renderInstrument({ instrument: "acoustic_piano", events: ev, params: { tuningCents: 500 } }), /tuningCents/);
  assert.throws(() => renderInstrument({ instrument: "sampled_drum_kit", events: ev }), /sample library/);
  assert.throws(() => renderInstrument({ instrument: "synth_drum_kit", events: [{ note: 100, startBeat: 0, durationBeats: 0.25, velocity: 0.5 }] }), /drum mapping/);
});

test("instruments: velocity controls level and brightness on acoustic piano", () => {
  const base = { bpm: 120, totalBeats: 2, sampleRate: 16_000, seed: 5, params: { brightness: 0.6, sustain: 0, releaseMs: 80 } };
  const soft = renderInstrument({ ...base, instrument: "acoustic_piano", events: [{ note: 60, startBeat: 0, durationBeats: 1, velocity: 0.25 }] });
  const loud = renderInstrument({ ...base, instrument: "acoustic_piano", events: [{ note: 60, startBeat: 0, durationBeats: 1, velocity: 0.95 }] });
  assert.ok(loud.peak > soft.peak * 1.5, `loud peak ${loud.peak} vs soft ${soft.peak}`);
  assert.ok(brightness(loud.samples, 0, 4000) > brightness(soft.samples, 0, 4000), "higher velocity is brighter");
  // Velocity curve parameter changes response deterministically
  const curved = renderInstrument({ ...base, instrument: "acoustic_piano", params: { ...base.params, velocityCurve: 2 }, events: [{ note: 60, startBeat: 0, durationBeats: 1, velocity: 0.5 }] });
  const linear = renderInstrument({ ...base, instrument: "acoustic_piano", events: [{ note: 60, startBeat: 0, durationBeats: 1, velocity: 0.5 }] });
  assert.ok(linear.peak > curved.peak, "velocityCurve=2 reduces mid-velocity level");
});

test("instruments: tuning controls pitch by exact cents (organ 8' drawbar)", () => {
  const render = (tuningCents: number, note = 69, eventCents = 0) => renderOrgan(
    [{ note, startBeat: 0, durationBeats: 1, velocity: 0.8, tuningCents: eventCents }],
    {
      bpm: 60, totalBeats: 1.2, sampleRate: 16_000, seed: 1,
      params: { drawbars: [0, 0, 8, 0, 0, 0, 0, 0, 0], vibrato: 0, chorus: 0, percussion: 0, releaseMs: 20, tuningCents },
    },
  );
  const a = render(0);
  const f0 = estimateFrequencyZeroCrossings(a.samples, 800, 12_000, 16_000);
  assert.ok(Math.abs(f0 - 440) < 4, `untuned A4 frequency ${f0}`);
  const upwards = render(50);
  const fUp = estimateFrequencyZeroCrossings(upwards.samples, 800, 12_000, 16_000);
  assert.ok(Math.abs(fUp / f0 - Math.pow(2, 50 / 1200)) < 0.01, `50-cent ratio ${fUp / f0}`);
  const eventTuned = render(0, 69, 50);
  const fEv = estimateFrequencyZeroCrossings(eventTuned.samples, 800, 12_000, 16_000);
  assert.ok(Math.abs(fEv - fUp) < 2, "per-event tuning matches global tuning for same cents");
  // Note difference of one semitone changes pitch by ~2^(1/12)
  const higher = render(0, 70, 0);
  const f70 = estimateFrequencyZeroCrossings(higher.samples, 800, 12_000, 16_000);
  assert.ok(Math.abs(f70 / f0 - Math.pow(2, 1 / 12)) < 0.01);
});

test("instruments: sustain pedal extends piano tail and articulation shapes gate", () => {
  const noPedal = renderAcousticPiano(
    [{ note: 60, startBeat: 0, durationBeats: 0.5, velocity: 0.8 }],
    { bpm: 60, totalBeats: 2, sampleRate: 16_000, seed: 2, params: { sustain: 0, releaseMs: 60 } },
  );
  const pedal = renderAcousticPiano(
    [{ note: 60, startBeat: 0, durationBeats: 0.5, velocity: 0.8 }],
    { bpm: 60, totalBeats: 2, sampleRate: 16_000, seed: 2, params: { sustain: 0.9, releaseMs: 60 } },
  );
  // Note ends at 0.5 s; pedal keeps sound ringing in the 0.65–0.9 s window
  const tailNo = rmsWindow(noPedal.samples, 0.65 * 16_000, 0.9 * 16_000);
  const tailYes = rmsWindow(pedal.samples, 0.65 * 16_000, 0.9 * 16_000);
  assert.ok(tailYes > tailNo * 2, `pedal tail ${tailYes} vs dry ${tailNo}`);
  assert.ok(pedal.frames === noPedal.frames || pedal.voices.maxPolyphonyReached === 1);

  const stacc = renderAcousticPiano(
    [{ note: 60, startBeat: 0, durationBeats: 1, velocity: 0.9, articulation: "staccato" }],
    { bpm: 120, totalBeats: 2, sampleRate: 16_000, seed: 2, params: { sustain: 0, releaseMs: 40 } },
  );
  const tenuto = renderAcousticPiano(
    [{ note: 60, startBeat: 0, durationBeats: 1, velocity: 0.9, articulation: "tenuto" }],
    { bpm: 120, totalBeats: 2, sampleRate: 16_000, seed: 2, params: { sustain: 0, releaseMs: 40 } },
  );
  const w0 = Math.floor(0.32 * 16_000); const w1 = Math.floor(0.5 * 16_000);
  assert.ok(rmsWindow(tenuto.samples, w0, w1) > rmsWindow(stacc.samples, w0, w1) * 2, "tenuto holds longer than staccato");
});

test("instruments: bounded polyphony steals voices deterministically and cleans up", () => {
  const events: InstrumentEvent[] = Array.from({ length: 8 }, (_, i) => ({
    note: 60 + i,
    startBeat: 0,
    durationBeats: 1,
    velocity: 0.7,
  }));
  const limited = renderAcousticPiano(events, { bpm: 120, totalBeats: 4, sampleRate: 16_000, seed: 3, params: { polyphony: 3, releaseMs: 80, sustain: 0 } });
  assert.ok(limited.voices.stolenVoices >= 5, `stolen ${limited.voices.stolenVoices}`);
  assert.ok(limited.voices.maxPolyphonyReached <= 3);
  assert.equal(limited.voices.triggeredVoices, 8);
  assert.equal(limited.voices.activeVoicesAtEnd, 0);
  assert.ok(limited.peak <= 1);
  const roomy = renderAcousticPiano(events, { bpm: 120, totalBeats: 4, sampleRate: 16_000, seed: 3, params: { polyphony: 16, releaseMs: 80, sustain: 0 } });
  assert.equal(roomy.voices.stolenVoices, 0);
  assert.ok(roomy.voices.maxPolyphonyReached >= 3);
  assert.ok(INSTRUMENT_LIMITS.maxVoices >= 32);
});

test("instruments: synthesis drum kit renders distinct one-shots and hat choke groups", () => {
  const base = { bpm: 120, totalBeats: 2, sampleRate: 16_000, seed: 9 };
  const kick = renderInstrument({ ...base, instrument: "synth_drum_kit", events: [{ note: 36, startBeat: 0, durationBeats: 0.25, velocity: 0.9 }] }).samples;
  const snare = renderInstrument({ ...base, instrument: "synth_drum_kit", events: [{ note: 38, startBeat: 0, durationBeats: 0.25, velocity: 0.9 }] }).samples;
  let diff = 0;
  for (let i = 0; i < kick.length; i++) diff += Math.abs(kick[i]! - snare[i]!);
  assert.ok(diff > 10, "kick and snare render distinct audio");
  // All kit voices produce non-zero signal and different signatures
  const digests = new Set<string>();
  for (const [note, drum] of Object.entries(DRUM_MAP)) {
    const r = renderSynthDrumKit([{ note: Number(note), drum, startBeat: 0, durationBeats: 0.25, velocity: 0.8 }], base);
    assert.ok(r.peak > 0.01, `drum ${drum} audible`);
    assert.equal(r.clippedSamples, 0);
    digests.add(r.digest);
  }
  assert.equal(digests.size, Object.keys(DRUM_MAP).length);
  // open hat choked by closed hat
  const choked = renderSynthDrumKit([
    { note: 46, startBeat: 0, durationBeats: 0.25, velocity: 0.8 },
    { note: 42, startBeat: 0.25, durationBeats: 0.25, velocity: 0.8 },
  ], base);
  assert.ok(choked.voices.chokedVoices >= 1, "open hat choked by closed hat");
  const openOnly = renderSynthDrumKit([{ note: 46, startBeat: 0, durationBeats: 0.25, velocity: 0.8 }], base);
  const lateWindowStart = Math.floor(0.3 * 16_000);
  assert.ok(rmsWindow(openOnly.samples, lateWindowStart, lateWindowStart + 2000) > rmsWindow(choked.samples, lateWindowStart, lateWindowStart + 2000) * 0.5, "choking cuts open hat sustain");
});

// ---------------------------------------------------------------------------
// Sampled drum kit with authorised user-supplied library
// ---------------------------------------------------------------------------

function makeSample(sr: number, hz: number, frames: number, amp = 0.8): Float32Array {
  const a = new Float32Array(frames);
  for (let i = 0; i < frames; i++) a[i] = Math.sin((2 * Math.PI * hz * i) / sr) * Math.exp(-i / (frames / 5)) * amp;
  return a;
}

function makeLibrary(sr = 16_000): DrumSampleLibrary {
  return {
    id: "local-authorized-test-kit",
    description: "Synthetic samples generated inside the test (no protected material).",
    entries: [
      { id: "kick-soft", drum: "kick", roundRobin: true, layers: [{ minVelocity: 0, maxVelocity: 0.55, samples: makeSample(sr, 65, 1600) }] },
      { id: "kick-hard", drum: "kick", roundRobin: true, layers: [{ minVelocity: 0.56, maxVelocity: 1, samples: makeSample(sr, 90, 1600) }] },
      { id: "hat-open-a", drum: "open_hat", roundRobin: true, chokeGroup: "hats", layers: [{ minVelocity: 0, maxVelocity: 1, samples: makeSample(sr, 7000, 6000, 0.4) }] },
      { id: "hat-open-b", drum: "open_hat", roundRobin: true, chokeGroup: "hats", layers: [{ minVelocity: 0, maxVelocity: 1, samples: makeSample(sr, 6500, 6000, 0.4) }] },
      { id: "hat-closed", drum: "closed_hat", chokeGroup: "hats", layers: [{ minVelocity: 0, maxVelocity: 1, samples: makeSample(sr, 9000, 1200, 0.4) }] },
      { id: "snare-soft", drum: "snare", layers: [{ minVelocity: 0, maxVelocity: 0.5, samples: makeSample(sr, 200, 2000) }] },
      { id: "snare-hard", drum: "snare", layers: [{ minVelocity: 0.51, maxVelocity: 1, samples: makeSample(sr, 240, 2000) }] },
    ],
  };
}

test("sampled drums: library validation, velocity layers and round-robin selection", () => {
  const sr = 16_000;
  const lib = compileDrumSampleLibrary(makeLibrary(sr), sr);
  assert.equal(lib.entries.length, 7);
  assert.ok(lib.totalFrames > 0);
  // Velocity layers pick soft/hard deterministically
  const soft = selectSampleSlot(lib, "kick", 0.3, 0);
  const hard = selectSampleSlot(lib, "kick", 0.9, 0);
  assert.equal(soft.id, "kick-soft");
  assert.equal(hard.id, "kick-hard");
  // Round-robin rotates over matching layers
  const rr0 = selectSampleSlot(lib, "open_hat", 0.8, 0);
  const rr1 = selectSampleSlot(lib, "open_hat", 0.8, 1);
  const rr2 = selectSampleSlot(lib, "open_hat", 0.8, 2);
  assert.notEqual(rr0.id, rr1.id);
  assert.equal(rr0.id, rr2.id);
  // Unknown kit piece refused
  assert.throws(() => selectSampleSlot(lib, "cowbell", 0.5, 0), /no entry for drum/);
  // Invalid libraries fail closed
  assert.throws(() => compileDrumSampleLibrary({ id: "bad", entries: [] }), /no entries/);
  assert.throws(() => compileDrumSampleLibrary({ id: "bad", entries: [{ id: "x", drum: "kick", layers: [{ minVelocity: 0.8, maxVelocity: 0.2, samples: [0.1] }] }] }), /velocity layer range/);
  assert.throws(() => compileDrumSampleLibrary({ id: "bad", entries: [{ id: "x", drum: "kick", layers: [{ minVelocity: 0, maxVelocity: 1, samples: [Number.NaN] }] }] }), /non-finite/);
  assert.throws(() => compileDrumSampleLibrary({ id: "bad", entries: [{ id: "x", drum: "kick", layers: [] }] }), /velocity layer/);
  assert.throws(() => compileDrumSampleLibrary({ id: "bad", entries: Array.from({ length: 5 }, (_, i) => ({ id: `e${i}`, drum: "kick", layers: Array.from({ length: 9 }, () => ({ minVelocity: 0, maxVelocity: 1, samples: [0.1] })) })) }), /velocity layers/);
});

test("sampled drums: render uses layers, round-robin, choking and voice cleanup; deterministic", () => {
  const sr = 16_000;
  const lib = makeLibrary(sr);
  const events: InstrumentEvent[] = [
    { note: 36, startBeat: 0, durationBeats: 0.25, velocity: 0.3 },
    { note: 36, startBeat: 0.5, durationBeats: 0.25, velocity: 0.9 },
    { note: 46, startBeat: 1, durationBeats: 2, velocity: 0.8 },
    { note: 42, startBeat: 1.5, durationBeats: 0.25, velocity: 0.8 },
  ];
  const request = { instrument: "sampled_drum_kit" as const, events, bpm: 120, totalBeats: 4, sampleRate: sr, library: lib, seed: 4 };
  const a = renderInstrument(request);
  const b = renderInstrument(request);
  assert.equal(a.digest, b.digest);
  assert.ok(a.peak > 0.05);
  assert.equal(a.clippedSamples, 0);
  assert.ok(a.voices.chokedVoices >= 1, `choke count ${a.voices.chokedVoices}`);
  assert.equal(a.voices.triggeredVoices, 4);
  assert.equal(a.voices.activeVoicesAtEnd, 0);
  // Soft vs hard velocity layer produces distinct audio
  const soft = renderSampledDrumKit([{ note: 36, startBeat: 0, durationBeats: 0.25, velocity: 0.2 }], lib, { bpm: 120, totalBeats: 1, sampleRate: sr, seed: 4 });
  const hard = renderSampledDrumKit([{ note: 36, startBeat: 0, durationBeats: 0.25, velocity: 0.95 }], lib, { bpm: 120, totalBeats: 1, sampleRate: sr, seed: 4 });
  assert.notEqual(soft.digest, hard.digest);
  // Round-robin: two identical hits at the same velocity differ because samples rotate
  const single = renderSampledDrumKit([{ note: 46, startBeat: 0, durationBeats: 0.25, velocity: 0.8 }], lib, { bpm: 120, totalBeats: 1, sampleRate: sr, seed: 4 });
  const pair = renderSampledDrumKit([
    { note: 46, startBeat: 0, durationBeats: 0.25, velocity: 0.8 },
    { note: 46, startBeat: 0.5, durationBeats: 0.25, velocity: 0.8 },
  ], lib, { bpm: 120, totalBeats: 1, sampleRate: sr, seed: 4 });
  // second half of pair differs from first half because round-robin picked the other sample
  let sectionDiff = 0;
  const half = Math.floor(single.samples.length / 2);
  for (let i = 0; i < half - 80; i++) sectionDiff += Math.abs(pair.samples[i]! - single.samples[i]!);
  assert.ok(sectionDiff < 1e-6, `first hit uses first round-robin sample (diff ${sectionDiff})`);
  let secondHalfDiff = 0;
  for (let i = half + 200; i < single.samples.length - 100; i++) secondHalfDiff += Math.abs(pair.samples[i]! - single.samples[i - half]!);
  assert.ok(secondHalfDiff > 0.01, "second hit uses the next round-robin sample");
});

test("instruments: playing test on authorised repo demo material stays bounded and clean", () => {
  // Use the repo's own original demo composition (authorised supplied material) as a playing test.
  // Build a compact piano reduction directly from the demo score's synth steps.
  const demoEvents: InstrumentEvent[] = [
    { note: 60, startBeat: 0, durationBeats: 1, velocity: 0.5, articulation: "legato" },
    { note: 63, startBeat: 0, durationBeats: 1, velocity: 0.45 },
    { note: 67, startBeat: 0, durationBeats: 1, velocity: 0.45 },
    { note: 72, startBeat: 1, durationBeats: 0.5, velocity: 0.8 },
    { note: 70, startBeat: 1.5, durationBeats: 0.5, velocity: 0.6 },
    { note: 67, startBeat: 2, durationBeats: 1, velocity: 0.55, tuningCents: 15 },
    { note: 64, startBeat: 3, durationBeats: 1, velocity: 0.5 },
  ];
  for (const instrument of ["acoustic_piano", "tine_ep", "reed_ep", "drawbar_organ"] as const) {
    const r = renderInstrument({
      instrument, events: demoEvents, bpm: 112, totalBeats: 6, sampleRate: 22_050, seed: 17,
      params: { brightness: 0.7, sustain: 0.4, releaseMs: 180 },
    });
    assert.ok(r.peak > 0.02 && r.peak <= 1, `${instrument} demo peak ${r.peak}`);
    assert.equal(r.clippedSamples, 0);
    assert.equal(r.voices.activeVoicesAtEnd, 0);
    assert.equal(r.voices.triggeredVoices, demoEvents.length);
  }
});
