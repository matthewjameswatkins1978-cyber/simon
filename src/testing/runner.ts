import { ResourceBudget } from "../core/budget.js";
import { check } from "../core/check_with_summary.js";
import { utf8ByteLength } from "../core/data.js";
import { plan } from "../core/eval.js";
import { CheckedProgram, PlanResult, SimonValue } from "../core/types.js";
import { SUPPORTED_DECLARATIVE_INVARIANTS, validateExpectationSpec, validateTestSuiteSpec } from "./describe.js";
import {
  enumerateFiniteDomain,
  generateValue,
  mulberry32,
  shrinkCandidates,
  validateGeneratorSpec,
} from "./generators.js";
import {
  DEFAULT_TEST_BUDGETS,
  DeclarativeInvariant,
  OracleKind,
  StateTraceEntry,
  TestBudgets,
  TestCaseReport,
  TestStatus,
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
  if (Array.isArray(a) !== Array.isArray(b)) return false;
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
    default:
      return {
        ok: false,
        actual,
        why: `Unsupported expectation kind '${String((expect as { kind?: unknown }).kind)}'.`,
        whatNext: ["Use a supported expectation kind from describeTestingCapabilities()."],
      };
  }
}

export function compareExecutionTraces(
  a: readonly StateTraceEntry[],
  b: readonly StateTraceEntry[]
): { readonly equal: boolean; readonly mismatchStep?: number; readonly reason?: string } {
  if (a.length !== b.length) {
    return {
      equal: false,
      mismatchStep: Math.min(a.length, b.length),
      reason: `Trace length differs (${a.length} vs ${b.length}).`,
    };
  }
  for (let i = 0; i < a.length; i++) {
    const sa = a[i]!;
    const sb = b[i]!;
    if (sa.event !== sb.event) {
      return { equal: false, mismatchStep: i, reason: `Step ${i} event differs ('${sa.event}' vs '${sb.event}').` };
    }
    if (sa.ok !== sb.ok) {
      return { equal: false, mismatchStep: i, reason: `Step ${i} outcome status differs (${sa.ok} vs ${sb.ok}).` };
    }
    if (sa.errorCode !== sb.errorCode) {
      return {
        equal: false,
        mismatchStep: i,
        reason: `Step ${i} errorCode differs ('${String(sa.errorCode)}' vs '${String(sb.errorCode)}').`,
      };
    }
    if (!deepEqual(sa.state, sb.state)) {
      return {
        equal: false,
        mismatchStep: i,
        reason: `Step ${i} state differs (${JSON.stringify(sa.state)} vs ${JSON.stringify(sb.state)}).`,
      };
    }
    if (!deepEqual(sa.actions ?? [], sb.actions ?? [])) {
      return {
        equal: false,
        mismatchStep: i,
        reason: `Step ${i} planned actions differ (${JSON.stringify(sa.actions)} vs ${JSON.stringify(sb.actions)}).`,
      };
    }
  }
  return { equal: true };
}

