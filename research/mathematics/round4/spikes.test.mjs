// SIMON-MATH-004 tests. Run: node --test research/mathematics/round4/spikes.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as DEC from "./dec.mjs";
import * as W from "./wavelet.mjs";
import * as INV from "./inverse.mjs";
import * as PW from "./phaseworld.mjs";
import * as F from "../round3/field.mjs";
import { eq as ratEq } from "../round2/safelib.mjs";

const approx = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);
const rnd = PW.splitmix(20261217);

// ---- Spike A: DEC exact identities (proof-grade, integer forms telescope exactly) ----
test("DEC: d1∘d0 = 0 exactly for integer 0-forms; Euler characteristic = 1", () => {
  const g = DEC.buildGrid(6, 5);
  const f = Array.from({ length: g.nV }, () => Math.floor(rnd() * 20) - 10);
  for (const v of DEC.applyD1(g, DEC.applyD0(g, f))) assert.equal(v, 0);
  assert.equal(DEC.eulerCharacteristic(g), 1); // V - E + F for a disk
});

test("DEC: discrete Stokes — sum of face circulations = boundary circulation", () => {
  const g = DEC.buildGrid(5, 4);
  const w = Array.from({ length: g.edges.length }, () => rnd() * 2 - 1);
  approx(DEC.applyD1(g, w).reduce((s, v) => s + v, 0), DEC.boundarySum(g, w), 1e-9);
});

test("DEC heat: mass conserved, maxima shrink, proven dt bound enforced", () => {
  const g = DEC.buildGrid(8, 8);
  const u0 = new Float64Array(g.nV); u0[40] = 100;
  const u = DEC.heat(g, u0, 0.1, 200);
  approx(u.reduce((s, v) => s + v, 0), 100, 1e-6);            // exact conservation (symmetric L)
  assert.ok(Math.max(...u) < 100 && Math.min(...u) >= -1e-12); // maximum principle
  assert.throws(() => DEC.heatStep(g, u0, 0.5), /stable bound/);
});

// ---- Spike B: Haar wavelet shared by image and sound ----
test("wavelet: perfect reconstruction + Parseval (1D and 2D)", () => {
  const x = Array.from({ length: 64 }, () => rnd() * 2 - 1);
  const rec = W.ihaar1d(W.haar1d(x));
  x.forEach((v, i) => approx(rec[i], v, 1e-12));
  approx(W.energy(W.haar1d(x)), W.energy(x), 1e-9);
  const img = Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => rnd()));
  const back = W.ihaar2d(W.haar2d(img));
  img.flat().forEach((v, i) => approx(back.flat()[i], v, 1e-12));
});

test("wavelet: top-5% coefficients beat same-budget approximation-only on an SDF image", () => {
  const n = 32, img = [];
  for (let r = 0; r < n; r++) { img.push([]); for (let c = 0; c < n; c++) img[r].push(F.evalTree(F.smin(F.sdCircle(0.3, -0.2, 0.8), F.sdBox(0.5, 0.4), 0.25), [-1.5 + 3 * c / (n - 1), -1.5 + 3 * r / (n - 1)])); }
  const coeffs = W.haar2d(img), flat = coeffs.flat(), k = Math.floor(0.05 * flat.length);
  const topkImg = W.ihaar2d(unflatten(W.topK(flat, k), n));
  const approxImg = W.ihaar2d(W.approxOnly(coeffs, 7)); // 49 ≈ k coarsest coefficients, same budget class
  const eTop = W.relErr(topkImg.flat(), img.flat()), eApp = W.relErr(approxImg.flat(), img.flat());
  assert.ok(eTop < eApp, `topK ${eTop} vs approx-only ${eApp}`);
  assert.ok(eTop < 0.1, `topK rel err ${eTop}`);
  function unflatten(f, n) { return Array.from({ length: n }, (_, r) => f.slice(r * n, (r + 1) * n)); }
});

