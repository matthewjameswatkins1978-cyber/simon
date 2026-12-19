// SIMON-BABY-MATHS-001: damped inverse field fitting, contract "field-fit/1".
// Strict-TypeScript port of the Mathematics R6 qualification reference
// (research/mathematics/round6/contract.mjs, commit de26fe1) over the baby
// field engine (validateField / evalFieldTree / fieldGradient).
//
// Parameters ride as extra field coordinates: an augmented field
// f(point..., params...) is fit so that f = 0 on all target points. The
// Jacobian is the ordinary dual gradient sliced at the parameter coordinates.
//
// Failure is data, never an exception for data-level problems: results carry
// their own epistemic class (status + code + rms + toleranceClass). Engine
// refusals raised during fitting (DOMAIN, NON_FINITE, FUEL, ...) are captured
// into an INVALID result with the original code.
//
// Cost is a STATIC upper bound computed before running, plus measured
// actuals. Augmented fields are a separate descriptor class (never render
// fields; Mathematics R6 FINDINGS): totalDim <= 12 via the explicit
// maxInputDim override, while render fields keep the default cap of 4.
//
// Zero runtime dependencies. Browser + Node pure: no node:* imports, no eval,
// no Function, no dynamic code generation. Outputs are frozen JSON-serialisable
// plain data (Infinity condition numbers are encoded as null).

import { DataBoundaryError } from "../../core/data.js";
import { validateField, evalFieldTree, fieldGradient, type FieldNode } from "./field.js";

export const FIELD_FIT_CONTRACT = "field-fit/1";

export const FIT_LIMITS = Object.freeze({
  /** Absolute augmented-dimension ceiling (pointDim + paramDim). */
  maxTotalDim: 12,
  maxTargets: 4096,
  defaultMaxIterations: 60,
  /** Damped-resolve retries per LM iteration (R6 parity). */
  dampingRetries: 12,
});

export interface FieldFitBudget {
  readonly maxIterations?: number;
  readonly maxDualPasses?: number;
}

export interface FieldFitSpec {
  readonly field: FieldNode;
  readonly pointDim: number;
  readonly paramDim: number;
  readonly targets: readonly (readonly number[])[];
  readonly init: readonly number[];
  readonly bounds?: readonly (readonly number[])[] | null;
  readonly budget?: FieldFitBudget | null;
  readonly tol?: number;
}

export interface StaticCostBound {
  readonly dualPassesUpper: number;
  readonly retryEvalsUpper: number;
  readonly nodeWorkUpper: number;
}

export interface FieldFitResult {
  readonly contract: typeof FIELD_FIT_CONTRACT;
  readonly status: "CONVERGED" | "MAX_ITER" | "DEGENERATE" | "BUDGET_EXCEEDED" | "SINGULAR" | "INVALID";
  /** Sub-code for INVALID; null otherwise. */
  readonly code: string | null;
  readonly detail: string | null;
  readonly params: readonly number[] | null;
  readonly rms: number | null;
  readonly toleranceClass: "rounding-level" | "approximate" | "none";
  /** null encodes an unbounded (infinite) JtJ condition number. */
  readonly condition: number | null;
  readonly iterations: number;
  readonly dualPasses: number;
  readonly treeEvals: number;
  readonly costBound: StaticCostBound | null;
  readonly rmsHistory: readonly number[] | null;
}

// ---- canonical serialisation and fixture fingerprint (R6 parity) -------------

/** Canonical JSON: recursively key-sorted, numbers in shortest round-trip form. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const rec = value as Record<string, unknown>;
    return `{${Object.keys(rec)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(rec[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** FNV-1a over the canonical string: a fixture fingerprint (evidence, not proof). */
export function fingerprint(value: unknown): string {
  const s = canonical(value);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

// ---- small linear algebra (R5/R6 parity) ---------------------------------------

/** Symmetric-matrix eigenvalues by cyclic Jacobi rotation (small n). Sorted descending. */
function jacobiEigenvalues(a0: readonly (readonly number[])[]): number[] {
  const n = a0.length;
  const a = a0.map((r) => [...r]);
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i]![j]! ** 2;
    if (off < 1e-24) break;
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(a[p]![q]!) < 1e-16) continue;
        const theta = 0.5 * Math.atan2(2 * a[p]![q]!, a[q]![q]! - a[p]![p]!);
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        for (let k = 0; k < n; k++) {
          const akp = a[k]![p]!;
          const akq = a[k]![q]!;
          a[k]![p] = c * akp - s * akq;
          a[k]![q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = a[p]![k]!;
          const aqk = a[q]![k]!;
          a[p]![k] = c * apk - s * aqk;
          a[q]![k] = s * apk + c * aqk;
        }
      }
    }
  }
  return a.map((r, i) => r[i]!).sort((x, y) => y - x);
}

