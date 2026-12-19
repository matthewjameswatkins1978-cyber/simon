// SIMON-BABY-MATHS-002 batch 4: path traces for the graphics/render coupling.
//
// A trace is an analytic planar path — circle, logarithmic spiral or
// Lissajous — sampled on a fixed dt grid. Each trace emits two frozen
// baby.maths.control-signal.v1 records (the x and y channels), so per-frame
// consumers can ride the exact same wire the Connect control adapters
// already read. Every coordinate stays inside [-1, 1] BY CONSTRUCTION
// (radii and amplitudes are validated up front), never after clamping.
//
// fieldAlongPath evaluates any validated 2-D field expression tree at the
// same sampled points: scalar fields give a value stream, V2 vector fields
// give per-frame displacement vectors. Values are recorded exactly as
// evaluated — no normalisation, no clamping — and the note says so.
//
// Honest refusal ordering: the field is validated and every parameter is
// range-checked BEFORE a single sample is drawn; non-finite field values
// refuse the whole record rather than being quietly dropped.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no
// eval, no dynamic code generation. Outputs are frozen JSON-serialisable
// plain data. Precision honesty: all samples carry float rounding, so
// records are stamped precision "approximate".

import { DataBoundaryError } from "../../core/data.js";
import { CONTROL_LIMITS, type ControlPoint, type ControlSignalV1 } from "./control.js";
import { evalFieldTree, validateField, type FieldNode, type FieldValue } from "./field.js";

export const TRACE_PATHS: readonly string[] = Object.freeze(["circle", "spiral", "lissajous"]);

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const pos0 = (v: number): number => (v === 0 ? 0 : v);

// --- specs -----------------------------------------------------------------

export interface TraceGrid {
  /** Sample step in seconds; finite and > 0. */
  readonly dt: number;
  /** Number of steps in [1, CONTROL_LIMITS.maxSteps]; the trace has steps+1 points. */
  readonly steps: number;
}

export interface CircleSpec extends TraceGrid {
  readonly path: "circle";
  /** Radius in (0, 1] keeps both channels in [-1, 1] by construction. */
  readonly radius: number;
  /** Full revolutions per second; must be > 0. Recorded as the carrier. */
  readonly freqHz: number;
  /** Start angle in turns (0 = starts at (radius, 0)); default 0. */
  readonly phaseTurns?: number;
}

export interface SpiralSpec extends TraceGrid {
  readonly path: "spiral";
  /** Start radius in (0, 1]. */
  readonly radiusFrom: number;
  /** End radius in (0, 1]; geometric approach between the two. */
  readonly radiusTo: number;
  /** Total revolutions over the whole trace; must be > 0. */
  readonly turns: number;
}

export interface LissajousSpec extends TraceGrid {
  readonly path: "lissajous";
  /** x channel frequency in turns/second; must be > 0. */
  readonly freqX: number;
  /** y channel frequency in turns/second; must be > 0. */
  readonly freqY: number;
  /** x amplitude in (0, 1], default 1. */
  readonly ampX?: number;
  /** y amplitude in (0, 1], default 1. */
  readonly ampY?: number;
  /** y phase in turns, default 0. */
  readonly phaseYTurns?: number;
}

export type TraceSpec = CircleSpec | SpiralSpec | LissajousSpec;

/** Echoed path descriptor: the spec minus the grid, frozen. */
export type TracePathEcho =
  | Omit<CircleSpec, "dt" | "steps">
  | Omit<SpiralSpec, "dt" | "steps">
  | Omit<LissajousSpec, "dt" | "steps">;

/** Frozen trace packet: both channels plus the path echo, all replayable. */
export interface TraceV1 {
  readonly kind: "baby.maths.trace.v1";
  readonly precision: "approximate";
  readonly sampleRateHz: number;
  readonly path: TracePathEcho;
  readonly x: ControlSignalV1;
  readonly y: ControlSignalV1;
}

// --- shared plumbing --------------------------------------------------------

const grid = (dt: unknown, steps: unknown): { dt: number; steps: number } => {
  if (!isFin(dt) || dt <= 0) fail("BAD_DT", "dt must be a finite number > 0");
  if (!isFin(steps) || !Number.isInteger(steps) || steps < 1 || steps > CONTROL_LIMITS.maxSteps) {
    fail("BAD_COUNT", `steps must be an integer in [1, ${CONTROL_LIMITS.maxSteps}]`);
  }
  return { dt: dt as number, steps: steps as number };
};

const ctrlPoint = (t: number, x: number, envelope: number): ControlPoint =>
  Object.freeze({ t, x: x === 0 ? 0 : x, envelope: envelope === 0 ? 0 : envelope });

