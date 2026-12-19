// SIMON-BABY-MATHS-002 batch 4c: the bespoke Velvet Funk cartridge requested
// by Pi Graphics for the designed-together composition (issue #4 record).
//
// One frozen record set, generated ONLY through the tested lab builders
// (lfoControl / adsrControl / dampedControl / runOscillator / phasePlanePoints
// / validateField / fieldGradient) — no fresh math lives here. Graphics'
// parameter mapping (seq dccb2d54):
//   1. triangle LFO x        -> tile rotation (+/-45 deg) and hatch tone 0.25 + 0.25x
//   2. dampedControl x       -> spiral draw-on radius/weight; phase-plane [x,y]
//      pairs engraved as a polyline
//   3. envelope              -> opacity / line-weight breathing (ADSR)
//   4. carrierHz             -> stipple density modulation
//   field: one evalFieldTree JSON whose gradient displaces stipple particles
//
// Timebase (stated assumptions, correctable in one regeneration):
//   - Pi Music's export: 36 quarter-beats at 98 bpm -> one beat = 60/98 s.
//   - "house push 1/80": we sample the grid at 80 sub-steps per quarter-beat,
//     so dt = (60/98)/80 and every quarter-beat onset lands exactly on sample
//     index 80k; a 1/80-beat push also lands on integer indices. If Music's
//     push means something finer, say so and this file regenerates.
//   - The tile LFO closes on an integer number of cycles: 3 cycles over the
//     36 beats (one cycle per 12 beats), so the composition ends where it began.
//
// The script self-verifies at generation time and refuses to write the
// artifact on any failed check. Run: node examples/baby/maths/velvet_cartridge.mjs

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  canonical,
  fingerprint as fnv,
  validateField,
  fieldGradient,
  runOscillator,
  phasePlanePoints,
  lfoControl,
  adsrControl,
  dampedControl,
  toJsonEvidence,
} from "../../../dist/src/baby/maths/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const BPM = 98;
const BEATS = 36;
const SUB = 80;
const beat = 60 / BPM; // one quarter-beat in seconds
const dt = beat / SUB; // push-grid step
const steps = BEATS * SUB; // 2880 (within CONTROL_LIMITS.maxSteps = 4095)

const check = (name, ok, detail = "") => {
  if (!ok) {
    console.error(`cartridge self-check FAILED: ${name}${detail ? ` (${detail})` : ""}`);
    process.exit(1);
  }
  console.log(`  ok ${name}`);
};

// --- 1. tile rotation + hatch tone: triangle LFO, integer closure ---------
const tileRotation = lfoControl({
  waveform: "triangle",
  freqHz: (3 / BEATS) / beat, // 3 cycles over the piece; one cycle per 12 beats
  amp: 1,
  dt,
  steps,
  phaseTurns: 0.25, // start (and close) rising through zero: quarter-cycle offset, not the trough
});

// --- 2. spiral geometry (polyline asset) + draw-on driver ------------------
const spiralTraj = runOscillator({ omega0: 2.5, gamma: 0.35, dt: 1 / 128, x0: 1, v0: 0 }, 512);
const spiralPairs = phasePlanePoints(spiralTraj);
const spiralDrawOn = dampedControl({
  omega0: 2.5,
  gamma: 0.35,
  dt,
  steps,
  x0: 1,
  v0: 0,
});

// --- 3. ADSR breathing over the whole piece: A2 D2 S24 R8 beats, sus 0.85 --
const breathe = adsrControl({
  attackT: 2 * beat,
  decayT: 2 * beat,
  sustainT: 24 * beat,
  releaseT: 8 * beat,
  sustain: 0.85,
  dt,
  level: 1,
});

// --- 4. stipple flow field: radial ink ripple f = sin(3r), r = |(x,y)| ------
// gradient points radially with ripple rings: organic stipple growth.
const stippleFieldTree = {
  op: "sin",
  args: [
    {
      op: "mul",
      args: [
        { op: "const", args: [3] },
        { op: "sqrt", args: [
          { op: "add", args: [
            { op: "mul", args: [{ op: "coord", args: [0] }, { op: "coord", args: [0] }] },
            { op: "mul", args: [{ op: "coord", args: [1] }, { op: "coord", args: [1] }] },
          ] },
        ] },
      ],
    },
  ],
};
const fieldInfo = validateField(stippleFieldTree, 2);
const probePoint = [0.5, 0];
const probeGradient = fieldGradient(stippleFieldTree, probePoint, 2);

// --- self-verification before writing anything -----------------------------
console.log("velvet cartridge self-checks:");

