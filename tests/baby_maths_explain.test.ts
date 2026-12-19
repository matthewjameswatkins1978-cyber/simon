// SIMON-BABY-MATHS-001 tests: explain()/AnalysisReport rigour layer.
// Oracles: known gradient values, IQR fences, a converged fit, a refused fit,
// an analytic single-bin spectrum, and a drift-free rotation trajectory. The
// assertions check the STRUCTURE (kind/precision/subject) and the informational
// content fragments - never phrasing that is free to evolve.
import test from "node:test";
import assert from "node:assert/strict";

import {
  explainGradient,
  explainSummary,
  explainFit,
  explainSpectrum,
  explainTrajectory,
  type AnalysisReport,
} from "../src/baby/maths/explain.js";
import { fieldGradient, validateField, type FieldNode } from "../src/baby/maths/field.js";
import { fitField, type FieldFitSpec } from "../src/baby/maths/fit.js";
import { runOscillator } from "../src/baby/maths/motion.js";
import { summarize } from "../src/baby/maths/stats.js";
import { fftReal } from "../src/baby/maths/signal.js";
import { makeComplex } from "../src/baby/maths/complex.js";
import { DataBoundaryError } from "../src/core/data.js";

const throwsCode = (code: string) => (e: unknown): boolean => e instanceof DataBoundaryError && e.code === code;

const isReport = (r: AnalysisReport, precision: AnalysisReport["precision"], subject: string): void => {
  assert.equal(r.kind, "baby.maths.analysis");
  assert.equal(r.precision, precision);
  assert.equal(r.subject, subject);
  assert.ok(typeof r.headline === "string" && r.headline.length > 5, "headline exists");
  assert.ok(r.statements.length > 0, "statements exist");
  assert.ok(r.methods.length > 0, "methods exist");
  assert.ok(r.caveats.length > 0, "caveats exist");
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.statements), "frozen report");
  assert.deepEqual(JSON.parse(JSON.stringify(r)), r, "JSON round trip");
};

test("E1: explainGradient narrates a known two-input gradient", () => {
  // f(x, y) = x^2 + sin(y): grad at (2, 1) = (4, cos(1) ~ 0.540302)
  const node: FieldNode = { op: "add", args: [{ op: "mul", args: [{ op: "coord", args: [0] }, { op: "coord", args: [0] }] }, { op: "sin", args: [{ op: "coord", args: [1] }] }] };
  validateField(node, 2);
  const pt = [2, 1];
  const grad = fieldGradient(node, pt, 2);
  const r = explainGradient(node, pt, grad, 2);
  isReport(r, "approximate", "field gradient");
  assert.ok(r.statements.some((s) => s.includes("4") && s.includes("gradient")), "report the x component 4");
  assert.ok(r.statements.some((s) => s.includes("0.540302")), "report cos(1) component");
  assert.ok(r.headline.includes("x0"), "steepest direction is x0");
  assert.ok(r.caveats.some((s) => s.includes("transcendental")), "transcendental caveat present");
  // stationary point: constant field -> zero gradient caveat
  const cNode: FieldNode = { op: "const", args: [3] };
  validateField(cNode, 2);
  const rz = explainGradient(cNode, [0, 0], fieldGradient(cNode, [0, 0], 2), 2);
  assert.ok(rz.caveats.some((s) => s.includes("stationary")), "stationary caveat");
  assert.ok(rz.headline.includes("stationary") || rz.headline.includes("flat"), "stationary headline");
});

test("E2: explainSummary reports centre, spread and fences", () => {
  const r = explainSummary(summarize(Array.from({ length: 100 }, (_, i) => i + 1)));
  isReport(r, "rounding-level", "descriptive summary");
  assert.ok(r.statements.some((s) => s.includes("100 values")), "count stated");
  assert.ok(r.statements.some((s) => s.includes("IQR")), "IQR stated");
  assert.ok(r.caveats.some((s) => s.includes("Neumaier") || s.includes("compensated")), "compensation noted");
  assert.ok(r.caveats.some((s) => s.includes("not distributional estimates")), "scope caveat stated");
  // mean 50.5 and median 50.5 both appear
  assert.ok(r.headline.includes("50.5"), `median in headline: ${r.headline}`);
});

