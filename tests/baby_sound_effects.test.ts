import assert from "node:assert/strict";
import test from "node:test";

import {
  EFFECT_LIMITS,
  EFFECT_DESCRIPTORS,
  createEffect,
  describeEffect,
  createEffectsRack,
  type AudioBlock,
  type EffectProcessor,
  type EffectType,
} from "../src/host/baby-sound-effects.js";

const ALL_TYPES: readonly EffectType[] = ["svf", "dcblock", "delay", "chorus", "phaser", "reverb", "dynamics", "leslie", "tape"];

function makeBlock(frames: number): { left: Float32Array; right: Float32Array } {
  return { left: new Float32Array(frames), right: new Float32Array(frames) };
}

function processWhole(fx: EffectProcessor, left: Float32Array, right: Float32Array | null, blockSize = 256): { left: Float32Array; right: Float32Array | null } {
  const l = Float32Array.from(left);
  const r = right === null ? null : Float32Array.from(right);
  let pos = 0;
  while (pos < l.length) {
    const n = Math.min(blockSize, l.length - pos);
    fx.process(l.subarray(pos, pos + n), r === null ? null : r.subarray(pos, pos + n), n);
    pos += n;
  }
  return { left: l, right: r };
}

/** Independent direct DFT magnitude at a target frequency (single-bin Goertzel-style). */
function toneMagnitude(samples: Float32Array, sampleRate: number, freqHz: number, start = 0, length = samples.length - start): number {
  let re = 0; let im = 0;
  for (let i = 0; i < length; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (length - 1));
    const x = samples[start + i]! * w;
    const ang = (2 * Math.PI * freqHz * i) / sampleRate;
    re += x * Math.cos(ang);
    im -= x * Math.sin(ang);
  }
  return (2 * Math.sqrt(re * re + im * im)) / length;
}

function rmsOf(samples: Float32Array): number {
  let s = 0;
  for (const x of samples) s += x * x;
  return Math.sqrt(s / Math.max(1, samples.length));
}

function peakOf(samples: Float32Array): number {
  let p = 0;
  for (const x of samples) p = Math.max(p, Math.abs(x));
  return p;
}

test("effects: descriptors, contract validation, parameter bounds, prepare/reset/bypass state", () => {
  assert.equal(EFFECT_DESCRIPTORS.length, ALL_TYPES.length);
  for (const type of ALL_TYPES) {
    const fx = createEffect({ type });
    assert.equal(fx.type, type);
    assert.throws(() => fx.process(new Float32Array(4), new Float32Array(4), 4), /prepare/);
    fx.prepare(48_000, 128);
    const st = fx.getState();
    assert.equal(st.prepared, true);
    assert.equal(st.sampleRate, 48_000);
    assert.ok(st.memoryBytes > 0);
    assert.equal(Number.isFinite(st.latencySamples), true);
    assert.ok(st.tailSeconds >= 0);
    assert.equal(fx.getParameter(describeEffect(type).parameters[0]!.name), describeEffect(type).parameters[0]!.default);
    // unknown / non-finite parameter rejected; finite out-of-range clamped
    assert.throws(() => fx.setParameter("nope", 1), /no parameter/);
    assert.throws(() => fx.setParameter(describeEffect(type).parameters[0]!.name, Number.NaN), /finite/);
    const spec = describeEffect(type).parameters[0]!;
    fx.setParameter(spec.name, 1e9);
    assert.equal(fx.getParameter(spec.name), spec.max);
    fx.setParameter(spec.name, -1e9);
    assert.equal(fx.getParameter(spec.name), spec.min);
    fx.setParameter(spec.name, spec.default);
    assert.throws(() => fx.prepare(100, 64), /sampleRate/);
    assert.throws(() => fx.prepare(48_000, 0), /maxBlockFrames/);
    assert.throws(() => fx.process(new Float32Array(2), null, 3), /buffer shorter|frames/);
  }
  assert.throws(() => describeEffect("nope" as EffectType), /unknown effect/);
  assert.throws(() => createEffect({ type: "nope" as EffectType }), /unknown effect/);
});

