// SIMON-BABY-MATHS-002 batch 2 tests: bounded offline spectral analysis.
// Oracles are analytic: bin-centred sinusoides must read their exact
// frequency and (window-normalised) amplitude, multi-tone mixtures their
// components in order, silent and DC-only frames must report no dominance
// at all, and off-bin tones must land inside the claimed sub-bin window.
// Refusals assert explicit codes, checked before any frame is computed.
import test from "node:test";
import assert from "node:assert/strict";

import { ANALYSIS_LIMITS, analyzeSpectrum, type SpectrumAnalysis } from "../src/baby/maths/analyze.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean => e instanceof DataBoundaryError && e.code === code;

const sineMix = (
  parts: readonly { readonly amp: number; readonly hz: number }[],
  sr: number,
  count: number
): number[] => {
  const out = new Array<number>(count);
  for (let i = 0; i < count; i++) {
    const t = i / sr;
    let v = 0;
    for (const p of parts) v += p.amp * Math.sin(2 * Math.PI * p.hz * t);
    out[i] = v;
  }
  return out;
};

const wireOk = (s: SpectrumAnalysis, expectedFrames: number): void => {
  assert.equal(s.kind, "baby.maths.spectrum-analysis.v1");
  assert.equal(s.precision, "approximate");
  assert.ok(Object.isFrozen(s));
  assert.ok(Object.isFrozen(s.frames));
  assert.ok(Object.isFrozen(s.window));
  assert.equal(s.frames.length, expectedFrames);
  assert.ok(s.method.length > 40, "method must be documented");
  assert.ok(s.note.length > 40, "honesty note must be documented");
  for (const f of s.frames) {
    assert.ok(Object.isFrozen(f));
    assert.ok(Object.isFrozen(f.dominant));
    assert.ok(Number.isFinite(f.tStart) && Number.isFinite(f.rms));
    for (const d of f.dominant) {
      assert.ok(Object.isFrozen(d));
      assert.ok(Number.isFinite(d.hz) && Number.isFinite(d.magnitude));
      assert.ok(d.magnitude > 1e-12, "noise-floor magnitudes are never claimed");
    }
  }
  assert.deepEqual(s, JSON.parse(JSON.stringify(s)), "JSON round trip");
};

// ---------------------------------------------------------------------------
// Bin-centred oracle: exact frequency, exact windowed amplitude, exact RMS
// ---------------------------------------------------------------------------

test("S1: bin-centred sinusoid reads its exact hz, amplitude and RMS", () => {
  const sr = 8192;
  const windowSize = 1024;
  const amp = 0.7;
  const hz = 440; // 440/8 = bin 55 exactly (sr/window = 8 Hz per bin)
  const samples = sineMix([{ amp, hz }], sr, windowSize);
  const s = analyzeSpectrum(samples, { sampleRateHz: sr });
  wireOk(s, 1);
  const f = s.frames[0]!;
  assert.equal(s.window.size, windowSize, "window fits samples exactly, one frame");
  assert.equal(s.window.shape, "hann");
  assert.equal(s.window.hop, 512);
  const d = f.dominant[0]!;
  assert.ok(Math.abs(d.hz - hz) < 1e-9, `hz estimate ${d.hz}`);
  assert.ok(d.binIndex === 55, `peak bin ${d.binIndex}`);
  assert.ok(Math.abs(d.magnitude - amp) < 1e-9, `window-normalised magnitude ${d.magnitude}`);
  const expectedRms = amp / Math.SQRT2;
  assert.ok(Math.abs(f.rms - expectedRms) < 1e-9, `rms ${f.rms} vs ${expectedRms}`);
});

