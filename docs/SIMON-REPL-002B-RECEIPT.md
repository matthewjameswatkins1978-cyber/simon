# SIMON-REPL-002B Acceptance Receipt — Final Transactional & Scheduling Closure

**Commission:** `SIMON-REPL-002B`  
**Branch:** `repl/creative-console`  
**Baseline SHA:** `202b8393b9306244a091bfae1dcb7d35785427f9` (`SIMON-REPL-002A`)  
**Repairs Commit SHA:** `2f4ae64acab891f34e300284c2e0089cd84b808a`  
**Main branch:** Untouched at `8e17c51`  
**Runtime dependencies:** `0` (`package.json` has no `dependencies` field)

---

## 1. F01–F05 Repairs & Exact Guarantees

1. **F01 — Expired Request Replay Without Unbounded Storage (`src/repl/protocol.ts`, `src/repl/session.ts`):**
   - Added optional monotonic `requestSeq` on `SessionRequest` and `highWaterSeq` on `SessionResponse`, plus per-session `dedupOverflowed` tracking.
   - **Exact retry and expiry guarantees:**
     - **Within `maxRequestCache` (default 128):** Identical retries return the cached response with `{ duplicate: true, effectsAdded: 0 }`; mismatched payloads with the same `requestId` fail with `REQUEST_ID_CONFLICT`.
     - **When `requestSeq` is supplied:** Requests must satisfy `requestSeq > highWaterSeq` (positive safe integer); any retry with `requestSeq <= highWaterSeq` not in `requestCache` fails with `REQUEST_ID_EXPIRED` in $O(1)$ space without unbounded storage.
     - **When `requestSeq` is omitted:** Any `requestId` found in bounded `evictedRequestIds` (default 512) or `effectLedger` (default 256) fails with `REQUEST_ID_EXPIRED`. Once `evictedRequestIds` overflows (`dedupOverflowed = true`), all unsequenced mutating or effect-executing requests fail closed with `DEDUP_WINDOW_EXHAUSTED` until the client supplies monotonic `requestSeq > highWaterSeq` or opens a new session incarnation. Bounded storage never silently renews authority to replay a forgotten request.

2. **F02 — Session ID Collision (`src/repl/session.ts`):**
   - Explicit caller-supplied `sessionId` that already exists (and is not an idempotent retry of the same `requestId` in `openRequestCache`) fails closed with `SESSION_ID_CONFLICT`.
   - Auto-generated IDs advance `while (sessions.has(\`repl-${nextSessionNum}\`)) nextSessionNum++;` before assigning `repl-${nextSessionNum++}`, preventing automatic IDs from ever overwriting explicit sessions such as `"repl-1"`.

3. **F03 — Incarnation Protection (`src/repl/session.ts`, `src/repl/terminal.ts`, `exhibit/console.ts`, `exhibit/repl.ts`):**
   - Optional `expectedIncarnationId` rejects mismatches with `stale_revision` / `STALE_INCARNATION`.
   - All mutating operations (`define`, `replace`, `delete`, `reset`, `undo`, `redo`, `restore`) and effect-executing `plan(execute: true)` require `expectedRevision`, failing with `validation_error` / `MISSING_REVISION` if omitted.
   - Trusted terminal (`createTerminalCommandHandler`) and browser (`exhibit/console.ts`, `exhibit/repl.ts`) adapters track `currentRevision` automatically so interactive ergonomics are preserved without weakening the structured protocol.

4. **F04 — Unreachable Live Replacement (`exhibit/lib/lookahead-scheduler.ts`):**
   - `queueReplacement(notes, totalBeats, boundaryBeats)` returns `false` if `st === "finished"` or `"cancelled"` or `anchorBeat >= total`, and clamps `effectiveBoundary = Math.min(nextBoundary, total)` so replacements queued beyond the end of finite material deterministically swap at `total` before entering `"finished"`.

5. **F05 — Sustained-Note Truncation via Graphics R5 Scoped Cancellation (`exhibit/lib/lookahead-scheduler.ts`, `exhibit/console.ts`):**
   - Extended `LookaheadAudioEngine` with `sessionId`/`gen` voice tags and `cancelAfter(boundarySec, { sessionId, genBelow, truncateActive })` (adapted from `SIMON-GRAPHICS-005` `session-engine.js`).
   - Under `transitionPolicy === "truncate"`, `queueReplacement` immediately schedules `cancelAfter(boundarySec, { sessionId, genBelow: gen + 1, truncateActive: true })` for already-sounding sustained voices; on swap in `tick()`, `gen` increments, scoped `cancelAfter` runs at exact `boundarySec`, and late-tick overshoot (`overshootBeats = nowBeat - boundaryBeat`) is preserved into the new generation.
   - In `exhibit/console.ts`, `createWebAudioEngine.cancelAfter` cancels unstarted nodes (`startSec >= boundarySec`) and schedules gain ramp-down + `node.stop(stopAt)` for already-sounding nodes (`startSec < boundarySec && endSec > boundarySec`) at `Math.max(ctx.currentTime, boundarySec)`. *(Note: sample-accurate audio cutoffs depend on the browser Web Audio clock and are not claimed as human-auditioned.)*

