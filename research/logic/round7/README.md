# SIMON-LOGIC-007 — Intelligent Computation and AI Token Economy

Isolated research lane under `research/logic/round7/`; Rounds 1–6 preserved; no production edits,
no merges, no new dependencies, no paid model calls, no downloads.

## Commission

`F:\Projects\simon-research-commissions\logic.md` (authority Matthew; commissioner Lucy), plus the
shared research brief
`design/simon-0.1-roadmap@6990a09f:docs/SIMON-FRONTIER-AND-FORGOTTEN-RESEARCH.md`.
Production snapshot inspected read-only: **`f8140aefcbdb75988b1be4dae252c891e129b612`**
(`SIMON-TEST-001` closure), loaded only via `git archive` + existing local esbuild into OS temp.

## Reproduce

```powershell
cd F:\Projects\simon-research-logic
node research/logic/round7/run.mjs
```

Observed runtime ~5.8 s (single Node v24.19.0 run including temp baseline bundle load and local
gpt-tokenizer import; indicative only). All fixtures are seeded; `fixtures/round7-fixtures.json`
records the graph specs, task corpus and declared fault model.

## What was built

**P1 — content-addressed incremental evaluation with bounded memoisation** (`lib/incremental.mjs`).
A node's content key is `sha256(opDigest + ordered dep content keys)`, so invalidation is implicit:
an edited subtree produces new keys (miss → recompute), an unchanged subtree re-hits, and a revert
(ABA) returns to the old keys for free. Bounded LRU memo (entry + byte budgets), demand-driven
roots, deterministic error ordering, work-unit accounting, cancellation-safe runs. Baselines: full
recompute (simple), dirty-flag propagation (strong), name-keyed memo without invalidation (negative).

**P2 — token-economy protocol experiment** (`lib/corpus.mjs` + `run.mjs`): full-reference prompting
versus task-relevant contextual slices + bounded span repair, counted with the existing local
`gpt-tokenizer` (o200k + cl100k). 12-task corpus with independent JS reference oracles. Fault
injection is a **declared seeded model** — success rates are `NOT_MEASURED`, no model was called.

## Headline measured results (see `results.json`)

| Check | Result |
|---|---|
| Serial equivalence, content-addressed vs reference evaluator | **600 / 600** (30 seeded DAGs × 20 edits) |
| Serial equivalence, dirty-flag baseline | 600 / 600 |
| Name-keyed memo (no invalidation) | **567 / 600 diverge** — negative result |
| Exhaustive small edit sequences (depth 3) | 0 failures |
| Parallel schedule determinism (4 workers, 50 shuffled schedules) | **0 mismatches** |
| Cancellation: retry after cancel equals clean run | **true** |
| Bounded cache (∞ / 64 / 8 / 1 entries) results identical | **true** |
| Production `semanticDigest` determinism / edit-sensitivity / format-invariance / cone-locality | **4 / 4 true** |
| Token-economy prompt ratio (full reference ÷ contextual slice) | **13.0×** (18,511 vs 1,419 o200k over 12 tasks) |
| Repair overhead at 30% declared fault rate | 128 o200k total (span repairs), total ratio still **12.0×** |
| Task corpus oracle (independent reference functions) | 12 / 12 verified |
| Model accuracy / repair success | **NOT_MEASURED** (no model calls) |

## Measured crossover (edit-evaluation only; warm-up untimed)

| Graph | Edit | Full recompute | Content-addressed | Winner |
|---|---:|---:|---:|---|
| 58 nodes (cheap ops) | 1 input (33% cone) | 0.20 ms | 0.30 ms | full |
| 208 nodes (cheap ops) | 1 input (31% cone) | 1.10 ms | 1.40 ms | full |
| 1008 nodes (cheap ops) | 1 input (7.8% cone) | 3.91 ms | 2.79 ms | **content-addressed (1.4×)** |
| 4008 nodes (cheap ops) | 1 input (3.1% cone) | 54.1 ms | 29.1 ms | **content-addressed (1.9×)** |
| 508 nodes, heavySort ops | 1 input (81% cone) | 298.7 ms | 250.9 ms | **content-addressed (1.2×)** |
| 508 nodes, hashMix ops | 1 input (81% cone) | 1.12 ms | 1.98 ms | full |

Rule measured: content-addressed reuse wins when the edit cone is small **or** per-node compute is
expensive; it loses when nearly everything recomputes and nodes are cheap (content-key hashing
measured at ~1.0 µs per key, 10.3 ms per 10k hashes vs 0.028 ms per 10k light ops).

## Contents

- `lib/incremental.mjs` — engine + baselines + reference evaluator + parallel-schedule simulator.
- `lib/corpus.mjs` — token-economy tasks, declaration corpus, dependency-closure slices, declared
  seeded fault model.
- `lib/pinned.mjs` — read-only loader for the pinned production snapshot.
- `run.mjs` — runner: production probes, equivalence properties, crossover sweeps, token economy.
- `results.json`, `fixtures/round7-fixtures.json` — full measured evidence and portable fixtures.
- `EXPERIMENTS.md`, `FINDINGS.md`, `RECOMMENDATIONS.md`, `SOURCES.md`, `RECEIPT.md`.
