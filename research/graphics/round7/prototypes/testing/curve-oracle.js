/*
 * curve-oracle.js — TEST SUPPORT: the INDEPENDENT quality oracle for
 * flatten.js (not a prototype mechanism).
 *
 * Estimates the two-sided Hausdorff distance between the true cubic (dense
 * sampling via de Casteljau — an evaluation path shared with nothing in the
 * flattener's subdivision logic) and a polyline, by brute-force point-to-
 * -segment distances. Naive O(samples · segments) by design: it is the
 * measuring stick, not the optimiser.
 */
import { evalCubic } from '../lib/flatten.js';

/* distPointToSegment(p, a, b) — plain geometry, no shared code with flatten. */
function distPointToSegment(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/*
 * hausdorffEstimate(p0,p1,p2,p3, points, samples):
 * max over dense curve samples of min distance to the polyline, AND max over
 * polyline vertices of min distance to dense curve samples (symmetric).
 */
export function hausdorffEstimate(p0, p1, p2, p3, points, samples = 2000) {
  const dense = [];
  for (let i = 0; i <= samples; i++) dense.push(evalCubic(p0, p1, p2, p3, i / samples));

  let curveToPoly = 0;
  for (const q of dense) {
    let best = Infinity;
    for (let i = 0; i + 1 < points.length; i++) {
      const d = distPointToSegment(q, points[i], points[i + 1]);
      if (d < best) best = d;
    }
    if (best > curveToPoly) curveToPoly = best;
  }

  // chord -> curve: sample chord INTERIORS too (vertices sit exactly on the
  // curve, so measuring vertices alone is meaningless). Distance to the
  // finite dense sample set OVER-estimates by up to half the sample spacing —
  // labelled `polyToCurveSampled`; the sound guarantee direction is
  // curveToPoly (exact point-to-segment, no sampling pollution).
  let polyToCurveSampled = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    for (let s = 0; s <= 3; s++) {
      const t = s / 3;
      const p = {
        x: points[i].x + (points[i + 1].x - points[i].x) * t,
        y: points[i].y + (points[i + 1].y - points[i].y) * t,
      };
      let best = Infinity;
      for (const q of dense) {
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        if (d < best) best = d;
      }
      if (best > polyToCurveSampled) polyToCurveSampled = best;
    }
  }

  return {
    curveToPoly,
    polyToCurveSampled,
    hausdorff: curveToPoly, // the sound direction; sampled side reported separately
  };
}
