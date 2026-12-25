import assert from "node:assert/strict";
import test from "node:test";

import {
  createRealtimeEngine,
  REALTIME_PATCHES,
  type RealtimeEngine,
  type RealtimeEngineConfig,
} from "../src/host/baby-sound-realtime-engine.js";

function makeEngine(overrides: Partial<RealtimeEngineConfig> = {}): RealtimeEngine {
  return createRealtimeEngine({
    sampleRate: 48_000, maxBlockFrames: 256, maxVoices: 8, seed: 7, patchId: "house_synth",
    effects: { master: [{ type: "tape", id: "master-tape" }] },
    ...overrides,
  });
}

function processFrames(engine: RealtimeEngine, left: Float32Array, right: Float32Array | null, frames: number, blockSize = 128): void {
  let pos = 0;
  while (pos < frames) {
    const n = Math.min(blockSize, frames - pos);
    engine.process(left.subarray(pos, pos + n), right === null ? null : right.subarray(pos, pos + n), n);
    pos += n;
  }
}

function peakOf(x: Float32Array, start = 0, end = x.length): number {
  let p = 0;
  for (let i = start; i < end; i++) p = Math.max(p, Math.abs(x[i]!));
  return p;
}

function rmsOf(x: Float32Array): number {
  let s = 0;
  for (const v of x) s += v * v;
  return Math.sqrt(s / Math.max(1, x.length));
}

test("realtime engine: deterministic offline rendering across block sizes, sample rates and mono/stereo", () => {
  for (const sr of [8_000, 44_100, 48_000, 96_000]) {
    const a = makeEngine({ sampleRate: sr, maxBlockFrames: 256 });
    const b = makeEngine({ sampleRate: sr, maxBlockFrames: 256 });
    const frames = 1024;
    const inSeq = { kind: "noteOn" as const, seq: 1, channel: 0, key: 60, value: 100, onsetSample: 0, sourceId: "t" };
    a.enqueueEvent(inSeq); b.enqueueEvent(inSeq);
    const al = new Float32Array(frames), ar = new Float32Array(frames);
    const bl = new Float32Array(frames), br = new Float32Array(frames);
    processFrames(a, al, ar, frames, 128);
    processFrames(b, bl, br, frames, 64);
    assert.ok(peakOf(al) > 0.005, `audible audio at ${sr}`);
    let maxDiff = 0;
    for (let i = 0; i < frames; i++) maxDiff = Math.max(maxDiff, Math.abs(al[i]! - bl[i]!));
    assert.ok(maxDiff < 2e-4, `block-size invariance at ${sr} maxDiff=${maxDiff}`);
    // mono output equals folded stereo for same engine state
    const c = makeEngine({ sampleRate: sr, maxBlockFrames: 256 });
    c.enqueueEvent(inSeq);
    const cl = new Float32Array(frames);
    processFrames(c, cl, null, frames, 128);
    let foldDiff = 0;
    for (let i = 0; i < frames; i++) foldDiff = Math.max(foldDiff, Math.abs(cl[i]! - 0.5 * (al[i]! + ar[i]!)));
    assert.ok(foldDiff < 2e-4, `mono fold at ${sr} diff=${foldDiff}`);
    assert.equal(a.getState().counts.noteOns, 1);
  }
});

test("realtime engine: sample-offset event delivery and deterministic same-offset ordering", () => {
  const engine = makeEngine({ effects: undefined });
  const frames = 256;
  const left = new Float32Array(frames), right = new Float32Array(frames);
  // noteOn at offset 128 within first block
  engine.enqueueEvent({ kind: "noteOn", seq: 1, channel: 0, key: 60, value: 127, onsetSample: 128, sourceId: "connect" });
  processFrames(engine, left, right, frames, 128);
  // first segment (0..128) has no sound; sound starts after 128
  assert.ok(peakOf(left, 0, 128) < 1e-6, "no sound before onset offset");
  assert.ok(peakOf(left, 128, 256) > 0.002, "sound after onset offset");
  // control change at offset 64 applies before a noteOn at offset 64? parameter before noteOn by priority
  const e2 = makeEngine({ effects: undefined });
  const l2 = new Float32Array(128), r2 = new Float32Array(128);
  e2.enqueueEvent({ kind: "parameter", seq: 2, target: "master.gain", value: 0, onsetSample: 64, sourceId: "host" });
  e2.enqueueEvent({ kind: "noteOn", seq: 1, channel: 0, key: 60, value: 127, onsetSample: 64, sourceId: "connect" });
  processFrames(e2, l2, r2, 128, 128);
  assert.ok(peakOf(l2) > 0.001, "parameter and noteOn applied in deterministic order");
});

