// Conformance fixtures for the field-fit contract. Each fixture is fully deterministic
// (analytic target generation, fixed seeds) and carries its EXPECTED contract behaviour:
// status, an rms ceiling, a tolerance class, and where parameters are identifiable a
// parameter tolerance. A production implementation claiming `field-fit/1` must
// reproduce these statuses and stay inside these ceilings — that is the qualification.
// Field descriptors are serialised Round-3 trees (the wire format), generated here
// from the Round-5 family builders so fixtures and families cannot drift apart.
import * as FIT5 from "../round5/fit2.mjs";
import * as F from "../round3/field.mjs";
import * as PW from "../round4/phaseworld.mjs";
import { canonical, fingerprint } from "./contract.mjs";

const ellipseTruth = [0.2, -0.1, 1.1, 0.6, 0.5];
const compositeTruth = [-0.6, -0.3, 0.55, 0.65, 0.4, 0.5];
const ring = (n, r = 1.1) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r]; });

function compositeTargets() {
  // Project the seed ring onto the true composite contour using the ORACLE SDF and
  // plain gradient descent on the oracle (independent of field trees and of the SUT).
  const oracle = (x, y) => { // inlined direct formula, gradient by central differences on the oracle itself
    const d1 = Math.hypot(x + 0.6, y + 0.3) - 0.55, d2 = Math.hypot(x - 0.65, y - 0.4) - 0.5;
    const h = Math.min(Math.max(0.5 + 0.5 * (d2 - d1) / 0.2, 0), 1);
    return d2 * (1 - h) + d1 * h - 0.2 * h * (1 - h);
  };
  return ring(28).map(([x, y]) => {
    let px = x, py = y;
    for (let i = 0; i < 200; i++) {
      const f = oracle(px, py), e = 1e-5;
      const gx = (oracle(px + e, py) - oracle(px - e, py)) / (2 * e), gy = (oracle(px, py + e) - oracle(px, py - e)) / (2 * e);
      const g2 = gx * gx + gy * gy; if (g2 < 1e-14) break;
      px -= (f / g2) * gx; py -= (f / g2) * gy;
      if (Math.abs(f) < 1e-13) break;
    }
    return [px, py];
  });
}

const noisyEllipse = () => {
  const rnd = PW.splitmix(3);
  return Array.from({ length: 32 }, (_, i) => FIT5.ellipsePoint(ellipseTruth, (i / 32) * Math.PI * 2).map((v) => v + (rnd() - 0.5) * 0.01));
};

// Warped circle: params [amp, cx, cy, r]; zero set of |(x + amp*sin(2y), y) - (cx,cy)| - r.
// Built from scalar ops, NOT the warp node: parameter coordinates cannot cross a warp
// boundary (the inner field sees only the warped point) — see FINDINGS.
export const warpedField = () => F.sub(F.len(F.vec(F.sub(F.add(F.X(0), F.mul(F.X(2), F.sin(F.mul(F.C(2), F.X(1))))), F.X(3)), F.sub(F.X(1), F.X(4)))), F.X(5));
const warpedTruth = [0.3, 0.1, -0.1, 0.7];
function warpedTargets() {
  const phi = (x, y) => Math.hypot(x + warpedTruth[0] * Math.sin(2 * y) - warpedTruth[1], y - warpedTruth[2]) - warpedTruth[3];
  return ring(24).map(([x, y]) => {
    let px = x, py = y;
    for (let i = 0; i < 200; i++) {
      const f = phi(px, py), e = 1e-5;
      const gx = (phi(px + e, py) - phi(px - e, py)) / (2 * e), gy = (phi(px, py + e) - phi(px, py - e)) / (2 * e);
      const g2 = gx * gx + gy * gy; if (g2 < 1e-14) break;
      px -= (f / g2) * gx; py -= (f / g2) * gy;
      if (Math.abs(f) < 1e-13) break;
    }
    return [px, py];
  });
}
export const FIXTURES = [
  { id: "ellipse-full", family: "ellipse", field: FIT5.ellipseField(), pointDim: 2, paramDim: 5,
    targets: Array.from({ length: 24 }, (_, i) => FIT5.ellipsePoint(ellipseTruth, (i / 24) * Math.PI * 2)),
    init: [0, 0, 0.8, 0.8, 0], expect: { status: "CONVERGED", rmsMax: 1e-9, toleranceClass: "rounding-level", paramTol: 1e-5, truth: ellipseTruth } },
  { id: "composite-two-circle", family: "composite", field: FIT5.compositeField(0.2), pointDim: 2, paramDim: 6,
    targets: compositeTargets(), init: [0, 0, 0.4, 0, 0, 0.4],
    expect: { status: "CONVERGED", rmsMax: 1e-7, toleranceClass: "rounding-level", paramTol: 1e-4, truth: compositeTruth } },
  { id: "warped-circle", family: "warped", field: warpedField(), pointDim: 2, paramDim: 4,
    targets: warpedTargets(), init: [0, 0, 0, 0.5],
    expect: { status: "CONVERGED", rmsMax: 1e-7, toleranceClass: "rounding-level", paramTol: 1e-4, truth: warpedTruth } },
  { id: "ellipse-arc-degenerate", family: "ellipse", field: FIT5.ellipseField(), pointDim: 2, paramDim: 5,
    targets: Array.from({ length: 16 }, (_, i) => FIT5.ellipsePoint(ellipseTruth, (i / 16) * Math.PI * 0.35)),
    init: [0, 0, 0.8, 0.8, 0], expect: { statusIn: ["DEGENERATE", "MAX_ITER"], conditionMin: 1e6 } },
  { id: "ellipse-noisy", family: "ellipse", field: FIT5.ellipseField(), pointDim: 2, paramDim: 5,
    targets: noisyEllipse(), init: [0, 0, 0.8, 0.8, 0],
    expect: { status: "CONVERGED", rmsMax: 0.02, toleranceClass: "approximate", paramTol: 0.05, truth: ellipseTruth } },
  { id: "ellipse-budget-exceeded", family: "ellipse", field: FIT5.ellipseField(), pointDim: 2, paramDim: 5,
    targets: Array.from({ length: 24 }, (_, i) => FIT5.ellipsePoint(ellipseTruth, (i / 24) * Math.PI * 2)),
    init: [0, 0, 0.8, 0.8, 0], budget: { maxIterations: 60, maxDualPasses: 100 },
    expect: { status: "BUDGET_EXCEEDED" } },
  { id: "invalid-nonfinite-target", family: "ellipse", field: FIT5.ellipseField(), pointDim: 2, paramDim: 5,
    targets: [[0, 0], [1, NaN]], init: [0, 0, 0.8, 0.8, 0], expect: { status: "INVALID" } },
  { id: "invalid-field-coord", family: "ellipse", field: ["coord", 9], pointDim: 2, paramDim: 5,
    targets: [[0, 0]], init: [0, 0, 0.8, 0.8, 0], expect: { status: "INVALID" } },
];

/** Fixture file fingerprint: any drift in fixtures changes this. Evidence, not proof. */
export const fixturesFingerprint = () => fingerprint(FIXTURES.map((f) => ({ id: f.id, field: f.field, targets: f.targets, init: f.init, expect: f.expect })));
export { canonical };
