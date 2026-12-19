// Honest artifact verification for examples/baby/maths/lab_evidence.json:
// re-parses the file, checks canonical bytes + fingerprint, and REPLAYS the
// demo's generator/analysis claims from the shipped modules.
// (build first, then: node examples/baby/maths/verify.mjs)
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  canonical,
  fingerprint,
  dampedControl,
  analyzeSpectrum,
  runOscillator,
  lfoControl,
  CONTROL_LIMITS,
  sampleAtBeats,
  filterControl,
  bandLimitControl,
  asymSmoothControl,
  slewLimitControl,
  filterSamples,
  bandLimitSamples,
  bandLimitGain,
  bandLimitResponse,
  bandLimitSpanOctaves,
  bandLimitCorners,
  bandLimitTimeDesign,
  bandLimitResponseSummary,
  asymSmoothRiseDesign,
  asymSmoothSamples,
  slewLimitSamples,
  onePoleAlpha,
  onePoleCutoffHz,
  onePoleRiseTimeSeconds,
  onePoleCutoffForRiseTime,
  onePoleSettlingTimeSeconds,
  onePoleCutoffForSettlingTime,
  onePoleTimeDesign,
  onePoleGain,
  onePoleResponse,
  jitterWalkControl,
  biquadControl,
  biquadSamples,
  biquadGain,
  biquadResponse,
  biquadQForBandwidth,
  biquadBandwidthHz,
  biquadCoefficients,
  onePoleStepResponse,
  biquadStepResponse,
  biquadTimeDesign,
  stepResponseMetrics,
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
} from "../../../dist/src/baby/maths/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const text = readFileSync(join(here, "lab_evidence.json"), "utf8");
const file = JSON.parse(text);
let ok = true;
const check = (name, v) => { console.log(`${v ? "  ok " : "FAIL"} ${name}`); if (!v) ok = false; };

console.log("kind:", file.kind);
check("file bytes are canonical", text.trim() === canonical(file));
check("fingerprint matches", file.fingerprint === fingerprint(file.evidence));
console.log("fit status:", file.evidence.fit.status, "params:", JSON.stringify(file.evidence.fit.params));

// replay: the bundled control signal must equal a fresh generator run
const dt = 1 / 128;
const replay = dampedControl({ omega0: 2.5, gamma: 0.35, dt, steps: 256, x0: 1, v0: 0 });
check(
  "control signal replays byte-identically from dampedControl",
  canonical(replay) === canonical(file.evidence.controlSignal)
);
console.log("control points:", file.evidence.controlSignal.control.length,
  "carrier:", file.evidence.controlSignal.carrierHz.toFixed(6), "Hz (analytic)");

// replay: the bundled analysis section must equal a fresh analyzer run
const traj = runOscillator({ omega0: 2.5, gamma: 0.35, dt, x0: 1, v0: 0 }, 256);
const analysis = analyzeSpectrum(traj.xs.slice(0, 256), { sampleRateHz: 128, windowSize: 256, topK: 2 });
const first = analysis.frames[0];
const bundled = file.evidence.analysis.firstFrame;
check("analysis first frame replays", canonical(first) === canonical(bundled));
const agree = file.evidence.analysis.carrierAgreement;
check("carrier agreement is self-consistent", agree.analyticHz > 0 && agree.estimatedHz > 0);
console.log("carrier agreement: analytic", agree.analyticHz.toFixed(6),
  "Hz, FFT bin", agree.fftBinHz, "Hz, analyzer", agree.estimatedHz.toFixed(6), "Hz");

// cartridge: the Velvet Funk record set must re-fingerprint identically
const vcText = readFileSync(join(here, "velvet_cartridge.json"), "utf8");
const vcFile = JSON.parse(vcText);
check("cartridge bytes are canonical", vcText.trim() === canonical(vcFile));
check("cartridge fingerprint matches", vcFile.fingerprint === fingerprint(vcFile.evidence));
check(
  "cartridge LFO replays byte-identically from lfoControl",
  canonical(
    lfoControl({
      waveform: "triangle",
      freqHz: (3 / 36) / (60 / 98),
      amp: 1,
      dt: (60 / 98) / 80,
      steps: 2880,
      phaseTurns: 0.25,
    })
  ) === canonical(vcFile.evidence.signals.tileRotation)
);

// batch 5: the cartridge onset records must replay byte-identically from
// sampleAtBeats over the embedded fold onsets (Music's exact rational clock)
const vcRotation = vcFile.evidence.signals.tileRotation;
const vcOnsets = vcFile.evidence.onsets;
check(
  "cartridge onset samples replay byte-identically from sampleAtBeats",
  canonical(
    sampleAtBeats(vcRotation, { tempoBpm: { n: 98, d: 1 }, beats: vcOnsets })
  ) === canonical(vcFile.evidence.signalsAtOnsets.tileRotation)
);
const probeCount = vcFile.evidence.signalsAtOnsets.tileRotation.probes.length;
check(
  "cartridge onset table matches Music's verified anchors",
  probeCount === 150 &&
    vcOnsets.some((b) => b.n === 1 && b.d === 80) &&
    vcOnsets.some((b) => b.n === 481 && b.d === 30) &&
    vcOnsets.some((b) => b.n === 1441 && b.d === 60) &&
    vcOnsets.some((b) => b.n === 34 && b.d === 1)
);

// batch 6: the bundled filter section must replay from the shipped modules:
// regenerate the seeded jitter walk, low-pass it, and compare the recorded
// aggregates; the DC-kill fact must hold exactly on a fresh run
const flt = file.evidence.filters;
const walkAgain = jitterWalkControl({ seed: 42, step: 0.2, dt, steps: 32 });
const smoothAgain = filterControl(walkAgain, { kind: "lowpass", cutoffHz: 1.5 });
const maxStepAgain = (() => {
  let m = 0;
  for (let i = 1; i < smoothAgain.control.length; i++) {
    m = Math.max(m, Math.abs(smoothAgain.control[i].x - smoothAgain.control[i - 1].x));
  }
  return m;
})();
check(
  "filter section replays from the shipped modules",
  flt.smoothedWalk.generator === smoothAgain.generator &&
    flt.smoothedWalk.smoothedMaxStep === maxStepAgain
);
check(
  "one-pole lowpass gain agrees with the bundled number",
  Math.abs(flt.lfoGainAtCarrier - onePoleGain(0.25, { kind: "lowpass", cutoffHz: 1.5, sampleRateHz: 1 / dt })) === 0
);
const dcAgain = filterSamples(Array.from({ length: 32 }, () => 1), { kind: "highpass", cutoffHz: 1.5, sampleRateHz: 1 / dt });
check("bundled DC-kill stays exactly zero", flt.dcKilledMax === 0 && Math.max(...dcAgain.map(Math.abs)) === 0);

// batch 7: the bundled biquad section must replay from the shipped modules:
// the second-order lowpass regenerates max step from the same seeded walk,
// the analytic gain is a pure function of the spec, and the bandpass
// DC-kill stays exactly zero
const bq = file.evidence.biquad;
const bqAgain = biquadControl(walkAgain, { kind: "lowpass2", cutoffHz: 1.5, q: Math.SQRT1_2 });
const bqMaxAgain = (() => {
  let m = 0;
  for (let i = 1; i < bqAgain.control.length; i++) {
    m = Math.max(m, Math.abs(bqAgain.control[i].x - bqAgain.control[i - 1].x));
  }
  return m;
})();
check(
  "biquad section replays from the shipped modules",
  bq.bqSmoothedWalk.generator === bqAgain.generator &&
    bq.bqSmoothedWalk.points === 33 &&
    bq.bqSmoothedWalk.bqSmoothedMaxStep === bqMaxAgain
);
check(
  "biquad lowpass2 gain agrees with the bundled number",
  Math.abs(
    bq.bqGainAtCarrier - biquadGain(0.25, { kind: "lowpass2", cutoffHz: 1.5, q: Math.SQRT1_2, sampleRateHz: 1 / dt })
  ) === 0
);
const bqDcAgain = biquadSamples(Array.from({ length: 32 }, () => 1), {
  kind: "bandpass",
  cutoffHz: 1.5,
  q: Math.SQRT1_2,
  sampleRateHz: 1 / dt,
});
check("bundled bandpass DC-kill stays exactly zero", bq.bqDcKilledMax === 0 && Math.max(...bqDcAgain.map(Math.abs)) === 0);

// batch 8: notch and peaking sections replay from the shipped modules: the
// peaking gain at the carrier is a pure function of the spec, the notch has a
// true zero at its cutoff, and both bundled walks regenerate byte-identical
// generators from the same seeded walk
const bqk = file.evidence.biquadKinds;
const peakingAgain = biquadControl(walkAgain, { kind: "peaking", cutoffHz: 1.5, q: 1, gainDb: 6 });
const notchAgain = biquadControl(walkAgain, { kind: "notch", cutoffHz: 1.5, q: 1 });
check(
  "peaking and notch walks replay from the shipped modules",
  bqk.peakingWalk.generator === peakingAgain.generator &&
    bqk.peakingWalk.points === 33 &&
    bqk.notchWalk.generator === notchAgain.generator &&
    bqk.notchWalk.points === 33
);
check(
  "peaking carrier gain matches the analytic number",
  Math.abs(
    bqk.peakingGainAtCarrier -
      biquadGain(0.25, { kind: "peaking", cutoffHz: 1.5, q: 1, gainDb: 6, sampleRateHz: 1 / dt })
  ) === 0 &&
    bqk.peakingGainAtCarrier > 1
);
check(
  "notch has a unit DC gain and a zero at its cutoff",
  bqk.notchGainAtCutoff < 1e-12 &&
    bqk.notchGainAtCutoff === biquadGain(1.5, { kind: "notch", cutoffHz: 1.5, q: 1, sampleRateHz: 1 / dt }) &&
    Math.abs(biquadGain(0, { kind: "notch", cutoffHz: 1.5, q: 1, sampleRateHz: 1 / dt }) - 1) < 1e-12
);

// batch 9: the bundled biquad response summary must replay from the shipped
// modules: magnitude/phase/group delay are pure functions of the spec, the
// allpass phase at its cutoff is pi and the bandpass delay is 2q/sin(w0)
const bqr = file.evidence.biquadResponse;
const lpRespAgain = biquadResponse(0.25, { kind: "lowpass2", cutoffHz: 1.5, q: Math.SQRT1_2, sampleRateHz: 1 / dt });
const peakingRespAgain = biquadResponse(0.25, { kind: "peaking", cutoffHz: 1.5, q: 1, gainDb: 6, sampleRateHz: 1 / dt });
const allpassRespAgain = biquadResponse(1.5, { kind: "allpass", cutoffHz: 1.5, q: 1, sampleRateHz: 1 / dt });
check(
  "biquad response summary replays from the shipped modules",
  bqr.lowpassAtCarrier.magnitude === lpRespAgain.magnitude &&
    bqr.lowpassAtCarrier.phaseRad === lpRespAgain.phaseRad &&
    bqr.lowpassAtCarrier.groupDelaySamples === lpRespAgain.groupDelaySamples &&
    bqr.lowpassAtCarrier.groupDelaySeconds === lpRespAgain.groupDelaySeconds &&
    bqr.peakingAtCarrier.phaseRad === peakingRespAgain.phaseRad &&
    bqr.peakingAtCarrier.groupDelaySamples === peakingRespAgain.groupDelaySamples &&
    bqr.allpassAtCutoff.phaseRad === allpassRespAgain.phaseRad &&
    bqr.allpassAtCutoff.groupDelaySamples === allpassRespAgain.groupDelaySamples
);
check(
  "biquad response identities hold in the bundled evidence",
  bqr.lowpassAtCarrier.magnitude < 1 &&
    bqr.lowpassAtCarrier.phaseRad < 0 &&
    bqr.lowpassAtCarrier.groupDelaySamples > 0 &&
    Math.abs(Math.abs(bqr.allpassAtCutoff.phaseRad) - Math.PI) < 1e-9 &&
    Math.abs(bqr.allpassAtCutoff.magnitude - 1) < 1e-12 &&
    bqr.peakingAtCarrier.magnitude === biquadGain(0.25, { kind: "peaking", cutoffHz: 1.5, q: 1, gainDb: 6, sampleRateHz: 1 / dt })
);

