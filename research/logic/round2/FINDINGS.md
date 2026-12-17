# SIMON-LOGIC-002 — Findings

Evidence labels: **[EXPERIMENTAL]** = measured by the independent harness in this lane
against pinned `cd7583…`; **[POLICY]** = independently specified proposal policy, not
implemented at pinned; **[ANALYSIS]** = interpretation/recommendation from evidence;
**[ESTABLISHED]** = prior Round 1/literature context.

## 1. Bottom line

The independently specified oracle agrees with the pinned implementation on most ordinary
A+ semantics, but confirms and localises the high-value defects that make Simon vulnerable
to miscompilation or misrepair:

- **Good news / measured positives**: 131/131 pipeline-vs-direct equivalence fixtures,
  130/130 precedence/associativity fixtures, 12/12 golden AST fixtures, 18/18 record
  update fixtures, 9/9 lexical-scope fixtures, 2/2 node-metadata fixtures and 4/4
  stale-revision/repair-protocol checks passed. The core A+ semantics are predictable when
  no synthetic pipeline binding or formatter boundary is involved.
- **Pinned failures**: 30/470 fixtures fail, concentrated in four mechanisms:
  1. **F01 synthetic pipeline binding / typed holes** — 7 F01 + 1 typed-hole failure;
     adversarial authored `__pipe_K` collisions occur at AST-id-dependent K (max/min K=11,
     clamp K=12), inspect metadata is corrupted, synthetic names leak into scopes and the
     piped-LHS hole loses expected type.
  2. **F02 formatter/reparse** — 20 failures (12 recheck-invalid, 8 AST-changing, 4 of
     those silently changing values), plus backspace/formfeed `\b`/`\f` escape boundary.
  3. **Unicode contract consistency** — 2 failures: `\u0008`/`\u000c` formatter roundtrip
     and short-form lone surrogate acceptance vs brace-form rejection.
  4. **Typed-hole expected type on pipe LHS** — 1 failure (`unknown` instead of `num`).
- **Proposal-only Simon-P syntax** is deliberately separated: 55/55 policy and 55/55
  independent semantic-oracle checks pass (10/10 matched pairs equal); pinned accepts 0 new
  syntax fixtures, as expected. These are acceptance fixtures for the proposed syntax, not
  claims that it currently works.
- **Repair corpus / held-out tasks** are prepared and oracle-validated (12/12 and 12/12);
  model accuracy is **NOT_MEASURED** because no live/paid model calls were authorised or
  made.

## 2. Analysis vs experiment: independent oracle design

The pinned implementation is only a system under test. `lib/oracle.mjs` independently
implements:

- arithmetic/boolean/text/record evaluation for generated expression trees;
- a precedence-aware source printer whose table encodes the documented A+ order
  (`|>` 0, `||` 1, `&&` 2, equality 3, relational 4, additive 5, multiplicative 6,
  unary/postfix above);
- a normalised golden AST schema (types, binders, blocks, pipe/update/shorthand
  provenance);
- rational `rat`/`hold` reference helpers and a focused proposal lex/ambiguity classifier.

Every expected value is computed before running the pinned code. This matters because a
formatter/parser roundtrip test alone can pass when both sides share the same bug; here the
generated expectations expose silent value changes (e.g., 11→25, −9→1, −2→0) that a
roundtrip-only harness might miss.

## 3. F01 — synthetic binding hygiene and metadata (experimental)

Observed at pinned `cd7583…`:

- **AST-id-dependent collision is systematic and reproducible.** In the generated family
  with authored `let __pipe_K = V`:
  - `max`: LHS 1, authored 99 → expected 99, actual **1** at K=11;
  - `min`: LHS 99, authored 1 → expected 1, actual **99** at K=11;
  - `clamp`: LHS 100, authored 99 → expected 99, actual **100** at K=12.
  Other K values in 1..40 pass, showing the collision is keyed to internal node-ID
  allocation rather than a hidden reserved prefix alone. The exact review probe also
  returns **1** instead of **99**.
- **Metadata corruption**: `inspect({kind:"at"})` on the numeric piped LHS reports
  `kind: "Ident"` with synthetic scope `__pipe_*` instead of `NumLit` and original scope.
  Target arguments and typed holes in builtin pipes also observe synthetic `__pipe_*`
  bindings in their scope.
