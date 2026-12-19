// SIMON-BABY-MATHS-002 batch 5 tests: beat-domain sampling. Independent
// oracles only: every expected value is recomputed from hand arithmetic on
// hand-built control signals, never by replaying the module's own logic.
// The step-fold expectations mirror the semantics string Music's fold
// exports declare for gfx.event_fold_value, as a cross-lane contract.
import test from "node:test";
import assert from "node:assert/strict";

import {
  sampleAtBeats,
  beatSeconds,
  BEAT_LIMITS,
  type ControlSignalV1,
  type Rational,
} from "../src/baby/maths/index.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean =>
  e instanceof DataBoundaryError && e.code === code;

// hand-built host signal: x = t on 0.5..2.5 with envelope 1 (no generator code)
const mk = (first: number): ControlSignalV1 =>
  ({
    kind: "baby.maths.control-signal.v1",
    generator: "hand-ramp",
    precision: "approximate",
    sampleRateHz: 1,
    method: "hand-built test fixture: x equals t",
    control: [
      { t: first + 0, x: first + 0, envelope: 1 },
      { t: first + 1, x: first + 1, envelope: 1 },
      { t: first + 2, x: first + 2, envelope: 1 },
    ],
  }) as unknown as ControlSignalV1;

const tempo: Rational = { n: 60, d: 1 }; // 60 bpm: one beat = one second

test("T1: linear-interp probes hit exact points and midpoints by hand", () => {
  const sig = mk(0.5); // points at t = 0.5, 1.5, 2.5 with x = t
  const out = sampleAtBeats(sig, {
    tempoBpm: tempo,
    beats: [
      { n: 1, d: 2 }, // t = 0.5 -> exact point, x = 0.5
      { n: 3, d: 2 }, // t = 1.5 -> exact point, x = 1.5
      { n: 1, d: 1 }, // t = 1.0 -> midpoint of (0.5, 1.5): x = 1.0
      { n: 721, d: 480 }, // t = 721/480 = 1.5020833..: x = t by hand
    ],
  });
  assert.equal(out.kind, "baby.maths.beat-samples.v1");
  assert.equal(out.mode, "linear-interp");
  assert.equal(out.secondsPerBeat, 1);
  assert.equal(out.probes.length, 4);
  const [p0, p1, p2, p3] = [out.probes[0]!, out.probes[1]!, out.probes[2]!, out.probes[3]!];
  assert.equal(p0.x, 0.5);
  assert.ok(!p0.clamped);
  assert.equal(p1.x, 1.5);
  assert.equal(p2.x, 1);
  // midpoint by hand: x = 0.5 + (1.5 - 0.5) * ((1.0 - 0.5) / (1.5 - 0.5))
  assert.equal(p3.x, 721 / 480);
  assert.equal(p3.beat.d, 480); // exact rational echo survives the probe
});

test("T2: linear-interp clamps outside the span and flags it", () => {
  const sig = mk(0.5); // span 0.5..2.5
  const out = sampleAtBeats(sig, {
    tempoBpm: tempo,
    beats: [
      { n: 0, d: 1 }, // t = 0 before first point
      { n: 4, d: 1 }, // t = 4 after last point
    ],
  });
  assert.ok(out.probes[0]!.clamped, "before the span is a held endpoint");
  assert.equal(out.probes[0]!.x, 0.5);
  assert.ok(out.probes[1]!.clamped, "past the end is a held endpoint");
  assert.equal(out.probes[1]!.x, 2.5);
});

test("T3: step-fold matches the gfx.event_fold_value semantics", () => {
  const sig = mk(0.5); // points (0.5,0.5), (1.5,1.5), (2.5,2.5)
  const out = sampleAtBeats(sig, {
    tempoBpm: tempo,
    mode: "step-fold",
    beats: [
      { n: 0, d: 1 }, // t = 0: BEFORE the first point -> value 0 (fold rule)
      { n: 1, d: 1 }, // t = 1.0: last at-or-before is t = 0.5 -> x = 0.5
      { n: 3, d: 2 }, // t = 1.5: exact hit -> x = 1.5
      { n: 9, d: 4 }, // t = 2.25: last at-or-before is t = 1.5 -> x = 1.5
      { n: 10, d: 1 }, // t = 10: last point holds, semantics not clamp
    ],
  });
  assert.equal(out.mode, "step-fold");
  const xs = out.probes.map((p) => p.x);
  assert.deepEqual(xs, [0, 0.5, 1.5, 1.5, 2.5]);
  for (const p of out.probes) assert.ok(!p.clamped, "fold semantics, never clamped flags");
  assert.ok(out.method.includes("gfx.event_fold_value"), "method cites the cross-lane contract");
});