// batch 10: the bundled one-pole response summary must replay from the
// shipped modules and agree with onePoleGain; the highpass phase sits near
// +pi/2 at low frequency and both delays are positive at the carrier
const opr = file.evidence.onePoleResponse;
const lpOneAgain = onePoleResponse(0.25, { kind: "lowpass", cutoffHz: 1.5, sampleRateHz: 1 / dt });
const hpOneAgain = onePoleResponse(0.25, { kind: "highpass", cutoffHz: 1.5, sampleRateHz: 1 / dt });
check(
  "one-pole response summary replays from the shipped modules",
  opr.lowpassAtCarrier.magnitude === lpOneAgain.magnitude &&
    opr.lowpassAtCarrier.phaseRad === lpOneAgain.phaseRad &&
    opr.lowpassAtCarrier.groupDelaySamples === lpOneAgain.groupDelaySamples &&
    opr.lowpassAtCarrier.groupDelaySeconds === lpOneAgain.groupDelaySeconds &&
    opr.highpassAtCarrier.magnitude === hpOneAgain.magnitude &&
    opr.highpassAtCarrier.phaseRad === hpOneAgain.phaseRad &&
    opr.highpassAtCarrier.groupDelaySamples === hpOneAgain.groupDelaySamples &&
    opr.highpassAtCarrier.groupDelaySeconds === hpOneAgain.groupDelaySeconds
);
check(
  "one-pole response identities hold in the bundled evidence",
  Math.abs(opr.lowpassAtCarrier.magnitude - onePoleGain(0.25, { kind: "lowpass", cutoffHz: 1.5, sampleRateHz: 1 / dt })) < 1e-12 &&
    opr.lowpassAtCarrier.magnitude < 1 &&
    opr.lowpassAtCarrier.phaseRad < 0 &&
    opr.lowpassAtCarrier.groupDelaySamples > 0 &&
    opr.highpassAtCarrier.phaseRad > 1 &&
    opr.highpassAtCarrier.phaseRad < Math.PI &&
    opr.highpassAtCarrier.groupDelaySamples > 0
);

// batch 12: the bundled biquad design summary must replay from the shipped
// modules: bandwidth -> q -> bandwidth round-trips, and the measured -3 dB
// width of the realised bandpass agrees with the request within the
// documented bilinear-warp tolerance
const bqd = file.evidence.biquadDesign;
const qAgain = biquadQForBandwidth(2, 8, 128);
check(
  "biquad design summary replays from the shipped modules",
  bqd.qForBandwidth === qAgain &&
    bqd.bandwidthForQ === biquadBandwidthHz(qAgain, 8, 128) &&
    bqd.wideQ === biquadQForBandwidth(8, 32, 128) &&
    bqd.capEdgeQ === biquadQForBandwidth(0.25, 8, 128)
);
check(
  "biquad design identities hold in the bundled evidence",
  Math.abs(bqd.bandwidthForQ - 2) < 1e-12 &&
    Math.abs(bqd.measured3dBHz - 2) / 2 < 0.01 &&
    Math.abs(bqd.wideMeasured3dBHz - 8) / 8 < 0.02 &&
    bqd.qForBandwidth < 32 &&
    bqd.capEdgeQ < 32 &&
    bqd.capEdgeQ > 30
);

// batch 13: the bundled one-pole design summary must replay from the shipped
// modules: alpha -> cutoff -> alpha round-trips and the filter recursion
// matches expSmooth within rounding
const opd = file.evidence.onePoleDesign;
const cutoffAgain = onePoleCutoffHz(0.25, 128);
check(
  "one-pole design summary replays from the shipped modules",
  opd.cutoffHz === cutoffAgain &&
    opd.alphaBack === onePoleAlpha(cutoffAgain, 128) &&
    opd.nyquistEdgeAlpha === 1 - Math.exp(-Math.PI)
);
check(
  "one-pole design identities hold in the bundled evidence",
  Math.abs(opd.alphaBack - 0.25) < 1e-12 &&
    Math.abs(opd.cutoffHz - (-128 * Math.log(0.75)) / (2 * Math.PI)) < 1e-12 &&
    opd.expSmoothMaxDiff < 1e-12 &&
    opd.cutoffHz < 64
);

// batch 14: the bundled band-limit summary must replay from the shipped
// modules: the constant stream is identically zero, the control cascade is
// identical to chaining the two sections, and the 6 Hz steady-state gain
// matches the hand product of the two stages
const bdl = file.evidence.bandLimit;
const bandZeroAgain = bandLimitSamples(Array.from({ length: 16 }, () => 3), {
  lowCutoffHz: 2,
  highCutoffHz: 12,
  sampleRateHz: 128,
});
check(
  "band-limit summary replays from the shipped modules",
  bandZeroAgain.every((v) => v === 0) && bdl.chainMaxDiff === 0 && bdl.constantAllZero === true
);
check(
  "band-limit identities hold in the bundled evidence",
  Math.abs(bdl.measuredGain - bdl.analyticGain) / bdl.analyticGain < 0.01 &&
    bdl.analyticGain > 0.5 &&
    bdl.analyticGain < 1
);

// batch 15: the bundled band-limit response summary must replay from the
// shipped modules: the response magnitude matches bandLimitGain and the
// measured 6 Hz gain from the cascade, phase sits in (-pi, pi], and the
// cascade delay is the sum of the two shipped one-pole stage delays
const blr = file.evidence.bandLimitResponse;
const blrSpec = { lowCutoffHz: 2, highCutoffHz: 12, sampleRateHz: 128 };
const blrAgain = bandLimitResponse(6, blrSpec);
const blrGain = bandLimitGain(6, blrSpec);
const blrHp = onePoleResponse(6, { kind: "highpass", cutoffHz: 2, sampleRateHz: 128 });
const blrLp = onePoleResponse(6, { kind: "lowpass", cutoffHz: 12, sampleRateHz: 128 });
check(
  "band-limit response replays from the shipped modules",
  Math.abs(blrAgain.magnitude - blr.magnitude) < 1e-12 &&
    Math.abs(blrAgain.phaseRad - blr.phaseRad) < 1e-12 &&
    Math.abs(blrAgain.groupDelaySamples - blr.groupDelaySamples) < 1e-12 &&
    Math.abs(blrAgain.groupDelaySamples - (blrHp.groupDelaySamples + blrLp.groupDelaySamples)) < 1e-12
);
check(
  "band-limit response identities hold in the bundled evidence",
  Math.abs(blr.magnitude - blr.gainAtFreq) < 1e-12 &&
    Math.abs(blr.gainAtFreq - blrGain) < 1e-12 &&
    blr.phaseRad > -Math.PI &&
    blr.phaseRad <= Math.PI &&
    Math.abs(blr.groupDelaySamples - blr.groupDelaySeconds * 128) < 1e-12 &&
    Math.abs(blr.magnitude - file.evidence.bandLimit.measuredGain) / blr.magnitude < 0.01
);

// batch 16: the bundled asymSmooth summary must replay from the shipped
// modules: the step trace is reproduced sample by sample, the first samples
// of rise and fall are the attack alpha and 1 - release alpha, the trace
// stays inside [0, 1], and equal corners reproduce the lowpass exactly
const asm = file.evidence.asymSmooth;
const asmSpec = { attackCutoffHz: asm.attackCutoffHz, releaseCutoffHz: asm.releaseCutoffHz, sampleRateHz: 128 };
const asmStepAgain = asymSmoothSamples([0, 0, 1, 1, 1, 1, 0, 0, 0, 0], asmSpec);
const asmRiseAgain = asymSmoothSamples([0, 1], asmSpec)[1];
const asmFallAgain = asymSmoothSamples([1, 0], asmSpec)[1];
check(
  "asymSmooth summary replays from the shipped modules",
  asmStepAgain.length === asm.step.length &&
    asmStepAgain.every((v, i) => Math.abs(v - asm.step[i]) < 1e-15) &&
    Math.abs(asmRiseAgain - asm.riseFirstSample) < 1e-15 &&
    Math.abs(asmFallAgain - asm.fallFirstSample) < 1e-15
);
check(
  "asymSmooth identities hold in the bundled evidence",
  asm.step.every((v) => v >= 0 && v <= 1) &&
    asm.riseFirstSample < 1 - asm.fallFirstSample &&
    asm.equalMaxDiff === 0 &&
    Math.abs(asm.step[0] - 0) < 1e-15 &&
    Math.abs(asm.step[asm.step.length - 1]) > 1e-6
);

// batch 17: the bundled slewLimit summary must replay from the shipped
// module: the step trace is reproduced sample by sample, the walk stays
// within its per-sample limit, the trace is bounded by its input range,
// and a limit above every jump reproduces the input exactly
const slw = file.evidence.slewLimit;
const slwSpec = { maxRatePerSecond: slw.maxRatePerSecond, sampleRateHz: slw.sampleRateHz };
const slwStepAgain = slewLimitSamples([0, 1, 1, 1, 0, -1], slwSpec);
const slwMaxStep = slw.maxRatePerSecond / slw.sampleRateHz;
check(
  "slewLimit summary replays from the shipped modules",
  slwStepAgain.length === slw.step.length &&
    slwStepAgain.every((v, i) => Math.abs(v - slw.step[i]) < 1e-15) &&
    slwStepAgain.every((v, i) => i === 0 || Math.abs(v - slwStepAgain[i - 1]) <= slwMaxStep + 1e-15)
);
check(
  "slewLimit identities hold in the bundled evidence",
  slw.step.every((v) => v >= -1 && v <= 1) &&
    slw.step[0] === 0 &&
    slw.walkMaxStep <= slw.walkLimitPerSample + 1e-12 &&
    slw.walkMaxStep > 0 &&
    slw.passThroughWhenLarge === true
);

// batch 18: the bundled shelf summary must replay from the shipped biquad
// family: DC/fc/Nyquist gains are A^2, A, 1 (swapped for highshelf) and a
// constant stream is primed to the lowshelf DC gain exactly within rounding
const shf = file.evidence.shelf;
const shfA = Math.pow(10, shf.gainDb / 40);
const shfLowSpec = { kind: "lowshelf", cutoffHz: shf.cutoffHz, q: shf.q, gainDb: shf.gainDb, sampleRateHz: shf.sampleRateHz };
const shfHighSpec = { ...shfLowSpec, kind: "highshelf" };
const shfVals = {
  lowDc: biquadGain(0, shfLowSpec),
  lowFc: biquadGain(shf.cutoffHz, shfLowSpec),
  lowNyq: biquadGain(shf.sampleRateHz / 2, shfLowSpec),
  highDc: biquadGain(0, shfHighSpec),
  highFc: biquadGain(shf.cutoffHz, shfHighSpec),
  highNyq: biquadGain(shf.sampleRateHz / 2, shfHighSpec),
};
check(
  "shelf summary replays from the shipped modules",
  Object.entries(shfVals).every(([k, v]) => Math.abs(v - shf[k]) < 1e-12 * shfA * shfA)
);
check(
  "shelf identities hold in the bundled evidence",
  Math.abs(shf.lowDc - shfA * shfA) < 1e-12 * shfA * shfA &&
    Math.abs(shf.highNyq - shfA * shfA) < 1e-12 * shfA * shfA &&
    Math.abs(shf.lowNyq - 1) < 1e-12 &&
    Math.abs(shf.highDc - 1) < 1e-12 &&
    Math.abs(shf.lowFc - shfA) < 1e-12 * shfA &&
    Math.abs(shf.highFc - shfA) < 1e-12 * shfA &&
    Math.abs(shf.constantFirst - shf.lowDc) < 1e-12 * shfA * shfA
);

