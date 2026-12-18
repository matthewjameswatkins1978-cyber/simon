import { ResourceBudget } from "../core/budget.js";
import { check } from "../core/check_with_summary.js";
import { plan } from "../core/eval.js";
import { CheckedProgram, PlanResult, SimonValue } from "../core/types.js";
import { enumerateFiniteDomain, generateValue, mulberry32, shrinkCandidates } from "./generators.js";
import {
  DEFAULT_TEST_BUDGETS,
  OracleKind,
  TestBudgets,
  TestCaseReport,
  TestCaseSpec,
  TestSuiteReport,
  TestSuiteSpec,
  ValueExpectation,
} from "./types.js";

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b) || (a === 0 && b === 0)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  if (typeof a === "object" && typeof b === "object") {
    const ka = Object.keys(a as Record<string, unknown>);
    const kb = Object.keys(b as Record<string, unknown>);
    if (ka.length !== kb.length) return false;
    return ka.every(
      (k) =>
        Object.prototype.hasOwnProperty.call(b, k) &&
        deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])
    );
  }
  return false;
}

function extractObserved(planned: Extract<PlanResult, { ok: true }>): unknown {
  if (planned.state !== null) {
    return planned.actions.length === 0 ? planned.state : { state: planned.state, actions: planned.actions };
  }
  if (planned.actions.length === 1 && planned.actions[0]!.args.length === 1) {
    return planned.actions[0]!.args[0];
  }
  return planned.actions;
}

function checkExpectation(
  expect: ValueExpectation,
  checked: CheckedProgram,
  planned: PlanResult | null
): { readonly ok: boolean; readonly actual: unknown; readonly why: string; readonly whatNext: string[] } {
  if (expect.kind === "diagnostic") {
    const found = checked.diagnostics.some((d) => d.code === expect.code);
    return found
      ? { ok: true, actual: checked.diagnostics.map((d) => d.code), why: `Expected diagnostic '${expect.code}' observed.`, whatNext: [] }
      : {
          ok: false,
          actual: checked.diagnostics.map((d) => d.code),
          why: `Expected diagnostic '${expect.code}', but check() reported status '${checked.status}'.`,
          whatNext: ["Verify the test fixture triggers the intended static diagnostic."],
        };
  }
  if (!planned) {
    return {
      ok: false,
      actual: checked.diagnostics.map((d) => d.code),
      why: `Program failed static checking (${checked.status}) before plan().`,
      whatNext: checked.diagnostics.slice(0, 3).map((d) => d.message),
    };
  }
  if (expect.kind === "error") {
    if (!planned.ok && planned.error.code === expect.code) {
      return { ok: true, actual: planned.error.code, why: `Expected runtime error '${expect.code}' observed.`, whatNext: [] };
    }
    return {
      ok: false,
      actual: planned.ok ? extractObserved(planned) : planned.error.code,
      why: planned.ok
        ? `Expected error '${expect.code}', but plan() succeeded.`
        : `Expected error '${expect.code}', got '${planned.error.code}': ${planned.error.message}`,
      whatNext: ["Inspect the failing input boundary or error code."],
    };
  }
  if (!planned.ok) {
    return {
      ok: false,
      actual: planned.error,
      why: `plan() failed with ${planned.error.code}: ${planned.error.message}`,
      whatNext: ["Inspect the failing expression span and input bounds."],
    };
  }
  const actual = extractObserved(planned);
  switch (expect.kind) {
    case "equals":
      return deepEqual(actual, expect.value)
        ? { ok: true, actual, why: "Actual value matches expected value.", whatNext: [] }
        : {
            ok: false,
            actual,
            why: `Value mismatch: expected ${JSON.stringify(expect.value)}, got ${JSON.stringify(actual)}.`,
            whatNext: ["Compare the function output against the independent oracle or fixture."],
          };
    case "approx": {
      if (typeof actual !== "number" || !Number.isFinite(actual)) {
        return { ok: false, actual, why: `Expected finite number near ${expect.value}, got ${String(actual)}.`, whatNext: ["Ensure the target returns a finite num."] };
      }
      const diff = Math.abs(actual - expect.value);
      return diff <= expect.tolerance
        ? { ok: true, actual, why: `Within tolerance (${diff} <= ${expect.tolerance}).`, whatNext: [] }
        : {
            ok: false,
            actual,
            why: `Numeric value ${actual} differs from ${expect.value} by ${diff} (> ${expect.tolerance}).`,
            whatNext: ["Check floating-point rounding or formula coefficients."],
          };
    }
    case "actions": {
      if (planned.actions.length !== expect.actions.length) {
        return {
          ok: false,
          actual: planned.actions,
          why: `Expected ${expect.actions.length} actions, got ${planned.actions.length}.`,
          whatNext: ["Check handler action list construction and ordering."],
        };
      }
      for (let i = 0; i < expect.actions.length; i++) {
        const expA = expect.actions[i]!;
        const actA = planned.actions[i]!;
        if (actA.capability !== expA.capability || (expA.args !== undefined && !deepEqual(actA.args, expA.args))) {
          return {
            ok: false,
            actual: planned.actions,
            why: `Action[${i}] mismatch: expected ${expA.capability}${expA.args ? JSON.stringify(expA.args) : ""}, got ${actA.capability}${JSON.stringify(actA.args)}.`,
            whatNext: ["Verify capability name, argument values, and action ordering."],
          };
        }
      }
      return { ok: true, actual: planned.actions, why: "Planned action sequence matches expected contracts.", whatNext: [] };
    }
    case "predicate": {
      const res = expect.check({ state: planned.state, actions: planned.actions });
      return res === true
        ? { ok: true, actual, why: `Independent oracle predicate '${expect.description}' passed.`, whatNext: [] }
        : {
            ok: false,
            actual,
            why: typeof res === "string" ? res : `Independent oracle predicate '${expect.description}' failed.`,
            whatNext: ["Inspect the counterexample against the oracle invariant."],
          };
    }
  }
}