test("effects: dry/wet=0 and reset bypass are bit-exact dry; reset clears state", () => {
  for (const type of ALL_TYPES) {
    const fx = createEffect({ type, mix: 0 });
    fx.prepare(16_000, 64);
    const input = new Float32Array(256);
    for (let i = 0; i < input.length; i++) input[i] = Math.sin(i * 0.1) * 0.6;
    const out = processWhole(fx, input, input, 64);
    assert.deepEqual([...out.left], [...input], `${type} mix=0 left exact dry`);
    assert.deepEqual([...out.right!], [...input], `${type} mix=0 right exact dry`);
    // reset reproduces the same impulse response
    const imp = new Float32Array(4096); imp[0] = 0.5;
    const fx2 = createEffect({ type });
    fx2.prepare(16_000, 64);
    const a = processWhole(fx2, imp, imp, 64);
    fx2.reset();
    const b = processWhole(fx2, imp, imp, 64);
    assert.deepEqual([...a.left], [...b.left], `${type} reset deterministic`);
    // bypass after reset outputs exact dry even at full mix
    fx2.reset();
    fx2.setBypass(true);
    fx2.reset(); // apply immediate bypass state
    const dry = processWhole(fx2, input, input, 64);
    assert.deepEqual([...dry.left], [...input], `${type} bypass dry exact`);
  }
});

test("effects: DaisySP reference impulse sums match upstream smoke baseline", () => {
  const sumAbs = (fx: EffectProcessor, sr: number, frames = 48_000): number => {
    fx.prepare(sr, 256);
    const left = new Float32Array(frames);
    const right = new Float32Array(frames);
    left[0] = 0.5; right[0] = 0.5;
    const out = processWhole(fx, left, right, 256);
    let sum = 0;
    for (let i = 0; i < frames; i++) sum += Math.abs(out.left[i]!);
    return sum;
  };
  const svf = sumAbs(createEffect({ type: "svf", params: { freqHz: 1200, resonance: 0.2 } }), 48_000);
  const chorus = sumAbs(createEffect({ type: "chorus" }), 48_000);
  const phaser = sumAbs(createEffect({ type: "phaser" }), 48_000);
  assert.ok(Math.abs(svf - 0.980743809) < 1e-4, `svf baseline ${svf}`);
  assert.ok(Math.abs(chorus - 0.282522541) < 1e-4, `chorus baseline ${chorus}`);
  assert.ok(Math.abs(phaser - 0.719148925) < 1e-4, `phaser baseline ${phaser}`);
});

test("effects: Dattorro reverb matches upstream impulse sums, stereo decorrelation and sample-rate scaling", () => {
  const reverb = createEffect({ type: "reverb", params: { output: 2 } });
  reverb.prepare(48_000, 256);
  const frames = 65_536;
  const left = new Float32Array(frames); const right = new Float32Array(frames);
  left[0] = 0.5; right[0] = 0.5;
  const out = processWhole(reverb, left, right, 256);
  let sumL = 0; let sumR = 0; let diff = 0; let finite = true;
  for (let i = 0; i < frames; i++) {
    const a = out.left[i]!; const b = out.right![i]!;
    if (!Number.isFinite(a) || !Number.isFinite(b)) finite = false;
    sumL += Math.abs(a); sumR += Math.abs(b); diff += Math.abs(a - b);
  }
  assert.equal(finite, true);
  // Output trim is 0.1 * output parameter (=2), so raw algorithm sums are 10x these values.
  const rawL = sumL * 5; const rawR = sumR * 5;
  assert.ok(Math.abs(rawL - 166.474754) / 166.474754 < 0.02, `reverb raw left sum ${rawL}`);
  assert.ok(Math.abs(rawR - 165.508703) / 165.508703 < 0.02, `reverb raw right sum ${rawR}`);
  assert.ok(diff > 1, "reverb produces decorrelated stereo");
  assert.ok(reverb.getState().tailSeconds > 5);
  assert.ok(reverb.getState().memoryBytes > 100_000);
  // sample-rate scaling is functional at 96 kHz and 8 kHz (delays normalized)
  for (const sr of [8_000, 96_000]) {
    const r = createEffect({ type: "reverb" });
    r.prepare(sr, 128);
    const imp = new Float32Array(2048); imp[0] = 0.5;
    const res = processWhole(r, imp, imp, 128);
    assert.ok(peakOf(res.left) > 0, `reverb audible at ${sr}`);
    assert.ok(res.left.every((x) => Number.isFinite(x)));
  }
});

