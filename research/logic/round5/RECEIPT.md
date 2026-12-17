# SIMON-LOGIC-005 — Receipt

**RESULT:** Independent transactional-session reference model + 36-fixture adversarial portable
corpus delivered in `research/logic/round5/`, plus pinned actual library baseline probes at
**`3fd3898324d23f05c79106953fde2199e2672be6`**. Pinned baseline has **no SIMON-REPL production
branch/session API**, so session fixtures run on the **explicitly labelled reference model**,
not claimed as SUT passes. Reference model fixtures **36/36 pass**; pinned baseline probes
**6/6 pass**; baseline check/plan/host-run/library probes all green; strict exit **0**;
harness errors **0**; no production edits, merges, other worktree writes, paid calls, downloads
or new dependencies; recursion not revisited.

**Parent research commit:** `febf1defd8ac0a90011ad6c9035e791c0712fb7c`
**Pinned baseline SHA:** `3fd3898324d23f05c79106953fde2199e2672be6`
**Round 5 commit:** HEAD of `research/logic` at push (reported with final message; all new work
is under `research/logic/round5/` only).

## Reproduce

```powershell
cd F:\Projects\simon-research-logic
node research/logic/round5/run.mjs
node research/logic/round5/run.mjs --strict
node research/logic/round5/run.mjs --adapter "$env:TEMP\round5-adapter-test.mjs" --out "$env:TEMP\round5-adapter.json"
```

Observed runtime 66.9 ms single Node v24.19.0 run (includes temp baseline bundle load);
non-strict and strict exit 0. Optional adapter path verified with a temporary adapter
re-exporting reference `createSession`: 36/36 pass, exit 0.

## Baseline probes at 3fd3898 (6/6 pass)

- Plan baseline: check valid, plan ok, 2 actions, revision `sha256:c4a948...`.
- Host run success: `status=ok`, executedCount 2, rolledBack false.
- Host denied: `status=denied`, executedCount 0, violation `ui.badge is not granted`, rolledBack false.
- Host partial failure: `status=partial_failure`, executedCount 1, failedIndex 1, unexecuted 0,
  rolledBack false, error `simulated host failure`.
- Library validation: 10 modules / 113 symbols, ok, 0 issues; `turtle.turn` restricted,
  `ui.text` permitted, grants unchanged.
- REPL/session API: no `createSession`/`createRepl`/`transactionalSession`; `hasReplSymbols: []`.
  `sessionImplementation` records explicitly labelled reference model and `sutSessionPassClaim: null`.

## Reference model corpus — 36/36 fixtures pass (13 features)

| Feature | Count | Evidence highlights |
|---|---:|---|
| revisions | 2 | atomic commit, revision/hash change, missing revision rejected |
| stale_requests | 3 | old revision no mutation, cached failure, undo/redo ABA token guard, stale export |
| failed_edits | 3 | check/incomplete/size/range failures leave source/revision/history/ledger untouched; duplicate cached |
| deletion | 3 | range delete, delete-to-empty, undo/redo restore/re-delete, invalid deletion rejected |
| undo_redo_branching | 3 | linear undo/redo, empty-stack errors, branch clears redo, duplicate undo/redo no double-step |
| bounded_history | 3 | max entries=2, max bytes=70, zero budget; always within limits, current retained |
| duplicate_request_ids | 3 | idempotent replay effectsAdded=0, payload conflict, invalid IDs, case sensitivity |
| cancellation | 4 | prepare→cancel→resolve CANCELLED zero effects; prepared commit/stale; cancel after commit NOT_PENDING; unknown target |
| commit_vs_host_failure | 3 | partial_failure, action-0 failure, plan failure after commit; commit stays, rolledBack false, ledger recorded |
| authority_non_escalation | 3 | ungranted capability/effect denied zero effects; spoof request fields ignored; export/import cannot smuggle grants |
| no_replay_effects | 1 | duplicate run no new ledger; conflict rejected; explicit new request ID executes intentionally |
| export_equivalence | 3 | different histories same source → identical export; roundtrip no effects; untrusted fields/bad hash/invalid source rejected |
| presentation_spoofing | 2 | spoof ok/status/authority/diagnostics ignored; malicious host error newline/ANSI/bidi escaped single-line JSON |

Always-on invariants enforced every step: authority/grants unchanged, history within configured
entry/byte limits, ledger length monotonic; duplicate/undo/redo/export/cancel/import add 0 effects.
Portable fixtures: `fixtures/session-fixtures.json` + `fixtures/ADAPTER-CONTRACT.md`.

## Limitations

- No SIMON-REPL SUT at 3fd3898; all session fixture passes are reference-model only.
- `SIMON-REPL-001` direction document was not found in fetched repo refs; design follows commission
  prompt, prior findings, and 3fd3898 revision/host/edit-session semantics.
- Synchronous deterministic prepare/cancel/resolve model; does not cover wall-clock concurrent
  interleavings, mid-action cancellation, or host event generation races beyond baseline run options.
- Presentation hardening is JSON envelope escaping, not browser/UI rendering test.
- No live model/human trials; model accuracy `NOT_MEASURED`; no paid compute.

## Coordination and handoff

- No live Antigravity Pi session connected; no production dependency written. Portable fixtures
  and `ADAPTER-CONTRACT.md` are published on `research/logic` for Antigravity to adapt/run when a
  SIMON-REPL branch exists; results explicitly avoid claiming SUT passes.
- Recommendations: separate commit vs host results, monotonic revision anti-ABA, idempotency cache
  with canonical known fields, atomic validation before commit, bounded entry+byte history,
  pre-commit cancellation, append-only no-replay effect ledger, canonical export/import, and
  trusted/untrusted presentation boundary. Details in `RECOMMENDATIONS.md`.