- **Expected-type loss**: `?input |> id()` reports hole `expectedType: "unknown"` rather
  than `num`; expected type of the piped first argument is not propagated into the LHS hole.
- **Scope of defect**: all 131 direct/pipe equivalence fixtures without authored
  adversarial identifiers pass, and the controlled user-function pipe fixture with an
  authored `__pipe_7` binding passes. The defect is in the builtin pipeline lowering that
  constructs a synthetic named binding/identifier and reuses the LHS id/span — not in
  ordinary pipeline typing/evaluation.

**Analysis**: Any synthetic binding must be hygienic at the semantic and metadata layers:
it must not be resolvable by user identifiers, must not enter user-visible scopes, and must
not overwrite node IDs/spans used by `inspect`/`patchNode`. The cleanest repair is to pass
the pre-evaluated/pre-typed first argument directly into the builtin checker/evaluator
rather than constructing a synthetic source identifier. [ANALYSIS]

## 4. F02 — formatter/reparse and identity (experimental)

The formatter loses required grouping around `PipeExpr` in multiple contexts:

- **Recheck invalid (12 fixtures)**: binary-left (`(1 |> id()) + 2` →
  `(1 |> id() + 2)`), binary-multiply, field access on pipe (`(1 |> box()).v` →
  `1 |> box().v`), boolean binary contexts, and field arithmetic. Pinned reports
  `PIPE_TARGET_INVALID`/`ARITY_MISMATCH` on recheck.
- **AST changed (8 fixtures, 4 silent value changes)**:
  - `-(1 |> add1())`: expected −2, formatted/reparsed **0**;
  - `2 + (2 |> add1() |> sq())`: expected 11, formatted/reparsed **25**;
  - `-(2 |> add1() |> sq())`: expected −9, formatted/reparsed **1**;
  - `-(1 + 2 |> add1())`: expected −4, formatted/reparsed **−2**;
  - four more fixtures (`fmt-id1-binR`, `fmt-id1-unaryMinus`, `fmt-sumPipe-binR`,
    `fmt-notTrue-unaryNot`) change AST grouping while coincidentally preserving the value.
- **Context-dependent inconsistency**: 21/41 formatter fixtures pass (e.g., pipe inside call
  argument, builtin argument, list item, record field, if condition, next pipe), while 20
  fail (binary left/right/mul, unary minus/not, field access, review probes). A
  precedence-aware formatter or conservative parenthesisation around pipes in non-atomic
  contexts is required; AST preservation (not just value equality or recheck validity) must
  be tested.
- **Unicode formatter boundary**: valid text with `\u0008\u000c` plans correctly to
  `"\b\f"`, but `format()` emits JSON-style `\b`/`\f` that the lexer rejects with
  `INVALID_ESCAPE`.

## 5. Unicode escape consistency (experimental + policy question)

- Pinned rejects `"\u{D800}"` (`INVALID_ESCAPE`) but accepts `"\uD800"` as valid text.
  The SIMON-004 receipt states Unicode escapes reject lone surrogates `0xD800..0xDFFF`;
  this is an inconsistency. Our fixture treats short-form lone surrogate as invalid per
  that contract. [EXPERIMENTAL + ANALYSIS]
- Other Unicode fixtures pass: raw non-ASCII, `\u00E9`/`\u{1F3B5}`, `\n\t\r\"\\`, NUL,
  malformed `\x41`, `\u12`, `\u{110000}`, raw newline inside string.
- **Policy decision for owner/Antigravity**: either reject both escaped forms or document
  a deliberate UTF-16 lone-surrogate policy and update the receipt/tests. Do not leave the
  two forms inconsistent.

## 6. What passed: confidence in the semantic spine (experimental)

- **Precedence/associativity**: 130/130 fixtures including 44 seeded trees in minimal and
  fully parenthesised spellings, operator-pair/associativity cases, short-circuit
  `&&`/`||` around division by zero, and 12 golden AST shapes (binary, pipe, unary, field,
  record shorthand, record update). The documented A+ precedence order matches the pinned
  parser on all tested trees.
- **Pipeline vs direct call**: 131/131 equality fixtures across literals, arithmetic,
  unary, field access, nested pipes and calls over user functions and builtins; chained
  left-associative pipes pass.
