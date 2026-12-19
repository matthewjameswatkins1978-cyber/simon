// baby.maths working demo — the full lab pipeline in one deterministic run
// (build first, then: node examples/baby/maths/demo.mjs)
//
// field -> gradient -> damped trajectory -> low-discrepancy sampling ->
// seeded stream -> field-fit/1 recovery -> FFT spectrum -> summary ->
// explain() narratives -> CSV/LaTeX/JSON exports -> frozen control signal
// for Baby Sound / Baby Graphics.
//
// Everything printed or written is frozen JSON-serialisable plain data with
// explicit precision classes and fingerprints. Pure data + local API only:
// no host authority, no network, no runtime dependencies. The only file
// writes are the evidence artifacts next to this script.

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  canonical,
  fingerprint as fnv,
  validateField,
  evalFieldTree,
  fieldGradient,
  runOscillator,
  sampleFieldLowDisc,
  sampleUniform,
  fitField,
  fftReal,
  summarize,
  explainGradient,
  explainSummary,
  explainFit,
  explainSpectrum,
  explainTrajectory,
  spectrumCsv,
  toCsv,
  toJsonEvidence,
  reportToLatex,
  summaryToLatex,
  fitToLatex,
} from "../../../dist/src/baby/maths/index.js";

const here = dirname(fileURLToPath(import.meta.url));

// 1. Field: f(x, y) = 0.5*x^2 + sin(y) ------------------------------------
const field = { op: "add", args: [
  { op: "mul", args: [{ op: "const", args: [0.5] }, { op: "mul", args: [{ op: "coord", args: [0] }, { op: "coord", args: [0] }] }] },
  { op: "sin", args: [{ op: "coord", args: [1] }] },
] };
const fieldInfo = validateField(field, 2);
const point = [2, 1];
const value = evalFieldTree(field, point, 2);
const gradient = fieldGradient(field, point, 2);

// 2. Damped oscillator: omega0 2.5 rad/s, gamma 0.35/s, 2 seconds --------
const dt = 1 / 128;
const steps = 256;
const traj = runOscillator({ omega0: 2.5, gamma: 0.35, dt, x0: 1, v0: 0 }, steps);

// 3. Coverage: low-discrepancy samples of the field over [0,2]x[0,2] ------
const lds = sampleFieldLowDisc(field, 2, {
  count: 64,
  domain: { lo: [0, 0], hi: [2, 2] },
});

// 4. Seeded uniform stream (deterministic jitter, Mulberry32) ------------
const jitter = sampleUniform(42, 16, -1, 1);

// 5. field-fit/1: recover y = 2x + 1 from nine exact targets -------------
// augmented field f(x, y, m, b) = m*x + b - y rides params as coords 2, 3
const fitFieldExpr = { op: "sub", args: [
  { op: "add", args: [
    { op: "mul", args: [{ op: "coord", args: [2] }, { op: "coord", args: [0] }] },
    { op: "coord", args: [3] },
  ] },
  { op: "coord", args: [1] },
] };
const targets = [-3, -2.25, -1.5, -0.75, 0, 0.75, 1.5, 2.25, 3].map((x) => [x, 2 * x + 1]);
const fit = fitField({ field: fitFieldExpr, pointDim: 2, paramDim: 2, targets, init: [0, 0] });

// 6. Spectrum of the damped trajectory -----------------------------------
const window = traj.xs.slice(0, 256); // exactly one power-of-two window
const spectrum = fftReal(window);

// 7. Summary + explain narratives ----------------------------------------
const trajSummary = summarize(traj.xs);
const reports = {
  gradient: explainGradient(field, point, gradient, 2),
  summary: explainSummary(trajSummary),
  fit: explainFit(fit),
  spectrum: explainSpectrum(spectrum),
  trajectory: explainTrajectory(traj),
};

// 8. Evidence exports ------------------------------------------------------
const spectrumText = toCsv(spectrumCsv(spectrum));
const latexText = [
  "% baby.maths lab reports — generated deterministically by examples/baby/maths/demo.mjs",
  reports.trajectory && reportToLatex(reports.summary),
  reportToLatex(reports.gradient),
  reportToLatex(reports.spectrum),
  reportToLatex(reports.trajectory),
  summaryToLatex(trajSummary, "Damped oscillator displacement over 2 seconds"),
  fitToLatex(fit),
  "",
].join("\n");

