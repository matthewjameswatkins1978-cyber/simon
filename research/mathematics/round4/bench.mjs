// SIMON-MATH-004 benchmarks/measurements. Run: node research/mathematics/round4/bench.mjs
import * as DEC from "./dec.mjs";
import * as W from "./wavelet.mjs";
import * as INV from "./inverse.mjs";
import * as PW from "./phaseworld.mjs";
import * as F from "../round3/field.mjs";

const time = (label, fn) => { const t0 = performance.now(); const v = fn(); console.log(`${label.padEnd(52)} ${(performance.now() - t0).toFixed(1)} ms`); return v; };

// DEC heat: 32x32 cells, 500 steps
const g = DEC.buildGrid(32, 32); const u0 = new Float64Array(g.nV); u0[500] = 100;
time("DEC heat 33x33 vertices x 500 steps (dt=0.1)", () => DEC.heat(g, u0, 0.1, 500));

// Wavelet image economy at several budgets
const n = 32, img = [];
for (let r = 0; r < n; r++) { img.push([]); for (let c = 0; c < n; c++) img[r].push(F.evalTree(F.smin(F.sdCircle(0.3, -0.2, 0.8), F.sdBox(0.5, 0.4), 0.25), [-1.5 + 3 * c / (n - 1), -1.5 + 3 * r / (n - 1)])); }
const coeffs = W.haar2d(img), flat = coeffs.flat();
const unflatten = (f) => Array.from({ length: n }, (_, r) => f.slice(r * n, (r + 1) * n));
for (const frac of [0.02, 0.05, 0.1, 0.25]) {
  const k = Math.floor(frac * flat.length);
  console.log(`SDF image Haar top-${(frac * 100).toFixed(0)}% (${k} coeffs): relErr ${W.relErr(W.ihaar2d(unflatten(W.topK(flat, k))).flat(), img.flat()).toFixed(4)}`);
}
console.log(`SDF image approx-only 7x7=49 coeffs: relErr ${W.relErr(W.ihaar2d(W.approxOnly(coeffs, 7)).flat(), img.flat()).toFixed(4)}`);

// Wavelet audio: smooth tone (negative result) vs transient (positive)
for (const [label, clean] of [
  ["smooth two-tone", Array.from({ length: 256 }, (_, i) => Math.sin(2 * Math.PI * 3 * i / 256) + 0.5 * Math.sin(2 * Math.PI * 11 * i / 256))],
  ["transient clicks", Array.from({ length: 256 }, (_, i) => (i < 64 ? 0.2 : i < 128 ? 0.9 : i < 192 ? -0.4 : 0.3) + (i === 150 ? 1.5 : 0) + (i === 151 ? -1.2 : 0))],
]) {
  const noise = PW.splitmix(7); const noisy = clean.map((v) => v + (noise() - 0.5) * 0.9);
  const ma = noisy.map((_, i) => (noisy[Math.max(0, i - 2)] + noisy[Math.max(0, i - 1)] + noisy[i] + noisy[Math.min(255, i + 1)] + noisy[Math.min(255, i + 2)]) / 5);
  const wav = W.ihaar1d(W.topK([...W.haar1d(noisy)], 16));
  console.log(`denoise ${label}: noisy ${W.relErr(noisy, clean).toFixed(3)} | moving-avg ${W.relErr(ma, clean).toFixed(3)} | Haar top16 ${W.relErr(wav, clean).toFixed(3)}`);
}

// Inverse design timing + convergence
const truth = [0.3, -0.2, 0.8];
const targets = Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return [truth[0] + truth[2] * Math.cos(a), truth[1] + truth[2] * Math.sin(a)]; });
const fit = time("fitCircle 24 targets (Gauss-Newton, dual grads)", () => INV.fitCircle(targets, [0, 0, 0.5]));
console.log(`  recovered [${fit.params.map((v) => v.toFixed(9)).join(", ")}] rms=${fit.rms.toExponential(2)} iters=${fit.iterationsUsed}`);

// Phase world regimes + economy
for (const K of [0, 2.2, 4, 10]) {
  const r = time(`phase world 600 steps 12x12, K=${K}`, () => PW.runWorld({ steps: 600, K }));
  console.log(`  R final=${r.R.toFixed(3)} events=${r.events.length} agent dist=${r.distGoal.toFixed(2)} hash=${PW.worldHash(r.world)}`);
}
