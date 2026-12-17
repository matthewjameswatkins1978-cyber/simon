# SIMON-REPL-002A Acceptance Receipt — Independent Acceptance Repairs

**Commission:** `SIMON-REPL-002A`  
**Branch:** `repl/creative-console`  
**Baseline SHA:** `19b5667ae3fddf68ca7b0a9507adb4cdceb024e3` (`SIMON-REPL-002`)  
**Repairs Commit SHA:** `b7a9ffea083a74d31101b8287ef282fd9c73509f`  
**Main branch:** Untouched at `8e17c51`  
**Runtime dependencies:** `0` (`package.json` has no `dependencies` field)

---

## 1. Repairs Implemented

1. **Scheduler Pause / Resume (`exhibit/lib/lookahead-scheduler.ts`):**
   - Replaced `scheduledIndices: Set<number>` with `scheduledNotes: Map<number, number>` (`noteIndex -> onsetBeat`).
   - On `pause(audioNowSec)`, `opts.engine.stopAll()` cancels scheduled future voices and only entries with `onsetBeat >= pauseBeat` are removed from `scheduledNotes`. Entries with `onsetBeat < pauseBeat` remain marked so `resume()` reschedules cancelled future notes without duplicating already-started notes.

2. **Live Replacement Boundary Policy (`exhibit/lib/lookahead-scheduler.ts`, `exhibit/console.ts`):**
   - Added explicit `transitionPolicy?: "truncate" | "let_ring"` (default `"truncate"`), `pendingBoundaryBeat()`, and `LookaheadAudioEngine.cancelAfter?(atSec)` (implemented on Web Audio engine in `exhibit/console.ts`).
   - Lookahead windows clamp at `pendingReplacement.boundaryBeat` so zero old notes with `onset >= boundaryBeat` are scheduled.
   - Under `"truncate"`, notes starting before `boundaryBeat` whose duration crosses `boundaryBeat` are clamped to `boundaryBeat - onset`, and `cancelAfter(audioNowSec)` cancels any future nodes on swap.

3. **Scheduling Limits (`exhibit/lib/lookahead-scheduler.ts`):**
   - Eligible unscheduled notes in `[cursorBeat, windowEndBeat)` are sorted deterministically by `(onset, index)`.
   - When `maxNotesPerTick` is reached, `cursorBeat` stops at `earliestDeferredOnset` so deferred chord notes are preserved for the next tick instead of being silently dropped.
   - `tick()` returns `{ beat, finished, scheduledThisTick, deferredThisTick, limitExhausted: "max_notes_per_tick" | "max_session_notes" | null }`.

4. **Idempotent `open` & `reset` (`src/repl/session.ts`):**
   - Added manager-level bounded `openRequestCache` (cap `limits.maxRequestCache`) + `evictedOpenRequestIds` ring so repeated identical `open` requests return `{ duplicate: true, effectsAdded: 0 }` with the original `sessionId` and `incarnationId` without creating extra sessions.
   - Wrapped `reset` (as well as `close`, `delete`, `define`, `replace`, `restore`, `undo`, `redo`, `plan`, `eval`) in `cacheResponse` so repeated identical `reset` requests do not advance revisions twice.

5. **Session Incarnation Identity (`src/repl/session.ts`, `src/repl/protocol.ts`):**
   - Added per-manager `managerNonce` and monotonic `incarnationId` (`"${managerNonce}-${nextIncarnationNum++}"`) stored on `SessionState` and returned on `SessionResponse`.
   - Revision tokens now encode `rev:${incarnationId}:${generation}:${shortHex}`. Closing and reopening the same `sessionId`, or recreating a worker/manager, always produces a distinct `incarnationId` and rejects stale requests from prior incarnations with `STALE_REVISION`.

6. **Bounded Request Lifecycle & Expiration Semantics (`src/repl/session.ts`, `src/repl/protocol.ts`):**
   - Added configurable `SessionLimits`: `maxRequestCache` (128), `maxCancelledRequests` (128), `maxEffectLedger` (256), `maxEvictedRequestIds` (512).
   - **Documented retry guarantees:** Identical retries within the bounded `maxRequestCache` window return cached idempotent responses (`duplicate: true, effectsAdded: 0`); conflicting payloads under the same `requestId` fail with `REQUEST_ID_CONFLICT`; once a `requestId` is evicted from `requestCache` (recorded in `evictedRequestIds`) or remains in `effectLedger`, retrying that `requestId` fails safely with `REQUEST_ID_EXPIRED` (zero mutation, zero host effects).