test("E3: explainFit on a converged one-parameter fit", () => {
  // fit f(x) - a over targets from a = 3: x - a = 0
  const spec: FieldFitSpec = {
    field: { op: "sub", args: [{ op: "coord", args: [0] }, { op: "coord", args: [1] }] },
    pointDim: 1,
    paramDim: 1,
    init: [0],
    targets: [[3], [3], [3]], // residual x - a at x = 3 three times -> a = 3
  };
  const res = fitField(spec);
  assert.equal(res.status, "CONVERGED");
  const r = explainFit(res);
  isReport(r, "rounding-level", "field fit (field-fit/1)");
  assert.ok(r.statements.some((s) => s.includes("CONVERGED") && s.includes("converged")), "status text");
  assert.ok(r.statements.some((s) => s.includes("dual pass")), "cost accounting stated");
  assert.ok(r.statements.some((s) => s.includes("condition")), "conditioning stated");
  assert.ok(r.caveats.some((s) => s.includes("fingerprint") || s.includes("replay")), "replay note");
});

test("E4: explainFit keeps honest precision classes for non-convergent results", () => {
  // F6-style unobservable second parameter -> SINGULAR refusal dynamics
  const spec: FieldFitSpec = {
    field: { op: "sub", args: [{ op: "coord", args: [0] }, { op: "coord", args: [1] }] },
    pointDim: 1,
    paramDim: 2,
    init: [0, 0],
    targets: [[3], [3], [3]], // p1 is unobservable: the honest SINGULAR refusal dynamics of F6
  };
  const res = fitField(spec);
  const r = explainFit(res);
  assert.ok(res.status !== "CONVERGED", "this fixture genuinely does not converge");
  assert.equal(r.precision, "none");
  assert.ok(r.headline.includes("did not converge"), `headline honest: ${r.headline}`);
  assert.ok(r.statements.some((s) => s.includes("condition number is infinite") || s.includes("condition")), "conditioning stated");
  assert.ok(r.caveats.some((s) => s.includes("partial information")), "non-convergence caveat");
});

test("E5: explainSpectrum finds the dominant bin and Parseval accounting", () => {
  const n = 64;
  const bin = 5;
  const xs = Array.from({ length: n }, (_, k) => Math.cos((2 * Math.PI * bin * k) / n));
  const X = fftReal(xs);
  const r = explainSpectrum(X);
  isReport(r, "approximate", "FFT spectrum");
  assert.ok(r.statements.some((s) => s.includes("dominant non-DC bin is 5")), `dominant bin: ${JSON.stringify(r.statements)}`);
  assert.ok(r.statements.some((s) => s.includes("mirror bin 59")), "mirror bin named");
  // cos energy splits exactly across bin 5 and mirror 59: each holds half
  assert.ok(r.statements.some((s) => s.includes("holding 0.5 of total")), `dominant fraction stated: ${JSON.stringify(r.statements)}`);
  assert.ok(r.statements.some((s) => s.includes("Parseval")), "Parseval context");
  assert.ok(r.caveats.some((s) => s.includes("leakage")), "leakage caveat");
});

test("E6: explainTrajectory reports drift against the envelope", () => {
  const traj = runOscillator({ omega0: 2, gamma: 0.5, dt: 0.01, x0: 1, v0: 0 }, 200);
  const r = explainTrajectory(traj);
  isReport(r, "approximate", "oscillator trajectory");
  assert.ok(r.statements.some((s) => s.includes("gamma 0.5")), "damping stated");
  assert.ok(r.statements.some((s) => s.includes("envelope decays")), "envelope decay stated");
  assert.ok(r.statements.some((s) => s.includes("radius drift")), "drift stated");
  assert.ok(r.statements.some((s) => s.includes("floating-point rounding") || s.includes("small but above rounding") || s.includes("substantial")), "drift classified");
  // undamped special case
  const pure = runOscillator({ omega0: 3, gamma: 0, dt: 0.005, x0: 0.5, v0: 0 }, 100);
  const rp = explainTrajectory(pure);
  assert.ok(rp.statements.some((s) => s.includes("undamped") || s.includes("pure rotation")), "undamped wording");
});

test("E7: explainers refuse malformed inputs, never guess", () => {
  assert.throws(() => explainSummary({} as never), throwsCode("BAD_INPUT"));
  assert.throws(() => explainSpectrum([]), throwsCode("BAD_INPUT"));
  assert.throws(() => explainSpectrum([makeComplex(Number.NaN, 0)]), throwsCode("NON_FINITE"));
  assert.throws(
    () => explainGradient({ op: "const", args: [1] }, [1, 2], [1], 2), // point/grad length mismatch
    throwsCode("BAD_INPUT")
  );
  assert.throws(
    () => explainGradient({ op: "const", args: [1] }, [1, 2], [3, 4], 3), // point length != inputDim
    throwsCode("BAD_DIM")
  );
  assert.throws(
    () => explainGradient({ op: "const", args: [1] }, [1, 2], [1, Number.NaN], 2),
    throwsCode("NON_FINITE")
  );
  assert.throws(
    () => explainFit({ contract: "field-fit/0" } as never),
    throwsCode("BAD_INPUT")
  );
});
