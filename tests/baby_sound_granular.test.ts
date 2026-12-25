import assert from "node:assert/strict";
import test from "node:test";

import {
  GRANULAR_LIMITS,
  createGranularProcessor,
  type GranularProcessor,
} from "../src/host/baby-sound-granular.js";

function peakOf(x: Float32Array): number {
  let p = 0;
  for (const v of x) p = Math.max(p, Math.abs(v));
  return p;
}

function processBlocks(p: GranularProcessor, left: Float32Array, right: Float32Array | null, blockSize: number): { left: Float32Array; right: Float32Array | null } {
  const l = Float32Array.from(left);
  const r = right === null ? null : Float32Array.from(right);
  for (let i = 0; i + blockSize <= l.length; i += blockSize) {
    p.process(l.subarray(i, i + blockSize), r === null ? null : r.subarray(i, i + blockSize), blockSize);
  }
  return { left: l, right: r };
}

function makeSource(frames = 8000): Float32Array {
  const src = new Float32Array(frames);
  for (let i = 0; i < frames; i++) src[i] = Math.sin((2 * Math.PI * 220 * i) / 16_000) * 0.7;
  return src;
}

test("granular: configuration validation, user source loading and bounded state", () => {
  assert.throws(() => createGranularProcessor({ sampleRate: 100, maxBlockFrames: 64 }), /sampleRate/);
  assert.throws(() => createGranularProcessor({ sampleRate: 16_000, maxBlockFrames: 0 }), /maxBlockFrames/);
  assert.throws(() => createGranularProcessor({ sampleRate: 16_000, maxBlockFrames: 64, bufferSeconds: 99 }), /bufferSeconds/);
  assert.throws(() => createGranularProcessor({ sampleRate: 16_000, maxBlockFrames: 64, maxGrains: 999 }), /maxGrains/);
  const gp = createGranularProcessor({ sampleRate: 16_000, maxBlockFrames: 128, bufferSeconds: 0.5, maxGrains: 8, seed: 3 });
  assert.equal(gp.getState().bufferFrames, 8000);
  assert.equal(gp.getState().maxGrains, 8);
  const loaded = gp.loadSource(makeSource(8000));
  assert.equal(loaded, 8000);
  assert.equal(gp.getState().availableFrames, 8000);
  assert.throws(() => gp.loadSource([]), /at least one/);
  assert.throws(() => gp.loadSource([0.1, Number.NaN]), /non-finite/);
  assert.throws(() => gp.loadSource(new Float32Array(GRANULAR_LIMITS.maxSourceSamples + 1)), /exceeds/);
  // Most recent samples retained when source longer than buffer
  const long = new Float32Array(9000);
  for (let i = 0; i < long.length; i++) long[i] = (i % 10) / 20;
  const n = gp.loadSource(long);
  assert.equal(n, 8000);
  assert.equal(gp.getState().availableFrames, 8000);
  assert.throws(() => gp.setParameter("nope" as never, 1), /no parameter/);
  assert.throws(() => gp.setParameter("position", Number.NaN), /finite/);
  gp.setParameter("position", 99);
  assert.equal(gp.getParameter("position"), 1);
  gp.setParameter("density", -5);
  assert.equal(gp.getParameter("density"), GRANULAR_LIMITS.minDensity);
  assert.ok(gp.getState().memoryBytes > 32_000);
});

test("granular: frozen source produces deterministic overlap-add grains; mix and seed behaviour", () => {
  const sr = 16_000;
  const frames = 4096;
  const gp = createGranularProcessor({ sampleRate: sr, maxBlockFrames: 256, bufferSeconds: 0.5, maxGrains: 16, seed: 11 });
  gp.loadSource(makeSource(8000));
  gp.setFrozen(true);
  gp.setParameter("position", 0.5);
  gp.setParameter("density", 20);
  gp.setParameter("sizeMs", 60);
  gp.setParameter("mix", 1);
  const zeros = new Float32Array(frames);
  const a = processBlocks(gp, zeros, zeros, 256);
  assert.ok(a.left.every((x) => Number.isFinite(x)));
  assert.ok(peakOf(a.left) > 0.005, "grains audible from frozen source");
  assert.ok(gp.getState().activeGrains >= 0 && gp.getState().activeGrains <= 16);
  assert.equal(gp.getState().frozen, true);
  const b = (() => {
    const gp2 = createGranularProcessor({ sampleRate: sr, maxBlockFrames: 256, bufferSeconds: 0.5, maxGrains: 16, seed: 11 });
    gp2.loadSource(makeSource(8000));
    gp2.setFrozen(true);
    gp2.setParameter("position", 0.5);
    gp2.setParameter("density", 20);
    gp2.setParameter("sizeMs", 60);
    return processBlocks(gp2, zeros, zeros, 256);
  })();
  assert.deepEqual([...a.left], [...b.left], "same seed deterministic");
  const other = createGranularProcessor({ sampleRate: sr, maxBlockFrames: 256, bufferSeconds: 0.5, maxGrains: 16, seed: 12 });
  other.loadSource(makeSource(8000));
  other.setFrozen(true);
  other.setParameter("position", 0.5);
  other.setParameter("density", 20);
  other.setParameter("sizeMs", 60);
  const c = processBlocks(other, zeros, zeros, 256);
  assert.notDeepEqual([...a.left.slice(0, 512)], [...c.left.slice(0, 512)], "different seed changes grain stream");
  // reset reproduces stream
  gp.reset();
  gp.loadSource(makeSource(8000));
  gp.setFrozen(true);
  gp.setParameter("position", 0.5);
  gp.setParameter("density", 20);
  gp.setParameter("sizeMs", 60);
  const d = processBlocks(gp, zeros, zeros, 256);
  assert.deepEqual([...a.left], [...d.left], "reset reproduces deterministic output");
});