7. **Keyboard Controls (`exhibit/lib/console-keys.ts`, `exhibit/console.ts`, `exhibit/console.html`):**
   - Extracted pure `handleConsoleKeydown` handling `Space` (play/pause), `KeyS`/`s`/`S` (stop), `KeyR`/`r`/`R` (reset), ignoring form controls and modifier keys.
   - Bound `keydown` on `window` in capture phase, added `tabindex="-1"` on `<main>`, and blurred `<select>` + focused `<main>` on demo change.

---

## 2. Research Consulted

- **Graphics R5 (`e321bc3` / `1de954e`):** Scoped `cancelAfter(tSec)` audio cancellation, boundary-clamped lookahead windows, and bounded scheduling counts (`research/graphics/round5/RECOMMENDATIONS.md`, `prototypes/lib/session-engine.js`).
- **Logic R5 (`1fe4baa`):** Monotonic anti-ABA revision tokens, idempotent request cache + `REQUEST_ID_CONFLICT`, non-replay effect ledger (`research/logic/round5/FINDINGS.md`).
- **Music R4 (`036893f` / `5b5ab30`):** Rational event timing preservation and revision-safe live replacement (`research/music/round4/RECOMMENDATIONS.md`).

---

## 3. Verification & Conformance Results

### Automated Tests (`npm test`)
- **Result:** **105/105** passing (`0` failures, `885.5 ms`), including 5 new adversarial test suites in `tests/creative_console.test.ts` covering:
  - Pause before future note + resume without duplicating started notes.
  - Sustained note crossing live replacement boundary + obsolete future note blocking.
  - Dense simultaneous chords under `maxNotesPerTick` and `maxSessionNotes`.
  - Repeated identical `open` and `reset`, `REQUEST_ID_CONFLICT`, `REQUEST_ID_EXPIRED` on cache eviction, close+reopen incarnation isolation, and worker recovery.
  - `handleConsoleKeydown` (`Space`, `s`/`KeyS`, `r`/`KeyR`, form-field & modifier guards).

### Independent Logic Round 3 Strict Oracle
- **Command:** `node F:\Projects\simon-research-logic\research\logic\round3\run.mjs --strict --sha b7a9ffea083a74d31101b8287ef282fd9c73509f --out F:\Projects\simon\dist\logic_r3_results.json`
- **Result (exit code `0`, `497.2 ms`):**
  - `fixturesPassed`: **83/83**
  - `patchProtocolPassed`: **2/2**
  - `proposalActualPassed`: **55/55**
  - `proposalMatchedPairsActualEqual`: **10/10**
  - `heldoutSutPassed`: **19/19**
  - `harnessErrors`: **0**

### Live Browser Qualification (`http://127.0.0.1:4176/console.html`)
- **Transport & keyboard controls:** With focus on `#cc-reset-btn` (outside text inputs), `Space` -> `State: playing`, `s` -> `State: cancelled`, `Space` -> `State: playing`, `r` -> `State: ready | Beat: 0.00 / 4` all transitioned cleanly. (In headless Playwright webview, `s` after `selectOption` when `document.activeElement` fell back to `body` had inconsistent `keydown` dispatch prior to adding `<main tabindex="-1">` + `root.focus()`.)
- **Worker cancel & incarnation recovery:** Clicking `Cancel Worker` recovered cleanly to `Recovered (rev:mxs7rst9-xbjofa-1:2:3c685ccc28ed)` with `#cc-canvas svg` preserved.
- **Console/network:** `0` console errors/warnings, `0` failed network requests.
- **Audio audition caveat:** Audio scheduling and Web Audio `AudioContext` gating were verified structurally and via virtual-clock tests; subjective audible sound quality has **not** been human-auditioned.

### Benchmarks (`npm run bench`)
- `runtime`: **21,731 B** gzip (`0 B` delta)
- `runtimeHost`: **23,283 B** gzip (`0 B` delta)
- `batteriesIncluded`: **29,463 B** gzip (`0 B` delta vs `SIMON-REPL-002`)
- `Full reference describe()`: **1,216 o200k** tokens
- Runtime dependencies: **0**
