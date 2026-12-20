import assert from "node:assert/strict";
import test from "node:test";

import { summarizeSpectrum, type SpectrumView } from "../src/baby/sound/index.js";

/** Fixture in the documented baby.maths.spectrum-analysis.v1 shape (subset). */
const decayingSpectrum: SpectrumView = {
  sampleRateHz: 22050,
  frames: [
    { tStart: 0, rms: 0.5, dominant: [{ hz: 440, magnitude: 0.4 }, { hz: 880, magnitude: 0.2 }] },
    { tStart: 0.5, rms: 0.3, dominant: [{ hz: 442, magnitude: 0.24 }, { hz: 880, magnitude: 0.12 }] },
    { tStart: 1.0, rms: 0.15, dominant: [{ hz: 438, magnitude: 0.12 }, { hz: 880, magnitude: 0.06 }] },
    { tStart: 1.5, rms: 0, dominant: [] },
  ],
};

test("Baby Sound ears seam: carrier median, share, decaying trend, honesty", () => {
  const a = summarizeSpectrum(decayingSpectrum, { expectedCarrierHz: 440 });
  const b = summarizeSpectrum(decayingSpectrum, { expectedCarrierHz: 440 });
  assert.deepEqual(a, b, "summary must be deterministic");
  assert.equal(a.carrierHz, 440, "median of 440/442/438");
  assert.ok(Math.abs(a.carrierShare - 2 / 3) < 1e-9, "top share 0.4/0.6 etc");
  assert.equal(a.soundingFrames, 3);
  assert.equal(a.silentFrames, 1);
  assert.equal(a.envelopeTrend, "decaying");
  assert.equal(a.carrierHonest, true);
  const off = summarizeSpectrum(decayingSpectrum, { expectedCarrierHz: 880 });
  assert.equal(off.carrierHonest, false, "an octave up is outside 5%");
  const noRef = summarizeSpectrum(decayingSpectrum);
  assert.equal(noRef.carrierHonest, null, "no expectation means no honesty verdict");
});

test("Baby Sound ears seam: sparse, silent, and swelling shapes", () => {
  const sparse: SpectrumView = {
    sampleRateHz: 22050,
    frames: [
      { tStart: 0, rms: 0.4, dominant: [{ hz: 220, magnitude: 0.3 }] },
      { tStart: 0.5, rms: 0, dominant: [] },
      { tStart: 1.0, rms: 0, dominant: [] },
      { tStart: 1.5, rms: 0, dominant: [] },
    ],
  };
  assert.equal(summarizeSpectrum(sparse).envelopeTrend, "sparse");
  const silent: SpectrumView = {
    sampleRateHz: 22050,
    frames: [
      { tStart: 0, rms: 0, dominant: [] },
      { tStart: 0.5, rms: 0, dominant: [] },
    ],
  };
  const s = summarizeSpectrum(silent, { expectedCarrierHz: 440 });
  assert.equal(s.envelopeTrend, "silent");
  assert.equal(s.carrierHz, 0);
  assert.equal(s.carrierHonest, false);
  const swelling: SpectrumView = {
    sampleRateHz: 22050,
    frames: [
      { tStart: 0, rms: 0.1, dominant: [{ hz: 330, magnitude: 0.08 }] },
      { tStart: 0.5, rms: 0.3, dominant: [{ hz: 330, magnitude: 0.24 }] },
      { tStart: 1.0, rms: 0.6, dominant: [{ hz: 331, magnitude: 0.5 }] },
    ],
  };
  assert.equal(summarizeSpectrum(swelling).envelopeTrend, "swelling");
});

test("Baby Sound ears seam: malformed spectrum reports fail closed", () => {
  assert.throws(() => summarizeSpectrum(null as never), /spectrum view/);
  assert.throws(() => summarizeSpectrum({ sampleRateHz: 22050, frames: [] }), /non-empty/);
  assert.throws(() => summarizeSpectrum({ sampleRateHz: -1, frames: [{ tStart: 0, rms: 0, dominant: [] }] }), /sampleRateHz/);
  assert.throws(() => summarizeSpectrum({ sampleRateHz: 22050, frames: new Array(65).fill({ tStart: 0, rms: 0, dominant: [] }) }), /64-frame/);
  assert.throws(() => summarizeSpectrum({ sampleRateHz: 22050, frames: [{ tStart: 0, rms: 0.5, dominant: [{ hz: -5, magnitude: 0.1 }] }] }), /hz/);
  assert.throws(() => summarizeSpectrum(decayingSpectrum, { expectedCarrierHz: 0 }), /expectedCarrierHz/);
  assert.throws(() => summarizeSpectrum(decayingSpectrum, { tolerance: 5 }), /tolerance/);
});
