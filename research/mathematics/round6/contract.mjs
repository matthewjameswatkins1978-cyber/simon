// SIMON-MATH-006: reproducible contract for damped inverse field fitting (qualification
// reference implementation for a future `std.field` optional library; NOT production).
// Contract guarantees, per the Simon 0.1 roadmap's evidence discipline:
//   - type/sort validity is checked before any fitting (Round-3 field validation);
//   - results carry their own epistemic class: status + rms + toleranceClass
//     ("rounding-level" vs "approximate") — exact-vs-tolerance is never blurred;
//   - cost is a STATIC upper bound computed before running (defensible: LM iteration
//     count, target count and field size bound the work), plus measured actuals;
//   - failure (DEGENERATE / BUDGET_EXCEEDED / INVALID / SINGULAR / MAX_ITER) is a
//     returned value with residuals, never an exception or a silent guess;
//   - the result is canonically serialisable and hashable for fixture comparison.
// Zero dependencies beyond this repo's research rounds.
import { evalTree, gradient } from "../round3/field.mjs";
import { validateAugmented } from "./validate_aug.mjs";
import { jacobiEigenvalues } from "../round5/fit2.mjs";

export const CONTRACT_VERSION = "field-fit/1";

const isFin = (v) => typeof v === "number" && Number.isFinite(v);
export const conditionOf = (JtJ) => { const ev = jacobiEigenvalues(JtJ); return ev[ev.length - 1] <= 0 ? Infinity : ev[0] / ev[ev.length - 1]; };
function solve(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-15) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((row, i) => row[n] / M[i][i]);
}

/** Static worst-case cost, computed BEFORE fitting. dualPassesUpper bounds every
 *  Jacobian evaluation: per iteration, each target costs (pointDim+paramDim) dual
 *  passes, plus <= 12 damped residual retries of targetCount tree evals each. */
export function staticCostBound(fieldInfo, targetCount, paramDim, pointDim, maxIterations) {
  const dualPassesUpper = maxIterations * targetCount * (pointDim + paramDim);
  const retryEvalsUpper = maxIterations * 12 * targetCount;
  return { dualPassesUpper, retryEvalsUpper, nodeWorkUpper: (dualPassesUpper + retryEvalsUpper) * fieldInfo.nodes };
}

/** Canonical JSON: recursively key-sorted, numbers in shortest round-trip form. */
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
}
/** FNV-1a over the canonical string: a fixture fingerprint (evidence, not proof). */
export function fingerprint(value) {
  const s = canonical(value); let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, "0");
}

const result = (r) => Object.freeze({ contract: CONTRACT_VERSION, ...r });

/**
 * fitFieldContract({ field, pointDim, paramDim, targets, init, bounds?, budget, tol? })
 * budget: { maxIterations (default 60), maxDualPasses (default Infinity) }.
 * Returns (never throws for data-level problems) a frozen result object.
 */