/** Gauss-Jordan solve with partial pivoting; null when (near-)singular. */
function solve(a0: readonly (readonly number[])[], b: readonly number[]): number[] | null {
  const n = b.length;
  const m: number[][] = a0.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[piv]![c]!)) piv = r;
    if (Math.abs(m[piv]![c]!) < 1e-15) return null;
    const tmp = m[c]!;
    m[c] = m[piv]!;
    m[piv] = tmp;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r]![c]! / m[c]![c]!;
      for (let k = c; k <= n; k++) m[r]![k]! -= f * m[c]![k]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

/** JtJ condition number via eigenvalues; null when not positive-definite. */
function conditionOf(jtj: readonly (readonly number[])[]): number | null {
  const ev = jacobiEigenvalues(jtj);
  const lo = ev[ev.length - 1]!;
  if (lo <= 0) return null; // unbounded
  return ev[0]! / lo;
}

// ---- static cost bound (computed BEFORE fitting; R6 parity) -------------------

/** Worst-case dual passes and tree-eval node work, known before the run starts. */
export function staticCostBound(
  fieldNodes: number,
  targetCount: number,
  paramDim: number,
  pointDim: number,
  maxIterations: number
): StaticCostBound {
  const dualPassesUpper = maxIterations * targetCount * (pointDim + paramDim);
  const retryEvalsUpper = maxIterations * FIT_LIMITS.dampingRetries * targetCount;
  return Object.freeze({
    dualPassesUpper,
    retryEvalsUpper,
    nodeWorkUpper: (dualPassesUpper + retryEvalsUpper) * fieldNodes,
  });
}

// ---- the fit contract ------------------------------------------------------------

const isFin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const invalid = (code: string, detail: string): FieldFitResult =>
  Object.freeze({
    contract: FIELD_FIT_CONTRACT,
    status: "INVALID",
    code,
    detail,
    params: null,
    rms: null,
    toleranceClass: "none",
    condition: null,
    iterations: 0,
    dualPasses: 0,
    treeEvals: 0,
    costBound: null,
    rmsHistory: null,
  });

/**
 * Damped (Levenberg-Marquardt) inverse fitting of a scalar augmented field.
 * Returns a frozen result; never throws for data-level problems.
 */
