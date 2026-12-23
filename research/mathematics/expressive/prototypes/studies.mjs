// SIMON-EXPRESSIVE-MATHS-001 — three bounded, reproducible studies.
// Run: node research/mathematics/expressive/prototypes/studies.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { boundedJitter } from "../../visual-maths/prototypes/control.mjs";
import { buildAfterimageBundle } from "./bundle.mjs";
import { driftPhaseControl, gestureControl, memoryControl } from "./mechanisms.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const artifacts = path.join(here, "..", "artifacts");

const round9 = (v) => {
  const r = Math.round(v * 1e9) / 1e9;
  return r === 0 ? 0 : r;
};
const gcd = (a, b) => {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) [x, y] = [y, x % y];
  return x || 1;
};
const rat = (n, d) => {
  const g = gcd(n, d);
  return Object.freeze({ n: n / g, d: d / g });
};
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const scoreShell = (id, tempoBpm, totalBeats, seed) => ({
  id,
  tempoBpm,
  tuning: "12-edo",
  pattern: {
    id,
    bars: Math.ceil(totalBeats.n / totalBeats.d / 4),
    stepsPerBar: 4,
    subdivisionBeats: { n: 1, d: 1 },
    swing: 0,
    seed,
    tracks: [],
  },
  events: [],
  totalBeats,
});

/** Study 1 — THE GESTURE: one underdamped mark language for ink pressure and plucked sound. */
export function buildGestureStudy() {
  const dt = 1 / 120;
  const steps = 800;
  const tempoBpm = { n: 72, d: 1 };
  const spec = {
    omega0: 6.4,
    gamma: 1.15,
    velocityScale: 8,
    dt,
    steps,
    events: [
      { step: 50, dv: 5.8 },
      { step: 150, dv: -2.2 },
      { step: 275, dv: 4.5 },
      { step: 350, interrupt: true },
      { step: 500, dv: 5.2 },
      { step: 625, dv: -1.8 },
      { step: 775, dv: 3.9 },
    ],
  };
  const g = gestureControl(spec);
  const score = scoreShell("gesture-marks", tempoBpm, { n: 8, d: 1 }, 2026);
  const notes = [69, 72, 76, 74, 71, 76];
  let noteIndex = 0;
  for (const e of spec.events) {
    if (e.interrupt) continue;
    const beat = rat(e.step, 100); // 100 samples/beat at 120 Hz, 72 BPM
    const sample = g.x.control[e.step];
    const pressure = clamp01(0.32 + 0.5 * Math.abs(sample.x) + 0.12 * sample.envelope);
    score.events.push({
      trackId: "marks",
      presetId: "pluck_string",
      kind: "synth",
      onset: beat,
      duration: { n: 1, d: 2 },
      step: notes[noteIndex++ % notes.length],
      velocity: round9(pressure),
      accent: sample.envelope > 0.75,
      ratchet: 1,
      channel: 0,
    });
  }
  return {
    schema: "simon.expressive.study.gesture.v1",
    id: "the-gesture",
    title: "The Gesture",
    mechanism: "impulse-driven underdamped second-order response with deliberate interruption",
    seed: null,
    durationSec: steps * dt,
    parameters: { ...spec, events: spec.events },
    channels: {
      displacement: g.x,
      momentum: g.velocity,
      // A compact pressure view is the explicit weighted combination used for marks:
      // pressure = clamp(0.32 + 0.5*|x| + 0.12*envelope, 0, 1).
      pressure: Object.freeze({
        kind: "baby.maths.control-signal.v1",
        generator: "gesture-pressure-projection",
        precision: "approximate",
        sampleRateHz: 1 / dt,
        method: "explicit projection pressure = clamp(0.32 + 0.5*abs(x) + 0.12*envelope, 0, 1)",
        control: Object.freeze(
          g.x.control.map((p, i) => {
            const pressure = round9(clamp01(0.32 + 0.5 * Math.abs(p.x) + 0.12 * p.envelope));
            return Object.freeze({ t: p.t, x: pressure, envelope: 1 });
          }),
        ),
      }),
    },
    metrics: g.metrics,
    applications: [
      "graphics: mark pressure, line weight, decisive attack and held silence",
      "sound: plucked/articulated note intensity and gaps; interruption is a withheld note",
    ],
    soundScore: score,
  };
}