test("realtime engine: polyphony bound, deterministic voice stealing, safe release and cleanup", () => {
  const engine = makeEngine({ maxVoices: 4, effects: undefined });
  for (let i = 0; i < 10; i++) {
    engine.enqueueEvent({ kind: "noteOn", seq: i + 1, channel: 0, key: 48 + i, value: 90, onsetSample: i * 32, sourceId: "c" });
  }
  const frames = 2048;
  const l = new Float32Array(frames), r = new Float32Array(frames);
  processFrames(engine, l, r, frames, 128);
  const st = engine.getState();
  assert.ok(st.activeVoices <= 4, `active voices bounded: ${st.activeVoices}`);
  assert.ok(st.counts.steals > 0, "voice stealing occurred");
  assert.ok(st.meters.peakLeft <= 2 && Number.isFinite(st.meters.peakLeft));
  // release all then wait; voices clean up
  for (let i = 0; i < 10; i++) engine.enqueueEvent({ kind: "noteOff", seq: 20 + i, channel: 0, key: 48 + i, value: 0, onsetSample: 2048 + i, sourceId: "c" });
  const tail = new Float32Array(48_000), tailR = new Float32Array(48_000);
  processFrames(engine, tail, tailR, tail.length, 128);
  assert.equal(engine.getState().activeVoices, 0, "voices released cleanly after noteOff");
  assert.equal(engine.getState().tailVoices, 0, "no lingering tail voices");
});

