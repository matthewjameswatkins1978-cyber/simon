# SIMON-LOGIC-002 — Experiments

## Environment and reproduction

- Worktree: `F:\Projects\simon-research-logic`, branch `research/logic`, parent Round 1
  commit `8b004f729cfde861f48eb45fae9def34bc5a9603`.
- System under test (SUT): pinned commit
  `cd758327052e43ca1e51fd3f4ccf82c36b9495c0`, extracted with `git archive` to the OS temp
  directory and bundled with local esbuild (`../simon/node_modules/.bin/esbuild.cmd` or
  `ESBUILD_BIN`; no install/download). No pinned files were checked out over this branch.
- Node observed: v24.19.0, Windows / PowerShell 7. No network, no model/API calls, no new
  packages, no writes outside `research/logic/round2/` (temp extraction outside repo).
- Command:

```powershell
cd F:\Projects\simon-research-logic
node research/logic/round2/run.mjs
```

Outputs: `research/logic/round2/results.json`,
`research/logic/round2/fixtures/repair-tasks.json`,
`research/logic/round2/fixtures/heldout-tasks.json`.

Observed runtime on the committed run: **127.3 ms** for 474 executable pinned/protocol
checks plus 55 proposal-policy fixtures and 24 corpus validations (single run, Node
v24.19.0; timing varies between runs). The deterministic counts below are the primary
evidence.

`--strict` makes the runner exit non-zero when any pinned fixture, patch check, proposal
policy check or corpus validation fails. At pinned revision it exits non-zero (the 30
failures below are real findings against the independent oracle). Without `--strict` it
exits 0 after writing `results.json`, which is intended for research runs.

## Method and independence

`lib/oracle.mjs` defines an independent expression-tree evaluator, precedence printer,
normalised golden AST schema, rational/`hold` reference helpers and a focused proposal
classifier. Expected values/types/ASTs are computed from documented rules, not by
round-tripping pinned parser/formatter/evaluator. The pinned bundle is loaded only as the
SUT.

Fixture families and sizes (from `results.json` `coverage.kinds`):

| Kind | Count | Notes |
|---|---:|---|
| plan | 398 | check + plan state value/error comparisons; generated precedence/pipeline/record/scope/unicode/adversarial/format fixtures |
| format | 46 | check original + plan; format; recheck; AST preserved; plan value; idempotence |
| ast | 12 | independently specified golden AST shapes for precedence, pipe, unary, field, shorthand, update |
| check | 6 | expected invalid status + diagnostic codes (Unicode rejections) |
| inspect | 4 | `inspect({kind:"at"})` kind/type/span/scope expectations |
| holes | 4 | expected status, hole names/types, forbidden synthetic scope prefix |
| **Pinned fixtures total** | **470** | plus 4 revision/patch protocol checks (`coverage.features` total 474) |

Feature coverage (`coverage.features`):

| Feature | Checks | Pass | Fail |
|---|---:|---:|---:|
| precedence | 130 | 130 | 0 |
| pipeline_direct_equivalence | 131 | 131 | 0 |
| F01_pipeline_hygiene | 125 | 118 | 7 |
| F02_format_reparse | 41 | 21 | 20 |
| record_update | 18 | 18 | 0 |
| unicode | 11 | 9 | 2 |
| lexical_scope | 9 | 9 | 0 |
| typed_hole | 3 | 2 | 1 |
| node_metadata | 2 | 2 | 0 |
| stale_revision | 2 | 2 | 0 |
| repair_identity | 2 | 2 | 0 |
| **Total** | **474** | **444** | **30** |

Pinned fixture pass rate: **440/470 (93.6%)**; including 4/4 patch protocol checks,
**444/474 (93.7%)**. Harness exceptions: **0**.

### Independent fixture generator (`lib/generator.mjs`)

- **Precedence seed 20261217**: 30 seeded numeric trees + 14 seeded boolean trees emitted
  twice each (minimal and fully parenthesised: 88 fixtures), plus exhaustive operator-pair
  and associativity trees, short-circuit division-by-zero probes, and golden AST fixtures.
  Every expected value comes from `evalNode`; every minimal expression is printed with the
  independent precedence table (pipe 0, `||` 1, `&&` 2, equality 3, relational 4,
  additive 5, multiplicative 6, unary/postfix above).
- **Pipeline ↔ direct equivalence**: 7 LHS shapes (literal, arithmetic, unary, field
  access, nested pipe, call) × 9 targets (user `id/add1/sq/sum2/max2`; builtins
  `abs/max/min/clamp`) × 2 forms (direct call / pipe) = 126 fixtures, plus 5 chained
  pipeline fixtures. All 131 passed.
- **Adversarial synthetic-binding family (F01)**: 3 builtins (`max`, `min`, `clamp`) ×
  authored identifier `__pipe_K` for K = 1..40 = 120 fixtures, plus the exact review probe,
  a controlled user-function pipe fixture, and metadata/hole-scope fixtures. Expected values
  are direct-call values computed without relying on implementation IDs.