/** Same frozen wire shape the control generators emit. */
const freezeSignal = (parts: Omit<ControlSignalV1, "kind" | "precision" | "sampleRateHz">, dt: number): ControlSignalV1 => {
  const withKind: Record<string, unknown> = {
    kind: "baby.maths.control-signal.v1",
    precision: "approximate",
    sampleRateHz: 1 / dt,
    ...parts,
  };
  if (!isFin(withKind.sampleRateHz)) fail("NON_FINITE", "dt is so small that sampleRateHz is not finite");
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(withKind)) if (v !== undefined) out[k] = v;
  return Object.freeze(out) as unknown as ControlSignalV1;
};

interface Sampled {
  readonly t: number;
  readonly px: number;
  readonly py: number;
}

const needRadius = (name: string, v: unknown): number => {
  if (!isFin(v) || !(v > 0 && v <= 1)) {
    fail("RANGE", `${name} must be in (0, 1] to keep the trace in [-1, 1] by construction`);
  }
  return v as number;
};

const needPositive = (name: string, v: unknown): number => {
  if (!isFin(v) || !((v as number) > 0)) fail("RANGE", `${name} must be a finite number > 0`);
  return v as number;
};

const needFinite = (name: string, v: unknown, dflt: number): number => {
  if (v === undefined) return dflt;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  return fail("RANGE", `${name} must be finite`);
};

/** Validate the whole spec, then sample the path once: refusal before any value. */
const sampleSpec = (spec: TraceSpec): { sp: TraceSpec; dt: number; steps: number; pts: Sampled[] } => {
  if (typeof spec !== "object" || spec === null || !TRACE_PATHS.includes((spec as TraceSpec).path)) {
    fail("BAD_PATH", `path must be one of ${TRACE_PATHS.join(", ")}`);
  }
  const { dt, steps } = grid(spec.dt, spec.steps);
  const twoPi = 2 * Math.PI;
  const pts: Sampled[] = [];
  if (spec.path === "circle") {
    const r = needRadius("radius", spec.radius);
    const f = needPositive("freqHz", spec.freqHz);
    const ph = needFinite("phaseTurns", spec.phaseTurns, 0);
    for (let i = 0; i <= steps; i++) {
      const t = i * dt;
      const th = twoPi * (f * t + ph);
      pts.push({ t, px: pos0(r * Math.cos(th)), py: pos0(r * Math.sin(th)) });
    }
  } else if (spec.path === "spiral") {
    const r0 = needRadius("radiusFrom", spec.radiusFrom);
    const r1 = needRadius("radiusTo", spec.radiusTo);
    const turns = needPositive("turns", spec.turns);
    for (let i = 0; i <= steps; i++) {
      const t = i * dt;
      const u = i / steps;
      const r = r0 * Math.pow(r1 / r0, u); // geometric approach: monotone in [min(r0,r1), max(r0,r1)]
      const th = twoPi * turns * u;
      pts.push({ t, px: pos0(r * Math.cos(th)), py: pos0(r * Math.sin(th)) });
    }
  } else {
    const fx = needPositive("freqX", spec.freqX);
    const fy = needPositive("freqY", spec.freqY);
    const ax = needRadius("ampX", spec.ampX ?? 1);
    const ay = needRadius("ampY", spec.ampY ?? 1);
    const phy = needFinite("phaseYTurns", spec.phaseYTurns, 0);
    for (let i = 0; i <= steps; i++) {
      const t = i * dt;
      pts.push({
        t,
        px: pos0(ax * Math.sin(twoPi * fx * t)),
        py: pos0(ay * Math.sin(twoPi * fy * t + twoPi * phy)),
      });
    }
  }
  return { sp: spec, dt, steps, pts };
};

const stripGrid = (sp: TraceSpec): TracePathEcho => {
  const { dt: _dt, steps: _steps, ...echo } = sp as unknown as Record<string, unknown>;
  return Object.freeze(echo) as TracePathEcho;
};

// --- public API --------------------------------------------------------------

/**
 * Sample an analytic planar path (circle, logarithmic spiral or Lissajous)
 * on the spec's dt grid and emit the x/y position channels as frozen
 * control-signal.v1 records. Coordinates stay in [-1, 1] by construction;
 * the envelope stays 1 (position channel: the shape IS the signal). The
 * path echo rides alongside so the whole packet replays from the record.
 */
