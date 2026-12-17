# SIMON-LOGIC-004 — Recommendations and handoff

## Immediate (Lucy/Antigravity)

1. **Accept correction `bba9380` separately.** It fixes only the wrong held-out expectation
   (`list<Rat>` → `list<Segment>`) with provenance and alias-aware comparison; Round 2 expected
   answers untouched. Verified: held-out SUT 19/19 at `00b07a5`; remaining 4 actual failures
   are unchanged implementation defects (`holes3-at-value`,
   `prec3-at-equals-parenthesised`, `prec3-timed-eq-parenthesised`, `fmt3-simonp-precedence`).
2. **No production recursion yet.** The current integration register already defers checked
   recursion; this round supports that deferral. Keep `fold`/`scan`/`map` as the supported
   bounded iteration tools; they are simpler, lower depth/fuel, and sufficient for current
   linear pattern workloads.
3. **No production dependency/coordination blocker.** No live Antigravity Pi session was
   connected; this lane modified no production files or other worktrees. Antigravity should
   treat the correction and Round 4 report as research input only.

## If checked recursion is revisited (future SIMON-006+ proposal)

1. **Surface**: minimal `fn name(params) -> Type decreasing <measure> { ... }` with
   `decreasing n`, `decreasing len(xs)`, or lexicographic tuple. Do not add general recursion,
   pattern matching, or unbounded measures in the same step.
2. **Soundness gates (all required):**
   - Self-recursion only; mutual recursion and combinator-callback recursion rejected.
   - Numeric measures require a branch fact proving `p <= 9007199254740991` and `p > 0`
     (or introduce an actual bounded-integer type/refinement; bare IEEE `num` is unsound).
   - List measures accept only recognized structural tails (`slice(xs,k,len(xs))`, `k>=1`)
     under branch facts proving `len(xs) >= k`.
   - Branch-fact totality for `at`, `slice`, `/`, `%`; helpers must be total.
   - Keep fuel, `maxCallDepth`, `maxAllocations`, `maxListLength` mandatory and document that
     termination does not imply resource feasibility.
3. **Stack/depth policy must be explicit before shipping.** Default `maxCallDepth=32` makes
   list recursion fail well before `maxListLength=2000`; either lower recursion via operator
   transformation to existing bounded folds for simple structural cases, add tail-call
   handling with a documented fuel model, or keep recursion restricted to small bounded-depth
   uses. Do not silently raise caps.
4. **Diagnostics and discovery:** adopt stable codes from Round 4 fixtures; keep `describe()`
   addition concise (two lines measured +119 o200k tokens, reference context 1,216 → 1,335,
   still below 1,500). Treat all-stdlibs `describe()` (3,175 tokens baseline) as a separate
   discovery-budget issue; don't blame recursion for it.
5. **Tests before adoption:** port the 35 Round 4 positive/negative fixtures plus
   `fib(18)` termination-vs-fuel separation and list-40 depth contrast; include actual SUT
   fold/scan equivalence checks (7/7 already green at `00b07a5`).

## AI-usability and measurement caveats

- No live model trials were run; static token/source/AST/diagnostic metrics are evidence, not
  measured first-pass/repair improvements.
- Prototype parser/evaluator is deliberately small; production GBNF/formatter/patch/spans were
  not extended or tested.
- Actual SUT measurements cover fold/scan only; recursion remains prototype-only by design.