// batch 19: the bundled step-response summary must replay from the shipped
// wrappers, and the identities (settling formula, zero overshoot/monotone
// one-pole, resonant overshoot, shelf plateau final value) must hold
const stp = file.evidence.stepResponse;
const stpFs = stp.sampleRateHz;
const stpOp = onePoleStepResponse({ kind: "lowpass", cutoffHz: stp.onePoleLowpass.cutoffHz, sampleRateHz: stpFs }, 512);
const stpRes = biquadStepResponse({ kind: "lowpass2", cutoffHz: stp.resonantLowpass.cutoffHz, q: stp.resonantLowpass.q, sampleRateHz: stpFs }, 1024);
const stpShf = biquadStepResponse(
  { kind: "lowshelf", cutoffHz: stp.lowshelf.cutoffHz, q: stp.lowshelf.q, gainDb: stp.lowshelf.gainDb, sampleRateHz: stpFs },
  1024,
);
const stpClose = (a, b) => Math.abs(a - b) < 1e-12 * Math.max(1, Math.abs(b));
check(
  "stepResponse summary replays from the shipped modules",
  stpClose(stpOp.riseTimeSamples, stp.onePoleLowpass.riseTimeSamples) &&
    stpClose(stpOp.settlingSamples, stp.onePoleLowpass.settlingSamples) &&
    stpClose(stpOp.alpha, stp.onePoleLowpass.alpha) &&
    stpClose(stpRes.overshootFraction, stp.resonantLowpass.overshootFraction) &&
    stpClose(stpRes.settlingSamples, stp.resonantLowpass.settlingSamples) &&
    stpClose(stpShf.overshootFraction, stp.lowshelf.overshootFraction) &&
    stpClose(stpShf.finalValue, stp.lowshelf.finalValue)
);
const stpAlpha = stp.onePoleLowpass.alpha;
const stpSettleExpected = Math.floor(Math.log(0.02) / Math.log(1 - stpAlpha)) + 1;
const stpA = Math.pow(10, stp.lowshelf.gainDb / 20);
check(
  "stepResponse identities hold in the bundled evidence",
  stp.onePoleLowpass.settlingSamples === stpSettleExpected &&
    stpClose(stp.onePoleLowpass.riseTimeSeconds * stpFs, stp.onePoleLowpass.riseTimeSamples) &&
    stp.onePoleLowpass.overshootFraction === 0 &&
    stp.onePoleLowpass.monotone === true &&
    stpClose(stp.onePoleLowpass.peakValue, 1) &&
    stp.resonantLowpass.overshootFraction > 0.6 &&
    stp.resonantLowpass.monotone === false &&
    stpClose(stp.lowshelf.finalValue, stpA) &&
    stp.lowshelf.overshootFraction > 0 &&
    stp.lowshelf.overshootFraction < 0.1 &&
    stp.lowshelf.monotone === false
);

// batch 20: the bundled filter-chain summary must replay from the shipped
// chain functions, and the identities (stage order in generator, envelope
// copied unfiltered, slew ceiling respected) must hold
const fcEv = file.evidence.filterChain;
const fcFs = fcEv.sampleRateHz;
const fcStages = [
  { op: "bandLimit", lowCutoffHz: 2, highCutoffHz: 24, sampleRateHz: fcFs },
  { op: "asymSmooth", attackCutoffHz: 2, releaseCutoffHz: 12, sampleRateHz: fcFs },
  { op: "slewLimit", maxRatePerSecond: 24, sampleRateHz: fcFs },
];
const fcStep = filterChainSamples(
  [0, 1, 1, 1, 0, 0, -1, -1, -1, 0, 0, 0, 0, 0, 0, 0],
  fcStages,
);
const fcControl = filterChainControl(walkAgain, fcStages);
const fcStepClose = fcStep.every(
  (v, i) => Math.abs(Number(v.toFixed(6)) - fcEv.step[i]) < 1e-12,
);
const fcGenParts = ["+ bandLimit:2..24Hz", "+ asymSmooth:2/12Hz", "+ slewLimit:24/s"];
let fcCursor = 0;
let fcOrder = true;
for (const part of fcGenParts) {
  const at = fcEv.generator.indexOf(part);
  if (at < fcCursor) fcOrder = false;
  else fcCursor = at + part.length;
}
check(
  "filterChain summary replays from the shipped modules",
  fcStepClose &&
    fcControl.control.length === fcEv.controlPoints &&
    fcControl.generator === fcEv.generator &&
    fcControl.method.slice(0, 48) === fcEv.methodPrefix &&
    fcEv.stageCount === fcStages.length
);
check(
  "filterChain identities hold in the bundled evidence",
  fcOrder &&
    fcEv.generator.startsWith("jitter-walk") &&
    fcEv.stepMaxStep <= fcEv.controlStepCeiling + 1e-12 &&
    fcEv.controlEnvelopeKept === true &&
    fcEv.methodPrefix.startsWith("filter chain (3 stages in order; final stage")
);

// batch 21: the bundled shelf-design summary must replay exactly from the
// shipped helpers, with the slope-1 Butterworth identity and round trip
const sdEv = file.evidence.shelfDesign;
const sdA12 = Math.pow(10, 12 / 40);
const sdRad12 = (sdA12 + 1 / sdA12) * (1 / sdEv.slope - 1) + 2;
const sdQ12 = 1 / Math.sqrt(sdRad12);
const sdA6 = Math.pow(10, 6 / 40);
const sdRad6S2 = (sdA6 + 1 / sdA6) * (1 / 2 - 1) + 2;
const sdQ6 = 1 / Math.sqrt(sdRad6S2);
const sdSlope6 = 1 / ((1 - 2) / (sdA6 + 1 / sdA6) + 1);
check(
  "shelfDesign summary replays from the shipped helpers",
  shelfQForSlope(sdEv.gainDb, sdEv.slope) === sdEv.qForSlope1 &&
    shelfSlopeForQ(sdEv.gainDb, Math.SQRT1_2) === sdEv.slopeBackForQ &&
    shelfQForSlope(6, 2) === sdEv.qGain6Slope2 &&
    shelfSlopeForQ(6, 1) === sdEv.slopeGain6Q1
);
check(
  "shelfDesign identities hold in the bundled evidence",
  Math.abs(sdEv.qForSlope1 - sdQ12) < 1e-15 &&
    Math.abs(sdEv.slopeBackForQ - 1) < 1e-14 &&
    Math.abs(sdEv.qGain6Slope2 - sdQ6) < 1e-15 &&
    Math.abs(sdEv.slopeGain6Q1 - sdSlope6) < 1e-15 &&
    Math.abs(sdEv.qForSlope1 - Math.SQRT1_2) < 1e-15
);

// batch 22: time-varying step summaries replay from the shipped wrappers and
// match the closed forms (one-pole attack curve; exact linear slew ramp)
const tvEv = file.evidence.timeVaryingSteps;
const tvA = asymSmoothStepResponse(
  { attackCutoffHz: tvEv.attackCutoffHz, releaseCutoffHz: tvEv.releaseCutoffHz, sampleRateHz: tvEv.sampleRateHz },
  256,
);
const tvS = slewLimitStepResponse({ maxRatePerSecond: tvEv.slewRate, sampleRateHz: tvEv.sampleRateHz }, 256);
const tvAlphaHand = 1 - Math.exp((-2 * Math.PI * tvEv.attackCutoffHz) / tvEv.sampleRateHz);
const tvHandTrace = Array.from({ length: 256 }, (_, k) => 1 - Math.pow(1 - tvAlphaHand, k));
const tvHand = stepResponseMetrics(tvHandTrace, 1, tvEv.sampleRateHz);
const tvMaxStepHand = tvEv.slewRate / tvEv.sampleRateHz;
check(
  "timeVaryingSteps summary replays from the shipped modules",
  Number(tvA.riseTimeSamples.toFixed(6)) === tvEv.asymRise &&
    tvA.settlingSamples === tvEv.asymSettle &&
    tvA.attackAlpha === tvEv.attackAlpha &&
    tvS.maxStep === tvEv.maxStep &&
    Number(tvS.riseTimeSamples.toFixed(6)) === tvEv.slewRise &&
    tvS.settlingSamples === tvEv.slewSettle &&
    tvS.peakSample === tvEv.slewPeakSample
);
check(
  "timeVaryingSteps identities hold in the bundled evidence",
  Math.abs(tvEv.attackAlpha - tvAlphaHand) < 1e-15 &&
    Math.abs(tvA.riseTimeSamples - tvHand.riseTimeSamples) < 1e-9 &&
    Math.abs(tvEv.asymRise - tvHand.riseTimeSamples) < 5e-7 &&
    tvEv.asymSettle === tvHand.settlingSamples &&
    tvEv.asymMonotone === true &&
    Math.abs(tvEv.maxStep - tvMaxStepHand) < 1e-15 &&
    Math.abs(tvEv.slewRise - 0.8 / tvMaxStepHand) < 1e-9 &&
    tvEv.slewSettle === Math.ceil(0.98 / tvMaxStepHand) &&
    tvEv.slewPeakSample === Math.ceil(1 / tvMaxStepHand) &&
    tvEv.slewOvershoot === 0 &&
    tvEv.slewMonotone === true
);

// batch 23: LTI chain response replays and equals the product/sum of stage responses
const crEv = file.evidence.chainResponse;
const crStages = [
  { op: "highpass", cutoffHz: 3, sampleRateHz: crEv.sampleRateHz },
  { op: "biquad", kind: "peaking", cutoffHz: 14, q: 2.5, gainDb: 6, sampleRateHz: crEv.sampleRateHz },
  { op: "lowpass", cutoffHz: 40, sampleRateHz: crEv.sampleRateHz },
];
const crAgain = filterChainResponse(crEv.freqHz, crStages);
const crA = onePoleResponse(crEv.freqHz, { kind: "highpass", cutoffHz: 3, sampleRateHz: crEv.sampleRateHz });
const crB = biquadResponse(crEv.freqHz, { kind: "peaking", cutoffHz: 14, q: 2.5, gainDb: 6, sampleRateHz: crEv.sampleRateHz });
const crC = onePoleResponse(crEv.freqHz, { kind: "lowpass", cutoffHz: 40, sampleRateHz: crEv.sampleRateHz });
const crMagHand = crA.magnitude * crB.magnitude * crC.magnitude;
let crPhaseHand = (crA.phaseRad + crB.phaseRad + crC.phaseRad) % (2 * Math.PI);
if (crPhaseHand > Math.PI) crPhaseHand -= 2 * Math.PI;
if (crPhaseHand <= -Math.PI) crPhaseHand += 2 * Math.PI;
const crGdHand = crA.groupDelaySamples + crB.groupDelaySamples + crC.groupDelaySamples;
check(
  "chainResponse summary replays from the shipped modules",
  crAgain.magnitude === crEv.magnitude &&
    crAgain.phaseRad === crEv.phaseRad &&
    crAgain.groupDelaySamples === crEv.groupDelaySamples &&
    crAgain.groupDelaySeconds === crEv.groupDelaySeconds
);
check(
  "chainResponse identities hold in the bundled evidence",
  Math.abs(crEv.magnitude - crMagHand) <= 1e-12 * Math.max(1, crMagHand) &&
    Math.min(Math.abs(crEv.phaseRad - crPhaseHand), Math.abs(Math.abs(crEv.phaseRad - crPhaseHand) - 2 * Math.PI)) <= 1e-12 &&
    crEv.phaseRad > -Math.PI &&
    crEv.phaseRad <= Math.PI &&
    Math.abs(crEv.groupDelaySamples - crGdHand) <= 1e-12 * Math.max(1, Math.abs(crGdHand)) &&
    Math.abs(crEv.groupDelaySeconds - crEv.groupDelaySamples / crEv.sampleRateHz) <= 1e-15
);

// batch 24: chain step response replays and matches the hand-composed trace
const csEv = file.evidence.chainStepResponse;
const csStages = [
  { op: "lowpass", cutoffHz: 4, sampleRateHz: csEv.sampleRateHz },
  { op: "biquad", kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: csEv.sampleRateHz },
  { op: "slewLimit", maxRatePerSecond: 16, sampleRateHz: csEv.sampleRateHz },
];
const csAgain = filterChainStepResponse(csStages, csEv.windowSamples);
const csDcHand = biquadGain(0, { kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: csEv.sampleRateHz });
const csX = new Array(csEv.windowSamples).fill(1);
csX[0] = 0;
const csY = filterChainSamples(csX, csStages);
const csHand = stepResponseMetrics(csY, csDcHand, csEv.sampleRateHz);
check(
  "chainStepResponse summary replays from the shipped modules",
  csAgain.kind === csEv.kind &&
    csAgain.stageCount === csEv.stageCount &&
    csAgain.sampleRateHz === csEv.sampleRateHz &&
    csAgain.windowSamples === csEv.windowSamples &&
    csAgain.finalValue === csEv.finalValue &&
    csAgain.riseTimeSamples === csEv.riseTimeSamples &&
    csAgain.riseTimeSeconds === csEv.riseTimeSeconds &&
    csAgain.peakSample === csEv.peakSample &&
    csAgain.peakValue === csEv.peakValue &&
    csAgain.overshootFraction === csEv.overshootFraction &&
    csAgain.settlingSamples === csEv.settlingSamples &&
    csAgain.settlingSeconds === csEv.settlingSeconds &&
    csAgain.monotone === csEv.monotone
);
check(
  "chainStepResponse identities hold in the bundled evidence",
  csEv.finalValue === csDcHand &&
    csEv.stageCount === 3 &&
    csEv.riseTimeSamples === csHand.riseTimeSamples &&
    csEv.peakValue === csHand.peakValue &&
    csEv.overshootFraction === csHand.overshootFraction &&
    csEv.settlingSamples === csHand.settlingSamples &&
    csEv.monotone === csHand.monotone
);

