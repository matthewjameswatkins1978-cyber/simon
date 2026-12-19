// SIMON-BABY-MATHS-001: explain()/AnalysisReport rigour layer.
// Turns numeric results from the baby maths modules into frozen, narrative,
// JSON-serialisable AnalysisReports: headline finding, ordered statements,
// method provenance, precision classification and honest caveats. Results are
// never re-computed or improved here - explanation is interpretation of data
// that already exists, and the precision class reflects how each value was
// produced (rounding-level / approximate / estimated / none).
//
// Vocabulary (deliberately consistent with fit.ts toleranceClass):
// - "rounding-level": correct to floating-point rounding of the stated method
//   (compensated sums, exact IEEE-754 single ops, integer-countable facts).
// - "approximate": iterative or transcendental pipelines whose error grows
//   with input scale (damped fits, FFT butterflies, closed-form stepping).
// - "estimated": claims about the real world inferred from samples (none of
//   the explainers invent these - reserved so the layer can express them).
// - "none": nothing numeric was established (refusals, degenerate results).
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation. Outputs are frozen plain data.

import { DataBoundaryError } from "../../core/data.js";
import { evalFieldTree, type FieldNode } from "./field.js";
import type { FieldFitResult } from "./fit.js";
import type { OscTrajectory } from "./motion.js";
import type { Summary } from "./stats.js";
import { complexAbs, type Complex } from "./complex.js";

export type AnalysisPrecision = "rounding-level" | "approximate" | "estimated" | "none";

/** Machine-honest narrative report about a numeric result. */
export interface AnalysisReport {
  readonly kind: "baby.maths.analysis";
  readonly subject: string;
  readonly precision: AnalysisPrecision;
  readonly headline: string;
  readonly statements: readonly string[];
  readonly methods: readonly string[];
  readonly caveats: readonly string[];
}

const fail = (code: string, message: string): never => {
  throw new DataBoundaryError(code, message);
};

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Readable number rounding for narrative text (never used for computation). */
const fmt = (v: number): string => {
  if (!Number.isFinite(v)) fail("NON_FINITE", "narrative formatting saw a non-finite value");
  const z = v === 0 ? 0 : v;
  if (Math.abs(z) >= 1e-4 && Math.abs(z) < 1e9) return Number(z.toPrecision(6)).toString();
  return z.toExponential(3);
};

const report = (
  subject: string,
  precision: AnalysisPrecision,
  headline: string,
  statements: readonly string[],
  methods: readonly string[],
  caveats: readonly string[]
): AnalysisReport =>
  Object.freeze({
    kind: "baby.maths.analysis",
    subject,
    precision,
    headline,
    statements: Object.freeze([...statements]),
    methods: Object.freeze([...methods]),
    caveats: Object.freeze([...caveats]),
  });

/**
 * Explain a gradient over a scalar field. Reads the field value at the point
 * (one re-evaluation - counted as part of explaining, not fitting), reports
 * the gradient vector, its magnitude, steepest direction and stationarity.
 */
