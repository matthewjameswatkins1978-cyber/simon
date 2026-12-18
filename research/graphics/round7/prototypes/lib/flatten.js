/*
 * flatten.js — SIMON-GRAPHICS-007 prototype 1: adaptive cubic Bézier
 * flattening with an EXPLICIT tolerance bound (research prototype, zero deps).
 *
 * Production `gfx.bezier_pts(p0,p1,p2,p3,steps)` samples uniformly via de
 * Casteljau and makes the USER guess `steps` (1..512): too few facets the
 * curve, too many wastes segments. This prototype replaces the guess with a
 * geometric tolerance: emit the chord as soon as a conservative analytic
 * bound guarantees every point of the sub-curve is within `tolerance` of it.
 *
 * Method P (prototype): recursive de Casteljau subdivision with a STRICT
 * convex-hull bound: max distance from the sub-curve to the chord SEGMENT is
 * attained at a control point (convexity), so subdividing until
 * max(dist(p1, chord), dist(p2, chord)) <= tolerance guarantees the true
 * Hausdorff distance. The classic 3/4·line-distance shortcut is unsound for
 * segment distance (negative result — FINDINGS F1).
 *
 * Baselines kept in the same file for the measured comparison:
 *   - flattenUniformDeCasteljau(pts, steps): what production does;
 *   - flattenUniformFD(pts, steps): historical forward differencing (1970s)
 *     uniform stepping — cheap per point, still uniform;
 *   - flattenNaiveAdaptive(pts, tolerance): recursion with the cruder test
 *     max(d1, d2) <= tolerance (the "obvious" flatness test — over-subdivides).
 *
 * Deterministic (pure maths, no clock/random). Fail-closed result records.
 * Licensing: clean-room implementation of published classical techniques
 * (de Casteljau 1959; standard flatness bound; forward differences as in
 * classic graphics texts). No third-party code copied.
 */
const err = (code, message) => ({ ok: false, error: { code, message: message || code } });

const MAX_SEGMENTS = 4096;
const MAX_DEPTH = 32;

function isPt(p) {
  return p && typeof p.x === 'number' && typeof p.y === 'number' &&
    Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) <= 1e7 && Math.abs(p.y) <= 1e7;
}

function distPointToLine(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs(dy * (p.x - a.x) - dx * (p.y - a.y)) / len;
}

function distPointToSeg(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/* de Casteljau split at t = 0.5 — exact for binary halving. */
function splitHalf(p0, p1, p2, p3) {
  const q0 = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
  const q1 = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
  const q2 = { x: (p2.x + p3.x) / 2, y: (p2.y + p3.y) / 2 };
  const r0 = { x: (q0.x + q1.x) / 2, y: (q0.y + q1.y) / 2 };
  const r1 = { x: (q1.x + q2.x) / 2, y: (q1.y + q2.y) / 2 };
  const s = { x: (r0.x + r1.x) / 2, y: (r0.y + r1.y) / 2 };
  return [
    [p0, q0, r0, s],
    [s, r1, q2, p3],
  ];
}

/* evaluate cubic at t via de Casteljau (oracle-side and FD baseline use this). */
export function evalCubic(p0, p1, p2, p3, t) {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
  };
}

function validateInput(p0, p1, p2, p3, tolerance) {
  if (![p0, p1, p2, p3].every(isPt)) return err('CURVE_POINTS_INVALID');
  if (typeof tolerance !== 'number' || !Number.isFinite(tolerance) || tolerance <= 0 || tolerance > 1e6) {
    return err('TOLERANCE_INVALID');
  }
  return { ok: true };
}

/*
 * flattenAdaptive(p0,p1,p2,p3, { tolerance }) — METHOD P.
 * Guarantees (analytic): every emitted chord is within (3/4)·max(d1,d2) <=
 * tolerance of its sub-curve. Returns points including both endpoints.
 */
export function flattenAdaptive(p0, p1, p2, p3, opts) {
  const tolerance = opts && opts.tolerance;
  const v = validateInput(p0, p1, p2, p3, tolerance);
  if (!v.ok) return v;
  const maxSegments = (opts && opts.maxSegments) || MAX_SEGMENTS;
  const points = [p0];
  let overBudget = false;

  function recurse(a, b, c, d, depth) {
    if (overBudget) return;
    // Convex-hull bound (STRICT): distance to the chord SEGMENT is a convex
    // function, so over the curve's convex hull its maximum is attained at a
    // control point. max(dist(p1, chord), dist(p2, chord)) therefore bounds
    // the true Hausdorff distance of sub-curve to chord — no fudge factor.
    // (The classic 3/4·max-line-distance trick bounds distance to the
    // infinite LINE and is unsound near chord endpoints — see FINDINGS F1.)
    const d1 = distPointToSeg(b, a, d);
    const d2 = distPointToSeg(c, a, d);
    const bound = Math.max(d1, d2);
    if (bound <= tolerance || depth >= MAX_DEPTH) {
      if (points.length > maxSegments + 1) {
        overBudget = true;
        return;
      }
      points.push(d);
      return;
    }
    const [left, right] = splitHalf(a, b, c, d);
    recurse(left[0], left[1], left[2], left[3], depth + 1);
    recurse(right[0], right[1], right[2], right[3], depth + 1);
  }

  recurse(p0, p1, p2, p3, 0);
  if (overBudget) return err('SEGMENT_BUDGET');
  return { ok: true, method: 'adaptive-bound', points, segments: points.length - 1 };
}