export function traceControl(spec: TraceSpec): TraceV1 {
  const { sp, dt, steps, pts } = sampleSpec(spec);
  let carrierX: number;
  let carrierY: number;
  let method: string;
  if (sp.path === "circle") {
    carrierX = sp.freqHz;
    carrierY = sp.freqHz;
    method = `analytic circle: p(t) = radius*(cos,sin)(2*PI*(freq*t + phase)) at ${steps + 1} grid points`;
  } else if (sp.path === "spiral") {
    carrierX = sp.turns / (steps * dt);
    carrierY = carrierX;
    method = "logarithmic spiral: r(u) = radiusFrom*(radiusTo/radiusFrom)^u, theta(u) = 2*PI*turns*u with u = i/steps; carrier = average rotation rate over the trace";
  } else {
    carrierX = sp.freqX;
    carrierY = sp.freqY;
    method = "lissajous: x(t) = ampX*sin(2*PI*freqX*t), y(t) = ampY*sin(2*PI*freqY*t + 2*PI*phaseY); carriers are per-channel";
  }
  const channel = (axis: "x" | "y", carrierHz: number): ControlSignalV1 => {
    const out: ControlPoint[] = [];
    for (const p of pts) out.push(ctrlPoint(p.t, axis === "x" ? p.px : p.py, 1));
    return freezeSignal(
      {
        generator: `trace-${sp.path}`,
        carrierHz,
        method,
        control: Object.freeze(out),
      },
      dt
    );
  };
  const out: Record<string, unknown> = {
    kind: "baby.maths.trace.v1",
    precision: "approximate",
    sampleRateHz: 1 / dt,
    path: stripGrid(sp),
    x: channel("x", carrierX),
    y: channel("y", carrierY),
  };
  return Object.freeze(out) as unknown as TraceV1;
}

export interface PathSample {
  readonly t: number;
  readonly point: readonly [number, number];
  /** Scalar-field value or V2 vector components, exactly as evaluated. */
  readonly value: FieldValue;
}

/** Frozen field-along-path record: the field's values at the sampled path points. */
export interface PathSamplesV1 {
  readonly kind: "baby.maths.path-samples.v1";
  readonly precision: "approximate";
  readonly sampleRateHz: number;
  readonly path: TracePathEcho;
  readonly field: { readonly sort: string; readonly nodes: number };
  readonly samples: readonly PathSample[];
  readonly method: string;
  readonly note: string;
}

/**
 * Evaluate a validated 2-D field expression tree at the same points a trace
 * samples. Scalar fields (sort "S") give a value stream; V2 field trees give
 * a displacement vector per sample. Values are recorded EXACTLY as evaluated
 * — no normalisation, no clamping, no silent scaling — and any non-finite
 * value refuses the whole record (NON_FINITE) instead of being dropped
 * quietly. Claims are bounded to the sampled points: nothing between two
 * samples is implied.
 */
export function fieldAlongPath(field: FieldNode, spec: TraceSpec): PathSamplesV1 {
  const info = validateField(field, 2); // refuses invalid trees and wrong-dimension fields before any sample
  const { sp, dt, pts } = sampleSpec(spec);
  const samples: PathSample[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const v = evalFieldTree(field, [p.px, p.py], 2);
    if (typeof v === "number") {
      if (!isFin(v)) fail("NON_FINITE", `field value at sample ${i} is not finite; refusing the whole record`);
      samples.push(Object.freeze({ t: p.t, point: Object.freeze([p.px, p.py] as const), value: v === 0 ? 0 : v }));
    } else {
      const arr = v as readonly number[];
      if (arr.length !== 2) fail("BAD_INPUT", "path sampling evaluates 2-D points: V3 field output is not sample-able");
      const clean = arr.map((w) => {
        if (!isFin(w)) fail("NON_FINITE", `field component at sample ${i} is not finite; refusing the whole record`);
        return w === 0 ? 0 : w;
      });
      samples.push(Object.freeze({ t: p.t, point: Object.freeze([p.px, p.py] as const), value: Object.freeze(clean) as FieldValue }));
    }
  }
  const out: Record<string, unknown> = {
    kind: "baby.maths.path-samples.v1",
    precision: "approximate",
    sampleRateHz: 1 / dt,
    path: stripGrid(sp),
    field: { sort: info.sort as string, nodes: info.nodes },
    samples: Object.freeze(samples),
    method: `field (${info.sort}, ${info.nodes} nodes) evaluated at ${samples.length} trace points of a ${sp.path} path on a fixed dt grid`,
    note:
      "values are recorded exactly as evaluated: no normalisation, no clamping, no silent scaling; claims are bounded to the sampled points",
  };
  return Object.freeze(out) as unknown as PathSamplesV1;
}
