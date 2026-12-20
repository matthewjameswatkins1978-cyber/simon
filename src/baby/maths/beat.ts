// SIMON-BABY-MATHS-002 batch 5: beat-domain sampling — bridge any frozen
// control-signal.v1 record to Music's rational clock.
//
// Music exports timing as exact rationals {n, d} (tempoBpm, fold beats down
// to {n: 14779, d: 480}), while baby.maths control channels are sampled on
// a fixed dt grid. sampleAtBeats evaluates a control signal AT EXACT RATIONAL
// BEATS — no coarser-grid interpolation is forced on anyone, and no record
// ever gets regenerated at a finer dt just to hit one event.
//
// Two modes, both explicit and both frozen into the record:
//   "linear-interp" — linear between the bracketing control points; outside
//                     the signal's span the nearest endpoint is held and the
//                     probe is flagged clamped: true.
//   "step-fold"     — the LAST control point at-or-before the beat; before
//                     the first point the value is 0. This matches the
//                     semantics Music's fold exports declare for
//                     gfx.event_fold_value ("value of last event at-or-before
//                     beat, 0 before first"), so beat-domain consumers can
//                     treat control channels and event folds uniformly.
//
// Honesty: t is computed in double arithmetic as beat × secondsPerBeat and
// the record is precision "approximate". Values are never normalised.
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no
// eval, no dynamic code generation.

import { DataBoundaryError } from "../../core/data.js";
import { CONTROL_LIMITS, type ControlPoint, type ControlSignalV1 } from "./control.js";

/** Exact rational beat position or tempo: n/d with integer n >= 0, d >= 1. */
export interface Rational {
  readonly n: number;
  readonly d: number;
}

/** Interpolation mode for beat-domain sampling. */
export type BeatMode = "linear-interp" | "step-fold";

/** One frozen beat-domain probe of a control signal. */
export interface BeatProbe {
  /** Echo of the requested rational beat; exact by construction. */
  readonly beat: Rational;
  /** beat × secondsPerBeat in double arithmetic; approximate. */
  readonly t: number;
  readonly x: number;
  readonly envelope: number;
  /** True only for linear-interp probes outside the signal span (held endpoint). */
  readonly clamped: boolean;
}

/** Frozen beat-domain sampling record. */
export interface BeatSamplesV1 {
  readonly kind: "baby.maths.beat-samples.v1";
  readonly sourceKind: "baby.maths.control-signal.v1";
  readonly generator: string;
  readonly precision: "approximate";
  readonly mode: BeatMode;
  readonly tempoBpm: Rational;
  readonly secondsPerBeat: number;
  readonly probes: readonly BeatProbe[];
  readonly method: string;
  readonly note: string;
}

/** Probe-count ceiling keeps output bounded (mirrors the control grid cap). */
export const BEAT_LIMITS = Object.freeze({
  maxProbes: CONTROL_LIMITS.maxSteps + 1,
});

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Validate a rational {n, d}: integer n >= 0, integer d >= 1. */
const needRational = (name: string, v: unknown): Rational => {
  if (typeof v === "object" && v !== null) {
    const r = v as Record<string, unknown>;
    if (isFin(r.n) && isFin(r.d)) {
      const n = r.n;
      const d = r.d;
      if (!Number.isInteger(n) || !Number.isInteger(d)) {
        fail("BAD_BEAT", `${name}.n and ${name}.d must be integers`);
      }
      if (n < 0) fail("RANGE", `${name}.n must be >= 0`);
      if (d < 1) fail("BAD_BEAT", `${name}.d must be >= 1`);
      return Object.freeze({ n, d });
    }
  }
  return fail("BAD_BEAT", `${name} must be {n, d} with finite integers n >= 0 and d >= 1`);
};

/** seconds per beat for a rational tempo in beats per minute. */
export const beatSeconds = (tempoBpm: Rational): number => {
  const tempo = needRational("tempoBpm", tempoBpm);
  if (tempo.n < 1) fail("RANGE", "tempoBpm.n must be >= 1 (zero tempo is not a clock)");
  const secPerBeat = (60 * tempo.d) / tempo.n;
  if (!Number.isFinite(secPerBeat)) fail("NON_FINITE", "tempoBpm is so small that secondsPerBeat is not finite");
  return secPerBeat;
};

interface BeatProbeValues {
  readonly x: number;
  readonly envelope: number;
  readonly clamped: boolean;
}

const validateSignal = (signal: unknown): { sig: ControlSignalV1; points: readonly ControlPoint[] } => {
  if (typeof signal !== "object" || signal === null) fail("BAD_INPUT", "signal must be a control-signal.v1 record");
  const s = signal as Record<string, unknown>;
  if (s.kind !== "baby.maths.control-signal.v1") {
    fail("BAD_INPUT", `signal.kind must be "baby.maths.control-signal.v1"`);
  }
  const control = s.control;
  if (Array.isArray(control) && control.length >= 1) {
    let prevT = -Infinity;
    for (let i = 0; i < control.length; i++) {
      const p = control[i] as Record<string, unknown>;
      const t = p.t;
      const x = p.x;
      const env = p.envelope;
      if (isFin(t) && isFin(x) && isFin(env)) {
        if (t <= prevT) {
          fail("BAD_INPUT", `signal.control[${i}].t must be strictly increasing`);
        }
        prevT = t;
        continue;
      }
      if (typeof t !== "number") fail("BAD_INPUT", `signal.control[${i}].t must be numeric`);
      if (typeof x !== "number") fail("BAD_INPUT", `signal.control[${i}].x must be numeric`);
      if (typeof env !== "number") fail("BAD_INPUT", `signal.control[${i}].envelope must be numeric`);
      fail("NON_FINITE", `signal.control[${i}] carries a non-finite t, x or envelope`);
    }
    return { sig: signal as ControlSignalV1, points: control as unknown as readonly ControlPoint[] };
  }
  return fail("EMPTY", "signal.control must be a non-empty array");
};

