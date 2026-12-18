# SIMON-LOGIC-007 — Experiments

## Environment and provenance

- Worktree `F:\Projects\simon-research-logic`, branch `research/logic`, parent `493daf1`
  (Round 6). New work confined to `research/logic/round7/`.
- Production snapshot `f8140aefcbdb75988b1be4dae252c891e129b612` read-only via `git archive` to
  OS temp + existing local esbuild (`F:\Projects\simon\node_modules\.bin\esbuild.cmd`). No
  checkout over the research branch; no production or other-worktree writes.
- Token counts: existing local `gpt-tokenizer` 4.1.2 (o200k_base / cl100k_base), dynamic import
  only; no install. No model calls, no paid API, no network fetches beyond web research reads.
- Command: `node research/logic/round7/run.mjs`. Observed runtime ~5.8 s, Node v24.19.0.

## 1. Production snapshot probes (read-only)

Two-function-plus-unrelated program `double/total/other` probed through `check()` and its
`functionSummaries` (`src/core/summary.ts`, `SIMON_SEMANTICS_VERSION simon-sem/2`):

| Probe | Result |
|---|---|
| `semanticDigest` deterministic across two checks of the same source | pass (identical digests) |
| Digest sensitive to editing `double` (`x * 2` → `x * 3`) | pass (digest changed) |
| Cone semantics: editing `double` changes `total` (dependent) but not `other` (unrelated) | pass |
| Digest format-invariant (whitespace/comment changes) | pass |
| Observed summary fields | `deterministic:true`, `pure:true`, `costClass:"constant_shape"`, but `cacheEligible:false`, `parallelEligible:false`, `failureBehavior:"MAY_FAIL"` even for `fn double(x: num) -> num = x * 2` |
| `describe()` reference context | 1,452 o200k / 1,438 cl100k tokens (f8140ae) |

Interpretation: production already emits the content-addressed keys an incremental engine needs
(digest is transitively content-addressed — dependent digests change with their dependency), but
its cache/parallel eligibility gates are currently conservative and would block reuse even for
obviously pure arithmetic. This is an integration gap, not a digest defect.

## 2. P1 correctness properties (independent reference evaluator)

The reference evaluator recomputes every node topologically from raw inputs and is implemented
separately from the prototype engines.

- **Serial equivalence (seeded):** 30 random layered DAGs × 20 input edits each = 600 runs.
  Content-addressed engine: **600/600** identical values and identical error arrays (codes and
  order). Dirty-flag baseline: 600/600 after a stale-value fix (see negative results).
  Name-keyed memo without invalidation: **567/600 diverge** (stale values) — negative result.
- **Exhaustive small enumeration:** one fixed graph (8 nodes), all edit sequences of depth 3 over
  4 options per step: 85 evaluated states, 0 failures.
- **Parallel-schedule determinism:** simulated 4-worker wave scheduler with seeded shuffled
  completion order, 50 schedules: 0 mismatches against serial reference (values + error order).
- **Cancellation safety:** a run cancelled mid-flight throws `RUN_CANCELLED`; the retry equals a
  clean run. Content-addressed cache entries are immutable and correct, so partial runs cannot
  pollute state.
- **Bounded memoisation:** budgets ∞ / 64 / 8 / 1 entries (plus byte budgets) over the same seeded
  12-edit schedule: identical results at every budget; hit/miss/eviction counts degrade gracefully
  (62/142/0 → 0/204/155).
- **ABA revert:** revert one input to its original value: content-addressed engine 2 cache misses
  (the two failing nodes, whose failures are not cached) and 6 work units; dirty-flag engine
  recomputes 15 nodes / 26 work units. Record: prototype does not cache failure results.

## 3. Crossover measurements

Timing: median of 3 runs; incremental engines warm up **untimed** and only the post-edit
evaluation is timed; the full baseline is one complete evaluation. Work units are deterministic
op costs from the workload model.

- Size sweep (cheap ops, one input edited): 58 nodes 33% cone — full 0.20 ms vs content-addressed
  0.30 ms (loses); 208 nodes 31% cone — 1.10 vs 1.40 ms (loses); 1008 nodes 7.8% cone — 3.91 vs
  2.79 ms (wins 1.4×); 4008 nodes 3.1% cone — 54.1 vs 29.1 ms (wins 1.9×). Dirty-flag baseline at
  4008 nodes: 44.8 ms (content-addressed beats dirty-flag at scale).
