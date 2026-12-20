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
  analyzeSpectrum,
  lfoControl,
  CONTROL_LIMITS,
  adsrControl,
  rampControl,
  jitterWalkControl,
  dampedControl,
  traceControl,
  fieldAlongPath,
  summarize,
  explainGradient,
  explainSummary,
  explainFit,
  explainSpectrum,
  explainTrajectory,
  spectrumCsv,
  toCsv,
  toJsonEvidence,
  filterControl,
  filterSamples,
  onePoleAlpha,
  onePoleCutoffHz,
  onePoleRiseTimeSeconds,
  onePoleCutoffForRiseTime,
  onePoleSettlingTimeSeconds,
  onePoleCutoffForSettlingTime,
  onePoleTimeDesign,
  onePoleGain,
  onePoleResponse,
  expSmooth,
  bandLimitSamples,
  bandLimitControl,
  bandLimitGain,
  bandLimitResponse,
  bandLimitSpanOctaves,
  bandLimitCorners,
  bandLimitTimeDesign,
  bandLimitResponseSummary,
  asymSmoothRiseDesign,
  asymSmoothSamples,
  asymSmoothControl,
  slewLimitSamples,
  slewLimitControl,
  biquadControl,
  biquadSamples,
  biquadGain,
  biquadResponse,
  biquadQForBandwidth,
  onePoleStepResponse,
  biquadStepResponse,
  biquadTimeDesign,
  filterChainSamples,
  filterChainControl,
  filterChainResponse,
  filterChainStepResponse,
  filterChainDcSummary,
  filterChainTimeDesign,
  filterChainResponsePoints,
  filterChainFrequencySummary,
  filterChainCapabilities,
  filterChainAnalysis,
  filterChainFootprint,
  filterChainControlSummary,
  shelfQForSlope,
  shelfSlopeForQ,
  asymSmoothStepResponse,
  asymSmoothFallResponse,
  asymSmoothTimeDesign,
  slewLimitStepResponse,
  slewLimitRateForRiseTime,
  biquadBandwidthHz,
  biquadCoefficients,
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
// one call since the generator batch: the lab trajectory as a frozen
// control-signal.v1 record a Connect/render adapter can consume directly
const controlSignal = dampedControl({ omega0: 2.5, gamma: 0.35, dt, steps, x0: 1, v0: 0 });

// 9b. Generator family showcase — one line each, frozen wire records -------
const lfo = lfoControl({ waveform: "triangle", freqHz: 0.25, amp: 0.5, dt, steps: 32 });
const adsr = adsrControl({ attackT: 0.25, decayT: 0.5, sustainT: 0.5, releaseT: 0.75, sustain: 0.6, dt });
const ramp = rampControl({ from: -0.8, to: 0.8, dt, steps: 16 });
const jitterWalk = jitterWalkControl({ seed: 42, step: 0.2, dt, steps: 32 });

// 9c. Offline analysis: the bounded analyzer reads the SAME damped window -
// the FFT carrier claim above must survive the honest tool round-trip.
const analysis = analyzeSpectrum(window, { sampleRateHz: 1 / dt, windowSize: 256, topK: 2 });
const dom0 = analysis.frames[0].dominant[0];

// 9d. Path traces: the analytic circle on the same dt grid, and the demo
// field f(x, y) = 0.5x^2 + sin(y) evaluated along it — the render-coupling
// primitive exercised end-to-end (one record from each new family).
const circleTrace = traceControl({ path: "circle", radius: 0.6, freqHz: 1, dt, steps: 64 });
const alongPath = fieldAlongPath(field, { path: "circle", radius: 0.6, freqHz: 1, dt, steps: 64 });

// 9e. One-pole filters: noise shaping on the wire ----------------------------
// filterControl keeps t and envelope on the wire and filters only x; the
// highpass annihilates DC exactly (state tracks x[k] == state on constants).
const smoothedWalk = filterControl(jitterWalk, { kind: "lowpass", cutoffHz: 1.5 });
const hpWalk = filterControl(jitterWalk, { kind: "highpass", cutoffHz: 1.5 });
const walkGain = onePoleGain(0.25, { kind: "lowpass", cutoffHz: 1.5, sampleRateHz: 1 / dt });
const dcKilled = filterSamples(
  Array.from({ length: 32 }, () => 1),
  { kind: "highpass", cutoffHz: 1.5, sampleRateHz: 1 / dt },
);
const maxStep = (sig) => {
  let m = 0;
  for (let i = 1; i < sig.control.length; i++) m = Math.max(m, Math.abs(sig.control[i].x - sig.control[i - 1].x));
  return m;
};

// 9f. Biquad: the same walk through a second-order section -----------------
// Same cutoff, Butterworth q: the 12 dB/octave slope smooths harder than the
// 6 dB/octave one-pole at equal cutoffs; the bandpass keeps only the band.
const bqSmoothed = biquadControl(jitterWalk, { kind: "lowpass2", cutoffHz: 1.5, q: Math.SQRT1_2 });
const loudBand = biquadControl(jitterWalk, { kind: "bandpass", cutoffHz: 1.5, q: Math.SQRT1_2 });
const bqDcKilled = biquadSamples(
  Array.from({ length: 32 }, () => 1),
  { kind: "bandpass", cutoffHz: 1.5, q: Math.SQRT1_2, sampleRateHz: 1 / dt },
);
const bqGainAtCarrier = biquadGain(0.25, { kind: "lowpass2", cutoffHz: 1.5, q: Math.SQRT1_2, sampleRateHz: 1 / dt });

// 9g. Notch and peaking: the remaining RBJ section kinds -------------------
const peakingWalk = biquadControl(jitterWalk, { kind: "peaking", cutoffHz: 1.5, q: 1, gainDb: 6 });
const notchWalk = biquadControl(jitterWalk, { kind: "notch", cutoffHz: 1.5, q: 1 });
const peakingGainAtCarrier = biquadGain(0.25, { kind: "peaking", cutoffHz: 1.5, q: 1, gainDb: 6, sampleRateHz: 1 / dt });
const notchGainAtCutoff = biquadGain(1.5, { kind: "notch", cutoffHz: 1.5, q: 1, sampleRateHz: 1 / dt });

// 9h. Response summary: phase and group delay -------------------------------
// biquadResponse reports transfer phase and group delay -d(phase)/dw in
// samples and seconds, so a renderer can see how far the filtered signal
// lags its input at the carrier.
const lpResponseAtCarrier = biquadResponse(0.25, { kind: "lowpass2", cutoffHz: 1.5, q: Math.SQRT1_2, sampleRateHz: 1 / dt });
const peakingResponseAtCarrier = biquadResponse(0.25, { kind: "peaking", cutoffHz: 1.5, q: 1, gainDb: 6, sampleRateHz: 1 / dt });
const allpassResponseAtCutoff = biquadResponse(1.5, { kind: "allpass", cutoffHz: 1.5, q: 1, sampleRateHz: 1 / dt });

// 9i. One-pole response summary: phase and group delay ----------------------
// The same response triple for the simpler one-pole family: the highpass is
// the complement of the lowpass, so its phase sits near +pi/2 at low frequency
// while the lowpass lags by a fraction of a radian.
const lpOnePoleResponse = onePoleResponse(0.25, { kind: "lowpass", cutoffHz: 1.5, sampleRateHz: 1 / dt });
const hpOnePoleResponse = onePoleResponse(0.25, { kind: "highpass", cutoffHz: 1.5, sampleRateHz: 1 / dt });

// 9j. Design helpers: bandwidth <-> Q --------------------------------------
// A renderer can ask for a resonance width in Hz instead of an abstract Q:
// the RBJ cookbook relation maps a -3 dB bandwidth (geometrically centred on
// the cutoff) to q and back. Measured against the shipped bandpass, the
// realised -3 dB width matches the request to about 1% while the cutoff stays
// at or below fs/4, and warps wider near Nyquist.
const FS_DESIGN = 128;
const designQ = biquadQForBandwidth(2, 8, FS_DESIGN);
const designBandwidth = biquadBandwidthHz(designQ, 8, FS_DESIGN);
const halfPowerMag = Math.pow(10, -3 / 20);
const measure3dB = (fc, q, fs, scanN) => {
  let prevMag = null;
  let prevF = 0;
  let loEdge = null;
  let hiEdge = null;
  for (let i = 0; i <= scanN; i++) {
    const f = (i / scanN) * (fs / 2);
    const mag = biquadGain(f, { kind: "bandpass", cutoffHz: fc, q, sampleRateHz: fs });
    if (prevMag !== null && (prevMag - halfPowerMag) * (mag - halfPowerMag) <= 0 && prevMag !== mag) {
      const edge = prevF + ((halfPowerMag - prevMag) / (mag - prevMag)) * (f - prevF);
      if (edge <= fc && loEdge === null) loEdge = edge;
      if (edge > fc && hiEdge === null) hiEdge = edge;
    }
    prevMag = mag;
    prevF = f;
  }
  return hiEdge - loEdge;
};
const designMeasuredHz = measure3dB(8, designQ, FS_DESIGN, 20000);
const designWideQ = biquadQForBandwidth(8, 32, FS_DESIGN);
const designWideMeasuredHz = measure3dB(32, designWideQ, FS_DESIGN, 20000);
const designCapEdgeQ = biquadQForBandwidth(0.25, 8, FS_DESIGN);