test("S1: two-tone mixture reports components strongest-first with true amplitudes", () => {
  const sr = 1024;
  const windowSize = 256;
  const samples = sineMix(
    [
      { amp: 0.2, hz: 100 }, // bin 25, below the 512 Hz Nyquist
      { amp: 0.6, hz: 400 }, // bin 100
    ],
    sr,
    windowSize
  );
  const s = analyzeSpectrum(samples, { sampleRateHz: sr, topK: 2 });
  wireOk(s, 1);
  const dom = s.frames[0]!.dominant;
  assert.equal(dom.length, 2, "local-maxima dominance: fundamentals only, no windowing shoulders");
  assert.equal(dom[0]!.binIndex, 100);
  assert.ok(Math.abs(dom[0]!.hz - 400) < 1e-9);
  assert.ok(Math.abs(dom[0]!.magnitude - 0.6) < 1e-9);
  assert.equal(dom[1]!.binIndex, 25);
  assert.ok(Math.abs(dom[1]!.magnitude - 0.2) < 1e-9);
  const expectedRms = Math.sqrt((0.2 * 0.2 + 0.6 * 0.6) / 2);
  assert.ok(Math.abs(s.frames[0]!.rms - expectedRms) < 1e-9);
});

// ---------------------------------------------------------------------------
// Sub-bin interpolation: claimed within one bin, measured much tighter
// ---------------------------------------------------------------------------

test("S2: off-bin tone is estimated inside the claimed sub-bin window", () => {
  const sr = 8192;
  const windowSize = 1024;
  const hz = 442; // 55.25 bins: between-bin offset claimed resolvable
  const samples = sineMix([{ amp: 0.5, hz }], sr, windowSize);
  const s = analyzeSpectrum(samples, { sampleRateHz: sr });
  const binHz = sr / windowSize; // 8 Hz
  const d = s.frames[0]!.dominant[0]!;
  assert.ok(Math.abs(d.hz - hz) < binHz / 2, `sub-bin claim: estimate ${d.hz} within half a bin of ${hz}`);
  assert.ok(Math.abs(d.hz - hz) < 0.5, `measured parabolic accuracy ${d.hz}`);
});

// ---------------------------------------------------------------------------
// Frames, hop, envelope honesty across a heterogeneous stream
// ---------------------------------------------------------------------------

test("S3: silence honestly reports no dominance; frames carry exact start times", () => {
  const sr = 512; // window 512 -> exactly 1 Hz bins: 80 Hz = bin 80, centred
  const windowSize = 512;
  const samples = new Array<number>(2048).fill(0);
  for (let i = 1024; i < 2048; i++) samples[i] = 0.9 * Math.sin(2 * Math.PI * 80 * (i / sr));
  const s = analyzeSpectrum(samples, { sampleRateHz: sr, windowSize, hop: windowSize });
  wireOk(s, 4); // (2048-512)/512 + 1
  for (let f = 0; f < 4; f++) {
    assert.equal(s.frames[f]!.tStart, f, `frame ${f} start time in seconds`);
  }
  for (const f of [s.frames[0]!, s.frames[1]!]) {
    assert.equal(f.rms, 0);
    assert.equal(f.dominant.length, 0, "frames before the tone start are pure silence");
  }
  for (const f of [s.frames[2]!, s.frames[3]!]) {
    assert.ok(Math.abs(f.rms - 0.9 / Math.SQRT2) < 1e-9, `sounding frame rms ${f.rms}`);
    assert.ok(Math.abs(f.dominant[0]!.hz - 80) < 1e-9);
    assert.ok(Math.abs(f.dominant[0]!.magnitude - 0.9) < 1e-9, "fully-inside frame reads the true amplitude");
  }
});

test("S3: DC-only content is never claimed, under boxcar or Hann", () => {
  const sr = 512;
  const samples = new Array<number>(512).fill(0.75); // constant offset
  for (const shape of ["boxcar", "hann"] as const) {
    const s = analyzeSpectrum(samples, { sampleRateHz: sr, windowShape: shape });
    wireOk(s, 1);
    assert.ok(Math.abs(s.frames[0]!.rms - 0.75) < 1e-12);
    assert.equal(
      s.frames[0]!.dominant.length,
      0,
      `${shape}: DC lives in bin 0 (excluded by contract); Hann leaks it onto neighbours at half amplitude, but those are shoulders of the DC local maximum (m0 reads 1.5), so no carrier is claimed`
    );
  }
});