export function fitFieldContract(spec) {
  const bad = (code, detail) => result({ status: "INVALID", code, detail, params: null, rms: null, toleranceClass: "none" });
  try {
    const { field, pointDim, paramDim, targets, init } = spec ?? {};
    const budget = { maxIterations: 60, maxDualPasses: Infinity, ...(spec?.budget ?? {}) };
    const tol = spec?.tol ?? 1e-12, bounds = spec?.bounds ?? null;
    if (!Number.isInteger(pointDim) || !Number.isInteger(paramDim) || pointDim < 1 || paramDim < 1) return bad("BAD_DIMS", "pointDim/paramDim");
    const info = validateAugmented(field, pointDim + paramDim); // augmented-dim validation (validate_aug.mjs)
    if (!Array.isArray(targets) || targets.length < 1 || targets.length > 4096) return bad("BAD_TARGETS", "count");
    if (!targets.every((t) => Array.isArray(t) && t.length === pointDim && t.every(isFin))) return bad("BAD_TARGETS", "shape/finite");
    if (!Array.isArray(init) || init.length !== paramDim || !init.every(isFin)) return bad("BAD_INIT", "shape/finite");
    if (bounds !== null && (!Array.isArray(bounds) || bounds.length !== paramDim || !bounds.every((b) => Array.isArray(b) && b.length === 2 && b.every(isFin) && b[0] <= b[1]))) return bad("BAD_BOUNDS", "shape");
    if (bounds && !init.every((v, i) => v >= bounds[i][0] && v <= bounds[i][1])) return bad("INIT_OUT_OF_BOUNDS", "init");

    const bound = staticCostBound(info, targets.length, paramDim, pointDim, budget.maxIterations);
    let params = [...init], lambda = 1e-3, dualPasses = 0, treeEvals = 0, iterations = 0, status = "MAX_ITER", cond = Infinity;
    const at = (t, prm) => [...t, ...prm];
    const residual = (prm) => { let s = 0; for (const t of targets) { const f = evalTree(field, at(t, prm)); treeEvals++; s += f * f; } return Math.sqrt(s / targets.length); };
    let rms = residual(params); const rmsHistory = [rms];
    const clampParams = (prm) => bounds ? prm.map((v, i) => Math.min(bounds[i][1], Math.max(bounds[i][0], v))) : prm;

    for (let it = 0; it < budget.maxIterations; it++) {
      // budget gate BEFORE spending: the next Jacobian's cost is known exactly.
      const nextCost = targets.length * (pointDim + paramDim);
      if (dualPasses + nextCost > budget.maxDualPasses) { status = "BUDGET_EXCEEDED"; break; }
      iterations++;
      const JtJ = Array.from({ length: paramDim }, () => new Array(paramDim).fill(0)), Jtf = new Array(paramDim).fill(0);
      for (const t of targets) {
        const a = at(t, params); dualPasses += a.length;
        const f = evalTree(field, a), g = gradient(field, a).slice(pointDim);
        for (let x = 0; x < paramDim; x++) { Jtf[x] += g[x] * f; for (let y = 0; y < paramDim; y++) JtJ[x][y] += g[x] * g[y]; }
      }
      cond = conditionOf(JtJ);
      let accepted = false;
      for (let attempt = 0; attempt < 12; attempt++) {
        const damped = JtJ.map((row, i) => row.map((v, j) => v + (i === j ? lambda * Math.max(JtJ[i][i], 1e-12) : 0)));
        const delta = solve(damped, Jtf.map((v) => -v));
        if (!delta) { status = "SINGULAR"; break; }
        const trial = clampParams(params.map((v, i) => v + delta[i]));
        if (!trial.every(Number.isFinite)) { lambda *= 10; continue; }
        const trialRms = residual(trial);
        if (trialRms < rms) { params = trial; rms = trialRms; lambda = Math.max(lambda / 5, 1e-12); accepted = true; if (Math.hypot(...delta) < 1e-13) status = "CONVERGED"; break; }
        lambda *= 10;
      }
      rmsHistory.push(rms);
      if (status === "CONVERGED" || rms < tol) { status = "CONVERGED"; break; }
      if (!accepted) { status = cond > 1e10 ? "DEGENERATE" : "MAX_ITER"; break; }
    }
    if (status === "CONVERGED" && cond > 1e12) status = "DEGENERATE";
    if (status === "MAX_ITER" && cond > 1e10) status = "DEGENERATE";
    return result({
      status, params, rms,
      toleranceClass: rms === null ? "none" : rms <= 1e-9 ? "rounding-level" : "approximate",
      condition: cond === Infinity ? "Infinity" : cond,
      iterations, dualPasses, treeEvals,
      costBound: bound,
      rmsHistory,
    });
  } catch (e) {
    return bad(e.code ?? "ERROR", String(e.message ?? e).slice(0, 200));
  }
}
