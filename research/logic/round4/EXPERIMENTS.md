# SIMON-LOGIC-004 — Experiments

## Environment and commands

- Worktree: `F:\Projects\simon-research-logic`, branch `research/logic`.
- Parent Round 3 commit: `6c39b63ac0371b3aecbe5c9a9d8b31c068103bc2`; correction commit:
  `bba9380638b43b3dbc8609a5148ecc3c69ef1ff3`.
- Reference implementation for actual fold/scan and `describe()` measurements: pinned
  SIMON-005 `00b07a5251da0d899c933e354dc53fec038ade62` (`simon-005/pattern-language`), loaded
  by `research/logic/round3/lib/pinned.mjs` via `git archive` + local esbuild into OS temp;
  no checkout/edits to `F:\Projects\simon` or other worktrees.
- Node v24.19.0, Windows / PowerShell 7; no network, no paid calls, no installs/downloads,
  no new packages. Local existing `gpt-tokenizer` 4.1.2 (already present in
  `../simon/node_modules`) is used read-only for describe() token counts; lexical fallback is
  used if absent.
- Commands:

```powershell
cd F:\Projects\simon-research-logic
node research/logic/round4/run.mjs
node research/logic/round4/run.mjs --strict
node research/logic/round3/run.mjs --sha 00b07a5251da0d899c933e354dc53fec038ade62 --out "$env:TEMP\round3-correction.json"
```

Observed Round 4 runtime: **348 ms** on committed run (includes SUT temp-load and tokenizer
import; indicative only). Round 4 non-strict exit 0; strict exit 0. Round 3 corrected run
against `00b07a5`: non-strict exit 0; strict exit 1 because 4 known implementation defects
remain (`holes3-at-value`, `prec3-at-equals-parenthesised`, `prec3-timed-eq-parenthesised`,
`fmt3-simonp-precedence`); held-out SUT is 19/19 after correction.

## Part A — Oracle correction verification

At `00b07a5` before correction, `heldout3-exact-pattern-variation` failed only because
expected hole type was `list<{ n: num, d: num }>` (`list<Rat>`) while the hole `?motif` is on
the RHS of `fn motif() -> list<Segment> = ?motif` and the SUT correctly inferred
`list<{ duration: { d: num, n: num }, value: num }>`. The reference completion was valid and
planned `{ variation: [2@1/3r,3@1/3r,1@1/3r], total: { n: 1, d: 1 } }`.

After correction (`bba9380`), `heldout-tasks.json` hole expectation is `list<Segment>` with
`expectedTypeExpansion` and provenance; oracle compares aliases definitionally against SUT
expanded types. Round 3 corrected results at `00b07a5`:

| Check | Count |
|---|---:|
| Actual fixtures | 83 total: **79 pass / 4 fail / 0 not implemented** |
| Patch/revision protocol | **2/2 pass** |
| Round 2 proposal actual | **55/55 pass** |
| Matched pairs | **10/10 descriptors preserved and actual equal** |
| Held-out tasks SUT | **19/19 pass** (was 18/19) |
| Held-out independent validation | **19/19 pass** |
| Harness errors | **0** |

The 4 remaining failures are unchanged implementation defects listed above; no actual failing
test was relaxed.

## Part B — Prototype design checked

`research/logic/round4/lib/recursion.mjs` implements a bounded Simon-P subset parser,
bidirectional-ish type checker (num/bool/list/record, if/let, builtins), call-graph SCC
analysis, termination/totality checker, and fuel-metered evaluator.

### Proposed syntax (research only)

```simon
fn f(params) -> T decreasing <measure> { body }
```

Measures: numeric parameter (e.g. `decreasing n`), `len(xs)` for a list parameter, or
lexicographic tuple `decreasing (m, n)`.

### Proof obligations enforced

1. **Call graph**: mutual recursion cycles rejected (`MUTUAL_RECURSION_FORBIDDEN`); self
   recursion through `fold`/`scan`/`map` callback rejected
   (`RECURSION_CALLBACK_UNSUPPORTED`); recursive function must carry annotation
   (`RECURSION_MEASURE_REQUIRED`), measure must reference valid parameter/type
   (`RECURSION_MEASURE_UNKNOWN`, `RECURSION_MEASURE_TYPE`).
