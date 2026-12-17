# SIMON-LOGIC-004 — Findings

## 1. Round 3 oracle correction is justified and narrow

`heldout3-exact-pattern-variation` placed `?motif` on the RHS of
`fn motif() -> list<Segment>`, so the hole's expected type is `list<Segment>`, not `list<Rat>`.
The old expectation `list<{ n: num, d: num }>` matched the wrong alias. Independent reference
semantics and pinned SIMON-005 `00b07a5` agree: the SUT inferred
`list<{ duration: { d: num, n: num }, value: num }>` (definitionally `list<Segment>`), the
reference completion was valid, and planned exact variation `[2@1/3r,3@1/3r,1@1/3r]` with
total `1/1`. Correction `bba9380` changes only that expectation, adds alias-aware type
comparison for holes, and brings held-out SUT to 19/19 while leaving the 4 real
implementation defects/failures untouched.

## 2. Termination and resource bounds are independent — confirmed in executable prototype

`fib` is proven terminating and total under a safe-int guard and structural measure, yet
`fib(18)` exhausts the default 50,000 fuel after 50,001 fuel units (4,165 recursive calls
before stop). With 5,000,000 fuel it returns 2584 using 100,326 fuel and 8,360 recursive calls;
`fib(20)` needs 262,686 fuel. A static exponential call-bound warning is available from the
checker (`branchingBound=2`) but fuel/allocation/depth caps remain mandatory.

Similarly, list recursion over `len(xs)` is terminating and total but fails at default
`maxCallDepth=32` for length 40 (`CALL_DEPTH_EXCEEDED`), whereas actual SIMON-005 `fold`
handles length 40 at depth 2 and fuel 208. Termination proves finite evaluation, not resource
feasibility.

## 3. Finite IEEE-754 `num` is a real termination hazard

A naive numeric recursion `fn f(n: num) decreasing n { if n <= 0 { b } else { 1 + f(n - 1, b) } }`
must be rejected: for sufficiently large finite `n` (above 2^53), `n - 1 === n` in IEEE-754
rounding, so termination is false. The prototype therefore requires branch facts proving the
numeric measure is `> 0` and `<= 9007199254740991`. This is a concrete correctness reason not
to accept bare `num` recursion without a safe-integer/refinement guard or an integer type.

## 4. Bounded folds/scans are better default for linear traversals; checked recursion is
for genuinely structural/non-uniform work

Same-evaluator comparison showed fold/scan lower fuel and max call depth for reset list
length/sum/reverse and factorial, and much lower cost for fib18 (207 vs 100,326 fuel). Fold
also avoids default call-depth failure on long lists. Recursion produced smaller source token
count only for fib18 (46 vs 82) because a fold accumulator needs a record helper; for list
sum/length/reverse, fold was also smaller. Prefix `scan` has no simple single-measure recursion
equivalent without context helpers.

Therefore production default should continue to prefer `fold`/`scan`/`map` for linear tasks;
structural recursion is justified only if a future workload needs tree/nested/non-uniform
recursion that combinators cannot express.

## 5. Totality needs path-sensitive guard facts, not just termination

Guarding recursive calls proves termination, but totality requires proving partial primitives
safe on every branch: `at(xs,0)` and `slice(xs,1,len(xs))` need `len(xs) > 0`; `slice(xs,2,...)`
needs `len(xs) >= 2`; dynamic division needs a nonzero branch fact. Helpers called from a
recursive function must also be total. The prototype's branch-fact checker discharged these
for accepted fixtures and produced stable diagnostics for unguarded cases. Totality is still
modulo resource caps, because bounded list operations can fail `maxListLength`.

## 6. Diagnostics and AI usability

Stable diagnostics produced/checked: `RECURSION_MEASURE_REQUIRED`,
`RECURSION_MEASURE_UNKNOWN`, `RECURSION_MEASURE_TYPE`, `RECURSION_MEASURE_DOMAIN_UNPROVEN`,
`RECURSION_NOT_DECREASING`, `RECURSION_BASE_MISSING`, `MUTUAL_RECURSION_FORBIDDEN`,
`RECURSION_CALLBACK_UNSUPPORTED`, `TOTALITY_AT_UNGUARDED`, `TOTALITY_SLICE_UNGUARDED`,
`TOTALITY_DIVISION_BY_ZERO`, `TOTALITY_DIVISOR_UNPROVEN`, plus ordinary type/scope errors.
Messages name the missing guard/decrease and typically include a concrete suggestion.

`describe()` measured with local gpt-tokenizer 4.1.2: minimal reference context 1,216 o200k /
1,210 cl100k tokens; adding two concise recursion rules raises it to 1,335 / 1,328 (under
1,500 budget). With all standard libraries active, baseline `describe()` is already 3,175 /
3,160 tokens — over budget before recursion — so active-library discovery needs separate
scoping if the 1,500-token budget is required for every context.

## 7. Recommendation posture

Do not add production recursion now. Keep bounded folds/scans as the supported mechanism.
If later adopted, take the trusted-core path: explicit `decreasing <measure>`, safe-int guard
for numeric measures, list structural `slice` decrease, branch-fact totality obligations,
forbidden mutual/callback recursion, mandatory caps, and a decision on tail-call/stack policy
or lowering to combinators. The prototype and 35 fixtures are ready as an executable
acceptance sketch.
