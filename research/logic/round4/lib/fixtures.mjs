// Round 4 conformance fixtures for checked structural recursion/totality prototype.
// Expectation labels are independent of the evaluator; every accepted fixture names
// its measure/proof obligations and concrete evaluation expectations.

export const RECURSION_FIXTURES = [
  // ---------------- Positive: accepted terminating + total functions ----------------
  {
    id: "rec-pos-plus-num",
    feature: "numeric_recursion",
    expect: "valid",
    source: `fn plus(a: num, b: num) -> num decreasing a {
  if a <= 0 { b }
  else {
    if a > 9007199254740991 { b }
    else { 1 + plus(a - 1, b) }
  }
}`,
    evals: [
      { fn: "plus", args: [0, 4], expected: 4 },
      { fn: "plus", args: [3, 4], expected: 7 },
      { fn: "plus", args: [20, 2], expected: 22 },
    ],
    note: "bounded natural addition with safe-integer guard; termination and totality accepted",
  },
  {
    id: "rec-pos-mult-num",
    feature: "numeric_recursion",
    expect: "valid",
    source: `fn mult(a: num, b: num) -> num decreasing a {
  if a <= 0 { 0 }
  else {
    if a > 9007199254740991 { 0 }
    else { b + mult(a - 1, b) }
  }
}`,
    evals: [{ fn: "mult", args: [3, 4], expected: 12 }, { fn: "mult", args: [0, 9], expected: 0 }],
    note: "bounded natural multiplication",
  },
  {
    id: "rec-pos-factorial",
    feature: "numeric_recursion",
    expect: "valid",
    source: `fn fac(n: num) -> num decreasing n {
  if n <= 0 { 1 }
  else {
    if n > 9007199254740991 { 1 }
    else { n * fac(n - 1) }
  }
}`,
    evals: [{ fn: "fac", args: [0], expected: 1 }, { fn: "fac", args: [5], expected: 120 }],
    note: "factorial with base n<=0 and safe-domain guard",
  },
  {
    id: "rec-pos-fib-termination-vs-fuel",
    feature: "termination_cost_separation",
    expect: "valid",
    source: `fn fib(n: num) -> num decreasing n {
  if n < 2 { n }
  else {
    if n > 9007199254740991 { 0 }
    else { fib(n - 1) + fib(n - 2) }
  }
}`,
    evals: [
      { fn: "fib", args: [10], expected: 55 },
      { fn: "fib", args: [18], expectedError: "FUEL_EXHAUSTED", note: "default 50k fuel exhausted despite proven termination/totality" },
      { fn: "fib", args: [18], expected: 2584, limits: { maxFuel: 5_000_000 }, note: "exact value with raised fuel; static bound exponential" },
      { fn: "fib", args: [20], expected: 6765, limits: { maxFuel: 5_000_000 } },
    ],
    note: "fib(18) separation: checker accepts/proves total, default fuel cap still fails",
  },
  {
    id: "rec-pos-list-length",
    feature: "list_recursion",
    expect: "valid",
    source: `fn llen(xs: list<num>) -> num decreasing len(xs) {
  if len(xs) <= 0 { 0 }
  else { 1 + llen(slice(xs, 1, len(xs))) }
}`,
    evals: [
      { fn: "llen", args: [[]], expected: 0 },
      { fn: "llen", args: [[1, 2, 3]], expected: 3 },
      { fn: "llen", args: [Array.from({ length: 40 }, (_, i) => i)], expectedError: "CALL_DEPTH_EXCEEDED", note: "default maxCallDepth=32; termination does not remove depth cap" },
    ],
    note: "structural list recursion with slice tail; default depth cap dominates long lists",
  },
  {
    id: "rec-pos-list-sum-guarded-at",
    feature: "totality_guards",
    expect: "valid",
    source: `fn lsum(xs: list<num>) -> num decreasing len(xs) {
  if len(xs) <= 0 { 0 }
  else { at(xs, 0) + lsum(slice(xs, 1, len(xs))) }
}`,
    evals: [{ fn: "lsum", args: [[]], expected: 0 }, { fn: "lsum", args: [[1, 2, 3, 4]], expected: 10 }],
    note: "at(xs,0) and slice guard discharged by len(xs)>0 branch fact",
  },
  {
    id: "rec-pos-list-reverse",
    feature: "list_recursion",
    expect: "valid",
    source: `fn lrev(xs: list<num>, acc: list<num>) -> list<num> decreasing len(xs) {
  if len(xs) <= 0 { acc }
  else { lrev(slice(xs, 1, len(xs)), concat([at(xs, 0)], acc)) }
}`,
    evals: [
      { fn: "lrev", args: [[], []], expected: [] },
      { fn: "lrev", args: [[1, 2, 3], [4]], expected: [3, 2, 1, 4] },
      { fn: "lrev", args: [Array.from({ length: 40 }, (_, i) => i), []], expectedError: "CALL_DEPTH_EXCEEDED", note: "depth cap before list cap" },
    ],
    note: "accumulator reverse; concat bounded by maxListLength",
  },
  {
    id: "rec-pos-list-double-at",
    feature: "list_recursion",
    expect: "valid",
    source: `fn ldouble(xs: list<num>) -> list<num> decreasing len(xs) {
  if len(xs) <= 0 { [] }
  else { concat([2 * at(xs, 0)], ldouble(slice(xs, 1, len(xs)))) }
}`,
    evals: [{ fn: "ldouble", args: [[1, 2, 3]], expected: [2, 4, 6] }],
    note: "recursive list transformation",
  },
  {
    id: "rec-pos-nested-list-flatten",
    feature: "list_recursion",
    expect: "valid",
    source: `fn lflat(xs: list<list<num>>) -> list<num> decreasing len(xs) {
  if len(xs) <= 0 { [] }
  else { concat(at(xs, 0), lflat(slice(xs, 1, len(xs)))) }
}`,
    evals: [{ fn: "lflat", args: [[[1, 2], [], [3]]], expected: [1, 2, 3] }],
    note: "nested finite list flattening; output bounded by maxListLength at runtime",
  },
  {
    id: "rec-pos-helper-call",
    feature: "helper_calls",
    expect: "valid",
    source: `fn inc(x: num) -> num { x + 1 }
fn sum_inc(xs: list<num>) -> num decreasing len(xs) {
  if len(xs) <= 0 { 0 }
  else { inc(at(xs, 0)) + sum_inc(slice(xs, 1, len(xs))) }
}`,
    evals: [{ fn: "sum_inc", args: [[1, 2, 3]], expected: 9 }],
    note: "recursive function may call a non-recursive total helper; cycle check clean",
  },
  {
    id: "rec-pos-division-literal-total",
    feature: "totality_guards",
    expect: "valid",
    source: `fn halfsum(n: num) -> num decreasing n {
  if n <= 0 { 0 }
  else {
    if n > 9007199254740991 { 0 }
    else { n / 2 + halfsum(n - 1) }
  }
}`,
    evals: [{ fn: "halfsum", args: [4], expected: 5 }],
    note: "division by nonzero literal 2 discharged statically",
  },
  {
    id: "rec-pos-ack-lexicographic",
    feature: "lexicographic_recursion",
    expect: "valid",
    source: `fn ack(m: num, n: num) -> num decreasing (m, n) {
  if m > 9007199254740991 || n > 9007199254740991 { 0 }
  else {
    if m <= 0 { n + 1 }
    else {
      if n <= 0 { ack(m - 1, 1) }
      else { ack(m - 1, ack(m, n - 1)) }
    }
  }
}`,
    evals: [
      { fn: "ack", args: [0, 3], expected: 4 },
      { fn: "ack", args: [1, 2], expected: 4 },
      { fn: "ack", args: [2, 2], expected: 7 },
    ],
    note: "lexicographic measure (m,n): m decreases when m>0, n decreases when m equal and n>0",
  },

  // ---------------- Negative: diagnostics with stable codes ----------------
  {
    id: "rec-neg-missing-measure",
    feature: "diagnostics",
    expect: "invalid",
    expectedCodes: ["RECURSION_MEASURE_REQUIRED"],
    source: `fn loop(n: num) -> num {
  if n <= 0 { 0 } else { loop(n - 1) }
}`,
    note: "self-recursion without a decreasing annotation rejected",
  },
  {
    id: "rec-neg-unknown-measure",
    feature: "diagnostics",
    expect: "invalid",
    expectedCodes: ["RECURSION_MEASURE_UNKNOWN"],
    source: `fn f(n: num) -> num decreasing m {
  if n <= 0 { 0 } else { f(n - 1) }
}`,
    note: "measure must name a parameter",
  },
  {
    id: "rec-neg-domain-unproven-float-hazard",
    feature: "diagnostics",
    expect: "invalid",
    expectedCodes: ["RECURSION_MEASURE_DOMAIN_UNPROVEN"],
    source: `fn plus(n: num, b: num) -> num decreasing n {
  if n <= 0 { b } else { 1 + plus(n - 1, b) }
}`,
    note: "finite IEEE-754 num: for n > 2^53, n-1 may equal n; safe-int guard required",
  },
  {
    id: "rec-neg-non-decreasing-same",
    feature: "diagnostics",
    expect: "invalid",
    expectedCodes: ["RECURSION_NOT_DECREASING"],
    source: `fn f(n: num) -> num decreasing n {
  if n <= 0 { 0 }
  else { if n > 9007199254740991 { 0 } else { f(n) } }
}`,
    note: "same argument does not decrease",
  },
  {
    id: "rec-neg-growing",
    feature: "diagnostics",
    expect: "invalid",
    expectedCodes: ["RECURSION_NOT_DECREASING"],
    source: `fn f(n: num) -> num decreasing n {
  if n <= 0 { 0 }
  else { if n > 9007199254740991 { 0 } else { f(n + 1) } }
}`,
    note: "growing argument rejected",
  },
  {
    id: "rec-neg-no-base-positive-bound",
    feature: "totality_diagnostics",
    expect: "invalid",
    expectedCodes: ["RECURSION_BASE_MISSING"],
    source: `fn f(n: num) -> num decreasing n {
  if n > 9007199254740991 { 0 } else { f(n - 1) }
}`,
    note: "no positive/base guard; recursion not bounded below",
  },
  {
    id: "rec-neg-recursion-in-base-branch",
    feature: "totality_diagnostics",
    expect: "invalid",
    expectedCodes: ["RECURSION_BASE_MISSING"],
    source: `fn f(n: num) -> num decreasing n {
  if n <= 0 { if n > 9007199254740991 { 0 } else { f(n - 1) } } else { n }
}`,
    note: "recursion on non-positive measure branch rejected",
  },
  {
    id: "rec-neg-wrong-guard-negative",
    feature: "totality_diagnostics",
    expect: "invalid",
    expectedCodes: ["RECURSION_BASE_MISSING"],
    source: `fn f(n: num) -> num decreasing n {
  if n > 0 { 0 }
  else { if n > 9007199254740991 { 0 } else { f(n - 1) } }
}`,
    note: "base on positive side, recursion on negative side rejected",
  },
  {
    id: "rec-neg-mutual",
    feature: "diagnostics",
    expect: "invalid",
    expectedCodes: ["MUTUAL_RECURSION_FORBIDDEN"],
    source: `fn even(n: num) -> bool decreasing n {
  if n <= 0 { true } else { if n > 9007199254740991 { false } else { odd(n - 1) } }
}
fn odd(n: num) -> bool decreasing n {
  if n <= 0 { false } else { if n > 9007199254740991 { false } else { even(n - 1) } }
}`,
    note: "mutual recursion remains forbidden even with per-function measures",
  },
  {
    id: "rec-neg-callback-fold",
    feature: "diagnostics",
    expect: "invalid",
    expectedCodes: ["RECURSION_CALLBACK_UNSUPPORTED"],
    source: `fn f(xs: list<num>) -> list<num> decreasing len(xs) {
  fold(xs, [], f)
}`,
    note: "recursive function passed as combinator callback rejected",
  },
  {
    id: "rec-neg-list-no-decrease",
    feature: "list_recursion",
    expect: "invalid",
    expectedCodes: ["RECURSION_NOT_DECREASING"],
    source: `fn f(xs: list<num>) -> num decreasing len(xs) {
  if len(xs) <= 0 { 0 } else { 1 + f(xs) }
}`,
    note: "same list argument does not decrease",
  },
  {
    id: "rec-neg-list-slice-zero",
    feature: "list_recursion",
    expect: "invalid",
    expectedCodes: ["RECURSION_NOT_DECREASING"],
    source: `fn f(xs: list<num>) -> num decreasing len(xs) {
  if len(xs) <= 0 { 0 } else { 1 + f(slice(xs, 0, len(xs))) }
}`,
    note: "slice length 0 is not a structural decrease",
  },
  {
    id: "rec-neg-at-unguarded-base",
    feature: "totality_diagnostics",
    expect: "invalid",
    expectedCodes: ["TOTALITY_AT_UNGUARDED"],
    source: `fn f(xs: list<num>) -> num decreasing len(xs) {
  if len(xs) <= 0 { at(xs, 0) }
  else { at(xs, 0) + f(slice(xs, 1, len(xs))) }
}`,
    note: "at in empty branch not discharged",
  },
  {
    id: "rec-neg-slice-unguarded-base",
    feature: "totality_diagnostics",
    expect: "invalid",
    expectedCodes: ["TOTALITY_SLICE_UNGUARDED"],
    source: `fn f(xs: list<num>) -> num decreasing len(xs) {
  if len(xs) <= 0 { len(slice(xs, 1, len(xs))) }
  else { 1 + f(slice(xs, 1, len(xs))) }
}`,
    note: "slice in empty branch not discharged",
  },
  {
    id: "rec-neg-slice-k2-unguarded",
    feature: "totality_diagnostics",
    expect: "invalid",
    expectedCodes: ["TOTALITY_SLICE_UNGUARDED", "RECURSION_NOT_DECREASING"],
    anyCodes: true,
    source: `fn f(xs: list<num>) -> num decreasing len(xs) {
  if len(xs) <= 0 { 0 } else { at(xs, 0) + f(slice(xs, 2, len(xs))) }
}`,
    note: "slice decrement 2 needs len >= 2 guard, len > 0 is insufficient",
  },
  {
    id: "rec-neg-div-zero-literal",
    feature: "totality_diagnostics",
    expect: "invalid",
    expectedCodes: ["TOTALITY_DIVISION_BY_ZERO"],
    source: `fn f(n: num) -> num decreasing n {
  if n <= 0 { 0 }
  else { if n > 9007199254740991 { 0 } else { n / 0 + f(n - 1) } }
}`,
    note: "division by zero literal rejected as non-total",
  },
  {
    id: "rec-neg-divisor-unproven",
    feature: "totality_diagnostics",
    expect: "invalid",
    expectedCodes: ["TOTALITY_DIVISOR_UNPROVEN"],
    source: `fn f(n: num, d: num) -> num decreasing n {
  if n <= 0 { 0 }
  else { if n > 9007199254740991 { 0 } else { n / d + f(n - 1, d) } }
}`,
    note: "dynamic denominator without nonzero guard rejected",
  },
  {
    id: "rec-neg-nested-recursive-arg",
    feature: "numeric_recursion",
    expect: "invalid",
    expectedCodes: ["RECURSION_NOT_DECREASING"],
    source: `fn f(n: num) -> num decreasing n {
  if n <= 0 { 0 }
  else { if n > 9007199254740991 { 0 } else { f(f(n - 1)) } }
}`,
    note: "nested recursive call argument not a syntactic strict decrease",
  },
  {
    id: "rec-neg-return-type-mismatch",
    feature: "diagnostics",
    expect: "invalid",
    expectedCodes: ["TYPE_MISMATCH"],
    source: `fn f(n: num) -> bool decreasing n {
  if n <= 0 { 0 }
  else { if n > 9007199254740991 { 0 } else { f(n - 1) } }
}`,
    note: "recursion does not bypass ordinary typing",
  },
  {
    id: "rec-neg-measure-param-type",
    feature: "diagnostics",
    expect: "invalid",
    expectedCodes: ["RECURSION_MEASURE_TYPE"],
    source: `fn f(xs: list<num>) -> num decreasing xs {
  if len(xs) <= 0 { 0 } else { 1 + f(slice(xs, 1, len(xs))) }
}`,
    note: "list measure must be written len(xs)",
  },
  {
    id: "rec-neg-measure-len-on-num",
    feature: "diagnostics",
    expect: "invalid",
    expectedCodes: ["RECURSION_MEASURE_TYPE"],
    source: `fn f(n: num) -> num decreasing len(n) {
  if n <= 0 { 0 } else { if n > 9007199254740991 { 0 } else { f(n - 1) } }
}`,
    note: "len measure requires list parameter",
  },
  {
    id: "rec-neg-helper-partial-at",
    feature: "helper_calls",
    expect: "invalid",
    expectedCodes: ["TOTALITY_AT_UNGUARDED"],
    source: `fn h(xs: list<num>) -> num { at(xs, 0) }
fn f(xs: list<num>) -> num decreasing len(xs) {
  if len(xs) <= 0 { 0 } else { h(xs) + f(slice(xs, 1, len(xs))) }
}`,
    note: "helper called by recursive function must also be total",
  },
  {
    id: "rec-neg-map-callback-recursion",
    feature: "diagnostics",
    expect: "invalid",
    expectedCodes: ["RECURSION_CALLBACK_UNSUPPORTED"],
    source: `fn f(xs: list<num>) -> list<num> decreasing len(xs) {
  map(xs, f)
}`,
    note: "recursive function passed to map rejected",
  },
];

export const FOLD_SCAN_SOURCES = {
  sum_fold: `fn add(acc: num, x: num) -> num { acc + x }
fn sum_fold(xs: list<num>) -> num { fold(xs, 0, add) }`,
  len_fold: `fn count(acc: num, x: num) -> num { acc + 1 }
fn len_fold(xs: list<num>) -> num { fold(xs, 0, count) }`,
  rev_fold: `fn snoc(acc: list<num>, x: num) -> list<num> { concat([x], acc) }
fn rev_fold(xs: list<num>) -> list<num> { fold(xs, [], snoc) }`,
  prefix_scan: `fn add(acc: num, x: num) -> num { acc + x }
fn prefix_scan(xs: list<num>) -> list<num> { scan(xs, 0, add) }`,
  fact_fold: `fn mul(acc: num, x: num) -> num { acc * x }
fn fact_fold(n: num) -> num { fold(range(1, n + 1), 1, mul) }`,
  fib_fold: `fn fib_step(acc: { a: num, b: num }, i: num) -> { a: num, b: num } {
  { a: acc.b, b: acc.a + acc.b }
}
fn fib_fold(n: num) -> num {
  fold(range(0, n), { a: 0, b: 1 }, fib_step).a
}`,
};
