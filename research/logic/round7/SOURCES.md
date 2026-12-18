# SIMON-LOGIC-007 — Sources and provenance

## Primary production evidence (read-only)

| Item | Commit / reference | Note |
|---|---|---|
| Pinned production snapshot | `f8140aefcbdb75988b1be4dae252c891e129b612` | `SIMON-TEST-001` closure; loaded via `git archive` + local esbuild into OS temp; probes read `check()`, `functionSummaries`, `describe()` |
| Semantic summaries | `f8140ae:src/core/summary.ts` | `SIMON_SEMANTICS_VERSION = "simon-sem/2"`; `FunctionSummary.semanticDigest/cacheEligible/parallelEligible/costClass/failureBehavior` |
| AI pilot receipts | `f8140ae:docs/SIMON-AI-PILOT-001-RECEIPT.md`, `SIMON-AI-PILOT-001A-RECEIPT.md` | prior token accounting and evaluation safety context (`PENDING_MODEL_ACCESS`) |
| Shared research brief | `design/simon-0.1-roadmap@6990a09f:docs/SIMON-FRONTIER-AND-FORGOTTEN-RESEARCH.md` | commission text; SIMON-LOGIC-007 section |
| Previous logic rounds | `8b004f7`, `f9cd9dd`, `6c39b63`, `bba9380`, `febf1de`, `1fe4baa`, `493daf1` | R1–R6 receipts preserved; not modified |
| Local tokenizer | existing `gpt-tokenizer` 4.1.2 in `F:\Projects\simon\node_modules` | read-only dynamic import; no install/download |

## Research sources consulted (web reads; no paid API)

Historical (forgotten mechanisms):

- Michie, D. (1968) — "Memo" functions and machine learning (memoisation origin).
- Knuth, D. (1968) — Semantics of context-free languages; attribute grammars.
- Doyle, J. (1979/1981) — A Truth Maintenance System (assumption-based justification/retraction).
- Reps, T., Teitelbaum, T., Demers, A. (1981–1983) — Incremental evaluation for attribute
  grammars / optimal-time incremental semantic analysis / incremental context-dependent analysis
  for language-based editors. https://doi.org/10.1145/567532.567544 ,
  https://doi.org/10.1145/582153.582172 , https://doi.org/10.1145/2166.357218
- Blelloch, N. — work/span parallelism model (basis of Futhark cost semantics).

Modern (2014–2026):

- Adapton: demand-driven incremental computation with demanded computation graphs.
  https://adapton.org/ , https://docs.rs/adapton/
- Salsa (rustc query system): red/green verify incremental queries.
  https://github.com/salsa-rs/salsa/
- Kumar, P., Pacak, A. et al. (ECOOP 2025) — Incremental Computing by Differential Execution.
  https://doi.org/10.4230/LIPIcs.ECOOP.2025.20
- Liu (2025) — Incremental Computation: What Is the Essence? (survey of change propagation +
  memoization). https://arxiv.org/html/2312.07946v2
- MoonBit pearls (2025) — Mini-Adapton: incremental computation illustration (red/green dirty+changed).
  https://www.moonbitlang.com/pearls/mini-adapton
- Unison (2024) — content-addressed function hashing / incremental evaluation via memoization.
  https://www.unison-lang.org/articles/distributed-datasets/incremental-evaluation/ ,
  https://dbonattoj.github.io/blog/2024/Unison/
- Raposo & Quintão (SBLP 2024) — Memoization of Mutable Objects (limits of memoisation).
  https://doi.org/10.5753/sblp.2024.3444
- Blisp papers (2025 preprint) — Canonical Execution Semantics for Stochastic Program Generators;
  Computational Identity: content-addressed planned computation graphs (canonical execution
  boundary). https://www.blisp.ai/papers/paper2.pdf , https://www.blisp.ai/papers/paper12.pdf
  (preprints; treated with uncertainty as the commission requires)
- REFRAG (Meta, 2025 preprint) — RAG-based decoding / context compression.
  https://arxiv.org/html/2509.01092
- Sentinel (2025 preprint) — attention-probing context compression.
  https://arxiv.org/html/2505.23277
- CORE (2025 preprint) — lossless RAG compression via RL. https://arxiv.org/html/2508.19282v3
- CLAI (2025 preprint) — cognitive load-aware inference / token economy framework.
  https://arxiv.org/abs/2507.00653
- DAST (ACL Findings 2025) — dynamic soft-token allocation over context chunks.
  https://aclanthology.org/2025.findings-acl.1055/
- On Repair with Probabilistic Attribute Grammars (2017) — repair via attribute grammars.
  https://ar5iv.labs.arxiv.org/html/1707.04148

## Independence and licensing

- `research/logic/round7/lib/*.mjs`, `run.mjs`, fixtures and docs are original MIT-compatible
  research work; no production Simon code is imported into the prototypes (the pinned bundle is
  imported only by `run.mjs` for read-only probes). Node built-ins only
  (`node:crypto`, `node:fs`, `node:perf_hooks`). No new dependencies.
- Algorithms described are standard published techniques (memoisation, change propagation,
  LRU caching, canonical error sorting); no copyrighted code reproduced.
- Web sources listed above are cited for ideas and provenance only; nothing was copied.