test("wavelet: thresholding denoises a transient signal better than moving average", () => {
  // Piecewise levels + sharp clicks (drum-like): the case Haar is for. (Negative result for
  // smooth tones is documented in FINDINGS: there a moving average beats Haar thresholding.)
  const n = 256, clean = Array.from({ length: n }, (_, i) => (i < 64 ? 0.2 : i < 128 ? 0.9 : i < 192 ? -0.4 : 0.3) + (i === 150 ? 1.5 : 0) + (i === 151 ? -1.2 : 0));
  const noise = PW.splitmix(7);
  const noisy = clean.map((v) => v + (noise() - 0.5) * 0.9);
  const denoised = W.ihaar1d(W.topK([...W.haar1d(noisy)], 16));
  const ma = noisy.map((_, i) => (noisy[Math.max(0, i - 2)] + noisy[Math.max(0, i - 1)] + noisy[i] + noisy[Math.min(n - 1, i + 1)] + noisy[Math.min(n - 1, i + 2)]) / 5);
  assert.ok(W.relErr(denoised, clean) < W.relErr(ma, clean), `wavelet ${W.relErr(denoised, clean)} vs MA ${W.relErr(ma, clean)}`);
  assert.ok(W.relErr(denoised, clean) < W.relErr(noisy, clean));
});

// ---- Spike C: projection + inverse design via dual gradient ----
test("projection: scattered points land on the SDF contour and stay distributed", () => {
  const field = F.smin(F.sdCircle(0.3, -0.2, 0.8), F.sdBox(0.5, 0.4), 0.25);
  const pts = Array.from({ length: 14 }, () => [rnd() * 2.4 - 1.2, rnd() * 2.4 - 1.2]);
  const { residual } = INV.projectToLevelSet(field, pts);
  assert.ok(residual < 1e-9, `residual ${residual}`);
  const spread = INV.distributeOnContour(field, pts, 0.28);
  assert.ok(spread.residual < 1e-6 && spread.minPair > 0.2, `res ${spread.residual} minPair ${spread.minPair}`);
});

test("inverse design: Gauss-Newton recovers circle parameters exactly from contour points", () => {
  const truth = [0.3, -0.2, 0.8];
  const targets = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return [truth[0] + truth[2] * Math.cos(a), truth[1] + truth[2] * Math.sin(a)]; });
  const fit = INV.fitCircle(targets, [0, 0, 0.5]);
  fit.params.forEach((v, i) => approx(v, truth[i], 1e-9));
  assert.ok(fit.rms < 1e-12 && fit.iterationsUsed <= 12, `rms ${fit.rms} iters ${fit.iterationsUsed}`);
});

// ---- Spike D: phase world — one system, geometry + motion + music ----
test("phase world: coupling synchronises (K>0 beats K=0 baseline), deterministically", () => {
  const synced = PW.runWorld({ steps: 600, K: 10 });
  const free = PW.runWorld({ steps: 600, K: 0 });
  assert.ok(synced.R > 0.9, `synced R=${synced.R}`);
  assert.ok(free.R < synced.R - 0.3, `free R=${free.R} vs synced ${synced.R}`);
  const vortex = PW.runWorld({ steps: 600, K: 4 });
  assert.ok(vortex.R < 0.5, `intermediate-K lattice forms phase waves/vortices, not global sync: R=${vortex.R}`);
  const again = PW.runWorld({ steps: 600, K: 10 });
  assert.equal(PW.worldHash(synced.world), PW.worldHash(again.world)); // bit-deterministic replay
});

test("phase world: music onsets are exact rationals on the 1/20 grid; geometry really moves", () => {
  const run = PW.runWorld({ steps: 600, K: 2.2, collectFramesAt: [0, 300, 599] });
  assert.ok(run.events.length > 10, `events ${run.events.length}`);
  for (const e of run.events) { // onset * 20 is an integer, exactly (safe-int rational check)
    const t = e.onset; assert.ok(Number.isInteger(t[0] * 20 / t[1]) || (t[0] * 20) % t[1] === 0);
    assert.ok(ratEq(e.onset, e.onset));
  }
  const [f0, f1] = run.frames;
  const probe = [0.2, 0.1];
  assert.notEqual(F.evalTree(f0.field, probe).toFixed(6), F.evalTree(f1.field, probe).toFixed(6)); // living geometry
  assert.ok(run.distGoal < 1.2, `agent ended ${run.distGoal} from goal`); // playable motion progresses
  assert.ok(run.frames.every((fr) => Number.isFinite(F.evalTree(fr.field, fr.agent))));
});