test("effects: SVF frequency response and all filter modes behave with an independent tone oracle", () => {
  const sr = 16_000;
  const renderTone = (fx: EffectProcessor, freqHz: number): Float32Array => {
    fx.prepare(sr, 512);
    const input = new Float32Array(8192);
    for (let i = 0; i < input.length; i++) input[i] = Math.sin((2 * Math.PI * freqHz * i) / sr) * 0.5;
    const res = processWhole(fx, input, input, 512);
    return res.left;
  };
  const low = renderTone(createEffect({ type: "svf", params: { freqHz: 1000, resonance: 0.3, mode: 0 } }), 200);
  const lowHighTone = renderTone(createEffect({ type: "svf", params: { freqHz: 1000, resonance: 0.3, mode: 0 } }), 5000);
  assert.ok(toneMagnitude(low, sr, 200, 4692, 3500) > toneMagnitude(lowHighTone, sr, 5000, 4692, 3500) * 5, "lowpass attenuates high tone");
  const highMode = renderTone(createEffect({ type: "svf", params: { freqHz: 1000, resonance: 0.3, mode: 1 } }), 5000);
  const highModeLowTone = renderTone(createEffect({ type: "svf", params: { freqHz: 1000, resonance: 0.3, mode: 1 } }), 200);
  assert.ok(toneMagnitude(highMode, sr, 5000, 4692, 3500) > toneMagnitude(highModeLowTone, sr, 200, 4692, 3500) * 3, "highpass keeps high tone");
  const bandAtCut = renderTone(createEffect({ type: "svf", params: { freqHz: 1000, resonance: 0.5, mode: 2 } }), 1000);
  const bandAway = renderTone(createEffect({ type: "svf", params: { freqHz: 1000, resonance: 0.5, mode: 2 } }), 6000);
  assert.ok(toneMagnitude(bandAtCut, sr, 1000, 4692, 3500) > toneMagnitude(bandAway, sr, 6000, 4692, 3500) * 3, "bandpass peaks near cutoff");
  const notchAtCut = renderTone(createEffect({ type: "svf", params: { freqHz: 1000, resonance: 0.4, mode: 3 } }), 1000);
  assert.ok(toneMagnitude(notchAtCut, sr, 1000, 4692, 3500) < toneMagnitude(bandAtCut, sr, 1000, 4692, 3500), "notch dips at cutoff");
});

test("effects: delay timing, feedback decay and DC blocker stability", () => {
  const sr = 8000;
  const delay = createEffect({ type: "delay", params: { timeMs: 10, feedback: 0.5, toneHz: 8000 } });
  delay.prepare(sr, 128);
  const frames = 1000;
  const imp = new Float32Array(frames); imp[0] = 0.5;
  const out = processWhole(delay, imp, imp, 128);
  // 10 ms = 80 samples
  const at  = (n: number) => out.left[n]!;
  assert.ok(Math.abs(at(79)) < 0.01, "no read before delay");
  const peakIndex = (from: number, to: number) => {
    let idx = from; let best = 0;
    for (let i = from; i < to; i++) if (Math.abs(at(i)) > best) { best = Math.abs(at(i)); idx = i; }
    return { idx, val: at(idx) };
  };
  const e1 = peakIndex(75, 85);
  assert.equal(e1.idx, 80);
  assert.ok(Math.abs(e1.val - 0.5) < 1e-3, `first echo ${e1.val}`);
  const e2 = peakIndex(155, 165);
  assert.equal(e2.idx, 160);
  assert.ok(e2.val > 0.22 && e2.val < 0.26, `second echo attenuated by feedback low-pass: ${e2.val}`);
  // DC blocker removes constant offset
  const dc = createEffect({ type: "dcblock", params: { cutoffHz: 20 } });
  dc.prepare(sr, 256);
  const constant = new Float32Array(sr); constant.fill(0.5);
  const dcOut = processWhole(dc, constant, constant, 256);
  let tailRms = 0;
  for (let i = sr - 1600; i < sr; i++) tailRms += dcOut.left[i]! * dcOut.left[i]!;
  tailRms = Math.sqrt(tailRms / 1600);
  assert.ok(tailRms < 1e-3, `dc blocker residual ${tailRms}`);
});