// 9k. One-pole design inverse: cutoff from smoothing alpha ----------------
// Bridges signal.expSmooth and filterControl: asking for smoothing alpha and
// converting to cutoff gives the same recursion on the control grid.
const designAlpha = 0.25;
const designCutoffHz = onePoleCutoffHz(designAlpha, FS_DESIGN);
const designAlphaBack = onePoleAlpha(designCutoffHz, FS_DESIGN);
const designX = [0, 1, -0.5, 0.25, 0.75, -1, 0.5, 0.1, -0.3, 0.9];
const designViaFilter = filterSamples(designX, { kind: "lowpass", cutoffHz: designCutoffHz, sampleRateHz: FS_DESIGN });
const designViaSmooth = expSmooth(designX, designAlpha);
let designMaxDiff = 0;
for (let i = 0; i < designX.length; i++) {
  const d = Math.abs(designViaFilter[i] - designViaSmooth[i]);
  if (d > designMaxDiff) designMaxDiff = d;
}
const designNyquistEdge = 1 - Math.exp(-Math.PI);

// Batch 40: extreme Q/cutoff numerical quality. The half-angle numerator
// keeps the lowpass2 cutoff coefficient accurate where 1 - cos(w0) cancels.
const tinyCutoffHz = 1e-6;
const tinyW0 = (2 * Math.PI * tinyCutoffHz) / FS_DESIGN;
const tinyClosed = Math.pow(Math.sin(tinyW0 / 2), 2) / (1 + Math.sin(tinyW0) / (2 * Math.SQRT1_2));
const tinyCoeff = biquadCoefficients({ kind: "lowpass2", cutoffHz: tinyCutoffHz, q: Math.SQRT1_2 }, FS_DESIGN);
const tinyRel = Math.abs(tinyCoeff.b0 - tinyClosed) / tinyClosed;
let anchorWorstRel = 0;
let anchorWorstAt = "";
for (const ek of ["peaking", "lowshelf", "highshelf"]) {
  for (const eg of [-36, 0, 36]) {
    for (const efc of [1e-4, 0.5, 63.999]) {
      for (const eq of [0.04, 32]) {
        const es = { kind: ek, cutoffHz: efc, q: eq, gainDb: eg, sampleRateHz: FS_DESIGN };
        const eA = Math.pow(10, eg / 40);
        const eAnchors =
          ek === "peaking"
            ? [[0, 1], [FS_DESIGN / 2, 1]]
            : ek === "lowshelf"
              ? [[0, eA * eA], [FS_DESIGN / 2, 1]]
              : [[0, 1], [FS_DESIGN / 2, eA * eA]];
        for (const [ef, ewant] of eAnchors) {
          const egot = biquadGain(ef, es);
          const erel = Math.abs(egot - ewant) / Math.max(1, Math.abs(ewant));
          if (erel > anchorWorstRel) {
            anchorWorstRel = erel;
            anchorWorstAt = `${ek} g=${eg} fc=${efc} q=${eq} f=${ef}`;
          }
        }
      }
    }
  }
}
const extremeCodeOf = (fn) => {
  try {
    fn();
    return "none";
  } catch (e) {
    return e && e.code ? e.code : String(e);
  }
};
const extremeRefusals = {
  lowpassAtNyquist: extremeCodeOf(() => biquadResponse(64, { kind: "lowpass2", cutoffHz: 0.5, q: 32, sampleRateHz: FS_DESIGN })),
  highpassAtDc: extremeCodeOf(() => biquadResponse(0, { kind: "highpass2", cutoffHz: 0.5, q: 32, sampleRateHz: FS_DESIGN })),
  notchAtCutoff: extremeCodeOf(() => biquadResponse(0.5, { kind: "notch", cutoffHz: 0.5, q: 32, sampleRateHz: FS_DESIGN })),
  bandpassAtNyquist: extremeCodeOf(() => biquadResponse(64, { kind: "bandpass", cutoffHz: 0.5, q: 32, sampleRateHz: FS_DESIGN })),
};
console.log(`  biquad extreme numerics: tiny lowpass2 b0 ${tinyCoeff.b0.toExponential(6)} vs closed ${tinyClosed.toExponential(6)} (rel ${tinyRel.toExponential(2)}), worst shelf/peaking anchor rel ${anchorWorstRel.toExponential(2)} at ${anchorWorstAt}; refusals ${Object.values(extremeRefusals).join("/")}`);

// 9l. Band-limit cascade: one-pole highpass then lowpass on the control grid
// Composing the two shipped one-pole sections removes DC drift and smooths
// fast motion in a single frozen record; a constant stream comes out
// identically zero because each section is primed from its first input.
const bandLowHz = 2;
const bandHighHz = 12;
const bandWalk = bandLimitControl(jitterWalk, { lowCutoffHz: bandLowHz, highCutoffHz: bandHighHz });
const bandChained = filterControl(
  filterControl(jitterWalk, { kind: "highpass", cutoffHz: bandLowHz }),
  { kind: "lowpass", cutoffHz: bandHighHz },
);
let bandChainMaxDiff = 0;
for (let i = 0; i < jitterWalk.control.length; i++) {
  const d = Math.abs(bandWalk.control[i].x - bandChained.control[i].x);
  if (d > bandChainMaxDiff) bandChainMaxDiff = d;
}
const bandZeroStream = bandLimitSamples(Array.from({ length: 16 }, () => 3), {
  lowCutoffHz: bandLowHz,
  highCutoffHz: bandHighHz,
  sampleRateHz: 1 / dt,
});
const bandZeroAll = bandZeroStream.every((v) => v === 0);
const bandSineFreq = 6;
const bandSineN = 2048;
const bandSine = Array.from({ length: bandSineN }, (_, i) => Math.sin((2 * Math.PI * bandSineFreq * i) / (1 / dt)));
const bandSineOut = bandLimitSamples(bandSine, { lowCutoffHz: bandLowHz, highCutoffHz: bandHighHz, sampleRateHz: 1 / dt });
let bandAcc = 0;
for (let i = 1024; i < bandSineN; i++) bandAcc += bandSineOut[i] * bandSineOut[i];
const bandMeasuredGain = Math.sqrt((2 * bandAcc) / 1024);
const bandW = 2 * Math.PI * bandSineFreq * dt;
const bandAl = 1 - Math.exp(-2 * Math.PI * bandLowHz * dt);
const bandAh = 1 - Math.exp(-2 * Math.PI * bandHighHz * dt);
const bandDen = (a) => Math.sqrt(1 + (1 - a) * (1 - a) - 2 * (1 - a) * Math.cos(bandW));
const bandAnalyticGain = (((1 - bandAl) * 2 * Math.sin(bandW / 2)) / bandDen(bandAl)) * (bandAh / bandDen(bandAh));
// 9m. Band-limit response summary: phase and group delay of the cascade
// The cascade is the product of the two one-pole transfer functions, so its
// phase is the wrapped sum of the stage phases and its group delay is the sum
// of the stage delays (which can turn negative near Nyquist, as for the
// one-pole lowpass alone).
const bandResponseAt6 = bandLimitResponse(6, { lowCutoffHz: bandLowHz, highCutoffHz: bandHighHz, sampleRateHz: 1 / dt });
const bandGainAt6 = bandLimitGain(6, { lowCutoffHz: bandLowHz, highCutoffHz: bandHighHz, sampleRateHz: 1 / dt });
const bandDelayAtNyquist = bandLimitResponse((1 / dt) / 2, {
  lowCutoffHz: bandLowHz,
  highCutoffHz: bandHighHz,
  sampleRateHz: 1 / dt,
}).groupDelaySamples;
// 9n. Asymmetric smoothing: attack on rises, release on falls --------------
// The control smoother uses the attack cutoff while the target sits above the
// state and the release cutoff otherwise; equal cutoffs reduce exactly to the
// one-pole lowpass, and constants pass through unchanged.
const asymStepX = [0, 0, 1, 1, 1, 1, 0, 0, 0, 0];
const asymStep = asymSmoothSamples(asymStepX, { attackCutoffHz: 2, releaseCutoffHz: 12, sampleRateHz: 1 / dt });
const asymRiseFirst = asymSmoothSamples([0, 1], { attackCutoffHz: 2, releaseCutoffHz: 12, sampleRateHz: 1 / dt })[1];
const asymFallFirst = asymSmoothSamples([1, 0], { attackCutoffHz: 2, releaseCutoffHz: 12, sampleRateHz: 1 / dt })[1];
const asymEqualWalk = asymSmoothControl(jitterWalk, { attackCutoffHz: 4, releaseCutoffHz: 4 });
const asymEqualLowpass = filterControl(jitterWalk, { kind: "lowpass", cutoffHz: 4 });
let asymEqualMaxDiff = 0;
for (let i = 0; i < jitterWalk.control.length; i++) {
  const d = Math.abs(asymEqualWalk.control[i].x - asymEqualLowpass.control[i].x);
  if (d > asymEqualMaxDiff) asymEqualMaxDiff = d;
}
const asymWalk = asymSmoothControl(jitterWalk, { attackCutoffHz: 1, releaseCutoffHz: 12 });
// 9o. Slew-rate limiter: cap the rate of change in units per second ---------
// The limiter clamps each sample to the previous state +/- maxRatePerSecond /
// sampleRateHz; constants pass through, the output stays inside the input
// range, and no finite input can overflow the clamp.
const slewSpec = { maxRatePerSecond: 8, sampleRateHz: 1 / dt };
const slewStep = slewLimitSamples([0, 1, 1, 1, 0, -1], slewSpec);
const slewWalk = slewLimitControl(jitterWalk, { maxRatePerSecond: 4 });
let slewWalkMaxStep = 0;
for (let i = 1; i < slewWalk.control.length; i++) {
  const d = Math.abs(slewWalk.control[i].x - slewWalk.control[i - 1].x);
  if (d > slewWalkMaxStep) slewWalkMaxStep = d;
}
const slewPassX = [0, 0.25, -0.5, 1];
const slewPass = slewLimitSamples(slewPassX, { maxRatePerSecond: 1000, sampleRateHz: 1 / dt });
const slewPassThrough = slewPass.every((v, i) => v === slewPassX[i]);
// 9p. Shelving biquads: plateau boost with the midpoint gain at fc -----------
// The lowshelf/highshelf sections use the RBJ Q-variant; DC and Nyquist gains
// are A^2 and 1 (or swapped), the gain at fc is A, and at q = 1/sqrt2 the
// transition is monotone with no overshoot.
const shelfLowSpec = { kind: "lowshelf", cutoffHz: 8, q: Math.SQRT1_2, gainDb: 12, sampleRateHz: FS_DESIGN };
const shelfHighSpec = { ...shelfLowSpec, kind: "highshelf" };
const shelfLowDc = biquadGain(0, shelfLowSpec);
const shelfLowFc = biquadGain(8, shelfLowSpec);
const shelfLowNyq = biquadGain(FS_DESIGN / 2, shelfLowSpec);
const shelfHighDc = biquadGain(0, shelfHighSpec);
const shelfHighFc = biquadGain(8, shelfHighSpec);
const shelfHighNyq = biquadGain(FS_DESIGN / 2, shelfHighSpec);
const shelfFlatFirst = biquadSamples([1, 1, 1, 1], shelfLowSpec)[0];