/** Index of the last control point with t <= probeTime (-1 when before the first). */
const lastIndexAtOrBefore = (control: readonly ControlPoint[], probeTime: number): number => {
  if ((control[0] as ControlPoint).t > probeTime) return -1;
  let lo = 0;
  let hi = control.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (control[mid]!.t <= probeTime) lo = mid;
    else hi = mid - 1;
  }
  return lo;
};

const probeLinear = (control: readonly ControlPoint[], i: number, probeTime: number): BeatProbeValues => {
  const lo = control[i]!;
  if (i + 1 >= control.length) return { x: lo.x, envelope: lo.envelope, clamped: true };
  const hi = control[i + 1]!;
  const span = hi.t - lo.t;
  if (!(span > 0)) return { x: lo.x, envelope: lo.envelope, clamped: false };
  const u = (probeTime - lo.t) / span;
  if (!Number.isFinite(u)) return { x: lo.x, envelope: lo.envelope, clamped: false };
  return {
    x: lo.x + (hi.x - lo.x) * u,
    envelope: lo.envelope + (hi.envelope - lo.envelope) * u,
    clamped: false,
  };
};

/**
 * Sample a frozen control-signal.v1 record at exact rational beats.
 *
 * Every beat {n, d} is validated (integers, n >= 0, d >= 1) BEFORE any probe
 * is computed — a malformed beat refuses the whole record.
 */
export const sampleAtBeats = (
  signal: ControlSignalV1,
  options: { tempoBpm: Rational; beats: Rational[]; mode?: BeatMode },
): BeatSamplesV1 => {
  const { sig, points } = validateSignal(signal);
  if (typeof options !== "object" || options === null) fail("BAD_INPUT", "options must be an object");
  const tempo = needRational("tempoBpm", options.tempoBpm);
  const mode: BeatMode =
    options.mode === undefined || options.mode === "linear-interp"
      ? "linear-interp"
      : options.mode === "step-fold"
        ? "step-fold"
        : fail("BAD_MODE", `mode must be "linear-interp" or "step-fold"`);
  if (!Array.isArray(options.beats) || options.beats.length < 1) {
    fail("BAD_COUNT", "beats must be a non-empty array of {n, d}");
  }
  if (options.beats.length > BEAT_LIMITS.maxProbes) {
    fail("BAD_COUNT", `beats length ${options.beats.length} exceeds the ${BEAT_LIMITS.maxProbes} probe ceiling`);
  }
  const exactBeats = options.beats.map((b, i) => {
    if (typeof b !== "object" || b === null) fail("BAD_BEAT", `beats[${i}] must be {n, d}`);
    return needRational(`beats[${i}]`, b);
  });
  if (tempo.n < 1) fail("RANGE", "tempoBpm.n must be >= 1");
  const secPerBeat = (60 * tempo.d) / tempo.n;
  const probes: BeatProbe[] = exactBeats.map((beat) => {
    const probeTime = (beat.n / beat.d) * secPerBeat;
    if (!Number.isFinite(probeTime)) fail("NON_FINITE", "beat × secondsPerBeat is not finite");
    const i = lastIndexAtOrBefore(points, probeTime);
    let values: BeatProbeValues;
    if (mode === "step-fold") {
      // fold semantics: last sample at-or-before the beat; ZERO before first
      values =
        i < 0
          ? { x: 0, envelope: 0, clamped: false }
          : { x: points[i]!.x, envelope: points[i]!.envelope, clamped: false };
    } else if (i < 0) {
      values = { x: points[0]!.x, envelope: points[0]!.envelope, clamped: true };
    } else {
      values = probeLinear(points, i, probeTime);
    }
    const pos0 = (v: number): number => (v === 0 ? 0 : v);
    return Object.freeze({
      beat: Object.freeze({ n: beat.n, d: beat.d }),
      t: pos0(probeTime),
      x: pos0(values.x),
      envelope: pos0(values.envelope),
      clamped: values.clamped,
    });
  });
  const method =
    mode === "step-fold"
      ? "last control point at-or-before the beat; 0 before the first (matches gfx.event_fold_value step-fold semantics)"
      : "binary search on t, linear between bracketing points; nearest endpoint held (flagged clamped) outside the signal span";
  const note =
    "t is computed as beat × secondsPerBeat in double arithmetic; approximate. " +
    "Values are recorded exactly as evaluated: no normalisation, no clamping of values (the clamped flag marks held endpoints, not altered values).";
  return Object.freeze({
    kind: "baby.maths.beat-samples.v1",
    sourceKind: "baby.maths.control-signal.v1",
    generator: sig.generator,
    precision: "approximate" as const,
    mode,
    tempoBpm: Object.freeze({ n: tempo.n, d: tempo.d }),
    secondsPerBeat: secPerBeat,
    probes: Object.freeze(probes),
    method,
    note,
  }) as unknown as BeatSamplesV1;
};