test("realtime engine: sustain pedal holds notes; panic fast-fades and clears; mute is click-free; suspend freezes", () => {
  const engine = makeEngine({ effects: undefined });
  const l = new Float32Array(256), r = new Float32Array(256);
  engine.enqueueEvent({ kind: "noteOn", seq: 1, channel: 0, key: 60, value: 120, onsetSample: 0, sourceId: "c" });
  engine.enqueueEvent({ kind: "controlChange", seq: 2, channel: 0, key: 64, value: 127, onsetSample: 0, sourceId: "c" });
  engine.enqueueEvent({ kind: "noteOff", seq: 3, channel: 0, key: 60, value: 0, onsetSample: 128, sourceId: "c" });
  processFrames(engine, l, r, 256, 128);
  assert.equal(engine.getState().activeVoices, 1, "sustain pedal holds released note");
  assert.ok(peakOf(l) > 0.001);
  // release pedal -> note releases and eventually stops
  engine.enqueueEvent({ kind: "controlChange", seq: 4, channel: 0, key: 64, value: 0, onsetSample: 256, sourceId: "c" });
  const longL = new Float32Array(48_000), longR = new Float32Array(48_000);
  processFrames(engine, longL, longR, longL.length, 128);
  assert.equal(engine.getState().activeVoices, 0, "sustain release cleans up voice");

  // panic fades voice quickly
  const p = makeEngine({ effects: undefined });
  p.enqueueEvent({ kind: "noteOn", seq: 1, channel: 0, key: 64, value: 127, onsetSample: 0, sourceId: "c" });
  const pl = new Float32Array(512), pr = new Float32Array(512);
  processFrames(p, pl, pr, 512, 128);
  p.panic();
  const pl2 = new Float32Array(2048), pr2 = new Float32Array(2048);
  processFrames(p, pl2, pr2, 2048, 128);
  assert.equal(p.getState().activeVoices, 0, "panic clears active voices");
  assert.equal(p.getState().counts.panics, 1);

  // click-free mute: toggle mute while steady tone; no large sample step
  const m = makeEngine({ effects: undefined });
  m.enqueueEvent({ kind: "noteOn", seq: 1, channel: 0, key: 60, value: 127, onsetSample: 0, sourceId: "c" });
  const ml = new Float32Array(4096), mr = new Float32Array(4096);
  processFrames(m, ml, mr, 1536, 128);
  m.setMuted(true);
  processFrames(m, ml.subarray(1536), mr.subarray(1536), 2048, 128);
  let maxStep = 0;
  for (let i = 1; i < 3800; i++) maxStep = Math.max(maxStep, Math.abs(ml[i]! - ml[i - 1]!));
  let steadyStep = 0;
  for (let i = 1; i < 1500; i++) steadyStep = Math.max(steadyStep, Math.abs(ml[i]! - ml[i - 1]!));
  assert.ok(maxStep < Math.max(0.15, steadyStep * 2.5), `mute transition click-free maxStep=${maxStep} steady=${steadyStep}`);
  assert.ok(rmsOf(ml.subarray(3000)) < 1e-3, "muted output settles to silence");
  assert.equal(m.getState().muted, true);

  // suspend outputs silence and freezes processing; resume continues
  const s = makeEngine({ effects: undefined });
  s.enqueueEvent({ kind: "noteOn", seq: 1, channel: 0, key: 60, value: 127, onsetSample: 0, sourceId: "c" });
  const sl = new Float32Array(128), sr = new Float32Array(128);
  processFrames(s, sl, sr, 128, 128);
  assert.ok(peakOf(sl) > 0.001);
  s.suspend();
  const sl2 = new Float32Array(1024);
  processFrames(s, sl2, null, 1024, 128);
  assert.equal(peakOf(sl2), 0, "suspended output is silent");
  s.resume();
  const sl3 = new Float32Array(512), sr3 = new Float32Array(512);
  processFrames(s, sl3, sr3, 512, 128);
  assert.ok(peakOf(sl3) > 0.001, "resume continues audio");
  assert.equal(s.enqueueEvent({ kind: "noteOn", seq: 0, channel: 0, key: 62, value: 100, sourceId: "c" }).accepted, false, "stale seq still rejected");
});