test("granular: mix=0 is exact dry, block partition invariant, and stereo spread controls width", () => {
  const sr = 16_000;
  const frames = 2048;
  const input = new Float32Array(frames);
  for (let i = 0; i < frames; i++) input[i] = Math.sin((2 * Math.PI * 180 * i) / sr) * 0.3;
  const dry = createGranularProcessor({ sampleRate: sr, maxBlockFrames: 256, seed: 1 });
  dry.setParameter("mix", 0);
  const dryOut = processBlocks(dry, input, input, 256);
  assert.deepEqual([...dryOut.left], [...input], "mix=0 exact dry");
  // block partition invariance
  const mk = () => {
    const gp = createGranularProcessor({ sampleRate: sr, maxBlockFrames: 256, bufferSeconds: 0.5, maxGrains: 16, seed: 5 });
    gp.loadSource(makeSource(8000));
    gp.setFrozen(true);
    gp.setParameter("density", 15);
    gp.setParameter("sizeMs", 50);
    return gp;
  };
  const zeros = new Float32Array(frames);
  const whole = processBlocks(mk(), zeros, zeros, 256);
  const broken = processBlocks(mk(), zeros, zeros, 7);
  let diff = 0;
  for (let i = 0; i < frames; i++) diff = Math.max(diff, Math.abs(whole.left[i]! - broken.left[i]!));
  assert.ok(diff < 1e-6, `block partition invariance maxDiff=${diff}`);
  // stereo spread: 0 gives equal L/R, 1 decorrelates (given stereo pan per grain)
  const narrow = createGranularProcessor({ sampleRate: sr, maxBlockFrames: 256, maxGrains: 16, seed: 2 });
  narrow.loadSource(makeSource(8000));
  narrow.setFrozen(true);
  narrow.setParameter("stereoSpread", 0);
  narrow.setParameter("density", 20);
  const narrowOut = processBlocks(narrow, zeros, zeros, 256);
  let narrowDiff = 0;
  for (let i = 0; i < frames; i++) narrowDiff = Math.max(narrowDiff, Math.abs(narrowOut.left[i]! - narrowOut.right![i]!));
  assert.ok(narrowDiff < 1e-6, "stereoSpread=0 is mono-centred");
  const wide = createGranularProcessor({ sampleRate: sr, maxBlockFrames: 256, maxGrains: 16, seed: 2 });
  wide.loadSource(makeSource(8000));
  wide.setFrozen(true);
  wide.setParameter("stereoSpread", 1);
  wide.setParameter("density", 20);
  const wideOut = processBlocks(wide, zeros, zeros, 256);
  let wideDiff = 0;
  for (let i = 0; i < frames; i++) wideDiff = Math.max(wideDiff, Math.abs(wideOut.left[i]! - wideOut.right![i]!));
  assert.ok(wideDiff > narrowDiff + 1e-4, "stereoSpread=1 creates stereo width");
});

test("granular: live capture buffer, freeze semantics and parameter extremes remain bounded", () => {
  const sr = 16_000;
  const gp = createGranularProcessor({ sampleRate: sr, maxBlockFrames: 1024, bufferSeconds: 0.25, maxGrains: 12, seed: 7 });
  // live capture of a constant 0.25 input fills buffer
  const live = new Float32Array(4096).fill(0.25);
  const zeros = new Float32Array(1024);
  gp.setParameter("mix", 1);
  gp.setParameter("density", 30);
  for (let i = 0; i + 256 <= live.length; i += 256) gp.process(live.subarray(i, i + 256), live.subarray(i, i + 256), 256);
  gp.process(new Float32Array(256), new Float32Array(256), 256);
  assert.equal(gp.getState().availableFrames, 4000, "live capture fills buffer");
  // freeze prevents further writes; rendering zeros still produces frozen content
  gp.setFrozen(true);
  gp.process(zeros.subarray(0, 256), zeros.subarray(0, 256), 256);
  gp.process(zeros.subarray(0, 256), zeros.subarray(0, 256), 256);
  const frozenOut = processBlocks(gp, zeros.subarray(0, 512), zeros.subarray(0, 512), 256);
  assert.ok(peakOf(frozenOut.left) > 0.0001, "frozen buffer still produces grains");
  assert.equal(gp.getState().frozen, true);
  // across all extremes output stays finite and bounded
  for (const params of [
    { position: 0, sizeMs: 5, density: 0.5, pitchSemitones: -24, window: 0, positionSpread: 0, stereoSpread: 0, mix: 1 },
    { position: 1, sizeMs: 500, density: 100, pitchSemitones: 24, window: 1, positionSpread: 1, stereoSpread: 1, mix: 1 },
  ]) {
    const p = createGranularProcessor({ sampleRate: sr, maxBlockFrames: 256, bufferSeconds: 0.5, maxGrains: 64, seed: 9 });
    p.loadSource(makeSource(8000));
    p.setFrozen(true);
    for (const [k, v] of Object.entries(params)) p.setParameter(k as never, v as never);
    const out = processBlocks(p, new Float32Array(2048), new Float32Array(2048), 256);
    let peak = 0;
    for (const v of out.left) {
      assert.ok(Number.isFinite(v), "granular finite at extremes");
      peak = Math.max(peak, Math.abs(v));
    }
    assert.ok(peak < 5, `granular bounded at extremes (${peak})`);
    assert.ok(p.getState().activeGrains <= 64);
    assert.ok(p.getState().tailSeconds <= 0.5);
  }
});
