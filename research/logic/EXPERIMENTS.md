# SIMON-LOGIC-001 — Experiments

All experiments are isolated under `research/logic/prototypes/`, use only Node built-in
modules, and require no `npm install`. They do not modify Simon's core or host.

## Reproduce everything

Environment observed: Windows, Node **v24.19.0**, PowerShell 7. Run from the repository
root (or from the prototype directory):

```powershell
node research/logic/prototypes/run-all.mjs
```

This writes deterministic JSON to `research/logic/prototypes/prototype-results.json` and
prints the check summary:

```json
{
  "checks": {
    "canonical.equivalences": true,
    "typegen.counts+wellTypedMatch": true,
    "effects.w1-actionsEqual": true,
    "arraylang.equalResults": true,
    "arraylang.concatEqualResults": true,
    "bounded.terminationChecks": true,
    "bounded.evaluations": true
  }
}
```

Every individual prototype can also be run directly, e.g. `node
research/logic/prototypes/canonical.mjs`, and prints its own JSON. No network calls are
made. Timing figures are indicative single-machine medians and vary between runs; counts
and sizes are deterministic and are the primary evidence. The committed
`prototype-results.json` is the reference run.

### What these experiments do NOT verify
- They do not run Simon's `npm test` / `npm run bench`: `node_modules` is absent and no
  package download was performed (mission constraint / owned-directory rule). Nothing in
  `src/`, `tests/`, `docs/`, `examples/` was modified.
- They do not measure BPE/LLM tokens or live model generation/repair: no tokenizer package
  or model endpoint was installed/used. Text metrics use bytes, a transparent lexeme proxy
  (regex split of non-whitespace into identifiers/numbers/strings/punctuation), and
  `zlib.deflateRawSync(level 9)`. These are proxies, not BPE token counts.
- Prototypes are deliberately tiny subsets of a language, not a full Simon implementation.

## Prototype inventory

| # | File | Mechanism tested | Internal checks |
|---|---|---|---|
| P1 | `canonical.mjs` | Two surface syntaxes → one core IR; de Bruijn alpha canonicalisation; sorted record fields; hash-consed node hashes; structural patch locality | 8 expectation-labelled equivalence fixtures (4 equal pairs + 4 intentionally distinct/equal-hole cases) |
| P2 | `typegen.mjs` | Untyped syntax enumeration vs type-directed generation; bidirectional expected-type propagation into holes | Materialised untyped enumeration sizes 1–4 vs typed DP counts; generated terms independently type-checked; hole typing positions |
| P3 | `effects.mjs` | One capability-op AST under pure action-value semantics vs CPS algebraic-effect handlers (collect, simulate, direct, deny, multi-shot choose) | W1/W3 plan-vs-collect equality; validation timing contrasts; known evaluation results |
| P4 | `compression.mjs` | Actual example-file surface footprint; surface size proxies; canonical DAG vs tree serialisation; metric sensitivity | Reads `examples/w1..w6` read-only; deterministic sizes |
| P5 | `arraylang.mjs` | List/combinator vs rank-lifted array evaluator vs concatenative stack evaluator on six workloads | List/array results deep-equal; concat results deep-equal; shape error raised |
| P6 | `bounded.mjs` | Lexicographic structural termination checker + fuel-metered evaluator on natural-number functions | Accepted/rejected fixtures; evaluation result expectations; fuel boundary sweep |

Shared helpers: `lib.mjs` (SHA-256, canonical JSON, text stats, lexeme proxy, deflate, quantile timing). Runner: `run-all.mjs`.

---

## P1 — Canonical representation and structural editing

Fixtures cover `let`/`fn` alpha-renaming, shadowing, record field order, nested
records/actions, and hole identity. Result: **all 8 expectation checks passed**; all 4
alpha/order-equal pairs produced identical content hashes, and all 4 distinct pairs
produced different hashes (including `x+y` vs `y+x` and `?h` vs `?other`).

Hash-cons sharing on small programs:

| Program | Occurrences | Unique nodes | Sharing |
|---|---:|---:|---:|
| turtle-star-step | 16 | 15 | 6.3% |
| music-pattern | 31 | 27 | 12.9% |
| repeated-subexpr | 15 | 9 | 40.0% |