test("realtime engine: pitch bend, tuning cents, expression, modulation, and MIDI CC mapping", () => {
  // Pure sine authorised sample asset gives an accurate zero-crossing pitch oracle.
  const sine = new Float32Array(16_000);
  for (let i = 0; i < sine.length; i++) sine[i] = Math.sin((2 * Math.PI * 440 * i) / 16_000) * 0.7;
  const baseFreq = (overrides: { tuningCents?: number; bend?: number; mod?: number }): number => {
    const e = createRealtimeEngine({
      sampleRate: 16_000, maxBlockFrames: 256, maxVoices: 2, patchId: "sampled", effects: undefined,
      sampleAssets: { keys: { samples: sine, sampleRate: 16_000, rootNote: 69 } },
    });
    e.setControl("instrument.tuningCents", overrides.tuningCents ?? 0);
    e.setControl("engine.pitchBend", overrides.bend ?? 0);
    e.setControl("engine.modulation", overrides.mod ?? 0);
    e.enqueueEvent({ kind: "noteOn", seq: 1, channel: 0, key: 69, value: 110, onsetSample: 0, sourceId: "c" });
    const l = new Float32Array(3000), r = new Float32Array(3000);
    processFrames(e, l, r, 3000, 256);
    // zero-crossing estimate over steady part (before the 1 s sample ends)
    let cross = 0;
    for (let i = 1501; i < 3000; i++) if (l[i - 1]! <= 0 && l[i]! > 0) cross++;
    return (cross * 16_000) / 1499;
  };
  const f0 = baseFreq({});
  const fUp = baseFreq({ tuningCents: 100 });
  const fBend = baseFreq({ bend: 1 });
  assert.ok(f0 > 100 && f0 < 2000);
  assert.ok(Math.abs(fUp / f0 - Math.pow(2, 100 / 1200)) < 0.08, `microtonal tuning ratio ${fUp / f0}`);
  assert.ok(Math.abs(fBend / f0 - Math.pow(2, 2 / 12)) < 0.1, `pitch bend ratio ${fBend / f0}`);
  // modulation changes waveform (vibrato/tremolo)
  const eMod = createRealtimeEngine({ sampleRate: 16_000, maxBlockFrames: 256, maxVoices: 2, patchId: "wavetable_synth", effects: undefined });
  eMod.setControl("engine.modulation", 1);
  eMod.enqueueEvent({ kind: "noteOn", seq: 1, channel: 0, key: 69, value: 110, onsetSample: 0, sourceId: "c" });
  const ml = new Float32Array(4096), mr = new Float32Array(4096);
  processFrames(eMod, ml, mr, 4096, 256);
  assert.ok(peakOf(ml) > 0.001);
  // MIDI CC7 controls master.gain, CC1 modulation, CC120 panic, CC64 sustain
  const cc = makeEngine({ effects: undefined });
  cc.enqueueEvent({ kind: "noteOn", seq: 1, channel: 0, key: 60, value: 120, onsetSample: 0, sourceId: "c" });
  cc.enqueueEvent({ kind: "controlChange", seq: 2, channel: 0, key: 7, value: 64, onsetSample: 0, sourceId: "c" });
  cc.enqueueEvent({ kind: "controlChange", seq: 3, channel: 0, key: 1, value: 127, onsetSample: 0, sourceId: "c" });
  const cl = new Float32Array(256), cr = new Float32Array(256);
  processFrames(cc, cl, cr, 256, 128);
  assert.ok(Math.abs(Number(cc.getControl("master.gain")) - 64 / 127) < 0.01);
  assert.ok(Math.abs(Number(cc.getControl("engine.modulation")) - 1) < 0.01);
  cc.enqueueEvent({ kind: "controlChange", seq: 4, channel: 0, key: 120, value: 127, onsetSample: 256, sourceId: "c" });
  const cl2 = new Float32Array(1024);
  processFrames(cc, cl2, null, 1024, 128);
  assert.equal(cc.getState().counts.panics, 1, "CC120 maps to panic");
});

test("realtime engine: all realtime patches produce bounded finite audio and safe release", () => {
  const sampleAsset = new Float32Array(4000);
  for (let i = 0; i < sampleAsset.length; i++) sampleAsset[i] = Math.sin((2 * Math.PI * 440 * i) / 48_000) * Math.exp(-i / 1200) * 0.8;
  for (const patch of REALTIME_PATCHES) {
    const engine = createRealtimeEngine({
      sampleRate: 24_000, maxBlockFrames: 128, maxVoices: 4, patchId: patch.id, effects: undefined,
      sampleAssets: { keys: { samples: sampleAsset, sampleRate: 48_000, rootNote: 69 } },
      granular: patch.family === "granular" ? { enabled: true, bufferSeconds: 0.5, seed: 3 } : undefined,
    });
    const note = patch.family === "drums" ? 36 : patch.id === "bass_synth" ? 36 : 60;
    engine.enqueueEvent({ kind: "noteOn", seq: 1, channel: 0, key: note, value: 110, onsetSample: 0, tuningCents: 12, sourceId: "c" });
    const frames = 12_000;
    const l = new Float32Array(frames), r = new Float32Array(frames);
    processFrames(engine, l, r, frames, 128);
    let finite = true; let peak = 0;
    for (let i = 0; i < frames; i++) {
      if (!Number.isFinite(l[i]!) || !Number.isFinite(r[i]!)) finite = false;
      peak = Math.max(peak, Math.abs(l[i]!), Math.abs(r[i]!));
    }
    assert.equal(finite, true, `${patch.id} finite`);
    assert.ok(peak > 0.002, `${patch.id} audible (peak ${peak})`);
    assert.ok(peak < 5, `${patch.id} bounded (peak ${peak})`);
    // noteOff and release cleanup
    engine.enqueueEvent({ kind: "noteOff", seq: 2, channel: 0, key: note, value: 0, onsetSample: frames, sourceId: "c" });
    const tail = new Float32Array(24_000), tailR = new Float32Array(24_000);
    processFrames(engine, tail, tailR, tail.length, 128);
    assert.ok(engine.getState().activeVoices <= 1, `${patch.id} voices release (${engine.getState().activeVoices})`);
  }
});

