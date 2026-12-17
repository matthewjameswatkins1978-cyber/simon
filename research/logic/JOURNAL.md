# SIMON-LOGIC-001 — Research Journal (Round 1)

Lane: `research/logic` | Owner: logic research agent | Authority: Matthew, director: Lucy
Kernel baseline inspected: `030504a` (working tree clean at start; only `research/logic/` modified)
Workspace: `F:\Projects\simon-research-logic`

## Scope and method

- Read the kernel README, `docs/FOUNDING_DESIGN.md`, `docs/SEMANTICS.md`,
  `docs/RESEARCH.md`, `docs/DECISIONS.md`, and `docs/EXPERIMENTS.md` to understand what
  SIMON-001 already commits to (immutable action values, bidirectional checker, holes,
  canonical formatter, node patching, bounded evaluator, zero runtime dependencies).
- Surveyed historical, mature and current work across Lisp/Scheme/Racket/Clojure,
  array and concatenative languages, bidirectional typing, type-constrained decoding,
  canonical/content-addressed representations, typed-hole structure editing, algebraic
  effects and capability-based authority, termination checking, and semantic compression.
- Built six isolated, zero-dependency Node ESM prototypes under `research/logic/prototypes/`
  to test the mechanisms that mattered. No changes were made to `src/`, `docs/`, `tests/`,
  `examples/`, or any other research lane.
- Distinguish labels throughout: **ESTABLISHED** (literature/theory), **EXPERIMENTAL**
  (our reproducible prototype measurements), **HYPOTHESIS** (reasoned proposal not yet
  measured), **SPECULATION** (open possibility).
- No model endpoint was available, so live LLM generation/repair benchmarks were not run.
  No BPE tokenizer dependency was installed; surface metrics use bytes, a reproducible
  lexeme proxy, and deflate, and we explicitly avoid cross-tokenizer token claims.

## Chronology / decisions

1. **Kernel truth first.** Established that SIMON-001 already has a tiny typed core, holes,
   node patching with a revision guard, a formatter, a GBNF exporter, an action-value plan
   model, and a host validator. The research question is therefore not "what language
   should Simon be from scratch?" but "which additional mechanisms raise expressive power
   without breaking smallness, determinism, or host authority?"
2. **Research pass.** Key findings that changed my framing:
   - Rhombus/Racket show Lisp semantics do not require Lisp parentheses; binding via scope
     sets is a simpler hygiene model than rename-based macro expansion.
   - Bidirectional typing is not just inference convenience: checking mode is what gives
     holes and arguments an expected type, which is directly useful for generation/repair.
   - Type-constrained decoding is now a concrete research result (Mündler et al., PLDI 2025),
     not a hypothesis: it cuts compilation errors and improves functional correctness.
   - Rank polymorphism (APL/J/BQN/Remora) is the strongest candidate for a shared
     math/graphics/music bulk operation layer, but Remora's static shape soundness needs a
     restricted dependent index language. Runtime shape checks are the cheap first step.
   - Toke's own published correction is a cautionary tale: cross-tokenizer comparisons
     inflated token savings; within one tokenizer, canonicalisation still saved 24.6%.
     Therefore "semantic compression" must be measured with one tokenizer and separated
     from compiler/type verification (100% compile pass ≠ functional correctness).
   - Algebraic effects are powerful, but for Simon the valuable part is the handler pattern
     (collect = plan, simulate = dry run), not general multi-shot continuations. Our
     action-value core is exactly a collect handler over capability operations.
3. **Prototype iteration.** Built and ran the six prototypes, fixing genuine bugs found by
   their own checks:
   - Canonical readable parser needed keyword-aware `if`/`let` parsing and a corrected
     closing-paren count in the deep patch generator.
   - Typegen initially double-counted leaves in the untyped grammar; after replacing the
     `n === 1` leaf term with a conditional, all untyped totals and well-typed counts match
     materialised enumeration for sizes 1–4.
   - Effects: direct-handler validation timing was tested with a schema-invalid middle
     action; runtime-failure contrast was corrected to use a schema-valid plan so the
     executor, not validation, fails.
   - Arraylang: concatenative numeric tokens were accidentally strings; switched to numbers
     and verified all results against the array evaluator.
   - Bounded: mutual-recursion check had a typo (`others.has` instead of recording the
     call); fixed so `evenBad`/`oddBad` are rejected as intended.
4. **Edits and tooling.** New files were created with native `write`. Every subsequent edit
   to a prototype used repository-local Threadmoth CLI
   (`threadmoth edit --plan` → inspect diff → `threadmoth apply-plan`) because the bridge
   edit refused targets in this checkout. Threadmoth certificates confirmed byte-preserving
   atomic replacements. Each prototype was executed directly with Node v24.19.0.
5. **Ranking.** Produced `RECOMMENDATIONS.md` with a ranked mechanism shortlist, rejected
   alternatives and cross-discipline questions. Did not merge into `main`.

## What was not done / limitations

- No `npm install` and no core build/test run: dependencies are absent, downloads were
  out of scope, and the lane required working only in `research/logic/`. Prototype evidence
  is therefore independent of `src/` and does not claim core tests passed.
- No live LLM endpoint or BPE tokenizer: no generation/repair pass rates or BPE counts were
  measured by us. Third-party BPE figures are cited as third-party evidence only.
- Prototype languages are deliberately tiny subsets (first-order types, natural numbers,
  rank ≤2 arrays, simplified manifests). Results demonstrate mechanisms and costs, not
  full-language performance.
- Timing numbers are single-machine JS microbenchmarks (Windows, Node v24.19.0, small
  workloads). Deterministic counts (nodes, candidates, steps, actions, bytes) are the
  primary evidence; timings are labelled indicative.
- Termination checker proves termination for accepted self-recursive functions under a
  partial predecessor semantics; it does not prove totality (base cases/predecessor-of-zero)
  and does not handle mutual recursion.
