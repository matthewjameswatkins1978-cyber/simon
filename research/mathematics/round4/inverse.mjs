// Spike C — constraint projection & inverse design on Round-3 field trees, using the
// forward-dual gradient (no symbolic derivatives, no solver library). Two claims:
//  (1) Newton level-set projection p -= f(p)/|grad f|^2 * grad f, with clamped steps and
//      a fixed iteration bound, puts scattered points onto a field's zero contour; adding
//      PBD-style pairwise separation (Muller et al. 2007) keeps them distributed.
//  (2) The same gradient, taken w.r.t. *parameter coordinates* of an augmented field
//      (x, y, cx, cy, r), drives Gauss-Newton inverse design: recover shape parameters
//      from target contour points exactly. Zero dependencies.
import { evalTree, gradient } from "../round3/field.mjs";
import * as F from "../round3/field.mjs";

const norm = (v) => Math.hypot(...v);

/** Project points onto {f = 0}. Bounded: fixed iterations, step clamp, non-finite guard. */
export function projectToLevelSet(tree, points, { iterations = 24, maxStep = 0.5 } = {}) {
  const pts = points.map((p) => [...p]);
  for (let it = 0; it < iterations; it++) {
    let worst = 0;
    for (const p of pts) {
      const f = evalTree(tree, p), g = gradient(tree, p), g2 = g.reduce((s, v) => s + v * v, 0);
      worst = Math.max(worst, Math.abs(f));
      if (g2 < 1e-14) continue; // at a critical point: no well-defined projection; leave, count in residual
      let step = g.map((v) => (-f / g2) * v);
      const n = norm(step); if (n > maxStep) step = step.map((v) => (v / n) * maxStep);
      for (let i = 0; i < p.length; i++) { p[i] += step[i]; if (!Number.isFinite(p[i])) throw new Error("NON_FINITE_PROJECTION"); }
    }
    if (worst < 1e-12) break;
  }
  return { points: pts, residual: Math.max(...pts.map((p) => Math.abs(evalTree(tree, p)))) };
}

/** PBD-style separation passes interleaved with projection (inequality: pairwise dist >= dmin). */
export function distributeOnContour(tree, points, dmin, rounds = 12) {
  let pts = points.map((p) => [...p]);
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const d = pts[i].map((v, k) => v - pts[j][k]), dist = norm(d);
      if (dist > 1e-12 && dist < dmin) { const push = d.map((v) => (v / dist) * (dmin - dist) * 0.5); pts[i] = pts[i].map((v, k) => v + push[k]); pts[j] = pts[j].map((v, k) => v - push[k]); }
    }
    pts = projectToLevelSet(tree, pts, { iterations: 4 }).points;
  }
  const minPair = Math.min(...pts.flatMap((p, i) => pts.slice(i + 1).map((q) => norm(p.map((v, k) => v - q[k])))));
  return { points: pts, residual: Math.max(...pts.map((p) => Math.abs(evalTree(tree, p)))), minPair };
}

function solve3(A, b) { // Gaussian elimination with partial pivot; A is 3x3, returns x or null if singular
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < 3; c++) {
    let piv = c; for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-14) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < 3; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]; }
  }
  return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]];
}

/** Inverse design: recover (cx, cy, r) of a circle field from points that should lie on it.
 *  The parameter gradient is the ordinary field gradient of the augmented 5-coordinate
 *  field f(x, y, cx, cy, r) = |(x,y)-(cx,cy)| - r, sliced at coordinates 2..4. */
export function fitCircle(targetPoints, init, { iterations = 30 } = {}) {
  const field = F.sub(F.len(F.vec(F.sub(F.X(0), F.X(2)), F.sub(F.X(1), F.X(3)))), F.X(4));
  let params = [...init]; // [cx, cy, r]
  const history = [];
  for (let it = 0; it < iterations; it++) {
    const JtJ = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], Jtf = [0, 0, 0];
    let sse = 0;
    for (const [x, y] of targetPoints) {
      const at = [x, y, ...params];
      const f = evalTree(field, at), g = gradient(field, at).slice(2);
      sse += f * f;
      for (let a = 0; a < 3; a++) { Jtf[a] += g[a] * f; for (let b = 0; b < 3; b++) JtJ[a][b] += g[a] * g[b]; }
    }
    history.push(Math.sqrt(sse / targetPoints.length));
    const delta = solve3(JtJ, Jtf.map((v) => -v));
    if (!delta) break;
    params = params.map((v, i) => v + delta[i]);
    if (Math.hypot(...delta) < 1e-13) break;
  }
  return { params, rms: history[history.length - 1], iterationsUsed: history.length, history };
}
