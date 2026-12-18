/*
 * SIMON-BABY-GRAPHICS-001 — Timebase-aligned animation tests: exact
 * rational beat->frame conversion, beat-domain keyframes (rhythm-driven
 * animation for baby.sound / baby.connect signals), bounded frame windows.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { DataBoundaryError } from "../src/core/data.js";
import type { SimonValue, PureFnContext } from "../src/core/types.js";
import { ANIMATION_FUNCTIONS } from "../src/baby/graphics/animation.js";

const ctx = {} as PureFnContext;
function call(name: string, args: SimonValue[]): SimonValue {
  const f = ANIMATION_FUNCTIONS.find((x) => x.name === name);
  assert.ok(f, `missing ${name}`);
  return f!.impl(args, ctx);
}

const R = (n: number, d: number) => ({ n, d }) as unknown as SimonValue;
const TEMPO_120 = R(120, 1);

test("baby.graphics timeline: beat->frame is exact rational conversion", () => {
  // 120 bpm => 1 quarter-beat = 0.5 s => at 24 fps one beat = 12 frames
  assert.equal(call("gfx.beat_to_frame", [R(1, 1), TEMPO_120, 24]), 12);
  assert.equal(call("gfx.beat_to_frame", [R(4, 1), TEMPO_120, 24]), 48);
  assert.equal(call("gfx.beat_to_frame", [R(0, 1), TEMPO_120, 24]), 0);
  // fractional beat with a non-power-of-two denominator: exact to float division
  const f = call("gfx.beat_to_frame", [R(1, 7), TEMPO_120, 24]) as number;
  assert.ok(Math.abs(f - 12 / 7) < 1e-12, `got ${f}`);
  // 90 bpm (3/2) cross-check: beat 2 = 4/3 s = 32 frames at 24 fps
  assert.equal(call("gfx.beat_to_frame", [R(2, 1), R(90, 1), 24]), 32);
  // determinism
  assert.equal(call("gfx.beat_to_frame", [R(1, 7), TEMPO_120, 24]), f);
});

test("baby.graphics timeline: beat keyframes agree with frame keyframes at equivalent positions", () => {
  const beatKeys = [
    { beat: R(0, 1), value: 0, ease: "linear" },
    { beat: R(4, 1), value: 1, ease: "linear" },
  ] as unknown as SimonValue;
  const frameKeys = [
    { frame: 0, value: 0, ease: "linear" },
    { frame: 48, value: 1, ease: "linear" },
  ] as unknown as SimonValue;
  for (const [beat, frame] of [[R(2, 1), 24], [R(1, 1), 12], [R(3, 2), 18], [R(0, 1), 0]] as Array<[SimonValue, number]>) {
    const bv = call("gfx.beat_keyframe_value", [beatKeys, TEMPO_120, 24, beat]) as number;
    const fv = call("gfx.keyframe_value", [frameKeys, frame]) as number;
    assert.ok(Math.abs(bv - fv) < 1e-12, `beat ${JSON.stringify(beat)}: ${bv} vs ${fv}`);
  }
  // cosine ease semantics carry over
  const cosKeys = [
    { beat: R(0, 1), value: 0, ease: "cosine" },
    { beat: R(4, 1), value: 1, ease: "linear" },
  ] as unknown as SimonValue;
  const mid = call("gfx.beat_keyframe_value", [cosKeys, TEMPO_120, 24, R(2, 1)]) as number;
  assert.ok(Math.abs(mid - 0.5) < 1e-12, `cosine midpoint, got ${mid}`);
  // clamping outside the key range
  assert.equal(call("gfx.beat_keyframe_value", [beatKeys, TEMPO_120, 24, R(99, 1)]), 1);
  assert.equal(call("gfx.beat_keyframe_value", [beatKeys, TEMPO_120, 24, R(0, 1)]), 0);
  // replay determinism
  assert.equal(call("gfx.beat_keyframe_value", [beatKeys, TEMPO_120, 24, R(2, 1)]), 0.5);
});

test("baby.graphics timeline: frame windows are half-open and rounded up", () => {
  assert.equal(call("gfx.frames_for_beats", [R(4, 1), TEMPO_120, 24]), 48); // 2 s exactly
  assert.equal(call("gfx.frames_for_beats", [R(1, 3), TEMPO_120, 24]), 4); // 1/6 s = 4 frames exactly
  assert.equal(call("gfx.frames_for_beats", [R(1, 7), TEMPO_120, 24]), 2); // 12/7 frames rounds up
  assert.equal(call("gfx.frames_for_beats", [R(1, 1), R(180, 1), 60]), 20); // beat = 1/3 s = 20 frames
});

test("baby.graphics timeline: refusals are clean and deterministic", () => {
  // negative beat refused by our guard
  assert.throws(() => call("gfx.beat_to_frame", [R(-1, 1), TEMPO_120, 24]), DataBoundaryError);
  // fps out of range refused
  assert.throws(() => call("gfx.beat_to_frame", [R(1, 1), TEMPO_120, 0]), DataBoundaryError);
  assert.throws(() => call("gfx.beat_to_frame", [R(1, 1), TEMPO_120, 999]), DataBoundaryError);
  assert.throws(() => call("gfx.frames_for_beats", [R(1, 1), TEMPO_120, -5]), DataBoundaryError);
  // non-positive span refused
  assert.throws(() => call("gfx.frames_for_beats", [R(0, 1), TEMPO_120, 24]), DataBoundaryError);
  // malformed rationals refused (degenerate denominator / non-canonical)
  assert.throws(() => call("gfx.beat_to_frame", [R(1, 0), TEMPO_120, 24]));
  assert.throws(() => call("gfx.beat_to_frame", [R(1, 1), R(0, 1), 24]));
  // bad ease and oversized key lists refused
  const badKeys = [{ beat: R(0, 1), value: 0, ease: "bounce" }] as unknown as SimonValue;
  assert.throws(() => call("gfx.beat_keyframe_value", [badKeys, TEMPO_120, 24, R(1, 1)]), DataBoundaryError);
  const many = Array.from({ length: 257 }, (_, i) => ({ beat: R(i, 1), value: i, ease: "linear" })) as unknown as SimonValue;
  assert.throws(() => call("gfx.beat_keyframe_value", [many, TEMPO_120, 24, R(0, 1)]), DataBoundaryError);
});
test("baby.graphics timeline: event fold carries onset/velocity semantics (Pi Music interop)", () => {
  const events = [
    { beat: R(0, 1), value: 0.2 },
    { beat: R(2, 1), value: 0.9 },
    { beat: R(4, 1), value: 0.5 },
  ] as unknown as SimonValue;
  const fold = (beat: SimonValue) => call("gfx.event_fold_value", [events, TEMPO_120, 24, beat]);
  assert.equal(fold(R(0, 1)), 0.2); // first event exactly at query
  assert.equal(fold(R(1, 1)), 0.2); // holds between events
  assert.equal(fold(R(3, 1)), 0.9);
  assert.equal(fold(R(19, 48)), 0.2); // swing/microtiming onset 19/48 beats (Pi Music interop, canonical)
  assert.equal(fold(R(5, 1)), 0.5);
  assert.equal(fold(R(99, 1)), 0.5); // clamps to the last event
  // 0 before the first event
  const late = [{ beat: R(2, 1), value: 0.7 }] as unknown as SimonValue;
  assert.equal(call("gfx.event_fold_value", [late, TEMPO_120, 24, R(1, 1)]), 0);
  // ties at the same beat: later event wins
  const tied = [
    { beat: R(1, 1), value: 0.3 },
    { beat: R(1, 1), value: 0.8 },
  ] as unknown as SimonValue;
  assert.equal(call("gfx.event_fold_value", [tied, TEMPO_120, 24, R(1, 1)]), 0.8);
  // replay determinism + refusals
  assert.equal(fold(R(3, 1)), 0.9);
  assert.throws(() => call("gfx.event_fold_value", [events, TEMPO_120, 24, R(-1, 1)]), DataBoundaryError);
  const many = Array.from({ length: 1025 }, (_, i) => ({ beat: R(i, 1), value: i })) as unknown as SimonValue;
  assert.throws(() => call("gfx.event_fold_value", [many, TEMPO_120, 24, R(0, 1)]), DataBoundaryError);
});
