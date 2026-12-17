# SIMON-LOGIC-003 — Round 3 independent Simon-P acceptance oracle

Independent, executable acceptance harness for the SIMON-005 Simon-P pattern-language
experiment and its Stage 0 Unicode closure gate. Work is confined to
`research/logic/round3/` on `research/logic`; Round 1/2 files, core/tests/docs outside this
lane, and Antigravity's implementation work are untouched. No paid compute, model calls,
network dependencies, or new packages are used.

## Reproduce

From `F:\Projects\simon-research-logic`:

```powershell
node research/logic/round3/run.mjs            # writes round3/results.json + fixtures/heldout-tasks.json
node research/logic/round3/run.mjs --strict   # exits non-zero while actual failures remain
node research/logic/round3/run.mjs --sha <commit> --out <temp-result>
node research/logic/round3/run.mjs --bundle <prebuilt-esm-bundle> --strict --out <temp-result>
```

The runner extracts the pinned implementation commit
`a470c61c83a75af0ee17cce4e0e03974058cca86` (latest pinned available repaired foundation) with
`git archive` into the OS temp directory, bundles `src/index.ts` plus `src/stdlib/index.ts`
with existing local esbuild (no download), imports the bundle as the SUT, and runs the
independent fixtures. `--sha` / `--bundle` / `SIMON_PINNED_BUNDLE` test a later committed
Simon-P implementation without checking it out over this research branch.

## What is independent

- `lib/oracle.mjs` reuses Round 2's independent evaluator/reference helpers read-only and adds
  generic AST normalisation, type-string canonicalisation, BigInt rational/time reference
  helpers, range/segment/variation/onset/window/ticks references, and file provenance hashes.
- `lib/proposal-actual.mjs` imports the 55 Round 2 proposal fixtures read-only and preserves
  their original `expected`, `semantic`, `matchedWith`, and `note` fields verbatim. It adds
  SUT feature requirements, concrete runtime adapters, and diagnostic-fix expectations.
- `lib/fixtures.mjs` adds actual-SUT fixtures for expression bodies, ranges, rationals,
  `@`, precedence, shadowing, typed holes, formatter AST/value identity, stale patches,
  malformed Unicode/boundary policy, resource limits, and exact-time patterns.
- `lib/corpus.mjs` prepares 19 held-out AI tasks for future authorised model trials with
  independent oracle descriptors; no model accuracy is measured.

## Not-implemented vs failure

Before running feature fixtures, `run.mjs` probes each Simon-P feature
(`expression_body`, `range`, `rational_literal`, `explicit_rat`, `explicit_hold`, `timed_at`).
A fixture whose required feature probe is not `valid` at the pinned SUT is reported as
`NOT_IMPLEMENTED`, with the observed diagnostic codes recorded, and is never counted as a
failure. Baseline, Unicode, resource, patch, and std.time baseline fixtures always run and
count as actual `PASS`/`FAIL`.

## Files

- `run.mjs` — runner, probes, fixture execution, proposal adaptation, held-out validation.
- `lib/pinned.mjs` — pinned extraction/bundling/loading (temp only; no repo checkout).
- `lib/oracle.mjs` — independent reference helpers and AST/type normalisation.
- `lib/proposal-actual.mjs` — Round 2 proposal → actual-SUT adapters and expectations.
- `lib/fixtures.mjs` — Round 3 actual-SUT fixtures and feature probes.
- `lib/corpus.mjs` — held-out tasks and model-free independent validation.
- `fixtures/heldout-tasks.json` — 19 prepared held-out tasks (split `heldout`).
- `results.json` — latest full evidence (counts, per-fixture results, failures, coverage).
- `EXPERIMENTS.md`, `FINDINGS.md`, `RECOMMENDATIONS.md`, `SOURCES.md`, `RECEIPT.md` —
  commands, analysis, handoff, provenance and compact receipt.
