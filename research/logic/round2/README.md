# SIMON-LOGIC-002 — Round 2 conformance oracle and fixtures

Independent bounded conformance oracle for making Simon difficult to miscompile or
misrepair. Work is confined to `research/logic/round2/`; Round 1 files and all core/tests/docs
outside this lane are untouched. No paid APIs, model calls, network dependencies, or new
packages are used.

## Reproduce

From `F:\Projects\simon-research-logic`:

```powershell
node research/logic/round2/run.mjs            # writes results.json and fixtures/*.json
node research/logic/round2/run.mjs --strict   # exits non-zero while pinned defects remain
```

The runner extracts the pinned implementation commit
`cd758327052e43ca1e51fd3f4ccf82c36b9495c0` with `git archive` into the OS temp directory,
bundles its TypeScript source with an existing local esbuild (no download), imports the
bundle as the system-under-test, and executes the independent fixtures. It does not check
out the pinned commit over this branch. Options:

- `SIMON_PINNED_BUNDLE=<path>` or `--bundle <path>` — use a prebuilt ESM bundle of the
  pinned `src/index.ts` (skips local esbuild discovery).
- `--out <path>` — write results elsewhere; default `research/logic/round2/results.json`.

Local tool discovery order for esbuild: `ESBUILD_BIN`, sibling
`../simon/node_modules/.bin/esbuild.cmd` (Windows), then `esbuild` in `node_modules` or PATH.
If unavailable, provide `SIMON_PINNED_BUNDLE`; no packages are installed.

## What is independent

- `lib/oracle.mjs` contains an independent expression-tree evaluator, precedence-aware
  source printer, normalised golden AST schema, rational/hold reference helpers, and a
  focused proposal-policy classifier. It imports no Simon code.
- Expected values/ASTs are generated from documented grammar/precedence/semantics and
  evaluated in plain JS, never by round-tripping the pinned parser/formatter/evaluator.
- The pinned implementation is only the system under test (SUT).
- Proposal-only syntax (`1/4r`, `@`, `..`, expression bodies, `rat`/`hold`) is classified
  against a documented policy and matched-pair descriptors; it is explicitly not counted as
  a pinned failure when the pinned implementation rejects syntax it does not implement.

## Files

- `run.mjs` — runner, coverage summary, failure report, revision-protocol checks, proposal
  policy checks, corpus validation.
- `lib/oracle.mjs` — independent evaluator/AST normaliser/classifier.
- `lib/generator.mjs` — deterministic fixture generator (seeded precedence, direct/pipe
  cross-product, record update, lexical scope, adversarial pipeline identifier family,
  metadata/hole, format context matrix).
- `lib/fixtures.mjs` — golden AST, explicit F02/Unicode/metadata fixtures, patch protocol
  cases.
- `lib/proposal.mjs` — proposal grammar/precedence policy and 55 proposal fixtures
  (matched pairs, malformed variants).
- `lib/corpus.mjs` — compact machine-oriented repair corpus and held-out task generator.
- `lib/pinned.mjs` — pinned commit extraction/bundling/loading (temp only).
- `fixtures/repair-tasks.json` — 12 compact repair tasks with semantic oracle fields.
- `fixtures/heldout-tasks.json` — 12 held-out tasks with independent oracle expressions.
- `results.json` — latest full run evidence (counts, coverage, per-fixture results,
  failures, proposal outcomes, corpus validation).

See `EXPERIMENTS.md` for commands and measurements, `FINDINGS.md` for analysed evidence,
`RECOMMENDATIONS.md` for handoff actions, `SOURCES.md` for provenance, and `RECEIPT.md` for
the compact receipt.

## Corpus schema for future model trials

`fixtures/repair-tasks.json` and `fixtures/heldout-tasks.json` use:

```json
{
  "id": "…",
  "split": "repair | heldout",
  "kind": "hole-fill | type-repair | pipe-rewrite | format-repair | proposal-policy",
  "feature": "…",
  "prompt": "…",
  "source": "…",
  "oracle": {
    "expectedStatus": "valid | invalid | incomplete | proposal",
    "expectedValue": "… optional",
    "expectedErrorCodes": ["… optional"],
    "hole": { "name": "…", "expectedType": "…" },
    "referenceCompletion": "… optional full corrected source",
    "proposalCode": "… optional proposal-policy result",
    "oracleExpression": "… optional independent expression tree for held-out tasks"
  },
  "tags": ["…"]
}
```

No model accuracy is claimed or measured; these tasks are ready for authorised live
evaluation only.
