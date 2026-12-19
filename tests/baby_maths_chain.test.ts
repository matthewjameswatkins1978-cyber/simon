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
  filterChainResponse,
  filterChainStepResponse,
  filterChainDcSummary,
  filterChainTimeDesign,
  filterChainResponsePoints,
  filterChainFrequencySummary,
  filterChainCapabilities,
  filterChainAnalysis,
  filterChainFootprint,
  filterChainControlSummary,
  biquadGain,
  stepResponseMetrics,
  onePoleResponse,
  biquadResponse,
  bandLimitResponse,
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

test("T5: filterChainResponse is the product/sum of shipped LTI stage responses", () => {
  const fsd = 128;
  const stages: FilterChainStage[] = [
    { op: "highpass", cutoffHz: 3, sampleRateHz: fsd },
    { op: "biquad", kind: "peaking", cutoffHz: 14, q: 2.5, gainDb: 6, sampleRateHz: fsd },
    { op: "lowpass", cutoffHz: 40, sampleRateHz: fsd },
  ];
  for (const f of [0.5, 3, 7.5, 14, 32, 55]) {
    const out = filterChainResponse(f, stages);
    assert.ok(Object.isFrozen(out));
    const a = onePoleResponse(f, { kind: "highpass", cutoffHz: 3, sampleRateHz: fsd });
    const b = biquadResponse(f, { kind: "peaking", cutoffHz: 14, q: 2.5, gainDb: 6, sampleRateHz: fsd });
    const c = onePoleResponse(f, { kind: "lowpass", cutoffHz: 40, sampleRateHz: fsd });
    const mag = a.magnitude * b.magnitude * c.magnitude;
    assert.ok(Math.abs(out.magnitude - mag) <= 1e-12 * Math.max(1, mag), `mag at ${f}`);
    let raw = a.phaseRad + b.phaseRad + c.phaseRad;
    raw %= 2 * Math.PI;
    if (raw > Math.PI) raw -= 2 * Math.PI;
    if (raw <= -Math.PI) raw += 2 * Math.PI;
    const diff = Math.abs(out.phaseRad - raw);
    assert.ok(Math.min(diff, Math.abs(diff - 2 * Math.PI)) <= 1e-12, `phase at ${f}`);
    assert.ok(out.phaseRad > -Math.PI && out.phaseRad <= Math.PI, "phase in (-pi, pi]");
    const gd = a.groupDelaySamples + b.groupDelaySamples + c.groupDelaySamples;
    assert.ok(Math.abs(out.groupDelaySamples - gd) <= 1e-9 * Math.max(1, Math.abs(gd)), `gd at ${f}`);
    assert.ok(Math.abs(out.groupDelaySeconds - out.groupDelaySamples / fsd) <= 1e-15);
  }
  // a bandLimit stage reports the true sum including negative delay near Nyquist
  const bl: FilterChainStage[] = [{ op: "bandLimit", lowCutoffHz: 2, highCutoffHz: 12, sampleRateHz: fsd }];
  const whole = filterChainResponse(64, bl);
  const single = bandLimitResponse(64, { lowCutoffHz: 2, highCutoffHz: 12, sampleRateHz: fsd });
  assert.ok(Math.abs(whole.magnitude - single.magnitude) <= 1e-12 * Math.max(1, single.magnitude));
  assert.ok(Math.abs(whole.phaseRad - single.phaseRad) <= 1e-12);
  assert.ok(Math.abs(whole.groupDelaySamples - single.groupDelaySamples) <= 1e-12);
  assert.ok(whole.groupDelaySamples < 0, "band-limit delay is negative at Nyquist and reported as such");
  // single lowpass stage equals onePoleResponse exactly
  const lpOnly: FilterChainStage[] = [{ op: "lowpass", cutoffHz: 5, sampleRateHz: fsd }];
  const only = filterChainResponse(5, lpOnly);
  const hand = onePoleResponse(5, { kind: "lowpass", cutoffHz: 5, sampleRateHz: fsd });
  assert.equal(only.magnitude, hand.magnitude);
  assert.equal(only.phaseRad, hand.phaseRad);
  assert.equal(only.groupDelaySamples, hand.groupDelaySamples);
  // deterministic and frozen
  assert.deepEqual(filterChainResponse(14, stages), filterChainResponse(14, stages));
});

test("T6: filterChainResponse refuses time-varying stages, bad rates, frequencies and vanishing numerators", () => {
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  const E = throwsCode("EMPTY");
  const C = throwsCode("BAD_COUNT");
  const fsd = 128;
  const lp: FilterChainStage = { op: "lowpass", cutoffHz: 5, sampleRateHz: fsd };
  // time-varying stages have no LTI frequency response
  assert.throws(
    () => filterChainResponse(4, [lp, { op: "asymSmooth", attackCutoffHz: 2, releaseCutoffHz: 8, sampleRateHz: fsd }]),
    R,
    "asymSmooth refuses response",
  );
  assert.throws(
    () => filterChainResponse(4, [{ op: "slewLimit", maxRatePerSecond: 32, sampleRateHz: fsd }]),
    R,
    "slewLimit refuses response",
  );
  // rates must be explicit, finite and identical
  assert.throws(() => filterChainResponse(4, [{ op: "lowpass", cutoffHz: 5 }]), B);
  assert.throws(
    () => filterChainResponse(4, [{ op: "lowpass", cutoffHz: 5, sampleRateHz: Number.NaN }]),
    B,
  );
  assert.throws(
    () => filterChainResponse(4, [lp, { op: "lowpass", cutoffHz: 10, sampleRateHz: 96 }]),
    B,
    "mismatched rates refuse",
  );
  // stage-list and frequency validation
  assert.throws(() => filterChainResponse(4, []), E);
  assert.throws(() => filterChainResponse(4, null as never), E);
  const many = Array.from({ length: CHAIN_LIMITS.maxStages + 1 }, () => lp);
  assert.throws(() => filterChainResponse(4, many), C);
  assert.throws(() => filterChainResponse(-1, [lp]), R);
  assert.throws(() => filterChainResponse(Number.NaN, [lp]), R);
  assert.throws(() => filterChainResponse(Number.POSITIVE_INFINITY, [lp]), R);
  assert.throws(() => filterChainResponse(4, [{ op: "bogus" } as never]), B);
  // stage-level refusals propagate: one-pole highpass numerator vanishes at DC, biquad lowpass at Nyquist
  assert.throws(
    () => filterChainResponse(0, [{ op: "highpass", cutoffHz: 5, sampleRateHz: fsd }]),
    R,
    "highpass response at DC refuses",
  );
  assert.throws(
    () => filterChainResponse(fsd / 2, [{ op: "biquad", kind: "lowpass2", cutoffHz: 10, q: 1, sampleRateHz: fsd }]),
    R,
    "biquad lowpass response at Nyquist refuses",
  );

});

