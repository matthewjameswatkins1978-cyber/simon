// SIMON-VISUAL-MATHS-001 — deterministic reference tests and independent checks.
// Run: node --test research/mathematics/visual-maths/prototypes/visual-maths.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  TAU, gcd, reducedRatio, fundamentalPeriod, lissajousPoint, rotorPositions,
  closureSamples, closedGrid, precessionDrift, sharedPhaseProjections,
} from "./harmonic.mjs";
import {
  hash1, hash2, boundedJitter, perturbedLattice, dihedralPoint, dihedralOrbit,
  paletteAt, paletteSequence, feedbackStep, feedbackSpectralRadius, feedbackFixedPoint,
  iterateFeedback, resamplePolyline, resampleClosed, morphPolylines,
} from "./control.mjs";
import {
  rewriteLSystem, interpretTurtle, lifeStep, lifeTrace, grayScottStep,
  seedGrayScott, grayScottEnergy,
} from "./systems.mjs";
import { buildControlStudy, buildHarmonicStudy, buildSystemsStudy } from "./study.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const close = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} within ${tol}`);

test("harmonic ratio and period use exact integer gcd", () => {
  assert.equal(gcd(8, 12), 4);
  assert.deepEqual(reducedRatio(8, 12), { p: 2, q: 3, gcd: 4 });
  close(fundamentalPeriod(8, 12), Math.PI / 2);
  close(fundamentalPeriod(2, 3), TAU);
  assert.throws(() => reducedRatio(0, 3), /positive integers/);
});

test("Lissajous oracle at quarter and phase-shifted points", () => {
  const p = lissajousPoint({ a: 2, b: 3, t: Math.PI / 4 });
  close(p.x, Math.sin(Math.PI / 2));
  close(p.y, Math.sin((3 * Math.PI) / 4));
  close(lissajousPoint({ a: 1, b: 1, phi: 0, psi: Math.PI / 2, t: 0.7 }).y, Math.cos(0.7));
});

test("closed frame grid returns to the initial state across a full cycle", () => {
  const grid = closedGrid({ a: 2, b: 3, frames: 24, phi: 0.2, psi: -0.4 });
  assert.equal(grid.points.length, 25);
  const first = grid.points[0], last = grid.points[24];
  close(first.x, last.x);
  close(first.y, last.y);
  assert.equal(closureSamples([2, 3], 1), 1);
  assert.equal(closureSamples([2, 4], 2), 1);
  assert.equal(closureSamples([2, 3.5], 1), null);
});

test("rotors preserve their radius for a full and non-integral cycle", () => {
  const rotors = [{ radius: 0.9, velocity: 1 }, { radius: 0.55, velocity: 3, phase: 0.8 }, { radius: 0.3, velocity: -2 }];
  const start = rotorPositions(rotors, 0);
  const end = rotorPositions(rotors, TAU);
  rotors.forEach((r, i) => {
    close(Math.hypot(start[i].x, start[i].y), r.radius);
    close(Math.hypot(end[i].x, end[i].y), r.radius);
    close(end[i].x, start[i].x);
    close(end[i].y, start[i].y);
  });
});

test("irrational detune opens a rosette instead of closing exactly", () => {
  const drift = precessionDrift({ a: 2, b: 2, detune: 1e-4, t: Math.PI / 2 });
  close(drift, Math.abs(Math.cos(2 * Math.PI / 2)) * (Math.PI / 2) * 1e-4, 5e-8);
  assert.ok(drift > 1e-6);
});

test("shared projections are independent, deterministic functions of one phase", () => {
  const x = sharedPhaseProjections({ a: 2, b: 3, t: 0.61, paletteSize: 11, scale: 7 });
  const y = sharedPhaseProjections({ a: 2, b: 3, t: 0.61, paletteSize: 11, scale: 7 });
  assert.deepEqual(x, y);
  assert.ok(x.colour.paletteIndex >= 0 && x.colour.paletteIndex < 11);
  assert.ok(x.music.step >= 60 && x.music.step < 67);
  assert.ok(x.music.velocity >= 0 && x.music.velocity <= 1);
  assert.equal(x.geometry.x, x.choreography.x);
});

test("coordinate hashes are bounded, deterministic and seed-sensitive", () => {
  const a = hash1(42, 7), b = hash1(42, 7), c = hash1(43, 7);
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.ok(a >= 0 && a < 1);
  for (let i = 0; i < 100; i++) {
    const h = hash2(9, i, i * 3 + 1);
    assert.ok(h >= 0 && h < 1);
  }
});

