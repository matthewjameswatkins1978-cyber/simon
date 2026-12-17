// SIMON-MATH-005: damped (Levenberg-Marquardt) inverse fitting of field trees, beyond circles.
// Parameters are field coordinates (Round 4 trick, generalised): an augmented field
// f(point..., params...) is fit so f = 0 on target points. Jacobian = ordinary dual
// gradient sliced at parameter coordinates; FD Jacobian kept as a measured baseline.
// Failure is data, not exceptions: status CONVERGED | DEGENERATE | MAX_ITER | SINGULAR,
// with RMS history and the JtJ condition number. Zero dependencies beyond this repo.
import { evalTree, gradient } from "../round3/field.mjs";
import * as F from "../round3/field.mjs";

/** Symmetric-matrix eigenvalues by cyclic Jacobi rotation (small n). Returns sorted desc. */
export function jacobiEigenvalues(A0) {
  const n = A0.length, A = A0.map((r) => [...r]);
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i][j] ** 2;
    if (off < 1e-24) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(A[p][q]) < 1e-16) continue;
      const theta = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]);
      const c = Math.cos(theta), s = Math.sin(theta);
      for (let k = 0; k < n; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
      for (let k = 0; k < n; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
    }
  }
  return A.map((r, i) => r[i]).sort((a, b) => b - a);
}
export const conditionOf = (JtJ) => { const ev = jacobiEigenvalues(JtJ); const [mx, mn] = [ev[0], ev[ev.length - 1]]; return mn <= 0 ? Infinity : mx / mn; };

function solve(A, b) { // Gaussian elimination, partial pivot; null if singular
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-15) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((row, i) => row[n] / M[i][i]);
}

/**
 * Fit params so field([...point, ...params]) = 0 for all target points.
 * @param field augmented field tree; pointDim coordinates precede paramDim parameters.
 * Options: lambda0 (damping; 0 = undamped Gauss-Newton baseline), jacobian 'dual'|'fd',
 * maxIterations (hard bound), tol. All eval counts reported (dualPasses / treeEvals).
 */
export function fitField(field, pointDim, paramDim, targets, init, opts = {}) {
  const { lambda0 = 1e-3, jacobian = "dual", maxIterations = 60, tol = 1e-12 } = opts;
  let params = [...init], lambda = lambda0, dualPasses = 0, treeEvals = 0, iterations = 0;
  const at = (point, prm) => [...point, ...prm];
  const residual = (prm) => { let sse = 0; for (const t of targets) { const f = evalTree(field, at(t, prm)); treeEvals++; sse += f * f; } return Math.sqrt(sse / targets.length); };
  const jac = (prm) => targets.map((t) => {
    const a = at(t, prm);
    if (jacobian === "dual") { dualPasses += a.length; return { f: evalTree(field, a), g: gradient(field, a).slice(pointDim) }; }
    const f0 = evalTree(field, a); treeEvals++;
    const g = prm.map((_, i) => { const h = 1e-6 * Math.max(1, Math.abs(prm[i])); const p2 = [...prm]; p2[i] += h; treeEvals++; return (evalTree(field, at(t, p2)) - f0) / h; });
    return { f: f0, g };
  });
  let rms = residual(params); const history = [rms];
  let status = "MAX_ITER", cond = Infinity;
  for (let it = 0; it < maxIterations; it++) {
    iterations++;
    const rows = jac(params);
    const JtJ = Array.from({ length: paramDim }, () => new Array(paramDim).fill(0)), Jtf = new Array(paramDim).fill(0);
    for (const { f, g } of rows) for (let a = 0; a < paramDim; a++) { Jtf[a] += g[a] * f; for (let b = 0; b < paramDim; b++) JtJ[a][b] += g[a] * g[b]; }
    cond = conditionOf(JtJ);
    let accepted = false;
    for (let attempt = 0; attempt < 12; attempt++) { // bounded damping retries = finite work
      const damped = JtJ.map((row, i) => row.map((v, j) => v + (i === j ? lambda * Math.max(JtJ[i][i], 1e-12) : 0)));
      const delta = solve(damped, Jtf.map((v) => -v));
      if (!delta) { status = "SINGULAR"; break; }
      const trial = params.map((v, i) => v + delta[i]);
      if (!trial.every(Number.isFinite)) { lambda *= 10; continue; }
      const trialRms = residual(trial);
      if (trialRms < rms) { params = trial; lambda = Math.max(lambda / 5, 1e-12); rms = trialRms; accepted = true; if (Math.hypot(...delta) < 1e-13) status = "CONVERGED"; break; }
      lambda *= 10; if (lambda === 0) lambda = 1e-9;
    }
    history.push(rms);
    if (status === "CONVERGED" || rms < tol) { status = rms < tol ? "CONVERGED" : status; break; }
    if (!accepted) { status = cond > 1e10 ? "DEGENERATE" : "MAX_ITER"; break; }
  }
  if (status === "MAX_ITER" && cond > 1e10) status = "DEGENERATE";
  if (status === "CONVERGED" && cond > 1e12) status = "DEGENERATE"; // fit the points, not the parameters
  return { params, rms, history, iterations, dualPasses, treeEvals, condition: cond, status, jacobian };
}

// ---- Parametric families (augmented fields; point coords 0,1 then parameters) ----
// Ellipse: params [cx, cy, a, b, theta]; implicit (xr/a)^2 + (yr/b)^2 - 1 (zero set = ellipse).
export const ellipseField = () => {
  const dx = F.sub(F.X(0), F.X(2)), dy = F.sub(F.X(1), F.X(3));
  const xr = F.add(F.mul(F.cos(F.X(6)), dx), F.mul(F.sin(F.X(6)), dy));
  const yr = F.add(F.mul(F.neg(F.sin(F.X(6))), dx), F.mul(F.cos(F.X(6)), dy));
  const u = F.div(xr, F.X(4)), v = F.div(yr, F.X(5));
  return F.sub(F.add(F.mul(u, u), F.mul(v, v)), F.C(1));
};
/** Analytic rotated-ellipse points (independent oracle for targets and verification). */
export const ellipsePoint = ([cx, cy, a, b, th], t) => [cx + a * Math.cos(t) * Math.cos(th) - b * Math.sin(t) * Math.sin(th), cy + a * Math.cos(t) * Math.sin(th) + b * Math.sin(t) * Math.cos(th)];

// Composite SDF: params [cx1, cy1, r1, cx2, cy2, r2]; fixed smin k (k is a node constant, cannot be a coordinate).
export const compositeField = (k = 0.2) => F.smin(
  F.sub(F.len(F.vec(F.sub(F.X(0), F.X(2)), F.sub(F.X(1), F.X(3)))), F.X(4)),
  F.sub(F.len(F.vec(F.sub(F.X(0), F.X(5)), F.sub(F.X(1), F.X(6)))), F.X(7)), k);
export const compositePoint = (params, k, seedPoint) => seedPoint; // targets made by projection in tests/bench