// batch 25: one-pole rise-time design helpers replay and satisfy closed forms
const rdEv = file.evidence.riseDesign;
const rdRise = onePoleRiseTimeSeconds(rdEv.cutoffHz, rdEv.sampleRateHz);
const rdBack = onePoleCutoffForRiseTime(rdRise, rdEv.sampleRateHz);
const rdHand = Math.log(9) / (2 * Math.PI * rdEv.cutoffHz);
check(
  "riseDesign summary replays from the shipped modules",
  rdRise === rdEv.riseTimeSeconds &&
    rdBack === rdEv.cutoffBack &&
    rdEv.alpha === onePoleAlpha(rdEv.cutoffHz, rdEv.sampleRateHz) &&
    rdEv.analyticRiseSamples === rdEv.riseTimeSeconds * rdEv.sampleRateHz &&
    rdEv.stepRiseSamples === onePoleStepResponse({ kind: "lowpass", cutoffHz: rdEv.cutoffHz, sampleRateHz: rdEv.sampleRateHz }, 256).riseTimeSamples &&
    rdEv.stepRiseSeconds === onePoleStepResponse({ kind: "lowpass", cutoffHz: rdEv.cutoffHz, sampleRateHz: rdEv.sampleRateHz }, 256).riseTimeSeconds
);
check(
  "riseDesign identities hold in the bundled evidence",
  Math.abs(rdEv.riseTimeSeconds - rdHand) <= 1e-15 * rdHand &&
    Math.abs(rdEv.cutoffBack - rdEv.cutoffHz) <= 1e-12 * rdEv.cutoffHz &&
    Math.abs(rdEv.riseTimeSeconds * rdEv.cutoffHz - Math.log(9) / (2 * Math.PI)) <= 1e-15 &&
    Math.abs(rdEv.stepRiseSamples - rdEv.analyticRiseSamples) <= 0.05 &&
    rdEv.stepRiseSeconds === rdEv.stepRiseSamples / rdEv.sampleRateHz
);

// batch 26: one-pole settling-time design helpers replay and satisfy closed forms
const stEv = file.evidence.settleDesign;
const stTime = onePoleSettlingTimeSeconds(stEv.cutoffHz, stEv.sampleRateHz);
const stBack = onePoleCutoffForSettlingTime(stTime, stEv.sampleRateHz);
const stStep = onePoleStepResponse({ kind: "lowpass", cutoffHz: stEv.cutoffHz, sampleRateHz: stEv.sampleRateHz }, 256);
const stHand = Math.log(50) / (2 * Math.PI * stEv.cutoffHz);
check(
  "settleDesign summary replays from the shipped modules",
  stTime === stEv.settlingTimeSeconds &&
    stBack === stEv.cutoffBack &&
    stEv.analyticSettleSamples === stEv.settlingTimeSeconds * stEv.sampleRateHz &&
    stEv.stepSettleSamples === stStep.settlingSamples &&
    stEv.stepSettleSeconds === stStep.settlingSeconds
);
check(
  "settleDesign identities hold in the bundled evidence",
  Math.abs(stEv.settlingTimeSeconds - stHand) <= 1e-15 * stHand &&
    Math.abs(stEv.cutoffBack - stEv.cutoffHz) <= 1e-12 * stEv.cutoffHz &&
    Math.abs(stEv.settlingTimeSeconds * stEv.cutoffHz - Math.log(50) / (2 * Math.PI)) <= 1e-15 &&
    stEv.stepSettleSamples === Math.ceil(stEv.analyticSettleSamples) &&
    stEv.stepSettleSeconds === stEv.stepSettleSamples / stEv.sampleRateHz &&
    stEv.stepSettleSeconds >= stEv.settlingTimeSeconds &&
    stEv.stepSettleSeconds < stEv.settlingTimeSeconds + 1 / stEv.sampleRateHz
);

// batch 27: one-pole time-design summary replays and satisfies closed forms
const tdEv = file.evidence.timeDesign;
const tdAgain = onePoleTimeDesign(tdEv.cutoffHz, tdEv.sampleRateHz);
check(
  "timeDesign summary replays from the shipped modules",
  tdAgain.cutoffHz === tdEv.cutoffHz &&
    tdAgain.sampleRateHz === tdEv.sampleRateHz &&
    tdAgain.alpha === tdEv.alpha &&
    tdAgain.tauSeconds === tdEv.tauSeconds &&
    tdAgain.riseTimeSeconds === tdEv.riseTimeSeconds &&
    tdAgain.settlingTimeSeconds === tdEv.settlingTimeSeconds &&
    tdAgain.nyquistHz === tdEv.nyquistHz &&
    tdAgain.cutoffFractionOfNyquist === tdEv.cutoffFractionOfNyquist &&
    Object.isFrozen(tdAgain)
);
const tdTau = 1 / (2 * Math.PI * tdEv.cutoffHz);
check(
  "timeDesign identities hold in the bundled evidence",
  Math.abs(tdEv.tauSeconds - tdTau) <= 1e-15 * tdTau &&
    Math.abs(tdEv.riseTimeSeconds - tdTau * Math.log(9)) <= 1e-14 * tdEv.riseTimeSeconds &&
    Math.abs(tdEv.settlingTimeSeconds - tdTau * Math.log(50)) <= 1e-14 * tdEv.settlingTimeSeconds &&
    Math.abs(-1 / (tdEv.sampleRateHz * Math.log(1 - tdEv.alpha)) - tdTau) <= 1e-12 * tdTau &&
    tdEv.nyquistHz === tdEv.sampleRateHz / 2 &&
    tdEv.cutoffFractionOfNyquist === tdEv.cutoffHz / tdEv.nyquistHz &&
    tdEv.cutoffFractionOfNyquist > 0 &&
    tdEv.cutoffFractionOfNyquist < 1
);

// batch 28: band-limit octave-span design helpers replay and satisfy geometric identities
const bdEv = file.evidence.bandDesign;
const bdAgain = bandLimitCorners(bdEv.centerHz, bdEv.spanOctaves, bdEv.sampleRateHz);
const bdBack = bandLimitSpanOctaves(bdEv.lowCutoffHz, bdEv.highCutoffHz, bdEv.sampleRateHz);
check(
  "bandDesign summary replays from the shipped modules",
  bdAgain.centerHz === bdEv.centerHz &&
    bdAgain.spanOctaves === bdEv.spanOctaves &&
    bdAgain.sampleRateHz === bdEv.sampleRateHz &&
    bdAgain.lowCutoffHz === bdEv.lowCutoffHz &&
    bdAgain.highCutoffHz === bdEv.highCutoffHz &&
    bdBack === bdEv.spanBackOctaves &&
    Object.isFrozen(bdAgain)
);
const bdLowHand = bdEv.centerHz * 2 ** (-bdEv.spanOctaves / 2);
const bdHighHand = bdEv.centerHz * 2 ** (bdEv.spanOctaves / 2);
check(
  "bandDesign identities hold in the bundled evidence",
  Math.abs(bdEv.lowCutoffHz - bdLowHand) <= 1e-12 * bdLowHand &&
    Math.abs(bdEv.highCutoffHz - bdHighHand) <= 1e-12 * bdHighHand &&
    Math.abs(Math.sqrt(bdEv.lowCutoffHz * bdEv.highCutoffHz) - bdEv.centerHz) <= 1e-12 * bdEv.centerHz &&
    Math.abs(bdEv.spanBackOctaves - bdEv.spanOctaves) <= 1e-12 * bdEv.spanOctaves &&
    Math.abs(bdEv.spanBackOctaves - Math.log2(bdEv.highCutoffHz / bdEv.lowCutoffHz)) <= 1e-12 * bdEv.spanOctaves &&
    bdEv.lowCutoffHz > 0 &&
    bdEv.lowCutoffHz < bdEv.highCutoffHz &&
    bdEv.highCutoffHz < bdEv.sampleRateHz / 2
);

// batch 29: asymSmoothRiseDesign replays and satisfies closed-form identities
const adEv = file.evidence.asymDesign;
const adAgain = asymSmoothRiseDesign(adEv.attackRiseSeconds, adEv.releaseRiseSeconds, adEv.sampleRateHz);
const adStep = asymSmoothStepResponse(adAgain, 512);
check(
  "asymDesign summary replays from the shipped modules",
  adAgain.attackRiseSeconds === adEv.attackRiseSeconds &&
    adAgain.releaseRiseSeconds === adEv.releaseRiseSeconds &&
    adAgain.sampleRateHz === adEv.sampleRateHz &&
    adAgain.attackCutoffHz === adEv.attackCutoffHz &&
    adAgain.releaseCutoffHz === adEv.releaseCutoffHz &&
    adAgain.attackAlpha === adEv.attackAlpha &&
    adAgain.releaseAlpha === adEv.releaseAlpha &&
    adStep.riseTimeSeconds === adEv.attackStepRiseSeconds &&
    Object.isFrozen(adAgain)
);
const adAttackFcHand = Math.log(9) / (2 * Math.PI * adEv.attackRiseSeconds);
const adReleaseFcHand = Math.log(9) / (2 * Math.PI * adEv.releaseRiseSeconds);
check(
  "asymDesign identities hold in the bundled evidence",
  Math.abs(adEv.attackCutoffHz - adAttackFcHand) <= 1e-14 * adAttackFcHand &&
    Math.abs(adEv.releaseCutoffHz - adReleaseFcHand) <= 1e-14 * adReleaseFcHand &&
    Math.abs(adEv.attackAlpha - (1 - Math.exp(-2 * Math.PI * adEv.attackCutoffHz / adEv.sampleRateHz))) <= 1e-15 &&
    Math.abs(adEv.releaseAlpha - (1 - Math.exp(-2 * Math.PI * adEv.releaseCutoffHz / adEv.sampleRateHz))) <= 1e-15 &&
    Math.abs(onePoleRiseTimeSeconds(adEv.attackCutoffHz, adEv.sampleRateHz) - adEv.attackRiseSeconds) <= 1e-12 * adEv.attackRiseSeconds &&
    Math.abs(onePoleRiseTimeSeconds(adEv.releaseCutoffHz, adEv.sampleRateHz) - adEv.releaseRiseSeconds) <= 1e-12 * adEv.releaseRiseSeconds &&
    Math.abs(adEv.attackStepRiseSeconds - adEv.attackRiseSeconds) <= 0.05 / adEv.sampleRateHz
);

// batch 30: biquadTimeDesign replays and satisfies DC/step identities
const btEv = file.evidence.biquadTimeDesign;
const btSpec = {
  kind: btEv.kind,
  cutoffHz: btEv.cutoffHz,
  q: btEv.q,
  sampleRateHz: btEv.sampleRateHz,
};
const btAgain = biquadTimeDesign(btSpec, 256);
const btReplayStep = biquadStepResponse(btSpec, 256);
check(
  "biquadTimeDesign replays from the shipped modules",
  btAgain.kind === btEv.kind &&
    btAgain.cutoffHz === btEv.cutoffHz &&
    btAgain.q === btEv.q &&
    btAgain.sampleRateHz === btEv.sampleRateHz &&
    btAgain.coefficients.b0 === btEv.coefficients.b0 &&
    btAgain.coefficients.b1 === btEv.coefficients.b1 &&
    btAgain.coefficients.b2 === btEv.coefficients.b2 &&
    btAgain.coefficients.a1 === btEv.coefficients.a1 &&
    btAgain.coefficients.a2 === btEv.coefficients.a2 &&
    btAgain.dcGain === btEv.dcGain &&
    btAgain.stepResponse.finalValue === btEv.stepResponse.finalValue &&
    btAgain.stepResponse.riseTimeSamples === btEv.stepResponse.riseTimeSamples &&
    btAgain.stepResponse.settlingSamples === btEv.stepResponse.settlingSamples &&
    btAgain.stepResponse.overshootFraction === btEv.stepResponse.overshootFraction &&
    btAgain.stepResponse.monotone === btEv.stepResponse.monotone &&
    btReplayStep.finalValue === btEv.stepResponse.finalValue &&
    Object.isFrozen(btAgain) &&
    Object.isFrozen(btAgain.coefficients) &&
    Object.isFrozen(btAgain.stepResponse)
);
const btDcHand =
  (btEv.coefficients.b0 + btEv.coefficients.b1 + btEv.coefficients.b2) /
  (1 + btEv.coefficients.a1 + btEv.coefficients.a2);