export function runTestSuite(
  suite: TestSuiteSpec,
  options: { readonly signal?: AbortSignal } = {}
): TestSuiteReport {
  const tStart = Date.now();
  const seed = suite.seed ?? 1;
  const budgets: TestBudgets = { ...DEFAULT_TEST_BUDGETS, ...suite.budgets };
  const suiteBudget = new ResourceBudget("testing_suite", {
    tests: budgets.maxTests,
    results: budgets.maxRetainedResults,
  });
  const genBudget = new ResourceBudget("testing_generator", {
    nodes: budgets.maxGeneratedNodes,
  });

  const checkedCache = new Map<string, CheckedProgram>();
  const getChecked = (src: string): CheckedProgram => {
    let cp = checkedCache.get(src);
    if (!cp) {
      cp = check(src, suite.context);
      checkedCache.set(src, cp);
    }
    return cp;
  };

  const results: TestCaseReport[] = [];
  let passed = 0;
  let failed = 0;
  let exhausted = 0;
  let cancelled = 0;
  let omittedResults = 0;

  const record = (r: TestCaseReport) => {
    if (r.status === "passed") passed++;
    else if (r.status === "failed") failed++;
    else if (r.status === "exhausted") exhausted++;
    else cancelled++;
    if (suiteBudget.charge("results", 1).ok) {
      results.push(r);
    } else {
      omittedResults++;
    }
  };

  // 1. Named test cases
  for (const tc of suite.cases ?? []) {
    const tcStart = Date.now();
    if (options.signal?.aborted) {
      record({
        id: tc.id,
        name: tc.name,
        kind: "case",
        status: "cancelled",
        oracleKind: tc.expect.kind === "predicate" ? "independent_oracle" : tc.oracleKind ?? "explicit_expected",
        revision: "cancelled",
        what: `Test '${tc.name}' cancelled before execution.`,
        why: "AbortSignal was triggered.",
        whatNext: ["Re-run without cancellation."],
        elapsedMs: Date.now() - tcStart,
      });
      continue;
    }
    if (!suiteBudget.charge("tests", 1).ok) {
      record({
        id: tc.id,
        name: tc.name,
        kind: "case",
        status: "exhausted",
        oracleKind: tc.oracleKind ?? "explicit_expected",
        revision: "budget_exhausted",
        what: `Test '${tc.name}' skipped: maxTests (${budgets.maxTests}) exhausted.`,
        why: suiteBudget.reason ?? "Test budget exhausted.",
        whatNext: ["Increase budgets.maxTests or split the suite."],
        elapsedMs: Date.now() - tcStart,
      });
      continue;
    }
    const src = tc.source ?? suite.source;
    if (!src) {
      record({
        id: tc.id,
        name: tc.name,
        kind: "case",
        status: "failed",
        oracleKind: tc.oracleKind ?? "explicit_expected",
        revision: "missing_source",
        what: `Test '${tc.name}' has no Simon source.`,
        why: "Neither TestCaseSpec.source nor TestSuiteSpec.source was provided.",
        whatNext: ["Provide Simon source on the test case or suite."],
        elapsedMs: Date.now() - tcStart,
      });
      continue;
    }
    const cp = getChecked(src);
    const planned =
      cp.status === "valid" && tc.expect.kind !== "diagnostic"
        ? plan(cp, tc.event ?? "init", tc.payload ?? {}, tc.state ?? null)
        : null;
    const verdict = checkExpectation(tc.expect, cp, planned);
    const firstDiag = cp.diagnostics[0];
    const whereSpan = planned && !planned.ok && planned.error.span ? planned.error.span : firstDiag?.span;
    record({
      id: tc.id,
      name: tc.name,
      kind: "case",
      status: verdict.ok ? "passed" : "failed",
      oracleKind: tc.expect.kind === "predicate" ? "independent_oracle" : tc.oracleKind ?? "explicit_expected",
      revision: cp.revision,
      what: verdict.ok ? `Passed: ${tc.name}` : `Failed: ${tc.name}`,
      why: verdict.why,
      ...(whereSpan ? { where: whereSpan } : {}),
      whatNext: verdict.whatNext,
      ...(tc.expect.kind === "equals" || tc.expect.kind === "approx" ? { expected: tc.expect.value } : {}),
      actual: verdict.actual,
      diagnosticCodes: cp.diagnostics.slice(0, budgets.maxDiagnosticsPerReport).map((d) => d.code),
      ...(planned ? { metrics: planned.metrics } : {}),
      elapsedMs: Date.now() - tcStart,
    });
  }

  // 2. Property tests (seeded or finite-domain exhaustive)
  for (const prop of suite.properties ?? []) {
    const pStart = Date.now();
    if (options.signal?.aborted) {
      record({
        id: prop.id,
        name: prop.name,
        kind: "property",
        status: "cancelled",
        oracleKind: "verified_property",
        revision: "cancelled",
        what: `Property '${prop.name}' cancelled.`,
        why: "AbortSignal was triggered.",
        whatNext: ["Re-run without cancellation."],
        seed,
        elapsedMs: Date.now() - pStart,
      });
      continue;
    }
    if (!suiteBudget.charge("tests", 1).ok) {
      record({
        id: prop.id,
        name: prop.name,
        kind: "property",
        status: "exhausted",
        oracleKind: "verified_property",
        revision: "budget_exhausted",
        what: `Property '${prop.name}' skipped: maxTests (${budgets.maxTests}) exhausted.`,
        why: suiteBudget.reason ?? "Test budget exhausted.",
        whatNext: ["Increase budgets.maxTests."],
        seed,
        elapsedMs: Date.now() - pStart,
      });
      continue;
    }
    const src = prop.source ?? suite.source ?? "";
    const cp = getChecked(src);
    if (cp.status !== "valid") {
      record({
        id: prop.id,
        name: prop.name,
        kind: "property",
        status: "failed",
        oracleKind: "verified_property",
        revision: cp.revision,
        what: `Property '${prop.name}' program failed static checking.`,
        why: cp.diagnostics.map((d) => d.message).join("; ") || `Program status '${cp.status}'`,
        ...(cp.diagnostics[0]?.span ? { where: cp.diagnostics[0].span } : {}),
        whatNext: ["Fix static errors or unresolved holes before running property trials."],
        diagnosticCodes: cp.diagnostics.slice(0, budgets.maxDiagnosticsPerReport).map((d) => d.code),
        seed,
        elapsedMs: Date.now() - pStart,
      });
      continue;
    }

    const trialCap = Math.min(prop.trials ?? budgets.maxTrialsPerProperty, budgets.maxTrialsPerProperty);
    const enumRes = prop.exhaustive ? enumerateFiniteDomain(prop.generator, trialCap) : { complete: false, values: [] };
    const exhaustiveComplete = enumRes.complete;
    const oracleKind: OracleKind = exhaustiveComplete ? "exhaustive_domain" : "verified_property";
    const rng = mulberry32(seed);

    const evalPropInput = (val: SimonValue) => {
      const planned = plan(cp, prop.event ?? "init", val, prop.state ?? null);
      const outcome = planned.ok
        ? { ok: true, state: planned.state, actions: planned.actions }
        : { ok: false, errorCode: planned.error.code };
      let ok = false;
      let failMsg = "";
      if (typeof prop.invariant === "function") {
        const res = prop.invariant(val, outcome);
        ok = res === true;
        if (typeof res === "string") failMsg = res;
      } else {
        if (!planned.ok) {
          ok = false;
          failMsg = `${planned.error.code}: ${planned.error.message}`;
        } else if (prop.invariant === "true") {
          const obs = extractObserved(planned);
          ok = obs === true;
          if (!ok) failMsg = `Expected true, got ${JSON.stringify(obs)}`;
        } else {
          ok = true;
        }
      }
      return { ok, failMsg, planned };
    };

    let attempts = 0;
    let failedInput: unknown = undefined;
    let failReason = "";
    let failPlan: PlanResult | null = null;
    let wasCancelled = false;
    let wasExhausted = false;

    const totalIterations = exhaustiveComplete ? enumRes.values.length : trialCap;
    for (let i = 0; i < totalIterations; i++) {
      if (options.signal?.aborted) {
        wasCancelled = true;
        break;
      }
      let cand: unknown;
      if (exhaustiveComplete) {
        cand = enumRes.values[i]!;
      } else {
        if (genBudget.isExhausted) {
          wasExhausted = true;
          break;
        }
        cand = generateValue(prop.generator, rng, genBudget);
        if (genBudget.isExhausted) {
          wasExhausted = true;
          break;
        }
      }
      attempts++;
      const res = evalPropInput(cand as SimonValue);
      if (!res.ok) {
        failedInput = cand;
        failReason = res.failMsg || `Property '${prop.invariantDescription ?? prop.name}' violated.`;
        failPlan = res.planned;
        break;
      }
    }

    if (wasCancelled) {
      record({
        id: prop.id,
        name: prop.name,
        kind: "property",
        status: "cancelled",
        oracleKind,
        revision: cp.revision,
        what: `Property '${prop.name}' cancelled after ${attempts} attempts.`,
        why: "AbortSignal was triggered.",
        whatNext: ["Re-run with the same seed to resume reproducibility."],
        seed,
        attempts,
        exhaustiveComplete,
        elapsedMs: Date.now() - pStart,
      });
      continue;
    }

    if (wasExhausted && failedInput === undefined) {
      record({
        id: prop.id,
        name: prop.name,
        kind: "property",
        status: "exhausted",
        oracleKind,
        revision: cp.revision,
        what: `Property '${prop.name}' stopped after ${attempts} attempts: generator budget exhausted.`,
        why: genBudget.reason ?? "Generator node budget exhausted.",
        whatNext: ["Increase budgets.maxGeneratedNodes or narrow generator bounds."],
        seed,
        attempts,
        exhaustiveComplete: false,
        elapsedMs: Date.now() - pStart,
      });
      continue;
    }

    if (failedInput !== undefined) {
      // Bounded deterministic shrinking (reduced != mathematically minimal)
      let current: unknown = failedInput;
      let shrinkSteps = 0;
      while (shrinkSteps < budgets.maxShrinkSteps && !options.signal?.aborted) {
        const cands = shrinkCandidates(prop.generator, current, 16);
        let improved = false;
        for (const c of cands) {
          if (shrinkSteps >= budgets.maxShrinkSteps) break;
          shrinkSteps++;
          const r = evalPropInput(c as SimonValue);
          if (!r.ok) {
            current = c;
            failReason = r.failMsg || failReason;
            failPlan = r.planned;
            improved = true;
            break;
          }
        }
        if (!improved) break;
      }
      record({
        id: prop.id,
        name: prop.name,
        kind: "property",
        status: "failed",
        oracleKind,
        revision: cp.revision,
        what: `Property '${prop.name}' failed on attempt ${attempts} (seed ${seed}).`,
        why: failReason,
        ...(failPlan && !failPlan.ok && failPlan.error.span ? { where: failPlan.error.span } : {}),
        whatNext: [
          `Reproduce with --seed ${seed} and reduced counterexample: ${JSON.stringify(current)}.`,
          "Note: reduced counterexample is shrunk within bounded steps and may not be mathematically minimal.",
        ],
        seed,
        attempts,
        exhaustiveComplete,
        originalCounterexample: failedInput,
        reducedCounterexample: current,
        shrinkSteps,
        ...(failPlan ? { metrics: failPlan.metrics } : {}),
        elapsedMs: Date.now() - pStart,
      });
    } else {
      record({
        id: prop.id,
        name: prop.name,
        kind: "property",
        status: "passed",
        oracleKind,
        revision: cp.revision,
        what: exhaustiveComplete
          ? `Exhaustively verified '${prop.name}' across all ${attempts} finite domain values.`
          : `Passed ${attempts} seeded trials for '${prop.name}' (seed ${seed}; random sampling is not a mathematical proof).`,
        why: exhaustiveComplete ? "All finite domain values satisfied the property." : "No counterexample found within bounded trials.",
        whatNext: [],
        seed,
        attempts,
        exhaustiveComplete,
        elapsedMs: Date.now() - pStart,
      });
    }
  }

  // 3. Bounded state-machine tests (with optional deterministic replay verification)
  for (const sm of suite.stateMachines ?? []) {
    const smStart = Date.now();
    if (options.signal?.aborted) {
      record({
        id: sm.id,
        name: sm.name,
        kind: "state_machine",
        status: "cancelled",
        oracleKind: "verified_property",
        revision: "cancelled",
        what: `State machine '${sm.name}' cancelled.`,
        why: "AbortSignal was triggered.",
        whatNext: [],
        elapsedMs: Date.now() - smStart,
      });
      continue;
    }
    if (!suiteBudget.charge("tests", 1).ok) {
      record({
        id: sm.id,
        name: sm.name,
        kind: "state_machine",
        status: "exhausted",
        oracleKind: "verified_property",
        revision: "budget_exhausted",
        what: `State machine '${sm.name}' skipped: maxTests exhausted.`,
        why: suiteBudget.reason ?? "Test budget exhausted.",
        whatNext: ["Increase budgets.maxTests."],
        elapsedMs: Date.now() - smStart,
      });
      continue;
    }
    const src = sm.source ?? suite.source ?? "";
    const cp = getChecked(src);
    if (cp.status !== "valid") {
      record({
        id: sm.id,
        name: sm.name,
        kind: "state_machine",
        status: "failed",
        oracleKind: "verified_property",
        revision: cp.revision,
        what: `State machine '${sm.name}' failed static checking.`,
        why: cp.diagnostics.map((d) => d.message).join("; "),
        whatNext: ["Fix static diagnostics before running state transitions."],
        elapsedMs: Date.now() - smStart,
      });
      continue;
    }

    const runTrace = (): {
      readonly ok: boolean;
      readonly finalState: unknown;
      readonly failStep?: number;
      readonly why: string;
      readonly whatNext: string[];
      readonly lastPlan?: PlanResult;
    } => {
      let curState = sm.initialState;
      let lastPlan: PlanResult | undefined;
      for (let i = 0; i < sm.steps.length; i++) {
        const st = sm.steps[i]!;
        const p = plan(cp, st.event, st.payload, curState);
        lastPlan = p;
        if (st.expect) {
          const v = checkExpectation(st.expect, cp, p);
          if (!v.ok) {
            return { ok: false, finalState: curState, failStep: i, why: `Step ${i} (${st.event}): ${v.why}`, whatNext: v.whatNext, lastPlan: p };
          }
          if (p.ok) curState = p.state;
          continue;
        }
        if (!p.ok) {
          return { ok: false, finalState: curState, failStep: i, why: `Step ${i} (${st.event}) failed: ${p.error.code} - ${p.error.message}`, whatNext: ["Check handler transition preconditions."], lastPlan: p };
        }
        curState = p.state;
        if (sm.invariant) {
          const inv = sm.invariant(curState, i, p.actions);
          if (inv !== true) {
            return {
              ok: false,
              finalState: curState,
              failStep: i,
              why: typeof inv === "string" ? inv : `State invariant violated at step ${i}.`,
              whatNext: ["Inspect state transition and invariant at the failing step."],
              lastPlan: p,
            };
          }
        }
      }
      return { ok: true, finalState: curState, why: `All ${sm.steps.length} transitions satisfied contracts.`, whatNext: [], lastPlan };
    };

    const run1 = runTrace();
    if (!run1.ok) {
      record({
        id: sm.id,
        name: sm.name,
        kind: "state_machine",
        status: "failed",
        oracleKind: "verified_property",
        revision: cp.revision,
        what: `State machine '${sm.name}' failed at step ${run1.failStep}.`,
        why: run1.why,
        whatNext: run1.whatNext,
        actual: run1.finalState,
        attempts: sm.steps.length,
        elapsedMs: Date.now() - smStart,
      });
      continue;
    }

    if (sm.verifyDeterministicReplay) {
      const run2 = runTrace();
      if (!run2.ok || !deepEqual(run1.finalState, run2.finalState)) {
        record({
          id: sm.id,
          name: sm.name,
          kind: "state_machine",
          status: "failed",
          oracleKind: "verified_property",
          revision: cp.revision,
          what: `State machine '${sm.name}' replay non-determinism detected.`,
          why: `Replay state ${JSON.stringify(run2.finalState)} differs from initial run ${JSON.stringify(run1.finalState)}.`,
          whatNext: ["Verify deterministic state transitions and pure inputs."],
          elapsedMs: Date.now() - smStart,
        });
        continue;
      }
    }

    record({
      id: sm.id,
      name: sm.name,
      kind: "state_machine",
      status: "passed",
      oracleKind: "verified_property",
      revision: cp.revision,
      what: `Passed state machine '${sm.name}' (${sm.steps.length} steps${sm.verifyDeterministicReplay ? ", replay verified" : ""}).`,
      why: run1.why,
      whatNext: [],
      actual: run1.finalState,
      attempts: sm.steps.length,
      ...(run1.lastPlan ? { metrics: run1.lastPlan.metrics } : {}),
      elapsedMs: Date.now() - smStart,
    });
  }

  const overallStatus =
    cancelled > 0
      ? "cancelled"
      : failed > 0
        ? "failed"
        : exhausted > 0
          ? "exhausted"
          : "passed";

  return {
    suiteName: suite.name,
    seed,
    status: overallStatus,
    total: passed + failed + exhausted + cancelled,
    passed,
    failed,
    exhausted,
    cancelled,
    omittedResults,
    results,
    untestedNotice:
      "Tests inspect pure plans without executing host side effects. Non-exhaustive property trials demonstrate absence of counterexamples within bounded seeds, not universal proof.",
    elapsedMs: Date.now() - tStart,
  };
}

