# SIMON-LOGIC-004 — Checked structural recursion/totality & Round 3 oracle correction

Research lane work under `research/logic/` only. No production edits, no changes to other
research worktrees, no paid compute/model calls, no new dependencies.

## Part A — held-out oracle correction (separate commit `bba9380`)

`research/logic/round3/HELDOUT-ORACLE-CORRECTION.md` documents the independent semantic
justification and provenance for correcting `heldout3-exact-pattern-variation` from
`list<Rat>` to `list<Segment>`. The Round 2 expected answers remain untouched; only that
wrong held-out hole expectation was corrected and verified against pinned SIMON-005
`00b07a5251da0d899c933e354dc53fec038ade62` (held-out SUT **19/19**, no actual failures
weakened). Antigravity had no live Pi session connected for direct chat; the correction needs
no implementation change and is published on this branch for Antigravity/Lucy review.

## Part B — exploratory checked structural recursion/totality

`research/logic/round4/` contains an isolated executable prototype (not production code) of
a minimal checked structural recursion extension for Simon-P:

```simon
fn f(xs: list<num>) -> num decreasing len(xs) {
  if len(xs) <= 0 { 0 }
  else { at(xs, 0) + f(slice(xs, 1, len(xs))) }
}
fn fib(n: num) -> num decreasing n {
  if n < 2 { n }
  else { if n > 9007199254740991 { 0 } else { fib(n - 1) + fib(n - 2) } }
}
```

The prototype checks typing, call-graph cycles (mutual recursion and combinator callbacks
forbidden), termination degrees (numeric safe-int measure, list length measure, optional
lexicographic tuple), path-sensitive branch facts for totality (`at`/`slice`/divisor guards),
and evaluates with mandatory fuel/call-depth/allocation/list-length caps. It compares recursive
definitions against bounded `fold`/`scan` equivalents in the same evaluator, and executes the
fold/scan equivalents against the actual pinned SIMON-005 implementation.

## Reproduce

```powershell
cd F:\Projects\simon-research-logic
node research/logic/round4/run.mjs
node research/logic/round4/run.mjs --strict
node research/logic/round3/run.mjs --sha 00b07a5251da0d899c933e354dc53fec038ade62 --out "$env:TEMP\round3-correction.json"
```

Expected: Round 4 non-strict and `--strict` both exit **0** (35/35 fixtures, 6/6 prototype
fold comparisons, 7/7 actual SUT fold/scan, zero harness errors). The Round 3 corrected run
against `00b07a5` has 19/19 held-out SUT pass, 55/55 proposal actual, 10/10 matched pairs,
2/2 patch protocol, 79/83 actual fixtures (4 known implementation defects unchanged).

## Files

- `lib/recursion.mjs` — parser/type checker/termination-totality checker/fuel evaluator
  prototype, bounded builtins (`fold`, `scan`, `map`, `len`, `at`, `slice`, `concat`, `range`).
- `lib/fixtures.mjs` — 35 positive/negative conformance fixtures plus fold/scan sources.
- `run.mjs` — fixture runner, same-evaluator recursion↔fold/scan comparison, actual pinned
  SIMON-005 fold/scan checks, describe() token-budget and static AI-usability measurements.
- `results.json` — latest full measured evidence.
- `EXPERIMENTS.md`, `FINDINGS.md`, `RECOMMENDATIONS.md`, `SOURCES.md`, `RECEIPT.md`.
