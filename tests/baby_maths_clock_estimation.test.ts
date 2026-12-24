// SIMON-MATHS-CREATIVE-SUPPORT-003 tests: Connect clock-drift and BPM smoothing.
// Oracles: exact linear/noisy slopes, an independent pairwise Theil-Sen
// implementation in this file, analytic one-pole convergence bounds and
// monotonic stability through a 120 -> 60 BPM cut.
import test from "node:test";
import assert from "node:assert/strict";

import {
  CLOCK_ESTIMATION_LIMITS,
  estimateClockDriftTheilSen,
  smoothBpmObservations,
  type ClockObservation,
  type DriftEstimate,
  type BpmSmoothingEstimate,
} from "../src/baby/maths/clockEstimation.js";

const close = (a: number, b: number, tol = 1e-12): boolean => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));

function median(a: number[]): number {
  const s = [...a].sort((x, y) => x - y);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function naiveTheilSen(obs: readonly ClockObservation[]): { slope: number; intercept: number; rms: number; max: number } {
  const x = obs.map((o) => o.hostMs);
  const y = obs.map((o) => o.domainValue / (o.domainUnitsPerSecond / 1000));
  const slopes: number[] = [];
  for (let i = 0; i < x.length; i++) for (let j = i + 1; j < x.length; j++) slopes.push((y[j]! - y[i]!) / (x[j]! - x[i]!));
  const slope = median(slopes);
  const intercept = median(y.map((v, i) => v - slope * x[i]!));
  let max = 0;
  let sq = 0;
  for (let i = 0; i < x.length; i++) {
    const r = Math.abs(slope * x[i]! + intercept - y[i]!);
    max = Math.max(max, r);
    sq += r * r;
  }
  return { slope, intercept, rms: Math.sqrt(sq / x.length), max };
}

test("CE1: Theil-Sen recovers an exact linear drift with Connect's output shape", () => {
  const obs: ClockObservation[] = [
    { hostMs: 0, domainValue: 500, domainUnitsPerSecond: 1000 },
    { hostMs: 1000, domainValue: 1500.2, domainUnitsPerSecond: 1000 },
    { hostMs: 2000, domainValue: 2500.4, domainUnitsPerSecond: 1000 },
    { hostMs: 3000, domainValue: 3500.6, domainUnitsPerSecond: 1000 },
  ];
  const r = estimateClockDriftTheilSen(obs);
  assert.equal(r.ok, true);
  const d = r as DriftEstimate;
  assert.equal(d.samples, 4);
  assert.equal(d.driftPpm, 200); // slope 1.0002 -> 200 ppm
  assert.ok(d.rmsResidual <= 1e-9, `rms ${d.rmsResidual}`);
  assert.ok(d.maxResidual <= 1e-9, `max ${d.maxResidual}`);
  assert.equal(d.windowStart, 0);
  assert.equal(d.windowEnd, 3000);
  assert.deepEqual(Object.keys(d).sort(), [
    "driftPpm",
    "maxResidual",
    "ok",
    "rmsResidual",
    "samples",
    "windowEnd",
    "windowStart",
  ]);
});

test("CE2: Theil-Sen matches an independent pairwise oracle and resists an outlier", () => {
  const obs: ClockObservation[] = [
    { hostMs: 0, domainValue: 0, domainUnitsPerSecond: 1000 },
    { hostMs: 500, domainValue: 500, domainUnitsPerSecond: 1000 },
    { hostMs: 1000, domainValue: 1000, domainUnitsPerSecond: 1000 },
    { hostMs: 1500, domainValue: 1500, domainUnitsPerSecond: 1000 },
    { hostMs: 2000, domainValue: 2000, domainUnitsPerSecond: 1000 },
    { hostMs: 2500, domainValue: 3500, domainUnitsPerSecond: 1000 }, // outlier +1000
  ];
  const oracle = naiveTheilSen(obs);
  const r = estimateClockDriftTheilSen(obs) as DriftEstimate;
  assert.equal(r.ok, true);
  // Independent oracle: endpoint/high-leverage pairs still leave median slope 1.
  assert.ok(close(oracle.slope, 1));
  assert.equal(r.driftPpm, Math.round((oracle.slope - 1) * 1e6));
  assert.ok(close(r.rmsResidual, oracle.rms, 1e-10));
  assert.ok(close(r.maxResidual, oracle.max, 1e-10));
  assert.ok(r.maxResidual > 0, "outlier genuinely leaves a residual");

  // Non-ms domain: 48 kHz audio samples; y = sample/(48000/1000) = sample/48 ms.
  const audio: ClockObservation[] = [0, 1, 2, 3].map((k) => ({
    hostMs: k * 1000,
    domainValue: k * 1000 * 48 * 1.00005,
    domainUnitsPerSecond: 48000,
  }));
  const a = estimateClockDriftTheilSen(audio) as DriftEstimate;
  assert.equal(a.ok, true);
  assert.equal(a.driftPpm, 50); // 1.00005 slope -> 50 ppm
});

test("CE3: Theil-Sen uses only the trailing maxSamples window and refuses invalid input", () => {
  const obs: ClockObservation[] = [
    { hostMs: 0, domainValue: 0, domainUnitsPerSecond: 1000 },
    { hostMs: 1000, domainValue: 999, domainUnitsPerSecond: 1000 },
    { hostMs: 2000, domainValue: 2002, domainUnitsPerSecond: 1000 },
    { hostMs: 3000, domainValue: 3003, domainUnitsPerSecond: 1000 },
  ];
  const r = estimateClockDriftTheilSen(obs, 2) as DriftEstimate;
  assert.equal(r.samples, 2);
  assert.equal(r.driftPpm, 1000); // last two: slope 1.001
  assert.equal(r.windowStart, 2000);
  assert.equal(r.windowEnd, 3000);

  for (const bad of [
    estimateClockDriftTheilSen([]),
    estimateClockDriftTheilSen([obs[0]!]),
  ]) {
    assert.equal(bad.ok, false);
    assert.equal((bad as { code: string }).code, "INSUFFICIENT_SAMPLES");
  }
  const nonFinite = estimateClockDriftTheilSen([obs[0]!, { ...obs[1]!, hostMs: Number.NaN }]);
  assert.equal(nonFinite.ok, false);
  assert.equal((nonFinite as { code: string }).code, "NON_FINITE");
  const badUnits = estimateClockDriftTheilSen([obs[0]!, { ...obs[1]!, domainUnitsPerSecond: 0 }]);
  assert.equal(badUnits.ok, false);
  assert.equal((badUnits as { code: string }).code, "NON_FINITE");
  const duplicateTime = estimateClockDriftTheilSen([obs[0]!, { ...obs[1]!, hostMs: 0 }]);
  assert.equal(duplicateTime.ok, false);
  assert.equal((duplicateTime as { code: string }).code, "NON_MONOTONIC");
  const backwards = estimateClockDriftTheilSen([obs[1]!, obs[0]!]);
  assert.equal(backwards.ok, false);
  assert.equal((backwards as { code: string }).code, "NON_MONOTONIC");
  const badWindow = estimateClockDriftTheilSen(obs, 1);
  assert.equal(badWindow.ok, false);
  assert.equal((badWindow as { code: string }).code, "INVALID_WINDOW");
  assert.equal(estimateClockDriftTheilSen(obs, CLOCK_ESTIMATION_LIMITS.maxSamples + 1).ok, false);
});

test("CE4: BPM smoothing converges monotonically through a 120 -> 60 cut in one window", () => {
  const pairs = [
    ...Array.from({ length: 10 }, (_, k) => ({ hostMs: k * 100, bpm: 120 })),
    ...Array.from({ length: 10 }, (_, k) => ({ hostMs: (k + 10) * 100, bpm: 60 })),
  ];
  const r = smoothBpmObservations(pairs, { convergenceWindowMs: 1000 });
  assert.equal(r.ok, true);
  const s = r as BpmSmoothingEstimate;
  assert.equal(s.samples, 20);
  assert.equal(s.convergenceWindowMs, 1000);
  assert.equal(s.windowStart, 0);
  assert.equal(s.windowEnd, 1900);
  assert.ok(close(s.smoothedBpm, 63, 1e-10), `after one window: ${s.smoothedBpm}`); // 60 + 60*0.05
  assert.ok(s.smoothedBpm >= 60 && s.smoothedBpm <= 120);

  // Replay the first half + cut progressively: never below 60 or above 120, monotone.
  let last = 120;
  for (let end = 11; end <= pairs.length; end++) {
    const partial = smoothBpmObservations(pairs.slice(0, end), { convergenceWindowMs: 1000 }) as BpmSmoothingEstimate;
    assert.equal(partial.ok, true);
    assert.ok(partial.smoothedBpm >= 60 && partial.smoothedBpm <= 120, `bounds at ${end}`);
    assert.ok(partial.smoothedBpm <= last + 1e-12, `monotone fall at ${end}: ${partial.smoothedBpm} vs ${last}`);
    last = partial.smoothedBpm;
  }
  // Single observation initialises directly.
  const one = smoothBpmObservations([{ hostMs: 5, bpm: 87.5 }], { convergenceWindowMs: 500 }) as BpmSmoothingEstimate;
  assert.equal(one.smoothedBpm, 87.5);
  assert.equal(one.samples, 1);
});

test("CE5: BPM smoothing trailing window, deterministic replay and refusals", () => {
  const pairs = [
    { hostMs: 0, bpm: 120 },
    { hostMs: 100, bpm: 120 },
    { hostMs: 200, bpm: 60 },
    { hostMs: 300, bpm: 60 },
  ];
  const all = smoothBpmObservations(pairs, { convergenceWindowMs: 1000 }) as BpmSmoothingEstimate;
  const tail = smoothBpmObservations(pairs, { convergenceWindowMs: 1000, maxSamples: 2 }) as BpmSmoothingEstimate;
  assert.equal(tail.samples, 2);
  assert.equal(tail.windowStart, 200);
  assert.equal(tail.windowEnd, 300);
  assert.ok(tail.smoothedBpm >= 60 && tail.smoothedBpm <= 120);
  assert.equal(tail.smoothedBpm, 60); // replayed starting at first selected pair (60)
  assert.deepEqual(smoothBpmObservations(pairs, { convergenceWindowMs: 1000 }), all);

  const code = (r: { ok: boolean; code?: string }): string | undefined => r.code;
  assert.equal(code(smoothBpmObservations([], { convergenceWindowMs: 1000 })), "INSUFFICIENT_SAMPLES");
  assert.equal(code(smoothBpmObservations([{ hostMs: 0, bpm: Number.NaN }], { convergenceWindowMs: 1000 })), "NON_FINITE");
  assert.equal(code(smoothBpmObservations([{ hostMs: 0, bpm: 120 }, { hostMs: Number.POSITIVE_INFINITY, bpm: 120 }], { convergenceWindowMs: 1000 })), "NON_FINITE");
  assert.equal(code(smoothBpmObservations([{ hostMs: 0, bpm: 0 }], { convergenceWindowMs: 1000 })), "NON_POSITIVE_BPM");
  assert.equal(code(smoothBpmObservations([{ hostMs: 0, bpm: -10 }], { convergenceWindowMs: 1000 })), "NON_POSITIVE_BPM");
  assert.equal(code(smoothBpmObservations([{ hostMs: 10, bpm: 120 }, { hostMs: 10, bpm: 120 }], { convergenceWindowMs: 1000 })), "NON_MONOTONIC");
  assert.equal(code(smoothBpmObservations([{ hostMs: 20, bpm: 120 }, { hostMs: 10, bpm: 120 }], { convergenceWindowMs: 1000 })), "NON_MONOTONIC");
  assert.equal(code(smoothBpmObservations(pairs, { convergenceWindowMs: 0 })), "INVALID_WINDOW");
  assert.equal(code(smoothBpmObservations(pairs, { convergenceWindowMs: -1 })), "INVALID_WINDOW");
  assert.equal(code(smoothBpmObservations(pairs, { convergenceWindowMs: Number.NaN })), "INVALID_WINDOW");
  assert.equal(code(smoothBpmObservations(pairs, { convergenceWindowMs: 1000, maxSamples: 0 })), "INVALID_WINDOW");
  assert.equal(code(smoothBpmObservations(pairs, { convergenceWindowMs: 1000, maxSamples: CLOCK_ESTIMATION_LIMITS.maxSamples + 1 })), "INVALID_WINDOW");
});
