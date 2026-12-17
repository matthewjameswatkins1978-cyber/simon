# SIMON-LOGIC-004 — Receipt

**RESULT:** (1) Round 3 `heldout3-exact-pattern-variation` oracle corrected separately in
commit **`bba9380638b43b3dbc8609a5148ecc3c69ef1ff3`** (`list<Rat>` → `list<Segment>`) with
independent reference-semantics provenance; verified at pinned SIMON-005
`00b07a5251da0d899c933e354dc53fec038ade62`: held-out SUT **19/19** (was 18/19), no failing
tests weakened. (2) Exploratory checked structural recursion/totality prototype delivered in
`research/logic/round4/`: **35/35 fixtures pass** (12 positive, 23 negative), **6/6** same-evaluator
recursion↔fold/scan value comparisons, **7/7** actual SIMON-005 fold/scan runs, **0** harness
errors, strict exit **0**. No production edits, no production recursion, no paid compute/model
calls, no new dependencies.

**Parent research commit:** `6c39b63ac0371b3aecbe5c9a9d8b31c068103bc2`
**Correction commit:** `bba9380638b43b3dbc8609a5148ecc3c69ef1ff3`
**Reference SUT:** `00b07a5251da0d899c933e354dc53fec038ade62`
**Round 4 commit:** HEAD of `research/logic` at push (reported with final message; all new
Round 4 work is under `research/logic/round4/`).

## Reproduce

```powershell
cd F:\Projects\simon-research-logic
node research/logic/round4/run.mjs
node research/logic/round4/run.mjs --strict
node research/logic/round3/run.mjs --sha 00b07a5251da0d899c933e354dc53fec038ade62 --out "$env:TEMP\round3-correction.json"
```

Round 3 corrected run: 79/83 actual fixtures, 0 not implemented, 4 known implementation
defects remain (`holes3-at-value`, `prec3-at-equals-parenthesised`,
`prec3-timed-eq-parenthesised`, `fmt3-simonp-precedence`); 2/2 patch, 55/55 proposal actual,
10/10 matched pairs actual equal, 19/19 held-out SUT; strict exits 1 because those 4 defects
remain. Round 4 strict exits 0. Observed Round 4 runtime 348 ms (single Node v24.19.0 run,
includes temp SUT load + tokenizer import; indicative only).

## Key measured evidence

- **Termination ≠ resource bound:** accepted/total `fib` at `fib(18)` exhausts default 50,000
  fuel (fuel 50,001, 4,165 recursive calls before stop); with 5,000,000 fuel returns 2584 using
  100,326 fuel and 8,360 recursive calls; `fib(20)`=6765 using 262,686 fuel.
- **Depth cap:** accepted/total list recursion `llen`/`lrev` at len 40 fails default
  `maxCallDepth=32` (`CALL_DEPTH_EXCEEDED`); actual SIMON-005 `len_fold` on len 40 succeeds
  with fuel 208, allocations 3, depth 2.
- **Fold/scan vs recursion (same evaluator):** list20 sum fuel 104 vs 518, depth 2 vs 21;
  list20 length 104 vs 478; list20 reverse 334 vs 768; factorial5 38 vs 81; fib18 207 vs
  100,326. Recursion source smaller only for fib18 (46 vs 82 lexical tokens), but ~485× fuel.
- **Actual SIMON-005 fold/scan:** 7/7 pass with values matching prototype fold/scan; e.g.
  `sum_fold` 210 (fuel 108, depth 2), `rev_fold` reversed, `prefix_scan` prefix sums,
  `fact_fold` 120, `fib_fold` 2584 (fuel 193, depth 2).
- **IEEE-754 hazard proven by fixture:** naive `n <= 0 else f(n-1)` over bare `num` rejected
  `RECURSION_MEASURE_DOMAIN_UNPROVEN`; safe-int guard `<= 9007199254740991` required.
- **describe() budget:** minimal reference context 1,216 o200k / 1,210 cl100k; adding 2 concise
  recursion rules 1,335/1,328 (under 1,500, +119/+118). All-stdlibs context baseline 3,175/3,160
  already exceeds 1,500 before recursion (separate discovery-budget finding).
- **Diagnostics:** stable codes for measure required/unknown/type/domain, not decreasing,
  base missing, mutual recursion, callback recursion, totality guards (`at`, `slice`, `/0`,
  unproven divisor), plus type/scope errors.

## Limitations

- Prototype subset/interpreter only; no production parser/checker/evaluator/GBNF/formatter/patch
  integration, no recursive data types/pattern matching, no TCO.
- Numeric recursion conservatively requires safe-integer guard because Simon has only finite
  IEEE-754 `num`.
- Totality is modulo configured resource caps; list outputs may still hit `maxListLength`.
- Lexicographic termination checker is per-call component decrease with branch facts, not full
  size-change analysis.
- Actual SUT validation covers fold/scan semantics only; no production recursion exists.
- No live model or human readability trials; model accuracy remains `NOT_MEASURED`.

## Coordination and handoff

- Correction published separately before Round 4 commit; no live Antigravity Pi session was
  connected for direct messaging, and no genuine implementation dependency required one. No
  edits to `F:\Projects\simon` or other research worktrees.
- Recommendation: keep production recursion deferred; prefer bounded folds/scans; if revisited,
  adopt safe-int guard + structural measure + branch-fact totality + mandatory caps + explicit
  stack/depth policy. Details in `RECOMMENDATIONS.md`.