export function runTestSuite(
  suite: TestSuiteSpec,
  options: { readonly signal?: AbortSignal } = {}
): TestSuiteReport {
  const tStart = Date.now();
  const suiteIssues = validateTestSuiteSpec(suite);
  const fatalSuiteIssue = suiteIssues.find(
    (iss) =>
      iss.path === "suite" ||
      iss.path === "suite.context" ||
      iss.path === "suite.seed" ||
      iss.path === "suite.budgets" ||
      iss.path.startsWith("suite.budgets.") ||
      iss.path === "suite.cases" ||
      iss.path === "suite.properties" ||
      iss.path === "suite.stateMachines"
  );
  if (fatalSuiteIssue) {
    return {
      suiteName: typeof suite?.name === "string" ? suite.name : "<invalid>",
      seed: typeof suite?.seed === "number" && Number.isSafeInteger(suite.seed) ? suite.seed : 1,
      status: "invalid_spec",
      total: 1,
      passed: 0,
      failed: 0,
      invalidSpec: 1,
      exhausted: 0,
      cancelled: 0,
      untested: 0,
      omittedResults: 0,
      results: [
        {
          id: "suite_spec",
          name: "Suite specification validation",
          kind: "case",
          status: "invalid_spec",
          oracleKind: "explicit_expected",
          revision: "invalid_spec",
          what: fatalSuiteIssue.what,
          why: fatalSuiteIssue.why,
          whatNext: fatalSuiteIssue.whatNext,
          elapsedMs: Date.now() - tStart,
        },
      ],
      untestedNotice:
        "Tests inspect pure plans without executing host side effects. Suite specification was invalid.",
      elapsedMs: Date.now() - tStart,
    };
  }

  const seed = suite.seed ?? 1;
  const budgets: TestBudgets = { ...DEFAULT_TEST_BUDGETS, ...suite.budgets };
  const suiteBudget = new ResourceBudget("testing_suite", {
    tests: budgets.maxTests,
    results: budgets.maxRetainedResults,
    executions: budgets.maxExecutions,
    reportBytes: budgets.maxReportBytes,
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

  type ExecOutcome =
    | { readonly kind: "planned"; readonly planned: PlanResult }
    | { readonly kind: "cancelled" }
    | { readonly kind: "exhausted"; readonly reason: string };

  const executePlan = (cp: CheckedProgram, event: string, payload: unknown, state: unknown): ExecOutcome => {
    if (options.signal?.aborted) return { kind: "cancelled" };
    const charge = suiteBudget.charge("executions", 1);
    if (!charge.ok) {
      return { kind: "exhausted", reason: charge.reason ?? `Execution budget (${budgets.maxExecutions}) exhausted.` };
    }
    return { kind: "planned", planned: plan(cp, event, payload, state) };
  };

  const results: TestCaseReport[] = [];
  let passed = 0;
  let failed = 0;
  let invalidSpec = 0;
  let exhausted = 0;
  let cancelled = 0;
  let untested = 0;
  let omittedResults = 0;

  const record = (r: TestCaseReport) => {
    if (r.status === "passed") passed++;
    else if (r.status === "failed") failed++;
    else if (r.status === "invalid_spec") invalidSpec++;
    else if (r.status === "exhausted") exhausted++;
    else if (r.status === "cancelled") cancelled++;
    else untested++;
    const reportBytes = utf8ByteLength(JSON.stringify(r));
    if (suiteBudget.charge("results", 1).ok && suiteBudget.charge("reportBytes", reportBytes).ok) {
      results.push(r);
    } else {
      omittedResults++;
    }
  };

  // 1. Named test cases
  for (let tcIdx = 0; tcIdx < (suite.cases ?? []).length; tcIdx++) {
    const tc = suite.cases![tcIdx]!;
    const tcStart = Date.now();
    const tcObj = tc as unknown as Record<string, unknown>;
    const tcId = typeof tcObj?.id === "string" && tcObj.id.length > 0 ? tcObj.id : `case_${tcIdx}`;
    const tcName = typeof tcObj?.name === "string" && tcObj.name.length > 0 ? tcObj.name : tcId;
    const expectIssues = tcObj && typeof tcObj === "object" && !Array.isArray(tcObj)
      ? validateExpectationSpec(tcObj.expect, `suite.cases[${tcIdx}].expect`)
      : [{ path: `suite.cases[${tcIdx}]`, what: "Invalid test case entry.", why: "Test case must be a plain object.", whatNext: ["Provide a valid TestCaseSpec object."] }];
    if (expectIssues.length > 0 || typeof tcObj?.id !== "string" || tcObj.id.length === 0 || typeof tcObj?.name !== "string" || tcObj.name.length === 0) {
      const first = expectIssues[0] ?? {
        what: "Invalid test case metadata.",
        why: "Test case must have non-empty string id and name.",
        whatNext: ["Provide non-empty id and name."],
      };
      record({
        id: tcId,
        name: tcName,
        kind: "case",
        status: "invalid_spec",
        oracleKind: "explicit_expected",
        revision: "invalid_spec",
        what: first.what,
        why: first.why,
        whatNext: first.whatNext,
        elapsedMs: Date.now() - tcStart,
      });
      continue;
    }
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
    let planned: PlanResult | null = null;
    if (cp.status === "valid" && tc.expect.kind !== "diagnostic") {
      const exec = executePlan(cp, tc.event ?? "init", tc.payload ?? {}, tc.state ?? null);
      if (exec.kind === "cancelled") {
        record({
          id: tc.id,
          name: tc.name,
          kind: "case",
          status: "cancelled",
          oracleKind: tc.expect.kind === "predicate" ? "independent_oracle" : tc.oracleKind ?? "explicit_expected",
          revision: cp.revision,
          what: `Test '${tc.name}' cancelled.`,
          why: "AbortSignal was triggered.",
          whatNext: ["Re-run without cancellation."],
          elapsedMs: Date.now() - tcStart,
        });
        continue;
      }
      if (exec.kind === "exhausted") {
        record({
          id: tc.id,
          name: tc.name,
          kind: "case",
          status: "exhausted",
          oracleKind: tc.expect.kind === "predicate" ? "independent_oracle" : tc.oracleKind ?? "explicit_expected",
          revision: cp.revision,
          what: `Test '${tc.name}' skipped: execution budget exhausted.`,
          why: exec.reason,
          whatNext: ["Increase budgets.maxExecutions or split the suite."],
          elapsedMs: Date.now() - tcStart,
        });
        continue;
      }
      planned = exec.planned;
    }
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
  for (let propIdx = 0; propIdx < (suite.properties ?? []).length; propIdx++) {
    const prop = suite.properties![propIdx]!;
    const pStart = Date.now();
    const propObj = prop as unknown as Record<string, unknown>;
    const propId = typeof propObj?.id === "string" && propObj.id.length > 0 ? propObj.id : `prop_${propIdx}`;
    const propName = typeof propObj?.name === "string" && propObj.name.length > 0 ? propObj.name : propId;
    if (!propObj || typeof propObj !== "object" || Array.isArray(propObj) || typeof propObj.id !== "string" || propObj.id.length === 0 || typeof propObj.name !== "string" || propObj.name.length === 0) {
      record({
        id: propId,
        name: propName,
        kind: "property",
        status: "invalid_spec",
        oracleKind: "verified_property",
        revision: "invalid_spec",
        what: "Invalid property test entry.",
        why: "Property test must be a plain object with non-empty string id and name.",
        whatNext: ["Provide a valid PropertyTestSpec object."],
        seed,
        elapsedMs: Date.now() - pStart,
      });
      continue;
    }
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

    if (prop.trials !== undefined && (!Number.isSafeInteger(prop.trials) || prop.trials < 1)) {
      record({
        id: prop.id,
        name: prop.name,
        kind: "property",
        status: "invalid_spec",
        oracleKind: "verified_property",
        revision: cp.revision,
        what: `Property '${prop.name}' has invalid trial count (${String(prop.trials)}).`,
        why: "Zero or negative trial counts do not verify a property; trials must be a safe integer >= 1.",
        whatNext: ["Set trials to a positive safe integer (e.g. 50)."],
        seed,
        elapsedMs: Date.now() - pStart,
      });
      continue;
    }

    if (
      typeof prop.invariant === "string" &&
      !SUPPORTED_DECLARATIVE_INVARIANTS.includes(prop.invariant as DeclarativeInvariant)
    ) {
      record({
        id: prop.id,
        name: prop.name,
        kind: "property",
        status: "invalid_spec",
        oracleKind: "verified_property",
        revision: cp.revision,
        what: `Property '${prop.name}' specifies unknown invariant '${prop.invariant}'.`,
        why: `Unrecognized declarative invariant '${prop.invariant}'. Supported invariants: ${SUPPORTED_DECLARATIVE_INVARIANTS.join(", ")}.`,
        whatNext: ["Use a supported declarative invariant or a trusted host callback."],
        seed,
        elapsedMs: Date.now() - pStart,
      });
      continue;
    }

    const genValid = validateGeneratorSpec(prop.generator);
    if (!genValid.ok) {
      record({
        id: prop.id,
        name: prop.name,
        kind: "property",
        status: "invalid_spec",
        oracleKind: "verified_property",
        revision: cp.revision,
        what: `Property '${prop.name}' has invalid generator: ${genValid.what}`,
        why: genValid.why,
        whatNext: genValid.whatNext,
        seed,
        elapsedMs: Date.now() - pStart,
      });
      continue;
    }

    const trialCap = Math.min(prop.trials ?? budgets.maxTrialsPerProperty, budgets.maxTrialsPerProperty);
    if (trialCap < 1) {
      record({
        id: prop.id,
        name: prop.name,
        kind: "property",
        status: "invalid_spec",
        oracleKind: "verified_property",
        revision: cp.revision,
        what: `Property '${prop.name}' has effective trial cap ${trialCap} (< 1).`,
        why: "maxTrialsPerProperty must be >= 1 to verify a property.",
        whatNext: ["Increase budgets.maxTrialsPerProperty to at least 1."],
        seed,
        elapsedMs: Date.now() - pStart,
      });
      continue;
    }

    let enumValues: readonly SimonValue[] = [];
    let exhaustiveComplete = false;
    if (prop.exhaustive) {
      const enumRes = enumerateFiniteDomain(prop.generator, trialCap, genBudget, options.signal);
      if (enumRes.status === "cancelled") {
        record({
          id: prop.id,
          name: prop.name,
          kind: "property",
          status: "cancelled",
          oracleKind: "exhaustive_domain",
          revision: cp.revision,
          what: `Property '${prop.name}' cancelled during finite-domain enumeration.`,
          why: enumRes.reason ?? "AbortSignal was triggered.",
          whatNext: ["Re-run without cancellation."],
          seed,
          exhaustiveComplete: false,
          elapsedMs: Date.now() - pStart,
        });
        continue;
      }
      if (enumRes.status === "invalid_spec" || enumRes.status === "not_finite") {
        record({
          id: prop.id,
          name: prop.name,
          kind: "property",
          status: "invalid_spec",
          oracleKind: "exhaustive_domain",
          revision: cp.revision,
          what: `Property '${prop.name}' requested exhaustive check on unsupported domain.`,
          why: enumRes.reason ?? "Generator domain cannot be exhaustively enumerated.",
          whatNext: ["Remove exhaustive: true or use a finite generator (bool, int, oneOf, finite record/variant)."],
          seed,
          exhaustiveComplete: false,
          elapsedMs: Date.now() - pStart,
        });
        continue;
      }
      if (enumRes.status === "too_large" || enumRes.status === "exhausted") {
        record({
          id: prop.id,
          name: prop.name,
          kind: "property",
          status: "exhausted",
          oracleKind: "exhaustive_domain",
          revision: cp.revision,
          what: `Property '${prop.name}' exhaustive enumeration exceeded bounds.`,
          why: enumRes.reason ?? "Domain size or resource budget exceeded.",
          whatNext: ["Narrow generator bounds, increase trials/budgets, or use sampled property trials."],
          seed,
          exhaustiveComplete: false,
          elapsedMs: Date.now() - pStart,
        });
        continue;
      }
      enumValues = enumRes.values;
      exhaustiveComplete = true;
    }
    const oracleKind: OracleKind = exhaustiveComplete ? "exhaustive_domain" : "verified_property";
    const rng = mulberry32(seed);

    const evalPropInput = (
      val: SimonValue
    ):
      | { readonly kind: "cancelled" }
      | { readonly kind: "exhausted"; readonly reason: string }
      | { readonly kind: "done"; readonly ok: boolean; readonly failMsg: string; readonly planned: PlanResult } => {
      const exec = executePlan(cp, prop.event ?? "init", val, prop.state ?? null);
      if (exec.kind === "cancelled") return { kind: "cancelled" };
      if (exec.kind === "exhausted") return { kind: "exhausted", reason: exec.reason };
      const planned = exec.planned;
      const outcome = planned.ok
        ? { ok: true, state: planned.state, actions: planned.actions }
        : { ok: false, errorCode: planned.error.code };
      let ok = false;
      let failMsg = "";
      if (typeof prop.invariant === "function") {
        const res = prop.invariant(val, outcome);
        ok = res === true;
        if (!ok) failMsg = typeof res === "string" ? res : `Invariant '${prop.invariantDescription ?? prop.name}' returned false.`;
      } else if (!planned.ok) {
        ok = false;
        failMsg = `${planned.error.code}: ${planned.error.message}`;
      } else {
        const obs = extractObserved(planned);
        switch (prop.invariant as DeclarativeInvariant) {
          case "no_error":
            ok = true;
            break;
          case "true":
            ok = obs === true;
            if (!ok) failMsg = `Expected true, got ${JSON.stringify(obs)}`;
            break;
          case "false":
            ok = obs === false;
            if (!ok) failMsg = `Expected false, got ${JSON.stringify(obs)}`;
            break;
          case "non_negative_num":
            ok = typeof obs === "number" && Number.isFinite(obs) && obs >= 0;
            if (!ok) failMsg = `Expected finite number >= 0, got ${JSON.stringify(obs)}`;
            break;
          case "finite_num":
            ok = typeof obs === "number" && Number.isFinite(obs);
            if (!ok) failMsg = `Expected finite number, got ${JSON.stringify(obs)}`;
            break;
          case "non_empty_text":
            ok = typeof obs === "string" && obs.length > 0;
            if (!ok) failMsg = `Expected non-empty text, got ${JSON.stringify(obs)}`;
            break;
          case "non_empty_list":
            ok = Array.isArray(obs) && obs.length > 0;
            if (!ok) failMsg = `Expected non-empty list, got ${JSON.stringify(obs)}`;
            break;
        }
      }
      return { kind: "done", ok, failMsg, planned };
    };

    let attempts = 0;
    let failedInput: unknown = undefined;
    let failReason = "";
    let failPlan: PlanResult | null = null;
    let wasCancelled = false;
    let wasExhausted = false;
    let exhaustedReason = "";

    const totalIterations = exhaustiveComplete ? enumValues.length : trialCap;
    for (let i = 0; i < totalIterations; i++) {
      if (options.signal?.aborted) {
        wasCancelled = true;
        break;
      }
      let cand: unknown;
      if (exhaustiveComplete) {
        cand = enumValues[i]!;
      } else {
        if (genBudget.isExhausted) {
          wasExhausted = true;
          exhaustedReason = genBudget.reason ?? "Generator node budget exhausted.";
          break;
        }
        cand = generateValue(prop.generator, rng, genBudget);
        if (genBudget.isExhausted) {
          wasExhausted = true;
          exhaustedReason = genBudget.reason ?? "Generator node budget exhausted.";
          break;
        }
      }
      attempts++;
      const res = evalPropInput(cand as SimonValue);
      if (res.kind === "cancelled") {
        wasCancelled = true;
        break;
      }
      if (res.kind === "exhausted") {
        wasExhausted = true;
        exhaustedReason = res.reason;
        break;
      }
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
        exhaustiveComplete: false,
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
        what: `Property '${prop.name}' stopped after ${attempts} attempts: budget exhausted.`,
        why: exhaustedReason || genBudget.reason || "Resource budget exhausted.",
        whatNext: ["Increase budgets.maxGeneratedNodes or budgets.maxExecutions or narrow generator bounds."],
        seed,
        attempts,
        exhaustiveComplete: false,
        elapsedMs: Date.now() - pStart,
      });
      continue;
    }

    if (attempts === 0 && failedInput === undefined) {
      record({
        id: prop.id,
        name: prop.name,
        kind: "property",
        status: "invalid_spec",
        oracleKind,
        revision: cp.revision,
        what: `Property '${prop.name}' executed 0 trials.`,
        why: "A property cannot pass without executing at least 1 trial.",
        whatNext: ["Ensure generator domain and trial count produce at least 1 trial."],
        seed,
        attempts: 0,
        exhaustiveComplete: false,
        elapsedMs: Date.now() - pStart,
      });
      continue;
    }

    if (failedInput !== undefined) {
      // Bounded deterministic shrinking (reduced != mathematically minimal)
      let current: unknown = failedInput;
      let shrinkSteps = 0;
      while (shrinkSteps < budgets.maxShrinkSteps && !options.signal?.aborted && !genBudget.isExhausted) {
        const cands = shrinkCandidates(prop.generator, current, 16, genBudget, options.signal);
        let improved = false;
        for (const c of cands) {
          if (shrinkSteps >= budgets.maxShrinkSteps || options.signal?.aborted) break;
          shrinkSteps++;
          const r = evalPropInput(c as SimonValue);
          if (r.kind !== "done") break;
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
  for (let smIdx = 0; smIdx < (suite.stateMachines ?? []).length; smIdx++) {
    const sm = suite.stateMachines![smIdx]!;
    const smStart = Date.now();
    const smObj = sm as unknown as Record<string, unknown>;
    const smId = typeof smObj?.id === "string" && smObj.id.length > 0 ? smObj.id : `sm_${smIdx}`;
    const smName = typeof smObj?.name === "string" && smObj.name.length > 0 ? smObj.name : smId;
    let smSpecErr: { what: string; why: string; whatNext: readonly string[] } | null = null;
    if (!smObj || typeof smObj !== "object" || Array.isArray(smObj)) {
      smSpecErr = { what: "Invalid state machine entry.", why: "State machine test must be a plain object.", whatNext: ["Provide a valid StateMachineTestSpec object."] };
    } else if (!Array.isArray(smObj.steps) || smObj.steps.length === 0) {
      smSpecErr = { what: `State machine '${smName}' has invalid or empty steps.`, why: "State machine tests require a non-empty array of steps.", whatNext: ["Provide at least one step."] };
    } else if (smObj.invariant !== undefined && typeof smObj.invariant !== "function") {
      smSpecErr = { what: `State machine '${smName}' has invalid invariant.`, why: "State machine invariant must be a trusted host function.", whatNext: ["Provide a function or omit invariant."] };
    } else {
      for (let si = 0; si < smObj.steps.length; si++) {
        const st = smObj.steps[si] as Record<string, unknown>;
        if (!st || typeof st !== "object" || Array.isArray(st) || typeof st.event !== "string" || st.event.length === 0) {
          smSpecErr = { what: `State machine '${smName}' step ${si} is invalid.`, why: "Each step must be an object with a non-empty string 'event'.", whatNext: ["Provide { event, payload, expect? }."] };
          break;
        }
        if (st.expect !== undefined) {
          const iss = validateExpectationSpec(st.expect, `suite.stateMachines[${smIdx}].steps[${si}].expect`);
          if (iss.length > 0) {
            smSpecErr = iss[0]!;
            break;
          }
        }
      }
    }
    if (smSpecErr) {
      record({
        id: smId,
        name: smName,
        kind: "state_machine",
        status: "invalid_spec",
        oracleKind: "verified_property",
        revision: "invalid_spec",
        what: smSpecErr.what,
        why: smSpecErr.why,
        whatNext: smSpecErr.whatNext,
        elapsedMs: Date.now() - smStart,
      });
      continue;
    }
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
      readonly status: TestStatus;
      readonly finalState: unknown;
      readonly failStep?: number;
      readonly why: string;
      readonly whatNext: string[];
      readonly lastPlan?: PlanResult;
      readonly trace: readonly StateTraceEntry[];
    } => {
      let curState = sm.initialState;
      let lastPlan: PlanResult | undefined;
      const trace: StateTraceEntry[] = [];
      for (let i = 0; i < sm.steps.length; i++) {
        if (options.signal?.aborted) {
          return {
            status: "cancelled",
            finalState: curState,
            failStep: i,
            why: "AbortSignal was triggered during state-machine trace.",
            whatNext: ["Re-run without cancellation."],
            lastPlan,
            trace,
          };
        }
        const st = sm.steps[i]!;
        const exec = executePlan(cp, st.event, st.payload, curState);
        if (exec.kind === "cancelled") {
          return {
            status: "cancelled",
            finalState: curState,
            failStep: i,
            why: "AbortSignal was triggered during state-machine trace.",
            whatNext: ["Re-run without cancellation."],
            lastPlan,
            trace,
          };
        }
        if (exec.kind === "exhausted") {
          return {
            status: "exhausted",
            finalState: curState,
            failStep: i,
            why: exec.reason,
            whatNext: ["Increase budgets.maxExecutions."],
            lastPlan,
            trace,
          };
        }
        const p = exec.planned;
        lastPlan = p;
        trace.push({
          stepIndex: i,
          event: st.event,
          ok: p.ok,
          state: p.ok ? p.state : curState,
          ...(p.ok ? { actions: p.actions } : { errorCode: p.error.code, errorMessage: p.error.message }),
        });
        if (st.expect) {
          const v = checkExpectation(st.expect, cp, p);
          if (!v.ok) {
            return { status: "failed", finalState: curState, failStep: i, why: `Step ${i} (${st.event}): ${v.why}`, whatNext: v.whatNext, lastPlan: p, trace };
          }
          if (p.ok) curState = p.state;
        } else {
          if (!p.ok) {
            return { status: "failed", finalState: curState, failStep: i, why: `Step ${i} (${st.event}) failed: ${p.error.code} - ${p.error.message}`, whatNext: ["Check handler transition preconditions."], lastPlan: p, trace };
          }
          curState = p.state;
        }
        if (p.ok && sm.invariant) {
          const inv = sm.invariant(curState, i, p.actions);
          if (inv !== true) {
            return {
              status: "failed",
              finalState: curState,
              failStep: i,
              why: typeof inv === "string" ? inv : `State invariant violated at step ${i}.`,
              whatNext: ["Inspect state transition and invariant at the failing step."],
              lastPlan: p,
              trace,
            };
          }
        }
      }
      return { status: "passed", finalState: curState, why: `All ${sm.steps.length} transitions satisfied contracts.`, whatNext: [], lastPlan, trace };
    };

    const run1 = runTrace();
    if (run1.status !== "passed") {
      record({
        id: sm.id,
        name: sm.name,
        kind: "state_machine",
        status: run1.status,
        oracleKind: "verified_property",
        revision: cp.revision,
        what:
          run1.status === "cancelled"
            ? `State machine '${sm.name}' cancelled at step ${run1.failStep ?? 0}.`
            : run1.status === "exhausted"
              ? `State machine '${sm.name}' exhausted budget at step ${run1.failStep ?? 0}.`
              : `State machine '${sm.name}' failed at step ${run1.failStep}.`,
        why: run1.why,
        whatNext: run1.whatNext,
        actual: run1.finalState,
        attempts: (run1.failStep ?? 0) + 1,
        stepTrace: run1.trace,
        elapsedMs: Date.now() - smStart,
      });
      continue;
    }

    if (sm.verifyDeterministicReplay) {
      const run2 = runTrace();
      if (run2.status !== "passed") {
        record({
          id: sm.id,
          name: sm.name,
          kind: "state_machine",
          status: run2.status,
          oracleKind: "verified_property",
          revision: cp.revision,
          what: `State machine '${sm.name}' replay ${run2.status} at step ${run2.failStep ?? 0}.`,
          why: run2.why,
          whatNext: run2.whatNext,
          stepTrace: run2.trace,
          elapsedMs: Date.now() - smStart,
        });
        continue;
      }
      const cmp = compareExecutionTraces(run1.trace, run2.trace);
      if (!cmp.equal) {
        record({
          id: sm.id,
          name: sm.name,
          kind: "state_machine",
          status: "failed",
          oracleKind: "verified_property",
          revision: cp.revision,
          what: `State machine '${sm.name}' replay non-determinism detected at step ${cmp.mismatchStep ?? 0}.`,
          why: cmp.reason ?? "Replay trace differs from initial run.",
          whatNext: ["Verify deterministic state transitions, action plans, and pure inputs."],
          stepTrace: run2.trace,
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
      stepTrace: run1.trace,
      ...(run1.lastPlan ? { metrics: run1.lastPlan.metrics } : {}),
      elapsedMs: Date.now() - smStart,
    });
  }

  const total = passed + failed + invalidSpec + exhausted + cancelled + untested;
  const overallStatus: TestStatus =
    cancelled > 0
      ? "cancelled"
      : invalidSpec > 0
        ? "invalid_spec"
        : failed > 0
          ? "failed"
          : exhausted > 0
            ? "exhausted"
            : total === 0 || untested > 0
              ? "untested"
              : "passed";

  return {
    suiteName: suite.name,
    seed,
    status: overallStatus,
    total,
    passed,
    failed,
    invalidSpec,
    exhausted,
    cancelled,
    untested,
    omittedResults,
    results,
    untestedNotice:
      total === 0
        ? "Suite executed 0 tests; empty suites cannot report passed."
        : "Tests inspect pure plans without executing host side effects. Non-exhaustive property trials demonstrate absence of counterexamples within bounded seeds, not universal proof.",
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
