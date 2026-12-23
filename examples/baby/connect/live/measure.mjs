/**
 * SIMON-CONNECT-LIVE-001 — measured evidence harness (virtual/fixture paths).
 * Measures loopback latency/jitter, shared-clock scheduling lateness, OSC
 * loopback round-trip, resource deltas, and failure/recovery counters.
 *
 * Run after `npm run build`:
 *   node examples/baby/connect/live/measure.mjs
 */

import { promises as fs } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { makeRat } from "../../../../dist/src/core/rational.js";
import { SharedClock, estimateClockDrift } from "../../../../dist/src/baby/connect/live/clock.js";
import {
  LiveMidiSession,
  VirtualMidiEndpoint,
  VirtualMidiTransport,
  encodeMidi1,
  MpeVoiceAllocator,
} from "../../../../dist/src/baby/connect/live/midi.js";
import { OscEndpoint, oscMessage, encodeOscMessage } from "../../../../dist/src/baby/connect/live/osc.js";
import { UdpOscHost } from "../../../../dist/src/live-host/osc-node.js";
import { runLiveVerticalSlice, driveVirtualControllerDemo } from "../../../../dist/src/baby/connect/live/vertical-slice.js";

const here = dirname(fileURLToPath(import.meta.url));
const pct = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))];
};
const stats = (arr) => ({
  samples: arr.length,
  mean: arr.reduce((a, b) => a + b, 0) / arr.length,
  p50: pct(arr, 0.5),
  p95: pct(arr, 0.95),
  p99: pct(arr, 0.99),
  max: Math.max(...arr),
  min: Math.min(...arr),
});

// 1. Virtual MIDI loopback latency (in-process, clearly virtual).
const { controller, instrument } = VirtualMidiEndpoint.createPair("measure", { allowSysex: true });
const transport = new VirtualMidiTransport([controller, instrument]);
const inPort = await transport.open(instrument.info.id);
const outPort = await transport.open(controller.info.id);
const rxSession = new LiveMidiSession(inPort, { authorization: { sysex: true } });
const loopLatencies = [];
const N = 1000;
for (let i = 0; i < N; i++) {
  const t0 = performance.now();
  await outPort.send(encodeMidi1({ kind: "noteOn", channel: 0, note: 60 + (i % 12), velocity: 100 }));
  rxSession.drain(16);
  loopLatencies.push(performance.now() - t0);
}
const midiStats = rxSession.stats;

// 2. Shared-clock scheduling lateness (simulated 1 ms poll grid over 8 s at 120 bpm).
const tb = { tempoBpm: makeRat(120, 1), meter: { num: 4, den: 4, beatUnit: "quarter" }, ppq: 960, sampleRate: 48000, fps: 24 };
const clock = new SharedClock(tb, { lateToleranceMs: 50 });
clock.start(0);
for (let i = 0; i < 64; i++) clock.schedule({ id: `e${i}`, atBeat: makeRat(i, 8), priority: 0, payload: i });
const lateness = [];
for (let ms = 0; ms <= 8000; ms += 1) {
  const poll = clock.pollDue(ms, "fire");
  for (const d of poll.due) lateness.push(d.latenessMs);
}

// 3. Drift estimator accuracy on synthetic 1000 ppm clock.
const driftObs = Array.from({ length: 64 }, (_, i) => ({ hostMs: i * 100, domainValue: i * 100 * 1.001, domainUnitsPerSecond: 1000 }));
const drift = estimateClockDrift(driftObs);

// 4. OSC loopback round-trip over real localhost UDP using discovery reply.
const oscA = new UdpOscHost({ bindHost: "127.0.0.1", bindPort: 0, policy: { allowedEndpoints: [] } });
const addrA = await oscA.start();
await oscA.close();
const peerB = new UdpOscHost({ bindHost: "127.0.0.1", bindPort: 0, policy: { allowedEndpoints: [] } });
const addrB = await peerB.start();
await peerB.close();
const hostA = new UdpOscHost({ bindHost: "127.0.0.1", bindPort: addrA.port, policy: { allowedEndpoints: [`127.0.0.1:${addrB.port}`] } });
await hostA.start();
const hostB = new UdpOscHost({
  bindHost: "127.0.0.1",
  bindPort: addrB.port,
  policy: { allowedEndpoints: [`127.0.0.1:${addrA.port}`] },
  discoveryReply: () => oscMessage("/simon/info", [{ type: "s", value: "SIMON Connect virtual slice" }]),
});
await hostB.start();
const oscRtt = [];
for (let i = 0; i < 100; i++) {
  const t0 = performance.now();
  await hostA.send(oscMessage("/simon/discover"), `127.0.0.1:${addrB.port}`);
  let got = [];
  for (let spin = 0; spin < 50000 && got.length === 0; spin++) {
    got = hostA.endpoint.drain();
    if (got.length === 0) await new Promise((r) => setImmediate(r));
  }
  if (got.length > 0) oscRtt.push(performance.now() - t0);
}
await hostA.close();
await hostB.close();