check(
  "biquadTimeDesign identities hold in the bundled evidence",
  Math.abs(btEv.dcGain - btDcHand) <= 1e-12 * Math.abs(btDcHand) &&
    Math.abs(btEv.dcGain - 1) <= 1e-12 &&
    btEv.stepResponse.finalValue === btEv.dcGain &&
    btEv.stepResponse.monotone === false &&
    btEv.stepResponse.overshootFraction > 0 &&
    btEv.stepResponse.overshootFraction < 0.1 &&
    btEv.stepResponse.riseTimeSamples > 0 &&
    btEv.stepResponse.settlingSamples > 0
);

// batch 31: slewLimitRateForRiseTime replays and satisfies 0.8/rate identities
const slrEv = file.evidence.slewRiseDesign;
const slrAgain = slewLimitRateForRiseTime(slrEv.riseTimeSeconds, slrEv.sampleRateHz);
const slrStep = slewLimitStepResponse(slrAgain, 64);
check(
  "slewRiseDesign replays from the shipped modules",
  slrAgain.maxRatePerSecond === slrEv.maxRatePerSecond &&
    slrAgain.sampleRateHz === slrEv.sampleRateHz &&
    slrAgain.riseTimeSeconds === slrEv.riseTimeSeconds &&
    slrAgain.maxStep === slrEv.maxStep &&
    slrStep.riseTimeSeconds === slrEv.measuredRiseSeconds &&
    slrStep.riseTimeSamples === slrEv.measuredRiseSamples &&
    Object.isFrozen(slrAgain)
);
check(
  "slewRiseDesign identities hold in the bundled evidence",
  Math.abs(slrEv.maxRatePerSecond - 0.8 / slrEv.riseTimeSeconds) <= 1e-12 * slrEv.maxRatePerSecond &&
    Math.abs(slrEv.riseTimeSeconds - 0.8 / slrEv.maxRatePerSecond) <= 1e-15 &&
    Math.abs(slrEv.maxStep - slrEv.maxRatePerSecond / slrEv.sampleRateHz) <= 1e-15 &&
    Math.abs(slrEv.measuredRiseSeconds - slrEv.riseTimeSeconds) <= 1e-12 &&
    Math.abs(slrEv.measuredRiseSamples - 0.8 / slrEv.maxStep) <= 1e-12
);

// batch 32: asymSmoothFallResponse replays, exercises releaseAlpha and matches its analytic fall
const afEv = file.evidence.asymFallDesign;
const afAgain = asymSmoothFallResponse(
  {
    attackCutoffHz: afEv.attackCutoffHz,
    releaseCutoffHz: afEv.releaseCutoffHz,
    sampleRateHz: afEv.sampleRateHz,
  },
  512
);
check(
  "asymFallDesign replays from the shipped modules",
  afAgain.kind === afEv.kind &&
    afAgain.attackCutoffHz === afEv.attackCutoffHz &&
    afAgain.releaseCutoffHz === afEv.releaseCutoffHz &&
    afAgain.sampleRateHz === afEv.sampleRateHz &&
    afAgain.attackAlpha === afEv.attackAlpha &&
    afAgain.releaseAlpha === afEv.releaseAlpha &&
    afAgain.finalValue === afEv.finalValue &&
    afAgain.fallTimeSamples === afEv.fallTimeSamples &&
    afAgain.fallTimeSeconds === afEv.fallTimeSeconds &&
    afAgain.settlingSamples === afEv.settlingSamples &&
    afAgain.settlingTimeSeconds === afEv.settlingTimeSeconds &&
    afAgain.monotone === afEv.monotone &&
    Object.isFrozen(afAgain)
);
const afAnalytic = Math.log(9) / (2 * Math.PI * afEv.releaseCutoffHz);
const afSettleHand = Math.ceil(Math.log(50) / -Math.log(1 - afEv.releaseAlpha));
check(
  "asymFallDesign identities hold in the bundled evidence",
  afEv.finalValue === 0 &&
    afEv.monotone === true &&
    afEv.releaseAlpha === 1 - Math.exp((-2 * Math.PI * afEv.releaseCutoffHz) / afEv.sampleRateHz) &&
    afEv.attackAlpha === 1 - Math.exp((-2 * Math.PI * afEv.attackCutoffHz) / afEv.sampleRateHz) &&
    Math.abs(afEv.fallTimeSeconds - afAnalytic) <= 0.002 &&
    afEv.settlingSamples === afSettleHand &&
    afEv.settlingTimeSeconds === afSettleHand / afEv.sampleRateHz
);

// batch 33: asymSmoothTimeDesign replays and holds analytic time-design identities
const atdEv = file.evidence.asymTimeDesign;
const atdAgain = asymSmoothTimeDesign(0.02, 0.2, 128, 512);
check(
  "asymTimeDesign replays from the shipped modules",
  atdAgain.kind === atdEv.kind &&
    atdAgain.attackRiseSeconds === atdEv.attackRiseSeconds &&
    atdAgain.releaseRiseSeconds === atdEv.releaseRiseSeconds &&
    atdAgain.attackCutoffHz === atdEv.attackCutoffHz &&
    atdAgain.releaseCutoffHz === atdEv.releaseCutoffHz &&
    atdAgain.sampleRateHz === atdEv.sampleRateHz &&
    atdAgain.attackAlpha === atdEv.attackAlpha &&
    atdAgain.releaseAlpha === atdEv.releaseAlpha &&
    atdAgain.tauAttackSeconds === atdEv.tauAttackSeconds &&
    atdAgain.tauReleaseSeconds === atdEv.tauReleaseSeconds &&
    atdAgain.nyquistHz === atdEv.nyquistHz &&
    atdAgain.attackCutoffFractionOfNyquist === atdEv.attackCutoffFractionOfNyquist &&
    atdAgain.releaseCutoffFractionOfNyquist === atdEv.releaseCutoffFractionOfNyquist &&
    atdAgain.upwardStep.riseTimeSeconds === atdEv.upwardRiseSeconds &&
    atdAgain.upwardStep.riseTimeSamples === atdEv.upwardRiseSamples &&
    atdAgain.upwardStep.settlingSamples === atdEv.upwardSettlingSamples &&
    atdAgain.downwardStep.fallTimeSeconds === atdEv.downwardFallSeconds &&
    atdAgain.downwardStep.fallTimeSamples === atdEv.downwardFallSamples &&
    atdAgain.downwardStep.settlingSamples === atdEv.downwardSettlingSamples &&
    atdAgain.downwardStep.finalValue === atdEv.downwardFinalValue &&
    Object.isFrozen(atdAgain) &&
    Object.isFrozen(atdAgain.upwardStep) &&
    Object.isFrozen(atdAgain.downwardStep)
);
const atdAttackFc = Math.log(9) / (2 * Math.PI * atdEv.attackRiseSeconds);
const atdReleaseFc = Math.log(9) / (2 * Math.PI * atdEv.releaseRiseSeconds);
check(
  "asymTimeDesign identities hold in the bundled evidence",
  atdEv.nyquistHz === atdEv.sampleRateHz / 2 &&
    atdEv.attackCutoffHz === atdAttackFc &&
    atdEv.releaseCutoffHz === atdReleaseFc &&
    Math.abs(atdEv.tauAttackSeconds - 1 / (2 * Math.PI * atdAttackFc)) <= 1e-15 &&
    Math.abs(atdEv.tauReleaseSeconds - 1 / (2 * Math.PI * atdReleaseFc)) <= 1e-15 &&
    Math.abs(atdEv.attackCutoffFractionOfNyquist - atdAttackFc / (atdEv.sampleRateHz / 2)) <= 1e-15 &&
    Math.abs(atdEv.releaseCutoffFractionOfNyquist - atdReleaseFc / (atdEv.sampleRateHz / 2)) <= 1e-15 &&
    Math.abs(atdEv.upwardRiseSeconds - atdEv.attackRiseSeconds) <= 0.002 &&
    Math.abs(atdEv.downwardFallSeconds - atdEv.releaseRiseSeconds) <= 0.002 &&
    atdEv.downwardFinalValue === 0 &&
    atdEv.upwardRiseSeconds > 0 &&
    atdEv.downwardFallSeconds > 0
);

// batch 34: filterChainDcSummary replays and holds per-stage/product identities
const cdsEv = file.evidence.chainDcSummary;
const cdsStages = [
  { op: "lowpass", cutoffHz: 4, sampleRateHz: cdsEv.sampleRateHz },
  { op: "biquad", kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: cdsEv.sampleRateHz },
  { op: "slewLimit", maxRatePerSecond: 16, sampleRateHz: cdsEv.sampleRateHz },
];
const cdsAgain = filterChainDcSummary(cdsStages);
check(
  "chainDcSummary replays from the shipped modules",
  Object.isFrozen(cdsAgain) &&
    Object.isFrozen(cdsAgain.stageGains) &&
    cdsAgain.kind === cdsEv.kind &&
    cdsAgain.stageCount === cdsEv.stageCount &&
    cdsAgain.sampleRateHz === cdsEv.sampleRateHz &&
    cdsAgain.chainDcGain === cdsEv.chainDcGain &&
    cdsAgain.stageGains.length === cdsEv.stageGains.length &&
    cdsAgain.stageGains.every(
      (g, i) =>
        Object.isFrozen(g) &&
        g.index === cdsEv.stageGains[i].index &&
        g.op === cdsEv.stageGains[i].op &&
        g.dcGain === cdsEv.stageGains[i].dcGain
    )
);
const cdsProduct = cdsEv.stageGains.reduce((a, g) => a * g.dcGain, 1);
const cdsShelfDc = 10 ** (6 / 20);
check(
  "chainDcSummary identities hold in the bundled evidence",
  cdsEv.stageCount === 3 &&
    cdsEv.chainDcGain === cdsProduct &&
    cdsEv.chainDcGain === file.evidence.chainStepResponse.finalValue &&
    cdsEv.stageGains[0].dcGain === 1 &&
    Math.abs(cdsEv.stageGains[1].dcGain - cdsShelfDc) <= 1e-12 &&
    cdsEv.stageGains[2].dcGain === 1
);

// batch 35: filterChainTimeDesign replays and holds nested-summary identities
const ctdEv = file.evidence.chainTimeDesign;
const ctdStages = [
  { op: "lowpass", cutoffHz: 4, sampleRateHz: ctdEv.sampleRateHz },
  { op: "biquad", kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: ctdEv.sampleRateHz },
  { op: "slewLimit", maxRatePerSecond: 16, sampleRateHz: ctdEv.sampleRateHz },
];
const ctdAgain = filterChainTimeDesign(ctdStages, 256);
check(
  "chainTimeDesign replays from the shipped modules",
  Object.isFrozen(ctdAgain) &&
    Object.isFrozen(ctdAgain.dcSummary) &&
    Object.isFrozen(ctdAgain.stepResponse) &&
    ctdAgain.kind === ctdEv.kind &&
    ctdAgain.stageCount === ctdEv.stageCount &&
    ctdAgain.sampleRateHz === ctdEv.sampleRateHz &&
    ctdAgain.allLti === ctdEv.allLti &&
    ctdAgain.dcSummary.chainDcGain === ctdEv.dcChainDcGain &&
    ctdAgain.stepResponse.finalValue === ctdEv.finalValue &&
    ctdAgain.stepResponse.riseTimeSamples === ctdEv.riseTimeSamples &&
    ctdAgain.stepResponse.settlingSamples === ctdEv.settlingSamples &&
    ctdAgain.stepResponse.overshootFraction === ctdEv.overshootFraction &&
    ctdAgain.stepResponse.monotone === ctdEv.monotone
);
check(
  "chainTimeDesign identities hold in the bundled evidence",
  ctdEv.stageCount === 3 &&
    ctdEv.allLti === false &&
    ctdEv.dcChainDcGain === ctdEv.finalValue &&
    ctdEv.dcChainDcGain === file.evidence.chainDcSummary.chainDcGain &&
    ctdEv.finalValue === file.evidence.chainStepResponse.finalValue &&
    ctdEv.riseTimeSamples === file.evidence.chainStepResponse.riseTimeSamples &&
    ctdEv.settlingSamples === file.evidence.chainStepResponse.settlingSamples &&
    ctdEv.overshootFraction === file.evidence.chainStepResponse.overshootFraction &&
    ctdEv.monotone === file.evidence.chainStepResponse.monotone
);

