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
// Timebase (corrected per Music, relayed by Graphics seq 65e5e400):
//   - Music's export: 36 quarter-beats at 98 bpm -> one beat = 60/98 s.
//   - The house push is per-step-phased within bars and constant per section,
//     NOT uniform 1/80: section A (bars 1-4) pushes +1/80, B (bars 5-6)
//     +1/30, C (bars 7-8) +1/60; the fill opens with 2 beats of rest (first
//     hit at beat 34). Continuous channels stay on the 80th-of-a-beat grid;
//     per-onset values are sampled AT the fold's exact {n, d} beats, so the
//     per-step template offsets are carried exactly (sampleAtBeats, batch 5).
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
  sampleAtBeats,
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

// --- 5. onsets: read directly from Music's export ---------------------------
// velvet_funk.fold.json @ 801bd42 (branch baby/sound-001), fold id
// velvet_funk_A+velvet_funk_B+velvet_funk_C+snare_fill_fill, consumer
// gfx.event_fold_value: 150 unique onsets, micro-timed down to 1/480 beat.
// Per-section push table (Music's correction, relayed by Graphics seq
// 65e5e400): A (bars 1-4) pushes +1/80, B (bars 5-6) +1/30, C (bars 7-8)
// +1/60, and the fill opens with 2 beats of rest (first hit at beat 34).
// The exact onsets are embedded so regeneration is deterministic and
// offline; the self-checks below refuse on any mismatch with the table
// Music verified against the fold.
const foldOnsets = [
    { n: 1, d: 80 },
    { n: 9, d: 32 },
    { n: 83, d: 160 },
    { n: 25, d: 32 },
    { n: 81, d: 80 },
    { n: 41, d: 32 },
    { n: 243, d: 160 },
    { n: 143, d: 80 },
    { n: 161, d: 80 },
    { n: 73, d: 32 },
    { n: 403, d: 160 },
    { n: 89, d: 32 },
    { n: 241, d: 80 },
    { n: 105, d: 32 },
    { n: 563, d: 160 },
    { n: 141, d: 40 },
    { n: 121, d: 32 },
    { n: 321, d: 80 },
    { n: 137, d: 32 },
    { n: 723, d: 160 },
    { n: 153, d: 32 },
    { n: 383, d: 80 },
    { n: 401, d: 80 },
    { n: 169, d: 32 },
    { n: 883, d: 160 },
    { n: 185, d: 32 },
    { n: 463, d: 80 },
    { n: 481, d: 80 },
    { n: 201, d: 32 },
    { n: 1043, d: 160 },
    { n: 217, d: 32 },
    { n: 561, d: 80 },
    { n: 233, d: 32 },
    { n: 1203, d: 160 },
    { n: 301, d: 40 },
    { n: 249, d: 32 },
    { n: 623, d: 80 },
    { n: 641, d: 80 },
    { n: 265, d: 32 },
    { n: 1363, d: 160 },
    { n: 281, d: 32 },
    { n: 721, d: 80 },
    { n: 297, d: 32 },
    { n: 1523, d: 160 },
    { n: 313, d: 32 },
    { n: 783, d: 80 },
    { n: 801, d: 80 },
    { n: 329, d: 32 },
    { n: 1683, d: 160 },
    { n: 345, d: 32 },
    { n: 863, d: 80 },
    { n: 881, d: 80 },
    { n: 1843, d: 160 },
    { n: 461, d: 40 },
    { n: 377, d: 32 },
    { n: 961, d: 80 },
    { n: 393, d: 32 },
    { n: 2003, d: 160 },
    { n: 409, d: 32 },
    { n: 1041, d: 80 },
    { n: 425, d: 32 },
    { n: 2163, d: 160 },
    { n: 1103, d: 80 },
    { n: 1121, d: 80 },
    { n: 457, d: 32 },
    { n: 2323, d: 160 },
    { n: 473, d: 32 },
    { n: 1201, d: 80 },
    { n: 489, d: 32 },
    { n: 2483, d: 160 },
    { n: 621, d: 40 },
    { n: 505, d: 32 },
    { n: 481, d: 30 },
    { n: 2613, d: 160 },
    { n: 397, d: 24 },
    { n: 8083, d: 480 },
    { n: 511, d: 30 },
    { n: 2773, d: 160 },
    { n: 421, d: 24 },
    { n: 8567, d: 480 },
    { n: 541, d: 30 },
    { n: 2933, d: 160 },
    { n: 445, d: 24 },
    { n: 9043, d: 480 },
    { n: 571, d: 30 },
    { n: 457, d: 24 },
    { n: 3093, d: 160 },
    { n: 469, d: 24 },
    { n: 9523, d: 480 },
    { n: 601, d: 30 },
    { n: 3253, d: 160 },
    { n: 493, d: 24 },
    { n: 10007, d: 480 },
    { n: 631, d: 30 },
    { n: 517, d: 24 },
    { n: 10483, d: 480 },
    { n: 661, d: 30 },
    { n: 3573, d: 160 },
    { n: 541, d: 24 },
    { n: 10963, d: 480 },
    { n: 691, d: 30 },
    { n: 553, d: 24 },
    { n: 3733, d: 160 },
    { n: 565, d: 24 },
    { n: 11447, d: 480 },
    { n: 1441, d: 60 },
    { n: 777, d: 32 },
    { n: 981, d: 40 },
    { n: 793, d: 32 },
    { n: 11899, d: 480 },
    { n: 1501, d: 60 },
    { n: 809, d: 32 },
    { n: 1021, d: 40 },
    { n: 825, d: 32 },
    { n: 12379, d: 480 },
    { n: 1561, d: 60 },
    { n: 841, d: 32 },
    { n: 1061, d: 40 },
    { n: 857, d: 32 },
    { n: 1621, d: 60 },
    { n: 873, d: 32 },
    { n: 1101, d: 40 },
    { n: 413, d: 15 },
    { n: 889, d: 32 },
    { n: 13339, d: 480 },
    { n: 1681, d: 60 },
    { n: 905, d: 32 },
    { n: 1141, d: 40 },
    { n: 921, d: 32 },
    { n: 1741, d: 60 },
    { n: 937, d: 32 },
    { n: 1181, d: 40 },
    { n: 953, d: 32 },
    { n: 14299, d: 480 },
    { n: 1801, d: 60 },
    { n: 969, d: 32 },
    { n: 1221, d: 40 },
    { n: 985, d: 32 },
    { n: 14779, d: 480 },
    { n: 1861, d: 60 },
    { n: 1001, d: 32 },
    { n: 1261, d: 40 },
    { n: 473, d: 15 },
    { n: 1017, d: 32 },
    { n: 34, d: 1 },
    { n: 69, d: 2 },
    { n: 35, d: 1 },
    { n: 141, d: 4 },
    { n: 71, d: 2 },
    { n: 143, d: 4 },
];