test("bounded jitter and quantized perturbation stay inside the stated envelope", () => {
  for (let i = 0; i < 500; i++) {
    const v = boundedJitter({ seed: 11, index: i, iy: 3, amount: 0.2, quantize: 0.05 });
    assert.ok(v >= -0.2 - 1e-15 && v <= 0.2 + 1e-15);
    close(v * 20, Math.round(v * 20), 1e-10);
  }
  const lat = perturbedLattice({ cols: 6, rows: 4, spacing: 2, seed: 1234, amount: 0.2, quantize: 0.05 });
  assert.equal(lat.cells.length, 24);
  for (const c of lat.cells) {
    assert.ok(c.displacement <= Math.hypot(0.2, 0.2) + 1e-12);
  }
  const rot = perturbedLattice({ cols: 3, rows: 2, seed: 4, amount: 0.1, mode: "rotate" });
  for (const c of rot.cells) assert.ok(Math.abs(c.angle) <= 0.1 + 1e-15);
});

test("dihedral symmetries form exactly 2n operations for a generic point", () => {
  const orbit = dihedralOrbit({ x: 0.73, y: 0.29, n: 5 });
  assert.equal(orbit.length, 10);
  const unique = new Set(orbit.map((p) => `${p.x.toFixed(12)},${p.y.toFixed(12)}`));
  assert.equal(unique.size, 10);
  const p = { x: 0.4, y: -0.2 };
  assert.deepEqual(dihedralPoint({ ...dihedralPoint({ ...p, n: 6, k: 3, reflect: true }), n: 6, k: 3, reflect: true }), p);
  const identity = dihedralPoint({ ...p, n: 6, k: 0 });
  close(identity.x, p.x); close(identity.y, p.y);
});

test("palette indexing wraps negatively and composes as an Euler phase sequence", () => {
  const pal = ["#000000", "#111111", "#222222", "#333333"];
  assert.equal(paletteAt(pal, -1), "#333333");
  assert.equal(paletteAt(pal, 5), "#111111");
  assert.deepEqual(paletteSequence(pal, 0, 3, 6), ["#000000", "#333333", "#222222", "#111111", "#000000", "#333333"]);
});

test("feedback spectral radius decides contraction and fixed-point accuracy", () => {
  const spec = { decay: 0.82, angle: Math.PI / 5, scale: 1.1, translation: { x: 0.5, y: -0.2 }, input: { x: 0.1, y: 0.05 } };
  const rho = feedbackSpectralRadius(spec);
  close(rho, 0.902);
  assert.ok(rho < 1);
  const fixed = feedbackFixedPoint(spec);
  const residual = feedbackStep(fixed, spec);
  close(residual.x, fixed.x, 1e-12);
  close(residual.y, fixed.y, 1e-12);
  const trace = iterateFeedback({ x: 0, y: 0 }, spec, 500);
  close(trace.at(-1).x, fixed.x, 1e-12);
  close(trace.at(-1).y, fixed.y, 1e-12);
  assert.throws(() => feedbackFixedPoint({ ...spec, decay: 1, scale: 1.2 }), /decay\*scale/);
});

test("arc-length resampling preserves endpoints and equal spacing", () => {
  const pts = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }];
  const out = resamplePolyline(pts, 5);
  assert.deepEqual(out.map((p) => [p.x, p.y]), [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]]);
  const closed = resampleClosed([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], 4);
  assert.deepEqual(closed.map((p) => [p.x, p.y]), [[0, 0], [1, 0], [1, 1], [0, 1]]);
  const degenerate = resamplePolyline([{ x: 3, y: 4 }, { x: 3, y: 4 }], 3);
  assert.ok(degenerate.every((p) => p.x === 3 && p.y === 4));
});

test("arc-length morphing returns endpoints at t=0/1 and linear blend between", () => {
  const a = [{ x: 0, y: 0 }, { x: 1, y: 0 }];
  const b = [{ x: 0, y: 0 }, { x: 0, y: 1 }];
  assert.deepEqual(morphPolylines(a, b, 0, 3), resamplePolyline(a, 3));
  assert.deepEqual(morphPolylines(a, b, 1, 3), resamplePolyline(b, 3));
  const mid = morphPolylines(a, b, 0.5, 3);
  close(mid[1].x, 0.25); close(mid[1].y, 0.25); close(mid[2].x, 0.5); close(mid[2].y, 0.5);
});

