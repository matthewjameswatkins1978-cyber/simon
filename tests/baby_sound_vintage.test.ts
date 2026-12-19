import assert from "node:assert/strict";
import test from "node:test";

import { synthBreakBuffer } from "../src/baby/sound/index.js";
import { createSamplerBank, renderSamplerVoices } from "../src/host/baby-sound-sampler.js";

const SR = 22050;

function rampBank() {
  const { bank, addSlot } = createSamplerBank();
  const ramp = Array.from({ length: 100 }, (_, i) => (i / 99) * 0.8);
  addSlot({ id: "ramp", sampleRate: SR, channels: 1, samples: ramp });
  return bank;
}

test("Baby Sound vintage: hold interpolation is an exact staircase, linear interpolates", () => {
  const bank = rampBank();
  const total = 200;
  const hold = renderSamplerVoices(bank, [{ slotId: "ramp", startFrame: 0, rate: 1.5, gain: 1, interpolation: "hold" }], total);
  const lin = renderSamplerVoices(bank, [{ slotId: "ramp", startFrame: 0, rate: 1.5, gain: 1 }], total);
  const slot = bank.slots.get("ramp")!;
  const levels = new Set(Array.from(slot.data));
  let diff = 0;
  for (let i = 0; i < total; i++) {
    assert.ok(levels.has(hold.samples[i]!), "hold output must be an exact slot value at frame " + i);
    diff = Math.max(diff, Math.abs(hold.samples[i]! - lin.samples[i]!));
  }
  assert.ok(diff > 1e-4, "hold must audibly differ from linear at non-integer rates, diff=" + diff);
  assert.ok(hold.peak <= 1 && lin.peak <= 1);
});

test("Baby Sound vintage: default is linear and renders deterministically", () => {
  const bank = rampBank();
  const total = 200;
  const a = renderSamplerVoices(bank, [{ slotId: "ramp", startFrame: 0, rate: 1.5, gain: 1 }], total);
  const b = renderSamplerVoices(bank, [{ slotId: "ramp", startFrame: 0, rate: 1.5, gain: 1, interpolation: "linear" }], total);
  assert.deepEqual(Array.from(a.samples), Array.from(b.samples), "omitted interpolation means linear");
  const c = renderSamplerVoices(bank, [{ slotId: "ramp", startFrame: 0, rate: 1.5, gain: 1, interpolation: "hold" }], total);
  const d = renderSamplerVoices(bank, [{ slotId: "ramp", startFrame: 0, rate: 1.5, gain: 1, interpolation: "hold" }], total);
  assert.deepEqual(Array.from(c.samples), Array.from(d.samples), "hold render deterministic");
});

test("Baby Sound vintage: unknown interpolation fails closed", () => {
  const bank = rampBank();
  assert.throws(
    () => renderSamplerVoices(bank, [{ slotId: "ramp", startFrame: 0, rate: 1, gain: 1, interpolation: "cubic" as never }], 100),
    /INVALID_INTERPOLATION|interpolation/,
  );
});

test("Baby Sound vintage: hold-quantized break slice stays bounded and unclipped", () => {
  const { bank, addSlot } = createSamplerBank();
  addSlot({ id: "brk", sampleRate: SR, channels: 1, samples: synthBreakBuffer(SR) });
  const slot = bank.slots.get("brk")!;
  const slice = { start: 0, end: Math.floor(slot.frames / 16) };
  const total = 6000;
  const r = renderSamplerVoices(bank, [{ slotId: "brk", startFrame: 100, rate: 1.25, gain: 0.5, slice, interpolation: "hold" }], total);
  assert.ok(r.peak > 0.02, "hold slice must be audible");
  assert.equal(r.clipped, 0, "hold path must respect headroom clipping bounds");
});