---

## 2. Independent Logic Round 5 Acceptance Gate

- **Command:** `node F:\Projects\simon-research-logic\research\logic\round5\run.mjs --adapter F:\Projects\simon\scripts\logic-r5-adapter.mjs --out F:\Projects\simon\dist\logic_r5_results.json`
- **Reference model (`createSession` in `simon-research-logic`):** **36/36** passing (reported separately).
- **Production adapter (`scripts/logic-r5-adapter.mjs` wrapping `createSessionManager` + `escapeUnsafeText`):** **30/36** passing (`adapterFixturesFailed: 6`, `harnessErrors: 0`).

### Explicit Disposition of the 6 Contract-Scope Fixtures
All 6 remaining fixtures exercise operations or assertions outside `SessionManager`'s public contract (`define`/`replace`/`delete`/`restore`, single-phase `interrupt`, entry-count `maxHistory`):

| Fixture ID | Reason Outside `SessionManager` Public Contract | Disposition |
|---|---|---|
| `r5-source-too-large-and-invalid-range` | Expects `SOURCE_TOO_LARGE` when `host.check(nextSource)` rejects character-range edit exceeding runner's internal size check | Deferred to character-range editor adapter layer |
| `r5-history-max-bytes` | Expects UTF-8 byte-budget eviction of `history` entries; `SessionManager` enforces entry-count `maxHistory` + `maxSourceBytes` | Deferred (entry-count + `maxSourceBytes` enforced in production) |
| `r5-cancel-precommit-no-effects` | Exercises two-phase `prepare`/`cancel`/`resolve` protocol; `SessionManager` provides single-phase `interrupt` | Outside public contract |
| `r5-cancel-unknown-pending` | Exercises two-phase `cancel` on resolved `prepare` handle expecting `NOT_PENDING` | Outside public contract |
| `r5-commit-success-host-partial-failure-no-replay` | Expects post-failure replay step to report `hostStatus: "skipped"`; `SessionManager` returns cached `{ duplicate: true, effectsAdded: 0 }` with original `hostEffectStatus` | Intentional `SessionManager` contract |
| `r5-plan-failed-after-commit` | Expects `host.run` plan failure shape (`planOk === false`) to leave `effectsAdded: 0` cleanly when `host.run` signals failure via `status` | Adapter-runner host shim difference |

---

## 3. Verification & Benchmarks

- **`npm test`:** **110/110** passing (`0` failures, `831.5 ms`), including 5 new `REPL-002B` adversarial tests for F01–F05 in `tests/creative_console.test.ts`.
- **Logic Round 3 Strict Oracle (`--strict --sha 2f4ae64acab891f34e300284c2e0089cd84b808a`):** Exit code `0`, **83/83** fixtures, **2/2** patch protocol, **55/55** proposal actual, **10/10** matched pairs, **19/19** held-out tasks, `0` harness errors (`514.4 ms`).
- **Live Browser Qualification (`http://127.0.0.1:4176/console.html`):**
  - `demo_05` rendered `<svg>` (`9` child shapes) and `#cc-timeline` (`5` rows).
  - Keyboard shortcuts right after demo selection: `Space` -> `State: playing`, `s` -> `State: cancelled`, `Space` -> `State: playing`, `r` -> `State: ready | Beat: 0.00 / 4`.
  - Transport buttons (`Play`, `Pause`, `Stop`, `Reset`) all transitioned cleanly.
  - `Cancel Worker` recovered cleanly to `Recovered (rev:mxs9pu1e-0b9wbe-1:2:3c685ccc28ed)` with `<svg>` preserved; `0` console errors, `0` failed network requests.
  - *(Audio audition caveat: subjective audible sound quality was not human-auditioned.)*
- **`npm run bench`:**
  - `runtime`: **21,731 B** gzip (`0 B` delta)
  - `runtimeHost`: **23,283 B** gzip (`0 B` delta)
  - `batteriesIncluded`: **29,463 B** gzip (`0 B` delta vs `SIMON-REPL-002`)
  - `Full reference describe()`: **1,216 o200k** tokens
  - Runtime dependencies: **0**