// 5. Vertical slice timing + resource delta.
const memBefore = process.memoryUsage();
const sliceStart = performance.now();
const slice = await runLiveVerticalSlice({ renderAudio: true, drive: driveVirtualControllerDemo });
const sliceMs = performance.now() - sliceStart;
const memAfter = process.memoryUsage();

// 6. Failure/recovery counters.
const mpe = new MpeVoiceAllocator({ id: "lower", masterChannel: 0, memberChannels: [1, 2] });
mpe.noteOn(1, 60, 100);
mpe.noteOn(2, 64, 100);
const panic = mpe.releaseAll("disconnect");
const malformedOsc = new OscEndpoint(async () => ({ ok: true }), { allowedEndpoints: ["127.0.0.1"] });
malformedOsc.receive("127.0.0.1:1", Uint8Array.from([1, 2, 3]), 0);
const disallowedOsc = malformedOsc.receive("10.0.0.9:1", encodeOscMessage(oscMessage("/x")), 0);
const over = VirtualMidiEndpoint.createPair("overflow", { allowSysex: false });
const overTransport = new VirtualMidiTransport([over.controller, over.instrument]);
const overRx = new LiveMidiSession(await overTransport.open(over.instrument.info.id), { authorization: { sysex: false }, maxQueue: 4 });
const overTx = await overTransport.open(over.controller.info.id);
for (let i = 0; i < 12; i++) await overTx.send(encodeMidi1({ kind: "noteOn", channel: 0, note: i, velocity: 1 }));
const overflowTriggered = overRx.stats.overflow > 0;

const report = {
  schema: "simon.connect.live.measurements.v1",
  generatedAt: new Date().toISOString(),
  environment: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    hardware: "none — all measurements are virtual/fixture or localhost UDP",
  },
  virtualMidiLoopback: { unit: "ms", stats: stats(loopLatencies), messages: N, session: midiStats },
  sharedClockScheduling: { unit: "ms lateness on 1ms simulated poll grid", stats: stats(lateness),eventsPolled: lateness.length },
  driftEstimator: drift,
  oscUdpLoopback: { unit: "ms round-trip", stats: stats(oscRtt), samples: oscRtt.length, role: "real localhost UDP sockets between host adapters" },
  verticalSlice: {
    durationMs: sliceMs,
    ok: slice.ok,
    soundEvents: slice.sound.score.events.length,
    midiBytes: slice.sound.midiBytes,
    midiSha256: slice.sound.midiSha256,
    wavBytes: slice.sound.wavBytes,
    wavSha256: slice.sound.wavSha256,
    peak: slice.sound.peak,
    rms: slice.sound.rms,
    graphicsTension: slice.graphics.tension,
    svgSha256: slice.graphics.svgSha256,
    lightingDmxBytes: slice.lighting.dmxBytes,
  },
  resources: {
    heapUsedBeforeBytes: memBefore.heapUsed,
    heapUsedAfterBytes: memAfter.heapUsed,
    heapDeltaBytes: memAfter.heapUsed - memBefore.heapUsed,
    note: "single process heap snapshot around the slice; approximate and not an allocation profile",
  },
  failureRecovery: {
    mpePanicReleased: panic.released,
    mpeActiveAfterPanic: mpe.activeVoices().length,
    malformedOscRefused: !malformedOsc.receive("127.0.0.1:1", Uint8Array.from([1, 2, 3]), 1).ok,
    disallowedOscRefused: !disallowedOsc.ok,
    midiQueueOverflowObserved: overflowTriggered,
    midiQueueOverflowCount: overRx.stats.overflow,
  },
};
await fs.mkdir(join(here, "evidence"), { recursive: true });
await fs.writeFile(join(here, "evidence", "measurements.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