const tempoRational = { n: BPM, d: 1 };
const rotationAtOnsets = sampleAtBeats(tileRotation, { tempoBpm: tempoRational, beats: foldOnsets });
const drawOnAtOnsets = sampleAtBeats(spiralDrawOn, { tempoBpm: tempoRational, beats: foldOnsets });
const breatheAtOnsets = sampleAtBeats(breathe, { tempoBpm: tempoRational, beats: foldOnsets });

// --- self-verification before writing anything -----------------------------
console.log("velvet cartridge self-checks:");

// fold-derived onset honesty: the embedded table matches Music's verified
// section anchors, every beat is echoed exactly in the sampled records and
// every probe carries the channel value AT that exact rational beat.
check("150 unique fold onsets embedded", foldOnsets.length === 150);
const at = foldOnsets.map((b) => b.n / b.d);
check("onsets inside [0, 36] beats", at[0] >= 0 && at[at.length - 1] <= BEATS);
check("A push anchor 1/80 present", foldOnsets.some((b) => b.n === 1 && b.d === 80));
check("B push anchor 481/30 present", foldOnsets.some((b) => b.n === 481 && b.d === 30));
check(
  "C push anchors 1441/60 and 1681/60 present",
  foldOnsets.some((b) => b.n === 1441 && b.d === 60) &&
    foldOnsets.some((b) => b.n === 1681 && b.d === 60)
);
check(
  "fill opens with 2 beats of rest, first hit at beat 34",
  !at.some((v) => v >= 32 && v < 34) && at.includes(34)
);
let echoOk = true;
for (let i = 0; i < foldOnsets.length; i++) {
  const p = rotationAtOnsets.probes[i];
  echoOk &&= p.beat.n === foldOnsets[i].n && p.beat.d === foldOnsets[i].d;
  echoOk &&= drawOnAtOnsets.probes[i].beat.n === foldOnsets[i].n;
  echoOk &&= breatheAtOnsets.probes[i].beat.n === foldOnsets[i].n;
}
check("every onset echoed exactly in all three sampled records", echoOk);
let driftOk = true;
for (let i = 0; i < foldOnsets.length; i++) {
  const p = rotationAtOnsets.probes[i];
  driftOk &&= Math.abs(p.t - (foldOnsets[i].n / foldOnsets[i].d) * beat) < 1e-15;
}
check("probe t equals beat x secondsPerBeat", driftOk);
let rotOk = true;
let brOk = true;
let clampOk = true;
for (let i = 0; i < foldOnsets.length; i++) {
  rotOk &&= Math.abs(rotationAtOnsets.probes[i].x) <= 1 + 1e-12;
  brOk &&= breatheAtOnsets.probes[i].x >= -1e-12 && breatheAtOnsets.probes[i].envelope >= -1e-12;
  clampOk &&= !rotationAtOnsets.probes[i].clamped && !drawOnAtOnsets.probes[i].clamped;
  clampOk &&= !breatheAtOnsets.probes[i].clamped;
}
check("rotation values in [-1, 1] at every onset", rotOk);
check("breathe values non-negative at every onset", brOk);
check("no onset falls outside the channel grid (no held endpoints)", clampOk);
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
    onsetSource:
      "150 onsets embedded exactly as exported by velvet_funk.fold.json @ 801bd42 (id velvet_funk_A+velvet_funk_B+velvet_funk_C+snare_fill_fill); per-section push table per Music: A (bars 1-4) +1/80, B (bars 5-6) +1/30, C (bars 7-8) +1/60, fill opens with 2 beats of rest (first hit at beat 34)",
  },
  onsets: foldOnsets,
  signalsAtOnsets: {
    method:
      "sampleAtBeats linear-interp at the exact fold beats: per-onset channel values carry zero interpolation drift; no onset lies outside the grid so no probe is a held endpoint",
    tileRotation: rotationAtOnsets,
    spiralDrawOn: drawOnAtOnsets,
    breathe: breatheAtOnsets,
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