// 9q. Step-response characterisation ----------------------------------------
// The unit step starts at sample 1 ([0, 1, 1, ...]) because zero-delay
// priming holds a step at sample 0 at its steady state. Metrics: 10-90%
// rise (linear interpolation), peak overshoot vs finalValue, 2% settling.
const stepOnePole = onePoleStepResponse({ kind: "lowpass", cutoffHz: 4, sampleRateHz: FS_DESIGN }, 512);
const stepResonant = biquadStepResponse(
  { kind: "lowpass2", cutoffHz: 8, q: 4, sampleRateHz: FS_DESIGN },
  1024,
);
const stepShelf = biquadStepResponse(
  { kind: "lowshelf", cutoffHz: 8, q: Math.SQRT1_2, gainDb: 12, sampleRateHz: FS_DESIGN },
  1024,
);

// 9r. Bounded filter-stage chains --------------------------------------------
// A chain applies shipped stages in order with no arithmetic of its own.
// Each stage suffix accumulates in the generator; the envelope is untouched.
const chainStages = [
  { op: "bandLimit", lowCutoffHz: 2, highCutoffHz: 24, sampleRateHz: FS_DESIGN },
  { op: "asymSmooth", attackCutoffHz: 2, releaseCutoffHz: 12, sampleRateHz: FS_DESIGN },
  { op: "slewLimit", maxRatePerSecond: 24, sampleRateHz: FS_DESIGN },
];
const chainStep = filterChainSamples([0, 1, 1, 1, 0, 0, -1, -1, -1, 0, 0, 0, 0, 0, 0, 0], chainStages);
const chainStepMaxStep = chainStep.reduce((m, v, i) => (i === 0 ? 0 : Math.max(m, Math.abs(v - chainStep[i - 1]))), 0);
const chainControl = filterChainControl(jitterWalk, chainStages);
const chainControlSummary = filterChainControlSummary(jitterWalk, chainStages);
console.log(`  chain control summary: ${chainControlSummary.stageCount} stages, ${chainControlSummary.pointCount} points at ${chainControlSummary.sampleRateHz} Hz, generator "${chainControlSummary.generator}"`);

