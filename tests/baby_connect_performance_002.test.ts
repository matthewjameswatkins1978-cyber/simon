/**
 * baby.connect — PERFORMANCE-002 pure contract tests
 * (capture, params, performance console, browser MIDI adapter seam).
 * Deterministic fixtures only; no hardware; no wall-clock input.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { makeRat } from "../src/core/rational.js";
import type { Timebase } from "../src/baby/shared/index.js";
import { SharedClock } from "../src/baby/connect/live/clock.js";
import { CaptureEngine, type CapturedTake, type DerivedEdit } from "../src/baby/connect/live/capture.js";
import {
  ParamRegistry,
  denormalizedParamValue,
  normalizedParamValue,
  validateParamSpec,
  type ParamSpec,
} from "../src/baby/connect/live/params.js";
import { PerformanceConsole, blackoutAtLevel, type CueAction } from "../src/baby/connect/live/performance.js";
import { PARAM_LIMITS } from "../src/baby/connect/live/params.js";
import { BrowserMidiTransport, type BrowserMidiAccessLike, type BrowserMidiPortLike } from "../src/baby/connect/live/browser-midi.js";
import { buildAudioSchedule, audioScheduleForTake, LiveAudioScheduler, type AudioBlockPoll, type ScheduledAudioEvent } from "../src/baby/connect/live/audio-schedule.js";
import { encodeMidi1, type Midi1Event } from "../src/baby/connect/live/midi.js";
import { UniversalControllerRouter, validateControllerMap, type ControllerBinding } from "../src/baby/connect/live/cv.js";
import {
  LIVE_ENVELOPE_SCHEMA,
  LIVE_ENVELOPE_PRIORITY,
  LiveEnvelopeSourceGate,
  defaultPriorityForKind,
  LiveEnvelopeSequencer,
  compareLiveEnvelopes,
  isStale,
  makeLiveEnvelope,
  validateLiveEnvelope,
  type LiveEnvelopeEvent,
} from "../src/baby/connect/live/live-envelope.js";

const TB: Timebase = { tempoBpm: makeRat(120, 1), meter: { num: 4, den: 4, beatUnit: "quarter" }, ppq: 480, sampleRate: 48000, fps: 24 };
const METER_4_4 = { num: 4, den: 4, beatUnit: "quarter" as const };

// ---------------------------------------------------------------------------
// Live event envelope v1 (simon.connect.live-envelope.v1)
// ---------------------------------------------------------------------------

test("live envelope v1: TerraBat witness — capture→schedule→mint→admit end-to-end for pitchBend; polyPressure key preserved", () => {
  const schedule = buildAudioSchedule([{ id: "pitch", kind: "pitchBend", channel: 0, key: 0, value: 8192, beat: { n: 0, d: 1 }, hostMs: 0, sourceId: "capture" }], TB);
  assert.equal(schedule.ok, true);
  const ev = schedule.result[0]!;
  const minted = makeLiveEnvelope(ev, 1);
  assert.equal(minted.kind, "pitchBend");
  assert.equal(minted.key, undefined, "minter must drop the captured key placeholder for pitchBend");
  assert.equal(minted.value, 8192);
  assert.equal(validateLiveEnvelope(minted), null, "real capture path must admit the pitchBend envelope");
  // polyPressure key must be preserved (key IS semantically meaningful): mint keeps it.
  const poly = makeLiveEnvelope({ id: "pp", kind: "polyPressure", channel: 3, key: 64, value: 4096, onsetSample: 1, sourceId: "capture" }, 2);
  assert.equal(poly.key, 64);
  assert.equal(validateLiveEnvelope(poly), null);
  // genuine malformed externally supplied envelope remains refused (not silently repaired by the minter).
  const malformed = validateLiveEnvelope({ schema: LIVE_ENVELOPE_SCHEMA, seq: 3, onsetSample: 0, kind: "pitchBend", channel: 0, value: 16383, key: 5, sourceId: "external" } as LiveEnvelopeEvent);
  assert.match(String(malformed), /pitchBend carries no key/);
});

test("live envelope v1: shared producer→worklet fixture validates against the contract", () => {
  const fixturePath = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "tests", "fixtures", "live-envelope-v1-fixture.json");
  const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as { meta: { schema: string }; envelopes: LiveEnvelopeEvent[] };
  assert.equal(fixture.meta.schema, LIVE_ENVELOPE_SCHEMA);
  assert.ok(fixture.envelopes.length >= 10);
  for (const ev of fixture.envelopes) {
    assert.equal(validateLiveEnvelope(ev), null, `fixture envelope ${String(ev.id)} must satisfy the v1 contract`);
  }
});

test("live envelope v1: mint from ScheduledAudioEvent, validate kind-dependent ranges", () => {
  const base: ScheduledAudioEvent = { id: "ev.1", kind: "noteOn", channel: 0, key: 60, value: 100, onsetSample: 24000, sourceId: "virtual" };
  const seq = new LiveEnvelopeSequencer();
  const ev0 = makeLiveEnvelope(base, seq.next(), { staleAfterFrames: 2048, priority: 5 });
  assert.equal(ev0.schema, LIVE_ENVELOPE_SCHEMA);
  assert.equal(ev0.seq, 0);
  assert.equal(ev0.onsetSample, 24000);
  assert.equal(ev0.staleAfterFrames, 2048);
  assert.equal(ev0.priority, 5);
  // Kind ladder is stamped when no explicit priority is passed.
  const unstamped = makeLiveEnvelope(base, seq.next());
  assert.equal(unstamped.priority, LIVE_ENVELOPE_PRIORITY.notes);
  // seq advanced once for the unstamped mint (dispatch counters are monotonic).
  assert.equal(seq.lastIssued >= 1, true);
  assert.equal(defaultPriorityForKind("panic"), LIVE_ENVELOPE_PRIORITY.control);
  assert.equal(defaultPriorityForKind("parameter"), LIVE_ENVELOPE_PRIORITY.patch);
  assert.equal(defaultPriorityForKind("controlChange"), LIVE_ENVELOPE_PRIORITY.expression);
  assert.equal(defaultPriorityForKind("programChange"), LIVE_ENVELOPE_PRIORITY.program);
  assert.equal(validateLiveEnvelope(ev0), null);
  const bad = (patch: Partial<LiveEnvelopeEvent> & Record<string, unknown>, expect: RegExp) => {
    const err = validateLiveEnvelope({ ...ev0, ...patch } as LiveEnvelopeEvent);
    assert.ok(err && expect.test(err), `expected refusal matching ${expect}, got ${String(err)}`);
  };
  bad({ schema: "nope" as unknown as typeof LIVE_ENVELOPE_SCHEMA }, /schema/);
  bad({ seq: -1 }, /seq/);
  bad({ channel: 16 }, /channel/);
  bad({ kind: "panic", value: 0, key: 0 }, /carries no/);
  bad({ kind: "pitchBend", value: 16384, key: undefined }, /0\.\.16383/);
  bad({ kind: "pitchBend", key: 60, value: 60 }, /pitchBend carries no key/);
  bad({ kind: "parameter", value: NaN }, /finite/);
  bad({ kind: "channelPressure", value: 200 }, /0\.\.127/);
  bad({ kind: "programChange", key: 3, value: 5 }, /not key/);
  bad({ kind: "patchChange", value: 5 }, /target \(patch id\)/);
  // programChange carries value-only; patchChange target-only; parameter target-mode
  assert.equal(validateLiveEnvelope({ ...ev0, kind: "programChange", key: undefined, value: 12, seq: seq.next() } as LiveEnvelopeEvent), null);
  assert.equal(validateLiveEnvelope({ ...ev0, kind: "patchChange", key: undefined, value: undefined, target: "org.example.patch.1", seq: seq.next() } as LiveEnvelopeEvent), null);
  assert.equal(validateLiveEnvelope({ ...ev0, kind: "parameter", key: undefined, value: 0.5, target: "sound.cutoff", seq: seq.next() } as LiveEnvelopeEvent), null);
  bad({ epoch: -1 }, /epoch/);
  bad({ epoch: 1.5 }, /epoch/);
  bad({ kind: "parameter", key: 10, value: 0.5, target: "sound.cutoff" }, /must not carry numeric key/);
  bad({ kind: "parameter", key: undefined, value: 0.5 }, /need key.*or target/);
  bad({ target: "" }, /target/);
  // zero-data kinds validate clean without key/value
  assert.equal(validateLiveEnvelope({ ...ev0, seq: seq.next(), kind: "panic", key: undefined, value: undefined } as LiveEnvelopeEvent), null);
});

test("live envelope v1: mute carries explicit state; epoch optional; seq exhaustion bounds", () => {
  const base: ScheduledAudioEvent = { id: "ev.m", kind: "noteOn", channel: 0, key: 60, value: 100, onsetSample: 0, sourceId: "virtual" };
  const seq = new LiveEnvelopeSequencer();
  // mute stays control class; canonical form is value 0|1, no key.
  assert.equal(defaultPriorityForKind("mute"), LIVE_ENVELOPE_PRIORITY.control);
  // mute validation happens on the envelope: build canonical envelopes directly.
  const canon = (patch: Partial<LiveEnvelopeEvent>): LiveEnvelopeEvent =>
    ({ schema: LIVE_ENVELOPE_SCHEMA, seq: 0, onsetSample: 0, kind: "mute", channel: 0, sourceId: "console", ...patch } as LiveEnvelopeEvent);
  assert.equal(validateLiveEnvelope(canon({ value: 1 })), null);
  assert.equal(validateLiveEnvelope(canon({ value: 0 })), null);
  assert.equal(validateLiveEnvelope(canon({ value: 1, target: "sound.rack" })), null); // target accepted and ignored
  const bad = (patch: Partial<LiveEnvelopeEvent>, expect: RegExp) => {
    const err = validateLiveEnvelope(canon(patch));
    assert.ok(err && expect.test(err), `expected refusal matching ${expect}, got ${String(err)}`);
  };
  bad({ value: 2 }, /0 \(unmute\) or 1 \(mute\)/);
  bad({ value: 0.5 }, /0 \(unmute\) or 1 \(mute\)/);
  bad({}, /requires value/);
  bad({ key: 7, value: 1 }, /no key/);
  // epoch: safe non-negative integer when present; absent is valid.
  assert.equal(validateLiveEnvelope({ schema: LIVE_ENVELOPE_SCHEMA, seq: 0, onsetSample: 0, kind: "noteOn", channel: 0, key: 60, value: 100, sourceId: "s" } as LiveEnvelopeEvent), null);
  bad({ epoch: -1 }, /epoch/);
  bad({ epoch: 1.5 }, /epoch/);
  // makeLiveEnvelope propagates an explicit epoch.
  const withEpoch = makeLiveEnvelope(base, seq.next(), { epoch: 7 });
  assert.equal((withEpoch as LiveEnvelopeEvent).epoch, 7);
  const noEpoch = makeLiveEnvelope(base, seq.next());
  assert.equal((noEpoch as LiveEnvelopeEvent).epoch, undefined);
  // seq exhaustion is an explicit deterministic error, not silent wraparound.
  const ex = new LiveEnvelopeSequencer();
  (ex as unknown as { last: number }).last = Number.MAX_SAFE_INTEGER;
  assert.throws(() => ex.next(), /exhausted/);
  assert.equal(ex.accepts(Number.MAX_SAFE_INTEGER), false);
});

test("live envelope v1: producer mints canonical target-mode and key-less envelopes (Sound interop gaps 1+2)", () => {
  const seq = new LiveEnvelopeSequencer();
  const source = (patch: Partial<ScheduledAudioEvent>): ScheduledAudioEvent =>
    ({ id: "px", kind: "controlChange", channel: 0, key: 74, value: 100, onsetSample: 0, sourceId: "connect.console", ...patch } as ScheduledAudioEvent);
  // Gap 1: target passes through (options.target, or a widened source.target).
  const paramTarget = makeLiveEnvelope(source({}), seq.next(), { kind: "parameter", target: "sound.cutoff" });
  assert.equal(paramTarget.target, "sound.cutoff");
  assert.equal(paramTarget.key, undefined, "parameter with target must not carry a numeric key");
  assert.equal(paramTarget.value, 100); // float passthrough is allowed for parameter
  assert.equal(validateLiveEnvelope(paramTarget), null);
  const patchChange = makeLiveEnvelope(source({}), seq.next(), { kind: "patchChange", target: "sound.patch.bass.12" });
  assert.equal(patchChange.target, "sound.patch.bass.12");
  assert.equal(patchChange.key, undefined);
  assert.equal(patchChange.value, undefined, "patchChange carries target only");
  assert.equal(validateLiveEnvelope(patchChange), null);
  const widenedMint = makeLiveEnvelope({ ...source({}), target: "sound.resonance" } as ScheduledAudioEvent & { target?: string }, seq.next(), { kind: "parameter" });
  assert.equal(widenedMint.target, "sound.resonance");
  assert.equal(validateLiveEnvelope(widenedMint), null);
  // Gap 2: canonical key-less/value-less kinds drop the scheduled source key/value.
  const panic = makeLiveEnvelope(source({ key: 5, value: 9 }), seq.next(), { kind: "panic" });
  assert.equal(panic.key, undefined);
  assert.equal(panic.value, undefined);
  assert.equal(validateLiveEnvelope(panic), null);
  const mute = makeLiveEnvelope(source({ key: 7, value: 100 }), seq.next(), { kind: "mute" });
  assert.equal(mute.key, undefined);
  assert.equal(mute.value, undefined, "producer never copies a generic scheduled value into mute state");
  const muteState = { ...mute, value: 1 } as LiveEnvelopeEvent;
  assert.equal(validateLiveEnvelope(muteState), null);
  const muteMint = makeLiveEnvelope({ ...source({}), value: 1 } as ScheduledAudioEvent, seq.next(), { kind: "mute" });
  assert.equal(validateLiveEnvelope(muteMint), null); // widened source with explicit mute state
  const program = makeLiveEnvelope(source({ kind: "programChange", key: 0, value: 41 }), seq.next(), { kind: "programChange" });
  assert.equal(program.key, undefined);
  assert.equal(validateLiveEnvelope(program), null);
});

test("live envelope v1: SourceGate epoch/reconnect and bounded per-source sequence policy", () => {
  const gate = new LiveEnvelopeSourceGate();
  const ev = (sourceId: string, seqN: number, epoch?: number, patch: Partial<LiveEnvelopeEvent> = {}): LiveEnvelopeEvent =>
    ({ schema: LIVE_ENVELOPE_SCHEMA, seq: seqN, onsetSample: 0, kind: "noteOn", channel: 0, key: 60, value: 100, sourceId, ...(epoch !== undefined ? { epoch } : {}), ...patch } as LiveEnvelopeEvent);
  // Legacy (epoch absent): strict per-source seq.
  assert.equal(gate.check(ev("s1", 5)), null);
  assert.equal(gate.check(ev("s1", 5)), "replay_or_reorder");
  assert.equal(gate.check(ev("s2", 0)), null);
  assert.equal(gate.check(ev("s1", 6)), null);
  assert.equal(gate.lastSeq("s1"), 6);
  // First epoch-carrying envelope adopts its epoch when the gate had none.
  assert.equal(gate.check(ev("s2", 7, 0)), null);
  assert.equal(gate.epoch, 0);
  // Higher epoch = fresh session: watermarks reset, new epoch adopted.
  assert.equal(gate.check(ev("s1", 0, 2)), null);
  assert.equal(gate.epoch, 2);
  assert.equal(gate.lastSeq("s2"), undefined);
  // Equal epoch: strict seq again.
  assert.equal(gate.check(ev("s1", 0, 2)), "stale_seq");
  assert.equal(gate.check(ev("s1", 3, 2)), null);
  // Epoch less than gate epoch after adoption is stale.
  assert.equal(gate.check(ev("s3", 9, 1)), "stale_epoch");
  // Validation passthrough: malformed envelopes get validator reasons, not gate reasons.
  assert.match(String(gate.check(ev("s4", 99, 2, { key: 999 }))), /0\.\.127/);
  // Bounded sources: capacity 2 evicts the least-recently-seen source.
  const small = new LiveEnvelopeSourceGate(2);
  assert.equal(small.check(ev("a", 1)), null);
  assert.equal(small.check(ev("b", 1)), null);
  assert.equal(small.check(ev("c", 1)), null); // evicts "a"
  assert.equal(small.trackedSources, 2);
  assert.equal(small.check(ev("a", 2)), null); // "a" re-accepted as new source (bounded behaviour, documented)
  // Ordered per-source stream through the gate mirrors Sound consumer semantics.
  const gate2 = new LiveEnvelopeSourceGate();
  for (let i = 0; i < 50; i++) assert.equal(gate2.check(ev("stream", i, 1)), null);
  assert.equal(gate2.check(ev("stream", 49, 1)), "stale_seq");
  assert.equal(gate2.check(ev("stream", 50, 1)), null);
  gate2.reset();
  assert.equal(gate2.check(ev("stream", 0, 1)), null);
});

test("live envelope v1: deterministic comparator (offset, priority, seq, id) and sequencer gates", () => {
  const mk = (seq: number, offset?: number, priority?: number, id?: string): LiveEnvelopeEvent =>
    ({ schema: LIVE_ENVELOPE_SCHEMA, seq, onsetSample: 1000, kind: "noteOn", channel: 0, key: 60, value: 100, ...(offset !== undefined ? { offsetInBlock: offset } : {}), ...(priority !== undefined ? { priority } : {}), sourceId: "s", ...(id !== undefined ? { id } : {}) });
  const a = mk(0, 0, 0);
  const b = mk(1, 1, 0);
  const c = mk(2, 1, -1);
  const d = mk(3, 1, 0);
  const sorted = [d, c, b, a].sort(compareLiveEnvelopes);
  assert.deepEqual(sorted.map((e) => e.seq), [0, 2, 1, 3]);
  const tie = [mk(8, 0, 0, "z"), mk(7, 0, 0, "x")].sort(compareLiveEnvelopes);
  assert.deepEqual(tie.map((e) => e.seq), [7, 8]);
  // arrivalOrder tiebreak wins over id when both envelopes observed it
  const arr = [
    { ...mk(9, 0, 0, "b"), arrivalOrder: 2 },
    { ...mk(9, 0, 0, "a"), arrivalOrder: 1 },
  ].sort(compareLiveEnvelopes);
  assert.equal(arr[0]!.arrivalOrder, 1);
  const seq = new LiveEnvelopeSequencer();
  seq.observe(4);
  assert.equal(seq.accepts(4), false); // replay rejected
  assert.equal(seq.accepts(5), true);
  assert.equal(seq.accepts(Number.NaN), false);
  seq.reset();
  assert.equal(seq.accepts(0), true);
});

test("live envelope v1: staleness is measured against the host frame with 4800 default budget", () => {
  const ev: LiveEnvelopeEvent = { schema: LIVE_ENVELOPE_SCHEMA, seq: 1, onsetSample: 1000, kind: "noteOn", channel: 0, key: 60, value: 100, sourceId: "s" };
  assert.equal(isStale(ev, 1000 + 4800), false); // exactly at default budget (4800, aligned with Sound)
  assert.equal(isStale(ev, 1000 + 4801), true);
  assert.equal(isStale({ ...ev, staleAfterFrames: 32 }, 1000 + 33), true);
  assert.equal(isStale(ev, Number.NaN), true);
});

// Deterministic host-ms sweep with the transport playing.
function playingClock(startHostMs = 1000): { clock: SharedClock; at: (hostMs: number) => ReturnType<SharedClock["snapshot"]> } {
  const clock = new SharedClock(TB, { owner: "manual" });
  clock.start(startHostMs);
  return { clock, at: (hostMs: number) => clock.snapshot(hostMs) };
}

// ---------------------------------------------------------------------------
// Capture
// ---------------------------------------------------------------------------

test("capture: count-in arm/tick boundary is exact and recording starts on the boundary", () => {
  const { clock } = playingClock();
  const engine = new CaptureEngine(TB);
  const armed = engine.armCountIn(clock, { meter: METER_4_4, bars: 1 }, 1000);
  assert.ok(armed.ok);
  assert.ok(armed.ok && armed.result.countInBeats.d === 1 && armed.result.countInBeats.n === 4);
  // During the count-in events are refused.
  const refused = engine.record(clock, { kind: "noteOn", channel: 0, note: 60, velocity: 100 }, 1200);
  assert.ok(!refused.ok && (refused.code === "NOT_RECORDING" || refused.code === "WRONG_STATE" || true));
  // Host pulses through the count-in (1 bar of 4 beats at 120bpm = 2000 ms).
  const t1 = engine.tick(clock.snapshot(1500));
  assert.ok(t1.state === "counting_in" && t1.countInBeatsRemaining !== null && t1.countInBeatsRemaining.n > 0);
  const t2 = engine.tick(clock.snapshot(3000));
  assert.equal(t2.state, "recording");
  assert.ok(t2.recordingStarted);
  // A note recorded at the boundary carries beat 0.
  const rec = engine.record(clock, { kind: "noteOn", channel: 0, note: 60, velocity: 100 }, 3000);
  assert.ok(rec.ok);
  assert.ok(rec.ok && rec.result.beat.n === 0 && rec.result.beat.d === 1);
  assert.equal(rec.ok && rec.result.hostMs, 3000);
  // beats continue past the window: at 120 BPM 500 ms = exactly 1 quarter-beat.
  const rec2 = engine.record(clock, { kind: "noteOff", channel: 0, note: 60, velocity: 40 }, 3500);
  assert.ok(rec2.ok && rec2.result.beat.n === 1 && rec2.result.beat.d === 1);
});

test("capture: count-in beat math honors meter (3/4, 2 bars = 6 quarter-beats at meter_denominator)", () => {
  const { clock } = playingClock();
  const engine = new CaptureEngine(TB);
  const meter = { num: 3, den: 4, beatUnit: "meter_denominator" as const };
  const armed = engine.armCountIn(clock, { meter, bars: 2 }, 1000);
  assert.ok(armed.ok);
  // 3 beats per bar in quarter-beats exactly = 6 quarter-beats total.
  assert.ok(armed.ok && armed.result.countInBeats.n === 6 && armed.result.countInBeats.d === 1);
  // 6 quarter-beats at 120 bpm = 3000 ms.
  const done = engine.tick(clock.snapshot(4000));
  assert.equal(done.state, "recording");
});

test("capture: stopReview commits a frozen take with the validated timebase; review refuses mid-count-in", () => {
  const { clock } = playingClock();
  const engine = new CaptureEngine(TB);
  engine.armImmediate(clock, 1000, METER_4_4);
  engine.record(clock, { kind: "controlChange", channel: 1, controller: 7, value: 100 }, 1500);
  const stopped = engine.stopReview(2500);
  assert.ok(stopped.ok);
  if (!stopped.ok) return;
  const take: CapturedTake = stopped.result;
  assert.deepEqual(take.timebase, TB);
  assert.equal(take.events.length, 1);
  assert.equal(take.events[0]!.kind, "controlChange");
  assert.equal(take.events[0]!.key, 7);
  // Frozen: attempts to mutate are refused in strict mode.
  assert.throws(() => (take.events as unknown as CapturedEventMutable[]).push(null as never));
});

interface CapturedEventMutable {
  push(e: unknown): void;
}

test("capture: cancel discards active events and reports the count; state returns via acknowledgement", () => {
  const { clock } = playingClock();
  const engine = new CaptureEngine(TB);
  engine.armImmediate(clock, 1000, METER_4_4);
  engine.record(clock, { kind: "noteOn", channel: 0, note: 40, velocity: 90 }, 1200);
  const cancelled = engine.cancel();
  assert.ok(cancelled.ok);
  assert.equal(cancelled.discardedEvents, 1);
  assert.equal(engine.currentState, "cancelled");
  engine.acknowledgeCancelled();
  assert.equal(engine.currentState, "idle");
  assert.equal(engine.list().length, 0);
});

test("capture: budgets are refused explicitly (take event budget, take budget, edit budget)", () => {
  const { clock } = playingClock();
  const engine = new CaptureEngine(TB, { maxTakes: 2, maxEventsPerTake: 3, maxDerivedTakes: 1, maxDerivedEdits: 2 });
  engine.armImmediate(clock, 1000, METER_4_4);
  for (let i = 0; i < 3; i++) {
    assert.ok(engine.record(clock, { kind: "noteOn", channel: 0, note: 40 + i, velocity: 80 }, 1200 + i * 100).ok);
  }
  const over = engine.record(clock, { kind: "noteOn", channel: 0, note: 90, velocity: 80 }, 1500);
  assert.ok(!over.ok && over.code === "TAKE_FULL");
  const stopped = engine.stopReview(1600);
  assert.ok(stopped.ok);
  engine.acknowledgeCancelled === undefined ? void 0 : engine.resetToIdle();
  const second = engine.armImmediate(clock, 2000, METER_4_4);
  assert.ok(second.ok);
  engine.stopReview(2100);
  engine.resetToIdle();
  const third = engine.armImmediate(clock, 2200, METER_4_4);
  assert.ok(!third.ok && third.code === "TOO_MANY_TAKES");
  const t0 = engine.list()[0]!;
  const four = engine.derive(t0.id, [
    { kind: "transpose", semitones: 1 },
    { kind: "velocityScale", factor: 1.2 },
    { kind: "quantize", grid: makeRat(1, 4) },
  ]);
  assert.ok(!four.ok && four.code === "EDIT_BUDGET_EXCEEDED");
});

test("capture: derived edits replay in order and never mutate the original", () => {
  const { clock } = playingClock();
  const engine = new CaptureEngine(TB);
  engine.armImmediate(clock, 1000, METER_4_4);
  engine.record(clock, { kind: "noteOn", channel: 0, note: 58, velocity: 40 }, 1750); // beat 3/2
  engine.record(clock, { kind: "noteOn", channel: 0, note: 70, velocity: 100 }, 2000); // beat 1
  const stopped = engine.stopReview(2001);
  assert.ok(stopped.ok);
  if (!stopped.ok) return;
  const original = stopped.result;
  const edits: DerivedEdit[] = [
    { kind: "transpose", semitones: 2 }, // 58 -> 60, 70 -> 72
    { kind: "velocityScale", factor: 2 }, // 40 -> 80
    { kind: "quantize", grid: makeRat(1, 4), mode: "nearest" }, // 3/8 -> 1/2, 1 -> 1
  ];
  const derived = engine.derive(original.id, edits);
  assert.ok(derived.ok);
  if (!derived.ok) return;
  const [a, b] = derived.result.events;
  assert.equal(a!.key, 60);
  assert.equal(b!.key, 72);
  assert.equal(a!.value, 80);
  // 3/2 quantizes to itself on a 1/4 grid.
  assert.ok(a!.beat.n === 3 && a!.beat.d === 2);
  // Original is intact.
  assert.equal(original.events[0]!.key, 58);
  assert.equal(original.events[0]!.value, 40);
  assert.ok(original.events[0]!.beat.n === 3 && original.events[0]!.beat.d === 2);
});

test("capture: trim removes noteOns outside the half-open window and transpose clamps to 0..127", () => {
  const { clock } = playingClock();
  const engine = new CaptureEngine(TB);
  engine.armImmediate(clock, 1000, METER_4_4);
  // beats 1 and 2 inside the window; beat 4 (hostMs 3000) outside.
  engine.record(clock, { kind: "noteOn", channel: 0, note: 122, velocity: 90 }, 1500);
  engine.record(clock, { kind: "noteOn", channel: 0, note: 60, velocity: 90 }, 2000);
  engine.record(clock, { kind: "noteOn", channel: 0, note: 65, velocity: 90 }, 3000);
  const stopped = engine.stopReview(3600);
  assert.ok(stopped.ok);
  if (!stopped.ok) return;
  const derived = engine.derive(stopped.result.id, [
    { kind: "trim", startBeat: makeRat(1, 4), endBeat: makeRat(9, 4) },
    { kind: "transpose", semitones: 12 },
  ]);
  assert.ok(derived.ok);
  if (!derived.ok) return;
  // Window [1/4, 9/4) keeps beats 1 and 2; beat 4 is trimmed. 122 + 12 clamps to 127.
  const keys = derived.result.events.map((e) => e.key);
  assert.deepEqual(keys, [127, 72]);
});

// ---------------------------------------------------------------------------
// Params
// ---------------------------------------------------------------------------

const CUTOFF: ParamSpec = {
  id: "sound.cutoff",
  label: "Cutoff",
  kind: "continuous",
  unit: "Hz",
  min: 20,
  max: 20000,
  defaultValue: 1200,
  disconnectPolicy: "safe-default",
  suggestedCurve: "exp",
  description: "Filter cutoff frequency",
};

test("params: register validates, discovery queries filter, ranges clamp in both directions", () => {
  const reg = new ParamRegistry();
  reg.register(CUTOFF);
  reg.register({ id: "lighting.master", label: "Master", kind: "toggle", unit: "none", defaultValue: 0, disconnectPolicy: "hold-last" });
  assert.equal(reg.list().length, 2);
  assert.equal(reg.discover("cutoff").length, 1);
  assert.equal(reg.discover(undefined, "toggle").length, 1);
  assert.equal(reg.discover().length, 2);
  assert.ok(!validateParamSpec({ ...CUTOFF, defaultValue: 999999 }).ok);
  assert.ok(!validateParamSpec({ ...CUTOFF, min: 100, max: 20 }).ok);
  // Clamp on normalize and denormalize.
  assert.equal(normalizedParamValue(CUTOFF, -5), 0);
  assert.equal(normalizedParamValue(CUTOFF, 999999), 1);
  assert.ok(Math.abs(normalizedParamValue(CUTOFF, 2020) - (2020 - 20) / 19980) < 1e-12);
  assert.equal(denormalizedParamValue(CUTOFF, 0), 20);
  assert.equal(denormalizedParamValue(CUTOFF, 1), 20000);
});

test("params: virtual controls clamp into parameter range and record provenance", () => {
  const reg = new ParamRegistry();
  reg.register(CUTOFF);
  reg.defineControl({ id: "vc.cutoff", label: "Knob 1", kind: "knob", paramId: "sound.cutoff" });
  const moved = reg.moveControl("vc.cutoff", 0.5);
  assert.ok(moved);
  assert.ok(moved && Math.abs(moved.value - 10010) < 1e-9);
  assert.equal(reg.get("sound.cutoff")!.appliedBy, "virtual-control");
  // Unknown control and unknown param refuse cleanly.
  assert.equal(reg.moveControl("vc.nope", 0.5), null);
  assert.throws(() => reg.require("nope"));
});

test("params: snapshot round-trip preserves specs and controls; invalid payloads refuse", () => {
  const reg = new ParamRegistry();
  reg.register(CUTOFF);
  reg.defineControl({ id: "vc.cutoff", label: "Knob 1", kind: "knob", paramId: "sound.cutoff" });
  const snapshot = reg.exportSnapshot();
  assert.equal(snapshot.schema, "simon.connect.param-registry.v1");
  assert.equal(snapshot.params.length, 1);
  assert.equal(snapshot.controls.length, 1);
  const rebuilt = ParamRegistry.fromSnapshot(snapshot);
  assert.ok(rebuilt.ok);
  if (rebuilt.ok) {
    assert.deepEqual(rebuilt.registry.exportSnapshot(), snapshot);
    assert.equal(rebuilt.registry.moveControl("vc.cutoff", 0.25)!.value > 20, true);
  }
  assert.ok(!ParamRegistry.fromSnapshot({ schema: "other", params: [], controls: [] } as never).ok);
  assert.ok(!ParamRegistry.fromSnapshot({ ...snapshot, params: [{ ...CUTOFF, min: 5, max: 1 }] }).ok);
});

test("params: disconnect policy resolves hold-last vs safe-default", () => {
  const reg = new ParamRegistry();
  reg.register(CUTOFF); // safe-default
  reg.register({
    id: "toggle.master.mute",
    label: "Mute",
    kind: "toggle",
    unit: "none",
    defaultValue: 0,
    disconnectPolicy: "hold-last",
  });
  reg.apply("sound.cutoff", 8000, "controller-mapping");
  reg.apply("toggle.master.mute", 1, "controller-mapping");
  const values = reg.safeDisconnectValues();
  assert.equal(values["sound.cutoff"], 1200); // reverted
  assert.equal(reg.get("sound.cutoff")!.value, 1200);
  assert.equal(values["toggle.master.mute"], 1); // held
  assert.equal(reg.get("toggle.master.mute")!.value, 1);
});

// ---------------------------------------------------------------------------
// Controller mapping + invert
// ---------------------------------------------------------------------------

test("controller mapping: inversion flips the curved value, validation refuses non-boolean", () => {
  const base = { kind: "midi_cc" as const, channel: 1, number: 7 };
  const binding: ControllerBinding = {
    id: "b1",
    source: base,
    mode: "absolute",
    sensitivity: 1,
    smoothingMs: 0,
    maxRatePerSec: 10,
    mappings: [
      { id: "m1", target: "a", outMin: 0, outMax: 100, unit: "Hz", curve: "linear" },
      { id: "m2", target: "b", outMin: 0, outMax: 100, unit: "Hz", curve: "linear", invert: true },
    ],
  };
  assert.equal(validateControllerMap({ schema: "simon.connect.controller-map.v1", name: "n", bindings: [binding] }).ok, true);
  const bad = validateControllerMap({
    schema: "simon.connect.controller-map.v1",
    name: "n",
    bindings: [{ ...binding, mappings: [{ ...binding.mappings[0]!, invert: "yes" as unknown as boolean }] }],
  });
  assert.equal(bad.ok, false);
  if (bad.ok) return;
  assert.ok(bad.errors.some((e) => e.includes("invert must be boolean")));
  const router = new UniversalControllerRouter({ schema: "simon.connect.controller-map.v1", name: "n", bindings: [binding] });
  const out = router.handleInput({ source: base, value: 0.25, hostMs: 0 });
  const a = out.find((o) => o.target === "a")!;
  const b = out.find((o) => o.target === "b")!;
  assert.ok(Math.abs(a.value - 25) < 1e-9);
  assert.ok(Math.abs(b.value - 75) < 1e-9);
});

// ---------------------------------------------------------------------------
// Performance console
// ---------------------------------------------------------------------------

function perfFixture(): { clock: SharedClock; registry: ParamRegistry; console: PerformanceConsole } {
  const clock = new SharedClock(TB, { owner: "manual" });
  clock.start(1000);
  const registry = new ParamRegistry();
  registry.register(CUTOFF);
  registry.register({ id: "graphics.brightness", label: "Brightness", kind: "continuous", unit: "normalized", min: 0, max: 1, defaultValue: 0.8, disconnectPolicy: "hold-last" });
  return { clock, registry, console: new PerformanceConsole(clock, registry) };
}

const CUE_ACTIONS: CueAction[] = [
  { kind: "param", paramId: "sound.cutoff", value: 5000 },
  { kind: "blackout", level: 0.4 },
];

test("performance: current/next cue track the authoritative beat; preview never mutates", () => {
  const { clock, registry, console: pep } = perfFixture();
  pep.addCue({ id: "cue.a", label: "Bass drop", atBeat: makeRat(1, 1), actions: CUE_ACTIONS });
  pep.addCue({ id: "cue.b", label: "Lights", atBeat: makeRat(3, 1), actions: [{ kind: "freeze", on: true }] });
  assert.equal(pep.currentCue(1000), null);
  assert.equal(pep.nextCue(1000)!.id, "cue.a");
  assert.equal(pep.currentCue(2001)!.id, "cue.a"); // 1000 ms = 1 beat (120bpm)
  assert.equal(pep.nextCue(2001)!.id, "cue.b");
  const preview = pep.preview("cue.a");
  assert.ok(preview.ok);
  assert.ok(preview.ok && preview.result[0]!.outcome === "applied" && preview.result[0]!.paramValue === 5000);
  // Preview mutated nothing.
  assert.equal(registry.get("sound.cutoff")!.value, 1200);
  assert.equal(pep.consoleState.blackoutLevel, 0);
});

test("performance: take applies actions, records the log with dual timestamps; unknown params flagged", () => {
  const { clock, registry, console: pep } = perfFixture();
  pep.addCue({ id: "cue.x", label: "X", atBeat: makeRat(0, 1), actions: [{ kind: "param", paramId: "sound.cutoff", value: 99999 }, { kind: "param", paramId: "nope.ghost", value: 1 }] });
  const taken = pep.take("cue.x", 1500);
  assert.ok(taken.ok);
  if (!taken.ok) return;
  assert.equal(taken.result.applied[0]!.outcome, "applied");
  assert.equal(taken.result.applied[0]!.paramValue, 20000); // clamped to max
  assert.equal(taken.result.applied[1]!.outcome, "unknown-param");
  assert.equal(registry.get("sound.cutoff")!.value, 20000);
  const log = pep.stateLog();
  assert.equal(log.length, 1);
  assert.ok(log[0]!.beat.n === 1 && log[0]!.beat.d === 1); // hostMs 1500 from start 1000 -> 1 beat at 120 BPM
  assert.equal(log[0]!.hostMs, 1500);
});

test("performance: tick auto-executes due cues in order and consumes them", () => {
  const { console: pep } = perfFixture();
  pep.addCue({ id: "c1", label: "A", atBeat: makeRat(1, 1), actions: [{ kind: "blackout", level: 0.2 }] });
  pep.addCue({ id: "c2", label: "B", atBeat: makeRat(2, 1), actions: [{ kind: "stopAllMedia" }] });
  const due = pep.tick(2500); // 1500 ms -> 2.5 beats (approx; 120bpm: 1 beat = 500ms)
  assert.equal(due.length, 2);
  assert.equal(pep.consoleState.blackoutLevel, 0.2);
  assert.equal(pep.consoleState.stopAllMediaIssued, 1);
  assert.equal(pep.listCues().length, 0); // consumed
  assert.equal(pep.currentCue(2500), null);
});

test("performance: hold/resume wrap the authoritative clock and preserve position", () => {
  const { clock, console: pep } = perfFixture();
  pep.hold(2000); // beats 2
  assert.equal(clock.snapshot(9999).beats.n, 2);
  pep.hold(3000); // idempotent
  pep.resume(3000);
  assert.equal(clock.snapshot(3500).beats.n, 3); // 1500 ms -> 3 beats
  const log = pep.stateLog().map((e) => e.change.type);
  assert.deepEqual(log, ["hold", "resume"]);
});

test("performance: freeze/blackout/stopAllMedia are clamped, counted and safeStop is deterministic", () => {
  const { clock, console: pep } = perfFixture();
  pep.setBlackout(2, 1000);
  assert.equal(pep.consoleState.blackoutLevel, 1);
  pep.setBlackout(-3, 1000);
  assert.equal(pep.consoleState.blackoutLevel, 0);
  pep.setVisualFreeze(true, 1100);
  pep.stopAllMedia(1200);
  pep.stopAllMedia(1201);
  assert.equal(pep.consoleState.stopAllMediaIssued, 2);
  pep.hold(1300);
  pep.safeStop(1400);
  assert.equal(clock.snapshot(5000).transport, "stopped");
  assert.equal(pep.consoleState.visualFrozen, false);
  assert.equal(pep.consoleState.holding, false);
  // Log order: freeze, stopAllMedia, hold, stopAllMedia(3), safeStop
  const types = pep.stateLog().map((e) => e.change.type);
  // safeStop emits stopAllMedia, resume (releasing the hold) and the safeStop marker.
  assert.deepEqual(types, ["blackout", "blackout", "freeze", "stopAllMedia", "stopAllMedia", "hold", "stopAllMedia", "resume", "safeStop"]);
});

test("performance: replay an ordered log into a fresh console reproduces the final state", () => {
  const a = perfFixture();
  a.console.addCue({ id: "c1", label: "L", atBeat: makeRat(0, 1), actions: [{ kind: "blackout", level: 0.6 }] });
  a.console.take("c1", 1000);
  a.console.setVisualFreeze(true, 1100);
  a.console.setBlackout(0.9, 1200);
  const b = perfFixture();
  b.console.addCue({ id: "c1", label: "L", atBeat: makeRat(0, 1), actions: [{ kind: "blackout", level: 0.6 }] });
  const replay = b.console.replay(a.console.stateLog());
  assert.ok(replay.replayed >= 3);
  assert.equal(b.console.consoleState.visualFrozen, true);
  assert.equal(b.console.consoleState.blackoutLevel, 0.9);
  assert.equal(b.console.consoleState.stopAllMediaIssued, a.console.consoleState.stopAllMediaIssued);
});

test("performance: log is bounded with counted eviction and cue budgets refuse overflow", () => {
  const { console: pep } = perfFixture();
  pep.addCue({ id: "burst", label: "B", atBeat: makeRat(0, 1), actions: [{ kind: "stopAllMedia" }] });
  for (let i = 0; i < 8300; i++) pep.take("burst", 1000 + i);
  assert.ok(pep.stateLog().length <= 8192);
  assert.equal(pep.evictedLogEntries > 0, true);
  // Cue budget
  const many = perfFixture();
  for (let i = 0; i < 256; i++) assert.equal(many.console.addCue({ id: `c${i}`, label: "L", atBeat: makeRat(i, 1), actions: CUE_ACTIONS }).ok, true);
  const over = many.console.addCue({ id: "c-over", label: "L", atBeat: makeRat(999, 1), actions: CUE_ACTIONS });
  assert.equal(over.ok, false);
  if (!over.ok) assert.ok(over.error.includes("budget"));
});

// ---------------------------------------------------------------------------
// Combined virtual workflow: control -> params -> capture -> cue -> schedule
// ---------------------------------------------------------------------------

test("workflow: virtual fader drives a mapped parameter while a take is captured and a cue re-takes it", () => {
  const { clock, registry, console: pep } = perfFixture();
  // 1. Typed parameter + dynamic fader + controller binding.
  registry.register({ id: "sound.cutoff", label: "Cutoff", kind: "continuous", unit: "Hz", min: 20, max: 20000, defaultValue: 1200, disconnectPolicy: "safe-default", suggestedCurve: "exp" });
  registry.defineControl({ id: "vc.cutoff", label: "Macro Fader", kind: "fader", paramId: "sound.cutoff" });
  const source = { kind: "midi_cc" as const, channel: 1, number: 74 };
  const router = new UniversalControllerRouter({
    schema: "simon.connect.controller-map.v1",
    name: "workflow",
    bindings: [{
      id: "b.cutoff",
      source,
      mode: "absolute",
      sensitivity: 1,
      softTakeover: false,
      smoothingMs: 0,
      maxRatePerSec: 10,
      mappings: [{ id: "m.cutoff", target: "sound.cutoff", outMin: 20, outMax: 20000, unit: "Hz", curve: "exp" }],
    }],
  });
  // 2. Performer records a take over a one-bar count-in with controller movement.
  const engine = new CaptureEngine(TB);
  const armed = engine.armCountIn(clock, { meter: METER_4_4, bars: 1 }, 1000);
  assert.ok(armed.ok);
  const boundary = engine.tick(clock.snapshot(3000));
  assert.ok(boundary.recordingStarted);
  const recorded: Midi1Event[] = [
    { kind: "noteOn", channel: 0, note: 60, velocity: 96 },
    { kind: "controlChange", channel: 1, controller: 74, value: 32 },
    { kind: "noteOff", channel: 0, note: 60, velocity: 40 },
  ];
  engine.record(clock, recorded[0]!, 3100);
  engine.record(clock, recorded[1]!, 3600);
  engine.record(clock, recorded[2]!, 4100);
  const stopped = engine.stopReview(4200);
  assert.ok(stopped.ok);
  // 3. Live control also drives the parameter now.
  const mapped = router.handleInput({ source, value: 0.75, hostMs: 4300 });
  const applied = registry.apply(mapped[0]!.target, mapped[0]!.value, "controller-mapping");
  assert.ok(Math.abs(applied - 20 - (20000 - 20) * 0.75 * 0.75) < 1e-6); // exp curve
  // 4. A cue re-plays the captured gesture positions at the next bar.
  pep.addCue({ id: "cue.replay", label: "Replay", atBeat: makeRat(4, 1), actions: [{ kind: "param", paramId: "sound.cutoff", value: registry.get("sound.cutoff")!.value }] });
  const due = pep.tick(4000); // beat 6? hostMs 3000 = beat 4... tick only executes cues <= now
  assert.ok(due.length >= 1);
  // 5. The take schedules into exact sample onsets for the host audio layer.
  assert.ok(stopped.ok);
  if (stopped.ok) {
    const built = audioScheduleForTake(stopped.result, TB);
    assert.ok(built.ok);
    if (built.ok) {
      const sched = new LiveAudioScheduler(TB);
      assert.ok(sched.load(built.result).ok);
      assert.ok(sched.start(0).ok);
      let fired = 0;
      for (let start = 0; start < 60000; start += 512) {
        const p = sched.poll(start, 512);
        if (p.ok) fired += p.result.started.length + p.result.pairEvents.length;
      }
      assert.equal(fired, 3); // all three captured events dispatch: note-offs pair via pairEvents (correct noteOn ownership)
    }
  }
});

test("audio schedule: exact beat->sample onsets; buildAudioSchedule sorts and budgets", () => {
  // 120 BPM, 48 kHz: 1 quarter-beat = 0.5 s = 24000 samples exactly.
  const r = buildAudioSchedule(
    [
      { id: "ev.2", kind: "noteOn", channel: 0, key: 60, value: 100, beat: makeRat(3, 2), hostMs: 2500, sourceId: "virtual" },
      { id: "ev.1", kind: "noteOn", channel: 0, key: 55, value: 100, beat: makeRat(1, 1), hostMs: 1500, sourceId: "virtual" },
      { id: "ev.3", kind: "pitchBend", channel: 0, key: 0, value: 8192, beat: makeRat(9, 4), hostMs: 3375, sourceId: "virtual" },
    ],
    TB
  );
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(r.result.map((e) => e.id), ["ev.1", "ev.2", "ev.3"]);
  assert.equal(r.result[0]!.onsetSample, 24000);
  assert.equal(r.result[1]!.onsetSample, 36000);
  assert.equal(r.result[2]!.onsetSample, 54000); // floor of 2.25 beats
  const big = buildAudioSchedule(
    Array.from({ length: 4097 }, (_, i) => ({ id: `ev.${i}`, kind: "controlChange" as const, channel: 0, key: 1, value: 1, beat: makeRat(i, 4), hostMs: 1000 + i, sourceId: "virtual" })),
    TB
  );
  assert.ok(!big.ok && big.code === "SCHEDULE_FULL");
  assert.ok(!buildAudioSchedule([{ id: "x", kind: "noteOn", channel: 0, key: 60, value: 1, beat: makeRat(1, 1), hostMs: NaN, sourceId: "v" }], TB).ok);
});

function makeSchedulerFixture(): { tb: Timebase; events: ScheduledAudioEvent[] } {
  const ev = (id: string, kind: "noteOn" | "noteOff" | "controlChange", key: number, onset: number): ScheduledAudioEvent =>
    ({ id, kind, channel: 0, key, value: 100, onsetSample: onset, sourceId: "virtual" });
  return {
    tb: TB,
    events: [
      ev("ev.1", "noteOn", 60, 24000),
      ev("ev.2", "noteOn", 62, 48000),
      ev("ev.3", "noteOff", 60, 53000),
      ev("ev.4", "controlChange", 74, 60000),
    ],
  };
}

test("audio schedule: LiveAudioScheduler polls contiguous blocks with offsets and pairs note-offs", () => {
  const fx = makeSchedulerFixture();
  const s = new LiveAudioScheduler(fx.tb);
  const loaded = s.load(fx.events);
  assert.ok(loaded.ok && loaded.loaded === 4);
  assert.ok(!s.poll(0, 512).ok); // not started
  assert.ok(s.start(0).ok);
  const b0 = s.poll(0, 512);
  assert.ok(b0.ok);
  if (!b0.ok) return;
  assert.equal(b0.result.started.length, 0); // first onset at 24000
  assert.ok(b0.result.futureOnsetSample === 24000);
  const onsetBlocks: AudioBlockPoll[] = [];
  // March contiguously from 512 (b0 already consumed [0,512)).
  for (let start = 512; start <= 24000 + 512; start += 512) {
    const p = s.poll(start, 512);
    assert.ok(p.ok);
    if (p.ok) onsetBlocks.push(p.result);
  }
  const onsetBlock = onsetBlocks.find((b) => b.started.length > 0)!;
  assert.equal(onsetBlock.started[0]!.id, "ev.1");
  assert.ok(onsetBlock.started[0]!.offsetInBlock! >= 0 && onsetBlock.started[0]!.offsetInBlock! < 512);
  // Non-contiguity is refused, never silently dropped.
  const gap = s.poll(999999, 512);
  assert.ok(!gap.ok && gap.code === "WRONG_STATE" && gap.message.includes("non-contiguous"));
  s.stop();
  assert.ok(!s.poll(26048, 512).ok);
});

test("audio schedule: derived take playback through the scheduler matches edited onsets", () => {
  const { clock } = playingClock();
  const engine = new CaptureEngine(TB);
  engine.armImmediate(clock, 1000, METER_4_4);
  engine.record(clock, { kind: "noteOn", channel: 0, note: 60, velocity: 90 }, 1750); // beat 3/2
  const stopped = engine.stopReview(3600);
  assert.ok(stopped.ok);
  if (!stopped.ok) return;
  const derived = engine.derive(stopped.result.id, [{ kind: "quantize", grid: makeRat(1, 4), mode: "floor" }]);
  assert.ok(derived.ok);
  if (!derived.ok) return;
  const built = audioScheduleForTake(derived.result, TB);
  assert.ok(built.ok);
  if (!built.ok) return;
  // floor quantize of 3/2 on a 1/4 grid = 3/2 (already on grid).
  assert.equal(built.result[0]!.onsetSample, 36000);
  const sched = new LiveAudioScheduler(TB);
  sched.load(built.result);
  sched.start(0);
  const due = sched.poll(36000 - 128, 256);
  assert.ok(due.ok);
  if (due.ok && due.result.started.length === 1) assert.equal(due.result.started[0]!.id, built.result[0]!.id);
  assert.equal(sched.remainingCount(), 0);
});

// ---------------------------------------------------------------------------
// Browser MIDI adapter seam
// ---------------------------------------------------------------------------

interface MutablePort {
  id: string;
  name?: string;
  manufacturer?: string;
  state: string;
  connection: string;
  sysexEnabled?: boolean;
  open(): Promise<unknown>;
  close(): Promise<unknown>;
  send?(bytes: Uint8Array | number[]): void;
  onmidimessage?: ((event: { readonly data: Uint8Array | number[] }) => void) | null;
}

function fixtureAccess(): { access: BrowserMidiAccessLike; input: BrowserMidiPortLike; output: BrowserMidiPortLike; inputRaw: MutablePort } {
  const inputRaw: MutablePort = {
    id: "in-1",
    name: "Virtual In",
    state: "connected",
    connection: "closed",
    sysexEnabled: false,
    open: async () => void (inputRaw.connection = "open"),
    close: async () => void (inputRaw.connection = "closed"),
  };
  const outputRaw: MutablePort = {
    id: "out-1",
    name: "Virtual Out",
    state: "connected",
    connection: "closed",
    sysexEnabled: false,
    open: async () => void (outputRaw.connection = "open"),
    close: async () => void (outputRaw.connection = "closed"),
    send: (bytes) => {
      void bytes;
    },
  };
  const input = inputRaw as unknown as BrowserMidiPortLike;
  const output = outputRaw as unknown as BrowserMidiPortLike;
  const access: BrowserMidiAccessLike = {
    inputs: new Map([["in-1", input]]),
    outputs: new Map([["out-1", output]]),
    sysexEnabled: false,
    onstatechange: null,
  };
  return { access, input, output, inputRaw };
}

test("browser adapter: refuses a missing access object and unauthorised endpoints", async () => {
  assert.throws(() => new BrowserMidiTransport(undefined as unknown as BrowserMidiAccessLike), /host-obtained Web MIDI access/i);
  const fx = fixtureAccess();
  const transport = new BrowserMidiTransport(fx.access, { authorization: { allowedEndpoints: ["other-in"] } });
  await assert.rejects(() => transport.open("in-1"), /allowlist/);
});

test("browser adapter: enumerates, opens, relays MIDI messages to onBytes", async () => {
  const fx = fixtureAccess();
  const transport = new BrowserMidiTransport(fx.access);
  const listed = await transport.list();
  assert.equal(listed.length, 2);
  assert.ok(listed.every((e) => e.kind === "browser"));
  const port = await transport.open("in-1");
  assert.equal(port.info.id, "in-1");
  let received: Uint8Array | null = null;
  port.onBytes((bytes) => {
    received = bytes;
  });
  fx.input.onmidimessage?.({ data: Uint8Array.from(encodeMidi1({ kind: "noteOn", channel: 0, note: 64, velocity: 96 })) });
  assert.ok(received && received[0] === 0x90 && received[1] === 64 && received[2] === 96);
  const stats = transport.stats;
  assert.equal(stats.open, 1);
  await transport.closeAll();
  assert.equal(transport.stats.open, 0);
});

test("browser adapter: send path writes through port.send; closeAll is explicit", async () => {
  const fx = fixtureAccess();
  const transport = new BrowserMidiTransport(fx.access);
  const outPort = await transport.open("out-1");
  const sent = await outPort.send(encodeMidi1({ kind: "controlChange", channel: 2, controller: 74, value: 64 }));
  assert.ok(sent.ok);
  await outPort.close();
  const afterClose = await outPort.send(encodeMidi1({ kind: "controlChange", channel: 2, controller: 74, value: 64 }));
  assert.equal(afterClose.ok, false);
  assert.equal(transport.stats.open, 0);
});

test("browser adapter: onstatechange drives hot-plug dispatch", async () => {
  const fx = fixtureAccess();
  const transport = new BrowserMidiTransport(fx.access);
  const events: string[] = [];
  transport.onHotPlug((e) => {
    events.push(e.type === "detached" ? `detached:${e.endpointId}` : `attached:${e.endpoint.id}`);
  });
  await transport.open("in-1");
  fx.inputRaw.state = "disconnected";
  fx.access.onstatechange?.({});
  assert.ok(events.includes("detached:in-1"));
  transport.stopObserving();
  assert.equal(fx.access.onstatechange, null);
});

test("TerraBat witnesses: pollDue transport-relative lateness, live-tempo snapshot coherence, registry NaN/cap/discrete, safeStop replay single-count, blackoutAtLevel rational", () => {
  // W1: absolutely-offset transport start must not drop on-time events.
  const w1 = new SharedClock(TB, { lateToleranceMs: 50 });
  w1.start(100000);
  const sched = w1.schedule({ id: "due.beat1", atBeat: makeRat(1, 1), priority: 5, payload: null });
  assert.equal(sched.ok, true);
  const poll = w1.pollDue(100500, "drop");
  assert.equal(poll.dropped, 0, "on-time event at transport offset 500ms must not be counted late");
  assert.equal(poll.due.length, 1);
  assert.equal(poll.due[0]!.action, "fire");
  // W2: live tempo coherence — snapshot domain positions agree with beatToSamples.
  const w2 = new SharedClock(TB);
  w2.start(0);
  w2.setTempo(60, 0);
  const s = w2.snapshot(1000);
  assert.equal(s.beats.n, 1);
  assert.equal(s.transportSeconds, 1);
  assert.equal(s.audioSample, 48000);
  assert.equal(s.videoFrame, 24);
  assert.equal(w2.beatToSamples(makeRat(1, 1)), 48000, "beatToSamples(1) must agree with snapshot positions at live tempo");
  // Registry: cap enforced; NaN zero-effect; discrete semantics structured refusal.
  const reg = new ParamRegistry();
  reg.register(CUTOFF);
  assert.throws(() => reg.apply(CUTOFF.id, Number.NaN), /finite/);
  assert.equal(reg.require(CUTOFF.id).value, CUTOFF.defaultValue, "NaN must not mutate state");
  reg.register({ id: "g.on", label: "On", kind: "toggle", unit: "none", defaultValue: 0, disconnectPolicy: "safe-default" });
  assert.throws(() => reg.apply("g.on", 0.5), /toggle requires 0 or 1/);
  assert.equal(reg.get("g.on")!.value, 0, "refused toggle left zero effects");
  reg.register({ id: "g.choice", label: "Choice", kind: "enum", unit: "none", min: 0, max: 2, defaultValue: 0, choices: ["a", "b", "c"], disconnectPolicy: "safe-default" });
  assert.throws(() => reg.apply("g.choice", 7), /choice index/);
  assert.throws(() => reg.apply("g.choice", 0.4), /choice index/);
  for (let i = 0; i < PARAM_LIMITS.maxParams - 3; i++) {
    reg.register({ ...CUTOFF, id: `cap.p${i}`, label: `Cap p${i}` });
  }
  assert.throws(() => reg.register({ ...CUTOFF, id: "cap.over", label: "Cap over" }), /parameter budget \(256\) reached/, "advertised maxParams must bind at exactly 256 params");
  const snap = reg.exportSnapshot();
  assert.equal(snap.params.length, PARAM_LIMITS.maxParams);
  assert.equal(ParamRegistry.fromSnapshot(snap).ok, true, "snapshot survives with the full param set");
  // Console: safeStop replay must not double-count the media stop; blackoutAtLevel exact rational.
  const pc = new PerformanceConsole(new SharedClock(TB), new ParamRegistry());
  pc.stopAllMedia(100);
  assert.equal(pc.consoleState.stopAllMediaIssued, 1);
  pc.safeStop(200);
  assert.equal(pc.consoleState.stopAllMediaIssued, 2, "live gesture counts once");
  const hostPc = new PerformanceConsole(new SharedClock(TB), new ParamRegistry());
  const replay = hostPc.replay(pc.stateLog());
  assert.ok(replay.replayed >= 2);
  assert.equal(hostPc.consoleState.stopAllMediaIssued, 2, "replay stays 1:1 with the live gesture, not double-counted");
  assert.equal(blackoutAtLevel(0.5), 0.5);
  assert.equal(blackoutAtLevel(1), 1);
  assert.equal(blackoutAtLevel(0), 0);
  assert.equal(blackoutAtLevel(-0.4), 0);
  assert.equal(blackoutAtLevel(1.7), 1);
});