test("T4: beat seconds, t-honesty and -0 handling", () => {
  assert.equal(beatSeconds({ n: 98, d: 1 }), 60 / 98);
  assert.equal(beatSeconds({ n: 60, d: 1 }), 1);
  // half tempo doubles the beat: exact rational clock
  assert.equal(beatSeconds({ n: 30, d: 1 }), 2);
  const sig = mk(0);
  const out = sampleAtBeats(sig, { tempoBpm: { n: 98, d: 1 }, beats: [{ n: 0, d: 1 }] });
  assert.ok(!Object.is(out.probes[0]!.t, -0));
  assert.equal(out.probes[0]!.t, 0);
  const micro = sampleAtBeats(sig, {
    tempoBpm: { n: 98, d: 1 },
    beats: [{ n: 14779, d: 480 }], // Music-style micro-timed beat
  });
  const tExpected = (14779 / 480) * (60 / 98);
  assert.equal(micro.probes[0]!.t, tExpected); // same double arithmetic, stated honestly
  assert.ok(micro.probes[0]!.clamped, "beyond a 3-point 0..2 fixture is a held endpoint");
});

test("T5: refusal matrix — validation happens before any probe", () => {
  const sig = mk(0.5);
  const attempts: Array<[string, () => unknown]> = [
    ["non-integer n", () => sampleAtBeats(sig, { tempoBpm: tempo, beats: [{ n: 1.5, d: 2 }] as unknown as Rational[] })],
    ["zero d", () => sampleAtBeats(sig, { tempoBpm: tempo, beats: [{ n: 1, d: 0 }] })],
    ["negative beat", () => sampleAtBeats(sig, { tempoBpm: tempo, beats: [{ n: -1, d: 2 }] })],
    ["beat not an object", () => sampleAtBeats(sig, { tempoBpm: tempo, beats: [3 as unknown as Rational] })],
    ["empty beats", () => sampleAtBeats(sig, { tempoBpm: tempo, beats: [] })],
    ["too many beats", () => sampleAtBeats(sig, { tempoBpm: tempo, beats: Array.from({ length: BEAT_LIMITS.maxProbes + 1 }, () => ({ n: 1, d: 1 })) })],
    ["bad mode", () => sampleAtBeats(sig, { tempoBpm: tempo, beats: [{ n: 1, d: 1 }], mode: "smooth" as never })],
    ["zero tempo", () => sampleAtBeats(sig, { tempoBpm: { n: 0, d: 1 }, beats: [{ n: 1, d: 1 }] })],
    ["wrong kind", () => sampleAtBeats({ kind: "nope" } as unknown as ControlSignalV1, { tempoBpm: tempo, beats: [{ n: 1, d: 1 }] })],
    ["empty control", () => sampleAtBeats({ kind: "baby.maths.control-signal.v1", control: [] } as unknown as ControlSignalV1, { tempoBpm: tempo, beats: [{ n: 1, d: 1 }] })],
  ];
  const codes = ["BAD_BEAT", "BAD_BEAT", "RANGE", "BAD_BEAT", "BAD_COUNT", "BAD_COUNT", "BAD_MODE", "RANGE", "BAD_INPUT", "EMPTY"];
  for (let i = 0; i < attempts.length; i++) {
    assert.throws(attempts[i]![1], throwsCode(codes[i]!), attempts[i]![0]);
  }
  // non-finite control point refuses the record before any probe
  const bad = {
    kind: "baby.maths.control-signal.v1",
    control: [
      { t: 0, x: Number.NaN, envelope: 1 },
      { t: 1, x: 1, envelope: 1 },
    ],
  } as unknown as ControlSignalV1;
  assert.throws(() => sampleAtBeats(bad, { tempoBpm: tempo, beats: [{ n: 1, d: 1 }] }), throwsCode("NON_FINITE"));
  // non-increasing t refuses (host-fed curve must be a function of t)
  const flat = {
    kind: "baby.maths.control-signal.v1",
    control: [
      { t: 1, x: 0, envelope: 1 },
      { t: 1, x: 1, envelope: 1 },
    ],
  } as unknown as ControlSignalV1;
  assert.throws(() => sampleAtBeats(flat, { tempoBpm: tempo, beats: [{ n: 1, d: 1 }] }), throwsCode("BAD_INPUT"));
  // non-numeric envelope refuses as BAD_INPUT
  const strEnv = {
    kind: "baby.maths.control-signal.v1",
    control: [
      { t: 0, x: 0, envelope: "1" },
      { t: 1, x: 1, envelope: 1 },
    ],
  } as unknown as ControlSignalV1;
  assert.throws(() => sampleAtBeats(strEnv, { tempoBpm: tempo, beats: [{ n: 1, d: 1 }] }), throwsCode("BAD_INPUT"));
});

test("T6: JSON round-trip and determinism", () => {
  const sig = mk(0.5);
  const beats: Rational[] = [{ n: 1, d: 2 }, { n: 5, d: 3 }, { n: 721, d: 480 }];
  const a = sampleAtBeats(sig, { tempoBpm: tempo, beats });
  const b = sampleAtBeats(sig, { tempoBpm: tempo, beats });
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  const back = JSON.parse(JSON.stringify(a)) as typeof a;
  assert.deepEqual(back.probes, a.probes);
  assert.equal(back.note, a.note);
  assert.equal(back.tempoBpm.n, 60);
  assert.ok(back.note.includes("approximate"), "note states the precision honestly");
});
