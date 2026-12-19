import assert from "node:assert/strict";
import test from "node:test";

import { synthBreakBuffer } from "../src/baby/sound/index.js";
import { timeStretchSamples, warpToTempo } from "../src/host/baby-sound-sampler.js";

const SR = 22050;

test("Baby Sound warp: tempo ratios map to exact output lengths", () => {
  const buf = synthBreakBuffer(SR);
  const up = warpToTempo(buf, 100, 120);
  assert.equal(up.length, Math.floor(buf.length * (100 / 120)), "faster tempo means shorter buffer");
  const down = warpToTempo(buf, 100, 50);
  assert.equal(down.length, Math.floor(buf.length * 2), "half tempo means double length");
  const same = warpToTempo(buf, 100, 100);
  assert.equal(same.length, buf.length);
  const a = warpToTempo(buf, 100, 120);
  assert.deepEqual(Array.from(up), Array.from(a), "warp must be deterministic");
  // Consistency with the underlying stretch at the same factor.
  const direct = timeStretchSamples(buf, 100 / 120);
  assert.deepEqual(Array.from(up), Array.from(direct));
});

test("Baby Sound warp: out-of-range and nonsense tempos fail closed", () => {
  const buf = synthBreakBuffer(SR);
  assert.throws(() => warpToTempo(buf, 20, 100), /needs factor/, "0.2 factor refused");
  assert.throws(() => warpToTempo(buf, 300, 60), /needs factor/, "5x factor refused");
  assert.throws(() => warpToTempo(buf, 0, 100), /must be finite/);
  assert.throws(() => warpToTempo(buf, 100, Number.NaN), /must be finite/);
  assert.throws(() => warpToTempo(buf, 100, 400), /must be finite/);
  assert.throws(() => warpToTempo(new Float32Array(10), 100, 120), /shorter than window/);
});