export function fitField(spec: FieldFitSpec): FieldFitResult {
  let nodes = 0;
  try {
    const { field, pointDim, paramDim, targets, init } = spec;
    const rawBudget = spec.budget ?? {};
    const budget = {
      maxIterations: rawBudget.maxIterations ?? FIT_LIMITS.defaultMaxIterations,
      maxDualPasses:
        rawBudget.maxDualPasses === undefined ? Number.POSITIVE_INFINITY : rawBudget.maxDualPasses,
    };
    const tol = spec.tol ?? 1e-12;
    if (!Number.isInteger(pointDim) || !Number.isInteger(paramDim) || pointDim < 1 || paramDim < 1) {
      return invalid("BAD_DIMS", "pointDim/paramDim must be integers >= 1");
    }
    const totalDim = pointDim + paramDim;
    if (totalDim > FIT_LIMITS.maxTotalDim) {
      return invalid("BAD_DIMS", `totalDim ${totalDim} exceeds augmented ceiling ${FIT_LIMITS.maxTotalDim}`);
    }
    if (!Number.isInteger(budget.maxIterations) || budget.maxIterations < 1 || budget.maxIterations > 10_000) {
      return invalid("BAD_BUDGET", "maxIterations must be an integer in [1, 10000]");
    }
    const rawMaxPasses = rawBudget.maxDualPasses;
    if (
      rawMaxPasses !== undefined &&
      !((Number.isFinite(rawMaxPasses) && rawMaxPasses >= 0) || rawMaxPasses === Number.POSITIVE_INFINITY)
    ) {
      return invalid("BAD_BUDGET", "maxDualPasses must be a finite non-negative number or Infinity");
    }
    if (!isFin(tol) || tol < 0) return invalid("BAD_TOL", "tol must be a finite number >= 0");

    // Field validation with the fit-class dimension override. Augmented trees are
    // validated exactly like render trees, only the coordinate ceiling differs.
    const info = validateField(field, totalDim, { maxInputDim: FIT_LIMITS.maxTotalDim });
    if (info.sort !== "S") return invalid("BAD_SORT", "fitting field must be scalar");
    nodes = info.nodes;

    if (!Array.isArray(targets) || targets.length < 1 || targets.length > FIT_LIMITS.maxTargets) {
      return invalid("BAD_TARGETS", `targets count must be in [1, ${FIT_LIMITS.maxTargets}]`);
    }
    const tCount = targets.length;
    if (
      !targets.every(
        (t) => Array.isArray(t) && t.length === pointDim && t.every((v) => isFin(v))
      )
    ) {
      return invalid("BAD_TARGETS", `each target must be a finite vector of length ${pointDim}`);
    }
    if (!Array.isArray(init) || init.length !== paramDim || !init.every((v) => isFin(v))) {
      return invalid("BAD_INIT", `init must be a finite vector of length ${paramDim}`);
    }
    const bounds = spec.bounds ?? null;
    if (
      bounds !== null &&
      (!Array.isArray(bounds) ||
        bounds.length !== paramDim ||
        !bounds.every(
          (b) => Array.isArray(b) && b.length === 2 && b.every((v) => isFin(v)) && b[0]! <= b[1]!
        ))
    ) {
      return invalid("BAD_BOUNDS", `bounds must be [lo, hi] pairs for each of ${paramDim} parameters`);
    }
    if (bounds !== null) {
      for (let i = 0; i < paramDim; i++) {
        if (init[i]! < bounds[i]![0]! || init[i]! > bounds[i]![1]!) {
          return invalid("INIT_OUT_OF_BOUNDS", `init[${i}] outside bounds`);
        }
      }
    }

    const bound = staticCostBound(nodes, tCount, paramDim, pointDim, budget.maxIterations);

    let params: number[] = [...init];
    let lambda = 1e-3;
    let dualPasses = 0;
    let treeEvals = 0;
    let iterations = 0;
    let status: FieldFitResult["status"] = "MAX_ITER";
    let cond: number | null = null;

    const at = (t: readonly number[], prm: readonly number[]): number[] => [...t, ...prm];
    const residual = (prm: readonly number[]): number => {
      let s = 0;
      for (const t of targets) {
        const f = evalFieldTree(field, at(t, prm), totalDim) as number;
        treeEvals++;
        s += f * f;
      }
      return Math.sqrt(s / tCount);
    };
    const clampParams = (prm: readonly number[]): number[] =>
      bounds === null
        ? [...prm]
        : prm.map((v, i) => Math.min(bounds![i]![1]!, Math.max(bounds![i]![0]!, v)));

    let rms = residual(params);
    const rmsHistory: number[] = [rms];

    for (let it = 0; it < budget.maxIterations; it++) {
      // Budget gate BEFORE spending: the next Jacobian's cost is known exactly.
      const nextCost = tCount * (pointDim + paramDim);
      if (dualPasses + nextCost > budget.maxDualPasses) {
        status = "BUDGET_EXCEEDED";
        break;
      }
      iterations++;
      const jtj: number[][] = Array.from({ length: paramDim }, () => new Array<number>(paramDim).fill(0));
      const jtf: number[] = new Array<number>(paramDim).fill(0);
      for (const t of targets) {
        const a = at(t, params);
        dualPasses += a.length;
        const f = evalFieldTree(field, a, totalDim) as number;
        const g = fieldGradient(field, a, totalDim);
        for (let x = 0; x < paramDim; x++) {
          const gx = g[pointDim + x]!;
          jtf[x]! += gx * f;
          for (let y = 0; y < paramDim; y++) jtj[x]![y]! += gx * g[pointDim + y]!;
        }
      }
      cond = conditionOf(jtj);
      let accepted = false;
      for (let attempt = 0; attempt < FIT_LIMITS.dampingRetries; attempt++) {
        const damped: number[][] = jtj.map((row, i) =>
          row.map((v, j) => (i === j ? v + lambda * Math.max(jtj[i]![i]!, 1e-12) : v))
        );
        const delta = solve(damped, jtf.map((v) => -v));
        if (delta === null) {
          status = "SINGULAR";
          break;
        }
        const trial = clampParams(params.map((v, i) => v + delta[i]!));
        if (!trial.every(Number.isFinite)) {
          lambda *= 10;
          continue;
        }
        const trialRms = residual(trial);
        if (trialRms < rms) {
          params = trial;
          rms = trialRms;
          lambda = Math.max(lambda / 5, 1e-12);
          accepted = true;
          if (Math.hypot(...delta) < 1e-13) status = "CONVERGED";
          break;
        }
        lambda *= 10;
      }
      rmsHistory.push(rms);
      if (status === "CONVERGED" || rms < tol) {
        status = "CONVERGED";
        break;
      }
      if (!accepted) {
        // SINGULAR is sticky: a damped solve that pivoted to nothing must not be
        // re-labelled DEGENERATE/MAX_ITER (R6 drift, fixed here).
        if (status !== "SINGULAR") {
          status = cond !== null && cond > 1e10 ? "DEGENERATE" : "MAX_ITER";
        }
        break;
      }
    }
    const condBig = cond === null || cond > 1e10;
    if (status === "CONVERGED" && (cond === null || cond > 1e12)) status = "DEGENERATE";
    if (status === "MAX_ITER" && condBig) status = "DEGENERATE";

    return Object.freeze({
      contract: FIELD_FIT_CONTRACT,
      status,
      code: null,
      detail: null,
      params: Object.freeze(params),
      rms,
      toleranceClass: rms === null ? "none" : rms <= 1e-9 ? "rounding-level" : "approximate",
      condition: cond,
      iterations,
      dualPasses,
      treeEvals,
      costBound: bound,
      rmsHistory: Object.freeze(rmsHistory),
    });
  } catch (e) {
    if (e instanceof DataBoundaryError) {
      return invalid(e.code, String(e.message).slice(0, 200));
    }
    return invalid("ERROR", String(e).slice(0, 200));
  }
}