export function explainGradient(
  node: FieldNode,
  point: readonly number[],
  gradient: readonly number[],
  inputDim: number
): AnalysisReport {
  if (!Array.isArray(point) || !Array.isArray(gradient) || point.length !== gradient.length) {
    fail("BAD_INPUT", "explainGradient needs matching point and gradient arrays");
  }
  if (point.length !== inputDim) fail("BAD_DIM", `point length ${point.length} != inputDim ${inputDim}`);
  for (const g of gradient) if (!isFin(g)) fail("NON_FINITE", "gradient has a non-finite component");
  const raw = evalFieldTree(node, point, inputDim);
  const value = typeof raw === "number" ? raw : fail("SORT", "explainGradient is for scalar fields");
  const mag = Math.hypot(...gradient);
  if (!Number.isFinite(mag)) fail("NON_FINITE", "gradient magnitude is non-finite");

  const methods = ["field gradient: one dual-number pass per input coordinate (src/baby/maths/field.ts)"];
  const caveats: string[] = [];
  if (mag === 0) {
    caveats.push("gradient is exactly zero at this point: direction is degenerate (stationary or flat)");
  }
  caveats.push("transcendental op partials (sin/cos/exp/sqrt) inherit the rounding of Math builtin calls");

  let steepest = 0;
  for (let i = 1; i < gradient.length; i++) if (Math.abs(gradient[i]!) > Math.abs(gradient[steepest]!)) steepest = i;

  const comps = gradient.map((g, i) => `d/dx${i} = ${fmt(g)}`);
  const statements = [
    `field value at (${point.map(fmt).join(", ")}) is ${fmt(value)}`,
    `gradient (${gradient.map(fmt).join(", ")}) has magnitude ${fmt(mag)}`,
    mag === 0
      ? "no ascent direction exists: the point is stationary for this field"
      : `steepest ascent is along x${steepest} (component ${fmt(gradient[steepest]!)})`,
    ...comps,
  ];
  const headline =
    mag === 0
      ? `stationary point: the field is flat here (gradient magnitude 0)`
      : `the field climbs fastest along x${steepest} with gradient magnitude ${fmt(mag)}`;
  return report("field gradient", "approximate", headline, statements, methods, caveats);
}

/**
 * Explain a descriptive Summary: centre, spread, quartiles and the honest
 * 1.5*IQR outlier census (a description of the given data, never a
 * distributional claim).
 */
export function explainSummary(s: Summary): AnalysisReport {
  const rec = s as unknown as Record<string, unknown>;
  for (const k of ["count", "min", "max", "mean", "median", "variance", "stdDev", "q1", "q3"] as const) {
    if (!isFin(rec[k])) fail("BAD_INPUT", `summary field '${k}' is missing or non-finite`);
  }
  const iqr = (s.q3 - s.q1) as number;
  const loFence = s.q1 - 1.5 * iqr;
  const hiFence = s.q3 + 1.5 * iqr;
  const statements = [
    `${s.count} values, range [${fmt(s.min)}, ${fmt(s.max)}]`,
    `centre: mean ${fmt(s.mean)}, median ${fmt(s.median)}`,
    `spread: stdDev ${fmt(s.stdDev)} (variance ${fmt(s.variance)}), IQR ${fmt(iqr)} (Q1 ${fmt(s.q1)} .. Q3 ${fmt(s.q3)})`,
    `values outside the 1.5*IQR fences [${fmt(loFence)}, ${fmt(hiFence)}] would be listed as outliers`,
  ];
  const caveats: string[] = [
    "mean uses the compensated (Neumaier) std.math cell: exact at floating-point rounding of the sample",
    "quartiles use linear interpolation j = p*(n-1); other conventions give different Q1/Q3",
    "all statements describe this dataset only - they are not distributional estimates",
  ];
  const headline = `centre at ${fmt(s.median)} (median), spread ${fmt(s.stdDev)}`;
  return report(
    "descriptive summary",
    "rounding-level",
    headline,
    statements,
    ["summarize: math.sum_compensated (std.math, Neumaier) + two-pass deviations (src/baby/maths/stats.ts)"],
    caveats
  );
}

const FIT_STATUS_TEXT: Record<FieldFitResult["status"], string> = {
  CONVERGED: "the damped fit converged: the reported parameters reproduce the targets within the stated tolerance",
  MAX_ITER: "the fit stopped honestly: the iteration cap was reached before the tolerance class improved",
  DEGENERATE: "the fit is degenerate: the parameters do not determine the targets usefully",
  BUDGET_EXCEEDED: "the fit was refused mid-flight: the evaluation budget was exhausted",
  SINGULAR: "the linear subproblem was refused: the normal matrix was singular to working precision",
  INVALID: "the fit was refused before any work: the spec was invalid",
};

const FIT_STATUS_PRECISION: Record<FieldFitResult["status"], AnalysisPrecision> = {
  CONVERGED: "rounding-level",
  MAX_ITER: "approximate",
  DEGENERATE: "none",
  BUDGET_EXCEEDED: "none",
  SINGULAR: "none",
  INVALID: "none",
};