- **Record updates**: 6 positive updates (simple, arithmetic, shorthand, pipe value, mixed
  types, shadowed base) + 7 negative error cases + 4 golden AST cases = 18; all passed.
- **Lexical scope**: 4 positive (sequential let, shadowing, hidden if-branch let, parameter
  shadow) + 5 negative (undefined, forward reference, reserved builtin/function, non-ASCII
  identifier) = 9; all passed.
- **Format context cross-product**: 3 numeric base pipes × 10 contexts, 1 boolean base × 6
  contexts, 1 record base × 2 contexts = 38 fixtures, plus 3 explicit review probes; each
  checks original plan value, format→recheck validity, normalized AST preservation, plan
  value equality, and formatter idempotence.

### Proposal policy fixtures (`lib/proposal.mjs`)

55 proposal fixtures, separate from pinned pass/fail because the pinned revision does not
implement Simon-P syntax. The classifier checks the proposed grammar/precedence policy:
expression body 7, range 11, rational 17, timed/timing 20 (groups overlap by feature;
total 55 unique fixtures).

- Policy consistency: **55/55 pass**.
- Independent semantic oracle checks (rational literals/`rat` against `refRat`,
  matched-pair descriptors): **55/55 pass**.
- Matched pairs (`brace`↔`=`, `rat`↔sugar, `hold`↔`@`, range/baseline pairs): **10/10
  checked, 10/10 semantic descriptors equal**.
- Pinned behaviour: **7 valid baseline controls**, **48 invalid**; **0 new-syntax fixtures
  accepted at pinned**. All 19 valid new-syntax proposal fixtures were rejected by pinned
  (expected for proposal-only syntax: `UNEXPECTED_TOKEN` for expression body/range/rational
  literal, `UNEXPECTED_CHAR` for `@`). Explicit `rat(…)`/`hold(…)` currently fail with
  `UNKNOWN_FUNCTION` at pinned (the pinned implementation has `time.rat` and no `hold`;
  these are proposal constructors, not claims about current core).

Proposed precedence (highest to lowest) encoded in the policy:

1. calls, field access, parentheses, ordinary unary (`-`, `!`)
2. `*`, `/`, `%`
3. `+`, `-`, `++`
4. `..` (range, non-associative)
5. `@` (timed segment, non-associative)
6. `<`, `<=`, `>`, `>=`, `==`, `!=`
7. `&&`, `||`
8. `|>` (pipeline, lowest, left-associative)

This preserves all existing relative operator orders. Notable policy decisions tested:
`a + b @ 1/4r` = `hold(a + b, rat(1,4))`; `-1 @ 1/4r` = `hold(-1, rat(1,4))`;
`x @ 1/4r |> f()` = `f(hold(x, rat(1,4)))`; `0..8 |> map(step)` =
`map(range(0,8), step)`; `(a > b) @ 1/4r` allowed while `a > b @ 1/4r` requires
parentheses; `0..8..16` and `a @ b @ c` rejected as chained; `0.25r`, `1/4.5r`, `1/4rr`,
`1 / 4r` rejected as malformed rationals; `x @ 0/4r` and `x @ rat(1,-4)` rejected as
non-positive durations; `x @ 0.25` and `x @ 1/4` rejected as numeric durations with an
exact-constructor suggestion; expression bodies allow newlines after `=`, after operators,
before `|>`, and inside delimiters, but not before other top-level infix operators.

### Corpus and held-out tasks (`lib/corpus.mjs`, `fixtures/*.json`)

- 12 compact **repair** tasks (10 current-A+ source/task pairs + 2 proposal-only policy
  tasks) all validated: **12/12 pass**.
- 12 **held-out** tasks (10 valid current-A+ tasks with independent `oracleExpression`
  trees + 2 proposal policy tasks) all validated: **12/12 pass**.
- Corpus validation checks original status/error/hole metadata, reference completion plan
  value, and independent oracle expression evaluation. Held-out tasks use a different seed
  (`0x5EED2026`) and distinct constants/identifiers.
- **Model accuracy: NOT_MEASURED.** No live/paid model or API was called; no first-pass,
  repair, token or latency claims are made.

## Observed pinned failures (30/470)

Failure stages from `results.json`:

| Stage | Count | Fixtures/features |
|---|---:|---|
| format-recheck | 13 | 12 F02 + 1 Unicode (formatted source fails recheck) |
| format-ast-changed | 8 | formatter loses pipe precedence/grouping; 4 of these also change value |
| value | 4 | F01 adversarial max/min/clamp and exact review probe |
| kind | 1 | F01 inspect piped LHS reports `Ident` instead of `NumLit` |
| scope-excludes | 1 | F01 target argument metadata exposes synthetic `__pipe_*` |
| hole-scope-leak | 1 | F01 holes in piped builtin args see synthetic `__pipe_*` |
| hole-expected-type | 1 | typed hole LHS of user pipe reports `unknown` instead of `num` |
| check-status | 1 | lone surrogate `\uD800` accepted while `\u{D800}` rejected |

### F01 — synthetic pipeline binding / typed holes (7 F01 + 1 typed hole failure)

