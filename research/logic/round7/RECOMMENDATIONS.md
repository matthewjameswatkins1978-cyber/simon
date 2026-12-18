# SIMON-LOGIC-007 — Recommendations and shortlist

Shortlist of 8 mechanisms (commission asked for 5–8). Each entry: domain, verdict, evidence,
failure modes, licensing, integration contract. Two were prototyped (P1, P2); the rest are desk
assessments with sources.

## 1. Content-addressed incremental evaluation with bounded memoisation — **RECOMMEND** (prototyped: P1)

- **Domain:** host/plan recomputation across REPL revisions and session edits; library discovery
  caches; summary recomputation; any pure Simon computation graph (`cacheEligible` functions).
- **Evidence:** 600/600 + 85/85 serial-equivalence states; ABA reverts nearly free (2 misses vs 15
  recomputes); bounded budgets never change results; 1.4–1.9× edit latency wins at small cones /
  large graphs; 1.2× even at 81% cones with expensive nodes.
- **Failure modes:** wide-cone edits of cheap nodes lose to full recompute (hash overhead ~1 µs/key);
  whole-graph edits always lose; failure results not cached in the prototype; unbounded cache is a
  memory hazard — budgets mandatory.
- **Licensing:** original MIT-compatible research code (`research/logic/round7/lib/incremental.mjs`);
  no third-party code. Algorithms are standard (memoisation + change propagation), no license issue.
- **Integration contract:** keys = production `semanticDigest` (already emitted, probe-verified);
  reuse only for `pure && deterministic` summaries; budgets from `Limits`; results/errors in
  canonical `(topoIndex, nodeId)` order; `update`/`evaluate(roots)` surface hides all machinery —
  one friendly API, no new syntax (matches the roadmap's "complex work behind curtain").

## 2. Deterministic wave scheduling with canonical error merge — **RECOMMEND (contract now, execution later)**

- **Domain:** parallel evaluation of independent pure functions once `parallelEligible` is
  trustworthy; also any future worker/off-thread host.
- **Evidence:** 50 shuffled 4-worker schedules → identical values and error ordering.
- **Failure modes:** real parallelism requires worker infrastructure; a non-canonical merge would
  break deterministic error ordering (the contract is the valuable part).
- **Licensing:** same original file as P1.
- **Integration contract:** schedule arbitrary, merge canonical — sort results/errors by
  `(topological index, node id)` before returning; cancellation drops partial work without cache
  pollution (tested).

## 3. Contextual slice prompts + span-bound repair protocol — **RECOMMEND** (prototyped: P2)

- **Domain:** AI-assisted programming against Simon: `describe()`-derived declaration slices
  selected by dependency closure of the task, plus diagnostic-code + span repair loops.
- **Evidence:** 13.0× prompt-token reduction over full-reference prompting (18,511 → 1,419 o200k
  on 12 verified tasks); at 30% declared fault rate total remains 12.0× lower; repairs cost ~26
  tokens vs full resubmission. Slice completeness oracle: 0 missing declarations.
- **Failure modes:** if a task needs declarations outside its closure the slice is wrong (oracle
  catches this); model success from slices alone is **NOT_MEASURED** — a live-model trial is the
  prerequisite for believing the quality side; long conversations may need periodic full-context
  refresh.
- **Licensing:** original code + counts from the existing local `gpt-tokenizer` (MIT).
- **Integration contract:** `describeSlice(taskDeps)` returning bounded text under the 1,500-token
  reference budget; `repairPrompt(diagnostic, span)` reuses existing diagnostic codes and
  `patchNode`-style span addressing. No new syntax.

## 4. Dirty-flag / generation invalidation — **DEFER (fallback only)**

- Correct but wasteful on reverts (15 nodes / 26 work units vs 2 misses) and slower than digest
  reuse at 4008 nodes (44.8 ms vs 29.1 ms); O(n) cone marking each edit. Keep as a fallback where
  digests are unavailable (e.g. opaque host callbacks); prefer mechanism 1.

## 5. Name-keyed memoisation without dependency invalidation — **REJECT**

- 567/600 seeded runs serve stale values after edits. The classic bug; explicitly rejected so no
  one re-introduces it as an "optimisation".

## 6. Fine-grained incremental attribute-grammar analysis (Reps/Teitelbaum style) — **DEFER**

- Production per-function summaries already compute the interesting attributes (failure, cost,
  purity, dependencies); function-granular content keys measured sufficient at our scales. Revisit
  only if `computeFunctionSummaries` becomes the measured bottleneck (it was not probed as one).

## 7. Doyle-TMS conflict-directed repair for AI repair loops — **DEFER**

- Record which assumption justified a generated span and retract on failure; would make repair
  loops less myopic than one-diagnostic-at-a-time. Requires live-model evidence (repair success is
  NOT_MEASURED here) and careful bounding to avoid unbounded justification sets. Promising
  research bet, not yet implementable evidence-first.

## 8. Cost-aware constrained decoding (GBNF × `costBound`/`costClass`) — **DEFER**

- Modern frontier (2023–26: grammar-constrained + cost-aware generation research); production
  already exports GBNF and cost classes, so the two halves exist separately. Measuring benefit
  needs live generation under separate authority; until then it is a design note, not evidence.

## Cross-cutting recommendations for the host (all cheap, all measured-adjacent)

1. **Fix the eligibility gates before enabling reuse:** `cacheEligible`/`parallelEligible` are
   `false` and `failureBehavior` is `MAY_FAIL` even for `fn double(x) = x * 2` at `f8140aef`.
   Either relax the numeric-failure conservatism or document why reuse must stay off — otherwise
   mechanism 1 cannot be enabled by policy.
2. **Cache failures by content key too** (prototype gap): a failed computation is also determined
   by its key; caching the failure removes the last ABA misses and makes error behaviour a cached
   value, preserving error ordering.
3. **Apply the measured reuse rule automatically:** reuse when `costClass` is expensive or the
   edit cone is small; recompute whole when the cone is wide and nodes cheap — no programmer
   decision, per the "one friendly API" constraint.
4. **Deterministic errors are a feature:** canonical error ordering (topological index, node id)
   held under parallel shuffles and cache budgets; keep this invariant in any future scheduler.
5. **Token-economy protocol is ready to trial, not to trust:** adopt slices + span repair for
   agent tooling with token accounting, keep `modelAccuracy = NOT_MEASURED` until a live trial is
   commissioned.

## Tracked, not redone

R5/R6 production conformance gaps remain tracked per the commission; this round did not revisit
them. Production optimisation implementation is explicitly deferred (research only).
