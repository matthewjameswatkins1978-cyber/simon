// SIMON-BABY-MATHS-002 batch 20 tests: bounded filter-stage chains.
// Independent oracle: manual stage-by-stage application of the shipped stage
// functions (the chain must add nothing of its own to the arithmetic), plus
// exact generator/method provenance assertions and stage refusal propagation.
import test from "node:test";
import assert from "node:assert/strict";

import {
  CHAIN_LIMITS,
  filterChainSamples,
  filterChainControl,
  filterSamples,
  filterControl,
  biquadSamples,
  biquadControl,
  bandLimitSamples,
  bandLimitControl,
  asymSmoothSamples,
  asymSmoothControl,
  slewLimitSamples,
  slewLimitControl,
  lfoControl,
  type ControlSignalV1,
  type FilterChainStage,
} from "../src/baby/maths/index.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean =>
  e instanceof DataBoundaryError && e.code === code;

const fs = 128; // Hz test grid
const x = [
  0, 0.2, -0.4, 0.9, -0.8, 0.6, 0.1, -0.2, 0.3, -0.5, 0.7, 0.0, 0.25, -0.35,
  0.45, -0.15,
];

test("T1: filterChainSamples equals manual stage composition and respects order", () => {
  const stages: readonly FilterChainStage[] = [
    { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
    { op: "biquad", kind: "lowpass2", cutoffHz: 8, q: Math.SQRT1_2, sampleRateHz: fs },
    { op: "asymSmooth", attackCutoffHz: 2, releaseCutoffHz: 12, sampleRateHz: fs },
    { op: "slewLimit", maxRatePerSecond: 16, sampleRateHz: fs },
    { op: "bandLimit", lowCutoffHz: 2, highCutoffHz: 20, sampleRateHz: fs },
  ];
  const chained = filterChainSamples(x, stages);
  // independent manual composition of the shipped stages in the same order
  let manual: readonly number[] = x;
  manual = filterSamples(manual, { kind: "lowpass", cutoffHz: 4, sampleRateHz: fs });
  manual = biquadSamples(manual, {
    kind: "lowpass2",
    cutoffHz: 8,
    q: Math.SQRT1_2,
    sampleRateHz: fs,
  });
  manual = asymSmoothSamples(manual, {
    attackCutoffHz: 2,
    releaseCutoffHz: 12,
    sampleRateHz: fs,
  });
  manual = slewLimitSamples(manual, { maxRatePerSecond: 16, sampleRateHz: fs });
  manual = bandLimitSamples(manual, {
    lowCutoffHz: 2,
    highCutoffHz: 20,
    sampleRateHz: fs,
  });
  assert.equal(chained.length, manual.length);
  for (let i = 0; i < manual.length; i++) {
    assert.ok(Object.is(chained[i], manual[i]), `stage-composition drift at i=${i}`);
  }
  assert.ok(Object.isFrozen(chained));
  assert.deepEqual(x.slice(0, 4), [0, 0.2, -0.4, 0.9], "input array untouched");
  // a highpass + shelf chain reduces to its manual composition too
  const bright: readonly FilterChainStage[] = [
    { op: "highpass", cutoffHz: 2, sampleRateHz: fs },
    {
      op: "biquad",
      kind: "lowshelf",
      cutoffHz: 8,
      q: Math.SQRT1_2,
      gainDb: 6,
      sampleRateHz: fs,
    },
  ];
  const brightOut = filterChainSamples(x, bright);
  let brightManual: readonly number[] = filterSamples(x, {
    kind: "highpass",
    cutoffHz: 2,
    sampleRateHz: fs,
  });
  brightManual = biquadSamples(brightManual, {
    kind: "lowshelf",
    cutoffHz: 8,
    q: Math.SQRT1_2,
    gainDb: 6,
    sampleRateHz: fs,
  });
  assert.deepEqual(brightOut, brightManual);
  // order matters: slew-then-lowpass differs from lowpass-then-slew on steps
  const step = [0, 1, 1, 1, 0, 0, -1, -1, -1, 0, 0, 1, 1, 0, 0, 0];
  const a = filterChainSamples(step, [
    { op: "slewLimit", maxRatePerSecond: 8, sampleRateHz: fs },
    { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
  ]);
  const b = filterChainSamples(step, [
    { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
    { op: "slewLimit", maxRatePerSecond: 8, sampleRateHz: fs },
  ]);
  assert.notDeepEqual(a, b);
  // a one-stage chain is exactly the stage itself
  const single = filterChainSamples(x, [
    { op: "slewLimit", maxRatePerSecond: 8, sampleRateHz: fs },
  ]);
  assert.deepEqual(single, slewLimitSamples(x, { maxRatePerSecond: 8, sampleRateHz: fs }));
});

test("T2: filterChainControl preserves the wire contract and carries the stage trail", () => {
  const sig = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / fs, steps: 127 });
  const stages: readonly FilterChainStage[] = [
    // first stage derives its rate from the record grid (no sampleRateHz)
    { op: "lowpass", cutoffHz: 4 },
    { op: "slewLimit", maxRatePerSecond: 32 },
    { op: "biquad", kind: "peaking", cutoffHz: 8, q: 2, gainDb: 6, sampleRateHz: fs },
  ];
  const out = filterChainControl(sig, stages);
  let manual: ControlSignalV1 = filterControl(sig, { kind: "lowpass", cutoffHz: 4 });
  manual = slewLimitControl(manual, { maxRatePerSecond: 32 });
  manual = biquadControl(manual, {
    kind: "peaking",
    cutoffHz: 8,
    q: 2,
    gainDb: 6,
    sampleRateHz: fs,
  });
  assert.equal(out.kind, "baby.maths.control-signal.v1");
  assert.equal(out.precision, "approximate");
  assert.equal(out.sampleRateHz, sig.sampleRateHz);
  assert.equal(out.control.length, sig.control.length);
  for (let i = 0; i < sig.control.length; i++) {
    assert.equal(out.control[i]!.t, sig.control[i]!.t);
    assert.equal(out.control[i]!.envelope, sig.control[i]!.envelope);
    assert.ok(Object.is(out.control[i]!.x, manual.control[i]!.x), `x drift at i=${i}`);
  }
  assert.ok(Object.isFrozen(out));
  // generator carries all stage suffixes in order
  const sLow = out.generator.indexOf("+ onePole:lowpass@4Hz");
  const sSlew = out.generator.indexOf("+ slewLimit:32/s");
  const sBiq = out.generator.indexOf("+ biquad:peaking@8Hz Q2 dB6");
  assert.ok(out.generator.startsWith(sig.generator));
  assert.ok(sLow > 0 && sSlew > sLow && sBiq > sSlew, `generator order: ${out.generator}`);
  // method names the chain and preserves the final stage equation
  assert.ok(out.method.startsWith("filter chain (3 stages in order; final stage equation: "));
  assert.ok(out.method.includes("biquad peaking"));
  assert.ok(out.method.includes("biquad peaking via RBJ cookbook bilinear transform"));
  // the source record is not mutated
  assert.equal(sig.generator, "lfo");
  assert.equal(sig.method.includes("filter chain"), false);
  // single-stage method uses singular grammar
  const one = filterChainControl(sig, [{ op: "slewLimit", maxRatePerSecond: 32 }]);
  assert.ok(one.method.startsWith("filter chain (1 stage in order; final stage equation: "));
  // control chain x matches the sample chain on the same grid
  const viaSamples = filterChainSamples(
    sig.control.map((p) => p.x),
    [
      { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
      { op: "slewLimit", maxRatePerSecond: 32, sampleRateHz: fs },
      { op: "biquad", kind: "peaking", cutoffHz: 8, q: 2, gainDb: 6, sampleRateHz: fs },
    ],
  );
  for (let i = 0; i < viaSamples.length; i++) {
    assert.ok(Math.abs(out.control[i]!.x - viaSamples[i]!) < 1e-15, `control/sample drift i=${i}`);
  }
});

test("T3: chain refusals mirror the stream contract and propagate stage errors", () => {
  const E = throwsCode("EMPTY");
  const C = throwsCode("BAD_COUNT");
  const B = throwsCode("BAD_INPUT");
  const R = throwsCode("RANGE");
  // structural refusals before any stage runs
  assert.throws(() => filterChainSamples(x, []), E);
  assert.throws(() => filterChainControl(lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / fs, steps: 15 }), []), E);
  assert.throws(() => filterChainSamples(x, "nope" as never), E);
  const tooMany: FilterChainStage[] = new Array(CHAIN_LIMITS.maxStages + 1).fill({
    op: "slewLimit",
    maxRatePerSecond: 8,
    sampleRateHz: fs,
  });
  assert.throws(() => filterChainSamples(x, tooMany), C);
  assert.throws(() => filterChainSamples(x, [{ op: "bogus" } as never]), B);
  assert.throws(() => filterChainSamples(x, [42 as never]), B);
  // exactly at the ceiling is allowed
  const atCeiling: FilterChainStage[] = new Array(CHAIN_LIMITS.maxStages).fill({
    op: "slewLimit",
    maxRatePerSecond: 8,
    sampleRateHz: fs,
  });
  assert.equal(filterChainSamples(x, atCeiling).length, x.length);
  // stage parameter refusals propagate with the stage's own code
  assert.throws(
    () => filterChainSamples(x, [{ op: "lowpass", cutoffHz: 0, sampleRateHz: fs }]),
    R,
  );
  assert.throws(
    () => filterChainSamples(x, [{ op: "biquad", kind: "nope" as never, cutoffHz: 8, q: 1, sampleRateHz: fs }]),
    B,
  );
  assert.throws(
    () => filterChainSamples(x, [{ op: "slewLimit", maxRatePerSecond: 0, sampleRateHz: fs }]),
    R,
  );
  assert.throws(
    () => filterChainSamples(x, [{ op: "bandLimit", lowCutoffHz: 12, highCutoffHz: 4, sampleRateHz: fs }]),
    R,
  );
  // sample chain requires explicit rates; control chain derives from the grid
  assert.throws(() => filterChainSamples(x, [{ op: "lowpass", cutoffHz: 4 }]), B);
  // a later stage refusal aborts the whole chain (nothing returned)
  assert.throws(
    () =>
      filterChainSamples(x, [
        { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
        { op: "biquad", kind: "lowpass2", cutoffHz: 8, q: 0, sampleRateHz: fs },
      ]),
    R,
  );
  // stream validation still refuses an empty or oversized input at stage 1
  assert.throws(
    () => filterChainSamples([], [{ op: "lowpass", cutoffHz: 4, sampleRateHz: fs }]),
    E,
  );
  assert.throws(
    () =>
      filterChainSamples(
        new Array(4097).fill(0),
        [{ op: "slewLimit", maxRatePerSecond: 8, sampleRateHz: fs }],
      ),
    C,
  );
  // control grid validation still refuses non-uniform/empty control records
  assert.throws(
    () =>
      filterChainControl(
        { ...lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / fs, steps: 15 }), control: [] },
        [{ op: "slewLimit", maxRatePerSecond: 32 }],
      ),
    E,
  );
  // zero-DC biquad still filters in a chain (chain does not add filters of its own)
  const hp = filterChainSamples(x, [
    {
      op: "biquad",
      kind: "highpass2",
      cutoffHz: 8,
      q: Math.SQRT1_2,
      sampleRateHz: fs,
    },
  ]);
  assert.equal(hp[0], 0);
});

test("T4: CHAIN_LIMITS and a deterministic pipeline replay", () => {
  assert.equal(CHAIN_LIMITS.maxStages, 16);
  assert.ok(Object.isFrozen(CHAIN_LIMITS));
  const sig = lfoControl({ waveform: "triangle", freqHz: 2, amp: 0.8, dt: 1 / fs, steps: 63 });
  const stages: readonly FilterChainStage[] = [
    { op: "bandLimit", lowCutoffHz: 2, highCutoffHz: 24 },
    { op: "asymSmooth", attackCutoffHz: 2, releaseCutoffHz: 10 },
    { op: "slewLimit", maxRatePerSecond: 24 },
  ];
  const a = filterChainControl(sig, stages);
  const b = filterChainControl(sig, stages);
  assert.deepEqual(a, b, "identical inputs replay bit-for-bit");
  // generator suffix order matches the declared stage order
  const parts = ["+ bandLimit:2..24Hz", "+ asymSmooth:2/10Hz", "+ slewLimit:24/s"];
  let cursor = sig.generator.length;
  for (const part of parts) {
    const at = a.generator.indexOf(part);
    assert.ok(at >= cursor, `suffix ${part} out of order`);
    cursor = at + part.length;
  }
});
