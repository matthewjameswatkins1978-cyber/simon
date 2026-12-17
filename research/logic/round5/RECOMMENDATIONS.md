# SIMON-LOGIC-005 — Recommendations and handoff

## For Antigravity (future SIMON-REPL implementation)

1. **Use the portable corpus as an acceptance contract once a REPL/session API exists.**
   `research/logic/round5/fixtures/session-fixtures.json` + `ADAPTER-CONTRACT.md` define 36
   fixtures with symbolic revisions/exports. Implement an adapter with the reference session
   surface or map fixtures to your API, then run:
   ```powershell
   node research/logic/round5/run.mjs --adapter <your-adapter.mjs> --strict --out <temp.json>
   ```
   Do not claim SUT passes from the reference model; the default run explicitly labels reference
   model only.

2. **Keep the commit/execute boundary explicit in results and API.** Separate
   `commit: {status}` from `host: {status, executedCount, failedIndex, rolledBack:false}`. Never roll
   back committed source/history because host execution failed or was denied; never imply external
   effects are transactional. Return `duplicate:true` and `effectsAdded:0` on cached request replay.

3. **Implement these invariants explicitly:**
   - Monotonic revision tokens (anti-ABA across undo/redo), never reuse old token after history
     movement.
   - Request ID idempotency cache keyed by canonical known request fields; unknown/spoof fields
     ignored; same ID different payload → `REQUEST_ID_CONFLICT`; invalid/control-char request IDs
     rejected `INVALID_REQUEST_ID`.
   - Atomic edit/delete/import validation before commit; stale/range/source-size/check failure leaves
     source, revision, history, pending queue and effect ledger untouched.
   - Bounded undo/redo history with both entry and UTF-8 byte budgets; new commit clears redo branch;
     deterministic oldest eviction.
   - Prepare/cancel/resolve with cancellation checked before commit and before each action; cancel
     after commit returns `NOT_PENDING` / cannot roll back.
   - Append-only effect ledger keyed by request/revision/action; no replay on duplicate, undo, redo,
     export, import, cancel or reconnect.
   - Canonical export `{schema:"simon.session.export.v1", source, sourceHash}` only; import exact
     schema keys, hash verification, source/check validation; no grants/history/ledger exported;
     reject extra fields (authority smuggling).
   - Presentation as trusted/untrusted structured envelope: never copy client-supplied status/ok/
     authority; escape control/ANSI/bidi/line separators in untrusted text; single-line JSON for
     machine/UI text.

4. **Host authority:** require grants fixed at session creation; check all planned actions against
   capability + effect grants before executing any action (baseline 3fd3898 `SUT.run` already does
   this fail-closed). Pass `allowedCapabilities`/`allowedEffects` immutable; discovery availability
   remains read-only; never accept grants from requests/imports.

5. **Races:** the corpus models synchronous prepare/cancel/resolve; production must also define
   wall-clock interleavings (in-flight action cancellation boundary, stale host events, duplicate
   concurrent request ID serialization). Reuse baseline `SUT.run` generation/`stale_event` options if
   suitable. Do not claim concurrency safety until additional race fixtures run.

## For Lucy

- Pinned baseline `3fd3898324d23f05c79106953fde2199e2672be6` verified 6/6 baseline probes; no
  REPL/session API present; all 36 session fixtures passed against the explicitly labelled reference
  model only (not SUT claim), strict exit 0.
- Baseline host semantics confirm denied zero-effect and partial_failure `rolledBack:false`; library
  discovery does not escalate grants.
- Provide `SIMON-REPL-001` direction document if available outside fetched refs; current model follows
  commission prompt + prior findings.

## Limitations / open questions

- No SIMON-REPL-001 direction doc was found in fetched branches; confirm session surface naming
  (requestId/expectedRevision vs other) against Antigravity's actual design.
- Need production race/interleaving fixtures beyond deterministic prepare/resolve.
- Need real browser/UI presentation test rather than JSON envelope escaping only.
- No model or human trials; no paid calls/downloads/new dependencies.
