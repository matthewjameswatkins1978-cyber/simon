import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { DEFAULT_LIMITS, ResourceBudget } from "../src/core/index.js";
import { REFERENCE_MANIFEST } from "../src/host/index.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";
import {
  compareExecutionTraces,
  describeTestingCapabilities,
  enumerateFiniteDomain,
  runTestSuite,
  SUPPORTED_DECLARATIVE_INVARIANTS,
  SUPPORTED_TEST_STATUSES,
  validateGeneratorSpec,
  validateTestSuiteSpec,
} from "../src/testing/index.js";

const ctx = {
  manifest: REFERENCE_MANIFEST,
  libraries: ALL_STD_LIBRARIES,
  limits: DEFAULT_LIMITS,
};

test("F05: unknown declarative invariant is rejected as invalid_spec (never silent pass)", () => {
  const report = runTestSuite({
    name: "f05_unknown_invariant",
    context: ctx,
    seed: 42,
    properties: [
      {
        id: "unknown_inv",
        name: "Unknown invariant must not pass",
        source: "on init(e: { x: num }) -> list<action> = [turtle.forward(e.x)]",
        generator: { kind: "record", fields: { x: { kind: "int", min: -10, max: 10 } } },
        trials: 5,
        invariant: "some_made_up_invariant",
      },
    ],
  });
  assert.equal(report.status, "invalid_spec");
  assert.equal(report.passed, 0);
  assert.equal(report.invalidSpec, 1);
  assert.equal(report.results[0]?.status, "invalid_spec");
  assert.match(report.results[0]?.why ?? "", /some_made_up_invariant/);
});

test("F05: zero and negative trial counts are rejected as invalid_spec", () => {
  const report = runTestSuite({
    name: "f05_zero_trials",
    context: ctx,
    seed: 42,
    properties: [
      {
        id: "zero_trials",
        name: "Zero trials must not pass",
        source: "on init(e: { x: num }) -> list<action> = [turtle.forward(e.x)]",
        generator: { kind: "record", fields: { x: { kind: "int", min: 0, max: 10 } } },
        trials: 0,
        invariant: "non_negative_num",
      },
      {
        id: "neg_trials",
        name: "Negative trials must not pass",
        source: "on init(e: { x: num }) -> list<action> = [turtle.forward(e.x)]",
        generator: { kind: "record", fields: { x: { kind: "int", min: 0, max: 10 } } },
        trials: -3,
        invariant: "non_negative_num",
      },
    ],
  });
  assert.equal(report.status, "invalid_spec");
  assert.equal(report.passed, 0);
  assert.equal(report.invalidSpec, 2);
});

test("F05: mutation test — abs(x) mutated to x fails non_negative_num", () => {
  const validReport = runTestSuite({
    name: "f05_abs_valid",
    context: ctx,
    seed: 42,
    properties: [
      {
        id: "prop_abs",
        name: "abs(x) >= 0",
        source: "on init(e: { x: num }) -> list<action> = [turtle.forward(abs(e.x))]",
        generator: { kind: "record", fields: { x: { kind: "int", min: -50, max: 50 } } },
        trials: 20,
        invariant: "non_negative_num",
      },
    ],
  });
  assert.equal(validReport.status, "passed");

  const mutatedReport = runTestSuite({
    name: "f05_abs_mutated",
    context: ctx,
    seed: 42,
    properties: [
      {
        id: "prop_abs",
        name: "abs(x) >= 0",
        source: "on init(e: { x: num }) -> list<action> = [turtle.forward(e.x)]",
        generator: { kind: "record", fields: { x: { kind: "int", min: -50, max: 50 } } },
        trials: 20,
        invariant: "non_negative_num",
      },
    ],
  });
  assert.equal(mutatedReport.status, "failed");
  assert.equal(mutatedReport.failed, 1);
});

test("F05: all declarative invariants enforce their semantic predicates", () => {
  const report = runTestSuite({
    name: "f05_all_invariants",
    context: ctx,
    seed: 7,
    properties: [
      {
        id: "inv_true_fail",
        name: "true rejects false",
        source: "on init(e: { x: bool }) -> list<action> = [turtle.forward(if e.x { 1 } else { 0 })]",
        generator: { kind: "record", fields: { x: { kind: "bool" } } },
        trials: 5,
        invariant: "true",
      },
      {
        id: "inv_non_empty_list_pass",
        name: "non_empty_list passes for action list",
        source: "on init(e: { x: num }) -> list<action> = [turtle.forward(e.x), turtle.turn(90)]",
        generator: { kind: "record", fields: { x: { kind: "int", min: 1, max: 5 } } },
        trials: 5,
        invariant: "non_empty_list",
      },
    ],
  });
  assert.equal(report.results[0]?.status, "failed");
  assert.equal(report.results[1]?.status, "passed");
});