/**
 * Explain a field-fit/1 result: convergence status, cost accounting against
 * the pre-computed static bound, conditioning, tolerance class and replay
 * fingerprint.
 */
export function explainFit(r: FieldFitResult): AnalysisReport {
  if (r.contract !== "field-fit/1") fail("BAD_INPUT", `explainFit expects a field-fit/1 result, got '${String(r.contract)}'`);
  const statements: string[] = [
    `status ${r.status}${r.code ? ` (${r.code})` : ""}: ${FIT_STATUS_TEXT[r.status]}`,
  ];
  if (r.detail) statements.push(`detail: ${r.detail}`);
  const caveats: string[] = [];
  if (r.rms !== null) statements.push(`residual rms ${fmt(r.rms)}, tolerance class ${r.toleranceClass}`);
  if (r.params !== null) statements.push(`parameters (${r.params.map(fmt).join(", ")}) after ${r.iterations} iteration(s)`);
  statements.push(
    `cost: ${r.dualPasses} dual pass(es) and ${r.treeEvals} tree eval(s) measured against the static bound ` +
      `${r.costBound ? `${r.costBound.dualPassesUpper} dual-pass ceiling` : "(no bound reported)"}`
  );
  if (r.condition !== null) {
    statements.push(`normal-matrix condition number ${fmt(r.condition)} (>= 1e6 means the data barely constrain the fit)`);
  } else {
    statements.push("normal-matrix condition number is infinite: the fit directions are completely undetermined");
  }
  if (r.toleranceClass !== "none") {
    statements.push(
      r.toleranceClass === "rounding-level"
        ? "the residual sits at floating-point rounding: the parameters are as accurate as the data allows"
        : "the residual is statistical, not exact: the parameters are a plausible estimate, not a reproduction"
    );
  }
  if (r.status !== "CONVERGED") caveats.push("treat the parameters as partial information: this result did not converge cleanly");
  if (r.rmsHistory !== null && r.rmsHistory.length > 1) {
    const first = r.rmsHistory[0]!;
    const last = r.rmsHistory[r.rmsHistory.length - 1]!;
    if (last <= first) caveats.push(`rms improved monotonically overall (${fmt(first)} -> ${fmt(last)})`);
  }
  caveats.push("replay: the same canonical fixture fingerprint reproduces this result bitwise (deterministic fit)");
  const headline =
    r.status === "CONVERGED"
      ? `damped fit converged in ${r.iterations} iteration(s) with rms ${r.rms !== null ? fmt(r.rms) : "n/a"}`
      : `damped fit did not converge: status ${r.status}`;
  return report(
    "field fit (field-fit/1)",
    FIT_STATUS_PRECISION[r.status],
    headline,
    statements,
    ["fitField: damped LM with Gauss-Jordan solve and Jacobi conditioning (src/baby/maths/fit.ts)"],
    caveats
  );
}

/**
 * Explain a complex FFT spectrum: bin-by-bin magnitudes summarised as dominant
 * frequency, DC level, Nyquist entry and the energy fraction held by the top
 * bin. Optionally exclude the DC bin from dominance (a constant offset is not
 * a "frequency").
 */