// batch 36: filterChainResponsePoints replays and matches the single-frequency response
const crgEv = file.evidence.chainResponseGrid;
const crgStages = [
  { op: "highpass", cutoffHz: 3, sampleRateHz: 128 },
  { op: "biquad", kind: "peaking", cutoffHz: 14, q: 2.5, gainDb: 6, sampleRateHz: 128 },
  { op: "lowpass", cutoffHz: 40, sampleRateHz: 128 },
];
const crgAgain = filterChainResponsePoints(crgEv.freqsHz, crgStages);
check(
  "chainResponseGrid replays from the shipped modules",
  Object.isFrozen(crgAgain) &&
    crgAgain.length === crgEv.points.length &&
    crgAgain.every(
      (p, i) =>
        Object.isFrozen(p) &&
        p.freqHz === crgEv.points[i].freqHz &&
        p.magnitude === crgEv.points[i].magnitude &&
        p.phaseRad === crgEv.points[i].phaseRad &&
        p.groupDelaySamples === crgEv.points[i].groupDelaySamples &&
        p.groupDelaySeconds === crgEv.points[i].groupDelaySeconds
    )
);
const crgMid = crgEv.points[1];
const crgSingle = file.evidence.chainResponse;
check(
  "chainResponseGrid identities hold in the bundled evidence",
  crgEv.points.length === 3 &&
    crgEv.points.map((p) => p.freqHz).join(",") === "4,7.5,16" &&
    crgMid.freqHz === 7.5 &&
    crgMid.magnitude === crgSingle.magnitude &&
    crgMid.phaseRad === crgSingle.phaseRad &&
    crgMid.groupDelaySamples === crgSingle.groupDelaySamples &&
    crgMid.groupDelaySeconds === crgSingle.groupDelaySeconds &&
    crgEv.points.every((p) => p.phaseRad > -Math.PI && p.phaseRad <= Math.PI) &&
    crgEv.points.every((p) => Math.abs(p.groupDelaySeconds - p.groupDelaySamples / 128) <= 1e-15)
);

// batch 37: Nyquist-adjacent frequency-response extremes stay finite and consistent
const creEv = file.evidence.chainResponseExtremes;
const creStages = [
  { op: "highpass", cutoffHz: 3, sampleRateHz: 128 },
  { op: "biquad", kind: "peaking", cutoffHz: 14, q: 2.5, gainDb: 6, sampleRateHz: 128 },
  { op: "lowpass", cutoffHz: 40, sampleRateHz: 128 },
];
const creAgain = filterChainResponsePoints(creEv.freqsHz, creStages);
check(
  "chainResponseExtremes replays from the shipped modules",
  Object.isFrozen(creAgain) &&
    creAgain.length === creEv.points.length &&
    creAgain.every(
      (p, i) =>
        Object.isFrozen(p) &&
        p.freqHz === creEv.points[i].freqHz &&
        p.magnitude === creEv.points[i].magnitude &&
        p.phaseRad === creEv.points[i].phaseRad &&
        p.groupDelaySamples === creEv.points[i].groupDelaySamples &&
        p.groupDelaySeconds === creEv.points[i].groupDelaySeconds
    )
);
const creNear = creEv.points[1];
const creNy = creEv.points[2];
check(
  "chainResponseExtremes identities hold in the bundled evidence",
  creEv.points.length === 3 &&
    creEv.points.every((p) => Number.isFinite(p.magnitude) && p.magnitude > 0) &&
    creEv.points.every((p) => Number.isFinite(p.phaseRad) && p.phaseRad > -Math.PI && p.phaseRad <= Math.PI) &&
    creEv.points.every((p) => Number.isFinite(p.groupDelaySamples) && Number.isFinite(p.groupDelaySeconds)) &&
    creEv.points.every((p) => p.groupDelaySeconds === p.groupDelaySamples / 128) &&
    Math.abs(creNear.magnitude - creNy.magnitude) <= 1e-12 &&
    Math.abs(creNy.phaseRad) <= 1e-12 &&
    creNy.groupDelaySamples < 0 &&
    creEv.points[0].phaseRad > 0
);

// batch 38: filterChainFrequencySummary replays and composes grid + DC summary
const cfsEv = file.evidence.chainFrequencySummary;
const cfsStages = [
  { op: "highpass", cutoffHz: 3, sampleRateHz: 128 },
  { op: "biquad", kind: "peaking", cutoffHz: 14, q: 2.5, gainDb: 6, sampleRateHz: 128 },
  { op: "lowpass", cutoffHz: 40, sampleRateHz: 128 },
];
const cfsAgain = filterChainFrequencySummary([4, 7.5, 16], cfsStages);
check(
  "chainFrequencySummary replays from the shipped modules",
  Object.isFrozen(cfsAgain) &&
    Object.isFrozen(cfsAgain.dcSummary) &&
    Object.isFrozen(cfsAgain.points) &&
    cfsAgain.kind === cfsEv.kind &&
    cfsAgain.stageCount === cfsEv.stageCount &&
    cfsAgain.sampleRateHz === cfsEv.sampleRateHz &&
    cfsAgain.nyquistHz === cfsEv.nyquistHz &&
    cfsAgain.dcSummary.chainDcGain === cfsEv.dcChainDcGain &&
    cfsAgain.points.length === cfsEv.pointCount &&
    cfsAgain.points.every(
      (p, i) =>
        Object.isFrozen(p) &&
        p.freqHz === cfsEv.points[i].freqHz &&
        p.magnitude === cfsEv.points[i].magnitude &&
        p.phaseRad === cfsEv.points[i].phaseRad &&
        p.groupDelaySamples === cfsEv.points[i].groupDelaySamples &&
        p.groupDelaySeconds === cfsEv.points[i].groupDelaySeconds
    )
);
check(
  "chainFrequencySummary identities hold in the bundled evidence",
  cfsEv.kind === "filterChainFrequencySummary" &&
    cfsEv.stageCount === 3 &&
    cfsEv.sampleRateHz === 128 &&
    cfsEv.nyquistHz === 64 &&
    cfsEv.pointCount === 3 &&
    cfsEv.points.length === file.evidence.chainResponseGrid.points.length &&
    cfsEv.points.every(
      (p, i) =>
        p.freqHz === file.evidence.chainResponseGrid.points[i].freqHz &&
        p.magnitude === file.evidence.chainResponseGrid.points[i].magnitude &&
        p.phaseRad === file.evidence.chainResponseGrid.points[i].phaseRad &&
        p.groupDelaySamples === file.evidence.chainResponseGrid.points[i].groupDelaySamples &&
        p.groupDelaySeconds === file.evidence.chainResponseGrid.points[i].groupDelaySeconds
    ) &&
    Number.isFinite(cfsEv.dcChainDcGain)
);

// batch 39: filterChainCapabilities replays and matches the bundled chain summaries
const ccpEv = file.evidence.chainCapabilities;
const ccpStages = [
  { op: "lowpass", cutoffHz: 4, sampleRateHz: 128 },
  { op: "biquad", kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: 128 },
  { op: "slewLimit", maxRatePerSecond: 16, sampleRateHz: 128 },
];
const ccpAgain = filterChainCapabilities(ccpStages);
check(
  "chainCapabilities replays from the shipped modules",
  Object.isFrozen(ccpAgain) &&
    ccpAgain.kind === ccpEv.kind &&
    ccpAgain.stageCount === ccpEv.stageCount &&
    ccpAgain.sampleRateHz === ccpEv.sampleRateHz &&
    ccpAgain.dcGain === ccpEv.dcGain &&
    ccpAgain.allLti === ccpEv.allLti &&
    ccpAgain.supportsResponse === ccpEv.supportsResponse &&
    ccpAgain.supportsStepResponse === ccpEv.supportsStepResponse
);
check(
  "chainCapabilities identities hold in the bundled evidence",
  ccpEv.kind === "filterChainCapabilities" &&
    ccpEv.stageCount === 3 &&
    ccpEv.sampleRateHz === 128 &&
    ccpEv.dcGain === file.evidence.chainDcSummary.chainDcGain &&
    ccpEv.dcGain === file.evidence.chainStepResponse.finalValue &&
    ccpEv.allLti === false &&
    ccpEv.supportsResponse === false &&
    ccpEv.supportsStepResponse === true
);

// batch 40: extreme Q/cutoff numerics replay and hold bounded-anchor identities
const bxEv = file.evidence.biquadExtremeNumerics;
const bxW0 = (2 * Math.PI * bxEv.tinyCutoffHz) / 128;
const bxClosed = Math.pow(Math.sin(bxW0 / 2), 2) / (1 + Math.sin(bxW0) / (2 * Math.SQRT1_2));
const bxTiny = biquadCoefficients({ kind: "lowpass2", cutoffHz: bxEv.tinyCutoffHz, q: Math.SQRT1_2 }, 128);
const bxRel = Math.abs(bxTiny.b0 - bxClosed) / bxClosed;
let bxWorst = 0;
let bxAt = "";
for (const ek of ["peaking", "lowshelf", "highshelf"]) {
  for (const eg of [-36, 0, 36]) {
    for (const efc of [1e-4, 0.5, 63.999]) {
      for (const eq of [0.04, 32]) {
        const es = { kind: ek, cutoffHz: efc, q: eq, gainDb: eg, sampleRateHz: 128 };
        const eA = Math.pow(10, eg / 40);
        const eAnchors =
          ek === "peaking"
            ? [[0, 1], [128 / 2, 1]]
            : ek === "lowshelf"
              ? [[0, eA * eA], [128 / 2, 1]]
              : [[0, 1], [128 / 2, eA * eA]];
        for (const [ef, ewant] of eAnchors) {
          const erel = Math.abs(biquadGain(ef, es) - ewant) / Math.max(1, Math.abs(ewant));
          if (erel > bxWorst) {
            bxWorst = erel;
            bxAt = `${ek} g=${eg} fc=${efc} q=${eq} f=${ef}`;
          }
        }
      }
    }
  }
}
check(
  "biquadExtremeNumerics replays from the shipped modules",
  bxTiny.b0 === bxEv.tinyB0 &&
    bxClosed === bxEv.tinyClosed &&
    bxRel === bxEv.tinyRel &&
    bxWorst === bxEv.anchorWorstRel &&
    bxAt === bxEv.anchorWorstAt
);
check(
  "biquadExtremeNumerics identities hold in the bundled evidence",
  bxEv.tinyCutoffHz === 1e-6 &&
    bxEv.tinyRel < 1e-9 &&
    bxEv.anchorWorstRel < 1e-3 &&
    bxTiny.b0 > 0 &&
    Number.isFinite(bxTiny.a1) &&
    Math.abs(bxTiny.a2) < 1 &&
    bxEv.refusals.lowpassAtNyquist === "RANGE" &&
    bxEv.refusals.highpassAtDc === "RANGE" &&
    bxEv.refusals.notchAtCutoff === "RANGE" &&
    bxEv.refusals.bandpassAtNyquist === "RANGE"
);