test("effects: dynamics compresses above threshold, limiter bounds peaks, Leslie and tape are stable stereo processors", () => {
  const sr = 16_000;
  const tone = new Float32Array(4096);
  for (let i = 0; i < tone.length; i++) tone[i] = Math.sin((2 * Math.PI * 220 * i) / sr) * 0.9;
  const comp = createEffect({ type: "dynamics", params: { threshold: 0.2, ratio: 0.8, output: 0.1, attack: 0.05, release: 0.3, limiter: 1, gateThreshold: 0 } });
  comp.prepare(sr, 256);
  const compOut = processWhole(comp, tone, tone, 256);
  const dryRms = rmsOf(tone.subarray(2000));
  const compRms = rmsOf(compOut.left.subarray(2000));
  assert.ok(compRms < dryRms, `compressor reduces level (${compRms} < ${dryRms})`);
  assert.ok(compOut.left.every((x) => Number.isFinite(x)));
  const lim = createEffect({ type: "dynamics", params: { threshold: 0.9, ratio: 0.4, output: 1.0, limiter: 0.67, gateThreshold: 0 } });
  lim.prepare(sr, 128);
  const loud = new Float32Array(4096);
  for (let i = 0; i < loud.length; i++) loud[i] = Math.sin((2 * Math.PI * 180 * i) / sr) * 0.95;
  const limOut = processWhole(lim, loud, loud, 128);
  assert.ok(limOut.left.every((x) => Number.isFinite(x)));
  assert.ok(peakOf(limOut.left.subarray(1000)) <= 1.05, `limiter bounds peak ${peakOf(limOut.left.subarray(1000))}`);
  assert.ok(peakOf(limOut.left.subarray(1000)) > 0.5, "limiter does not silence signal");
  for (const type of ["leslie", "tape", "chorus", "phaser"] as const) {
    const fx = createEffect({ type });
    fx.prepare(sr, 128);
    const res = processWhole(fx, tone, tone, 128);
    assert.ok(peakOf(res.left) > 0 && res.left.every((x) => Number.isFinite(x)), `${type} finite nonzero`);
    assert.ok(res.right!.every((x) => Number.isFinite(x)), `${type} right finite`);
  }
});

test("effects: extreme finite parameters remain bounded and finite (all effects)", () => {
  const sr = 16_000;
  const frames = 2048;
  const input = new Float32Array(frames);
  for (let i = 0; i < frames; i++) input[i] = Math.sin((2 * Math.PI * 330 * i) / sr) * 0.35 + Math.sin((2 * Math.PI * 1700 * i) / sr) * 0.15;
  for (const type of ALL_TYPES) {
    const descriptor = describeEffect(type);
    const paramSets: Record<string, number>[] = [];
    paramSets.push(Object.fromEntries(descriptor.parameters.map((p) => [p.name, p.min])));
    paramSets.push(Object.fromEntries(descriptor.parameters.map((p) => [p.name, p.max])));
    paramSets.push(Object.fromEntries(descriptor.parameters.map((p) => [p.name, (p.min + p.max) / 2])));
    for (const params of paramSets) {
      const fx = createEffect({ type, params });
      fx.prepare(sr, 256);
      const res = processWhole(fx, input, input, 256);
      let peak = 0;
      for (let i = 0; i < frames; i++) {
        it: {
          if (!Number.isFinite(res.left[i]!) || !Number.isFinite(res.right![i]!)) assert.fail(`${type} produced non-finite sample`);
          peak = Math.max(peak, Math.abs(res.left[i]!), Math.abs(res.right![i]!));
        }
      }
      assert.ok(peak < 250, `${type} extreme parameter peak bounded: ${peak}`);
    }
  }
});

