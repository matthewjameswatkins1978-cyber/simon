# SIMON-LOGIC-005 — Transactional session reference oracle

Isolated research lane under `research/logic/round5/`; no production edits, no other worktree
writes, no merges, no paid calls or new dependencies. Round 5 does not revisit recursion.

## Baseline and status

- Pinned actual library baseline: `3fd3898324d23f05c79106953fde2199e2672be6`
  (`library/semantic-foundations`, imported via `git archive` + local esbuild into OS temp only).
- **No SIMON-REPL production branch/API exists at that SHA** (`createSession`/`createRepl`/
  `transactionalSession` absent). Therefore session fixtures run against an **explicitly
  labelled independent reference model** and are **not claimed as SUT passes**. Baseline
  check/plan/host-run/library behavior from 3fd3898 is measured separately and supplies the
  host adapter for realistic validation/authority/partial-failure semantics.
- No `SIMON-REPL-001` direction document was present in the fetched repository refs; the model
  follows the commission request text, prior Round 1–4 findings, and existing revision/patch/
  host non-rollback semantics at 3fd3898 (documented in `SOURCES.md`).

## Reproduce

```powershell
cd F:\Projects\simon-research-logic
node research/logic/round5/run.mjs
node research/logic/round5/run.mjs --strict
# Optional future adapter check (reference adapter used here to verify the runner path):
node research/logic/round5/run.mjs --adapter <path-to-adapter.mjs> --strict --out temp.json
```

Expected: **36/36 fixtures pass, 6/6 baseline probes pass, 0 harness errors, strict exit 0**
(observed runtime 66.9 ms single Node v24.19.0 run, includes temp baseline bundle load).

## Deliverables

- `lib/session-model.mjs` — independent reference state machine (revisions, edits/deletes,
  undo/redo branching, bounded history, stale guards, idempotent request IDs, prepare/resolve/
  cancel cancellation, commit vs host failure, ledger/no-replay, export/import equivalence,
  authority non-escalation, presentation hardening).
- `lib/baseline-host.mjs` — pinned 3fd3898 host adapter (actual `check`/`plan`/`run` and library
  discovery/validation probes) plus baseline probes.
- `lib/fixtures.mjs` — 36 adversarial portable fixtures across 13 feature categories.
- `run.mjs` — fixture runner, baseline probes, optional adapter runner, results writer.
- `fixtures/session-fixtures.json` — portable fixture corpus for Antigravity to run later.
- `fixtures/ADAPTER-CONTRACT.md` — portable fixture schema, adapter API, placeholders, expected
  assertions and reference semantics summary.
- `results.json` — latest full measured evidence.
- `EXPERIMENTS.md`, `FINDINGS.md`, `RECOMMENDATIONS.md`, `SOURCES.md`, `RECEIPT.md`.

## Feature coverage (36 fixtures)

Revisions (2), stale requests (3, including undo/redo ABA), failed edits (3), deletion (3),
undo/redo branching (3), bounded history entries/bytes/zero (3), duplicate request IDs (3),
cancellation/prepare-resolve (4), commit vs host failure/plan failure (3), authority
non-escalation (3), no replay of effects (1), export equivalence/import roundtrip (3),
presentation spoofing (2).
