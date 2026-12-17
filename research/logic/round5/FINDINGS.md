# SIMON-LOGIC-005 — Findings

## 1. Baseline 3fd3898 is sound for host authority and non-rollback, but has no REPL/session layer

Actual pinned baseline probes confirmed:

- 3fd3898 `plan()` produces immutable actions; `run()` returns `denied` with 0 executed actions
  and `partial_failure` with executedCount 1 / failedIndex 1 and **`rolledBack:false`** after an
  executor failure. This matches the documented host semantics: host effects are not transactional.
- Library discovery at 3fd3898 reports ungranted `turtle.turn` as `restricted` and granted
  `ui.text` as `permitted`, does not mutate `HostGrants`, and validates 10 modules / 113 symbols
  with zero issues.
- There is no `createSession`/`createRepl`/transactional session API at 3fd3898. Therefore the
  commission's session acceptance corpus can only be exercised against the independent reference
  model until Antigravity publishes a REPL branch; no SUT pass claim is made.

## 2. Transactional source commit and host effect execution must be reported separately

The reference model and fixtures separate:

- **Commit rejection** (stale revision, invalid range, source size, invalid/incomplete check):
  zero mutation, zero history, zero ledger, revision unchanged; failure result cached by request
  ID so duplicate retries do not retry side effects.
- **Commit success + host failure/denial** (partial_failure/action failure/plan failure/authority
  denial): source commit and history stay committed with a new revision, host status reports
  failure/denial, ledger records only actually executed plus failed attempt entries, and
  `rolledBack:false`.
- **No rollback of external effects:** undo/redo/export/import/duplicate never removes or replays
  ledger entries. A failed run can be undone at the document level while ledger effects remain
  recorded; that is correct transactional behavior, not a bug.

## 3. Idempotency and revisions need explicit anti-ABA design

Fixtures show three hazards a production REPL must handle:

1. **Duplicate request replay:** same `requestId` + same canonical payload must return cached
   result with `duplicate:true`, `effectsAdded:0`, unchanged ledger/history. Different payload
   under same ID → `REQUEST_ID_CONFLICT`. Duplicate undo/redo must not move history twice.
2. **Stale expected revision:** requests must fail `STALE_REVISION` with no mutation. Prepared
   requests capture expected revision at prepare; an intervening commit makes resolve stale.
3. **Undo/redo ABA:** if revision tokens were just content hashes, undo/redo returning to an old
   source could make an old revision token current again and accept a stale request. The model
   uses monotonic generation revision tokens (`rev:<gen>:<hash-prefix>`) so old tokens stay stale
   even when source returns to the same value.

## 4. Cancellation must be pre-commit scoped; committed effects are non-cancellable

Prepare/cancel/resolve fixtures verify that cancelling a pending run/edit before resolve yields
`CANCELLED` with zero mutation/effects. Cancelling after commit returns `NOT_PENDING` with no
rollback and no ledger change. This suggests a clean production contract: cancellation token is
checked before commit and before every action boundary; once an action executes or a commit lands,
cancellation cannot undo it — only a compensating explicit request could.

## 5. Bounded history requires explicit entry and byte budgets

`maxHistoryEntries=2`, `maxHistoryBytes=70`, and zero budgets all maintained invariants while
retaining current source. New commits clear redo branch; deterministic oldest eviction trims
undo/history snapshots. Without both entry and byte caps, long source documents can blow memory
even with a small entry count.

## 6. Export equivalence should be canonical current-source snapshot, not history/authority dump

Canonical export `{schema, source, sourceHash}` reached via two different edit histories is
byte-identical; export/import roundtrip preserves source/hash and adds zero effects; import rejects
extra fields (authority/ledger smuggling), bad hashes, invalid source; export omits grants, history,
pending queue and ledger. This gives Antigravity a clean equivalence contract and prevents authority
escalation through export/import.

## 7. Authority non-escalation is structural

Requests cannot carry grants/authority; such fields are ignored for semantics and absent from
trusted output. Granted capabilities/effects are fixed at session creation; ungranted capability
or wrong-effect action is denied with zero effects even when the source commits valid program.
Undo/redo/import/duplicate/cancel never change authority; export/import cannot smuggle grants.
Baseline library discovery also keeps restricted/permitted as read-only availability, never a grant.

## 8. Presentation spoofing requires a trusted/untrusted boundary

Client-supplied `ok`, `status`, `committed`, `diagnostics:[]`, `host:{...}`, `authority:{...}` fields
must be ignored; trusted result fields derive only from session state/ledger/host adapter. Untrusted
host/diagnostic text containing newlines, fake `OK: 0 diagnostics`, JSON-looking payloads, ANSI ESC
and bidi override must be escaped: renderer produces single-line JSON with dangerous codepoints
escaped, and parsed trusted fields match actual outcome. This is a machine/output-boundary defense,
not a substitute for real UI text escaping.

## 9. Negative/adversarial results

- No implementation failures to report in reference model after test fixture corrections; all
  adversarial scenarios reached expected behavior.
- Real production risk remains: 3fd3898 has no session layer, and existing `patchNode`/edit-session
  only check source revisions or debounce checks — they do not provide idempotency caches, bounded
  global history, effect ledger/no-replay, export equivalence or request authority isolation. The
  reference model is a non-trivial specification Antigravity must implement deliberately.
- The current `exhibit/lib/edit-session.ts` debounce/cancel design cancels stale *checks* but is
  not a transactional document/effect session; reusing its semantics without adding commit/stale/
  idempotency/ledger layers would fail this corpus.