test("effects: click-free bypass ramp and block-partition invariance", () => {
  const sr = 16_000;
  const frames = 4096;
  const input = new Float32Array(frames);
  for (let i = 0; i < frames; i++) input[i] = Math.sin((2 * Math.PI * 250 * i) / sr) * 0.5;
  for (const type of ALL_TYPES) {
    // block partition invariance with fixed parameters
    const fx1 = createEffect({ type });
    const fx2 = createEffect({ type });
    fx1.prepare(sr, 512); fx2.prepare(sr, 512);
    const whole = processWhole(fx1, input, input, 512);
    const l2 = Float32Array.from(input); const r2 = Float32Array.from(input);
    let pos = 0;
    const pattern = [1, 7, 13, 64, 5, 200];
    let k = 0;
    while (pos < frames) {
      const n = Math.min(pattern[k % pattern.length]!, frames - pos);
      fx2.process(l2.subarray(pos, pos + n), r2.subarray(pos, pos + n), n);
      pos += n; k++;
    }
    let maxDiff = 0;
    for (let i = 0; i < frames; i++) maxDiff = Math.max(maxDiff, Math.abs(whole.left[i]! - l2[i]!));
    assert.ok(maxDiff < 1e-5, `${type} block partition invariance maxDiff=${maxDiff}`);

    // click-free bypass toggle: sine stays continuous through bypass transition
    const fx3 = createEffect({ type });
    fx3.prepare(sr, 128);
    const l3 = Float32Array.from(input); const r3 = Float32Array.from(input);
    const pre = new Float32Array(128);
    for (let i = 0; i + 128 <= 1536; i += 128) fx3.process(l3.subarray(i, i + 128), r3.subarray(i, i + 128), 128);
    fx3.setBypass(true);
    for (let i = 1536; i + 128 <= frames; i += 128) fx3.process(l3.subarray(i, i + 128), r3.subarray(i, i + 128), 128);
    let maxStep = 0;
    for (let i = 1400; i < 3000; i++) maxStep = Math.max(maxStep, Math.abs(l3[i]! - l3[i - 1]!));
    assert.ok(maxStep < 0.25, `${type} bypass transition click-free (max step ${maxStep})`);
    // after ramp, output exactly follows dry input
    const lastOrig = input[frames - 1]!;
    assert.ok(Math.abs(l3[frames - 1]! - lastOrig) < 1e-4, `${type} bypass settles to dry`);
    void pre;
  }
});

test("effects: mono fold matches stereo processing and sample-rate independence", () => {
  const sr = 16_000;
  const frames = 1024;
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) mono[i] = Math.sin((2 * Math.PI * 311 * i) / sr) * 0.4;
  for (const type of ALL_TYPES) {
    const a = createEffect({ type });
    a.prepare(sr, 128);
    const stereo = processWhole(a, mono, mono, 128);
    const b = createEffect({ type });
    b.prepare(sr, 128);
    const monoOut = processWhole(b, mono, null, 128);
    let maxDiff = 0;
    for (let i = 0; i < frames; i++) {
      const folded = 0.5 * (stereo.left[i]! + stereo.right![i]!);
      maxDiff = Math.max(maxDiff, Math.abs(folded - monoOut.left[i]!));
    }
    assert.ok(maxDiff < 1e-5, `${type} mono fold matches stereo fold (maxDiff ${maxDiff})`);
  }
});