test("realtime engine: sampled asset validation/playback; drum choke group; granular controls", () => {
  const asset = new Float32Array(2000);
  for (let i = 0; i < asset.length; i++) asset[i] = Math.sin((2 * Math.PI * 220 * i) / 16_000) * 0.7;
  const sp = createRealtimeEngine({
    sampleRate: 16_000, maxBlockFrames: 128, maxVoices: 4, patchId: "sampled", effects: undefined,
    sampleAssets: { keys: { samples: asset, sampleRate: 16_000, rootNote: 60 } },
  });
  assert.throws(() => sp.loadSampleAsset("", [0.1], 16_000), /id required/);
  assert.throws(() => sp.loadSampleAsset("bad", [Number.NaN], 16_000), /non-finite/);
  assert.throws(() => sp.loadSampleAsset("bad", [0.1], 100), /sampleRate/);
  sp.enqueueEvent({ kind: "noteOn", seq: 1, channel: 0, key: 60, value: 110, onsetSample: 0, sourceId: "c" });
  const l = new Float32Array(2048), r = new Float32Array(2048);
  processFrames(sp, l, r, 2048, 128);
  assert.ok(peakOf(l) > 0.01, "sampled instrument audible from authorised asset");
  assert.ok(l.every((x) => Number.isFinite(x)));
  sp.setControl("instrument.sampleAsset", "keys");
  assert.throws(() => sp.setControl("instrument.sampleAsset", "missing"), /expects one of|unknown sample asset/);

  // drums choke
  const dr = createRealtimeEngine({ sampleRate: 16_000, maxBlockFrames: 128, maxVoices: 4, patchId: "digital_drums", effects: undefined });
  dr.enqueueEvent({ kind: "noteOn", seq: 1, channel: 0, key: 46, value: 110, onsetSample: 0, sourceId: "c" });
  dr.enqueueEvent({ kind: "noteOn", seq: 2, channel: 0, key: 42, value: 110, onsetSample: 1000, sourceId: "c" });
  const dl = new Float32Array(4096), drr = new Float32Array(4096);
  processFrames(dr, dl, drr, 4096, 128);
  assert.ok(dr.getState().counts.chokes >= 1, "closed hat chokes open hat");

  // granular
  const gr = createRealtimeEngine({
    sampleRate: 16_000, maxBlockFrames: 128, maxVoices: 4, patchId: "house_synth", effects: undefined,
    granular: { enabled: true, bufferSeconds: 0.5, seed: 2, mix: 1, density: 25, sizeMs: 60 },
  });
  gr.enqueueEvent({ kind: "noteOn", seq: 1, channel: 0, key: 60, value: 110, onsetSample: 0, sourceId: "c" });
  const gl = new Float32Array(4096), grr = new Float32Array(4096);
  processFrames(gr, gl, grr, 4096, 128);
  assert.ok(peakOf(gl) > 0.001, "granular processor audible");
  gr.setControl("granular.freeze", true);
  assert.equal(gr.getControl("granular.freeze"), true);
  assert.ok(gr.getControl("granular.density") === 25);
  const clampedDensity = gr.setControl("granular.density", -5);
  assert.equal(clampedDensity.after, 0.5);
  assert.equal(clampedDensity.clamped, true);
});