- Per-node cost sweep (508 nodes, one input edited): light ops + 13.6% cone — 1.13× win;
  hashMix + 81.5% cone — 0.57× (loses); heavySort (4000-element sort) + 81.5% cone — 1.19× win.
- Worst case (all inputs edited): content-addressed is slower everywhere (e.g. 58 nodes 0.76 vs
  0.19 ms) — hash overhead on top of full work; recorded honestly.
- Hash overhead micro-measurement: 10k content-key hashes = 10.29 ms (~1.0 µs/key) vs 10k light
  ops = 0.028 ms. This is the mechanism behind the cheap-op losses.
- Heap (approximate, `heapUsed`): 41–65 MB across sweeps; cache byte accounting bounded in all
  bounded-budget runs.

## 4. P2 token-economy protocol experiment

12 tasks (math/lists/text/pattern/music/graphics/session), each verified against an independent
JS reference function (**12/12** expected values confirmed). Context slices are dependency
closures over a 20-declaration corpus; slice completeness checked per task (missing declarations
would be reported `SLICE_INCOMPLETE`; 0 found).

| Declared fault rate | Full-reference tokens (o200k) | Contextual + repair tokens | Ratio | Attempts | Repair tokens |
|---|---:|---:|---:|---:|---:|
| 0% | 18,511 | 1,419 | **13.0×** | 12 | 0 |
| 10% | 18,543 (incl. 32 repair) | 1,451 | **12.8×** | 13 | 32 |
| 30% | 18,639 (incl. 128 repair) | 1,547 | **12.0×** | 16 | 128 |

Full-reference condition includes the complete `describe()` reference (1,452 o200k) plus prior
task sources; contextual condition includes only the task's declaration closure plus prior task
ids. Repairs are span-bound (diagnostic code + failing span + replacement) ≈ 26 o200k tokens each.
Faults come from a declared seeded model (`mulberry32`); **success rate and model accuracy are
NOT_MEASURED** — no model was called.

## 5. Prototype cost accounting

| File | Lines | Tokens (o200k) |
|---|---:|---:|
| `lib/incremental.mjs` | 439 | 4,936 |
| `lib/corpus.mjs` | 192 | 2,959 |
| `run.mjs` | 470 | 6,666 |
| **total** | **1,101** | **14,561** |

## Negative results and fixes found during the run

1. **Name-keyed memoisation diverges** (567/600) — caching by function name without content keys
   serves stale values after edits. REJECT as a mechanism.
2. **Plain LCG seeding bug:** adjacent seeds produced near-identical first draws, so the declared
   fault model silently injected zero faults at all rates. Found by cross-checking aggregates;
   fixed with `mulberry32`. Recorded because a silent no-op fault model would have overstated
   repair economy.
3. **Timing bug:** first crossover implementation timed warm-up compute inside incremental runs,
   which made incremental look slower than it is. Fixed: warm-up untimed, edit-only timing.
4. **Stale-value bug in the dirty-flag baseline:** failed nodes left old values in the run map
   (19/600 divergences). Fixed; baseline then 600/600. (The prototype engine did not have this
   bug — failures never enter its value map.)
5. **O(n²) dirty marking** in the baseline inflated its timings; fixed with reverse adjacency
   before using it as a strong baseline.
6. **Failure results are not cached** in the prototype: 2 cache misses on ABA revert were failing
   nodes re-thrown. Caching failures by content key is a straightforward extension.
7. **Affected-fraction confound:** graphs with failing nodes show smaller edit cones because
   `DEP_FAILED` cuts propagation; cone fractions are reported alongside every measurement.

## Limitations

- Workload ops are synthetic pure functions (numbers/strings/arrays); Simon workloads with host
  effects are out of scope of the prototype (capability boundaries preserved by construction:
  the engine only ever computes pure declared nodes).
- Node timing is single-threaded JS; the parallel scheduler is a simulator proving the merge rule,
  not real worker parallelism.
- Token counts measure prompt/repair protocol text, not model behaviour; no live model, no
  constrained-decoding trials, no accuracy claims.
- Production probes cover `check()`/`functionSummaries`/`describe()` only; no host/runner
  integration was attempted (explicitly out of scope: no production optimisation implementation).