// batch 41: filterChainAnalysis replays both capability branches from shipped modules
const caEv = file.evidence.chainAnalysis;
const caTvStages = [
  { op: "lowpass", cutoffHz: 4, sampleRateHz: 128 },
  { op: "biquad", kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: 128 },
  { op: "slewLimit", maxRatePerSecond: 16, sampleRateHz: 128 },
];
const caZeroStages = [
  { op: "highpass", cutoffHz: 3, sampleRateHz: 128 },
  { op: "biquad", kind: "peaking", cutoffHz: 14, q: 2.5, gainDb: 6, sampleRateHz: 128 },
  { op: "lowpass", cutoffHz: 40, sampleRateHz: 128 },
];
const caTv = filterChainAnalysis([4, 7.5, 16], caTvStages, 256);
const caZero = filterChainAnalysis([4, 7.5, 16], caZeroStages, 256);
check(
  "chainAnalysis replays from the shipped modules",
  Object.isFrozen(caTv) &&
    Object.isFrozen(caTv.capabilities) &&
    Object.isFrozen(caTv.dcSummary) &&
    caTv.kind === caEv.tv.kind &&
    caTv.stageCount === caEv.tv.stageCount &&
    caTv.sampleRateHz === caEv.tv.sampleRateHz &&
    caTv.capabilities.allLti === caEv.tv.allLti &&
    caTv.capabilities.supportsResponse === caEv.tv.supportsResponse &&
    caTv.capabilities.supportsStepResponse === caEv.tv.supportsStepResponse &&
    (caTv.frequencySummary === null) === caEv.tv.frequencySummaryNull &&
    caTv.stepResponse !== null &&
    caTv.stepResponse.finalValue === caEv.tv.stepFinalValue &&
    caTv.dcSummary.chainDcGain === caEv.tv.dcGain &&
    caZero.kind === caEv.zeroDc.kind &&
    caZero.stageCount === caEv.zeroDc.stageCount &&
    caZero.sampleRateHz === caEv.zeroDc.sampleRateHz &&
    caZero.capabilities.supportsResponse === caEv.zeroDc.supportsResponse &&
    caZero.capabilities.supportsStepResponse === caEv.zeroDc.supportsStepResponse &&
    (caZero.frequencySummary === null) === caEv.zeroDc.frequencySummaryNull &&
    caZero.frequencySummary !== null &&
    caZero.frequencySummary.points.length === caEv.zeroDc.pointCount &&
    (caZero.stepResponse === null) === caEv.zeroDc.stepResponseNull &&
    caZero.dcSummary.chainDcGain === caEv.zeroDc.dcGain
);
check(
  "chainAnalysis identities hold in the bundled evidence",
  caEv.tv.allLti === false &&
    caEv.tv.supportsResponse === false &&
    caEv.tv.supportsStepResponse === true &&
    caEv.tv.frequencySummaryNull === true &&
    caEv.tv.stepFinalValue === caEv.tv.dcGain &&
    caEv.zeroDc.supportsResponse === true &&
    caEv.zeroDc.supportsStepResponse === false &&
    caEv.zeroDc.frequencySummaryNull === false &&
    caEv.zeroDc.pointCount === 3 &&
    caEv.zeroDc.stepResponseNull === true &&
    caEv.zeroDc.dcGain === 0
);

// batch 42: filterChainFootprint replays a uniform stage table from shipped modules
const cfEv = file.evidence.chainFootprint;
const cfStages = [
  { op: "lowpass", cutoffHz: 4, sampleRateHz: 128 },
  { op: "biquad", kind: "lowshelf", cutoffHz: 12, q: Math.SQRT1_2, gainDb: 6, sampleRateHz: 128 },
  { op: "slewLimit", maxRatePerSecond: 16, sampleRateHz: 128 },
];
const cfAgain = filterChainFootprint(cfStages);
const cfDc = filterChainDcSummary(cfStages);
check(
  "chainFootprint replays from the shipped modules",
  Object.isFrozen(cfAgain) &&
    Object.isFrozen(cfAgain.stages) &&
    cfAgain.kind === cfEv.kind &&
    cfAgain.stageCount === cfEv.stageCount &&
    cfAgain.sampleRateHz === cfEv.sampleRateHz &&
    cfAgain.stages.length === cfEv.stages.length &&
    cfAgain.stages.every(
      (s, i) =>
        Object.isFrozen(s) &&
        Object.isFrozen(s.parameters) &&
        s.index === cfEv.stages[i].index &&
        s.op === cfEv.stages[i].op &&
        (s.biquadKind ?? null) === cfEv.stages[i].biquadKind &&
        s.dcGain === cfEv.stages[i].dcGain &&
        Object.keys(s.parameters).length === Object.keys(cfEv.stages[i].parameters).length &&
        Object.entries(s.parameters).every(([k, v]) => cfEv.stages[i].parameters[k] === v)
    )
);
check(
  "chainFootprint identities hold in the bundled evidence",
  cfEv.kind === "filterChainFootprint" &&
    cfEv.stageCount === 3 &&
    cfEv.sampleRateHz === 128 &&
    cfEv.stages.map((s) => s.op).join(",") === "lowpass,biquad,slewLimit" &&
    cfEv.stages[1].biquadKind === "lowshelf" &&
    cfEv.stages[0].biquadKind === null &&
    cfEv.stages.every((s) => !("sampleRateHz" in s.parameters)) &&
    cfEv.stages.every(
      (s, i) => s.dcGain === cfDc.stageGains[i].dcGain
    ) &&
    cfEv.stages[1].parameters.gainDb === 6
);

// batch 43: bandLimitTimeDesign replays and composes shipped corner designs
const btdEv = file.evidence.bandTimeDesign;
const btdAgain = bandLimitTimeDesign(btdEv.lowCutoffHz, btdEv.highCutoffHz, btdEv.sampleRateHz);
check(
  "bandLimitTimeDesign replays from the shipped modules",
  Object.isFrozen(btdAgain) &&
    Object.isFrozen(btdAgain.lowCorner) &&
    Object.isFrozen(btdAgain.highCorner) &&
    btdAgain.kind === btdEv.kind &&
    btdAgain.lowCutoffHz === btdEv.lowCutoffHz &&
    btdAgain.highCutoffHz === btdEv.highCutoffHz &&
    btdAgain.spanOctaves === btdEv.spanOctaves &&
    btdAgain.sampleRateHz === btdEv.sampleRateHz &&
    btdAgain.lowCorner.alpha === btdEv.lowAlpha &&
    btdAgain.lowCorner.tauSeconds === btdEv.lowTauSeconds &&
    btdAgain.lowCorner.riseTimeSeconds === btdEv.lowRiseSeconds &&
    btdAgain.lowCorner.settlingTimeSeconds === btdEv.lowSettlingSeconds &&
    btdAgain.lowCorner.cutoffFractionOfNyquist === btdEv.lowNyquistFraction &&
    btdAgain.highCorner.alpha === btdEv.highAlpha &&
    btdAgain.highCorner.tauSeconds === btdEv.highTauSeconds &&
    btdAgain.highCorner.riseTimeSeconds === btdEv.highRiseSeconds &&
    btdAgain.highCorner.settlingTimeSeconds === btdEv.highSettlingSeconds &&
    btdAgain.highCorner.cutoffFractionOfNyquist === btdEv.highNyquistFraction &&
    btdAgain.highCorner.nyquistHz === btdEv.nyquistHz
);
check(
  "bandLimitTimeDesign identities hold in the bundled evidence",
  btdEv.kind === "bandLimitTimeDesign" &&
    btdEv.spanOctaves === 2 &&
    btdEv.spanOctaves === Math.log2(btdEv.highCutoffHz / btdEv.lowCutoffHz) &&
    btdEv.lowCutoffHz === 4 &&
    btdEv.highCutoffHz === 16 &&
    btdEv.sampleRateHz === 128 &&
    btdEv.nyquistHz === 64 &&
    Math.abs(btdEv.lowTauSeconds * 2 * Math.PI * btdEv.lowCutoffHz - 1) <= 1e-12 &&
    Math.abs(btdEv.highTauSeconds * 2 * Math.PI * btdEv.highCutoffHz - 1) <= 1e-12 &&
    Math.abs(btdEv.lowRiseSeconds / btdEv.lowTauSeconds - Math.log(9)) <= 1e-12 &&
    Math.abs(btdEv.lowSettlingSeconds / btdEv.lowTauSeconds - Math.log(50)) <= 1e-12 &&
    btdEv.lowTauSeconds > btdEv.highTauSeconds &&
    btdEv.lowRiseSeconds > btdEv.highRiseSeconds &&
    btdEv.lowSettlingSeconds > btdEv.highSettlingSeconds &&
    btdEv.lowNyquistFraction > 0 && btdEv.lowNyquistFraction < 1 &&
    btdEv.highNyquistFraction > 0 && btdEv.highNyquistFraction < 1
);

// batch 44: filterChainControlSummary replays the control-path run shape
const ccsEv = file.evidence.chainControlSummary;
const ccsAgain = filterChainControlSummary(walkAgain, fcStages);
check(
  "chainControlSummary replays from the shipped modules",
  Object.isFrozen(ccsAgain) &&
    ccsAgain.kind === ccsEv.kind &&
    ccsAgain.stageCount === ccsEv.stageCount &&
    ccsAgain.sampleRateHz === ccsEv.sampleRateHz &&
    ccsAgain.pointCount === ccsEv.pointCount &&
    ccsAgain.generator === ccsEv.generator &&
    ccsAgain.method === fcControl.method &&
    ccsAgain.method.slice(0, 48) === ccsEv.methodPrefix
);
check(
  "chainControlSummary identities hold in the bundled evidence",
  ccsEv.kind === "filterChainControlSummary" &&
    ccsEv.stageCount === 3 &&
    ccsEv.stageCount === fcStages.length &&
    ccsEv.sampleRateHz === fcFs &&
    ccsEv.pointCount === fcEv.controlPoints &&
    ccsEv.generator === fcEv.generator &&
    ccsEv.methodPrefix.startsWith("filter chain (3 stages in order; final stage") &&
    ccsAgain.pointCount === walkAgain.control.length
);

// batch 45: bandLimitResponseSummary replays shipped anchor gains and centre response
const brsEv = file.evidence.bandRespSummary;
const brsAgain = bandLimitResponseSummary(brsEv.lowCutoffHz, brsEv.highCutoffHz, brsEv.sampleRateHz);
const brsSpec = { lowCutoffHz: brsEv.lowCutoffHz, highCutoffHz: brsEv.highCutoffHz, sampleRateHz: brsEv.sampleRateHz };
check(
  "bandRespSummary replays from the shipped modules",
  Object.isFrozen(brsAgain) &&
    brsAgain.kind === brsEv.kind &&
    brsAgain.lowCutoffHz === brsEv.lowCutoffHz &&
    brsAgain.highCutoffHz === brsEv.highCutoffHz &&
    brsAgain.sampleRateHz === brsEv.sampleRateHz &&
    brsAgain.spanOctaves === brsEv.spanOctaves &&
    brsAgain.centerHz === brsEv.centerHz &&
    brsAgain.dcGain === brsEv.dcGain &&
    brsAgain.centerGain === brsEv.centerGain &&
    brsAgain.nyquistGain === brsEv.nyquistGain &&
    brsAgain.centerMagnitude === brsEv.centerMagnitude &&
    brsAgain.centerPhaseRad === brsEv.centerPhaseRad &&
    brsAgain.centerGroupDelaySamples === brsEv.centerGroupDelaySamples &&
    brsAgain.centerGroupDelaySeconds === brsEv.centerGroupDelaySeconds
);
check(
  "bandRespSummary identities hold in the bundled evidence",
  brsEv.kind === "bandLimitResponseSummary" &&
    brsEv.spanOctaves === Math.log2(brsEv.highCutoffHz / brsEv.lowCutoffHz) &&
    brsEv.centerHz === Math.sqrt(brsEv.lowCutoffHz * brsEv.highCutoffHz) &&
    brsEv.dcGain === 0 &&
    brsEv.centerGain === bandLimitGain(brsEv.centerHz, brsSpec) &&
    brsEv.nyquistGain === bandLimitGain(brsEv.sampleRateHz / 2, brsSpec) &&
    brsEv.centerMagnitude === bandLimitResponse(brsEv.centerHz, brsSpec).magnitude &&
    Math.abs(brsEv.centerGain - brsEv.centerMagnitude) <= 1e-12 &&
    brsEv.centerGroupDelaySeconds === brsEv.centerGroupDelaySamples / brsEv.sampleRateHz &&
    brsEv.centerPhaseRad > -Math.PI && brsEv.centerPhaseRad <= Math.PI &&
    brsEv.nyquistGain > 0 && brsEv.nyquistGain < 1
);