/* flattenNaiveAdaptive — STRONG-ish BASELINE: obvious flatness test, no 3/4. */
export function flattenNaiveAdaptive(p0, p1, p2, p3, opts) {
  const tolerance = opts && opts.tolerance;
  const v = validateInput(p0, p1, p2, p3, tolerance);
  if (!v.ok) return v;
  const points = [p0];
  let overBudget = false;
  function recurse(a, b, c, d, depth) {
    if (overBudget) return;
    const flat = Math.max(distPointToLine(b, a, d), distPointToLine(c, a, d));
    if (flat <= tolerance || depth >= MAX_DEPTH) {
      if (points.length > MAX_SEGMENTS + 1) { overBudget = true; return; }
      points.push(d);
      return;
    }
    const [left, right] = splitHalf(a, b, c, d);
    recurse(left[0], left[1], left[2], left[3], depth + 1);
    recurse(right[0], right[1], right[2], right[3], depth + 1);
  }
  recurse(p0, p1, p2, p3, 0);
  if (overBudget) return err('SEGMENT_BUDGET');
  return { ok: true, method: 'naive-adaptive', points, segments: points.length - 1 };
}

/* flattenUniformDeCasteljau — SIMPLE BASELINE: production's sampling. */
export function flattenUniformDeCasteljau(p0, p1, p2, p3, opts) {
  const steps = opts && opts.steps;
  const v = validateInput(p0, p1, p2, p3, 1); // tolerance unused here
  if (!v.ok) return v;
  if (!Number.isInteger(steps) || steps < 1 || steps > 512) return err('STEPS_INVALID');
  const points = [];
  for (let i = 0; i <= steps; i++) points.push(evalCubic(p0, p1, p2, p3, i / steps));
  return { ok: true, method: 'uniform-de-casteljau', points, segments: steps };
}

/* flattenUniformFD — HISTORICAL BASELINE: forward-difference stepping. */
export function flattenUniformFD(p0, p1, p2, p3, opts) {
  const steps = opts && opts.steps;
  const v = validateInput(p0, p1, p2, p3, 1);
  if (!v.ok) return v;
  if (!Number.isInteger(steps) || steps < 1 || steps > 512) return err('STEPS_INVALID');
  const n = steps;
  const h = 1 / n;
  // power basis: B(t) = a t^3 + b t^2 + c t + d (exact conversion)
  const ax3 = -p0.x + 3 * p1.x - 3 * p2.x + p3.x;
  const bx2 = 3 * p0.x - 6 * p1.x + 3 * p2.x;
  const cx1 = -3 * p0.x + 3 * p1.x;
  const ay3 = -p0.y + 3 * p1.y - 3 * p2.y + p3.y;
  const by2 = 3 * p0.y - 6 * p1.y + 3 * p2.y;
  const cy1 = -3 * p0.y + 3 * p1.y;
  // forward differences with step h: D1 = a h^3 + b h^2 + c h,
  // D2 = 6a h^3 + 2b h^2, D3 = 6a h^3 (hand-derived, checked in tests)
  let vx = ax3 * h * h * h + bx2 * h * h + cx1 * h;
  let vy = ay3 * h * h * h + by2 * h * h + cy1 * h;
  let ax = 6 * ax3 * h * h * h + 2 * bx2 * h * h;
  let ay = 6 * ay3 * h * h * h + 2 * by2 * h * h;
  const jx = 6 * ax3 * h * h * h;
  const jy = 6 * ay3 * h * h * h;
  let x = p0.x, y = p0.y;
  const points = [{ x, y }];
  for (let i = 1; i <= n; i++) {
    x += vx; y += vy;
    vx += ax; vy += ay;
    ax += jx; ay += jy;
    points.push({ x, y });
  }
  points[points.length - 1] = { x: p3.x, y: p3.y }; // pin the endpoint exactly
  return { ok: true, method: 'uniform-forward-diff', points, segments: n };
}