test("S3: frame count math — overlap, exact fit and partial tail", () => {
  const sr = 100;
  const sine = sineMix([{ amp: 0.5, hz: 10 }], sr, 4096);
  const overlapping = analyzeSpectrum(sine, { sampleRateHz: sr, windowSize: 512, hop: 256 });
  assert.equal(overlapping.frames.length, 15); // (4096-512)/256 + 1
  const exact = analyzeSpectrum(sine.slice(0, 512), { sampleRateHz: sr, windowSize: 512, hop: 512 });
  assert.equal(exact.frames.length, 1);
  const tail = analyzeSpectrum(sine.slice(0, 600), { sampleRateHz: sr, windowSize: 512, hop: 88 });
  assert.equal(tail.frames.length, 2); // (600-512)/88 + 1
});

// ---------------------------------------------------------------------------
// Determinism and refusals
// ---------------------------------------------------------------------------

test("S4: identical input replays identically", () => {
  const samples = sineMix(
    [
      { amp: 0.3, hz: 60 },
      { amp: 0.1, hz: 250 },
    ],
    512,
    1024
  );
  const a = analyzeSpectrum(samples, { sampleRateHz: 512, topK: 3 });
  const b = analyzeSpectrum(samples, { sampleRateHz: 512, topK: 3 });
  assert.deepEqual(a, b);
  assert.equal(a.frames[0]!.dominant.length, 2, "topK is a cap, not a pad");
});

test("S5: refusals fire with explicit codes before any frame is computed", () => {
  const sr = 1024;
  const samples = sineMix([{ amp: 0.5, hz: 100 }], sr, 2048);
  assert.throws(() => analyzeSpectrum(null as unknown as readonly number[], { sampleRateHz: sr }), throwsCode("BAD_INPUT"));
  assert.throws(() => analyzeSpectrum([1], { sampleRateHz: sr }), throwsCode("BAD_INPUT"));
  assert.throws(() => analyzeSpectrum(new Array(64).fill(Number.NaN), { sampleRateHz: sr }), throwsCode("NON_FINITE"));
  assert.throws(() => analyzeSpectrum(samples, { sampleRateHz: 0 }), throwsCode("RANGE"));
  assert.throws(() => analyzeSpectrum(samples, { sampleRateHz: sr, windowShape: "blackman" as never }), throwsCode("BAD_WINDOW"));
  assert.throws(() => analyzeSpectrum(samples, { sampleRateHz: sr, windowSize: 6 }), throwsCode("RANGE"));
  assert.throws(() => analyzeSpectrum(samples, { sampleRateHz: sr, windowSize: 3000 }), throwsCode("RANGE"));
  assert.throws(() => analyzeSpectrum(samples, { sampleRateHz: sr, windowSize: 1000 }), throwsCode("NOT_POWER_OF_TWO"));
  assert.throws(() => analyzeSpectrum(samples.slice(0, 500), { sampleRateHz: sr, windowSize: 512 }), throwsCode("BAD_COUNT"));
  assert.throws(() => analyzeSpectrum(samples, { sampleRateHz: sr, hop: 0 }), throwsCode("RANGE"));
  assert.throws(() => analyzeSpectrum(samples, { sampleRateHz: sr, hop: 1024, windowSize: 512 }), throwsCode("RANGE"));
  assert.throws(() => analyzeSpectrum(samples, { sampleRateHz: sr, topK: 0 }), throwsCode("RANGE"));
  assert.throws(() => analyzeSpectrum(samples, { sampleRateHz: sr, topK: ANALYSIS_LIMITS.maxTopK + 1 }), throwsCode("RANGE"));
  const long = sineMix([{ amp: 0.5, hz: 100 }], sr, 40000);
  assert.throws(
    // (40000-512)/256 + 1 = 155 frames > 64
    () => analyzeSpectrum(long, { sampleRateHz: sr, windowSize: 512, hop: 256 }),
    throwsCode("SIZE_LIMIT")
  );
});

test("S6: boxcar window stays honest at bin centres", () => {
  const sr = 2048;
  const windowSize = 256;
  const samples = sineMix([{ amp: 0.4, hz: 256 }], sr, windowSize); // bin 32
  const s = analyzeSpectrum(samples, { sampleRateHz: sr, windowShape: "boxcar" });
  wireOk(s, 1);
  const d = s.frames[0]!.dominant[0]!;
  assert.equal(d.binIndex, 32);
  assert.ok(Math.abs(d.magnitude - 0.4) < 1e-9);
});