export function explainSpectrum(spectrum: readonly Complex[], subject = "FFT spectrum"): AnalysisReport {
  if (!Array.isArray(spectrum) || spectrum.length < 1) fail("BAD_INPUT", "explainSpectrum needs a non-empty spectrum");
  const n = spectrum.length;
  const mags: number[] = [];
  for (let k = 0; k < n; k++) mags.push(complexAbs(spectrum[k]!));
  let energy = 0;
  for (const m of mags) energy += m * m;
  if (!Number.isFinite(energy) || energy <= 0) fail("NON_FINITE", "spectrum energy is zero or non-finite");

  // dominant non-DC bin: argmax over 1..N-1 (ties keep the first, so a real
  // sinusoid names its lower-index bin; the mirror N-m carries the same energy)
  let domNonDc = n > 1 ? 1 : 0;
  for (let k = 1; k < n; k++) if (mags[k]! > mags[domNonDc]!) domNonDc = k;
  const domFrac = (mags[domNonDc]! * mags[domNonDc]!) / energy;
  const mirror = n - domNonDc;
  const dc = mags[0]!;

  const statements = [
    `${n} bins over a power-of-two window; total spectral energy ${fmt(energy)} (Parseval: (1/N)*sum|X|^2 equals the time-domain sum |x|^2)`,
    `DC bin holds ${fmt(dc)}${Math.abs(dc) > 1e-9 * Math.max(1, energy) ? " (a constant offset is present)" : " (essentially none)"}`,
    `dominant non-DC bin is ${domNonDc} with magnitude ${fmt(mags[domNonDc]!)} holding ${fmt(domFrac)} of total spectral energy`,
    mirror !== domNonDc
      ? `for a real signal the mirror bin ${mirror} holds the same magnitude`
      : "a real signal of this window length has no separate mirror bin",
  ];
  if (n > 1) {
    const nyq = mags[n - 1]!;
    statements.push(`Nyquist-adjacent bin ${n - 1} magnitude ${fmt(nyq)}`);
  }
  const caveats = [
    "the FFT is exact only in exact arithmetic: radix-2 butterflies accumulate rounding that grows slowly (O(log N) ulps) with window size",
    "a real single-bin sinusoid spreads peak energy across bin m and its mirror N-m; spectral leakage appears for non-integer-bin frequencies",
  ];
  const headline = `dominant non-DC energy sits in bin ${domNonDc} (${fmt(domFrac)} of spectral energy)`;
  return report(subject, "approximate", headline, statements, ["fft: iterative radix-2 Cooley-Tukey (src/baby/maths/signal.ts)"], caveats);
}

/**
 * Explain an oscillator trajectory: energy envelope decay and the measured
 * radius drift against the closed-form envelope r0*exp(-gamma*t).
 */
export function explainTrajectory(t: OscTrajectory): AnalysisReport {
  const rec = t as unknown as Record<string, unknown>;
  for (const k of ["omega0", "gamma", "dt", "steps", "radiusDrift", "envelopeFinal"] as const) {
    if (!isFin(rec[k])) fail("BAD_INPUT", `trajectory field '${k}' is missing or non-finite`);
  }
  const horizon = (t.steps * t.dt) as number;
  const statements = [
    `${t.steps + 1} samples at dt ${fmt(t.dt)} (horizon ${fmt(horizon)}), natural frequency omega0 ${fmt(t.omega0)}`,
    t.gamma === 0
      ? `undamped: the radius should stay at the initial value ${fmt(t.envelopeFinal)}`
      : `damping gamma ${fmt(t.gamma)}: the envelope decays to ${fmt(t.envelopeFinal)} (factor exp(-gamma*t))`,
    `measured final radius drift from the envelope: ${fmt(t.radiusDrift)}`,
  ];
  const driftTol = 1e-9 * Math.max(1, Math.abs(t.envelopeFinal));
  if (t.radiusDrift <= driftTol) statements.push("the drift is at floating-point rounding: the radius tracked the envelope exactly to working precision");
  else if (t.radiusDrift <= 1e-3 * Math.max(1, Math.abs(t.envelopeFinal))) statements.push("the drift is small but above rounding: expect accumulated per-step trigonometric error");
  else statements.push("the drift is substantial: parameters may be too stiff for this step size");
  const caveats: string[] = [
    "closed-form stepping renormalises only when so configured; long horizons accumulate error linearly, not exponentially, thanks to the rotation cell",
  ];
  const headline = `${t.steps} step(s) of ${t.gamma === 0 ? "pure rotation" : "damped oscillation"}, final radius drift ${fmt(t.radiusDrift)}`;
  return report(
    "oscillator trajectory",
    "approximate",
    headline,
    statements,
    ["runOscillator: closed-form rotation cell (std.math.osc_bake/osc_step, src/baby/maths/motion.ts)"],
    caveats
  );
}