test("parallel L-system rewriting matches exact Fibonacci words", () => {
  assert.equal(rewriteLSystem("A", { A: "AB", B: "A" }, 4), "ABAABABA");
  assert.equal(rewriteLSystem("F", { F: "F+F" }, 2), "F+F+F+F");
  assert.equal(rewriteLSystem("F", { F: "FF" }, 4), "F".repeat(16));
  assert.throws(() => rewriteLSystem("F", { F: "FF" }, 30, 100), /maxLength/);
});

test("turtle interpretation constructs exact square and nested branches", () => {
  const sq = interpretTurtle("F+F+F+F", { length: 2, angleDeg: 90 });
  assert.equal(sq.segmentCount, 4);
  close(sq.endpoint.x, 0); close(sq.endpoint.y, 0);
  assert.deepEqual({ ...sq.bounds }, { minX: 0, maxX: 2, minY: 0, maxY: 2 });
  const branch = interpretTurtle("F[+F]F[-F]F", { length: 1, angleDeg: 90 });
  assert.equal(branch.segmentCount, 5);
  assert.throws(() => interpretTurtle("F[+F", { length: 1, angleDeg: 90 }), /unmatched/);
});

test("Conway Life independent blinker, block and boundary checks", () => {
  const blinker = [[1, 1], [2, 1], [3, 1]];
  const g1 = lifeStep(blinker, { cols: 5, rows: 5 });
  assert.deepEqual(g1, [[2, 0], [2, 1], [2, 2]]);
  const g2 = lifeStep(g1, { cols: 5, rows: 5 });
  assert.deepEqual(g2, blinker);
  const block = [[1, 1], [2, 1], [1, 2], [2, 2]];
  assert.deepEqual(lifeStep(block, { cols: 5, rows: 5 }), block);
  const trace = lifeTrace(blinker, { cols: 5, rows: 5, generations: 2 });
  assert.equal(trace.length, 3);
  // Without wrapping, an edge birth from three neighbours is still local; with wrap it continues.
  const line = [[0, 0], [0, 1], [0, 2]];
  const flat = lifeStep(line, { cols: 4, rows: 4 });
  const wrapped = lifeStep(line, { cols: 4, rows: 4, wrap: true });
  assert.ok(!flat.some(([x, y]) => x === 3 && y === 1));
  assert.ok(wrapped.some(([x, y]) => x === 3 && y === 1));
});

test("Gray-Scott fixed zero-reaction state stays exact and seeded fields are deterministic", () => {
  const width = 8, height = 6;
  const n = width * height;
  const base = { width, height, u: new Float64Array(n).fill(1), v: new Float64Array(n) };
  const next = grayScottStep(base, { width, height });
  assert.ok(next.u.every((x) => x === 1));
  assert.ok(next.v.every((x) => x === 0));
  const a = seedGrayScott({ width: 16, height: 16, seed: 77 });
  const b = seedGrayScott({ width: 16, height: 16, seed: 77 });
  const c = seedGrayScott({ width: 16, height: 16, seed: 78 });
  assert.deepEqual(Array.from(a.v), Array.from(b.v));
  assert.notDeepEqual(Array.from(a.v), Array.from(c.v));
  const g = grayScottEnergy(a);
  assert.ok(g.finite && g.meanU > 0 && g.meanV >= 0 && g.maxV <= 0.5 + 1e-12);
  const step = grayScottStep(a, { width: 16, height: 16 });
  assert.ok(grayScottEnergy(step).finite);
  assert.notDeepEqual(Array.from(a.u), Array.from(step.u));
});

test("artifacts are present, valid JSON and exactly reproducible", () => {
  const cases = [
    ["harmonic-study.json", buildHarmonicStudy()],
    ["control-study.json", buildControlStudy()],
    ["systems-study.json", buildSystemsStudy()],
  ];
  for (const [name, expected] of cases) {
    const file = path.join(here, "..", "artifacts", name);
    assert.ok(fs.existsSync(file), `${name} missing`);
    const text = fs.readFileSync(file, "utf8");
    assert.equal(text, `${JSON.stringify(expected, null, 2)}\n`, `${name} differs from generator`);
  }
});