let onsetsAligned = true;
for (let k = 0; k <= BEATS; k++) {
  const idx = k * SUB;
  onsetsAligned &&= Math.abs(tileRotation.control[idx].t - k * beat) < 1e-9;
}
check("all 37 quarter-beat onsets land on grid sample 80k", onsetsAligned);
const last = tileRotation.control[steps].x;
check("LFO integer closure (ends at start phase)", Math.abs(last) < 1e-12, `last x = ${last}`);
let lfoBounded = true;
for (const p of tileRotation.control) lfoBounded &&= Math.abs(p.x) <= 1 + 1e-12;
check("LFO within [-1,1] at every sample", lfoBounded);
let drawBounded = true;
for (const p of spiralDrawOn.control) drawBounded &&= Math.abs(p.x) <= 1 + 1e-12;
check("spiral x within [-1,1] at every sample", drawBounded);
check(
  "spiral envelope = exp(-gamma t)",
  Math.abs(spiralDrawOn.control[1000].envelope - Math.exp(-0.35 * 1000 * dt)) < 1e-9,
  `envelope=${spiralDrawOn.control[1000].envelope}`
);
// dampedControl normalises by the initial phase-plane radius r0 = hypot(x0, y0)
// with y0 = (v0 + gamma*x0)/omega_d: x[0] = x0/r0, not raw x0
const omegaD = Math.sqrt(2.5 * 2.5 - 0.35 * 0.35);
const quad0 = 0.35 / omegaD; // (v0 + gamma*x0)/omega_d with v0 = 0, x0 = 1
const wantX0 = 1 / Math.hypot(1, quad0);
check(
  "spiral draw-on starts at x0/r0",
  Math.abs(spiralDrawOn.control[0].x - wantX0) < 1e-12,
  `x[0]=${spiralDrawOn.control[0].x} want ${wantX0}`
);
check("polyline first pair", Math.abs(spiralPairs[0][0] - 1) < 1e-12, `pair0 = ${spiralPairs[0]}`);
check("polyline length 513", spiralPairs.length === 513);
const adsrPeak = breathe.control[Math.round(2 * beat / dt)].envelope;
check("ADSR peak at end of attack", Math.abs(adsrPeak - 1) < 1e-9, `peak=${adsrPeak}`);
const adsrEnd = breathe.control[breathe.control.length - 1].envelope;
check("ADSR releases to 0", adsrEnd < 1e-9, `end=${adsrEnd}`);
// gradient probe: hand math, f = sin(3r) -> df/dr = 3cos(3r); at (0.5, 0):
// grad = (3 cos(1.5), 0) = 0.21236... radially outward
const wantGx = 3 * Math.cos(1.5);
check(
  "field gradient matches hand math",
  Math.abs(probeGradient[0] - wantGx) < 1e-9 && Math.abs(probeGradient[1]) < 1e-9,
  `grad=(${probeGradient[0]}, ${probeGradient[1]}) want (${wantGx}, 0)`
);

// --- frozen bundle -----------------------------------------------------------
const report = {
  kind: "baby.maths.velvet-cartridge.v1",
  precision: "approximate",
  timebase: {
    bpm: BPM,
    quarterBeats: BEATS,
    subStepsPerBeat: SUB,
    dt,
    steps,
    durationS: steps * dt,
    assumption:
      "one beat = 60/98 s and the push grid is 80 sub-steps per quarter-beat, so every onset lands on sample index 80k; correct us and we regenerate",
  },
  mapping: {
    tileRotation: "triangle LFO x -> tile rotation (+/-45 deg at x = +/-1) and hatch tone 0.25 + 0.25x",
    spiralDrawOn: "dampedControl x -> spiral draw-on radius/weight (omega0 = 2.5, gamma = 0.35)",
    spiralPolyline: "underdamped phase-plane [x, y] pairs engraved as a polyline",
    breathe: "ADSR envelope -> opacity/line-weight breathing over the piece",
    stippleDensity: "tileRotation.carrierHz modulates stipple density",
    stippleFlow: "fieldGradient of stippleField displaces stipple particles",
  },
  signals: {
    tileRotation,
    spiralDrawOn,
    breathe,
  },
  spiralPolyline: {
    spec: { omega0: 2.5, gamma: 0.35, dt: 1 / 128, x0: 1, v0: 0, steps: 512 },
    method: spiralTraj.method,
    pairs: spiralPairs,
  },
  stippleField: {
    tree: stippleFieldTree,
    sort: fieldInfo.sort,
    nodes: fieldInfo.nodes,
    gradientProbe: { point: probePoint, gradient: probeGradient },
    handCheck: "f = sin(3r): grad = 3cos(3r) * unit-radial; at (0.5, 0) = (3cos(1.5), 0)",
  },
  note:
    "the spiral draw-on completes as exp(-gamma t) dictates (gamma = 0.35 over 22 s: most of the piece sits at rest); rescale gamma for a slower draw if wanted — one regeneration",
};
const cartridgeFingerprint = fnv(report);
const bundle = {
  kind: "baby.maths.velvet-cartridge-evidence.v1",
  evidence: report,
  fingerprint: cartridgeFingerprint,
  verification:
    "parse this file, recompute canonical(evidence) and fingerprint(evidence): the fingerprint must match",
};

mkdirSync(here, { recursive: true });
const artifact = join(here, "velvet_cartridge.json");
writeFileSync(artifact, canonical(bundle) + "\n");
console.log("velvet cartridge PASS");
console.log(`  artifact: ${artifact}`);
console.log(`  fingerprint: ${cartridgeFingerprint}`);