test("effects rack: separated inserts, pre/post, sends, parallel branches and master stages", () => {
  const rackConfig = {
    sampleRate: 16_000,
    maxBlockFrames: 512,
    inserts: {
      piano: [{ type: "svf", params: { freqHz: 800, resonance: 0.3, mode: 0 } }, { type: "delay", params: { timeMs: 5, feedback: 0.2 } }],
      pad: [{ type: "chorus" }],
    },
    pre: [{ type: "tape", params: { drive: 0.4, soften: 0.5, tone: 0.6, output: 0.5 } }],
    post: [{ type: "phaser" }],
    sends: { hall: { chain: [{ type: "reverb", params: { decay: 0.6 } }], returnMix: 0.5 } },
    parallel: { branches: [{ id: "clean", chain: [{ type: "dcblock" }], gain: 0.5 }], dry: 1 },
    master: [{ type: "dynamics", params: { threshold: 0.7, ratio: 0.3, output: 0.0, limiter: 1 } }],
  } as const;
  const rack = createEffectsRack(rackConfig);
  const rackManual = createEffectsRack(rackConfig);
  const rackFull = createEffectsRack(rackConfig);
  const frames = 512;
  const input = new Float32Array(frames);
  for (let i = 0; i < frames; i++) input[i] = Math.sin((2 * Math.PI * 440 * i) / 16_000) * 0.3;

  // processInsert only touches named channel
  const b1 = makeBlock(frames); b1.left.set(input); b1.right.set(input);
  rack.processInsert("piano", { left: b1.left, right: b1.right, frames });
  const bPad = makeBlock(frames); bPad.left.set(input); bPad.right.set(input);
  rack.processInsert("unknown_channel", { left: bPad.left, right: bPad.right, frames });
  assert.deepEqual([...bPad.left], [...input], "unknown channel insert is a no-op");
  assert.notDeepEqual([...b1.left], [...input], "piano insert modified signal");

  // Sends: separate wet bus, input untouched
  const sendIn = makeBlock(frames); sendIn.left.set(input); sendIn.right.set(input);
  const sendWet = makeBlock(frames);
  rack.processSend("hall", { left: sendIn.left, right: sendIn.right, frames }, { left: sendWet.left, right: sendWet.right, frames });
  assert.deepEqual([...sendIn.left], [...input], "send input not mutated");
  assert.ok(peakOf(sendWet.left) > 0, "send produces wet signal");
  assert.throws(() => rack.processSend("nope", { left: sendIn.left, right: sendIn.right, frames }, { left: sendWet.left, right: sendWet.right, frames }), /no send named/);

  // Parallel: dry + branch mix
  const parIn = makeBlock(frames); parIn.left.fill(0.2); parIn.right.fill(0.2);
  rack.processParallel({ left: parIn.left, right: parIn.right, frames });
  assert.ok(Math.abs(parIn.left[frames - 1]! - 0.2) < 0.05, `parallel dry+branch mixes (${parIn.left[frames - 1]})`);

  // Full route equals manual insert -> pre -> post -> master
  const manual = makeBlock(frames); manual.left.set(input); manual.right.set(input);
  const full = makeBlock(frames); full.left.set(input); full.right.set(input);
  rackManual.processInsert("piano", { left: manual.left, right: manual.right, frames });
  rackManual.processPre({ left: manual.left, right: manual.right, frames });
  rackManual.processPost({ left: manual.left, right: manual.right, frames });
  rackManual.processMaster({ left: manual.left, right: manual.right, frames });
  rackFull.processFull("piano", { left: full.left, right: full.right, frames });
  assert.deepEqual([...full.left], [...manual.left], "processFull follows documented order");
  const state = rack.getState();
  assert.equal(state.effectCount, 2 + 1 + 1 + 1 + 1 + 1 + 1);
  assert.ok(state.memoryBytes > 0);
  assert.ok(state.stages.includes("sends") && state.stages.includes("master"));
  assert.throws(() => createEffectsRack({
    sampleRate: 16_000, maxBlockFrames: 64,
    inserts: { a: Array.from({ length: 33 }, () => ({ type: "dcblock" as const })) },
  }), /RACK_LIMIT|32 effects/);
  assert.ok(EFFECT_LIMITS.bypassFadeMs > 0);
});
