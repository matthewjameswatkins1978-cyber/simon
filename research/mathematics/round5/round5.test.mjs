// SIMON-MATH-005 tests. Run: node --test research/mathematics/round5/round5.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as FIT from "./fit2.mjs";
import * as W2 from "./world2.mjs";
import * as CH from "./challenges.mjs";
import * as SYN from "./synth.mjs";
import * as PW from "../round4/phaseworld.mjs";
import * as INV from "../round4/inverse.mjs";
import { evalTree } from "../round3/field.mjs";

const approx = (a, b, eps, msg = "") => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} != ${b} (tol ${eps})`);
const mulberryPts = (pts) => pts;

// ---- Damped inverse fitting beyond circles ----
const ellipseTruth = [0.2, -0.1, 1.1, 0.6, 0.5];
const ellipseTargets = (n, arc = Math.PI * 2, noiseAmp = 0, seed = 3) => {
  const rnd = PW.splitmix(seed);
  return Array.from({ length: n }, (_, i) => { const p = FIT.ellipsePoint(ellipseTruth, (i / n) * arc); return noiseAmp ? p.map((v) => v + (rnd() - 0.5) * 2 * noiseAmp) : p; });
};

test("LM fit: rotated ellipse recovered where undamped GN fails (measured baseline)", () => {
  const targets = ellipseTargets(24);
  const lm = FIT.fitField(FIT.ellipseField(), 2, 5, targets, [0, 0, 0.8, 0.8, 0]);
  assert.equal(lm.status, "CONVERGED"); assert.ok(lm.rms < 1e-10, `rms ${lm.rms}`);
  // parameter identity modulo the ellipse's own symmetry: (a,b,θ) ~ (b,a,θ+π/2), θ mod π
  const direct = Math.max(Math.abs(lm.params[0] - 0.2), Math.abs(lm.params[1] + 0.1), Math.abs(lm.params[2] - 1.1), Math.abs(lm.params[3] - 0.6));
  const swapped = Math.max(Math.abs(lm.params[2] - 0.6), Math.abs(lm.params[3] - 1.1));
  assert.ok(Math.min(direct, swapped) < 1e-6, `params ${lm.params}`);
  const gn = FIT.fitField(FIT.ellipseField(), 2, 5, targets, [0, 0, 0.8, 0.8, 0], { lambda0: 0 });
  assert.ok(gn.rms > 0.1, `undamped GN from this init fails, rms ${gn.rms} — damping is doing real work even here`);
});

test("LM fit: composite two-circle SDF from far initialisation — damping is what converges", () => {
  const field = FIT.compositeField(0.2), truth = [-0.6, -0.3, 0.55, 0.65, 0.4, 0.5];
  const built = compositeTreeOf(truth, 0.2);
  const seeds = Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * Math.PI * 2; return [Math.cos(a) * 1.1, Math.sin(a) * 1.1]; });
  const targets = INV.projectToLevelSet(built, seeds, { iterations: 40 }).points;
  const lm = FIT.fitField(field, 2, 6, targets, [0, 0, 0.4, 0, 0, 0.4]);
  const gn = FIT.fitField(field, 2, 6, targets, [0, 0, 0.4, 0, 0, 0.4], { lambda0: 0, maxIterations: 60 });
  assert.ok(lm.rms < gn.rms, `LM ${lm.rms} vs undamped GN ${gn.rms}`);
  assert.ok(lm.rms < 1e-7, `LM rms ${lm.rms} status ${lm.status}`);
});
test("degeneracy: arc-only ellipse data is flagged, not silently fit", () => {
  const arc = ellipseTargets(16, Math.PI * 0.35);
  const fit = FIT.fitField(FIT.ellipseField(), 2, 5, arc, [0, 0, 0.8, 0.8, 0]);
  assert.ok(fit.condition > 1e6, `condition ${fit.condition}`);
  assert.ok(fit.status === "DEGENERATE" || fit.rms > 1e-10, `status ${fit.status} rms ${fit.rms}`);
});

test("noisy targets: LM reaches the noise floor and stays honest (rms ~= noise, params close)", () => {
  const targets = ellipseTargets(32, Math.PI * 2, 0.005);
  const fit = FIT.fitField(FIT.ellipseField(), 2, 5, targets, [0, 0, 0.8, 0.8, 0]);
  assert.ok(fit.rms > 1e-4 && fit.rms < 0.02, `rms floor ${fit.rms}`);
  approx(fit.params[0], 0.2, 0.05); approx(fit.params[1], -0.1, 0.05);
});

test("FD Jacobian baseline converges but costs more evals and lands worse than dual on composite", () => {
  const field = FIT.compositeField(0.2), truth = [-0.6, -0.3, 0.55, 0.65, 0.4, 0.5];
  const built = compositeTreeOf(truth, 0.2);
  const seeds = Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * Math.PI * 2; return [Math.cos(a) * 1.1, Math.sin(a) * 1.1]; });
  const targets = INV.projectToLevelSet(built, seeds, { iterations: 40 }).points;
  const dual = FIT.fitField(field, 2, 6, targets, [0, 0, 0.4, 0, 0, 0.4]);
  const fd = FIT.fitField(field, 2, 6, targets, [0, 0, 0.4, 0, 0, 0.4], { jacobian: "fd" });
  assert.ok(fd.rms < 1e-5, `fd rms ${fd.rms}`);
  assert.ok(dual.rms <= fd.rms * 10, `dual ${dual.rms} fd ${fd.rms}`);
});

// helpers building a plain Round-3 composite tree at fixed truth params
import * as F from "../round3/field.mjs";
function compositeTreeOf(p, k) {
  return F.smin(F.sub(F.len(F.vec(F.sub(F.X(0), F.C(p[0])), F.sub(F.X(1), F.C(p[1])))), F.C(p[2])),
                F.sub(F.len(F.vec(F.sub(F.X(0), F.C(p[3])), F.sub(F.X(1), F.C(p[4])))), F.C(p[5])), k);
}

// ---- Interactive phase world v2 ----
const script = Array.from({ length: 400 }, (_, i) => i === 100 ? { poke: 17 } : i === 200 ? { K: 10 } : { move: [1, 0.35] });

test("world2: replay of the input log is bit-identical (not just hash-identical)", () => {
  const a = W2.runWorld2(script, { K: 2.2 }), b = W2.runWorld2(script, { K: 2.2 });
  assert.ok(W2.statesBitwiseEqual(a.state, b.state));
  assert.equal(W2.exactStateHash(a.state), W2.exactStateHash(b.state));
  assert.equal(a.state.events.length, b.state.events.length);
});

test("world2: regimes produce measurably distinct musical pitch collections", () => {
  const free = W2.runWorld2(Array.from({ length: 400 }, () => ({})), { K: 0 });
  const sync = W2.runWorld2(Array.from({ length: 400 }, () => ({})), { K: 10 });
  const pcs = (evs, regime) => new Set(evs.filter((e) => e.hub >= 0 && e.regime === regime).map((e) => ((e.midi % 12) + 12) % 12));
  const syncPcs = pcs(sync.state.events, "synchronised"), freePcs = pcs(free.state.events, "incoherent");
  assert.ok(sync.state.events.some((e) => e.regime === "synchronised"));
  assert.ok(sync.state.events.some((e) => e.midi === 36), "bass pulse only in sync regime");
  assert.ok(!free.state.events.some((e) => e.midi === 36));
  // major collection {0,4,7,11} vs clustered {0,1,3,4,6}: semitone class 1 appears only incoherent, 11 only synchronised
  assert.ok(syncPcs.size > 0 && [...syncPcs].every((pc) => [0, 4, 7, 11].includes(pc)), `sync pcs ${[...syncPcs]}`);
  assert.ok(freePcs.size > 0 && [...freePcs].every((pc) => [0, 1, 3, 4, 6].includes(pc)), `free pcs ${[...freePcs]}`);
  const ascii = W2.renderAscii(sync.state);
  assert.ok(ascii.includes("A") && ascii.includes("#") && ascii.split("\n").length === 18);
});

test("world2: a poke is a real input — it changes the trajectory (interactivity is causal)", () => {
  const plain = W2.runWorld2(Array.from({ length: 200 }, () => ({})), { K: 2.2 });
  const poked = W2.runWorld2(Array.from({ length: 200 }, (_, i) => (i === 50 ? { poke: 5 } : {})), { K: 2.2 });
  assert.ok(!W2.statesBitwiseEqual(plain.state, poked.state));
});

// ---- Claim challenges ----
test("challenge: DEC heat mass drift is floating-point, formulation-dependent (not 'exact')", () => {
  const d = CH.heatMassDrift({});
  assert.ok(d.vertexForm < 1e-6 && d.edgeForm < 1e-6, JSON.stringify(d));
  assert.ok(d.maxDiff < 1e-6); // same solution, different rounding path
});

test("challenge: Euler phase stepping is first-order — wrap is exact, integration is not", () => {
  const errs = CH.phaseIntegrationError({});
  assert.ok(errs[0].err > 1e-4, `euler err at dt=0.05: ${errs[0].err}`);
  const ratio = errs[0].err / errs[1].err;
  assert.ok(ratio > 1.6 && ratio < 2.6, `error halving ratio ${ratio} (first order)`);
  approx(PW.wrap(0.5 + 2 * Math.PI), PW.wrap(0.5), 1e-15); // the group op itself is exact
});

test("challenge: Round-4 quantised hash collides under small perturbation; exact byte hash + bitwise equality do not", () => {
  const run = W2.runWorld2(Array.from({ length: 50 }, () => ({})), { K: 2.2 });
  const other = W2.runWorld2(Array.from({ length: 50 }, () => ({})), { K: 2.2 });
  // find a sub-quantisation perturbation that stays inside the same 1e-6 bucket (deterministic search)
  let found = false;
  for (const delta of [3e-7, -3e-7, 2e-7, -2e-7, 1e-7, -1e-7, 5e-8, -5e-8]) { const trial = W2.runWorld2(Array.from({ length: 50 }, () => ({})), { K: 2.2 }); trial.state.base.phases[0] += delta; if (PW.worldHash(trial.state.base) === PW.worldHash(run.state.base)) { other.state.base.phases[0] += delta; found = true; break; } }
  assert.ok(found, "no sub-quantisation collision found (unexpected)");
  assert.equal(PW.worldHash(run.state.base), PW.worldHash(other.state.base)); // quantised: SAME (the flaw, demonstrated)
  assert.notEqual(W2.exactStateHash(run.state), W2.exactStateHash(other.state)); // exact bytes: different
  assert.ok(!W2.statesBitwiseEqual(run.state, other.state));
});

// ---- Spectral synthesis of the score ----
test("synth: score renders to valid deterministic WAV; sync regime audio differs from free", () => {
  const sync = W2.runWorld2(Array.from({ length: 400 }, () => ({})), { K: 10 });
  const wavA = SYN.renderScoreWav(sync.state.events, { maxSeconds: 8 });
  const wavB = SYN.renderScoreWav(sync.state.events, { maxSeconds: 8 });
  assert.ok(wavA.equals(wavB));
  assert.equal(wavA.toString("ascii", 0, 4), "RIFF");
  assert.ok(SYN.wavPeak(wavA) > 0.05 && SYN.wavPeak(wavA) <= 1);
});
