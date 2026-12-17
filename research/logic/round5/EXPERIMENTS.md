# SIMON-LOGIC-005 — Experiments

## Environment and commands

- Worktree `F:\Projects\simon-research-logic`, branch `research/logic`, parent Round 4 commit
  `febf1defd8ac0a90011ad6c9035e791c0712fb7c`. New work confined to `research/logic/round5/`.
- Pinned baseline: `3fd3898324d23f05c79106953fde2199e2672be6` extracted with `git archive` to
  OS temp and bundled with local esbuild (no download/install, no checkout over research worktree).
- Commands:

```powershell
cd F:\Projects\simon-research-logic
node research/logic/round5/run.mjs
node research/logic/round5/run.mjs --strict
node research/logic/round5/run.mjs --adapter "$env:TEMP\round5-adapter-test.mjs" --out "$env:TEMP\round5-adapter.json"
```

Observed runtime 66.9 ms single Node v24.19.0 run; non-strict and strict exit 0. Adapter path
verified with a temporary adapter re-exporting the reference `createSession`: 36/36 pass,
adapter exit 0. No paid calls, network, or new dependencies.

## Independence and SUT distinction

- `createBaselineHost(SUT)` supplies actual 3fd3898 `check(source)` and `plan()` and calls actual
  `SUT.run()` with real `REFERENCE_MANIFEST` and `HostGrants` to produce host outcomes
  (ok/denied/failed/partial_failure, `rolledBack:false`). This grounds validation, authority
  denial and partial-failure semantics in the pinned baseline.
- `lib/session-model.mjs` owns all session state transitions and does not import production
  modules. It is the reference model, not a SUT. There is no `createSession`/`createRepl` export
  at 3fd3898, so results explicitly record
  `sessionImplementation: "EXPLICITLY LABELLED INDEPENDENT REFERENCE MODEL ... not claimed as SUT passes"`.
- Fixtures are portable JSON with symbolic revision/export placeholders (`$current`,
  `$saved:<name>`, `$export:<name>`), so a future SIMON-REPL adapter can use its own revision
  token format while matching behavioral assertions. See `fixtures/ADAPTER-CONTRACT.md`.

## Baseline probes at pinned 3fd3898 (6/6 pass)

| Probe | Observed |
|---|---|
| Plan baseline | check `valid`, plan `ok`, 2 actions, `revision sha256:c4a948...` |
| Host run success | `status=ok`, executedCount 2, rolledBack false |
| Host run denied | `status=denied`, executedCount 0, violation `ui.badge is not granted`, rolledBack false |
| Host partial failure | `status=partial_failure`, executedCount 1, failedIndex 1, unexecuted 0, rolledBack false, error `simulated host failure` |
| Library discovery validation | 10 modules / 113 symbols, validation ok, 0 issues; `turtle.turn` search `restricted`, `ui.text` search `permitted`, grants unchanged |
| REPL/session API availability | `createSession`/`createRepl`/`transactionalSession` undefined; no REPL symbols |

## Reference model fixture coverage — 36/36 pass

| Feature | Fixtures | Key adversarial checks |
|---|---:|---|
| `revisions` | 2 | valid atomic commit, hash/revision change, missing revision rejected |
| `stale_requests` | 3 | old revision rejected no mutation, cached duplicate failure, undo/redo ABA stale guard, stale export |
| `failed_edits` | 3 | type-check failure/diagnostic, incomplete hole rejected, duplicate failed request cached, source size/range bounds, no history/ledger change |
| `deletion` | 3 | range delete commit, undo/redo deletion, delete-to-empty, invalid-result deletion rejected, stale/duplicate delete |
| `undo_redo_branching` | 3 | linear undo/redo, empty stack errors, new commit clears redo branch, duplicate undo/redo does not double-step |
| `bounded_history` | 3 | maxHistoryEntries eviction, maxHistoryBytes eviction, zero budget; always `withinLimits` |
| `duplicate_request_ids` | 3 | idempotent duplicate edit/run/undo/redo/import, payload conflict, invalid request IDs, effectsAdded=0 on duplicate |
| `cancellation` | 4 | prepare run → cancel → resolve CANCELLED zero effects; prepared edit commit and stale peer; cancel after commit NOT_PENDING no rollback; unknown target |
| `commit_vs_host_failure` | 3 | partial_failure at action 1, failure at action 0 with failed ledger entry, plan failure after commit; commit stays committed and rolledBack false |
| `authority_non_escalation` | 3 | ungranted capability/effect denied zero effects; request grants/authority spoof ignored; export no grants; undo/redo/import no escalation |
| `no_replay_effects` | 1 | duplicate run cached no new ledger; conflicting ID rejected; explicit new request ID is new intent (executes again) |
| `export_equivalence` | 3 | different histories reach same source → identical export; export/import roundtrip restores source/hash with no effects; untrusted export fields/bad hash/invalid source rejected; stale export |
| `presentation_spoofing` | 2 | spoofed ok/status/authority/diagnostic request fields ignored; malicious host error with newline/ANSI/bidi escaped in single-line trusted/untrusted JSON envelope |

All 36 fixtures passed first after fixing fixture expectations (no model relaxation): corrections
were dynamic expectedRevision placeholders for duplicate requests, a byte/range length off-by-one
in a delete fixture, and cached duplicate `effectsAdded` normalized to 0 in the model.

## Reference model behavior measured

- 36 fixtures, 127 step attempts total; 0 harness errors; baseline probes 6/6; ledger counts and
  history depths exact per fixture assertions.
- Authority invariant: grants unchanged after every step of every fixture (enforced always-on by
  runner, not only per-step expectation).
- History invariant: `withinLimits` true after every step; `maxHistoryEntries=2`, byte budget 70,
  and zero budget fixtures all stayed bounded while retaining current document.
- Effect ledger monotonic and append-only; duplicate/undo/redo/export/cancel/import steps added 0.
- Presentation envelopes from all steps parsed; malicious host error `FAIL\nOK: 0 diagnostics\n...
  \u001b[2J\u202e` was escaped as a single-line JSON string with no raw control/bidi chars.

## Limitations

- No SIMON-REPL SUT exists at pinned 3fd3898; all session passes are reference-model only and
  must not be reported as production SUT conformance.
- `SIMON-REPL-001` direction document was not found in fetched refs; design follows commission
  prompt + prior findings + existing revision/host/edit-session semantics.
- Synchronous deterministic pending model exercises pre-commit prepare/cancel/resolve races and
  post-commit non-cancellation, not wall-clock concurrent interleavings or mid-action interruption.
- Presentation hardening is a JSON trusted/untrusted envelope with control/bidi escaping; no
  browser/UI rendering test occurred.
- Reference model uses Node `crypto`/`TextEncoder`; fixture expectations use symbolic revisions
  except the portable import snapshot hash (source `sha256:`, matching core revision hash concept).
- No live model/human trials; model accuracy `NOT_MEASURED`.