export function formatTestReportHuman(report: TestSuiteReport): string {
  const lines: string[] = [
    `Simon Says: Suite '${report.suiteName}' ${report.status.toUpperCase()} (${report.passed}/${report.total} passed, seed=${report.seed}, ${report.elapsedMs}ms)`,
  ];
  for (const r of report.results) {
    const tag = r.status.toUpperCase();
    lines.push(`  [${tag}] ${r.id} (${r.oracleKind}): ${r.what}`);
    if (r.status !== "passed") {
      lines.push(`    WHY: ${r.why}`);
      if (r.where) {
        lines.push(`    WHERE: ${r.where.moduleId ?? "<main>"}:${r.where.line}:${r.where.col}`);
      }
      if (r.reducedCounterexample !== undefined) {
        lines.push(`    COUNTEREXAMPLE: ${JSON.stringify(r.reducedCounterexample)} (original=${JSON.stringify(r.originalCounterexample)}, shrinkSteps=${r.shrinkSteps ?? 0})`);
      }
      if (r.whatNext.length > 0) {
        lines.push(`    WHAT NEXT: ${r.whatNext.join(" | ")}`);
      }
    }
  }
  lines.push(`Note: ${report.untestedNotice}`);
  return lines.join("\n");
}

export function formatTestReportJson(report: TestSuiteReport): string {
  return JSON.stringify(report, null, 2);
}
