# SIMON-LOGIC-007 — Findings

## 1. Simon already computes the keys an incremental engine needs — the engine is missing

Read-only probes of production `f8140aef` show `src/core/summary.ts` emits per-function
`semanticDigest` values that are **deterministic, edit-sensitive, format-invariant and
cone-local** (4/4 probes): editing `double` changes `double` and its dependent `total`, but not
the unrelated `other`. The digest is transitively content-addressed — exactly the key shape the
prototype engine proved sufficient for implicit invalidation. The missing production piece is an
execution engine that *consumes* these keys (recompute-by-key, reuse-by-key) — which is what this
round prototyped.

Integration gap found: production's own gates report `cacheEligible:false`,
`parallelEligible:false`, `failureBehavior:"MAY_FAIL"` even for `fn double(x: num) -> num = x * 2`
(likely conservative numeric-failure analysis). If the engine trusted these flags literally, no
function would ever be reused. The flags need a less conservative policy (or a documented reason)
before they can gate reuse.

## 2. Content-addressed recomputation is serial-equivalent by construction and by test

Because a node's value is a pure function of its content key `sha256(opDigest + ordered dep keys)`,
three desirable properties fall out and were all measured:

- **Serial equivalence:** 600/600 seeded edit runs match an independent reference evaluator in
  both values and error arrays; 85/85 exhaustive small edit-sequence states match.
- **Determinism under parallelism:** 50 shuffled 4-worker schedules give identical values and
  identical error ordering (merge rule: canonical `(topological index, node id)` sort). Completion
  order cannot affect results because nodes are pure and keyed.
- **Cancellation safety:** a cancelled run leaves no stale state — cache entries are immutable and
  correct; retry equals clean run (verified).

ABA (edit-then-revert) is the decisive advantage over generation/dirty-flag schemes: reverting to
an earlier state re-hits the same keys. Measured: 2 cache misses / 6 work units (the two failing
nodes, whose failures are not cached) versus 15 recomputed nodes / 26 work units for dirty flags.

## 3. Bounded memoisation changes speed, never results — and the budget is honest

LRU budgets of 64/8/1 entries (and byte budgets) over the same seeded schedule produce identical
results with gracefully degrading hit rates (62→0 hits) and bounded memory (455→4 bytes of cached
values). This is the property a host needs: the cache can be sized to the resource budget without
touching semantics or error ordering.

## 4. Measured crossover: reuse wins on small cones or expensive nodes; loses on wide cones of cheap nodes

- 4008 nodes, one 3.1%-cone input edit: 29.1 ms vs 54.1 ms full recompute (**1.9×**), and faster
  than the strong dirty-flag baseline (44.8 ms).
- 508 nodes with expensive nodes (4000-element sorts), even at an 81%-affected cone: 250.9 ms vs
  298.7 ms (**1.2×**).
- But 58–208 node graphs with cheap ops, and hashMix graphs with 81% cones, lose (up to 1.8×
  slower), and whole-graph edits always lose.
- Mechanism quantified: content-key hashing costs ~1.0 µs/key (10k hashes = 10.3 ms) versus
  0.028 ms per 10k light ops. Reuse pays when the recomputation it avoids costs more than the
  hashing it performs — a rule the host can apply automatically using the existing
  `costClass`/`costBound` summaries (once they are trustworthy).

Historical grounding: this is memoisation (Michie 1968) + change propagation, formalised by
self-adjusting computation (Acar) and realised in modern query systems (Salsa's red/green verify,
Adapton's demanded computation graph, Unison's content-addressed function hashing). The prototype's
contribution is the *bounded, deterministic* packaging for Simon's semantics: digest-keyed reuse
with byte/entry budgets and canonical error order.

## 5. Token economy: contextual slices + span repair cut prompt tokens ~13× in the protocol model

Across 12 oracularly-verified tasks: full-reference prompting spends 18,511 o200k tokens (whole
`describe()` context + prior sources) versus 1,419 for dependency-closure slices; under a declared
30% seeded fault rate with bounded span repairs the total stays **12.0×** lower (1,547 vs 18,639),
because a repair is a ~26-token span patch rather than a full resubmission. Slice completeness was
verified per task (0 missing declarations).

Crucially, this measures the *protocol's* token cost only. Repair success rates are
**NOT_MEASURED** (no model called); the fault model is declared and seeded. The finding is: *if*
failures are repaired by span patches at any plausible rate, the contextual protocol dominates;
the unresolved question is how often models actually succeed from slices alone — that needs a
live-model experiment under separate authority.

## 6. Historical mechanisms revisited

- **Demand-driven evaluation / attribute grammars (Knuth 1968; Reps–Teitelbaum–Demers 1981–83):**
  production's per-function summaries already approximate synthesized attributes; content keys
  subsume their incremental re-evaluation rules at function granularity. DEFER finer-grained
  attribute invalidation until summary recomputation itself is the bottleneck.
- **Doyle truth maintenance (1979):** the error-path (`DEP_FAILED`) propagation is a degenerate
  assumption-based TMS; full conflict-directed repair (record which assumption justified a span,
  retract on failure) is promising for AI structural repair but needs model-in-the-loop evidence.
- **Work/span (Blelloch; Futhark):** the parallel-simulator proves the merge rule (deterministic
  reduction), but real parallelism needs production `parallelEligible` to become trustworthy and
  the host to gain workers — DEFER execution, KEEP the deterministic merge contract.
- **Constrained decoding / cost-aware generation (2023–2026):** production already exports GBNF
  and cost classes; pairing them (grammar + cost bound per production) is a frontier direction but
  unmeasurable without live models.

## 7. Negative results (kept, not hidden)

- Name-keyed memoisation without invalidation: 567/600 runs serve stale values — REJECT.
- Dirty-flag/generation invalidation: correct but wasteful on reverts (15 nodes recomputed vs 2
  misses) and slower than digest reuse at scale — DEFER as fallback only.
- A silent fault-model seeding bug (adjacent-seed LCG) initially injected zero faults at every
  fault rate; caught by aggregate cross-checks, fixed with a well-mixed generator. A no-op fault
  model would have silently flattered the repair economy.
- Timing bug: first crossover numbers included warm-up compute in incremental timings and wrongly
  suggested incremental always loses; corrected methodology restored the honest crossover above.
- The prototype does not cache failure results (2 re-throws on ABA revert).
- Cone-fraction measurements are confounded by failure pruning (`DEP_FAILED` cuts propagation);
  fractions are reported next to every measurement.