// Batch 46: numerical quality at extreme stage parameters — finiteness and
// documented refusals (the test-only pass keeps its evidence here).
const extremeChainStages = [
  { op: "biquad", kind: "lowpass2", cutoffHz: 1e-4, q: 32, sampleRateHz: FS_DESIGN },
  { op: "biquad", kind: "peaking", cutoffHz: 63.999, q: 32, gainDb: 36, sampleRateHz: FS_DESIGN },
  { op: "biquad", kind: "lowshelf", cutoffHz: 1e-4, q: 0.01, gainDb: -36, sampleRateHz: FS_DESIGN },
  { op: "bandLimit", lowCutoffHz: 1e-4, highCutoffHz: 63.999, sampleRateHz: FS_DESIGN },
  { op: "slewLimit", maxRatePerSecond: 1e-6, sampleRateHz: FS_DESIGN },
  { op: "lowpass", cutoffHz: 63.999, sampleRateHz: FS_DESIGN },
];
const extremeX = Array.from({ length: 64 }, (_, i) => Math.sin(i * 0.3));
const extremeY = filterChainSamples(extremeX, extremeChainStages);
const extremeLti = extremeChainStages.filter((s) => s.op !== "slewLimit");
const extremeResp = filterChainResponse(8, extremeLti);
const extremeSlowStages = [
  { op: "biquad", kind: "lowpass2", cutoffHz: 1e-4, q: 32, sampleRateHz: FS_DESIGN },
  { op: "lowpass", cutoffHz: 63.999, sampleRateHz: FS_DESIGN },
];
const extremeSlowStep = extremeCodeOf(() => filterChainStepResponse(extremeSlowStages, 512));
const extremeFastStages = [
  { op: "biquad", kind: "lowpass2", cutoffHz: 63.999, q: 32, sampleRateHz: FS_DESIGN },
  { op: "biquad", kind: "peaking", cutoffHz: 63.999, q: 32, gainDb: 36, sampleRateHz: FS_DESIGN },
  { op: "lowpass", cutoffHz: 63.999, sampleRateHz: FS_DESIGN },
];
const extremeFastStep = filterChainStepResponse(extremeFastStages, 512);
const extremeFastDc = filterChainDcSummary(extremeFastStages).chainDcGain;
const extremeDc16 = filterChainDcSummary(
  Array.from({ length: 16 }, () => ({ op: "biquad", kind: "lowshelf", cutoffHz: 32, q: Math.SQRT1_2, gainDb: 36, sampleRateHz: FS_DESIGN })),
);
console.log(`  chain extreme numerics: ${extremeY.length} samples finite ${extremeY.every(Number.isFinite)}, resp@8Hz ${extremeResp.magnitude.toExponential(3)}, slow step refusal ${extremeSlowStep}, fast step final ${extremeFastStep.finalValue} (dc match ${extremeFastStep.finalValue === extremeFastDc}), 16-shelf dc ${extremeDc16.chainDcGain.toExponential(3)}`);
// Batch 48: control generators at the grid edges — minimal and maximal
// grids stay finite and honest.
const edgeMinLfo = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / FS_DESIGN, steps: 1 });
const edgeMaxLfo = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / FS_DESIGN, steps: CONTROL_LIMITS.maxSteps });
const edgeTiny = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1e-308, steps: 4 });
const edgeTinyRefusal = extremeCodeOf(() => lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1e-310, steps: 4 }));
console.log(`  control edge grids: min ${edgeMinLfo.control.length} points, max ${edgeMaxLfo.control.length} points (limit ${CONTROL_LIMITS.maxSteps}), tiny-dt rate ${edgeTiny.sampleRateHz.toExponential(0)}, subnormal-dt refusal ${edgeTinyRefusal}`);
// Batch 49: every control filter family on the minimal 2-point grid.
const minSig = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / FS_DESIGN, steps: 1 });
const minFp = filterControl(minSig, { kind: "lowpass", cutoffHz: 4 });
const minBl = bandLimitControl(minSig, { lowCutoffHz: 1e-4, highCutoffHz: 63.999, sampleRateHz: FS_DESIGN });
const minAsym = asymSmoothControl(minSig, { attackCutoffHz: 63.999, releaseCutoffHz: 1e-4, sampleRateHz: FS_DESIGN });
const minSlewHuge = slewLimitControl(minSig, { maxRatePerSecond: 1e9, sampleRateHz: FS_DESIGN });
const minSlewTiny = slewLimitControl(minSig, { maxRatePerSecond: 1e-6, sampleRateHz: FS_DESIGN });
const minBq = biquadControl(minSig, { kind: "lowpass2", cutoffHz: 4, q: Math.SQRT1_2, sampleRateHz: FS_DESIGN });
const minFinite = (r) => r.control.length === 2 && r.control.every((p) => Number.isFinite(p.x) && Number.isFinite(p.t) && Number.isFinite(p.envelope));
console.log(`  minimal-grid control filters: one-pole ${minFinite(minFp)}, bandLimit ${minFinite(minBl)}, asym ${minFinite(minAsym)}, slew(huge) ${minFinite(minSlewHuge)} pass-through ${minSlewHuge.control[1].x === minSig.control[1].x}, slew(tiny) ${minFinite(minSlewTiny)}, biquad ${minFinite(minBq)} pass-through-freeze ${!Object.isFrozen(minBq.control[0])}`);
// Batch 47: extreme step responses across the family — fast sections measure,
// slow sections refuse honestly inside the window.
const exBqFast = biquadStepResponse({ kind: "lowpass2", cutoffHz: 63.999, q: 32, sampleRateHz: FS_DESIGN }, 512);
const exBqSlow = extremeCodeOf(() => biquadStepResponse({ kind: "lowpass2", cutoffHz: 1e-4, q: 32, sampleRateHz: FS_DESIGN }, 512));
const exOpFast = onePoleStepResponse({ kind: "lowpass", cutoffHz: 63.999, sampleRateHz: FS_DESIGN }, 512);
const exOpSlow = extremeCodeOf(() => onePoleStepResponse({ kind: "lowpass", cutoffHz: 1e-4, sampleRateHz: FS_DESIGN }, 512));
const exAsymSlow = extremeCodeOf(() => asymSmoothStepResponse({ attackCutoffHz: 1e-4, releaseCutoffHz: 63.999, sampleRateHz: FS_DESIGN }, 512));
const exSlewFast = slewLimitStepResponse({ maxRatePerSecond: 1e9, sampleRateHz: FS_DESIGN }, 512);
const exSlewSlow = extremeCodeOf(() => slewLimitStepResponse({ maxRatePerSecond: 1e-6, sampleRateHz: FS_DESIGN }, 512));
console.log(`  extreme step responses: bq fast rise ${exBqFast.riseTimeSamples.toFixed(4)} samples (overshoot ${exBqFast.overshootFraction.toExponential(2)}) / slow ${exBqSlow}; one-pole fast rise ${exOpFast.riseTimeSamples.toFixed(4)} / slow ${exOpSlow}; asym slow ${exAsymSlow}; slew fast rise ${exSlewFast.riseTimeSamples} settle ${exSlewFast.settlingSamples} / slow ${exSlewSlow}`);
const chainEnvelopeKept = chainControl.control.every((p, i) => p.envelope === jitterWalk.control[i].envelope);
const asymStepResp = asymSmoothStepResponse({ attackCutoffHz: 4, releaseCutoffHz: 12, sampleRateHz: FS_DESIGN }, 256);
const slewStepResp = slewLimitStepResponse({ maxRatePerSecond: 16, sampleRateHz: FS_DESIGN }, 256);
const chainResponseStages = [
  { op: "highpass", cutoffHz: 3, sampleRateHz: FS_DESIGN },
  { op: "biquad", kind: "peaking", cutoffHz: 14, q: 2.5, gainDb: 6, sampleRateHz: FS_DESIGN },
  { op: "lowpass", cutoffHz: 40, sampleRateHz: FS_DESIGN },
];
const chainResp = filterChainResponse(7.5, chainResponseStages);
const chainRespGrid = filterChainResponsePoints([4, 7.5, 16], chainResponseStages);
const chainRespExtremes = filterChainResponsePoints([1e-6, 63.999999, 64], chainResponseStages);
const chainFreqSummary = filterChainFrequencySummary([4, 7.5, 16], chainResponseStages);
const chainStepStages = [
  { op: "lowpass", cutoffHz: 4, sampleRateHz: FS_DESIGN },
  { op: "biquad", kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: FS_DESIGN },
  { op: "slewLimit", maxRatePerSecond: 16, sampleRateHz: FS_DESIGN },
];
const chainStepResp = filterChainStepResponse(chainStepStages, 256);
const chainDcSummary = filterChainDcSummary(chainStepStages);
const chainTimeDesign = filterChainTimeDesign(chainStepStages, 256);
const chainCapabilities = filterChainCapabilities(chainStepStages);
// Batch 41: one-call analysis — time-varying chain skips the frequency
// summary (null); the all-LTI highpass chain has zero DC so step is null.
const chainAnalysisTv = filterChainAnalysis([4, 7.5, 16], chainStepStages, 256);
const chainAnalysisZero = filterChainAnalysis([4, 7.5, 16], chainResponseStages, 256);
const chainFootprint = filterChainFootprint(chainStepStages);
console.log(`  chain footprint: ${chainFootprint.stageCount} stage(s) at ${chainFootprint.sampleRateHz} Hz — ${chainFootprint.stages.map((s) => `${s.op}${s.biquadKind ? "/" + s.biquadKind : ""}{${Object.entries(s.parameters).map(([k, v]) => `${k}=${v}`).join(",")}} dc ${s.dcGain.toFixed(6)}`).join("; ")}`);
console.log(`  chain analysis (time-varying): freq summary ${chainAnalysisTv.frequencySummary === null ? "skipped (null)" : "ran"}, step final ${chainAnalysisTv.stepResponse !== null ? chainAnalysisTv.stepResponse.finalValue.toFixed(6) : "null"}; (all-LTI zero-DC): freq points ${chainAnalysisZero.frequencySummary !== null ? chainAnalysisZero.frequencySummary.points.length : "null"}, step ${chainAnalysisZero.stepResponse === null ? "skipped (null)" : "ran"}`);
const riseCutoffHz = 4;
const riseDesignSeconds = onePoleRiseTimeSeconds(riseCutoffHz, FS_DESIGN);
const riseDesignBack = onePoleCutoffForRiseTime(riseDesignSeconds, FS_DESIGN);
const riseDesignStep = onePoleStepResponse(
  { kind: "lowpass", cutoffHz: riseCutoffHz, sampleRateHz: FS_DESIGN },
  256,
);const settleCutoffHz = 4;
const settleDesignSeconds = onePoleSettlingTimeSeconds(settleCutoffHz, FS_DESIGN);
const settleDesignBack = onePoleCutoffForSettlingTime(settleDesignSeconds, FS_DESIGN);
const settleDesignStep = onePoleStepResponse(
  { kind: "lowpass", cutoffHz: settleCutoffHz, sampleRateHz: FS_DESIGN },
  256,
);const timeDesign = onePoleTimeDesign(4, FS_DESIGN);
const bandDesignCorners = bandLimitCorners(8, 2, FS_DESIGN);
const bandDesignSpanBack = bandLimitSpanOctaves(
  bandDesignCorners.lowCutoffHz,
  bandDesignCorners.highCutoffHz,
  FS_DESIGN,
);
const bandTimeDesign = bandLimitTimeDesign(bandDesignCorners.lowCutoffHz, bandDesignCorners.highCutoffHz, FS_DESIGN);
const bandRespSummary = bandLimitResponseSummary(bandDesignCorners.lowCutoffHz, bandDesignCorners.highCutoffHz, FS_DESIGN);
console.log(`  band response summary: dc ${bandRespSummary.dcGain}, centre ${bandRespSummary.centerHz.toFixed(4)} Hz gain ${bandRespSummary.centerGain.toFixed(6)} (magnitude ${bandRespSummary.centerMagnitude.toFixed(6)}), nyquist ${bandRespSummary.nyquistGain.toFixed(6)}, centre gd ${bandRespSummary.centerGroupDelaySamples.toFixed(4)} samples`);
const asymDesign = asymSmoothRiseDesign(0.02, 0.2, FS_DESIGN);
const asymDesignStep = asymSmoothStepResponse(asymDesign, 512);
const asymFall = asymSmoothFallResponse(asymDesign, 512);
const asymTimeSummary = asymSmoothTimeDesign(0.02, 0.2, FS_DESIGN, 512);
const bqTimeDesign = biquadTimeDesign({ kind: "lowpass2", cutoffHz: 8, q: Math.SQRT1_2, sampleRateHz: FS_DESIGN }, 256);
const slrDesign = slewLimitRateForRiseTime(0.05, FS_DESIGN);
const slrDesignStep = slewLimitStepResponse(slrDesign, 64);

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
  generators: {
    lfo: { generator: lfo.generator, carrierHz: lfo.carrierHz, points: lfo.control.length },
    adsr: { generator: adsr.generator, points: adsr.control.length },
    ramp: { generator: ramp.generator, points: ramp.control.length },
    jitterWalk: { generator: jitterWalk.generator, seed: jitterWalk.seed, points: jitterWalk.control.length },
  },
  analysis: {
    kind: analysis.kind,
    frames: analysis.frames.length,
    firstFrame: analysis.frames[0],
    carrierAgreement: {
      analyticHz: controlSignal.carrierHz,
      fftBinHz: carrierHz,
      estimatedHz: dom0.hz,
      estimatedMagnitude: dom0.magnitude,
    },
  },
  slewRiseDesign: {
    maxRatePerSecond: slrDesign.maxRatePerSecond,
    sampleRateHz: slrDesign.sampleRateHz,
    riseTimeSeconds: slrDesign.riseTimeSeconds,
    maxStep: slrDesign.maxStep,
    measuredRiseSeconds: slrDesignStep.riseTimeSeconds,
    measuredRiseSamples: slrDesignStep.riseTimeSamples,
  },
  biquadExtremeNumerics: {
    tinyCutoffHz,
    tinyB0: tinyCoeff.b0,
    tinyClosed,
    tinyRel,
    anchorWorstRel,
    anchorWorstAt,
    refusals: extremeRefusals,
  },
  chainAnalysis: {
    tv: {
      kind: chainAnalysisTv.kind,
      stageCount: chainAnalysisTv.stageCount,
      sampleRateHz: chainAnalysisTv.sampleRateHz,
      allLti: chainAnalysisTv.capabilities.allLti,
      supportsResponse: chainAnalysisTv.capabilities.supportsResponse,
      supportsStepResponse: chainAnalysisTv.capabilities.supportsStepResponse,
      frequencySummaryNull: chainAnalysisTv.frequencySummary === null,
      stepFinalValue: chainAnalysisTv.stepResponse !== null ? chainAnalysisTv.stepResponse.finalValue : null,
      dcGain: chainAnalysisTv.dcSummary.chainDcGain,
    },
    zeroDc: {
      kind: chainAnalysisZero.kind,
      stageCount: chainAnalysisZero.stageCount,
      sampleRateHz: chainAnalysisZero.sampleRateHz,
      supportsResponse: chainAnalysisZero.capabilities.supportsResponse,
      supportsStepResponse: chainAnalysisZero.capabilities.supportsStepResponse,
      frequencySummaryNull: chainAnalysisZero.frequencySummary === null,
      pointCount: chainAnalysisZero.frequencySummary !== null ? chainAnalysisZero.frequencySummary.points.length : null,
      stepResponseNull: chainAnalysisZero.stepResponse === null,
      dcGain: chainAnalysisZero.dcSummary.chainDcGain,
    },
  },
  chainFootprint: {
    kind: chainFootprint.kind,
    stageCount: chainFootprint.stageCount,
    sampleRateHz: chainFootprint.sampleRateHz,
    stages: chainFootprint.stages.map((s) => ({
      index: s.index,
      op: s.op,
      biquadKind: s.biquadKind ?? null,
      parameters: { ...s.parameters },
      dcGain: s.dcGain,
    })),
  },
  filters: {
    smoothedWalk: {
      generator: smoothedWalk.generator,
      points: smoothedWalk.control.length,
      method: smoothedWalk.method,
      rawMaxStep: maxStep(jitterWalk),
      smoothedMaxStep: maxStep(smoothedWalk),
    },
    hpWalk: { generator: hpWalk.generator, points: hpWalk.control.length },
    lfoGainAtCarrier: walkGain,
    dcKilledMax: Math.max(...dcKilled.map(Math.abs)),
  },
  biquad: {
    bqSmoothedWalk: {
      generator: bqSmoothed.generator,
      points: bqSmoothed.control.length,
      method: bqSmoothed.method,
      bqSmoothedMaxStep: maxStep(bqSmoothed),
    },
    loudBand: { generator: loudBand.generator, points: loudBand.control.length },
    bqGainAtCarrier,
    bqDcKilledMax: Math.max(...bqDcKilled.map(Math.abs)),
  },
  biquadKinds: {
    peakingWalk: { generator: peakingWalk.generator, points: peakingWalk.control.length },
    notchWalk: { generator: notchWalk.generator, points: notchWalk.control.length },
    peakingGainAtCarrier,
    notchGainAtCutoff,
  },
  biquadResponse: {
    lowpassAtCarrier: lpResponseAtCarrier,
    peakingAtCarrier: peakingResponseAtCarrier,
    allpassAtCutoff: allpassResponseAtCutoff,
  },
  onePoleResponse: {
    lowpassAtCarrier: lpOnePoleResponse,
    highpassAtCarrier: hpOnePoleResponse,
  },
  biquadDesign: {
    fs: FS_DESIGN,
    requestedHz: 2,
    qForBandwidth: designQ,
    bandwidthForQ: designBandwidth,
    measured3dBHz: designMeasuredHz,
    wideCutoffHz: 32,
    wideRequestedHz: 8,
    wideQ: designWideQ,
    wideMeasured3dBHz: designWideMeasuredHz,
    capEdgeQ: designCapEdgeQ,
  },
  onePoleDesign: {
    fs: FS_DESIGN,
    alpha: designAlpha,
    cutoffHz: designCutoffHz,
    alphaBack: designAlphaBack,
    expSmoothMaxDiff: designMaxDiff,
    nyquistEdgeAlpha: designNyquistEdge,
  },
  bandLimit: {
    lowCutoffHz: bandLowHz,
    highCutoffHz: bandHighHz,
    chainMaxDiff: bandChainMaxDiff,
    constantAllZero: bandZeroAll,
    sineFreqHz: bandSineFreq,
    measuredGain: bandMeasuredGain,
    analyticGain: bandAnalyticGain,
  },
  bandLimitResponse: {
    freqHz: 6,
    magnitude: bandResponseAt6.magnitude,
    phaseRad: bandResponseAt6.phaseRad,
    groupDelaySamples: bandResponseAt6.groupDelaySamples,
    groupDelaySeconds: bandResponseAt6.groupDelaySeconds,
    gainAtFreq: bandGainAt6,
    delayAtNyquistSamples: bandDelayAtNyquist,
  },
  asymSmooth: {
    attackCutoffHz: 2,
    releaseCutoffHz: 12,
    step: asymStep,
    riseFirstSample: asymRiseFirst,
    fallFirstSample: asymFallFirst,
    equalMaxDiff: asymEqualMaxDiff,
  },  slewLimit: {
    maxRatePerSecond: 8,
    sampleRateHz: 1 / dt,
    step: slewStep,
    walkMaxStep: slewWalkMaxStep,
    walkLimitPerSample: 4 / (1 / dt),
    passThroughWhenLarge: slewPassThrough,
  },  shelf: {
    cutoffHz: 8,
    gainDb: 12,
    q: Math.SQRT1_2,
    sampleRateHz: FS_DESIGN,
    lowDc: shelfLowDc,
    lowFc: shelfLowFc,
    lowNyq: shelfLowNyq,
    highDc: shelfHighDc,
    highFc: shelfHighFc,
    highNyq: shelfHighNyq,
    constantFirst: shelfFlatFirst,
  },  stepResponse: {
    sampleRateHz: FS_DESIGN,
    onePoleLowpass: {
      cutoffHz: 4,
      alpha: stepOnePole.alpha,
      finalValue: stepOnePole.finalValue,
      riseTimeSamples: stepOnePole.riseTimeSamples,
      riseTimeSeconds: stepOnePole.riseTimeSeconds,
      peakValue: stepOnePole.peakValue,
      overshootFraction: stepOnePole.overshootFraction,
      settlingSamples: stepOnePole.settlingSamples,
      settlingSeconds: stepOnePole.settlingSeconds,
      monotone: stepOnePole.monotone,
    },
    resonantLowpass: {
      cutoffHz: 8,
      q: 4,
      finalValue: stepResonant.finalValue,
      riseTimeSamples: stepResonant.riseTimeSamples,
      peakValue: stepResonant.peakValue,
      overshootFraction: stepResonant.overshootFraction,
      settlingSamples: stepResonant.settlingSamples,
      monotone: stepResonant.monotone,
    },
    lowshelf: {
      cutoffHz: 8,
      q: Math.SQRT1_2,
      gainDb: 12,
      finalValue: stepShelf.finalValue,
      riseTimeSamples: stepShelf.riseTimeSamples,
      peakValue: stepShelf.peakValue,
      overshootFraction: stepShelf.overshootFraction,
      settlingSamples: stepShelf.settlingSamples,
      monotone: stepShelf.monotone,
    },
  },
  bandDesign: {
    centerHz: bandDesignCorners.centerHz,
    spanOctaves: bandDesignCorners.spanOctaves,
    sampleRateHz: bandDesignCorners.sampleRateHz,
    lowCutoffHz: bandDesignCorners.lowCutoffHz,
    highCutoffHz: bandDesignCorners.highCutoffHz,
    spanBackOctaves: bandDesignSpanBack,
  },
  bandTimeDesign: {
    kind: bandTimeDesign.kind,
    lowCutoffHz: bandTimeDesign.lowCutoffHz,
    highCutoffHz: bandTimeDesign.highCutoffHz,
    spanOctaves: bandTimeDesign.spanOctaves,
    sampleRateHz: bandTimeDesign.sampleRateHz,
    lowAlpha: bandTimeDesign.lowCorner.alpha,
    lowTauSeconds: bandTimeDesign.lowCorner.tauSeconds,
    lowRiseSeconds: bandTimeDesign.lowCorner.riseTimeSeconds,
    lowSettlingSeconds: bandTimeDesign.lowCorner.settlingTimeSeconds,
    lowNyquistFraction: bandTimeDesign.lowCorner.cutoffFractionOfNyquist,
    highAlpha: bandTimeDesign.highCorner.alpha,
    highTauSeconds: bandTimeDesign.highCorner.tauSeconds,
    highRiseSeconds: bandTimeDesign.highCorner.riseTimeSeconds,
    highSettlingSeconds: bandTimeDesign.highCorner.settlingTimeSeconds,
    highNyquistFraction: bandTimeDesign.highCorner.cutoffFractionOfNyquist,
    nyquistHz: bandTimeDesign.highCorner.nyquistHz,
  },
  bandRespSummary: {
    kind: bandRespSummary.kind,
    lowCutoffHz: bandRespSummary.lowCutoffHz,
    highCutoffHz: bandRespSummary.highCutoffHz,
    sampleRateHz: bandRespSummary.sampleRateHz,
    spanOctaves: bandRespSummary.spanOctaves,
    centerHz: bandRespSummary.centerHz,
    dcGain: bandRespSummary.dcGain,
    centerGain: bandRespSummary.centerGain,
    nyquistGain: bandRespSummary.nyquistGain,
    centerMagnitude: bandRespSummary.centerMagnitude,
    centerPhaseRad: bandRespSummary.centerPhaseRad,
    centerGroupDelaySamples: bandRespSummary.centerGroupDelaySamples,
    centerGroupDelaySeconds: bandRespSummary.centerGroupDelaySeconds,
  },
  asymDesign: {
    attackRiseSeconds: asymDesign.attackRiseSeconds,
    releaseRiseSeconds: asymDesign.releaseRiseSeconds,
    attackCutoffHz: asymDesign.attackCutoffHz,
    releaseCutoffHz: asymDesign.releaseCutoffHz,
    sampleRateHz: asymDesign.sampleRateHz,
    attackAlpha: asymDesign.attackAlpha,
    releaseAlpha: asymDesign.releaseAlpha,
    attackStepRiseSeconds: asymDesignStep.riseTimeSeconds,
  },
  asymFallDesign: {
    kind: asymFall.kind,
    attackCutoffHz: asymFall.attackCutoffHz,
    releaseCutoffHz: asymFall.releaseCutoffHz,
    sampleRateHz: asymFall.sampleRateHz,
    attackAlpha: asymFall.attackAlpha,
    releaseAlpha: asymFall.releaseAlpha,
    finalValue: asymFall.finalValue,
    fallTimeSamples: asymFall.fallTimeSamples,
    fallTimeSeconds: asymFall.fallTimeSeconds,
    settlingSamples: asymFall.settlingSamples,
    settlingTimeSeconds: asymFall.settlingTimeSeconds,
    monotone: asymFall.monotone,
  },
  asymTimeDesign: {
    kind: asymTimeSummary.kind,
    attackRiseSeconds: asymTimeSummary.attackRiseSeconds,
    releaseRiseSeconds: asymTimeSummary.releaseRiseSeconds,
    attackCutoffHz: asymTimeSummary.attackCutoffHz,
    releaseCutoffHz: asymTimeSummary.releaseCutoffHz,
    sampleRateHz: asymTimeSummary.sampleRateHz,
    attackAlpha: asymTimeSummary.attackAlpha,
    releaseAlpha: asymTimeSummary.releaseAlpha,
    tauAttackSeconds: asymTimeSummary.tauAttackSeconds,
    tauReleaseSeconds: asymTimeSummary.tauReleaseSeconds,
    nyquistHz: asymTimeSummary.nyquistHz,
    attackCutoffFractionOfNyquist: asymTimeSummary.attackCutoffFractionOfNyquist,
    releaseCutoffFractionOfNyquist: asymTimeSummary.releaseCutoffFractionOfNyquist,
    upwardRiseSeconds: asymTimeSummary.upwardStep.riseTimeSeconds,
    upwardRiseSamples: asymTimeSummary.upwardStep.riseTimeSamples,
    upwardSettlingSamples: asymTimeSummary.upwardStep.settlingSamples,
    downwardFallSeconds: asymTimeSummary.downwardStep.fallTimeSeconds,
    downwardFallSamples: asymTimeSummary.downwardStep.fallTimeSamples,
    downwardSettlingSamples: asymTimeSummary.downwardStep.settlingSamples,
    downwardFinalValue: asymTimeSummary.downwardStep.finalValue,
  },  biquadTimeDesign: {
    kind: bqTimeDesign.kind,
    cutoffHz: bqTimeDesign.cutoffHz,
    q: bqTimeDesign.q,
    sampleRateHz: bqTimeDesign.sampleRateHz,
    coefficients: {
      b0: bqTimeDesign.coefficients.b0,
      b1: bqTimeDesign.coefficients.b1,
      b2: bqTimeDesign.coefficients.b2,
      a1: bqTimeDesign.coefficients.a1,
      a2: bqTimeDesign.coefficients.a2,
    },
    dcGain: bqTimeDesign.dcGain,
    stepResponse: {
      finalValue: bqTimeDesign.stepResponse.finalValue,
      riseTimeSamples: bqTimeDesign.stepResponse.riseTimeSamples,
      settlingSamples: bqTimeDesign.stepResponse.settlingSamples,
      overshootFraction: bqTimeDesign.stepResponse.overshootFraction,
      monotone: bqTimeDesign.stepResponse.monotone,
    },
  },
  timeDesign: {
    cutoffHz: timeDesign.cutoffHz,
    sampleRateHz: timeDesign.sampleRateHz,
    alpha: timeDesign.alpha,
    tauSeconds: timeDesign.tauSeconds,
    riseTimeSeconds: timeDesign.riseTimeSeconds,
    settlingTimeSeconds: timeDesign.settlingTimeSeconds,
    nyquistHz: timeDesign.nyquistHz,
    cutoffFractionOfNyquist: timeDesign.cutoffFractionOfNyquist,
  },
  settleDesign: {
    cutoffHz: settleCutoffHz,
    sampleRateHz: FS_DESIGN,
    settlingTimeSeconds: settleDesignSeconds,
    cutoffBack: settleDesignBack,
    analyticSettleSamples: settleDesignSeconds * FS_DESIGN,
    stepSettleSamples: settleDesignStep.settlingSamples,
    stepSettleSeconds: settleDesignStep.settlingSeconds,
  },
  riseDesign: {
    cutoffHz: riseCutoffHz,
    sampleRateHz: FS_DESIGN,
    alpha: onePoleAlpha(riseCutoffHz, FS_DESIGN),
    riseTimeSeconds: riseDesignSeconds,
    cutoffBack: riseDesignBack,
    analyticRiseSamples: riseDesignSeconds * FS_DESIGN,
    stepRiseSamples: riseDesignStep.riseTimeSamples,
    stepRiseSeconds: riseDesignStep.riseTimeSeconds,
  },
  chainTimeDesign: {
    kind: chainTimeDesign.kind,
    stageCount: chainTimeDesign.stageCount,
    sampleRateHz: chainTimeDesign.sampleRateHz,
    allLti: chainTimeDesign.allLti,
    dcChainDcGain: chainTimeDesign.dcSummary.chainDcGain,
    finalValue: chainTimeDesign.stepResponse.finalValue,
    riseTimeSamples: chainTimeDesign.stepResponse.riseTimeSamples,
    settlingSamples: chainTimeDesign.stepResponse.settlingSamples,
    overshootFraction: chainTimeDesign.stepResponse.overshootFraction,
    monotone: chainTimeDesign.stepResponse.monotone,
  },
  chainDcSummary: {
    kind: chainDcSummary.kind,
    stageCount: chainDcSummary.stageCount,
    sampleRateHz: chainDcSummary.sampleRateHz,
    stageGains: chainDcSummary.stageGains.map((g) => ({ index: g.index, op: g.op, dcGain: g.dcGain })),
    chainDcGain: chainDcSummary.chainDcGain,
  },
  chainStepResponse: {
    kind: chainStepResp.kind,
    stageCount: chainStepResp.stageCount,
    sampleRateHz: chainStepResp.sampleRateHz,
    windowSamples: chainStepResp.windowSamples,
    finalValue: chainStepResp.finalValue,
    riseTimeSamples: chainStepResp.riseTimeSamples,
    riseTimeSeconds: chainStepResp.riseTimeSeconds,
    peakSample: chainStepResp.peakSample,
    peakValue: chainStepResp.peakValue,
    overshootFraction: chainStepResp.overshootFraction,
    settlingSamples: chainStepResp.settlingSamples,
    settlingSeconds: chainStepResp.settlingSeconds,
    monotone: chainStepResp.monotone,
  },
  chainCapabilities: {
    kind: chainCapabilities.kind,
    stageCount: chainCapabilities.stageCount,
    sampleRateHz: chainCapabilities.sampleRateHz,
    dcGain: chainCapabilities.dcGain,
    allLti: chainCapabilities.allLti,
    supportsResponse: chainCapabilities.supportsResponse,
    supportsStepResponse: chainCapabilities.supportsStepResponse,
  },
  chainFrequencySummary: {
    kind: chainFreqSummary.kind,
    stageCount: chainFreqSummary.stageCount,
    sampleRateHz: chainFreqSummary.sampleRateHz,
    nyquistHz: chainFreqSummary.nyquistHz,
    pointCount: chainFreqSummary.points.length,
    dcChainDcGain: chainFreqSummary.dcSummary.chainDcGain,
    points: chainFreqSummary.points.map((p) => ({
      freqHz: p.freqHz,
      magnitude: p.magnitude,
      phaseRad: p.phaseRad,
      groupDelaySamples: p.groupDelaySamples,
      groupDelaySeconds: p.groupDelaySeconds,
    })),
  },
  chainResponseExtremes: {
    freqsHz: [1e-6, 63.999999, 64],
    points: chainRespExtremes.map((p) => ({
      freqHz: p.freqHz,
      magnitude: p.magnitude,
      phaseRad: p.phaseRad,
      groupDelaySamples: p.groupDelaySamples,
      groupDelaySeconds: p.groupDelaySeconds,
    })),
  },
  chainResponseGrid: {
    freqsHz: [4, 7.5, 16],
    points: chainRespGrid.map((p) => ({
      freqHz: p.freqHz,
      magnitude: p.magnitude,
      phaseRad: p.phaseRad,
      groupDelaySamples: p.groupDelaySamples,
      groupDelaySeconds: p.groupDelaySeconds,
    })),
  },
  chainResponse: {
    freqHz: 7.5,
    sampleRateHz: FS_DESIGN,
    stageCount: 3,
    magnitude: chainResp.magnitude,
    phaseRad: chainResp.phaseRad,
    groupDelaySamples: chainResp.groupDelaySamples,
    groupDelaySeconds: chainResp.groupDelaySeconds,
  },
  timeVaryingSteps: {
    sampleRateHz: FS_DESIGN,
    attackCutoffHz: 4,
    releaseCutoffHz: 12,
    attackAlpha: asymStepResp.attackAlpha,
    asymRise: Number(asymStepResp.riseTimeSamples.toFixed(6)),
    asymSettle: asymStepResp.settlingSamples,
    asymMonotone: asymStepResp.monotone,
    slewRate: 16,
    maxStep: slewStepResp.maxStep,
    slewRise: Number(slewStepResp.riseTimeSamples.toFixed(6)),
    slewSettle: slewStepResp.settlingSamples,
    slewPeakSample: slewStepResp.peakSample,
    slewOvershoot: slewStepResp.overshootFraction,
    slewMonotone: slewStepResp.monotone,
  },
  shelfDesign: {
    gainDb: 12,
    slope: 1,
    qForSlope1: shelfQForSlope(12, 1),
    slopeBackForQ: shelfSlopeForQ(12, Math.SQRT1_2),
    qGain6Slope2: shelfQForSlope(6, 2),
    slopeGain6Q1: shelfSlopeForQ(6, 1),
  },
  filterChain: {
    sampleRateHz: FS_DESIGN,
    stageCount: chainStages.length,
    step: chainStep.map((v) => Number(v.toFixed(6))),
    stepMaxStep: chainStepMaxStep,
    controlStepCeiling: 24 / FS_DESIGN,
    controlEnvelopeKept: chainEnvelopeKept,
    controlPoints: chainControl.control.length,
    generator: chainControl.generator,
    methodPrefix: chainControl.method.slice(0, 48),
  },
  chainControlSummary: {
    kind: chainControlSummary.kind,
    stageCount: chainControlSummary.stageCount,
    sampleRateHz: chainControlSummary.sampleRateHz,
    pointCount: chainControlSummary.pointCount,
    generator: chainControlSummary.generator,
    methodPrefix: chainControlSummary.method.slice(0, 48),
  },
  chainExtremeNumerics: {
    sampleCount: extremeY.length,
    samplesAllFinite: extremeY.every(Number.isFinite),
    samplesFrozen: Object.isFrozen(extremeY),
    resp8Magnitude: extremeResp.magnitude,
    resp8Finite: [extremeResp.magnitude, extremeResp.phaseRad, extremeResp.groupDelaySamples].every(Number.isFinite),
    slowStepRefusal: extremeSlowStep,
    fastStepFinal: extremeFastStep.finalValue,
    fastStepFinalEqualsDc: extremeFastStep.finalValue === extremeFastDc,
    fastStepOvershoot: extremeFastStep.overshootFraction,
    dc16ShelfGain: extremeDc16.chainDcGain,
  },
  extremeStepResponses: {
    bqFastFinal: exBqFast.finalValue,
    bqFastRise: exBqFast.riseTimeSamples,
    bqFastSettle: exBqFast.settlingSamples,
    bqFastOvershoot: exBqFast.overshootFraction,
    bqSlowRefusal: exBqSlow,
    onePoleFastRise: exOpFast.riseTimeSamples,
    onePoleSlowRefusal: exOpSlow,
    asymSlowRefusal: exAsymSlow,
    slewFastRise: exSlewFast.riseTimeSamples,
    slewFastSettle: exSlewFast.settlingSamples,
    slewSlowRefusal: exSlewSlow,
  },
  controlEdgeGrids: {
    minPoints: edgeMinLfo.control.length,
    maxPoints: edgeMaxLfo.control.length,
    maxStepsLimit: CONTROL_LIMITS.maxSteps,
    tinyRate: edgeTiny.sampleRateHz,
    tinyRefusal: edgeTinyRefusal,
  },
  controlMinimalGrid: {
    minPoints: minFp.control.length,
    onePoleFinite: minFinite(minFp),
    bandLimitFinite: minFinite(minBl),
    asymFinite: minFinite(minAsym),
    slewHugeFinite: minFinite(minSlewHuge),
    slewHugePassThrough: minSlewHuge.control[1].x === minSig.control[1].x,
    slewTinyFinite: minFinite(minSlewTiny),
    envelopeKept: [minFp, minBl, minAsym, minSlewHuge].every((r) => r.control.every((p, i) => p.envelope === minSig.control[i].envelope)),
    generatorSuffixes: [minFp.generator, minBl.generator, minAsym.generator, minSlewHuge.generator],
    biquadFinite: minFinite(minBq),
    biquadGenerator: minBq.generator,
    biquadPointNotFrozen: !Object.isFrozen(minBq.control[0]),
  },
  traces: {
    kind: circleTrace.kind,
    generator: circleTrace.x.generator,
    points: circleTrace.x.control.length,
    carrierHz: circleTrace.x.carrierHz,
    pathSamples: {
      kind: alongPath.kind,
      samples: alongPath.samples.length,
      field: alongPath.field,
      method: alongPath.method,
    },
  },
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
console.log(`  control signal: ${controlSignal.control.length} points, ${controlSignal.generator} carrier ${controlSignal.carrierHz.toFixed(4)} Hz (analytic)`);
console.log(`  generators: lfo ${lfo.control.length} pts, adsr ${adsr.control.length} pts, ramp ${ramp.control.length} pts, jitter-walk ${jitterWalk.control.length} pts (seed ${jitterWalk.seed})`);
console.log(`  analysis: ${analysis.frames.length} frames; first carrier ${dom0.hz.toFixed(4)} Hz est, mag ${dom0.magnitude.toFixed(4)}`);
console.log(`  carrier agreement: analytic ${controlSignal.carrierHz.toFixed(4)} Hz, FFT bin ${carrierHz.toFixed(3)} Hz, analyzer ${dom0.hz.toFixed(4)} Hz`);
console.log(`  traces: circle ${circleTrace.x.control.length} pts (carrier ${circleTrace.x.carrierHz} Hz), path samples ${alongPath.samples.length} (field ${alongPath.field.sort}, ${alongPath.field.nodes} nodes)`);
console.log(`  biquad: second-order lowpass max step ${maxStep(bqSmoothed).toFixed(4)} (one-pole ${maxStep(smoothedWalk).toFixed(4)}); bandpass DC-kill ${Math.max(...bqDcKilled.map(Math.abs))}; lowpass2 lfo gain at 0.25 Hz ${bqGainAtCarrier.toFixed(4)}`);
console.log(`  biquad kinds: peaking (6 dB) carrier gain ${peakingGainAtCarrier.toFixed(4)}; notch at cutoff ${notchGainAtCutoff}`);
console.log(`  biquad response: lowpass2 at 0.25 Hz phase ${lpResponseAtCarrier.phaseRad.toFixed(4)} rad, delay ${lpResponseAtCarrier.groupDelaySamples.toFixed(2)} samples (${(lpResponseAtCarrier.groupDelaySeconds * 1000).toFixed(2)} ms); allpass at fc phase ${allpassResponseAtCutoff.phaseRad.toFixed(4)} rad, delay ${allpassResponseAtCutoff.groupDelaySamples.toFixed(2)} samples`);
console.log(`  one-pole response: lowpass at 0.25 Hz phase ${lpOnePoleResponse.phaseRad.toFixed(4)} rad, delay ${lpOnePoleResponse.groupDelaySamples.toFixed(2)} samples; highpass at 0.25 Hz phase ${hpOnePoleResponse.phaseRad.toFixed(4)} rad, delay ${hpOnePoleResponse.groupDelaySamples.toFixed(2)} samples`);
console.log(`  biquad design: 2 Hz at 8 Hz -> q ${designQ.toFixed(4)}, back ${designBandwidth.toFixed(6)} Hz, measured -3 dB ${designMeasuredHz.toFixed(4)} Hz; wide 8 Hz at 32 Hz -> q ${designWideQ.toFixed(4)} (measured ${designWideMeasuredHz.toFixed(4)} Hz)`);
console.log(`  one-pole design: alpha ${designAlpha} -> cutoff ${designCutoffHz.toFixed(4)} Hz -> alpha ${designAlphaBack.toFixed(6)}; expSmooth agreement max diff ${designMaxDiff.toExponential(2)}`);
console.log(`  asymSmooth: attack 2 Hz / release 12 Hz; step ${asymStep.map((v) => v.toFixed(3)).join(", ")}; rise first ${asymRiseFirst.toFixed(4)} vs fall first ${asymFallFirst.toFixed(4)}; equal corners vs lowpass max diff ${asymEqualMaxDiff}`);
console.log(`  slewLimit: 8/s at ${(1 / dt).toFixed(0)} Hz; step ${slewStep.map((v) => v.toFixed(4)).join(", ")}; walk max step ${slewWalkMaxStep.toFixed(4)} <= ${(4 / (1 / dt)).toFixed(4)}; pass-through when large ${slewPassThrough}`);
console.log(`  shelf (12 dB @ 8 Hz, q=1/sqrt2): lowshelf DC ${shelfLowDc.toFixed(4)} fc ${shelfLowFc.toFixed(4)} Nyq ${shelfLowNyq.toFixed(4)}; highshelf DC ${shelfHighDc.toFixed(4)} fc ${shelfHighFc.toFixed(4)} Nyq ${shelfHighNyq.toFixed(4)}; constant primed ${shelfFlatFirst.toFixed(4)}`);
console.log(`  step response: one-pole 4 Hz rise ${stepOnePole.riseTimeSamples.toFixed(3)} samples (${(stepOnePole.riseTimeSeconds * 1000).toFixed(1)} ms), settling ${stepOnePole.settlingSamples}, overshoot ${stepOnePole.overshootFraction}, monotone ${stepOnePole.monotone}; lowpass2 q=4 overshoot ${(stepResonant.overshootFraction * 100).toFixed(1)}%, rise ${stepResonant.riseTimeSamples.toFixed(3)} samples, settles at ${stepResonant.settlingSamples}; lowshelf step final ${stepShelf.finalValue.toFixed(4)}, overshoot ${(stepShelf.overshootFraction * 100).toFixed(1)}%`);
console.log(`  band design around 8 Hz, 2 octaves at 128 Hz: corners ${bandDesignCorners.lowCutoffHz.toFixed(6)}..${bandDesignCorners.highCutoffHz.toFixed(6)} Hz, span back ${bandDesignSpanBack.toFixed(6)} octaves`);
console.log(`  band time design: span ${bandTimeDesign.spanOctaves} octaves; low corner tau ${(bandTimeDesign.lowCorner.tauSeconds * 1000).toFixed(3)} ms, rise ${(bandTimeDesign.lowCorner.riseTimeSeconds * 1000).toFixed(3)} ms; high corner tau ${(bandTimeDesign.highCorner.tauSeconds * 1000).toFixed(3)} ms, rise ${(bandTimeDesign.highCorner.riseTimeSeconds * 1000).toFixed(3)} ms`);
console.log(`  asym rise design (attack 20 ms / release 200 ms at 128 Hz): attack cutoff ${asymDesign.attackCutoffHz.toFixed(6)} Hz (alpha ${asymDesign.attackAlpha.toFixed(6)}), release cutoff ${asymDesign.releaseCutoffHz.toFixed(6)} Hz (alpha ${asymDesign.releaseAlpha.toFixed(6)}); measured upward step rise ${(asymDesignStep.riseTimeSeconds * 1000).toFixed(4)} ms`);

