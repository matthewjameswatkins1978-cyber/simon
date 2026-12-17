// Round 3: adapt the existing 55 Round 2 proposal cases into actual-SUT conformance
// checks. The original Round 2 fixtures (expected/semantic/matchedWith/note) are imported
// read-only and preserved verbatim in results; this module only adds SUT requirements
// and concrete runtime adapters.
import { PROPOSAL_FIXTURES } from "../../round2/lib/proposal.mjs";
import { refSegments, refPatternVariation } from "./oracle.mjs";

export { PROPOSAL_FIXTURES };

const RAT_TYPE = "{ n: num, d: num }";
const SEGMENT_TYPE = `{ value: num, duration: ${RAT_TYPE} }`;
const RAT_EXPECT = (n, d) => ({ n, d });
const SEG_EXPECT = (value, n, d) => ({ value, duration: { n, d } });

export const PROPOSAL_REQUIREMENTS = {
  // Expression bodies
  "prop-expr-brace-control": { requiredFeatures: [] },
  "prop-expr-eq": { requiredFeatures: ["expression_body"] },
  "prop-expr-newline-after-eq": { requiredFeatures: ["expression_body"] },
  "prop-expr-operator-continuation": { requiredFeatures: ["expression_body"] },
  "prop-expr-pipe-continuation": { requiredFeatures: ["expression_body"] },
  "prop-expr-empty": { requiredFeatures: ["expression_body"] },
  "prop-expr-before-operator": { requiredFeatures: ["expression_body"] },

  // Ranges
  "prop-range-baseline": { requiredFeatures: [] },
  "prop-range-sugar": { requiredFeatures: ["range"] },
  "prop-range-descending-baseline": { requiredFeatures: [] },
  "prop-range-descending-sugar": { requiredFeatures: ["range"] },
  "prop-range-empty-baseline": { requiredFeatures: [] },
  "prop-range-empty-sugar": { requiredFeatures: ["range"] },
  "prop-range-spaces": { requiredFeatures: ["range"] },
  "prop-range-chained": { requiredFeatures: ["range"] },
  "prop-range-unsafe": { requiredFeatures: ["range"] },
  "prop-range-three-dots": { requiredFeatures: ["range"] },
  "prop-range-missing-bound": { requiredFeatures: ["range"] },

  // Rational literals / explicit rat
  "prop-rat-explicit": { requiredFeatures: ["explicit_rat"] },
  "prop-rat-literal": { requiredFeatures: ["rational_literal"] },
  "prop-rat-unnormalized-explicit": { requiredFeatures: ["explicit_rat"] },
  "prop-rat-unnormalized-literal": { requiredFeatures: ["rational_literal"] },
  "prop-rat-zero-literal": { requiredFeatures: ["rational_literal"] },
  "prop-rat-zero-explicit": { requiredFeatures: ["explicit_rat"] },
  "prop-rat-signed-explicit": { requiredFeatures: ["explicit_rat"] },
  "prop-rat-division-unsuffixed": { requiredFeatures: [] },
  "prop-rat-division-spaced": { requiredFeatures: [] },
  "prop-rat-decimal-control": { requiredFeatures: [] },
  "prop-rat-negative-literal": { requiredFeatures: ["rational_literal"] },
  "prop-rat-zero-denom": { requiredFeatures: ["rational_literal"] },
  "prop-rat-explicit-zero-denom": { requiredFeatures: ["explicit_rat"] },
  "prop-rat-decimal-suffix": { requiredFeatures: ["rational_literal"] },
  "prop-rat-decimal-denom": { requiredFeatures: ["rational_literal"] },
  "prop-rat-double-suffix": { requiredFeatures: ["rational_literal"] },
  "prop-rat-spaced-literal": { requiredFeatures: ["rational_literal"] },
  "prop-rat-unsafe-literal": { requiredFeatures: ["rational_literal"] },
  "prop-rat-unsafe-explicit": { requiredFeatures: ["explicit_rat"] },

  // Timed values / @ / hold
  "prop-hold-explicit": { requiredFeatures: ["explicit_rat", "explicit_hold"] },
  "prop-at-literal": { requiredFeatures: ["rational_literal", "timed_at"] },
  "prop-at-explicit-rat": { requiredFeatures: ["explicit_rat", "timed_at"] },
  "prop-at-additive-precedence": { requiredFeatures: ["rational_literal", "timed_at"] },
  "prop-at-negative-precedence": { requiredFeatures: ["rational_literal", "timed_at"] },
  "prop-at-pipe-precedence": { requiredFeatures: ["rational_literal", "timed_at"] },
  "prop-range-pipe-precedence": { requiredFeatures: ["range"] },
  "prop-timed-boolean-parenthesised": { requiredFeatures: ["rational_literal", "timed_at"] },
  "prop-timed-boolean-unparenthesised": { requiredFeatures: ["rational_literal", "timed_at"] },
  "prop-at-num-duration": { requiredFeatures: ["timed_at"] },
  "prop-at-unsuffixed-duration": { requiredFeatures: ["timed_at"] },
  "prop-at-zero-duration": { requiredFeatures: ["rational_literal", "timed_at"] },
  "prop-at-zero-explicit-duration": { requiredFeatures: ["explicit_rat", "timed_at"] },
  "prop-at-negative-explicit-duration": { requiredFeatures: ["explicit_rat", "timed_at"] },
  "prop-at-zero-denom-duration": { requiredFeatures: ["rational_literal", "timed_at"] },
  "prop-at-chained": { requiredFeatures: ["rational_literal", "timed_at"] },
  "prop-at-missing-duration": { requiredFeatures: ["timed_at"] },
  "prop-combined-motif": { requiredFeatures: ["expression_body", "rational_literal", "timed_at"] },
};