test("T7: filterChainStepResponse measures the chain trace against the product DC gain", () => {
  const fsd = 128;
  const stages: FilterChainStage[] = [
    { op: "lowpass", cutoffHz: 4, sampleRateHz: fsd },
    { op: "biquad", kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: fsd },
    { op: "slewLimit", maxRatePerSecond: 16, sampleRateHz: fsd },
  ];
  const out = filterChainStepResponse(stages, 256);
  assert.ok(Object.isFrozen(out));
  assert.equal(out.kind, "filterChain");
  assert.equal(out.stageCount, 3);
  assert.equal(out.sampleRateHz, fsd);
  assert.equal(out.windowSamples, 256);
  const dcHand =
    biquadGain(0, { kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: fsd });
  assert.equal(out.finalValue, dcHand);
  const x = new Array<number>(256).fill(1);
  x[0] = 0;
  const y = filterChainSamples(x, stages);
  const hand = stepResponseMetrics(y, dcHand, fsd);
  assert.deepEqual(out, { ...hand, kind: "filterChain", stageCount: 3, sampleRateHz: fsd });
  const tvStages: FilterChainStage[] = [
    { op: "asymSmooth", attackCutoffHz: 4, releaseCutoffHz: 12, sampleRateHz: fsd },
    { op: "slewLimit", maxRatePerSecond: 16, sampleRateHz: fsd },
  ];
  const tv = filterChainStepResponse(tvStages, 256);
  assert.equal(tv.finalValue, 1);
  assert.equal(tv.kind, "filterChain");
  assert.equal(tv.stageCount, 2);
  assert.equal(tv.overshootFraction, 0);
  assert.equal(tv.monotone, true);
  assert.deepEqual(filterChainStepResponse(stages, 256), out);
});

test("T8: filterChainStepResponse refusals propagate before output", () => {
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  const E = throwsCode("EMPTY");
  const C = throwsCode("BAD_COUNT");
  const fsd = 128;
  const lp: FilterChainStage = { op: "lowpass", cutoffHz: 4, sampleRateHz: fsd };
  assert.throws(() => filterChainStepResponse([]), E);
  assert.throws(() => filterChainStepResponse(null as never), E);
  const many = Array.from({ length: CHAIN_LIMITS.maxStages + 1 }, () => lp);
  assert.throws(() => filterChainStepResponse(many), C);
  assert.throws(() => filterChainStepResponse([{ op: "bogus" } as never]), B);
  assert.throws(() => filterChainStepResponse([{ op: "lowpass", cutoffHz: 4 }]), B);
  assert.throws(() => filterChainStepResponse([{ op: "lowpass", cutoffHz: 4, sampleRateHz: Number.NaN }]), B);
  assert.throws(
    () => filterChainStepResponse([lp, { op: "lowpass", cutoffHz: 8, sampleRateHz: 96 }]),
    B,
    "mismatched rates refuse",
  );
  assert.throws(() => filterChainStepResponse([lp], 10.5), B);
  assert.throws(() => filterChainStepResponse([lp], Number.NaN), B);
  assert.throws(() => filterChainStepResponse([lp], 1), R);
  assert.throws(() => filterChainStepResponse([lp], 4097), R);
  assert.throws(
    () => filterChainStepResponse([{ op: "highpass", cutoffHz: 4, sampleRateHz: fsd }]),
    R,
    "one-pole highpass has zero DC",
  );
  assert.throws(
    () =>
      filterChainStepResponse([
        lp,
        { op: "biquad", kind: "highpass2", cutoffHz: 10, q: 1, sampleRateHz: fsd },
      ]),
    R,
    "biquad highpass2 has zero DC",
  );
  assert.throws(
    () => filterChainStepResponse([{ op: "bandLimit", lowCutoffHz: 2, highCutoffHz: 12, sampleRateHz: fsd }]),
    R,
    "bandLimit chain has zero DC",
  );
  const badAsym: FilterChainStage[] = [
    { op: "highpass", cutoffHz: 4, sampleRateHz: fsd },
    { op: "asymSmooth", attackCutoffHz: 0, releaseCutoffHz: 12, sampleRateHz: fsd },
  ];
  assert.throws(() => filterChainStepResponse(badAsym), R);
  assert.throws(() => filterChainStepResponse(badAsym), /cutoff|attack|release/i);
  assert.throws(
    () => filterChainStepResponse([lp, { op: "slewLimit", maxRatePerSecond: 0, sampleRateHz: fsd }]),
    R,
  );
  assert.throws(
    () => filterChainStepResponse([{ op: "lowpass", cutoffHz: 1, sampleRateHz: fsd }], 4),
    R,
    "unsettled window refuses",
  );
});


