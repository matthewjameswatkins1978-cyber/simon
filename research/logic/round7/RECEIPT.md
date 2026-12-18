# SIMON-LOGIC-007 — Receipt

**RESULT:** Intelligent computation and AI token economy research delivered in
`research/logic/round7/`. **Two bounded prototypes with independent oracles** —
(P1) content-addressed incremental evaluation with bounded memoisation: **600/600 serial-equivalence
runs + 85/85 exhaustive small states, 50/50 parallel-schedule determinism, cancellation-safe,
bounded-cache results identical across ∞/64/8/1 budgets, ABA reverts near-free**;
(P2) token-economy protocol experiment: **13.0× prompt-token reduction** (18,511 → 1,419 o200k on
12 oracle-verified tasks), **12.0× total** at a declared 30% fault rate with span repairs.
**8-mechanism shortlist** with RECOMMEND/DEFER/REJECT, domain, failure modes, licensing and
integration contracts. Production snapshot `f8140aefcbdb75988b1be4dae252c891e129b612` probed
read-only: `semanticDigest` determinism/edit-sensitivity/format-invariance/cone-locality **4/4**;
integration gap found (`cacheEligible:false` / `MAY_FAIL` even for trivial pure arithmetic).
**Model accuracy NOT_MEASURED** (no model calls, no paid inference). Previous rounds preserved;
no production edits, merges, other-worktree writes, new dependencies or downloads.

**Parent research commit:** `493daf1ce8111220e766095deb2072c80ac8182b`
**Pinned production snapshot:** `f8140aefcbdb75988b1be4dae252c891e129b612` (read-only)
**Shared research brief:** `design/simon-0.1-roadmap@6990a09f9639117236f69eaf77ba16a952e705ba:docs/SIMON-FRONTIER-AND-FORGOTTEN-RESEARCH.md`
**Round 7 commit:** HEAD of `research/logic` at push (reported with final message; all new work
under `research/logic/round7/`).

## Reproduce

```powershell
cd F:\Projects\simon-research-logic
node research/logic/round7/run.mjs
```

Observed runtime ~5.8 s, Node v24.19.0 (includes temp baseline bundle load + tokenizer import;
indicative). All inputs seeded; specs in `fixtures/round7-fixtures.json`; full evidence in
`results.json`.

## Measured results

| Check family | Total | Passed | Failed |
|---|---:|---:|---:|
| Serial equivalence (content-addressed vs reference evaluator, seeded) | 600 | **600** | 0 |
| Exhaustive small edit-sequence states (depth 3) | 85 | **85** | 0 |
| Parallel-schedule determinism (4 workers, shuffled) | 50 | **50** | 0 |
| Dirty-flag baseline equivalence (after fix) | 600 | **600** | 0 |
| Name-keyed memo (no invalidation) | 600 | 33 | **567 diverge — REJECT** |
| Bounded cache budgets (∞/64/8/1) identical results | 4 | **4** | 0 |
| Cancellation retry equals clean run | 1 | **1** | 0 |
| Production digest probes (f8140ae) | 4 | **4** | 0 |
| Token-economy task oracles (independent JS references) | 12 | **12** | 0 |
| Context-slice completeness (declaration closure) | 12 | **12** | 0 |
| Model accuracy / repair success | — | **NOT_MEASURED** | — |

**Crossover (edit-evaluation only; warm-up untimed; work units deterministic):**
58 nodes/33% cone 0.20 ms full vs 0.30 ms content-addressed (full wins); 208/31% 1.10 vs 1.40
(full wins); 1008/7.8% 3.91 vs 2.79 (**1.4× win**); 4008/3.1% 54.1 vs 29.1 (**1.9× win**, also
beats dirty-flag 44.8); heavySort 508 nodes/81% cone 298.7 vs 250.9 (**1.2× win**); hashMix
508/81% 1.12 vs 1.98 (full wins). Hash overhead micro: ~1.0 µs per content key (10k = 10.29 ms)
vs 0.028 ms per 10k light ops. ABA revert: 2 misses/6 work units vs dirty 15 nodes/26 units.

**Token economy (o200k, 12 tasks):** fault 0%: 18,511 full vs 1,419 contextual (**13.0×**);
fault 10%: 18,543 vs 1,451 (12.8×, 32 repair tokens); fault 30%: 18,639 vs 1,547 (**12.0×**,
128 repair tokens). Repairs are span-bound (~26 tokens each). Fault model declared + seeded;
success rates NOT_MEASURED.

**Prototype cost:** 1,101 lines / 14,561 o200k tokens across `lib/incremental.mjs`,
`lib/corpus.mjs`, `run.mjs`.

## Shortlist verdicts (detail in RECOMMENDATIONS.md)

1. Content-addressed incremental evaluation + bounded memoisation — **RECOMMEND** (P1).
2. Deterministic wave scheduling + canonical error merge — **RECOMMEND** (contract now, execution
   deferred until `parallelEligible` is trustworthy and workers exist).
3. Contextual slice prompts + span-bound repair — **RECOMMEND** (P2; quality side awaits live model).
4. Dirty-flag/generation invalidation — **DEFER** (fallback only).
5. Name-keyed memoisation without invalidation — **REJECT** (567/600 stale divergences).
6. Fine-grained attribute-grammar incremental analysis — **DEFER**.
7. Doyle-TMS conflict-directed repair for AI — **DEFER** (needs live-model evidence).
8. Cost-aware constrained decoding (GBNF × cost classes) — **DEFER** (needs live generation).

## Negative results recorded

Name-keyed memo divergence (567/600); dirty-flag revert waste; a silent fault-model seeding bug
(adjacent-seed LCG injected zero faults — caught and fixed with `mulberry32`); a timing methodology
bug (warm-up included in incremental timings — corrected); stale-value bug in the dirty baseline
(fixed, then 600/600); O(n²) dirty marking (fixed with reverse adjacency); failure results not
cached (2 ABA misses); cone-fraction confound by failure pruning (reported next to each row);
production `cacheEligible:false`/`MAY_FAIL` conservatism would block all reuse if trusted literally.

## Limitations

- Workload nodes are synthetic pure functions; host effects out of scope (capability boundaries
  preserved: the engine computes only declared pure nodes).
- Parallel scheduler is a deterministic simulator proving the merge rule, not real threading.
- Token counts measure protocol text only; no model called; `modelAccuracy` **NOT_MEASURED**;
  constrained decoding and live repair success unmeasured.
- Production probes cover `check()`/`functionSummaries`/`describe()` read-only; no host/runner
  integration, no production optimisation implementation (explicitly deferred).
- R5/R6 production conformance gaps remain tracked; not revisited here.

## Handoff

- Published on `research/logic`; Rounds 1–6 untouched; no production/other-worktree edits.
- Recommend Antigravity/host work: (a) reconcile `cacheEligible`/`parallelEligible`/`MAY_FAIL`
  policy with the digest keys already emitted; (b) a hidden `memo`/incremental host path keyed by
  `semanticDigest` with the measured reuse rule; (c) optional live-model trial of the slice+repair
  protocol under separate authority. No SUT pass claims beyond the probes above.
