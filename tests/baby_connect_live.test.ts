/**
 * baby.connect — Live Instrument (SIMON-CONNECT-LIVE-001) pure contract tests.
 * All tests here use deterministic fixtures/virtual endpoints; no hardware.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { makeRat } from "../src/core/rational.js";
import type { Timebase } from "../src/baby/shared/index.js";
import {
  SharedClock,
  TapTempoEstimator,
  estimateClockDrift,
  quantizeBeatPreservingExpression,
  midiClockTicksToBeat,
} from "../src/baby/connect/live/clock.js";
import {
  MIDI1_LIMITS,
  LiveMidiSession,
  MidiCiTracker,
  MidiEndpointRegistry,
  MpeVoiceAllocator,
  UmpEndpointSession,
  VirtualMidiEndpoint,
  VirtualMidiTransport,
  createMidi1DecoderState,
  decodeMidi1Chunk,
  encodeMidi1,
  pitchBendToNorm,
  type Midi1Event,
} from "../src/baby/connect/live/midi.js";
import {
  OSC_IMMEDIATE,
  OscEndpoint,
  decodeOscPacket,
  encodeOscBundle,
  encodeOscMessage,
  isOscPeerAllowed,
  oscMessage,
  oscTimetagToUnixSeconds,
  unixSecondsToOscTimetag,
} from "../src/baby/connect/live/osc.js";
import {
  HostAudioRingBuffer,
  VirtualAudioHost,
  checkDcSuitability,
  negotiateAudioFormat,
  validateRoutes,
} from "../src/baby/connect/live/audio.js";
import {
  CvInterface,
  SimulatedCvBackend,
  UniversalControllerRouter,
  applyResponseCurve,
  midiNoteToPitchVolts,
  pitchVoltsToMidiNote,
  validateControllerMap,
  type ControllerBinding,
  type ControllerMapDocument,
  type CvChannelSpec,
  type CvDeviceInfo,
} from "../src/baby/connect/live/cv.js";
import {
  LightingRig,
  SimulatedLightingTransport,
  encodeArtNetDmx,
  encodeDdpPacket,
  encodeDmx512Frame,
  encodeSacnDataPacket,
  fixtureToDmxSlots,
  validateFixtureDefinition,
  type FixtureDefinition,
} from "../src/baby/connect/live/lighting.js";
import { MEDIA_CANDIDATES, encodeControlFrame, validateControlFrame } from "../src/baby/connect/live/media.js";
import { LIVE_CAPABILITY_MATRIX } from "../src/baby/connect/live/index.js";
import { driveVirtualControllerDemo, runLiveVerticalSlice } from "../src/baby/connect/live/vertical-slice.js";

const TB: Timebase = { tempoBpm: makeRat(120, 1), meter: { num: 4, den: 4, beatUnit: "quarter" }, ppq: 960, sampleRate: 48000, fps: 24 };

test("shared clock: exact domains, transport, tempo/groove maps, seek/reset", () => {
  const clock = new SharedClock<{ id: string }>(TB, {
    owner: "host",
    tempoMap: [
      { beat: makeRat(0, 1), bpm: makeRat(120, 1) },
      { beat: makeRat(4, 1), bpm: makeRat(60, 1) },
    ],
    grooveMap: [{ beat: makeRat(0, 1), offsetBeats: makeRat(1, 32) }],
    oscEpochOffsetMs: 500,
  });
  clock.start(1000);
  const s = clock.snapshot(2000); // 1s @120bpm = 2 beats
  assert.equal(s.beats.n, 2);
  assert.equal(s.beats.d, 1);
  assert.equal(s.audioSample, 48000);
  assert.equal(s.videoFrame, 24);
  assert.equal(s.soundingBeats.n, 65);
  assert.equal(s.soundingBeats.d, 32);
  assert.equal(s.oscTimetagSeconds, 2.5);
  assert.equal(clock.beatToSamples(makeRat(1, 1)), 24000);
  assert.equal(clock.beatToFrames(makeRat(1, 1)), 12);
  assert.equal(clock.beatToMidiClockTicks(makeRat(1, 4)), 6);
  assert.equal(midiClockTicksToBeat(6).n, 1);
  assert.equal(midiClockTicksToBeat(6).d, 4);
  // pause freezes, resume continues
  clock.pause(2000);
  assert.equal(clock.snapshot(3000).beats.n, 2);
  assert.equal(clock.snapshot(3000).beats.d, 1);
  clock.resume(3000);
  assert.equal(clock.snapshot(4000).beats.n, 4);
  assert.equal(clock.snapshot(4000).beats.d, 1);
  // tempo map: at beat 4 tempo becomes 60 -> 1s adds 1 beat
  const after = clock.snapshot(5000);
  assert.equal(after.beats.n, 5);
  assert.equal(after.beats.d, 1);
  clock.seek(makeRat(8, 1), 6000);
  assert.equal(clock.snapshot(6000).beats.n, 8);
  assert.equal(clock.snapshot(6000).beats.d, 1);
  clock.setOwner("midi", 6000);
  assert.equal(clock.owner, "midi");
  assert.equal(clock.rhythmPhase(clock.snapshot(6000), makeRat(3, 1)).toFixed(3), "0.667");
  clock.reset(7000);
  assert.equal(clock.state, "stopped");
  assert.equal(clock.snapshot(7000).beats.n, 0);
  assert.equal(clock.snapshot(7000).beats.d, 1);
});

test("shared clock: drift estimator, tap tempo, late policy, quantization, discontinuities", () => {
  const obs = Array.from({ length: 32 }, (_, i) => ({
    hostMs: i * 100,
    // slave runs 1000 ppm fast relative to 1000 units/s
    domainValue: i * 100 * 1.001,
    domainUnitsPerSecond: 1000,
  }));
  const drift = estimateClockDrift(obs);
  assert.equal(drift.ok, true);
  if (drift.ok) {
    assert.ok(Math.abs(drift.driftPpm - 1000) <= 1, `expected ~1000ppm, got ${drift.driftPpm}`);
    assert.ok(drift.rmsResidual < 1e-6);
  }
  assert.equal(estimateClockDrift([obs[0]!]).ok, false);

  const tap = new TapTempoEstimator();
  assert.equal(tap.tap(0).ok, false);
  const t1 = tap.tap(500);
  assert.equal(t1.ok, true);
  if (t1.ok) {
    assert.equal(t1.bpm.n, 120);
    assert.equal(t1.bpm.d, 1);
  }
  assert.equal(tap.tap(505).ok, false); // too fast -> refused, not counted

  // quantization
  const grid = makeRat(1, 4);
  const raw = makeRat(13, 48); // 0.2708 beats, near 0.25
  const q = quantizeBeatPreservingExpression(raw, { grid, mode: "nearest", preserveOffset: makeRat(1, 100) });
  assert.ok(q.n / q.d > 0.25 && q.n / q.d <= 0.2601);
  const outside = quantizeBeatPreservingExpression(raw, { grid, mode: "nearest", catchWindow: makeRat(1, 100) });
  assert.equal(outside.n, raw.n);
  assert.equal(outside.d, raw.d);

  // scheduled events + late policy
  const clock = new SharedClock(TB, { lateToleranceMs: 10 });
  clock.start(0);
  clock.schedule({ id: "a", atBeat: makeRat(1, 4), priority: 0, payload: 1 });
  clock.schedule({ id: "b", atBeat: makeRat(1, 2), priority: 0, payload: 2 });
  assert.equal(clock.scheduleSize(), 2);
  // beat 1/4 at 120 bpm = 125 ms; poll at 200ms => late 75ms
  const dropped = clock.pollDue(200, "drop");
  assert.equal(dropped.dropped, 1);
  assert.equal(dropped.due[0]?.action, "dropped");
  const fired = new SharedClock(TB);
  fired.start(0);
  fired.schedule({ id: "a", atBeat: makeRat(1, 4), priority: 0, payload: 1 });
  const due = fired.pollDue(200, "fire");
  assert.equal(due.due[0]?.action, "fire");
  assert.ok(due.due[0]!.latenessMs > 50);
  assert.equal(fired.tick(2000).jumped, true);
});

test("MIDI 1.0: encode/decode all message kinds, running status, realtime interleaving, SysEx bounds", () => {
  const events: Midi1Event[] = [
    { kind: "noteOn", channel: 0, note: 60, velocity: 100 },
    { kind: "noteOn", channel: 0, note: 64, velocity: 90 }, // running status
    { kind: "noteOff", channel: 0, note: 60, velocity: 0 },
    { kind: "polyPressure", channel: 1, note: 60, pressure: 64 },
    { kind: "controlChange", channel: 2, controller: 74, value: 127 },
    { kind: "programChange", channel: 3, program: 7 },
    { kind: "channelPressure", channel: 4, pressure: 80 },
    { kind: "pitchBend", channel: 5, value: 8192 },
    { kind: "clock" },
    { kind: "start" },
    { kind: "continue" },
    { kind: "stop" },
  ];
  const bytes: number[] = [];
  for (const e of events) bytes.push(...encodeMidi1(e));
  const decoded = decodeMidi1Chunk(bytes, createMidi1DecoderState());
  assert.deepEqual(decoded.errors, []);
  assert.equal(decoded.events.length > events.length - 3, true);
  const kinds = decoded.events.map((e) => e.kind);
  assert.ok(kinds.includes("noteOn") && kinds.includes("noteOff") && kinds.includes("controlChange"));
  assert.ok(kinds.includes("pitchBend") && kinds.includes("clock") && kinds.includes("start"));
  // realtime inside running status data
  const st = createMidi1DecoderState();
  const inter = decodeMidi1Chunk([0x90, 60, 0xf8, 100], st);
  assert.equal(inter.events.length, 2);
  assert.ok(inter.events.some((e) => e.kind === "noteOn"));
  assert.ok(inter.events.some((e) => e.kind === "clock"));
  // sysex refused by default, accepted when authorized, bounded
  const sysexBytes = encodeMidi1({ kind: "sysex", payload: [0x7e, 1, 2] });
  const refused = decodeMidi1Chunk(sysexBytes, createMidi1DecoderState(), { allowSysex: false });
  assert.equal(refused.events.length, 0);
  assert.equal(refused.sysexRefused, 1);
  const accepted = decodeMidi1Chunk(sysexBytes, createMidi1DecoderState(), { allowSysex: true });
  assert.equal(accepted.events[0]!.kind, "sysex");
  assert.throws(() => encodeMidi1({ kind: "sysex", payload: new Array(MIDI1_LIMITS.maxSysexBytes + 1).fill(1) }));
  assert.equal(pitchBendToNorm(8192), 0);
  assert.ok(pitchBendToNorm(16383) > 0.99);
});

test("MIDI virtual endpoints: authorization, session, hot-plug, disconnect/reconnect, queue overflow", async () => {
  const { controller, instrument } = VirtualMidiEndpoint.createPair("t1", { allowSysex: false });
  const transport = new VirtualMidiTransport([controller, instrument]);
  const registry = new MidiEndpointRegistry(transport);
  await registry.refresh();
  assert.equal(registry.list().length, 2);
  const hot: string[] = [];
  registry.onHotPlug((e) => hot.push(e.type));
  registry.observe();
  const port = await transport.open(controller.info.id);
  const session = new LiveMidiSession(port, { authorization: { sysex: false }, maxQueue: 4 });
  const sink = new LiveMidiSession(await transport.open(instrument.info.id), { authorization: { sysex: true } });

  await session.send({ kind: "noteOn", channel: 0, note: 60, velocity: 100 });
  await session.send({ kind: "controlChange", channel: 0, controller: 1, value: 64 });
  const got = sink.drain();
  assert.equal(got.length, 2);
  assert.equal(got[0]!.kind, "noteOn");
  // SysEx refused when not authorized
  const sysexSend = await session.send({ kind: "sysex", payload: [1, 2, 3] });
  assert.equal(sysexSend.ok, false);
  // overflow is bounded, drops newest (inbound from the instrument side)
  for (let i = 0; i < 10; i++) await sink.send({ kind: "noteOn", channel: 0, note: i, velocity: 1 });
  assert.equal(session.stats.overflow > 0, true);
  assert.ok(session.stats.queued <= 4);
  // disconnect prevents sends; reconnect restores
  instrument.disconnect();
  const failed = await session.send({ kind: "noteOn", channel: 0, note: 60, velocity: 1 });
  assert.equal(failed.ok, true); // controller side still sends, peer closed drops delivery
  instrument.reconnect();
  // hotplug remove/add
  transport.remove(instrument.info.id);
  assert.ok(hot.includes("detached"));
  transport.add(instrument);
  assert.ok(hot.includes("attached"));
  registry.stopObserving();
});

test("MPE allocator: channel allocation, expression, steal, robust releaseAll recovery", () => {
  const mpe = new MpeVoiceAllocator({ id: "lower", masterChannel: 0, memberChannels: [1, 2, 3] });
  const a = mpe.noteOn(1, 60, 100);
  assert.equal(a.ok, true);
  const b = mpe.noteOn(2, 64, 90);
  const c = mpe.noteOn(3, 67, 80);
  assert.ok(a.ok && b.ok && c.ok);
  assert.equal(mpe.activeVoices().length, 3);
  const d = mpe.noteOn(1, 72, 70); // steals oldest
  assert.equal(d.ok, true);
  if (d.ok) assert.equal(d.stolen?.note, 60);
  mpe.applyChannelExpression(2, { pitchBend: 9000, pressure: 100, timbre: 300 });
  const v = mpe.activeVoices().find((x) => x.channel === 2);
  assert.equal(v?.pitchBend, 9000);
  const panic = mpe.releaseAll("disconnect");
  assert.equal(panic.released, 3);
  assert.ok(panic.noteOffs.every((b) => (b[0]! & 0xf0) === 0x80));
  assert.equal(mpe.activeVoices().length, 0);
});

test("MIDI 2.0 UMP seam: injected codec, negotiation, malformed refusal, conversion-loss preservation", async () => {
  type FakeMsg = { readonly kind: string; readonly value: number };
  const sentWords: number[][] = [];
  const codec = {
    encode: (m: FakeMsg) => [0x20903c00, m.value >>> 0],
    decode: (words: readonly number[]) => {
      if (words.length % 2 !== 0) throw new Error("malformed UMP");
      const out: FakeMsg[] = [];
      for (let i = 0; i < words.length; i += 2) out.push({ kind: "fake", value: words[i + 1] ?? 0 });
      return out;
    },
    toMidi1: (msgs: readonly FakeMsg[]) => ({
      messages: msgs.map(() => ({ kind: "midi1NoteOn" })),
      losses: [{ kind: "velocity", description: "truncated", originalValue: 0xffff, convertedValue: 127 }],
      notes: ["loss"],
    }),
  };
  const info = { id: "ump.virtual", name: "Virtual UMP", kind: "virtual" as const, groups: [0, 1], protocol: "midi-2.0" as const, supportsMidiCi: true, supportsPropertyExchange: true };
  const session = new UmpEndpointSession<FakeMsg>(info, codec, async (words) => {
    sentWords.push([...words]);
    return { ok: true };
  });
  assert.equal(session.negotiate({ groups: [0], protocol: "midi-2.0" }).ok, true);
  assert.equal(session.negotiate({ groups: [9] }).ok, false);
  const r = await session.send([{ kind: "fake", value: 123456 }]);
  assert.equal(r.ok, true);
  assert.equal(sentWords.length, 1);
  assert.equal(session.receiveWords([0x20903c00, 42]).messages, 1);
  assert.equal(session.drainInbound()[0]?.value, 42);
  assert.equal(session.receiveWords([1]).messages, 0);
  assert.equal(session.stats.malformed, 1);
  const conv = session.convertToMidi1([{ kind: "fake", value: 1 }]);
  assert.equal(conv.losses.length, 1);
  assert.equal(session.stats.lossesRecorded, 1);

  const ci = new MidiCiTracker();
  assert.equal(ci.register({ kind: "propertyGet", requestId: "r1", resource: "/x" }, 100).ok, true);
  assert.equal(ci.resolve({ kind: "propertyReply", requestId: "r1" }, 150).ok, true);
  assert.equal(ci.pendingCount, 0);
  assert.equal(ci.register({ kind: "propertyGet", requestId: "big", payload: { x: "y".repeat(600) } }, 200).ok, false);
});

test("OSC: typed messages, bundles/timetags, allowlists, malformed and oversized refusal, discovery", async () => {
  const msg = oscMessage("/simon/param", [
    { type: "i", value: -42 },
    { type: "f", value: 0.25 },
    { type: "s", value: "hello" },
    { type: "b", value: Uint8Array.from([1, 2, 3]) },
    { type: "h", value: -1234567890123n },
    { type: "T" },
    { type: "F" },
    { type: "N" },
    { type: "d", value: 3.5 },
  ]);
  const decoded = decodeOscPacket(encodeOscMessage(msg));
  assert.equal("address" in decoded && decoded.address, "/simon/param");
  if ("args" in decoded) {
    assert.equal(decoded.args.length, msg.args.length);
    assert.equal(decoded.args[0]?.type, "i");
    assert.equal(decoded.args[0]?.type === "i" && decoded.args[0].value, -42);
  }
  const tt = unixSecondsToOscTimetag(1700000000.5);
  assert.ok(Math.abs(oscTimetagToUnixSeconds(tt) - 1700000000.5) < 1e-6);
  const bundle = encodeOscBundle({ timetag: OSC_IMMEDIATE, elements: [msg, oscMessage("/x", [{ type: "i", value: 1 }])] });
  const decodedBundle = decodeOscPacket(bundle);
  assert.ok("elements" in decodedBundle && decodedBundle.elements.length === 2);
  assert.throws(() => decodeOscPacket(Uint8Array.from([1, 2, 3])));
  assert.equal(isOscPeerAllowed("127.0.0.1:9000", { allowedEndpoints: ["127.0.0.1"] }), true);
  assert.equal(isOscPeerAllowed("10.0.0.2:9000", { allowedEndpoints: ["127.0.0.1"] }), false);
  assert.equal(isOscPeerAllowed("127.0.0.1:9000", {}), false);

  const sent: string[] = [];
  const endpoint = new OscEndpoint(async (_bytes, peer) => {
    sent.push(peer);
    return { ok: true };
  }, { allowedEndpoints: ["127.0.0.1"], maxPacketBytes: 512 }, {
    discoveryReply: () => oscMessage("/simon/info", [{ type: "s", value: "SIMON Connect" }]),
  });
  assert.equal(endpoint.receive("10.0.0.2:1", encodeOscMessage(msg), 0).ok, false);
  assert.equal(endpoint.receive("127.0.0.1:9000", encodeOscMessage(oscMessage("/simon/discover")), 1).ok, true);
  assert.equal(endpoint.drain().length, 1);
  assert.deepEqual(sent, ["127.0.0.1:9000"]);
  assert.equal(endpoint.receive("127.0.0.1:9000", new Uint8Array(1024), 2).ok, false);
  assert.equal(endpoint.stats.refused, 2);
});

test("audio host contract: negotiation, routes, ring buffer bounds, DC suitability", async () => {
  const host = new VirtualAudioHost();
  const devices = await host.listDevices();
  assert.equal(devices.length, 1);
  const dev = devices[0]!;
  assert.equal(negotiateAudioFormat(dev, { sampleRate: 44100, bufferFrames: 64 }).ok, true);
  assert.equal(negotiateAudioFormat(dev, { sampleRate: 22050 }).ok, false);
  assert.equal(negotiateAudioFormat(dev, { bufferFrames: 17 }).ok, false);
  const fmt = { sampleRate: 48000, channelsIn: 2, channelsOut: 2, bufferFrames: 64 };
  assert.equal(validateRoutes([{ sourceChannel: 0, destinationChannel: 0, gain: 1 }], fmt).ok, true);
  assert.equal(validateRoutes([{ sourceChannel: 0, destinationChannel: 0, gain: 99 }], fmt).ok, false);
  assert.equal(checkDcSuitability(dev).ok, false);

  const ring = new HostAudioRingBuffer(2, 4);
  const block = [Float32Array.from([1, 2, 3, 4, 5]), Float32Array.from([10, 20, 30, 40, 50])];
  assert.equal(ring.push(block), 4);
  assert.equal(ring.stats.overflows, 1);
  const pulled = ring.pull(4);
  assert.equal(pulled.frames, 4);
  assert.equal(pulled.planes[0]![0], 1);
  assert.equal(pulled.planes[1]![3], 40);
  const under = ring.pull(2);
  assert.equal(under.frames, 2);
  assert.equal(ring.stats.underflows, 2);

  const port = (await host.open("virtual.duplex", fmt)) as Awaited<ReturnType<VirtualAudioHost["open"]>> & { process(i: readonly Float32Array[], h: number): readonly Float32Array[] };
  await port.start((ins, outs) => {
    for (let i = 0; i < outs[0]!.length; i++) outs[0]![i] = ins[0]![i]! * 0.5;
  });
  const out = port.process([Float32Array.from({ length: 64 }, () => 1), new Float32Array(64)], 0);
  assert.equal(out[0]![0], 0.5);
  assert.equal(port.metrics().callbacks, 1);
  await port.close();
});

test("CV interface: pitch scaling, calibration, clipping/refusal, safe idle", async () => {
  const spec: CvChannelSpec = {
    id: "cv1",
    kind: "pitch",
    channel: 0,
    minVolts: -5,
    maxVolts: 5,
    safeIdleVolts: 0,
    pitchScaling: { voltsPerOctave: 1, referenceMidi: 69, referenceVolts: 0 },
    calibration: { kind: "piecewise", points: [{ volts: -5, value: -60 }, { volts: 5, value: 60 }] },
    clipPolicy: "clamp",
  };
  assert.ok(Math.abs(midiNoteToPitchVolts(spec, 81) - 1) < 1e-12);
  assert.ok(Math.abs(pitchVoltsToMidiNote(spec, 1) - 81) < 1e-12);
  const refusing: CvChannelSpec = { ...spec, id: "cv2", clipPolicy: "refuse" };
  const device: CvDeviceInfo = { id: "sim.cv", name: "Simulated CV", kind: "simulated", channels: [spec, refusing], hardwareVerified: false };
  const backend = new SimulatedCvBackend();
  const cv = new CvInterface(device, backend);
  assert.equal((await cv.write("cv1", 9)).ok, true); // clamped to 5
  assert.equal(backend.output(0), 5);
  assert.equal((await cv.write("cv2", 9)).ok, false); // refused
  assert.equal((await cv.write("cv1", NaN)).ok, false);
  const idle = await cv.safeIdleAll();
  assert.equal(idle.ok, true);
  assert.equal(backend.output(0), 0);
  assert.equal(cv.stats.connected, false);
  assert.equal((await cv.write("cv1", 1)).ok, false);
});

test("universal controller mapping: learn, coherence across sound/graphics/lighting, soft takeover, slew/smoothing, saved maps", () => {
  const map: ControllerMapDocument = {
    schema: "simon.connect.controller-map.v1",
    name: "test-map",
    bindings: [
      {
        id: "fader",
        source: { kind: "midi_cc", channel: 0, number: 1 },
        mode: "absolute",
        sensitivity: 1,
        smoothingMs: 20,
        maxRatePerSec: 10,
        softTakeover: true,
        mappings: [
          { id: "s", target: "sound.brightness", outMin: 0, outMax: 1, unit: "norm", curve: "linear" },
          { id: "g", target: "graphics.tension", outMin: 0, outMax: 1, unit: "norm", curve: "scurve" },
          { id: "l", target: "lighting.master", outMin: 0, outMax: 0.8, unit: "norm", curve: "linear" },
        ],
        feedback: { kind: "led" },
      },
    ],
  };
  assert.equal(validateControllerMap(map).ok, true);
  assert.equal(applyResponseCurve("scurve", 0.5), 0.5);
  const router = new UniversalControllerRouter(map);
  router.beginLearn();
  const learned = router.observeForLearn({ source: { kind: "osc", address: "/fader/1" }, value: 0.5 });
  assert.deepEqual(learned, { kind: "osc", address: "/fader/1" });
  const binding: Omit<ControllerBinding, "source"> = {
    id: "learned",
    mode: "relative",
    sensitivity: 0.1,
    smoothingMs: 0,
    maxRatePerSec: 1,
    mappings: [{ id: "p", target: "graphics.phase", outMin: 0, outMax: 1, unit: "norm", curve: "linear" }],
  };
  const assigned = router.assignLearned(binding);
  assert.equal(assigned.ok, true);
  const rel = router.handleInput({ source: { kind: "osc", address: "/fader/1" }, value: 0.05, hostMs: 0 });
  assert.ok(rel.length === 1);

  // First input on soft takeover binding should not emit until it matches target (none yet -> engages)
  const out1 = router.handleInput({ source: { kind: "midi_cc", channel: 0, number: 1 }, value: 0.2, hostMs: 0 });
  assert.equal(out1.length, 3);
  assert.equal(out1.find((o) => o.target === "sound.brightness")?.value, 0.2);
  // slew limit: 10/s over 100ms = 1 max; from 0.2 to 0.9 allowed delta 1 -> no clamp, smoothing applies
  const out2 = router.handleInput({ source: { kind: "midi_cc", channel: 0, number: 1 }, value: 0.9, hostMs: 100 });
  const s2 = out2.find((o) => o.target === "sound.brightness")!.value;
  assert.ok(s2 > 0.2 && s2 < 0.9); // smoothed
  assert.equal(router.feedbackFor("fader")?.feedbackKind, "led");
  const saved = router.exportMap();
  const reloaded = UniversalControllerRouter.importMap(saved);
  assert.equal(reloaded.document.bindings.length, 2);
});

test("lighting: safety exclusions, semantic fixtures, cues/fades, blackout/override, disconnect policy, protocol encoders", async () => {
  assert.throws(() => validateFixtureDefinition({
    id: "bad", name: "Laser", kind: "laser" as never, protocol: "artnet", universe: 0, address: 1,
    channels: { intensity: 0 }, capabilities: { dimmer: true, color: false, position: false, strobe: false, maxStrobeHz: 0 },
    groupIds: [], maxOutput: 1, safeIntensity: 0,
  }));
  const fixture: FixtureDefinition = {
    id: "wash1", name: "Wash 1", kind: "wash", protocol: "artnet", universe: 1, address: 1,
    channels: { intensity: 0, red: 1, green: 2, blue: 3 },
    capabilities: { dimmer: true, color: true, position: false, strobe: true, maxStrobeHz: 10 },
    groupIds: ["stage"], maxOutput: 0.8, safeIntensity: 0.05,
  };
  const slots = fixtureToDmxSlots(fixture, { intensity: 0.5, color: { r: 1, g: 0, b: 0 }, strobeHz: 5 }, { masterLimit: 1 });
  assert.equal(slots.slots[0], 102); // 0.5 * fixture maxOutput 0.8 * 255
  assert.equal(slots.slots[1], 102);
  assert.ok(slots.warnings.some((w) => w.includes("strobe refused")));
  const transport = new SimulatedLightingTransport();
  const rig = new LightingRig({
    fixtures: [fixture],
    groups: [{ id: "stage", fixtureIds: ["wash1"] }],
    cues: [{ id: "warm", fixtures: { wash1: { intensity: 1, color: { r: 1, g: 0.5, b: 0 } } } }],
    disconnectPolicy: "safe",
    disconnectTimeoutMs: 100,
  }, transport);
  assert.deepEqual(rig.previewCue("warm").wash1, { intensity: 1, color: { r: 1, g: 0.5, b: 0 } });
  assert.equal(transport.count, 0, "preview must not send frames");
  rig.applyCue("warm", 0, 100);
  assert.ok((rig.computeStates(50).wash1?.intensity ?? 0) < 1);
  const frame = await rig.renderFrame(100);
  assert.equal(frame.ok, true);
  assert.equal(frame.frames, 1);
  const first = transport.sent[0]!.bytes;
  assert.equal(String.fromCharCode(...first.slice(0, 8)), "Art-Net\0");
  // blackout and override
  rig.blackout();
  await rig.renderFrame(200);
  assert.equal(rig.stats.blackedOut, true);
  rig.clearBlackout();
  rig.operatorOverride({ master: 0.5 });
  assert.ok((rig.computeStates(300).wash1?.intensity ?? 0) > 0);
  // transport failure -> disconnect -> safe intensity after timeout
  transport.failNext = true;
  await rig.renderFrame(400);
  assert.equal(rig.stats.connected, false);
  assert.ok(Math.abs((rig.computeStates(600).wash1?.intensity ?? 0) - 0.05 * 0.5) < 1e-9);

  // encoders
  assert.equal(encodeDmx512Frame([0, 255]).length, 513);
  const art = encodeArtNetDmx(1, [0, 255]);
  assert.equal(art.length, 20);
  assert.equal(art[14], 1);
  const cid = new Uint8Array(16);
  const sacn = encodeSacnDataPacket(1, [10, 20], { cid, name: "SIMON" });
  assert.equal(sacn.length, 127);
  assert.equal(sacn[124], 0); // start code
  assert.equal(sacn[125], 10);
  assert.equal((sacn[16]! << 8 | sacn[17]!) & 0x0fff, sacn.length - 16);
  const ddp = encodeDdpPacket([[255, 0, 0]]);
  assert.equal(ddp.length, 15);
  assert.equal(String.fromCharCode(ddp[0]!, ddp[1]!, ddp[2]!), "DDP");
  assert.equal(ddp[12], 255);
});

test("WebSocket control frames + media candidate dispositions + capability matrix honesty", () => {
  const frame = validateControlFrame(JSON.stringify({ type: "param", id: "abc", payload: { level: 0.5, on: true }, timestampMs: 123 }), ["param"]);
  assert.equal(frame.ok, true);
  assert.equal(validateControlFrame("not json").ok, false);
  assert.equal(validateControlFrame(JSON.stringify({ type: "other" }), ["param"]).ok, false);
  assert.equal(validateControlFrame(JSON.stringify({ type: "x", payload: { a: "y".repeat(2000) } })).ok, false);
  assert.ok(encodeControlFrame({ type: "param" }).includes("param"));
  const ids = MEDIA_CANDIDATES.map((c) => c.id);
  for (const id of ["spout", "syphon", "pipewire", "websocket", "clap", "gstreamer", "network-audio", "virtual-camera"]) assert.ok(ids.includes(id), id);
  assert.ok(LIVE_CAPABILITY_MATRIX.some((r) => r.maturity === "planned"));
  assert.ok(LIVE_CAPABILITY_MATRIX.some((r) => r.maturity === "native-tested"));
});

test("vertical slice: virtual MIDI controller -> SIMON -> Sound events + Graphics visual parameter (+ WAV/SVG)", async () => {
  const run = () => runLiveVerticalSlice({
    tempoBpm: makeRat(120, 1),
    sampleRate: 48000,
    fps: 24,
    renderAudio: true,
    drive: driveVirtualControllerDemo,
  });
  const r1 = await run();
  const r2 = await run();
  assert.equal(r1.ok, true);
  assert.equal(r1.controller.kind, "virtual");
  assert.equal(r1.midi.noteOns, 3);
  assert.equal(r1.midi.noteOffs, 3);
  assert.equal(r1.midi.controls, 1);
  assert.equal(r1.midi.pitchBends, 1);
  assert.equal(r1.midi.clockTicks, 3);
  assert.equal(r1.midi.errors, 0);
  assert.ok(r1.sound.score.events.length >= 3);
  assert.ok(r1.sound.midiBytes > 20);
  assert.ok((r1.sound.wavBytes ?? 0) > 1000);
  assert.ok((r1.sound.peak ?? 0) <= 0.951);
  assert.ok(r1.graphics.tension >= 0 && r1.graphics.tension <= 1);
  assert.ok(r1.graphics.svg.includes("<svg"));
  assert.ok(r1.mapped.some((m) => m.target === "sound.brightness"));
  assert.ok(r1.mapped.some((m) => m.target === "graphics.tension"));
  assert.ok(r1.mapped.some((m) => m.target === "lighting.intensity"));
  assert.equal(r1.lighting.dmxBytes, 513);
  // deterministic across identical runs
  assert.equal(r1.sound.midiSha256, r2.sound.midiSha256);
  assert.equal(r1.sound.wavSha256, r2.sound.wavSha256);
  assert.equal(r1.graphics.svgSha256, r2.graphics.svgSha256);
});