- Adversarial collision family (K=1..40): `max` and `min` fail at K=11; `clamp` fails at
  K=12 (source shape changes AST id allocation). Examples:
  - `let __pipe_11 = 99; {state: 1 |> max(__pipe_11)}` expected direct value **99**,
    actual **1**.
  - `let __pipe_11 = 1; {state: 99 |> min(__pipe_11)}` expected **1**, actual **99**.
  - `let __pipe_12 = 99; {state: 100 |> clamp(0, __pipe_12)}` expected **99**, actual
    **100**.
  - Exact review probe (`let __pipe_11 = 99; state: 1 |> max(__pipe_11)`) expected **99**,
    actual **1**. The controlled user-function pipe fixture passed.
- `inspect` at the piped literal `1` reports `kind: Ident` (expected `NumLit`), with scope
  containing `__pipe_*`; inspect at a builtin target argument reports scope containing
  synthetic `__pipe_*`; holes inside `1 |> clamp(?lo, ?hi)` have expected types `num` but
  leak `__pipe_*` into their scope; `?input |> id()` reports expectedType `unknown`
  instead of `num`.
- All non-adversarial direct/pipe fixtures passed (131/131), so the failure is localised to
  builtin synthetic lowering/metadata, not general pipeline typing/evaluation.

### F02 — format/reparse and Unicode boundaries (20 F02 + 2 Unicode failures)

- **20/41 formatter fixtures fail**: 12 recheck-invalid, 8 AST-changed (4 also value-changed).
- Exact review probes:
  - `(1 |> id()) + 2` (value 3) formats to `(1 |> id() + 2)` → recheck invalid
    (`PIPE_TARGET_INVALID`, `ARITY_MISMATCH`).
  - `(1 |> box()).v` (value 1) formats to `1 |> box().v` → recheck invalid.
  - `-(1 |> add1())` (value -2) formats to `-1 |> add1()` → recheck valid but value **0**.
- Additional generated silent value changes:
  - `2 + (2 |> add1() |> sq())`: expected 11, formatted reparse gives **25**.
  - `-(2 |> add1() |> sq())`: expected -9, formatted reparse gives **1**.
  - `-(1 + 2 |> add1())`: expected -4, formatted reparse gives **-2**.
  - Four more fixtures change AST grouping without changing the observed value
    (`fmt-id1-binR`, `fmt-id1-unaryMinus`, `fmt-sumPipe-binR`, `fmt-notTrue-unaryNot`).
- Context matrix (38 cross-product fixtures): failing contexts are binary left/right/mul,
  unary minus/not, field access, field+arithmetic; passing contexts include call argument,
  builtin argument, list item, record field, record-update value, next pipe, if condition,
  pipe-into-not and boolean record field. The current formatter's parentheses policy is
  inconsistent across expression contexts.
- Unicode:
  - Valid text containing `\u0008\u000c` (backspace/formfeed) checks and plans correctly
    (`"\b\f"`), but `format()` emits JSON-style `\b`/`\f` which the lexer rejects
    (`INVALID_ESCAPE`).
  - `"\uD800"` (short-form lone surrogate) is accepted while `"\u{D800}"` is rejected
    (`INVALID_ESCAPE`), contradicting the stated lone-surrogate rejection contract.
  - Passing Unicode fixtures: raw non-ASCII text, `\u00E9`/`\u{1F3B5}`, standard escapes,
    NUL escape, and malformed `\x41`/`\u12`/`\u{110000}`/raw-newline rejections.

### Passing protocol properties

All 4 revision/repair protocol checks passed at pinned:
- wrong revision rejected `STALE_REVISION`; correct revision patches the hole and the new
  source rechecks with a different revision;
- formatting changes source revision while preserving plan value and canonical format;
  old revision is rejected against the formatted check;
- hole replacement preserves surrounding comments and source layout;
- comment/whitespace variants have distinct source revisions while normalized AST, plan
  value and canonical format agree.

## Limitations

- We did not run the pinned repository's `npm install`, `npm test` or `npm run bench`; the
  harness bundles the pinned `src/index.ts` from `git archive` via an existing local
  esbuild and calls core APIs. Full repository tests/browser/exhibit behaviour are outside
  this experiment. No files outside `research/logic/round2/` were changed.
- The prototype language inside generators is deliberately small (first-order numeric/
  boolean/text/record expressions, no recursion/closures) to keep oracle independence and
  runtime bounded. It does not exhaust all Simon syntax.
- Proposal classification is a focused lexical/ambiguity policy checker, not a second full
  parser; it validates the policy table, matched-pair descriptors, malformed patterns and
  contradiction cases, while actual parsing/typing remains for Antigravity's implementation.
- Some policy choices (e.g., whether to reject both lone-surrogate escape forms) require an
  owner decision; our fixture follows the review/conformance receipt claim that lone
  surrogates are rejected. The classifier's timed-boolean check is a line-template policy
  check, not a general precedence parser.
- Timing is a single-machine indicative number; counts are deterministic. No BPE token
  comparison, no model accuracy, no listening/visual claims.