const MOTIF = refSegments([[0, 1, 4], [4, 1, 4], [7, 1, 2]]);
const VARIATION = refPatternVariation(MOTIF);

export const PROPOSAL_RUNTIME = {
  "prop-expr-brace-control": { stateType: "num", expr: "square(3)", expected: 9 },
  "prop-expr-eq": { stateType: "num", expr: "square(3)", expected: 9 },
  "prop-expr-newline-after-eq": { stateType: "num", expr: "f()", expected: 3 },
  "prop-expr-operator-continuation": { stateType: "num", expr: "f()", expected: 3 },
  "prop-expr-pipe-continuation": { stateType: "num", expr: "f()", expected: 2 },

  "prop-range-baseline": { stateType: "list<num>", expr: "f()", expected: [0, 1, 2, 3, 4, 5, 6, 7] },
  "prop-range-sugar": { stateType: "list<num>", expr: "f()", expected: [0, 1, 2, 3, 4, 5, 6, 7] },
  "prop-range-descending-baseline": { stateType: "list<num>", expr: "f()", expected: [] },
  "prop-range-descending-sugar": { stateType: "list<num>", expr: "f()", expected: [] },
  "prop-range-empty-baseline": { stateType: "list<num>", expr: "f()", expected: [] },
  "prop-range-empty-sugar": { stateType: "list<num>", expr: "f()", expected: [] },
  "prop-range-spaces": { stateType: "list<num>", expr: "f()", expected: [0, 1, 2, 3, 4, 5, 6, 7] },

  "prop-rat-explicit": { stateType: RAT_TYPE, expr: "f()", expected: RAT_EXPECT(1, 4) },
  "prop-rat-literal": { stateType: RAT_TYPE, expr: "f()", expected: RAT_EXPECT(1, 4) },
  "prop-rat-unnormalized-explicit": { stateType: RAT_TYPE, expr: "f()", expected: RAT_EXPECT(1, 4) },
  "prop-rat-unnormalized-literal": { stateType: RAT_TYPE, expr: "f()", expected: RAT_EXPECT(1, 4) },
  "prop-rat-zero-literal": { stateType: RAT_TYPE, expr: "f()", expected: RAT_EXPECT(0, 1) },
  "prop-rat-zero-explicit": { stateType: RAT_TYPE, expr: "f()", expected: RAT_EXPECT(0, 1) },
  "prop-rat-signed-explicit": { stateType: RAT_TYPE, expr: "f()", expected: RAT_EXPECT(-1, 4) },
  "prop-rat-division-unsuffixed": { stateType: "num", expr: "f()", expected: 0.25 },
  "prop-rat-division-spaced": { stateType: "num", expr: "f()", expected: 0.25 },
  "prop-rat-decimal-control": { stateType: "num", expr: "f()", expected: 0.25 },

  "prop-hold-explicit": { stateType: SEGMENT_TYPE, expr: "f(7)", expected: SEG_EXPECT(7, 1, 4) },
  "prop-at-literal": { stateType: SEGMENT_TYPE, expr: "f(7)", expected: SEG_EXPECT(7, 1, 4) },
  "prop-at-explicit-rat": { stateType: SEGMENT_TYPE, expr: "f(7)", expected: SEG_EXPECT(7, 1, 4) },
  "prop-at-additive-precedence": { stateType: SEGMENT_TYPE, expr: "f(2, 3)", expected: SEG_EXPECT(5, 1, 4) },
  "prop-at-negative-precedence": { stateType: SEGMENT_TYPE, expr: "f()", expected: SEG_EXPECT(-1, 1, 4) },
  "prop-at-pipe-precedence": { stateType: "num", expr: "f(9)", expected: 9 },
  "prop-range-pipe-precedence": { stateType: "list<num>", expr: "f()", expected: [1, 2, 3, 4, 5, 6, 7, 8] },
  "prop-timed-boolean-parenthesised": { stateType: `{ value: bool, duration: ${RAT_TYPE} }`, expr: "f(3, 2)", expected: { value: true, duration: { n: 1, d: 4 } } },
  "prop-combined-motif": {
    stateType: `{ motif: list<${SEGMENT_TYPE}>, variation: list<${SEGMENT_TYPE}> }`,
    expr: "{ motif: motif(), variation: variation() }",
    expected: { motif: MOTIF, variation: VARIATION },
  },
};

export function runtimeSource(fixture, spec) {
  return `${fixture.source}\non go() -> { state: ${spec.stateType}, actions: list<action> } {\n  { state: ${spec.expr}, actions: [] }\n}\n`;
}

export function fixExpectation(expected) {
  if (!expected?.fix) return null;
  if (expected.code === "UNARY_RATIONAL_UNSUPPORTED") return { tokens: ["rat("], description: "suggests explicit rat(...) constructor" };
  if (expected.code === "NUM_DURATION") return { tokens: ["exact", "rat(", "1/4r"], description: "suggests exact rational constructor/literal" };
  return { tokens: [expected.fix], description: expected.fix };
}

export function fixSatisfied(message, fix) {
  if (!fix) return true;
  const m = String(message ?? "").toLowerCase();
  return fix.tokens.some((t) => m.includes(t.toLowerCase()));
}