test("T9: filterChainDcSummary reports per-stage and total DC gain without refusing zero DC", () => {
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  const E = throwsCode("EMPTY");
  const C = throwsCode("BAD_COUNT");
  const stages: readonly FilterChainStage[] = [
    { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
    { op: "biquad", kind: "lowshelf", cutoffHz: 8, q: Math.SQRT1_2, gainDb: 12, sampleRateHz: fs },
    { op: "biquad", kind: "peaking", cutoffHz: 12, q: 2, gainDb: 6, sampleRateHz: fs },
    { op: "asymSmooth", attackCutoffHz: 2, releaseCutoffHz: 12, sampleRateHz: fs },
    { op: "slewLimit", maxRatePerSecond: 16, sampleRateHz: fs },
    { op: "biquad", kind: "notch", cutoffHz: 16, q: 2, sampleRateHz: fs },
  ];
  const s = filterChainDcSummary(stages);
  assert.ok(Object.isFrozen(s));
  assert.ok(Object.isFrozen(s.stageGains));
  for (const g of s.stageGains) assert.ok(Object.isFrozen(g));
  assert.equal(s.kind, "filterChainDcSummary");
  assert.equal(s.stageCount, stages.length);
  assert.equal(s.sampleRateHz, fs);
  assert.deepEqual(s.stageGains.map((g) => g.index), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(
    s.stageGains.map((g) => g.op),
    ["lowpass", "biquad", "biquad", "asymSmooth", "slewLimit", "biquad"]
  );
  const shelfDc = 10 ** (12 / 20); // lowshelf DC = A^2 = 10^(gainDb/20)
  const expected = [1, shelfDc, 1, 1, 1, 1];
  for (let i = 0; i < expected.length; i++) {
    assert.ok(Math.abs(s.stageGains[i]!.dcGain - expected[i]!) < 1e-12, `stage ${i}`);
  }
  // hand product equals chainDcGain and step response's product finalValue
  const handProduct = expected.reduce((a, b) => a * b, 1);
  assert.ok(Math.abs(s.chainDcGain - handProduct) < 1e-12);
  assert.equal(s.chainDcGain, s.stageGains.reduce((a, g) => a * g.dcGain, 1));
  const step = filterChainStepResponse(stages, 512);
  assert.equal(s.chainDcGain, step.finalValue);
  // zero-DC chains are defined for the DC summary (but step response refuses)
  const zero = filterChainDcSummary([
    { op: "highpass", cutoffHz: 4, sampleRateHz: fs },
    { op: "biquad", kind: "peaking", cutoffHz: 8, q: 2, gainDb: 6, sampleRateHz: fs },
  ]);
  assert.equal(zero.stageGains[0]!.dcGain, 0);
  assert.ok(Math.abs(zero.stageGains[1]!.dcGain - 1) < 1e-12);
  assert.equal(zero.chainDcGain, 0);
  assert.throws(
    () => filterChainStepResponse([{ op: "highpass", cutoffHz: 4, sampleRateHz: fs }], 512),
    R
  );
  // deterministic
  assert.deepEqual(filterChainDcSummary(stages), s);
  // refusals: list rules, explicit shared rate and stage parameter propagation
  assert.throws(() => filterChainDcSummary([]), E);
  assert.throws(() => filterChainDcSummary(null as never), E);
  assert.throws(
    () => filterChainDcSummary(Array.from({ length: 17 }, () => ({ op: "lowpass", cutoffHz: 4, sampleRateHz: fs })) as never),
    C
  );
  assert.throws(() => filterChainDcSummary([{ op: "nope", sampleRateHz: fs } as never]), B);
  assert.throws(() => filterChainDcSummary([{ op: "lowpass", cutoffHz: 4 } as never]), B);
  assert.throws(
    () =>
      filterChainDcSummary([
        { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
        { op: "lowpass", cutoffHz: 4, sampleRateHz: 64 },
      ]),
    B
  );
  assert.throws(() => filterChainDcSummary([{ op: "lowpass", cutoffHz: 64, sampleRateHz: fs }]), R);
  assert.throws(
    () => filterChainDcSummary([{ op: "biquad", kind: "lowpass2", cutoffHz: 8, q: 33, sampleRateHz: fs }]),
    R
  );
  assert.throws(
    () => filterChainDcSummary([{ op: "asymSmooth", attackCutoffHz: 2, releaseCutoffHz: 0, sampleRateHz: fs }]),
    R
  );
});

test("T10: filterChainTimeDesign bundles DC summary, step response and allLti flag", () => {
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  const stages: readonly FilterChainStage[] = [
    { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
    { op: "biquad", kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: fs },
    { op: "slewLimit", maxRatePerSecond: 16, sampleRateHz: fs },
  ];
  const td = filterChainTimeDesign(stages, 256);
  assert.ok(Object.isFrozen(td));
  assert.ok(Object.isFrozen(td.dcSummary));
  assert.ok(Object.isFrozen(td.stepResponse));
  assert.equal(td.kind, "filterChainTimeDesign");
  assert.equal(td.stageCount, 3);
  assert.equal(td.sampleRateHz, fs);
  assert.equal(td.allLti, false); // slewLimit is time-varying
  // nested records equal the shipped helpers exactly
  const dc = filterChainDcSummary(stages);
  const step = filterChainStepResponse(stages, 256);
  assert.deepEqual(td.dcSummary, dc);
  assert.deepEqual(td.stepResponse, step);
  assert.equal(td.dcSummary.chainDcGain, td.stepResponse.finalValue);
  // all-LTI chain reports true; time-varying kinds each report false
  const lti = filterChainTimeDesign(
    [
      { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
      { op: "biquad", kind: "highshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: -6, sampleRateHz: fs },
      { op: "biquad", kind: "notch", cutoffHz: 20, q: 2, sampleRateHz: fs },
    ],
    256
  );
  assert.equal(lti.allLti, true);
  assert.equal(lti.stageCount, 3);
  const withAsym = filterChainTimeDesign(
    [
      { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
      { op: "asymSmooth", attackCutoffHz: 2, releaseCutoffHz: 8, sampleRateHz: fs },
    ],
    256
  );
  assert.equal(withAsym.allLti, false);
  // determinism
  assert.deepEqual(filterChainTimeDesign(stages, 256), td);
  // refusal propagation
  assert.throws(() => filterChainTimeDesign([], 256), throwsCode("EMPTY"));
  assert.throws(
    () => filterChainTimeDesign([{ op: "lowpass", cutoffHz: 4 } as never], 256),
    B
  );
  assert.throws(() => filterChainTimeDesign(stages, 12.5), B);
  assert.throws(() => filterChainTimeDesign(stages, 1), R);
  const zeroDc: readonly FilterChainStage[] = [
    { op: "highpass", cutoffHz: 4, sampleRateHz: fs },
    { op: "lowpass", cutoffHz: 12, sampleRateHz: fs },
  ];
  assert.throws(() => filterChainTimeDesign(zeroDc, 256), R);
  // the DC summary alone still describes the zero-DC chain
  assert.equal(filterChainDcSummary(zeroDc).chainDcGain, 0);
});

test("T11: filterChainResponsePoints samples the shipped LTI chain response over a grid", () => {
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  const E = throwsCode("EMPTY");
  const C = throwsCode("BAD_COUNT");
  const stages: readonly FilterChainStage[] = [
    { op: "lowpass", cutoffHz: 8, sampleRateHz: fs },
    { op: "biquad", kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: fs },
  ];
  const freqs = [0, 4, 7.5, 16, 64];
  const grid = filterChainResponsePoints(freqs, stages);
  assert.ok(Object.isFrozen(grid));
  assert.equal(grid.length, freqs.length);
  for (let i = 0; i < freqs.length; i++) {
    const p = grid[i]!;
    assert.ok(Object.isFrozen(p));
    const r = filterChainResponse(freqs[i]!, stages);
    assert.equal(p.freqHz, freqs[i]);
    assert.equal(p.magnitude, r.magnitude);
    assert.equal(p.phaseRad, r.phaseRad);
    assert.equal(p.groupDelaySamples, r.groupDelaySamples);
    assert.equal(p.groupDelaySeconds, r.groupDelaySeconds);
    assert.ok(p.phaseRad > -Math.PI && p.phaseRad <= Math.PI);
    assert.ok(Math.abs(p.groupDelaySeconds - p.groupDelaySamples / fs) < 1e-15);
  }
  // deterministic
  assert.deepEqual(filterChainResponsePoints(freqs, stages), grid);
  // refusals: grid shape, stage/rate propagation, time-varying, bad frequency, vanishing numerator
  assert.throws(() => filterChainResponsePoints([], stages), E);
  assert.throws(() => filterChainResponsePoints(null as never, stages), E);
  assert.throws(
    () => filterChainResponsePoints(new Array(4097).fill(1), stages),
    C
  );
  assert.throws(() => filterChainResponsePoints([4], [{ op: "lowpass", cutoffHz: 4 } as never]), B);
  assert.throws(
    () =>
      filterChainResponsePoints(
        [4],
        [
          { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
          { op: "lowpass", cutoffHz: 4, sampleRateHz: 64 },
        ]
      ),
    B
  );
  assert.throws(
    () =>
      filterChainResponsePoints(
        [4],
        [
          { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
          { op: "slewLimit", maxRatePerSecond: 16, sampleRateHz: fs },
        ]
      ),
    R
  );
  assert.throws(() => filterChainResponsePoints([-1], stages), R);
  assert.throws(() => filterChainResponsePoints([Number.NaN], stages), R);
  assert.throws(
    () =>
      filterChainResponsePoints(
        [0, 4],
        [{ op: "highpass", cutoffHz: 4, sampleRateHz: fs }]
      ),
    R
  );
});

test("T12: numeric extremes — Nyquist-adjacent frequencies and a full 4096-point grid stay finite", () => {
  const stages: readonly FilterChainStage[] = [
    { op: "lowpass", cutoffHz: 8, sampleRateHz: fs },
    { op: "biquad", kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: fs },
    { op: "biquad", kind: "highshelf", cutoffHz: 30, q: Math.SQRT1_2, gainDb: -6, sampleRateHz: fs },
  ];
  const nyquist = fs / 2;
  const extremes = filterChainResponsePoints([0, 1e-9, nyquist - 1e-6, nyquist], stages);
  assert.equal(extremes.length, 4);
  for (const p of extremes) {
    assert.ok(Number.isFinite(p.magnitude) && p.magnitude > 0);
    assert.ok(Number.isFinite(p.phaseRad) && p.phaseRad > -Math.PI && p.phaseRad <= Math.PI);
    assert.ok(Number.isFinite(p.groupDelaySamples));
    assert.ok(Number.isFinite(p.groupDelaySeconds));
    assert.equal(p.groupDelaySeconds, p.groupDelaySamples / fs);
  }
  // DC anchor: lowpass DC 1 * lowshelf DC 10^(6/20) * highshelf DC 1
  assert.ok(Math.abs(extremes[0]!.magnitude - 10 ** (6 / 20)) < 1e-12);
  assert.equal(extremes[0]!.phaseRad, 0);
  // at Nyquist the one-pole lowpass stays positive finite and the highshelf
  // settles at 10^(-6/20); the chain magnitude is positive finite, phase is
  // 0 within rounding, and group delay is finite (negative near Nyquist).
  assert.ok(extremes[3]!.magnitude > 0);
  assert.ok(Math.abs(extremes[3]!.phaseRad) < 1e-12);
  assert.ok(Math.abs(extremes[2]!.magnitude - extremes[3]!.magnitude) < 1e-12);
  assert.ok(extremes[3]!.groupDelaySamples < 0);
  // full bounded grid validates and evaluates without refusal
  const grid = filterChainResponsePoints(
    Array.from({ length: 4096 }, (_, i) => (nyquist * i) / 4095),
    stages
  );
  assert.equal(grid.length, 4096);
  assert.ok(Object.isFrozen(grid));
  assert.ok(grid.every((p) => Number.isFinite(p.magnitude) && Number.isFinite(p.phaseRad)));
  // shared validation names the grid helper in messages
  assert.throws(
    () => filterChainResponsePoints([4], [{ op: "lowpass", cutoffHz: 4 } as never]),
    /filterChainResponsePoints/
  );
});

test("T13: filterChainFrequencySummary bundles grid and DC summary for an LTI chain", () => {
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  const stages: readonly FilterChainStage[] = [
    { op: "lowpass", cutoffHz: 8, sampleRateHz: fs },
    { op: "biquad", kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: fs },
  ];
  const freqs = [0, 4, 7.5, 16];
  const summary = filterChainFrequencySummary(freqs, stages);
  assert.ok(Object.isFrozen(summary));
  assert.ok(Object.isFrozen(summary.dcSummary));
  assert.ok(Object.isFrozen(summary.points));
  assert.equal(summary.kind, "filterChainFrequencySummary");
  assert.equal(summary.stageCount, 2);
  assert.equal(summary.sampleRateHz, fs);
  assert.equal(summary.nyquistHz, fs / 2);
  assert.deepEqual(summary.points, filterChainResponsePoints(freqs, stages));
  assert.deepEqual(summary.dcSummary, filterChainDcSummary(stages));
  assert.equal(summary.points.length, freqs.length);
  assert.equal(summary.points[0]!.freqHz, 0);
  assert.ok(Math.abs(summary.points[0]!.magnitude - summary.dcSummary.chainDcGain) < 1e-12);
  // determinism
  assert.deepEqual(filterChainFrequencySummary(freqs, stages), summary);
  // refusal propagation: grid shape, time-varying, missing rate, bad freq, stage params
  assert.throws(() => filterChainFrequencySummary([], stages), throwsCode("EMPTY"));
  assert.throws(
    () => filterChainFrequencySummary(new Array(4097).fill(1), stages),
    throwsCode("BAD_COUNT")
  );
  assert.throws(
    () =>
      filterChainFrequencySummary(
        [4],
        [
          { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
          { op: "asymSmooth", attackCutoffHz: 2, releaseCutoffHz: 8, sampleRateHz: fs },
        ]
      ),
    R
  );
  assert.throws(
    () => filterChainFrequencySummary([4], [{ op: "lowpass", cutoffHz: 4 } as never]),
    B
  );
  assert.throws(() => filterChainFrequencySummary([-1], stages), R);
  assert.throws(
    () => filterChainFrequencySummary([4], [{ op: "lowpass", cutoffHz: 64, sampleRateHz: fs }]),
    R
  );
});

test("T14: filterChainCapabilities reports which chain analyses apply", () => {
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  const E = throwsCode("EMPTY");
  const C = throwsCode("BAD_COUNT");
  // all-LTI, nonzero DC: both response and step apply
  const lti: readonly FilterChainStage[] = [
    { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
    { op: "biquad", kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: fs },
  ];
  const capLti = filterChainCapabilities(lti);
  assert.ok(Object.isFrozen(capLti));
  assert.equal(capLti.kind, "filterChainCapabilities");
  assert.equal(capLti.stageCount, 2);
  assert.equal(capLti.sampleRateHz, fs);
  assert.equal(capLti.dcGain, filterChainDcSummary(lti).chainDcGain);
  assert.equal(capLti.allLti, true);
  assert.equal(capLti.supportsResponse, true);
  assert.equal(capLti.supportsStepResponse, true);
  // time-varying, nonzero DC: response refused, step applies
  const tv: readonly FilterChainStage[] = [
    { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
    { op: "slewLimit", maxRatePerSecond: 16, sampleRateHz: fs },
  ];
  const capTv = filterChainCapabilities(tv);
  assert.equal(capTv.allLti, false);
  assert.equal(capTv.supportsResponse, false);
  assert.equal(capTv.supportsStepResponse, true);
  assert.equal(capTv.dcGain, 1);
  // all-LTI, zero DC: response applies, step refuses
  const zeroDc: readonly FilterChainStage[] = [
    { op: "highpass", cutoffHz: 4, sampleRateHz: fs },
    { op: "lowpass", cutoffHz: 12, sampleRateHz: fs },
  ];
  const capZero = filterChainCapabilities(zeroDc);
  assert.equal(capZero.allLti, true);
  assert.equal(capZero.supportsResponse, true);
  assert.equal(capZero.supportsStepResponse, false);
  assert.equal(capZero.dcGain, 0);
  assert.throws(() => filterChainStepResponse(zeroDc, 256), R);
  // time-varying and zero DC: neither response nor step applies
  const both: readonly FilterChainStage[] = [
    { op: "highpass", cutoffHz: 4, sampleRateHz: fs },
    { op: "asymSmooth", attackCutoffHz: 2, releaseCutoffHz: 8, sampleRateHz: fs },
  ];
  const capBoth = filterChainCapabilities(both);
  assert.equal(capBoth.allLti, false);
  assert.equal(capBoth.supportsResponse, false);
  assert.equal(capBoth.supportsStepResponse, false);
  assert.equal(capBoth.dcGain, 0);
  // determinism
  assert.deepEqual(filterChainCapabilities(lti), capLti);
  // refusal propagation from the DC summary validation
  assert.throws(() => filterChainCapabilities([]), E);
  assert.throws(() => filterChainCapabilities(null as never), E);
  assert.throws(() => filterChainCapabilities(new Array(17).fill({ op: "lowpass", cutoffHz: 4, sampleRateHz: fs })), C);
  assert.throws(() => filterChainCapabilities([{ op: "lowpass", cutoffHz: 4 } as never]), B);
  assert.throws(
    () =>
      filterChainCapabilities([
        { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
        { op: "lowpass", cutoffHz: 4, sampleRateHz: 64 },
      ]),
    B
  );
  assert.throws(() => filterChainCapabilities([{ op: "lowpass", cutoffHz: 64, sampleRateHz: fs }]), R);
  assert.throws(
    () => filterChainCapabilities([{ op: "asymSmooth", attackCutoffHz: 2, releaseCutoffHz: 0, sampleRateHz: fs }]),
    R
  );
});

test("T15: filterChainAnalysis runs only the analyses that apply", () => {
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  const E = throwsCode("EMPTY");
  const C = throwsCode("BAD_COUNT");
  const freqs = [4, 7.5, 16];
  // time-varying, nonzero DC: frequency summary skipped (null), step runs
  const tv: readonly FilterChainStage[] = [
    { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
    { op: "biquad", kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: fs },
    { op: "slewLimit", maxRatePerSecond: 16, sampleRateHz: fs },
  ];
  const aTv = filterChainAnalysis(freqs, tv, 256);
  assert.ok(Object.isFrozen(aTv));
  assert.ok(Object.isFrozen(aTv.capabilities));
  assert.ok(Object.isFrozen(aTv.dcSummary));
  assert.equal(aTv.kind, "filterChainAnalysis");
  assert.equal(aTv.stageCount, 3);
  assert.equal(aTv.sampleRateHz, fs);
  assert.equal(aTv.capabilities.allLti, false);
  assert.equal(aTv.frequencySummary, null);
  assert.ok(Object.isFrozen(aTv.stepResponse!));
  assert.deepEqual(aTv.stepResponse, filterChainStepResponse(tv, 256));
  assert.equal(aTv.stepResponse!.finalValue, aTv.dcSummary.chainDcGain);
  assert.deepEqual(aTv.capabilities, filterChainCapabilities(tv));
  assert.deepEqual(aTv.dcSummary, filterChainDcSummary(tv));
  // all-LTI, zero DC: frequency summary runs, step skipped (null)
  const zeroDc: readonly FilterChainStage[] = [
    { op: "highpass", cutoffHz: 4, sampleRateHz: fs },
    { op: "lowpass", cutoffHz: 12, sampleRateHz: fs },
  ];
  const aZero = filterChainAnalysis(freqs, zeroDc, 256);
  assert.equal(aZero.capabilities.supportsResponse, true);
  assert.equal(aZero.capabilities.supportsStepResponse, false);
  assert.ok(Object.isFrozen(aZero.frequencySummary!));
  assert.deepEqual(aZero.frequencySummary, filterChainFrequencySummary(freqs, zeroDc));
  assert.equal(aZero.stepResponse, null);
  assert.equal(aZero.dcSummary.chainDcGain, 0);
  // all-LTI, nonzero DC: both run
  const lti: readonly FilterChainStage[] = [
    { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
    { op: "biquad", kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: fs },
  ];
  const aLti = filterChainAnalysis(freqs, lti, 256);
  assert.ok(aLti.frequencySummary !== null && aLti.stepResponse !== null);
  assert.deepEqual(aLti.frequencySummary, filterChainFrequencySummary(freqs, lti));
  assert.deepEqual(aLti.stepResponse, filterChainStepResponse(lti, 256));
  // capability-first parameter semantics: params for skipped analyses ignored
  assert.deepEqual(filterChainAnalysis([], tv, 256), aTv); // empty grid ignored when frequency summary skipped
  assert.equal(filterChainAnalysis(freqs, zeroDc, 12.5).stepResponse, null); // bad window ignored when step skipped
  // ...but validated when the analysis runs
  assert.throws(() => filterChainAnalysis([], lti, 256), E);
  assert.throws(() => filterChainAnalysis([-1], lti, 256), R);
  assert.throws(() => filterChainAnalysis(freqs, lti, 12.5), B);
  assert.throws(() => filterChainAnalysis(freqs, lti, 1), R);
  // stage list/rate refusals always propagate from the DC summary first
  assert.throws(() => filterChainAnalysis(freqs, [], 256), E);
  assert.throws(() => filterChainAnalysis(freqs, null as never, 256), E);
  assert.throws(() => filterChainAnalysis(freqs, new Array(17).fill({ op: "lowpass", cutoffHz: 4, sampleRateHz: fs })), C);
  assert.throws(() => filterChainAnalysis(freqs, [{ op: "lowpass", cutoffHz: 4 } as never], 256), B);
  assert.throws(
    () =>
      filterChainAnalysis(
        freqs,
        [
          { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
          { op: "lowpass", cutoffHz: 4, sampleRateHz: 64 },
        ],
        256
      ),
    B
  );
  assert.throws(() => filterChainAnalysis(freqs, [{ op: "lowpass", cutoffHz: 64, sampleRateHz: fs }], 256), R);
  // deterministic
  assert.deepEqual(filterChainAnalysis(freqs, tv, 256), aTv);
  assert.deepEqual(filterChainAnalysis(freqs, lti, 256), aLti);
});

test("T16: filterChainFootprint reports a uniform stage table with shipped DC gains", () => {
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  const E = throwsCode("EMPTY");
  const C = throwsCode("BAD_COUNT");
  const stages: readonly FilterChainStage[] = [
    { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
    { op: "biquad", kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: fs },
    { op: "bandLimit", lowCutoffHz: 2, highCutoffHz: 40, sampleRateHz: fs },
    { op: "asymSmooth", attackCutoffHz: 4, releaseCutoffHz: 1, sampleRateHz: fs },
    { op: "slewLimit", maxRatePerSecond: 16, sampleRateHz: fs },
  ];
  const fp = filterChainFootprint(stages);
  assert.ok(Object.isFrozen(fp));
  assert.ok(Object.isFrozen(fp.stages));
  assert.equal(fp.kind, "filterChainFootprint");
  assert.equal(fp.stageCount, 5);
  assert.equal(fp.sampleRateHz, fs);
  // descriptors: uniform shape, ops in order, parameters echoed unchanged
  assert.deepEqual(
    fp.stages.map((s) => s.op),
    ["lowpass", "biquad", "bandLimit", "asymSmooth", "slewLimit"],
  );
  assert.deepEqual(
    fp.stages.map((s) => s.index),
    [0, 1, 2, 3, 4],
  );
  for (const d of fp.stages) {
    assert.ok(Object.isFrozen(d), `descriptor ${d.index} frozen`);
    assert.ok(Object.isFrozen(d.parameters), `parameters ${d.index} frozen`);
    assert.ok(!("sampleRateHz" in d.parameters), "rate not echoed");
  }
  assert.deepEqual(fp.stages[0]!.parameters, { cutoffHz: 4 });
  assert.deepEqual(fp.stages[1]!.parameters, { cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6 });
  assert.equal(fp.stages[1]!.biquadKind, "lowshelf");
  assert.deepEqual(fp.stages[2]!.parameters, { lowCutoffHz: 2, highCutoffHz: 40 });
  assert.deepEqual(fp.stages[3]!.parameters, { attackCutoffHz: 4, releaseCutoffHz: 1 });
  assert.deepEqual(fp.stages[4]!.parameters, { maxRatePerSecond: 16 });
  assert.equal(fp.stages[0]!.biquadKind, undefined);
  // dcGain per stage equals the shipped DC summary exactly
  const dc = filterChainDcSummary(stages);
  for (const d of fp.stages) {
    assert.equal(d.dcGain, dc.stageGains[d.index]!.dcGain, `dcGain ${d.index}`);
  }
  // deterministic
  assert.deepEqual(filterChainFootprint(stages), fp);
  // refusal propagation from the shared DC summary validation
  assert.throws(() => filterChainFootprint([]), E);
  assert.throws(() => filterChainFootprint(null as never), E);
  assert.throws(() => filterChainFootprint(new Array(17).fill({ op: "lowpass", cutoffHz: 4, sampleRateHz: fs })), C);
  assert.throws(() => filterChainFootprint([{ op: "lowpass", cutoffHz: 4 } as never]), B);
  assert.throws(
    () =>
      filterChainFootprint([
        { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
        { op: "lowpass", cutoffHz: 4, sampleRateHz: 64 },
      ]),
    B
  );
  assert.throws(() => filterChainFootprint([{ op: "lowpass", cutoffHz: 64, sampleRateHz: fs }]), R);
  assert.throws(
    () => filterChainFootprint([{ op: "asymSmooth", attackCutoffHz: 4, releaseCutoffHz: 0, sampleRateHz: fs }]),
    R
  );
});

test("T17: filterChainControlSummary projects the control-path run shape", () => {
  const R = throwsCode("RANGE");
  const B = throwsCode("BAD_INPUT");
  const E = throwsCode("EMPTY");
  const sig = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / fs, steps: 63 });
  const stages: readonly FilterChainStage[] = [
    { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
    { op: "slewLimit", maxRatePerSecond: 32, sampleRateHz: fs },
  ];
  const summary = filterChainControlSummary(sig, stages);
  assert.ok(Object.isFrozen(summary));
  assert.equal(summary.kind, "filterChainControlSummary");
  // every field is exactly the shipped control run's own shape
  const run = filterChainControl(sig, stages);
  assert.equal(summary.stageCount, 2);
  assert.equal(summary.sampleRateHz, run.sampleRateHz);
  assert.equal(summary.pointCount, run.control.length);
  assert.equal(summary.generator, run.generator);
  assert.equal(summary.method, run.method);
  assert.equal(summary.sampleRateHz, sig.sampleRateHz);
  assert.equal(summary.pointCount, sig.control.length);
  assert.ok(summary.method.startsWith("filter chain (2 stages in order; final stage equation: "));
  // generator carries every stage suffix in order (batch-20 contract)
  assert.ok(summary.generator.indexOf("lowpass") >= 0);
  // deterministic
  assert.deepEqual(filterChainControlSummary(sig, stages), summary);
  // refusals propagate from filterChainControl
  assert.throws(() => filterChainControlSummary(sig, []), E);
  assert.throws(() => filterChainControlSummary(sig, [{ op: "bogus" } as never]), B);
  // stage parameter failures still refuse through the stage runner
  assert.throws(() => filterChainControlSummary(sig, [{ op: "lowpass", cutoffHz: 64, sampleRateHz: fs }]), R);
  assert.throws(() => filterChainControlSummary(sig, [{ op: "lowpass", cutoffHz: 0, sampleRateHz: fs }]), R);
  // control-path contract (batch 20): rates come from the grid unless a stage
  // states its own, so missing or mismatched stage rates are NOT refusals here
  // (unlike the sample path) — the summary reports the grid rate.
  const gridRate = filterChainControlSummary(sig, [{ op: "lowpass", cutoffHz: 4 }]);
  assert.equal(gridRate.sampleRateHz, sig.sampleRateHz);
  assert.equal(gridRate.stageCount, 1);
  const mixedRate = filterChainControlSummary(sig, [
    { op: "lowpass", cutoffHz: 4, sampleRateHz: fs },
    { op: "lowpass", cutoffHz: 8, sampleRateHz: 96 },
  ]);
  assert.equal(mixedRate.sampleRateHz, sig.sampleRateHz);
  assert.equal(mixedRate.stageCount, 2);
  // an empty control record refuses EMPTY through the shipped chain, propagated
  assert.throws(
    () => filterChainControlSummary({ ...sig, control: [] } as ControlSignalV1, stages),
    E
  );
});

test("T18: numerical quality at extreme stage parameters", () => {
  const R = throwsCode("RANGE");
  const fsx = 128;
  // 1) extreme sample run: every output finite, array frozen; the per-sample
  //    guard refuses overflow before a non-finite value escapes (batch 11)
  const extremeStages: readonly FilterChainStage[] = [
    { op: "biquad", kind: "lowpass2", cutoffHz: 1e-4, q: 32, sampleRateHz: fsx },
    { op: "biquad", kind: "highpass2", cutoffHz: 63.999, q: 32, sampleRateHz: fsx },
    { op: "biquad", kind: "peaking", cutoffHz: 63.999, q: 32, gainDb: 36, sampleRateHz: fsx },
    { op: "biquad", kind: "lowshelf", cutoffHz: 1e-4, q: 0.01, gainDb: -36, sampleRateHz: fsx },
    { op: "biquad", kind: "highshelf", cutoffHz: 32, q: 0.01, gainDb: 36, sampleRateHz: fsx },
    { op: "biquad", kind: "notch", cutoffHz: 63.999, q: 0.01, sampleRateHz: fsx },
    { op: "bandLimit", lowCutoffHz: 1e-4, highCutoffHz: 63.999, sampleRateHz: fsx },
    { op: "asymSmooth", attackCutoffHz: 63.999, releaseCutoffHz: 1e-4, sampleRateHz: fsx },
    { op: "slewLimit", maxRatePerSecond: 1e-6, sampleRateHz: fsx },
    { op: "lowpass", cutoffHz: 63.999, sampleRateHz: fsx },
    { op: "highpass", cutoffHz: 1e-4, sampleRateHz: fsx },
    { op: "slewLimit", maxRatePerSecond: 1e9, sampleRateHz: fsx },
  ];
  const x = Array.from({ length: 64 }, (_, i) => Math.sin(i * 0.3));
  const y = filterChainSamples(x, extremeStages);
  assert.equal(y.length, 64);
  assert.ok(Object.isFrozen(y), "chain output frozen");
  assert.ok(y.every(Number.isFinite), `extreme chain output ${y.slice(0, 4)}`);
  assert.deepEqual(filterChainSamples(x, extremeStages), y, "deterministic");
  // alternating full-range input overflows the one-pole state and refuses
  assert.throws(
    () =>
      filterChainSamples(
        Array.from({ length: 16 }, (_, i) => (i % 2 ? 1.7e308 : -1.7e308)),
        [{ op: "lowpass", cutoffHz: 8, sampleRateHz: fsx }]
      ),
    R
  );
  // 2) control path at extremes: bounded finite x, envelope preserved exactly
  const sig = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / fsx, steps: 63 });
  const cStages: readonly FilterChainStage[] = [
    { op: "biquad", kind: "notch", cutoffHz: 63.999, q: 0.01, sampleRateHz: fsx },
    { op: "slewLimit", maxRatePerSecond: 1e-6, sampleRateHz: fsx },
    { op: "asymSmooth", attackCutoffHz: 63.999, releaseCutoffHz: 1e-4, sampleRateHz: fsx },
  ];
  const c = filterChainControl(sig, cStages);
  assert.equal(c.control.length, sig.control.length);
  assert.ok(c.control.every((p) => Number.isFinite(p.x)), "control x finite");
  assert.ok(
    c.control.every((p, i) => p.envelope === sig.control[i]!.envelope),
    "envelope preserved through extreme stages",
  );
  // 3) LTI extreme response at an interior frequency: finite, normalised
  //    phase, delay relation exact; documented edge refusals still fire
  const lti: readonly FilterChainStage[] = [
    { op: "biquad", kind: "lowpass2", cutoffHz: 1e-4, q: 32, sampleRateHz: fsx },
    { op: "biquad", kind: "highpass2", cutoffHz: 63.999, q: 32, sampleRateHz: fsx },
    { op: "biquad", kind: "peaking", cutoffHz: 63.999, q: 32, gainDb: 36, sampleRateHz: fsx },
    { op: "biquad", kind: "lowshelf", cutoffHz: 1e-4, q: 0.01, gainDb: -36, sampleRateHz: fsx },
    { op: "bandLimit", lowCutoffHz: 1e-4, highCutoffHz: 63.999, sampleRateHz: fsx },
    { op: "lowpass", cutoffHz: 63.999, sampleRateHz: fsx },
  ];
  const r = filterChainResponse(8, lti);
  assert.ok(
    [r.magnitude, r.phaseRad, r.groupDelaySamples, r.groupDelaySeconds].every(Number.isFinite),
    `extreme response ${JSON.stringify(r)}`,
  );
  assert.ok(r.magnitude > 0, `extreme magnitude ${r.magnitude}`);
  assert.ok(r.phaseRad > -Math.PI && r.phaseRad <= Math.PI);
  assert.equal(r.groupDelaySeconds, r.groupDelaySamples / fsx);
  assert.throws(() => filterChainResponse(0, lti), R, "vanishing numerator at DC");
  assert.throws(() => filterChainResponse(fsx / 2, lti), R, "vanishing numerator at Nyquist");
  // 4) extreme step responses: the slow chain refuses honestly (window too
  //    short for its 1e-4 corners) while the near-Nyquist chain measures
  const slow: readonly FilterChainStage[] = [
    { op: "biquad", kind: "lowpass2", cutoffHz: 1e-4, q: 32, sampleRateHz: fsx },
    { op: "biquad", kind: "lowshelf", cutoffHz: 1e-4, q: 0.01, gainDb: -36, sampleRateHz: fsx },
    { op: "lowpass", cutoffHz: 63.999, sampleRateHz: fsx },
  ];
  assert.throws(() => filterChainStepResponse(slow, 512), R, "slow extreme chain refuses within window");
  const slowDc = filterChainDcSummary(slow);
  assert.ok(Number.isFinite(slowDc.chainDcGain) && slowDc.chainDcGain > 0, `slow dc ${slowDc.chainDcGain}`);
  const fast: readonly FilterChainStage[] = [
    { op: "biquad", kind: "lowpass2", cutoffHz: 63.999, q: 32, sampleRateHz: fsx },
    { op: "biquad", kind: "peaking", cutoffHz: 63.999, q: 32, gainDb: 36, sampleRateHz: fsx },
    { op: "biquad", kind: "highshelf", cutoffHz: 63.999, q: 0.01, gainDb: -36, sampleRateHz: fsx },
    { op: "lowpass", cutoffHz: 63.999, sampleRateHz: fsx },
  ];
  const st = filterChainStepResponse(fast, 512);
  assert.ok(
    [st.finalValue, st.riseTimeSamples, st.riseTimeSeconds, st.peakValue, st.overshootFraction, st.settlingSamples].every(Number.isFinite),
    `fast step ${JSON.stringify(st)}`,
  );
  assert.equal(st.finalValue, filterChainDcSummary(fast).chainDcGain, "finalValue equals shipped DC product");
  assert.ok(st.riseTimeSamples < 5, `fast rise ${st.riseTimeSamples}`);
  assert.ok(st.settlingSamples >= 1 && st.settlingSamples <= 10, `fast settle ${st.settlingSamples}`);
  assert.ok(st.overshootFraction >= 0 && st.overshootFraction < 0.1, `fast overshoot ${st.overshootFraction}`);
  // 5) DC product stays finite at the 16-stage cap with maximum shelf gains
  const shelves: readonly FilterChainStage[] = Array.from({ length: 16 }, () => ({
    op: "biquad" as const,
    kind: "lowshelf" as const,
    cutoffHz: 32,
    q: Math.SQRT1_2,
    gainDb: 36,
    sampleRateHz: fsx,
  }));
  const d16 = filterChainDcSummary(shelves);
  assert.ok(Number.isFinite(d16.chainDcGain) && d16.chainDcGain > 1e28, `16-shelf dc ${d16.chainDcGain}`);
});