Patch locality on wide lists (patch one literal at index `width/2`):

| Width | Total nodes | Canonical path length | Nodes changed | Changed fraction |
|---:|---:|---:|---:|---:|
| 8 | 9 | 2 | 3 | 0.3333 |
| 64 | 65 | 2 | 3 | 0.0462 |
| 256 | 257 | 2 | 3 | 0.0117 |

Deep-chain patch test also changed `pathLength+1` nodes (not a fraction of the whole tree).
Interpretation: path-addressed patching is local in tree depth/siblings, preserving
unrelated subtrees and hashes; ideal for revision-bound AI edits.

*Caveat:* our canonical hash is alpha-structural, not semantic; records are sorted only
because the prototype treats record fields as unordered. This is a mechanism test, not a
claim that hash equality captures algebraic laws.

---

## P2 — Bidirectional typing vs untyped enumeration vs holes

Fixture language: base types `num`, `bool`, `list<num>`; context `x,y:num`,
`xs:list<num>`, `f:num->num`; leaves (8), unary ops (4), binary ops (4: add, mul, cons, eq)
and polymorphic `if` (ternary). Term size counts AST nodes (leaf = 1, operator = 1 + children).

Verified exact counts (sizes 1–4 materialised and type-checked; all matched DP):

| Size | Untyped total | Well-typed total | Num | Bool | List | Well-typed fraction |
|---:|---:|---:|---:|---:|---:|---:|
| 1 | 8 | 8 | 4 | 2 | 2 | 100% |
| 2 | 32 | 12 | 12 | 0 | 0 | 37.5% |
| 3 | 384 | 80 | 56 | 16 | 8 | 20.8% |
| 4 | 4,096 | 488 | 352 | 104 | 32 | 11.9% |
| 5 | 51,200 | 2,880 | 2,144 | 592 | 144 | 5.6% |
| 6 | 663,552 | 19,744 | 14,336 | 4,352 | 1,056 | 3.0% |
| 7 | 8,978,432 | 136,128 | 99,776 | 29,984 | 6,368 | 1.5% |

At size 4, target type `num`:

- Type-directed generator: **352 generated, 352 valid**, median **0.0627 ms**.
- Untyped enumerate-only: 4,096 terms, median 0.2182 ms.
- Untyped enumerate + type-check all, keeping `num`: **352 matches**, median **73.3113 ms**
  (dominated by exception-path checking of ill-typed terms; indicative, not a general
  speedup claim).

Typed-hole test (9 leaf positions replaced by `?h` across three sample terms):
bidirectional checker assigned an expected type to **9/9** holes; bottom-up synthesis-only
assigned a type to **0/9**.

*Caveat:* first-order monomorphic subset; no lambda/map or higher-rank polymorphism here.
P2 demonstrates search-space reduction and expected-type propagation, not general inference.

---

## P3 — Action values vs algebraic-effect handlers

Same AST interpreted by a pure evaluator (capability op returns an immutable action value)
and a CPS evaluator (op calls a resumable handler).

Workload results:

| Workload | AST nodes | Pure steps | Actions planned | CPS steps | Collected actions | Same action count? |
|---|---:|---:|---:|---:|---:|---|
| W1 turtle star (36×forward+turn) | 13 | 185 | 72 | 185 | 72 | yes |
| W2 music pattern (8 notes, duplicated) | 21 | 58 | 16 | 58 | 8 | **no** (reification difference) |
| W3 invalid middle (`turn 999`) | 7 | 7 | 3 | 7 | 3 | yes |

Validation timing on W3 (`forward 10`, `turn 999`, `forward 10`):
- Action plan: `{status:"invalid_plan", error:"BOUND:turtle.turn", executed:0,
  validatedBeforeExec:1}`.
- Direct effect handler: **1 action executed** before rejection.
- Policy denial (allow only forward): plan `{status:"denied", executed:0}`; direct handler
  **1 action executed** before rejection.
- Schema-valid plan with executor throwing at index 1: `{status:"failed", executed:1,
  failedIndex:1, error:"EXECUTOR_THREW"}` (pre-validation cannot cover executor failure).

Multi-shot choice (`2 × choose([2])`): 4 outcomes, 6 branch attempts, distinct results
`1,10`, `1,20`, `2,10`, `2,20`.

