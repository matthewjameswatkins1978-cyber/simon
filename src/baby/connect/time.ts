/**
 * Simon Baby Connect — shared rational time surface.
 *
 * Exact rational conversions over the shared `Timebase`; integer domains
 * (samples, frames, steps, ticks) round explicitly ("floor" default, "round"
 * opt-in) and never silently. No real-time claims; offline determinism only.
 *
 * Browser + Node pure (zero node:*, eval, Function, runtime dependencies).
 */

import {
  assertCanonicalRat,
  assertPositiveRat,
  makeRat,
  mulRat,
  ratToTicks,
  type RatValue,
  safeMulInt,
} from "../../core/rational.js";
import {
  barBeatToQuarterBeats,
  frameCountForHalfOpenWindow,
  quarterBeatsToSeconds,
  secondsToFrameIndex,
  secondsToSampleIndex,
  validateTimebase,
  type TimeMeter,
  type Timebase,
} from "../shared/index.js";

export type TimeUnit = "bar_beat" | "beat" | "sec" | "ms" | "tick" | "sample" | "frame" | "step";
export type Rounding = "floor" | "round";

export function timebaseOrThrow(tb: Timebase): Timebase {
  return validateTimebase(tb);
}

/** 1-based (bar, beatInBar) -> exact rational quarter-note beats. */
export function barsBeatsToBeats(bar: number, beatInBar: number, meter: TimeMeter): RatValue {
  return barBeatToQuarterBeats(bar, beatInBar, meter);
}

/** Quarter-note beats -> exact rational seconds at the timebase tempo. */
export function beatsToSeconds(beats: RatValue, tb: Timebase): RatValue {
  return quarterBeatsToSeconds(assertCanonicalRat(beats), tb.tempoBpm);
}

/** Exact rational seconds -> quarter-note beats at the timebase tempo. */
export function secondsToBeats(sec: RatValue, tb: Timebase): RatValue {
  const s = assertCanonicalRat(sec);
  const bpm = assertPositiveRat(tb.tempoBpm);
  // beats = sec * bpm / 60  ->  mulRat(s, { n: bpm.n, d: bpm.d * 60 })
  return mulRat(s, makeRat(bpm.n, safeMulInt(bpm.d, 60)));
}

/** Quarter-note beats -> exact tick count (rejects inexact: INEXACT_TICK_CONVERSION). */
export function beatsToTicks(beats: RatValue, tb: Timebase): number {
  return ratToTicks(assertCanonicalRat(beats), tb.ppq);
}

export function secondsToSamples(sec: RatValue, tb: Timebase, rounding: Rounding = "floor"): number {
  return secondsToSampleIndex(assertCanonicalRat(sec), tb.sampleRate, rounding);
}

export function secondsToFrames(sec: RatValue, tb: Timebase, rounding: Rounding = "floor"): number {
  return secondsToFrameIndex(assertCanonicalRat(sec), tb.fps, rounding);
}

export function secondsToSteps(sec: RatValue, stepRateHz: number, rounding: Rounding = "floor"): number {
  if (!Number.isFinite(stepRateHz) || stepRateHz <= 0) {
    throw new Error(`INVALID_TIMEBASE: stepRateHz must be positive finite, got ${stepRateHz}`);
  }
  const s = assertCanonicalRat(sec);
  if (s.n < 0) throw new Error("NEGATIVE_TIME: seconds cannot be negative");
  const num = safeMulInt(s.n, Math.round(stepRateHz * 1e6));
  const den = safeMulInt(s.d, 1e6);
  return rounding === "round" ? Math.round(num / den) : Math.floor(num / den);
}

/** Exact frame count on half-open [start, end): 8s @ 24fps = 192 frames (0..191). */
export function frameCountForWindow(durationSec: RatValue, tb: Timebase): number {
  return frameCountForHalfOpenWindow(assertCanonicalRat(durationSec), tb.fps);
}

/** Exact conversion of any time domain to rational seconds (integer domains are exact per unit). */
export function timeToSeconds(value: number | RatValue, unit: TimeUnit, tb: Timebase): RatValue {
  switch (unit) {
    case "sec":
      return typeof value === "number" ? makeRat(value, 1) : assertCanonicalRat(value);
    case "ms": {
      const v = assertCanonicalRat(typeof value === "number" ? makeRat(value, 1) : value);
      return mulRat(v, makeRat(1, 1000));
    }
    case "beat":
      return beatsToSeconds(typeof value === "number" ? makeRat(value, 1) : value, tb);
    case "bar_beat":
      throw new Error("INVALID_TIME_UNIT: 'bar_beat' needs (bar, beatInBar); use barsBeatsToBeats first");
    case "tick": {
      const ticks = typeof value === "number" ? value : NaN;
      if (!Number.isSafeInteger(ticks) || ticks < 0) {
        throw new Error(`INVALID_TIME: tick must be a non-negative safe integer, got ${String(value)}`);
      }
      return beatsToSeconds(makeRat(ticks, tb.ppq), tb);
    }
    case "sample": {
      const v = typeof value === "number" ? value : NaN;
      if (!Number.isSafeInteger(v) || v < 0) {
        throw new Error(`INVALID_TIME: sample index must be a non-negative safe integer, got ${String(value)}`);
      }
      return makeRat(v, tb.sampleRate);
    }
    case "frame": {
      const v = typeof value === "number" ? value : NaN;
      if (!Number.isSafeInteger(v) || v < 0) {
        throw new Error(`INVALID_TIME: frame index must be a non-negative safe integer, got ${String(value)}`);
      }
      return makeRat(v, tb.fps);
    }
    case "step": {
      const v = typeof value === "number" ? value : NaN;
      if (!Number.isSafeInteger(v) || v < 0 || tb.stepRateHz === undefined) {
        throw new Error(`INVALID_TIME: step index needs stepRateHz and a non-negative safe integer, got ${String(value)}`);
      }
      return makeRat(v, Math.round(tb.stepRateHz * 1e6));
    }
  }
}

/** Exact rational seconds -> a target time domain. Integer domains round explicitly. */
export function secondsToTimeUnit(
  sec: RatValue,
  unit: TimeUnit,
  tb: Timebase,
  rounding: Rounding = "floor"
): number | RatValue {
  switch (unit) {
    case "sec":
      return assertCanonicalRat(sec);
    case "ms":
      return mulRat(assertCanonicalRat(sec), makeRat(1000, 1));
    case "beat":
      return secondsToBeats(sec, tb);
    case "tick": {
      const beats = secondsToBeats(sec, tb);
      return ratToTicks(beats, tb.ppq); // refuses inexact conversions
    }
    case "sample":
      return secondsToSamples(sec, tb, rounding);
    case "frame":
      return secondsToFrames(sec, tb, rounding);
    case "step":
      return secondsToSteps(sec, tb.stepRateHz ?? NaN, rounding);
    case "bar_beat":
      throw new Error("INVALID_TIME_UNIT: 'bar_beat' output needs meter division; use secondsToBeats and divide by the meter");
  }
}
