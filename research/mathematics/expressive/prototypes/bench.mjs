// SIMON-EXPRESSIVE-MATHS-001 — measured host-side generation costs and resource bounds.
// Run: node research/mathematics/expressive/prototypes/bench.mjs
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

import { buildAfterimageBundle } from "./bundle.mjs";
import { driftPhaseControl, gestureControl, memoryControl } from "./mechanisms.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const artifacts = path.join(here, "..", "artifacts");
const now = () => performance.now();

function measure(name, iterations, make, describe) {
  // One warm-up call removes first-call module/JIT cost from the reported mean.
  const first = make();
  const jsonBytes = Buffer.byteLength(JSON.stringify(first));
  const times = [];
  for (let i = 0; i < iterations; i++) {
    const t0 = now();
    make();
    times.push(now() - t0);
  }
  times.sort((a, b) => a - b);
  const meanMs = times.reduce((a, b) => a + b, 0) / times.length;
  const result = describe(first);
  return {
    name,
    iterations,
    meanMs: Math.round(meanMs * 1000) / 1000,
    medianMs: Math.round(times[Math.floor(times.length / 2)] * 1000) / 1000,
    minMs: Math.round(times[0] * 1000) / 1000,
    maxMs: Math.round(times[times.length - 1] * 1000) / 1000,
    resultJsonBytes: jsonBytes,
    ...result,
    pointsPerSecond: Math.round(result.totalPoints / (meanMs / 1000)),
  };
}

const report = {
  schema: "simon.expressive.bench.v1",
  runtime: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpu: os.cpus()[0]?.model ?? "unknown",
    hostNote: "Node host measurement only; no browser, GPU, Raspberry Pi, or live real-time guarantee.",
  },
  resourceBounds: {
    maxSteps: 4095,
    maxPointsPerSignal: 4096,
    maxEventsPerMechanism: 64,
    memory: "Each dense artifact stores O(steps) frozen JSON points. Sparse trace-level closed form uses O(events) per queried state for memory; drift AR(1) is O(1) state per sample, O(steps) only to materialize the artifact.",
    refusal: "All out-of-range parameters, non-finite values, non-contractive memory and out-of-bound control samples refuse before returning a record.",
  },
  cases: [],
};

const cases = [
  measure(
    "gesture/study-800",
    60,
    () => gestureControl({
      omega0: 6.4, gamma: 1.15, dt: 1 / 120, steps: 800, velocityScale: 8,
      events: [{ step: 50, dv: 5.8 }, { step: 150, dv: -2.2 }, { step: 275, dv: 4.5 }, { step: 350, interrupt: true }],
    }),
    (r) => ({ totalPoints: r.x.control.length * 2, channels: 2, metricPeakX: r.metrics.peakAbsX }),
  ),
  measure(
    "memory/study-960",
    60,
    () => memoryControl({
      decay: 0.985, angle: 0.028, scale: 0.995, dt: 1 / 120, steps: 960,
      events: [{ step: 120, x: 0.32, y: 0.1 }, { step: 480, x: 0.28, y: 0.12 }, { step: 840, x: 0.36, y: 0.08 }],
    }),
    (r) => ({ totalPoints: r.x.control.length * 3, channels: 3, spectralRadius: r.spectralRadius, erodedSamples: r.metrics.erodedSamples }),
  ),
  measure(
    "drift-phase/study-960",
    60,
    () => driftPhaseControl({ seed: 991, persistence: 0.95, innovation: 0.025, bound: 0.4, dt: 1 / 120, steps: 960 }),
    (r) => ({ totalPoints: r.drift.control.length * 3, channels: 3, rms: r.metrics.rms }),
  ),
  measure(
    "gesture/max-4095",
    12,
    () => gestureControl({ velocityScale: 32, steps: 4095, events: [{ step: 1, dv: 2 }] }),
    (r) => ({ totalPoints: r.x.control.length * 2, channels: 2 }),
  ),
  measure(
    "memory/max-4095",
    12,
    () => memoryControl({ x0: 0.2, y0: 0.1, decay: 0.9, steps: 4095 }),
    (r) => ({ totalPoints: r.x.control.length * 3, channels: 3 }),
  ),
  measure(
    "drift-phase/max-4095",
    12,
    () => driftPhaseControl({ steps: 4095, bound: 0.5 }),
    (r) => ({ totalPoints: r.drift.control.length * 3, channels: 3 }),
  ),
  measure(
    "shared-bundle-480",
    30,
    () => buildAfterimageBundle(),
    (r) => ({ totalPoints: r.cost.totalControlPoints, channels: r.cost.leafChannels, jsonBytes: r.cost.jsonBytes }),
  ),
];
report.cases = cases;
fs.mkdirSync(artifacts, { recursive: true });
fs.writeFileSync(path.join(artifacts, "bench.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
for (const c of cases) console.log(`${c.name}: mean ${c.meanMs} ms, ${c.pointsPerSecond} points/s, ${c.resultJsonBytes} JSON B`);