Code size (function bodies counted as non-comment lines): pure evaluator 32; CPS evaluator
42; collect handler 12; choose handler 18; `validatePlan` 11. Indicative median timing
overheads on the three tiny workloads: 1.21×, 1.16×, 1.17× (CPS vs pure; small prototype,
not a claim about optimised native handlers).

Key semantic observation: W2's action-value plan duplicates actions under
`flatten([notes, reverse(notes)])` (16), while direct effects fire once at construction (8).
Action values are reifiable plans; direct effects are construction-ordered. This supports
keeping action values as the default for host pre-validation.

---

## P4 — Surface footprint, DAG compression, metric sensitivity

Actual SIMON-001 example files (read-only):

| File | Bytes | Lexemes | Deflate bytes |
|---|---:|---:|---:|
| w1_turtle_star.simon | 367 | 107 | 243 |
| w2_music_pattern.simon | 659 | 177 | 349 |
| w3_stateful_counter.simon | 802 | 212 | 373 |
| w4_physics_oscillator.simon | 1,018 | 271 | 423 |
| w5_data_transform.simon | 1,293 | 345 | 548 |
| w6_hole_incomplete.simon | 373 | 104 | 243 |

Array vs list surface fixtures (same semantics, illustrative one-line texts):

| Fixture | Bytes list → array | Lexemes list → array | Deflate list → array |
|---|---:|---:|---:|
| vectorNorm | 44 → 18 | 23 → 9 | 46 → 20 |
| scaleMatrix | 43 → 5 | 25 → 3 | 36 → 7 |
| matrixAdd | 63 → 5 | 33 → 3 | 49 → 7 |
| turtleCoords36 | 45 → 27 | 25 → 14 | 47 → 24 |
| musicPattern8 | 37 → 19 | 17 → 7 | 39 → 21 |
| normalizeMatrix | 60 → 22 | 35 → 13 | 51 → 24 |

Canonical DAG vs tree serialisation on `N` copies of one repeated formula (2,001 total
nodes at N=200; 7 unique nodes):

| Copies | Occurrences | Unique | Tree JSON bytes | DAG JSON bytes | DAG/tree |
|---:|---:|---:|---:|---:|---:|
| 2 | 21 | 7 | 554 | 196 | 0.354 |
| 10 | 101 | 7 | 2,682 | 212 | 0.079 |
| 50 | 501 | 7 | 13,322 | 292 | 0.022 |
| 200 | 2,001 | 7 | 53,222 | 592 | 0.011 |

Metric sensitivity example: inline duplicate string 92 B / 51 lexemes / 52 deflate; helper
string 75 B / 37 lexemes / 70 deflate. Bytes and lexemes prefer the helper; deflate prefers
the repeated inline form. Therefore no single proxy decides "semantic compression".

Third-party comparison only (not rerun): toke's published cl100k_base measurements show
1.30–1.34× Python tokens, 24.6% reduction from canonicalisation within toke, and compile
success not implying functional correctness. See `SOURCES.md`.

---

## P5 — List/combinator vs rank-polymorphic array vs concatenative

Six workloads; inputs: `xs=[1,2,3,4]`, `M=[[1,2,3],[4,5,6]]`, `A=[[1,2],[3,4]]`,
`B=[[5,6],[7,8]]`. All list, array and concatenative outputs matched (deep equality;
`equalResult: true` for every compared pair).

| Workload | AST nodes list → array | Bytes list → array | Eval steps list → array | Scalar ops (both) | Shape checks |
|---|---:|---:|---:|---:|---:|
| vectorNorm | 15 → 8 | 44 → 18 | 25 → 5 | 9 | 1 |
| scaleMatrix | 14 → 4 | 43 → 5 | 27 → 3 | 6 | 3 |
| matrixAdd | 16 → 4 | 63 → 5 | 24 → 3 | 4 | 3 |
| turtleCoords36 | 16 → 11 | 45 → 27 | 220 → 7 | 108 | 2 |
| musicPattern8 | 14 → 9 | 37 → 19 | 44 → 6 | 16 | 2 |
| normalizeMatrix | 21 → 11 | 60 → 22 | 51 → 7 | 12 | 6 |