// batch 46: extreme stage-parameter numerics replay finiteness and refusals
const xnEv = file.evidence.chainExtremeNumerics;
const xnStages = [
  { op: "biquad", kind: "lowpass2", cutoffHz: 1e-4, q: 32, sampleRateHz: 128 },
  { op: "biquad", kind: "peaking", cutoffHz: 63.999, q: 32, gainDb: 36, sampleRateHz: 128 },
  { op: "biquad", kind: "lowshelf", cutoffHz: 1e-4, q: 0.01, gainDb: -36, sampleRateHz: 128 },
  { op: "bandLimit", lowCutoffHz: 1e-4, highCutoffHz: 63.999, sampleRateHz: 128 },
  { op: "slewLimit", maxRatePerSecond: 1e-6, sampleRateHz: 128 },
  { op: "lowpass", cutoffHz: 63.999, sampleRateHz: 128 },
];
const xnX = Array.from({ length: 64 }, (_, i) => Math.sin(i * 0.3));
const xnY = filterChainSamples(xnX, xnStages);
const xnResp = filterChainResponse(8, xnStages.filter((s) => s.op !== "slewLimit"));
const xnSlow = [
  { op: "biquad", kind: "lowpass2", cutoffHz: 1e-4, q: 32, sampleRateHz: 128 },
  { op: "lowpass", cutoffHz: 63.999, sampleRateHz: 128 },
];
const xnCodeOf = (fn) => {
  try {
    fn();
    return "none";
  } catch (e) {
    return e && e.code ? e.code : String(e);
  }
};
const xnSlowRefusal = xnCodeOf(() => filterChainStepResponse(xnSlow, 512));
const xnFast = [
  { op: "biquad", kind: "lowpass2", cutoffHz: 63.999, q: 32, sampleRateHz: 128 },
  { op: "biquad", kind: "peaking", cutoffHz: 63.999, q: 32, gainDb: 36, sampleRateHz: 128 },
  { op: "lowpass", cutoffHz: 63.999, sampleRateHz: 128 },
];
const xnFastStep = filterChainStepResponse(xnFast, 512);
const xnFastDc = filterChainDcSummary(xnFast).chainDcGain;
const xnDc16 = filterChainDcSummary(
  Array.from({ length: 16 }, () => ({ op: "biquad", kind: "lowshelf", cutoffHz: 32, q: Math.SQRT1_2, gainDb: 36, sampleRateHz: 128 })),
);
check(
  "chainExtremeNumerics replays from the shipped modules",
  xnY.length === xnEv.sampleCount &&
    xnY.every(Number.isFinite) === xnEv.samplesAllFinite &&
    Object.isFrozen(xnY) === xnEv.samplesFrozen &&
    xnResp.magnitude === xnEv.resp8Magnitude &&
    [xnResp.magnitude, xnResp.phaseRad, xnResp.groupDelaySamples].every(Number.isFinite) === xnEv.resp8Finite &&
    xnSlowRefusal === xnEv.slowStepRefusal &&
    xnFastStep.finalValue === xnEv.fastStepFinal &&
    (xnFastStep.finalValue === xnFastDc) === xnEv.fastStepFinalEqualsDc &&
    xnFastStep.overshootFraction === xnEv.fastStepOvershoot &&
    xnDc16.chainDcGain === xnEv.dc16ShelfGain
);
check(
  "chainExtremeNumerics identities hold in the bundled evidence",
  xnEv.sampleCount === 64 &&
    xnEv.samplesAllFinite === true &&
    xnEv.samplesFrozen === true &&
    xnEv.resp8Finite === true &&
    xnEv.resp8Magnitude > 0 && xnEv.resp8Magnitude < 1 &&
    xnEv.slowStepRefusal === "RANGE" &&
    xnEv.fastStepFinalEqualsDc === true &&
    Number.isFinite(xnEv.fastStepFinal) &&
    xnEv.fastStepOvershoot >= 0 && xnEv.fastStepOvershoot < 0.1 &&
    Number.isFinite(xnEv.dc16ShelfGain) && xnEv.dc16ShelfGain > 1e28
);

// batch 47: extreme step responses replay — fast measures, slow refuses
const esEv = file.evidence.extremeStepResponses;
const esCodeOf = (fn) => {
  try {
    fn();
    return "none";
  } catch (e) {
    return e && e.code ? e.code : String(e);
  }
};
const esBqFast = biquadStepResponse({ kind: "lowpass2", cutoffHz: 63.999, q: 32, sampleRateHz: 128 }, 512);
const esBqSlow = esCodeOf(() => biquadStepResponse({ kind: "lowpass2", cutoffHz: 1e-4, q: 32, sampleRateHz: 128 }, 512));
const esOpFast = onePoleStepResponse({ kind: "lowpass", cutoffHz: 63.999, sampleRateHz: 128 }, 512);
const esOpSlow = esCodeOf(() => onePoleStepResponse({ kind: "lowpass", cutoffHz: 1e-4, sampleRateHz: 128 }, 512));
const esAsymSlow = esCodeOf(() => asymSmoothStepResponse({ attackCutoffHz: 1e-4, releaseCutoffHz: 63.999, sampleRateHz: 128 }, 512));
const esSlewFast = slewLimitStepResponse({ maxRatePerSecond: 1e9, sampleRateHz: 128 }, 512);
const esSlewSlow = esCodeOf(() => slewLimitStepResponse({ maxRatePerSecond: 1e-6, sampleRateHz: 128 }, 512));
check(
  "extremeStepResponses replays from the shipped modules",
  esBqFast.finalValue === esEv.bqFastFinal &&
    esBqFast.riseTimeSamples === esEv.bqFastRise &&
    esBqFast.settlingSamples === esEv.bqFastSettle &&
    esBqFast.overshootFraction === esEv.bqFastOvershoot &&
    esBqSlow === esEv.bqSlowRefusal &&
    esOpFast.riseTimeSamples === esEv.onePoleFastRise &&
    esOpSlow === esEv.onePoleSlowRefusal &&
    esAsymSlow === esEv.asymSlowRefusal &&
    esSlewFast.riseTimeSamples === esEv.slewFastRise &&
    esSlewFast.settlingSamples === esEv.slewFastSettle &&
    esSlewSlow === esEv.slewSlowRefusal
);
check(
  "extremeStepResponses identities hold in the bundled evidence",
  Math.abs(esEv.bqFastFinal - 1) <= 1e-12 &&
    esEv.bqFastRise > 0 && esEv.bqFastRise < 2 &&
    esEv.bqFastSettle >= 1 && esEv.bqFastSettle <= 5 &&
    esEv.bqFastOvershoot >= 0 && esEv.bqFastOvershoot < 0.01 &&
    esEv.bqSlowRefusal === "RANGE" &&
    esEv.onePoleFastRise > 0 && esEv.onePoleFastRise < 2 &&
    esEv.onePoleSlowRefusal === "RANGE" &&
    esEv.asymSlowRefusal === "RANGE" &&
    Math.abs(esEv.slewFastRise - 0.8) <= 1e-12 &&
    esEv.slewFastSettle === 1 &&
    esEv.slewSlowRefusal === "RANGE"
);

// batch 48: control generators at grid edges replay and hold wire honesty
const egEv = file.evidence.controlEdgeGrids;
const egMin = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / 128, steps: 1 });
const egMax = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / 128, steps: CONTROL_LIMITS.maxSteps });
const egTiny = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1e-308, steps: 4 });
const egCodeOf = (fn) => {
  try {
    fn();
    return "none";
  } catch (e) {
    return e && e.code ? e.code : String(e);
  }
};
const egTinyRefusal = egCodeOf(() => lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1e-310, steps: 4 }));
check(
  "controlEdgeGrids replays from the shipped modules",
  egMin.control.length === egEv.minPoints &&
    egMax.control.length === egEv.maxPoints &&
    egTiny.sampleRateHz === egEv.tinyRate &&
    egTinyRefusal === egEv.tinyRefusal
);
check(
  "controlEdgeGrids identities hold in the bundled evidence",
  egEv.minPoints === 2 &&
    egEv.maxStepsLimit === 4095 &&
    egEv.maxPoints === egEv.maxStepsLimit + 1 &&
    egEv.tinyRate === 1e308 &&
    egEv.tinyRefusal === "NON_FINITE" &&
    egMin.control.every((p) => Number.isFinite(p.x) && Number.isFinite(p.t)) &&
    egMax.control.every((p) => Number.isFinite(p.x) && Number.isFinite(p.t)) &&
    egMax.control.length === 4096
);

// batch 49: control filters on the minimal 2-point grid replay wire honesty
const mgEv = file.evidence.controlMinimalGrid;
const mgSig = lfoControl({ waveform: "sine", freqHz: 4, amp: 1, dt: 1 / 128, steps: 1 });
const mgFp = filterControl(mgSig, { kind: "lowpass", cutoffHz: 4 });
const mgBl = bandLimitControl(mgSig, { lowCutoffHz: 1e-4, highCutoffHz: 63.999, sampleRateHz: 128 });
const mgAsym = asymSmoothControl(mgSig, { attackCutoffHz: 63.999, releaseCutoffHz: 1e-4, sampleRateHz: 128 });
const mgSlewHuge = slewLimitControl(mgSig, { maxRatePerSecond: 1e9, sampleRateHz: 128 });
const mgSlewTiny = slewLimitControl(mgSig, { maxRatePerSecond: 1e-6, sampleRateHz: 128 });
const mgFinite = (r) => r.control.length === 2 && r.control.every((p) => Number.isFinite(p.x) && Number.isFinite(p.t) && Number.isFinite(p.envelope));
check(
  "controlMinimalGrid replays from the shipped modules",
  mgFp.control.length === mgEv.minPoints &&
    mgFinite(mgFp) === mgEv.onePoleFinite &&
    mgFinite(mgBl) === mgEv.bandLimitFinite &&
    mgFinite(mgAsym) === mgEv.asymFinite &&
    mgFinite(mgSlewHuge) === mgEv.slewHugeFinite &&
    (mgSlewHuge.control[1].x === mgSig.control[1].x) === mgEv.slewHugePassThrough &&
    mgFinite(mgSlewTiny) === mgEv.slewTinyFinite &&
    [mgFp, mgBl, mgAsym, mgSlewHuge].every((r) => r.control.every((p, i) => p.envelope === mgSig.control[i].envelope)) === mgEv.envelopeKept &&
    mgFp.generator === mgEv.generatorSuffixes[0] &&
    mgBl.generator === mgEv.generatorSuffixes[1] &&
    mgAsym.generator === mgEv.generatorSuffixes[2] &&
    mgSlewHuge.generator === mgEv.generatorSuffixes[3]
);
check(
  "controlMinimalGrid identities hold in the bundled evidence",
  mgEv.minPoints === 2 &&
    mgEv.onePoleFinite === true &&
    mgEv.bandLimitFinite === true &&
    mgEv.asymFinite === true &&
    mgEv.slewHugeFinite === true &&
    mgEv.slewHugePassThrough === true &&
    mgEv.slewTinyFinite === true &&
    mgEv.envelopeKept === true &&
    mgEv.generatorSuffixes[0] === "lfo + onePole:lowpass@4Hz" &&
    mgEv.generatorSuffixes[1] === "lfo + bandLimit:0.0001..63.999Hz" &&
    mgEv.generatorSuffixes[2] === "lfo + asymSmooth:63.999/0.0001Hz" &&
    mgEv.generatorSuffixes[3] === "lfo + slewLimit:1000000000/s"
);

// batch 50: biquadControl joins the minimal-grid family coverage
const mgBq = biquadControl(mgSig, { kind: "lowpass2", cutoffHz: 4, q: Math.SQRT1_2, sampleRateHz: 128 });
check(
  "controlMinimalGrid biquad leg replays from the shipped modules",
  mgBq.control.length === 2 &&
    mgFinite(mgBq) === mgEv.biquadFinite &&
    mgBq.generator === mgEv.biquadGenerator &&
    (!Object.isFrozen(mgBq.control[0])) === mgEv.biquadPointNotFrozen &&
    mgBq.control.every((p, i) => p.envelope === mgSig.control[i].envelope)
);
check(
  "controlMinimalGrid biquad identities hold in the bundled evidence",
  mgEv.biquadFinite === true &&
    mgEv.biquadGenerator === "lfo + biquad:lowpass2@4Hz Q0.7071067811865476" &&
    mgEv.biquadPointNotFrozen === true
);

console.log(ok ? "verification: PASS" : "verification: FAIL");
process.exitCode = ok ? 0 : 1;