// 9. Control signal for Baby Sound / Baby Graphics ------------------------
// carrier = dominant non-DC FFT bin of the trajectory, in Hz at this dt;
// the per-step control points carry position and analytic envelope.
let domBin = 1;
let domMag = -1;
for (let k = 1; k < window.length; k++) {
  const z = spectrum[k];
  const mag = Math.hypot(z.re, z.im);
  if (mag > domMag) { domMag = mag; domBin = k; }
}
const carrierHz = (domBin * (1 / dt)) / window.length;
const controlPoints = [];
for (let i = 0; i <= steps; i += 2) {
  const t = i * dt;
  const env = Math.exp(-traj.gamma * t);
  controlPoints.push({ t: Number(t.toFixed(6)), x: traj.xs[i], envelope: Number(env.toFixed(6)) });
}
const controlSignal = Object.freeze({
  kind: "baby.maths.control-signal.v1",
  precision: "approximate",
  source: "examples/baby/maths/demo.mjs",
  carrierHz,
  dominantBin: domBin,
  sampleRateHz: 1 / dt,
  dampingGamma: traj.gamma,
  jitterSeed: 42,
  control: Object.freeze(controlPoints),
});

// 10. Frozen JSON evidence bundle -----------------------------------------
const report = {
  kind: "baby.maths.lab-run.v1",
  field: { sort: fieldInfo.sort, nodes: fieldInfo.nodes, value, gradient, point },
  trajectory: {
    omega0: traj.omega0, gamma: traj.gamma, dt: traj.dt, steps: traj.steps,
    radiusDrift: traj.radiusDrift, envelopeFinal: traj.envelopeFinal,
    xFirst: traj.xs[0], xLast: traj.xs[steps],
  },
  lowDisc: { sampler: lds.sampler, count: lds.points.length, stats: lds.stats },
  jitter: { seed: jitter.seed, count: jitter.values.length },
  fit: {
    status: fit.status, params: fit.params, rms: fit.rms,
    toleranceClass: fit.toleranceClass, condition: fit.condition,
    iterations: fit.iterations, dualPasses: fit.dualPasses,
  },
  spectrum: {
    dominantBin: domBin, dominantMagnitude: domMag,
    dcMagnitude: Math.hypot(spectrum[0].re, spectrum[0].im),
    windowLength: window.length,
  },
  summary: trajSummary,
  reports,
  controlSignal,
};
const labFingerprint = fnv(report);
const bundle = {
  kind: "baby.maths.lab-evidence.v1",
  evidence: report,
  fingerprint: labFingerprint,
  verification: "parse this file, recompute canonical(evidence) and fingerprint(evidence): the fingerprint must match",
};

mkdirSync(here, { recursive: true });
writeFileSync(join(here, "lab_evidence.json"), canonical(bundle) + "\n");
writeFileSync(join(here, "spectrum.csv"), spectrumText + "\n");
writeFileSync(join(here, "reports.tex"), latexText + "\n");

// Console narration (short; the artifacts carry the full detail) ----------
console.log("baby.maths lab run");
console.log(`  field value f(2,1) = ${value} , gradient = [${gradient.join(", ")}]`);
console.log(`  oscillator: ${steps} steps, radius drift ${traj.radiusDrift}, final envelope ${traj.envelopeFinal}`);
console.log(`  low-disc: ${lds.points.length} points, mean ${lds.stats.mean}`);
console.log(`  fit: status ${fit.status}, params [${fit.params.map((p) => p.toFixed(6)).join(", ")}] (true [2, 1])`);
console.log(`  spectrum: dominant bin ${domBin} (-${domBin > window.length - domBin ? window.length - domBin : "mirror " + (window.length - domBin)}), carrier ${carrierHz.toFixed(3)} Hz`);
console.log(`  control signal: ${controlPoints.length} points, carrier ${carrierHz.toFixed(3)} Hz`);
console.log(`  evidence: lab_evidence.json (fingerprint ${labFingerprint})`);
console.log(`  artifacts: spectrum.csv (${spectrumText.split("\n").length} lines), reports.tex`);