2. **Termination**:
   - Numeric measure: recursive call argument must be `p - k` with `k >= 1`; branch facts
     must prove `p > 0` (`RECURSION_BASE_MISSING` otherwise) and `p <= 9007199254740991`
     (`RECURSION_MEASURE_DOMAIN_UNPROVEN` otherwise because IEEE-754 `n - 1` can equal `n`
     above 2^53).
   - List measure: recursive call argument must be `slice(xs, k, len(xs))` (or
     `slice(xs,0,len(xs)-k)`) with `k >= 1`; branch facts must prove `len(xs) >= k`.
   - Lexicographic tuple: each call must decrease one component under safe/positive facts and
     leave earlier components identical; equality components fall through to later components.
3. **Totality modulo resource caps**: branch facts from `if` conditions (including `&&`/`||`/
   `!` De Morgan forms) must discharge `at` index bounds, `slice` bounds, and nonzero
   divisor/modulo. Literal `/0` → `TOTALITY_DIVISION_BY_ZERO`; unproven divisor →
   `TOTALITY_DIVISOR_UNPROVEN`; unguarded `at`/`slice` → `TOTALITY_AT_UNGUARDED` /
   `TOTALITY_SLICE_UNGUARDED`. Helpers are checked too, so a recursive function calling a
   partial helper is rejected.
4. **Resource caps remain mandatory and independent**: fuel, call depth, allocation cap, and
   list length cap are never discharged by the termination proof.

## Fixtures — 35/35 pass (12 positive, 23 negative)

| Feature | Positive | Negative |
|---|---:|---:|
| numeric recursion | 3 | 1 |
| termination vs fuel separation | 1 | 0 |
| list recursion | 4 | 2 |
| totality guards/partial ops | 2 | 8 |
| helper calls | 1 | 1 |
| lexicographic recursion | 1 | 0 |
| general recursion diagnostics | 0 | 11 |
| **Total** | **12** | **23** |

Highlights:

- Accepted: `plus`, `mult`, `factorial`, `fib` (safe guard), `llen`, `lsum` (guarded `at`),
  `lrev`, `ldouble`, `lflat`, `sum_inc` (helper), `halfsum` (literal `/2`), `ack` (lexicographic).
- Rejected with expected codes: missing/unknown/wrong-type measures, unguarded numeric domain
  (float hazard), same/growing/nested recursive args, no base positive bound, recursion in base
  branch, mutual recursion, combinator callback recursion, list same/slice-0 non-decrease,
  unguarded `at`/`slice`, k=2 slice without len>=2 guard, literal division by zero, unproven
  divisor, return type mismatch, partial helper called by recursive function.

### fib(18) — termination vs resource bound separation (executed)

`fib` with base `n < 2`, safe guard `n > 9007199254740991`, and measure `n` is accepted with
`termination:"proven"`, `totality:"proven_modulo_resource_caps"`, branching bound 2 and
exponential call-bound description.

| Call | Limits | Result | Fuel used | Recursive calls | Max depth |
|---|---|---:|---:|---:|---:|
| `fib(10)` | default 50,000 fuel | 55 | 2,118 | 176 | 10 |
| `fib(18)` | default 50,000 fuel | **`FUEL_EXHAUSTED`** | 50,001 (stopped) | 4,165 (before stop) | 18 |
| `fib(18)` | maxFuel 5,000,000 | 2584 | 100,326 | 8,360 | 18 |
| `fib(20)` | maxFuel 5,000,000 | 6765 | 262,686 | 21,890 | 20 |

Termination/totality proven does not imply feasible cost: fuel cap remains necessary.

### List recursion vs default depth cap (executed)

`llen`/`lrev` at `len=40` are accepted by the checker but fail at runtime with
`CALL_DEPTH_EXCEEDED` at default `maxCallDepth=32` (max depth reached 33). The bounded
`fold` equivalent `len_fold` on a 40-element list succeeds in actual SIMON-005 with fuel 208,
allocations 3, depth 2. Tail-call/stack policy or lowering to combinators must be decided
before production recursion.

## Recursion vs bounded fold/scan — same-evaluator comparison

Prototype evaluator only, identical cost model and default limits (fib18 both with high fuel
5,000,000 to compare values). All 6 tasks pass value equality.