/** Study 2 — THE IMPERFECT MACHINE: repeated marks acquire drift, erosion and human timing. */
export function buildImperfectMachineStudy() {
  const dt = 1 / 120;
  const steps = 960;
  const seed = 991;
  const tempoBpm = { n: 90, d: 1 };
  const driveSteps = [];
  for (let j = 0; j < 7; j++) {
    const step = 120 + j * 120; // every 1.5 beats: independent of the one-beat sound grid
    const jx = boundedJitter({ seed, index: j, iy: 13, amount: 0.07 });
    const jy = boundedJitter({ seed, index: j, iy: 29, amount: 0.05 });
    driveSteps.push({ step, x: round9(0.32 + jx), y: round9(0.1 + jy) });
  }
  const memorySpec = {
    decay: 0.985,
    angle: 0.028,
    scale: 0.995,
    threshold: 0.15,
    dt,
    steps,
    events: driveSteps,
  };
  const driftSpec = {
    seed,
    persistence: 0.95,
    innovation: 0.025,
    bound: 0.4,
    dt,
    steps,
    phaseHz: 0.113,
    phaseOffsetTurns: 0.07,
    phaseCoupling: 0.25,
  };
  const memory = memoryControl(memorySpec);
  const drift = driftPhaseControl(driftSpec);

  const score = scoreShell("imperfect-machine", tempoBpm, { n: 12, d: 1 }, seed);
  const stepPerBeat = 80; // 120 Hz at 90 BPM
  for (let beat = 0; beat < 12; beat++) {
    const step = beat * stepPerBeat;
    const d = drift.drift.control[step].x;
    // Exact microtiming: +/-0.01 beat quantised to 1/960 beat.
    const offsetUnits = Math.round(d * 0.025 * 960);
    const onset = rat(beat * 960 + offsetUnits, 960);
    const retention = memory.retention.control[step].x;
    const velocity = round9(clamp01(0.42 + 0.22 * retention + 0.35 * d));
    const duration = d > 0.08 ? rat(1, 5) : d < -0.08 ? rat(3, 20) : rat(1, 6);
    score.events.push({
      trackId: "machine",
      presetId: "keys_tine_fm",
      kind: "synth",
      onset,
      duration,
      step: 64,
      velocity,
      accent: beat % 4 === 0,
      ratchet: 1,
      channel: 0,
    });
  }

  return {
    schema: "simon.expressive.study.imperfect-machine.v1",
    id: "the-imperfect-machine",
    title: "The Imperfect Machine",
    mechanism: "contractive fading memory plus bounded correlated drift and non-beat phase",
    seed,
    durationSec: steps * dt,
    parameters: { memory: memorySpec, driftPhase: driftSpec },
    channels: {
      memory: { x: memory.x, y: memory.y, retention: memory.retention },
      drift: drift.drift,
      phase: { x: drift.phaseX, y: drift.phaseY },
    },
    metrics: { memory: memory.metrics, driftPhase: drift.metrics },
    applications: [
      "graphics: repeated plate marks with variable weight, misregistration, ghost residue and threshold erosion",
      "sound: a repeated tine note whose microtiming, duration and velocity acquire correlated individuality",
    ],
    soundScore: score,
  };
}

/** Study 3 — COUNTERPOINT FOR THE EYE: one frozen bundle, independent sparse sound projection. */
export function buildCounterpointStudy() {
  const bundle = buildAfterimageBundle();
  const presetByKind = {
    enter: { presetId: "pad_warm_nowhere", step: 45, duration: { n: 2, d: 1 } },
    ask: { presetId: "pluck_string", step: 69, duration: { n: 1, d: 4 } },
    suspend: { presetId: "pad_warm_nowhere", step: 57, duration: { n: 3, d: 4 } },
    turn: { presetId: "pluck_string", step: 72, duration: { n: 3, d: 8 } },
    release: { presetId: "keys_tine_fm", step: 60, duration: { n: 1, d: 1 } },
  };
  const score = scoreShell("afterimage-counterpoint-sound", bundle.tempoBpm, bundle.totalBeats, bundle.seed);
  for (const ev of bundle.events) {
    const preset = presetByKind[ev.kind];
    if (preset === undefined) throw new RangeError(`unknown counterpoint event kind ${ev.kind}`);
    score.events.push({
      trackId: "counterpoint",
      presetId: preset.presetId,
      kind: "synth",
      onset: ev.beat,
      duration: preset.duration,
      step: preset.step,
      velocity: round9(clamp01(0.25 + 0.65 * ev.value)),
      accent: ev.kind === "enter" || ev.kind === "turn",
      ratchet: 1,
      channel: 0,
    });
  }
  return {
    schema: "simon.expressive.study.counterpoint.v1",
    id: "counterpoint-for-the-eye",
    title: "Counterpoint for the Eye",
    mechanism: "shared gesture/memory/drift bundle with independent seconds-based visual phase and sparse rational sound cues",
    seed: bundle.seed,
    durationSec: bundle.durationSec,
    bundle,
    soundScore: score,
    applications: [
      "graphics: slow registration/weight/erasure field; stillness, intervention and dry marks independent of the beat",
      "sound: five sparse events across eight beats; the image can stay still while a tine phrase becomes restless",
    ],
  };
}

export function writeArtifacts() {
  fs.mkdirSync(artifacts, { recursive: true });
  const gesture = buildGestureStudy();
  const imperfect = buildImperfectMachineStudy();
  const counterpoint = buildCounterpointStudy();
  const bundle = counterpoint.bundle;

  const files = {
    "gesture-study.json": gesture,
    "gesture-score.json": gesture.soundScore,
    "imperfect-machine-study.json": imperfect,
    "imperfect-machine-score.json": imperfect.soundScore,
    "counterpoint-bundle.json": bundle,
    "counterpoint-score.json": counterpoint.soundScore,
    "counterpoint-study.json": counterpoint,
  };
  for (const [name, value] of Object.entries(files)) {
    fs.writeFileSync(path.join(artifacts, name), `${JSON.stringify(value, null, 2)}\n`, "utf8");
  }
  return Object.keys(files);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const names = writeArtifacts();
  console.log(`wrote ${names.join(", ")} to ${artifacts}`);
}
