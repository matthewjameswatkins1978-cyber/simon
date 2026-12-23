// SIMON-EXPRESSIVE-MATHS-001 — shared AFTERIMAGE / COUNTERPOINT fixture.
//
// Geometry owns its visual interpretation; Sound owns its musical projection.
// This module freezes one portable generative bundle, not a master media type.
import { EXPRESSIVE_LIMITS, driftPhaseControl, gestureControl, memoryControl } from "./mechanisms.mjs";

export const BUNDLE_SCHEMA = "simon.expressive.control-bundle.v1";

const isFin = (v) => typeof v === "number" && Number.isFinite(v);
const reduceRat = (n, d) => {
  let a = Math.abs(n);
  let b = Math.abs(d);
  while (b !== 0) [a, b] = [b, a % b];
  const g = a || 1;
  return Object.freeze({ n: n / g, d: d / g });
};
const frozenRat = (n, d) => {
  if (!Number.isInteger(n) || !Number.isInteger(d) || n < 0 || d < 1) throw new RangeError("BAD_RAT");
  return reduceRat(n, d);
};

/**
 * Sample one existing control channel at wall time t (seconds) by linear
 * interpolation. Endpoints are held outside the span, matching the ordinary
 * control/beat sampling convention. O(log N) after the record is available;
 * no pixel or audio sample is touched here.
 */
export function sampleChannel(signal, t) {
  if (!isFin(t)) throw new RangeError("RANGE: t must be finite");
  const points = signal.control;
  if (!Array.isArray(points) || points.length === 0) throw new RangeError("BAD_INPUT: empty control");
  if (t <= points[0].t) return Object.freeze({ t, x: points[0].x, envelope: points[0].envelope, clamped: true });
  const last = points[points.length - 1];
  if (t >= last.t) return Object.freeze({ t, x: last.x, envelope: last.envelope, clamped: true });
  let lo = 0;
  let hi = points.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = points[lo];
  const b = points[hi];
  const span = b.t - a.t;
  const u = span > 0 ? (t - a.t) / span : 0;
  return Object.freeze({
    t,
    x: a.x + (b.x - a.x) * u,
    envelope: a.envelope + (b.envelope - a.envelope) * u,
    clamped: false,
  });
}

const round6 = (v) => {
  const r = Math.round(v * 1e6) / 1e6;
  return r === 0 ? 0 : r;
};
const valueFromGesture = (g, t) => {
  const x = sampleChannel(g.x, t).x;
  const v = sampleChannel(g.velocity, t).x;
  return round6(Math.max(0, Math.min(1, 0.5 + 0.38 * x + 0.08 * v)));
};

/**
 * Freeze the first shared fixture. One 8 s, 60 Hz grid (481 points/channel),
 * eight leaf channels and five sparse rational beat events. All channels are
 * independently addressable baby.maths.control-signal.v1 records; consumers
 * may resample, delay or ignore any of them without sharing another type.
 */
export function buildAfterimageBundle() {
  const dt = 1 / 60;
  const steps = 480;
  const durationSec = steps * dt;
  const seed = 2026;
  const tempoBpm = frozenRat(84, 1);
  const totalBeats = frozenRat(8, 1);

  const gestureSpec = {
    omega0: 7.2,
    gamma: 1.35,
    velocityScale: 8,
    dt,
    steps,
    events: [
      { step: 24, dv: 6 },
      { step: 132, dv: -2.8 },
      { step: 252, interrupt: true },
      { step: 306, dv: 5 },
      { step: 420, dv: -1.8 },
    ],
  };
  const memorySpec = {
    decay: 0.99,
    angle: 0.025,
    scale: 0.985,
    threshold: 0.15,
    dt,
    steps,
    events: [
      { step: 60, x: 0.65, y: 0.25 },
      { step: 132, x: -0.25, y: 0.45 },
      { step: 246, x: 0.45, y: -0.35 },
      { step: 360, x: -0.35, y: -0.3 },
      { step: 456, x: 0.5, y: 0.2 },
    ],
  };
  const driftSpec = {
    seed,
    persistence: 0.94,
    innovation: 0.04,
    bound: 0.45,
    dt,
    steps,
    phaseHz: 0.137,
    phaseOffsetTurns: 0.11,
    phaseCoupling: 0.35,
  };

  const gesture = gestureControl(gestureSpec);
  const memory = memoryControl(memorySpec);
  const phase = driftPhaseControl(driftSpec);

  const beatSeconds = 60 / (tempoBpm.n / tempoBpm.d);
  const eventBeats = [
    { beat: frozenRat(0, 1), kind: "enter" },
    { beat: frozenRat(13, 4), kind: "ask" },
    { beat: frozenRat(19, 4), kind: "suspend" },
    { beat: frozenRat(27, 4), kind: "turn" },
    { beat: frozenRat(31, 4), kind: "release" },
  ];
  const events = eventBeats.map(({ beat, kind }) => {
    const t = (beat.n / beat.d) * beatSeconds;
    return Object.freeze({ beat, kind, value: valueFromGesture(gesture, t) });
  });

  const channels = Object.freeze({
    gesture: Object.freeze({ x: gesture.x, velocity: gesture.velocity }),
    memory: Object.freeze({ x: memory.x, y: memory.y, retention: memory.retention }),
    drift: phase.drift,
    phase: Object.freeze({ x: phase.phaseX, y: phase.phaseY }),
  });

  const leafChannels = [
    ["gesture.x", channels.gesture.x],
    ["gesture.velocity", channels.gesture.velocity],
    ["memory.x", channels.memory.x],
    ["memory.y", channels.memory.y],
    ["memory.retention", channels.memory.retention],
    ["drift", channels.drift],
    ["phase.x", channels.phase.x],
    ["phase.y", channels.phase.y],
  ];
  const totalControlPoints = leafChannels.reduce((n, [, signal]) => n + signal.control.length, 0);

  const base = {
    schema: BUNDLE_SCHEMA,
    id: "afterimage-counterpoint",
    title: "Afterimage / Counterpoint",
    seed,
    durationSec,
    totalBeats,
    tempoBpm,
    sampleRateHz: 1 / dt,
    grid: { kind: "seconds", dt, steps, points: steps + 1 },
    channels,
    events: Object.freeze(events),
    parameters: Object.freeze({
      gesture: Object.freeze({ ...gestureSpec, events: Object.freeze(gestureSpec.events.map(Object.freeze)) }),
      memory: Object.freeze({
        ...memorySpec,
        rho: memory.spectralRadius,
        events: Object.freeze(memorySpec.events.map(Object.freeze)),
      }),
      driftPhase: Object.freeze(driftSpec),
    }),
    metrics: Object.freeze({
      gesture: gesture.metrics,
      memory: memory.metrics,
      driftPhase: phase.metrics,
    }),
    interpretation: Object.freeze({
      gesture: "x carries displacement/weight; velocity carries scaled impulse momentum; envelope is gesture decay since last kick.",
      memory: "x/y carry contractive residual vector; retention is rho^(time since last drive); threshold is the medium's erosion cutoff.",
      drift: "drift is bounded correlated misregistration; phase.x/y are independent non-beat projections of seconds, not musical rhythm.",
      events: "sparse exact-rational cues for optional sound/graphics reactions; no channel is required to fire on every event.",
    }),
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(base)).length;
  return Object.freeze({
    ...base,
    cost: Object.freeze({
      pointLimitPerSignal: EXPRESSIVE_LIMITS.maxPoints,
      leafChannels: leafChannels.length,
      pointsPerChannel: steps + 1,
      totalControlPoints,
      jsonBytes,
    }),
  });
}