| Task | Fold/scan fuel | Recursion fuel | Fold depth | Rec depth | Fold alloc | Rec alloc | Fold tokens | Rec tokens |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| list20 sum | 104 | 518 | 2 | 21 | 0 | 20 | 40 | 53 |
| list20 length | 104 | 478 | 2 | 21 | 0 | 20 | 40 | 48 |
| list20 reverse | 334 | 768 | 2 | 21 | 41 | 60 | 55 | 70 |
| factorial5 | 38 | 81 | 2 | 6 | 1 | 0 | 44 | 41 |
| fib18 | 207 | 100,326 | 2 | 18 | 20 | 0 | 82 | 46 |
| list10 prefix scan | 54 | — | 2 | — | 1 | — | 43 | — |

Observations: fold/scan wins fuel, depth, and usually source size/tokens for linear list
traversals; recursion wins source size only where the fold accumulator needs a record helper
(fib18: 46 vs 82 lexical tokens) but costs ~485× fuel because of exponential recursion.
Prefix scan has no equivalent single-measure recursion fixture without context-map helpers.

## Actual pinned SIMON-005 fold/scan execution (7/7 pass)

| Task | Value | SUT fuel | Alloc | Max depth | AST nodes | Source chars / lexical tokens |
|---|---|---:|---:|---:|---:|---:|
| sum_fold list20 | 210 | 108 | 3 | 2 | 52 | 261 / 112 |
| len_fold list20 | 20 | 108 | 3 | 2 | 52 | 265 / 112 |
| rev_fold list20 | reversed | 358 | 44 | 2 | 58 | 297 / 130 |
| prefix_scan list10 | [0,1,3,…,55] | 69 | 4 | 2 | 44 | 239 / 98 |
| fact_fold 5 | 120 | 37 | 3 | 2 | 36 | 199 / 76 |
| fib_fold 18 | 2584 | 193 | 22 | 2 | 46 | 276 / 114 |
| len_fold list40 depth contrast | 40 | 208 | 3 | 2 | — | — |

Actual SUT values match prototype fold/scan values on all tasks. Prototype cost metrics are
not directly comparable to SUT metrics (different evaluators), so the algorithmic comparison
above uses the prototype's single cost model.

## describe() budget and static AI usability

Measured with existing local `gpt-tokenizer` 4.1.2 (`o200k_base`, `cl100k_base`), no install:

| Context | Actual chars/lines | Actual tokens | + proposed 2 recursion rules | Delta | <1500 budget |
|---|---:|---:|---:|---:|---|
| Reference manifest only | 3618 / 72 | 1216 o200k / 1210 cl100k | 1335 o200k / 1328 cl100k | +119 / +118 | **yes** |
| All std libraries active | 8913 / 127 | 3175 o200k / 3160 cl100k | 3294 o200k / 3278 cl100k | +119 / +118 | **no (baseline already >1500)** |

The minimal reference context matches the SIMON-005 receipt (1216/1210); adding two concise
recursion rules leaves 165/172 tokens of headroom under 1500. The all-stdlibs context already
exceeds 1500 tokens before recursion because the active pure-library list is long — a separate
AI-usability finding, not caused by recursion.

Static AI-usability observations: every rejection has a stable code and targeted message
(safe-int guard suggestion, base-bound guidance, `slice`/`at` guard suggestions); fix examples
are short. No live model trials were run, so no first-pass/repair/token-generation claim is made.

## Limitations

- Prototype subset/interpreter only; not production syntax/parser/type/evaluator; no GBNF,
  formatter, patch protocol, or span-preserving error recovery.
- Numeric recursion is intentionally conservative: requires safe-integer guard because of
  IEEE-754; numeric measures are not integer types in Simon today.
- Totality is modulo configured runtime caps; `concat`/list outputs may still fail resource
  caps at runtime. Dynamic slice start/end and nonlinear recursion/pattern matching are not
  supported in the prototype.
- Termination proof for lexicographic measures checks per-call component decrease under
  branch facts; it does not perform full size-change/termination analysis.
- Actual SUT tests cover fold/scan semantics only; no production recursion exists to test.
- No live model/user readability trials; AI-usability evidence is static and measured.
