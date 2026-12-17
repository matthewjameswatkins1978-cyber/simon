# SIMON-LOGIC-002 — Recommendations and handoff

These are research recommendations for Lucy/Antigravity; no core files were changed in
this lane. Evidence lives in `results.json` and is reproducible with
`node research/logic/round2/run.mjs`.

## Priority 1 — Repair F01 synthetic pipeline lowering (HIGH, confirmed)

**Problem:** builtin pipeline lowering inserts a named synthetic binding `__pipe_${id)` and
reuses the LHS node id/span, causing AST-id-dependent collision with authored identifiers
(`max/min` K=11, `clamp` K=12), corrupting `inspect` metadata, leaking synthetic scope into
target arguments/holes, and losing expected type on piped-LHS holes.

**Actionable repair:**
- Remove synthetic source identifiers entirely. Pass the already-checked/evaluated first
  argument as a direct argument value/type to the builtin checker/evaluator, or use a
  genuinely non-source binding representation that is unrepresentable in user source and
  never enters `nodeMap`/hole scopes.
- Ensure the LHS retains its original node id, kind, span and lexical scope; ensure target
  arguments are checked/evaluated in the original scope; ensure single evaluation of LHS.
- Propagate the builtin/user first-parameter expected type into the LHS (so
  `?input |> id()` has expected type `num`).
- Do not replace this with another reserved spelling prefix; the generated adversarial
  fixtures test names `__pipe_1..40` and should not be satisfied by hiding one prefix.

**Acceptance fixtures already in harness:**
`f01-adversarial-max-k11`, `f01-adversarial-min-k11`, `f01-adversarial-clamp-k12`,
`f01-review-probe-exact`, `f01-inspect-lhs-kind`, `f01-inspect-builtin-arg-scope`,
`f01-hole-scope-builtin-pipe`, `f01-hole-lhs-user-pipe-expected`, plus the 120-name family
and `f01-user-fn-pipe-controlled`. Suggested gate:
`node research/logic/round2/run.mjs --strict` (or filter these IDs) must pass.

## Priority 2 — Repair F02 formatter/reparse precedence (HIGH, confirmed)

**Problem:** 20/41 formatter fixtures fail: 12 recheck invalid and 8 change AST grouping
(4 silently change value: −2→0, 11→25, −9→1, −4→−2). Passing/failing contexts show the
parenthesisation policy around `PipeExpr` is inconsistent (binary/unary/field fail; call
args/list/record/if pass).

**Actionable repair:**
- Use precedence-aware formatting (or conservative parentheses around pipes in every
  non-atomic context) for `PipeExpr` as child of binary (left and right), unary, field
  access, and nested parent contexts; preserve AST identity, not merely value.
- Make canonical formatting idempotent: `format(formatAst) === format(ast)`.
- Fix text escape policy consistently: either accept `\b`/`\f` in the lexer or format
  backspace/formfeed as `\u0008`/`\u000c`; and reconcile lone surrogates (`\uD800` vs
  `\u{D800}`) per an explicit owner contract decision.
- Add the formatter context matrix and Unicode boundary fixtures as regression tests.

**Acceptance fixtures:** `f02-review-binpipe`, `f02-review-fieldpipe`,
`f02-review-unarypipe`, all `fmt-*` context fixtures, `uni-backspace-formfeed`,
`uni-lone-surrogate-short`, `uni-lone-surrogate-brace`. Suggested gate: all `format`
fixtures must preserve normalized AST, value and idempotence.

## Priority 3 — Keep the verified semantic spine as regression invariants

The following passed all independent expectations; preserve them while repairing:
- 131/131 pipeline↔direct call equivalence (non-adversarial) and 130/130 precedence/
  associativity fixtures; 12/12 golden AST shapes.
- 18/18 record-update positive/negative/shorthand/update fixtures.
- 9/9 lexical-scope fixtures (sequential let, shadowing, hidden blocks, reserved names,
  non-ASCII identifiers).