test("F06: generator validation rejects reversed, non-finite, unsafe, empty, and over-nested specs", () => {
  assert.equal(validateGeneratorSpec({ kind: "int", min: 10, max: 2 }).ok, false);
  assert.equal(validateGeneratorSpec({ kind: "int", min: Number.MAX_SAFE_INTEGER + 1, max: Number.MAX_SAFE_INTEGER + 2 }).ok, false);
  assert.equal(validateGeneratorSpec({ kind: "num", min: 0, max: Infinity }).ok, false);
  assert.equal(validateGeneratorSpec({ kind: "text", minLen: 5, maxLen: 2 }).ok, false);
  assert.equal(validateGeneratorSpec({ kind: "text", minLen: 0, maxLen: 4, alphabet: "" }).ok, false);
  assert.equal(validateGeneratorSpec({ kind: "list", item: { kind: "bool" }, minLen: 4, maxLen: 1 }).ok, false);
  assert.equal(validateGeneratorSpec({ kind: "oneOf", values: [] }).ok, false);
  assert.equal(validateGeneratorSpec({ kind: "variant", type: "T", cases: [] }).ok, false);

  let deep: any = { kind: "bool" };
  for (let i = 0; i < 20; i++) deep = { kind: "list", item: deep };
  assert.equal(validateGeneratorSpec(deep).ok, false);
});

test("F06: finite-domain enumeration handles safe-integer boundary without hang and bounds budgets", () => {
  const nearMax = enumerateFiniteDomain(
    { kind: "int", min: Number.MAX_SAFE_INTEGER - 2, max: Number.MAX_SAFE_INTEGER },
    10
  );
  assert.equal(nearMax.status, "complete");
  assert.equal(nearMax.complete, true);
  assert.deepEqual(nearMax.values, [
    Number.MAX_SAFE_INTEGER - 2,
    Number.MAX_SAFE_INTEGER - 1,
    Number.MAX_SAFE_INTEGER,
  ]);

  const tooBig = enumerateFiniteDomain({ kind: "int", min: 0, max: 1_000_000 }, 100);
  assert.equal(tooBig.status, "too_large");
  assert.equal(tooBig.complete, false);

  const notFinite = enumerateFiniteDomain({ kind: "text" }, 100);
  assert.equal(notFinite.status, "not_finite");
  assert.equal(notFinite.complete, false);

  const tinyBudget = new ResourceBudget("test_enum", { nodes: 2 });
  const exhausted = enumerateFiniteDomain({ kind: "int", min: 1, max: 5 }, 10, tinyBudget);
  assert.equal(exhausted.status, "exhausted");
  assert.equal(exhausted.complete, false);

  const ac = new AbortController();
  ac.abort();
  const cancelled = enumerateFiniteDomain({ kind: "bool" }, 10, undefined, ac.signal);
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.complete, false);
});

test("F06: exhaustive property with oversized or non-finite domain fails honestly", () => {
  const oversized = runTestSuite({
    name: "f06_oversized_exhaustive",
    context: ctx,
    seed: 1,
    properties: [
      {
        id: "too_many",
        name: "Oversized exhaustive domain",
        source: "on init(e: { x: num }) -> list<action> = [turtle.forward(e.x)]",
        generator: { kind: "record", fields: { x: { kind: "int", min: 0, max: 500 } } },
        trials: 10,
        exhaustive: true,
        invariant: "no_error",
      },
    ],
  });
  assert.equal(oversized.status, "exhausted");
  assert.equal(oversized.results[0]?.exhaustiveComplete, false);

  const nonFinite = runTestSuite({
    name: "f06_nonfinite_exhaustive",
    context: ctx,
    seed: 1,
    properties: [
      {
        id: "text_exhaustive",
        name: "Non-finite exhaustive domain",
        source: "on init(e: { s: text }) -> list<action> = []",
        generator: { kind: "record", fields: { s: { kind: "text" } } },
        trials: 10,
        exhaustive: true,
        invariant: "no_error",
      },
    ],
  });
  assert.equal(nonFinite.status, "invalid_spec");
});