- **Immutable record update**: 18/18 positive/negative/golden-AST fixtures; closed-record
  updates reject unknown field, non-record base, multiple bases, duplicate field, type
  mismatch, forbidden key and empty update; shorthand and pipe-valued updates work.
- **Lexical scope**: 9/9 fixtures: sequential let, shadowing, hidden if-branch bindings,
  parameter shadowing, undefined/forward references, reserved builtin/function names,
  non-ASCII identifier rejection.
- **Revision/repair identity**: 4/4 protocol checks pass: stale revision refusal, revision
  change after format with plan preservation, comment-preserving hole patch, and separation
  of source revision vs normalised AST vs semantic value. This is a strong foundation;
  keep these as regression gates.
- **Node metadata**: ordinary hole and let-scope inspection pass; only synthetic-pipe
  metadata is corrupted (F01).

## 7. Proposal-only syntax findings (policy, not implementation)

- **Expression bodies**: `fn f(...) -> T = expr` lowers to the same typed body as braces;
  newline continuation policy tested for after `=`, after operator, before `|>`, and
  rejected before non-pipe top-level operator / empty body.
- **Range**: `0..8` matches `range(0,8)` and preserves empty/descending range policy;
  `..` is non-associative and rejects chained/unsafe/malformed forms; `0 .. 8` whitespace
  allowed.
- **Rational literals**: contiguous `1/4r` matches `rat(1,4)`; `2/8r` normalises to 1/4;
  `0/4r` is valid rational 0/1 but invalid as timed duration; `1/4` and `1 / 4` stay numeric
  division; `0.25` stays num; negative rational literals, zero denominator, decimals,
  double suffix, spaced suffix and unsafe integers produce specific policy errors; negative
  denominators are provided through explicit `rat(1,-4)` and normalise to `{n:-1,d:4}`.
- **Timed `@`/`hold`**: `value @ duration` matches `hold(value,duration)`; arithmetic binds
  tighter than `@` (`a + b @ 1/4r` = `hold(a+b, rat(1,4))`), unary minus binds tighter
  (`-1 @ 1/4r`), `@` binds tighter than `|>` (`x @ 1/4r |> f()`); range binds tighter than
  `|>`; complex boolean left operand requires parentheses; chained `@` rejected; zero,
  negative and zero-denominator durations rejected; numeric durations rejected with exact
  constructor suggestion.
- **Matched pairs**: 10/10 semantic descriptor pairs equal; independent oracle arithmetic
  for rationals matched all rational fixtures.
- **Pinned support**: 0 new-syntax fixtures accepted at pinned; 7 baseline controls pass
  (brace body, `range(0,8)` variants, numeric division/decimal); explicit `rat`/`hold`
  currently fail `UNKNOWN_FUNCTION`. These are proposal acceptance fixtures, not claims of
  existing support.

## 8. Repair corpus and held-out oracle (experimental validation; no model result)

- `fixtures/repair-tasks.json`: 12 tasks covering typed holes (numeric precedence, pipe arg,
  record update, text escape), type mismatch repairs, closed-record repair, F01 direct-call
  repair, F02 format-parentheses repair, and two proposal-only policy repairs. All 12
  oracle validations pass.
- `fixtures/heldout-tasks.json`: 12 held-out tasks with different seed/constants, including
  independent `oracleExpression` trees for hole-fill and record tasks; all 12 validate
  (including pinned reference-completion agreement for the 10 current-A+ tasks).
- No model accuracy, first-pass correctness, repair effectiveness, token or latency claims
  are made; live trials remain pending authorisation/access.

## 9. Evidence limits and unresolved questions

- Pinned full test suite/bench was not run in this lane; harness uses a temp esbuild bundle
  of pinned `src/index.ts` and core APIs. This is sufficient for the identified oracle
  behaviours but does not validate browser/exhibit/CLI packaging.
- The generator covers a bounded first-order subset; worst-case nesting/limits are not
  exhaustively explored (existing core tests cover those areas).
- Proposal policy is a specification/fixture suite, not an implementation; Antigravity must
  still implement native lexer/parser/lowering/typed operations and prove equivalence.
- Owner decisions needed: lone-surrogate policy; whether to reject `\b`/`\f` in JSON output
  by supporting them in the lexer or emitting `\u0008`/`\u000c`; `rat`/`hold` namespace
  (explicit `rat`/`hold` vs pinned `std.time`-style prefixes).