- 4/4 stale revision/repair identity protocol checks (wrong revision rejected, format
  changes source revision with same value, comment-preserving patch, source/AST/semantic
  separation). Keep these gates as part of the implementation test suite.

## Priority 4 — Simon-P proposal implementation policy and staging

Use the policy table and fixtures in `lib/proposal.mjs` as an acceptance specification, but
implement natively (no regex/text rewriting, no second parser in tests):

1. Establish authoritative checked bounded `rat(n,d)` and `hold(value,duration)` pure
   operations first. Contract: finite safe-integer components, non-zero denominator,
   positive canonical denominator, gcd normalisation, zero as 0/1; `hold` requires canonical
   strictly positive duration; reject non-canonical/invalid/non-positive with specific
   codes. Expose them consistently (decide `rat`/`hold` vs existing `std.time` prefix).
2. Add expression bodies with the continuation rules in `README.md`/`EXPERIMENTS.md`;
   preserve brace bodies and explicit return types.
3. Add `0..n` half-open range lowering to authoritative `range(start,end)`; enforce
   non-associativity, safe bounds and expansion caps before materialisation.
4. Add contiguous rational literal `1/4r` lexing/lowering to `rat`; reject malformed,
   signed, spaced, decimal, double-suffix and unsafe forms with the proposed diagnostic
   codes/fixes; keep `1/4` and `1 / 4` as numeric division and `0.25` as num.
5. Add `value @ duration` lowering to `hold`; implement the documented precedence
   (`..` > `@` > comparisons/boolean > `|>`; arithmetic/unary/calls tighter), non-associativity,
   parenthesised boolean-left rule, exact duration validation and diagnostics.
6. Bind sugar to authoritative operations so user declarations cannot redefine `..`,
   rational literals, `@`, `rat` or `hold`; keep accurate `describe()`/grammar discovery
   for enabled pure library vs capabilities.

**Proposed diagnostic codes (fixture expectations):** `EXPR_BODY_EMPTY`,
`EXPR_BODY_CONTINUATION_BEFORE_OPERATOR`, `MALFORMED_RANGE`, `CHAINED_RANGE`,
`UNSAFE_RANGE_BOUND`, `MALFORMED_RATIONAL`, `UNARY_RATIONAL_UNSUPPORTED` (fix
`use rat(-n,d)`), `INVALID_RATIONAL`, `SAFE_INTEGER_OVERFLOW`, `NUM_DURATION` (fix use
exact rational), `NON_POSITIVE_DURATION`, `CHAINED_TIMING`, `MALFORMED_TIMED`,
`TIMED_BOOLEAN_REQUIRES_PARENS`. These are proposal labels, not existing pinned codes.

Matched pairs to keep green: `brace`↔`=`, `rat`↔`1/4r` (including `2/8r`→`rat(2,8)`
normalisation and `0/4r`→0/1), `hold`↔`@`, `0..8`↔`range(0,8)`, descending/empty range,
`signed-explicit rat`, and the representative `motif()/variation()` source. The 55
proposal fixtures (55 policy/oracle, 10 matched pairs) are ready as acceptance tests; they
currently record 0 new-syntax acceptance at pinned (proposal-only, not a failure count).

## Priority 5 — Use the compact repair corpus for authorised model trials

- `fixtures/repair-tasks.json` (12) and `fixtures/heldout-tasks.json` (12) are ready for a
  small-model repair harness with independent semantic oracle fields.
- Keep the two splits separate; report first-pass correctness, repair effectiveness, token
  count, latency and model/version only after authorised live runs. No model accuracy is
  claimed here; no paid API calls were made.

## Suggested review/handoff receipt content

- Pin exact tested implementation SHA after repairs; attach our `run.mjs` output and
  failure counts before/after (expected target: 470/470 pinned fixtures, 4/4 patch checks,
  55/55 proposal policy/oracle, 24/24 corpus validations).
- Preserve Round 1 and this Round 2 lane; Lucy retains independent acceptance; Antigravity
  owns core implementation/repair. Do not merge research branches into main.