test("F06: execution and report byte budgets bound suite execution", () => {
  const report = runTestSuite({
    name: "f06_budgets",
    context: ctx,
    seed: 1,
    budgets: { maxExecutions: 3, maxReportBytes: 50 },
    properties: [
      {
        id: "exec_cap",
        name: "Stops when maxExecutions reached",
        source: "on init(e: { x: num }) -> list<action> = [turtle.forward(e.x)]",
        generator: { kind: "record", fields: { x: { kind: "int", min: 1, max: 10 } } },
        trials: 20,
        invariant: "no_error",
      },
    ],
  });
  assert.equal(report.status, "exhausted");
  assert.equal(report.exhausted, 1);
  assert.equal(report.omittedResults, 1);
  assert.equal(report.results.length, 0);
});

test("Stage 3: state-machine invariant runs even on steps with explicit expectations", () => {
  const report = runTestSuite({
    name: "stage3_sm_invariant_with_expect",
    context: ctx,
    seed: 1,
    stateMachines: [
      {
        id: "sm_inv",
        name: "Invariant checked on every step including expect steps",
        source:
          "on step(s: { n: num }, e: { d: num }) -> { state: { n: num }, actions: list<action> } = { state: { n: s.n + e.d }, actions: [] }",
        initialState: { n: 0 },
        steps: [
          { event: "step", payload: { d: 5 }, expect: { kind: "equals", value: { n: 5 } } },
          { event: "step", payload: { d: 10 }, expect: { kind: "equals", value: { n: 15 } } },
        ],
        invariant: (st: any) => st.n <= 10 || `n exceeded 10 (${st.n})`,
      },
    ],
  });
  assert.equal(report.status, "failed");
  assert.match(report.results[0]?.why ?? "", /n exceeded 10/);
});

test("Stage 3: compareExecutionTraces detects intermediate state and action trace divergence", () => {
  const sameActions = compareExecutionTraces(
    [
      { stepIndex: 0, event: "step", ok: true, state: { x: 1 }, actions: [{ index: 0, capability: "turtle.forward", version: "1.0.0", effect: "graphics", args: [1] }] },
      { stepIndex: 1, event: "step", ok: true, state: { x: 2 }, actions: [] },
    ],
    [
      { stepIndex: 0, event: "step", ok: true, state: { x: 99 }, actions: [{ index: 0, capability: "turtle.forward", version: "1.0.0", effect: "graphics", args: [1] }] },
      { stepIndex: 1, event: "step", ok: true, state: { x: 2 }, actions: [] },
    ]
  );
  assert.equal(sameActions.equal, false);
  assert.equal(sameActions.mismatchStep, 0);

  const diffActions = compareExecutionTraces(
    [{ stepIndex: 0, event: "step", ok: true, state: { x: 1 }, actions: [{ index: 0, capability: "turtle.forward", version: "1.0.0", effect: "graphics", args: [1] }] }],
    [{ stepIndex: 0, event: "step", ok: true, state: { x: 1 }, actions: [{ index: 0, capability: "turtle.turn", version: "1.0.0", effect: "graphics", args: [90] }] }]
  );
  assert.equal(diffActions.equal, false);
  assert.equal(diffActions.mismatchStep, 0);
});

test("Stage 4: describeTestingCapabilities and validateTestSuiteSpec expose contracts", () => {
  const desc = describeTestingCapabilities();
  assert.equal(desc.schemaVersion, 1);
  assert.deepEqual(
    desc.invariants.map((i) => i.name),
    [...SUPPORTED_DECLARATIVE_INVARIANTS]
  );
  assert.deepEqual(
    desc.statuses.map((s) => s.status),
    [...SUPPORTED_TEST_STATUSES]
  );
  assert.ok(desc.hostBoundaryNotice.includes("trusted host"));

  const issues = validateTestSuiteSpec({
    name: "",
    context: ctx,
    seed: 1.5,
    budgets: { maxTests: -1 },
    properties: [
      {
        id: "p1",
        name: "bad",
        generator: { kind: "bool" },
        trials: 0,
        invariant: "bogus",
      },
    ],
  });
  assert.ok(issues.length >= 4);
});

test("Creative suite passes with full 4-side turtle box and genuine non_negative_num invariant", () => {
  const raw = JSON.parse(readFileSync("examples/tests/creative_suite.json", "utf8"));
  const report = runTestSuite({ ...raw, context: ctx });
  assert.equal(report.status, "passed");
  assert.equal(report.passed, report.total);
  const gfx = report.results.find((r) => r.id === "gfx_turtle_box");
  assert.ok(gfx && Array.isArray(gfx.actual) && gfx.actual.length === 8);
});