console.log(`  asym fall design (same corners, downward step): measured 90%-to-10% fall ${(asymFall.fallTimeSeconds * 1000).toFixed(4)} ms (${asymFall.fallTimeSamples.toFixed(3)} samples), settles ${asymFall.settlingSamples} samples (${(asymFall.settlingTimeSeconds * 1000).toFixed(4)} ms), monotone ${asymFall.monotone}, finalValue ${asymFall.finalValue}`);

console.log(`  asym time design (20 ms / 200 ms at 128 Hz): attack tau ${(asymTimeSummary.tauAttackSeconds * 1000).toFixed(3)} ms (${(asymTimeSummary.attackCutoffFractionOfNyquist * 100).toFixed(2)}% of Nyquist), release tau ${(asymTimeSummary.tauReleaseSeconds * 1000).toFixed(3)} ms (${(asymTimeSummary.releaseCutoffFractionOfNyquist * 100).toFixed(2)}% of Nyquist); upward rise ${(asymTimeSummary.upwardStep.riseTimeSeconds * 1000).toFixed(4)} ms, downward fall ${(asymTimeSummary.downwardStep.fallTimeSeconds * 1000).toFixed(4)} ms`);
console.log(`  biquad time design (lowpass2 8 Hz q=${bqTimeDesign.q.toFixed(6)} at 128 Hz): dc ${bqTimeDesign.dcGain.toFixed(6)}, rise ${bqTimeDesign.stepResponse.riseTimeSamples.toFixed(3)} samples, settles ${bqTimeDesign.stepResponse.settlingSamples}, overshoot ${bqTimeDesign.stepResponse.overshootFraction}, monotone ${bqTimeDesign.stepResponse.monotone}; coefficients b0 ${bqTimeDesign.coefficients.b0.toExponential(3)} b1 ${bqTimeDesign.coefficients.b1.toExponential(3)} b2 ${bqTimeDesign.coefficients.b2.toExponential(3)} a1 ${bqTimeDesign.coefficients.a1.toFixed(6)} a2 ${bqTimeDesign.coefficients.a2.toFixed(6)}`);
console.log(`  slew rise design (target 50 ms at 128 Hz): rate ${slrDesign.maxRatePerSecond.toFixed(6)}/s, max step ${slrDesign.maxStep.toFixed(6)}, analytic rise ${(slrDesign.riseTimeSeconds * 1000).toFixed(4)} ms; measured step rise ${(slrDesignStep.riseTimeSeconds * 1000).toFixed(4)} ms (${slrDesignStep.riseTimeSamples.toFixed(3)} samples)`);
console.log(`  time design at 4 Hz / 128 Hz: alpha ${timeDesign.alpha.toFixed(6)}, tau ${timeDesign.tauSeconds.toFixed(6)} s, rise ${timeDesign.riseTimeSeconds.toFixed(6)} s, settle ${timeDesign.settlingTimeSeconds.toFixed(6)} s, cutoff at ${(timeDesign.cutoffFractionOfNyquist * 100).toFixed(3)}% of Nyquist`);
console.log(`  settling design: cutoff 4 Hz -> analytic 2% settle ${settleDesignSeconds.toFixed(6)} s (${(settleDesignSeconds * FS_DESIGN).toFixed(3)} samples), cutoff back ${settleDesignBack.toFixed(6)} Hz; one-pole step measured settle ${settleDesignStep.settlingSamples} samples (${settleDesignStep.settlingSeconds.toFixed(6)} s)`);
console.log(`  rise design: cutoff 4 Hz -> analytic rise ${riseDesignSeconds.toFixed(6)} s (${(riseDesignSeconds * FS_DESIGN).toFixed(3)} samples), cutoff back ${riseDesignBack.toFixed(6)} Hz; one-pole step measured rise ${riseDesignStep.riseTimeSamples.toFixed(3)} samples (${riseDesignStep.riseTimeSeconds.toFixed(6)} s)`);
console.log(`  chain step response (3 stages: lowpass 4 Hz, lowshelf 12 Hz Q 0.707 +6 dB, slew 16/s): final ${chainStepResp.finalValue.toFixed(6)}, rise ${chainStepResp.riseTimeSamples.toFixed(3)} samples, settles ${chainStepResp.settlingSamples}, peak ${chainStepResp.peakValue.toFixed(6)} at sample ${chainStepResp.peakSample}, overshoot ${chainStepResp.overshootFraction.toFixed(6)}, monotone ${chainStepResp.monotone}`);
console.log(`  LTI chain response at 7.5 Hz (3 stages): magnitude ${chainResp.magnitude.toFixed(6)}, phase ${chainResp.phaseRad.toFixed(6)} rad, group delay ${chainResp.groupDelaySamples.toFixed(4)} samples (${chainResp.groupDelaySeconds.toFixed(5)} s)`);
console.log(`  time-varying steps: asymSmooth 4/12 Hz rise ${asymStepResp.riseTimeSamples.toFixed(3)} samples, settles ${asymStepResp.settlingSamples}, monotone ${asymStepResp.monotone}; slewLimit 16/s maxStep ${slewStepResp.maxStep}, rise ${slewStepResp.riseTimeSamples.toFixed(3)}, settles ${slewStepResp.settlingSamples}, overshoot ${slewStepResp.overshootFraction}`);
console.log(`  shelf design: 12 dB slope 1 -> q ${shelfQForSlope(12, 1).toFixed(6)} (slope back ${shelfSlopeForQ(12, Math.SQRT1_2).toFixed(6)}); 6 dB slope 2 -> q ${shelfQForSlope(6, 2).toFixed(6)} (q=1 -> slope ${shelfSlopeForQ(6, 1).toFixed(6)})`);
console.log(`  filter chain (3 stages): step ${chainStep.map((v) => v.toFixed(3)).join(", ")}; max step ${chainStepMaxStep.toFixed(4)}; control generator "${chainControl.generator}"; envelope kept ${chainEnvelopeKept}`);
console.log(`  band-limit response at 6 Hz: magnitude ${bandResponseAt6.magnitude.toFixed(4)} (gain ${bandGainAt6.toFixed(4)}), phase ${bandResponseAt6.phaseRad.toFixed(4)} rad, group delay ${bandResponseAt6.groupDelaySamples.toFixed(4)} samples (${bandResponseAt6.groupDelaySeconds.toExponential(2)} s); at Nyquist delay ${bandDelayAtNyquist.toFixed(4)} samples`);
console.log(`  band-limit: 2..12 Hz cascade chain max diff ${bandChainMaxDiff}, constant all zero ${bandZeroAll}; 6 Hz gain measured ${bandMeasuredGain.toFixed(4)} vs analytic ${bandAnalyticGain.toFixed(4)}`);
console.log(`  filters: smoothed walk max step ${maxStep(smoothedWalk).toFixed(4)} < raw ${maxStep(jitterWalk).toFixed(4)}; lfo gain at 0.25 Hz ${walkGain.toFixed(4)}; DC-kill ${Math.max(...dcKilled.map(Math.abs))}`);
console.log(`  chain DC summary: ${chainDcSummary.stageCount} stage(s) at ${chainDcSummary.sampleRateHz} Hz; stage DC gains ${chainDcSummary.stageGains.map((g) => g.dcGain.toFixed(6)).join(", ")}; chain DC gain ${chainDcSummary.chainDcGain.toFixed(6)}`);
console.log(`  chain time design: ${chainTimeDesign.stageCount} stage(s) at ${chainTimeDesign.sampleRateHz} Hz, allLti ${chainTimeDesign.allLti}; chain DC gain ${chainTimeDesign.dcSummary.chainDcGain.toFixed(6)}, step final ${chainTimeDesign.stepResponse.finalValue.toFixed(6)}, rise ${chainTimeDesign.stepResponse.riseTimeSamples.toFixed(3)} samples, settles ${chainTimeDesign.stepResponse.settlingSamples}, overshoot ${chainTimeDesign.stepResponse.overshootFraction}, monotone ${chainTimeDesign.stepResponse.monotone}`);
console.log(`  evidence: lab_evidence.json (fingerprint ${labFingerprint})`);
console.log(`  artifacts: spectrum.csv (${spectrumText.split("\n").length} lines), reports.tex`);