Shape error test: array-mode `xs + [1,2,3]` raised `rank/length mismatch: 4 vs 3`. Static
rank/shape checking was not implemented; Remora-style dependent index types are cited as
the established mechanism for compile-time shape soundness, with higher type-system cost.

Concatenative versions (stack evaluator; quotations shown in brackets):

| Workload | Total tokens | Shuffle words | Text bytes | Eval steps | Text |
|---|---:|---:|---:|---:|---|
| vectorNorm | 6 | 1 | 22 | 12 | `[ dup * ] map sum sqrt` |
| scaleMatrix | 6 | 0 | 19 | 18 | `[ [ 2 * ] map ] map` |
| turtleCoords36 | 9 | 0 | 47 | 184 | `36 range [ 0.17453292519943295 * cos 40 * ] map` |
| musicPattern8 | 8 | 0 | 27 | 36 | `8 range [ 12 mod 60 + ] map` |

Concatenative eval-step counts include re-evaluating quotation bodies per element, so they
are not directly comparable to lifted array primitive loops; scalar operation counts were
matched in the list/array comparison. No variable binders exist in concatenative programs,
so alpha canonicalisation is unnecessary; quotation nesting is the only structure.

---

## P6 — Termination checker and fuel-bounded evaluation

Fixtures on natural numbers with partial predecessor `sub1` and lexicographic measure
annotations.

Checker results (all expectation checks matched):

| Function | Measure | Result |
|---|---|---|
| plus | `[a]` | accepted (1 call checked) |
| mult | `[a]` | accepted (1 call checked) |
| fib | `[n]` | accepted (2 calls checked) |
| ack | `[m,n]` | accepted (3 calls checked, including nested `ack(m, sub1(n))`) |
| loopBad | `[x]` | rejected: `NO_STRICT_DECREASE` |
| growBad | `[x]` | rejected: `NOT_NON_INCREASING:x` |
| swapBad | `[a,b]` | rejected: `NOT_NON_INCREASING:a` |
| evenBad | `[n]` | rejected: `MUTUAL_FORBIDDEN:oddBad` |
| oddBad | `[n]` | rejected: `MUTUAL_FORBIDDEN:evenBad` |

Checker core ~50 LOC (compareArg 13, collectCalls 10, checkFunction 27); median checking
time 0.0136 ms for the nine functions (indicative). Evaluation checks: `plus(3,4)=7`,
`mult(3,4)=12`, `fib(10)=55`, `ack(2,3)=9`.

Fuel boundary for `fib` (termination accepted; fuel limit 50,000):

| n | Result | Steps |
|---:|---|---:|
| 10 | value 55 | 1,501 |
| 15 | value 610 | 16,767 |
| 18 | **fuel exhausted** | exact 71,065 with higher limit (value 2584) |
| 20 | **fuel exhausted** | exact 186,070 with higher limit (value 6765) |
| 22 | fuel exhausted | not measured with higher limit |

Fuel-metering overhead at `fib(15)`: metered 0.4208 ms vs unmetered 0.3908 ms, ratio 1.08
(30 reps; indicative). The prototype's termination checker enforces a lexicographic
decrease for self-recursive calls and rejects calls to other user functions; it does not
prove base-case coverage or totality (`sub1(0)` is an error). Termination and cost bounds
are therefore complementary: keep fuel.

## Failures observed and corrected during development

- P1 readable parser initially treated `then`/`else`/`in` as punctuation and mis-parsed
  keyword positions; fixed with keyword-aware parsing. Deep patch-expression generator was
  missing one closing parenthesis; fixed; all 8 fixtures then passed.
- P2 untyped DP initially counted leaves at every size, disagreeing with materialised
  enumeration; fixed to count leaves only at size 1, after which sizes 1–4 match exactly.
- P3 runtime-failure check first reused the schema-invalid plan, so validation short-
  circuited; replaced with a schema-valid three-forward plan and `failAt: 1` to test
  executor failure separately.
- P5 concatenative numeric tokens were initially strings; switched to numbers; all results
  matched reference array results.
- P6 mutual-recursion collection initially used `others.has(...)` instead of recording
  every non-self callee; fixed so `evenBad`/`oddBad` are rejected as expected.
