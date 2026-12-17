// SIMON-MATH-005 measurements. Run: node research/mathematics/round5/bench.mjs
import * as FIT from "./fit2.mjs";
import * as W2 from "./world2.mjs";
import * as CH from "./challenges.mjs";
import * as PW from "../round4/phaseworld.mjs";
import * as INV from "../round4/inverse.mjs";
import * as F from "../round3/field.mjs";

const ellipseTruth = [0.2, -0.1, 1.1, 0.6, 0.5];
const eTargets = Array.from({ length: 24 }, (_, i) => FIT.ellipsePoint(ellipseTruth, (i / 24) * Math.PI * 2));
const compositeTreeOf = (p, k) => F.smin(F.sub(F.len(F.vec(F.sub(F.X(0), F.C(p[0])), F.sub(F.X(1), F.C(p[1])))), F.C(p[2])), F.sub(F.len(F.vec(F.sub(F.X(0), F.C(p[3])), F.sub(F.X(1), F.C(p[4])))), F.C(p[5])), k);
const cTruth = [-0.6, -0.3, 0.55, 0.65, 0.4, 0.5];
const cTargets = INV.projectToLevelSet(compositeTreeOf(cTruth, 0.2), Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * Math.PI * 2; return [Math.cos(a) * 1.1, Math.sin(a) * 1.1]; }), { iterations: 40 }).points;

for (const [label, field, pd, targets, init, opts] of [
  ["ellipse LM dual", FIT.ellipseField(), 5, eTargets, [0, 0, 0.8, 0.8, 0], {}],
  ["ellipse GN (lambda=0)", FIT.ellipseField(), 5, eTargets, [0, 0, 0.8, 0.8, 0], { lambda0: 0 }],
  ["composite LM dual", FIT.compositeField(0.2), 6, cTargets, [0, 0, 0.4, 0, 0, 0.4], {}],
  ["composite GN (lambda=0)", FIT.compositeField(0.2), 6, cTargets, [0, 0, 0.4, 0, 0, 0.4], { lambda0: 0 }],
  ["composite LM FD-jac", FIT.compositeField(0.2), 6, cTargets, [0, 0, 0.4, 0, 0, 0.4], { jacobian: "fd" }],
]) {
  const t0 = performance.now(); const r = FIT.fitField(field, 2, pd, targets, init, opts);
  console.log(`${label.padEnd(24)} status=${r.status} rms=${r.rms.toExponential(2)} iters=${r.iterations} cond=${r.condition.toExponential(1)} dualPasses=${r.dualPasses} treeEvals=${r.treeEvals} ${(performance.now() - t0).toFixed(0)}ms`);
}
const arc = Array.from({ length: 16 }, (_, i) => FIT.ellipsePoint(ellipseTruth, (i / 16) * Math.PI * 0.35));
const arcFit = FIT.fitField(FIT.ellipseField(), 2, 5, arc, [0, 0, 0.8, 0.8, 0]);
console.log(`ellipse arc-only (degenerate): status=${arcFit.status} cond=${arcFit.condition.toExponential(2)} rms=${arcFit.rms.toExponential(2)} params=[${arcFit.params.map((v) => v.toFixed(3))}] vs truth [${ellipseTruth}]`);

console.log("\nclaim challenges:");
const drift = CH.heatMassDrift({});
console.log(`DEC heat mass drift after 2000 steps: vertex-form ${drift.vertexForm.toExponential(2)} | edge-flux form ${drift.edgeForm.toExponential(2)} | solution maxDiff ${drift.maxDiff.toExponential(2)}`);
for (const e of CH.phaseIntegrationError({})) console.log(`Euler phase err dt=${e.dt}: ${e.err.toExponential(2)}`);

console.log("\nworld2 regimes (400 ticks):");
for (const K of [0, 2.2, 10]) {
  const t0 = performance.now();
  const run = W2.runWorld2(Array.from({ length: 400 }, () => ({ move: [1, 0.35] })), { K });
  const ms = performance.now() - t0;
  const byRegime = {}; for (const e of run.state.events) byRegime[e.regime] = (byRegime[e.regime] ?? 0) + 1;
  console.log(`K=${K}: final R=${run.last.R.toFixed(3)} events=${run.state.events.length} byRegime=${JSON.stringify(byRegime)} hash=${W2.exactStateHash(run.state)} ${(ms / 400).toFixed(3)} ms/tick`);
}

console.log("\nworld2 path dependence (700 ticks, switch to K=10 at different ticks):");
for (const switchAt of [60, 200, 400]) {
  const log = Array.from({ length: 700 }, (_, i) => (i === switchAt ? { K: 10 } : { move: [1, 0.35] }));
  const run = W2.runWorld2(log, { K: 2.2 });
  console.log(`switch at ${switchAt}: final R=${run.last.R.toFixed(3)} regime=${run.last.regime} events=${run.state.events.length}`);
}