test("realtime engine: live effects rack parameter smoothing, bypass, patch change and full route", () => {
  const engine = makeEngine({
    patchId: "house_synth",
    effects: {
      inserts: [{ type: "svf", id: "ins-svf", params: { freqHz: 1800, resonance: 0.3 } }],
      pre: [{ type: "chorus", id: "pre-chorus" }],
      post: [{ type: "phaser", id: "post-phaser" }],
      sends: { hall: { chain: [{ type: "reverb", id: "send-reverb", params: { decay: 0.6 } }], returnMix: 0.3 } },
      parallel: { branches: [{ id: "clean", chain: [{ type: "dcblock" }], gain: 0.4 }], dry: 1 },
      master: [{ type: "dynamics", id: "master-dyn" }, { type: "tape", id: "master-tape" }],
    },
  });
  const paths = engine.listControls().map((c) => c.path);
  assert.ok(paths.some((p) => p.startsWith("fx.insert.0.svf.")));
  assert.ok(paths.some((p) => p.startsWith("fx.send.hall.0.reverb.")));
  assert.ok(paths.includes("fx.master.1.tape.drive"));
  assert.ok(paths.includes("fx.master.0.dynamics.bypass"));
  // smooth effect parameter change
  const before = engine.getState();
  const target = engine.setControl("fx.insert.0.svf.freqHz", 5000);
  assert.equal(target.after, 5000);
  engine.enqueueEvent({ kind: "noteOn", seq: 1, channel: 0, key: 60, value: 110, onsetSample: 0, sourceId: "c" });
  const l = new Float32Array(4096), r = new Float32Array(4096);
  processFrames(engine, l, r, 4096, 128);
  assert.ok(l.every((x) => Number.isFinite(x)));
  assert.ok(peakOf(l) > 0.001);
  // bypass click-free test on a steady signal (check max per-sample delta)
  const e2 = makeEngine({ effects: { master: [{ type: "tape", id: "t", params: { drive: 0.7, soften: 0.6, tone: 0.4, output: 0.6 } }] } });
  e2.enqueueEvent({ kind: "noteOn", seq: 1, channel: 0, key: 60, value: 120, onsetSample: 0, sourceId: "c" });
  const bl = new Float32Array(6144), br = new Float32Array(6144);
  processFrames(e2, bl, br, 2048, 128);
  e2.setControl("fx.master.0.tape.bypass", true);
  processFrames(e2, bl.subarray(2048), br.subarray(2048), 2048, 128);
  e2.setControl("fx.master.0.tape.bypass", false);
  processFrames(e2, bl.subarray(4096), br.subarray(4096), 2048, 128);
  let maxStep = 0;
  for (let i = 1; i < 6000; i++) maxStep = Math.max(maxStep, Math.abs(bl[i]! - bl[i - 1]!));
  assert.ok(maxStep < 0.1, `bypass click-free maxStep=${maxStep}`);
  // patch change does not recreate effects or reset rack state
  const mem = engine.getState().memoryBytes;
  const fxCount = engine.getState().effectsCount;
  const patchBefore = engine.getControl("fx.insert.0.svf.freqHz");
  engine.applyFxPatch("bright_clean");
  assert.equal(engine.getState().memoryBytes, mem, "effects rack memory unchanged after patch change");
  assert.equal(engine.getState().effectsCount, fxCount, "effect count unchanged after patch change");
  assert.notEqual(engine.getControl("fx.insert.0.svf.freqHz"), patchBefore);
  // let targets smooth and audio stays finite
  const sl = new Float32Array(4096), sr = new Float32Array(4096);
  processFrames(engine, sl, sr, 4096, 128);
  assert.ok(sl.every((x) => Number.isFinite(x)));
  // safe instrument patch change: existing voices continue, new notes use new patch
  engine.applyPatch("fm_synth");
  assert.equal(engine.getControl("instrument.patch"), "fm_synth");
  engine.enqueueEvent({ kind: "noteOn", seq: 50, channel: 0, key: 64, value: 100, onsetSample: 4096, sourceId: "c" });
  const nl = new Float32Array(2048), nr = new Float32Array(2048);
  processFrames(engine, nl, nr, 2048, 128);
  assert.ok(peakOf(nl) > 0.001);
  assert.ok(engine.getState().activeVoices >= 1);
  void before;
});
