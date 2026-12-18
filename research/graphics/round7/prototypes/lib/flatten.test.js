/*
 * flatten.test.js — SIMON-GRAPHICS-007 evidence for adaptive Bézier
 * flattening: tolerance honored (independent oracle), determinism, caps,
 * degenerate cases, and baseline behaviour. Seeded reproducibility: one
 * mulberry32 PRNG with fixed seeds generates all random curves.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  flattenAdaptive, flattenNaiveAdaptive,
  flattenUniformDeCasteljau, flattenUniformFD, evalCubic,
} from './flatten.js';
import { hausdorffEstimate } from '../testing/curve-oracle.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomCurve(rng, scale = 400) {
  const p = () => ({ x: (rng() - 0.5) * scale, y: (rng() - 0.5) * scale });
  return [p(), p(), p(), p()];
}

test('flatten: tolerance is honored — oracle-measured Hausdorff <= tolerance on 100 seeded curves', () => {
  const rng = mulberry32(20261218);
  let worstRatio = 0;
  let totalSegments = 0;
  for (let i = 0; i < 100; i++) {
    const [p0, p1, p2, p3] = randomCurve(rng);
    const tolerance = 0.5;
    const res = flattenAdaptive(p0, p1, p2, p3, { tolerance });
    assert.equal(res.ok, true);
    const h = hausdorffEstimate(p0, p1, p2, p3, res.points, 2000);
    assert.ok(h.curveToPoly <= tolerance,
      'curve ' + i + ': measured ' + h.curveToPoly.toFixed(4) + ' > tol ' + tolerance);
    assert.ok(h.polyToCurveSampled <= tolerance * 1.5,
      'curve ' + i + ' sampled chord->curve ' + h.polyToCurveSampled.toFixed(4));
    worstRatio = Math.max(worstRatio, h.curveToPoly / tolerance);
    totalSegments += res.segments;
  }
  assert.ok(totalSegments > 100, 'curves actually subdivided');
  // the hull bound is strict: measured error never exceeds tolerance
  assert.ok(worstRatio <= 1.0, 'worst measured/tolerance ratio ' + worstRatio.toFixed(3));
});

test('flatten: strict hull-bound property — chords within tolerance of sub-curve', () => {
  const rng = mulberry32(7);
  for (let i = 0; i < 25; i++) {
    const [p0, p1, p2, p3] = randomCurve(rng, 200);
    const tolerance = 1;
    const res = flattenAdaptive(p0, p1, p2, p3, { tolerance });
    const h = hausdorffEstimate(p0, p1, p2, p3, res.points, 2000);
    assert.ok(h.curveToPoly <= tolerance * 1.0000001);
  }
});

test('flatten: determinism and exact endpoints', () => {
  const [p0, p1, p2, p3] = randomCurve(mulberry32(99), 300);
  const a = flattenAdaptive(p0, p1, p2, p3, { tolerance: 0.25 });
  const b = flattenAdaptive(p0, p1, p2, p3, { tolerance: 0.25 });
  assert.deepEqual(a.points, b.points);
  assert.deepEqual(a.points[0], p0);
  assert.deepEqual(a.points[a.points.length - 1], p3);
});

test('flatten: degenerate curves — straight line is one segment; cusp stays bounded', () => {
  const line = flattenAdaptive({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }, { tolerance: 0.1 });
  assert.equal(line.ok, true);
  assert.equal(line.segments, 1, 'collinear controls flatten to the chord');
  const cusp = flattenAdaptive({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: -100, y: 0 }, { x: 0, y: 0 }, { tolerance: 0.1 });
  assert.equal(cusp.ok, true);
  assert.ok(cusp.segments <= 4096);
  const h = hausdorffEstimate({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: -100, y: 0 }, { x: 0, y: 0 }, cusp.points, 2000);
  assert.ok(h.curveToPoly <= 0.1, 'cusp curve still within tolerance (measured ' + h.curveToPoly + ')');
  const point = flattenAdaptive({ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 5 }, { tolerance: 0.1 });
  assert.equal(point.segments, 1);
});

test('flatten: fail-closed input validation and budgets', () => {
  const p = { x: 0, y: 0 };
  assert.equal(flattenAdaptive(p, p, p, { x: NaN, y: 0 }, { tolerance: 1 }).error.code, 'CURVE_POINTS_INVALID');
  assert.equal(flattenAdaptive(p, p, p, p, { tolerance: 0 }).error.code, 'TOLERANCE_INVALID');
  assert.equal(flattenAdaptive(p, p, p, p, { tolerance: 1 / 0 }).error.code, 'TOLERANCE_INVALID');
  assert.equal(flattenAdaptive({ x: 1e9, y: 0 }, p, p, p, { tolerance: 1 }).error.code, 'CURVE_POINTS_INVALID');
  assert.equal(flattenUniformDeCasteljau(p, p, p, p, { steps: 0 }).error.code, 'STEPS_INVALID');
  assert.equal(flattenUniformDeCasteljau(p, p, p, p, { steps: 513 }).error.code, 'STEPS_INVALID');
});

test('flatten: forward-difference baseline matches direct evaluation (FD recurrence correctness)', () => {
  const rng = mulberry32(31337);
  for (let i = 0; i < 25; i++) {
    const [p0, p1, p2, p3] = randomCurve(rng, 100);
    const fd = flattenUniformFD(p0, p1, p2, p3, { steps: 16 });
    const dc = flattenUniformDeCasteljau(p0, p1, p2, p3, { steps: 16 });
    for (let k = 0; k <= 16; k++) {
      assert.ok(Math.hypot(fd.points[k].x - dc.points[k].x, fd.points[k].y - dc.points[k].y) < 1e-6,
        'FD and de Casteljau agree at step ' + k);
    }
  }
});

test('flatten: naive LINE-flatness test can miss true segment tolerance (deterministic negative result)', () => {
  // The curve leaves the chord span near p0: its points sit close to the
  // chord LINE (y≈small) but far from the chord SEGMENT (projection beyond
  // the endpoint). The classic max(d1,d2)-to-line test accepts one chord;
  // the true deviation from the segment is ~9x larger. This is why method P
  // uses the convex-hull SEGMENT bound (FINDINGS F1).
  const p0 = { x: 0, y: 0 }, p1 = { x: -50, y: 1 }, p2 = { x: 100, y: 1 }, p3 = { x: 10, y: 0 };
  const naive = flattenNaiveAdaptive(p0, p1, p2, p3, { tolerance: 1.1 });
  const hN = hausdorffEstimate(p0, p1, p2, p3, naive.points, 4000);
  assert.ok(hN.curveToPoly > 1.1,
    'naive single chord misses tolerance (measured ' + hN.curveToPoly.toFixed(3) + ' > 1.1)');
  const adaptive = flattenAdaptive(p0, p1, p2, p3, { tolerance: 1.1 });
  const hA = hausdorffEstimate(p0, p1, p2, p3, adaptive.points, 4000);
  assert.ok(hA.curveToPoly <= 1.1,
    'hull-bound adaptive honors tolerance (measured ' + hA.curveToPoly.toFixed(3) + ')');
  assert.ok(adaptive.segments > naive.segments,
    'soundness costs segments here: ' + adaptive.segments + ' vs naive ' + naive.segments);
});

test('flatten: uniform at matched budget misses tolerance where adaptive hits it (measured)', () => {
  const rng = mulberry32(2468);
  let uniformMisses = 0, adaptiveMisses = 0;
  for (let i = 0; i < 30; i++) {
    const [p0, p1, p2, p3] = randomCurve(rng, 500);
    const tolerance = 1;
    const a = flattenAdaptive(p0, p1, p2, p3, { tolerance });
    const hA = hausdorffEstimate(p0, p1, p2, p3, a.points, 1000);
    if (hA.curveToPoly > tolerance) adaptiveMisses += 1;
    // uniform baseline with the SAME segment count the adaptive method used
    const u = flattenUniformDeCasteljau(p0, p1, p2, p3, { steps: Math.max(1, a.segments) });
    const hU = hausdorffEstimate(p0, p1, p2, p3, u.points, 1000);
    if (hU.curveToPoly > tolerance) uniformMisses += 1;
  }
  assert.equal(adaptiveMisses, 0, 'adaptive never misses');
  assert.ok(uniformMisses > 0,
    'uniform at equal segment count misses tolerance on ' + uniformMisses + '/30 curves');
});
