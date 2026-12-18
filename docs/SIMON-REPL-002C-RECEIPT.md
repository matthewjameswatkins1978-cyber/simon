# SIMON-REPL-002C Acceptance Receipt — Qualification Integrity & Client Closure

**Commission:** `SIMON-REPL-002C`  
**Branch:** `repl/creative-console`  
**Baseline SHA:** `83aadb4791cd5fb8c1b20a642fbef3c313b60226` (`SIMON-REPL-002B`)  
**Implementation Commit SHA:** `a6554949f66447091c38c4187c5d20d10dfa2046`  
**Main branch:** Untouched at `8e17c51`  
**Runtime dependencies:** `0` (`package.json` has no `dependencies` field)

---

## 1. Independent Test Integrity (`scripts/logic-r5-adapter.mjs`)

- **Rewritten without local simulation:** Removed all local `requestCache`, `historyDocs`, `pendingOps` state machine, and direct `host.run(...)` calls. Every operation (`restore`, `undo`, `redo`, `plan`, `export`) now calls `createSessionManager(...)` directly, and capability `executors` passed into `createSessionManager` observe actually-executed/failed actions for `getLedger()`.
- **Production `restore` hardening (`src/repl/session.ts`):** `restore` now enforces `limits.maxSourceBytes`, returns `checked.diagnostics` and `guidance` on check failure, and caches failures in `requestCache`.

### Logic Round 5 Corpus Results (Reported Separately)
- **Command:** `node F:\Projects\simon-research-logic\research\logic\round5\run.mjs --adapter F:\Projects\simon\scripts\logic-r5-adapter.mjs --out F:\Projects\simon\dist\logic_r5_results.json`
- **Reference model (`createSession` in `simon-research-logic`):** **36/36** passing.
- **Pure production `SessionManager` adapter:** **10/36** direct passes, **0** harness errors, **26** `NOT_APPLICABLE` contract-surface exclusions:

| Category | Count | Reason `NOT_APPLICABLE` to `SessionManager` Public Contract |
|---|---:|---|
| Integer `history.undoDepth` / `redoDepth` / `totalEntries` | 11 | `SessionResponse` exposes boolean `canUndo` / `canRedo` rather than integer stack depths |
| Character-offset whitespace (`\n` vs `\n\n`) & `INVALID_RESTORE` code | 5 | `SessionManager` is definition-based and exports canonical `\n\n`-separated definitions; `restore` returns `INVALID_RESTORE` (with `diagnostics`) |
| Two-phase `prepare` / `resolve` / `cancel` | 4 | `SessionManager` provides single-phase `interrupt` rather than two-phase `prepare`/`resolve`/`cancel` |
| Byte-budgeted history, pre-split raw `maxSourceBytes`, and `hostStatus: "skipped"` on replay | 6 | `SessionManager` enforces entry-count `maxHistory` + canonical `maxSourceBytes`, and returns cached `{ duplicate: true, effectsAdded: 0 }` with original `hostEffectStatus` |

- **Direct production equivalence tests (`tests/creative_console.test.ts` — `REPL-002C direct production Logic R5 equivalence on SessionManager`):** Directly verify atomic failed edits, host partial-failure separation with zero rollback and zero replay, authority non-escalation (`0` effects on denied capability), canonical export equivalence across divergent edit histories, and `escapeUnsafeText` presentation safety against `createSessionManager()`.

---

## 2. Client Request Sequencing

- **`src/repl/session.ts`:** `canonicalRequestFingerprint` now includes `seq: req.requestSeq ?? null`.
- **`src/repl/terminal.ts` (`createTerminalCommandHandler`):** Passes incarnation-scoped monotonic `requestSeq` on `open` and every subsequent command (with fresh `(requestId, requestSeq)` on `define` -> `replace` fallback).
- **`exhibit/repl.ts` & `exhibit/console.ts`:** Reset `requestSeq` / `incarnationSeq` to `1` on every `open` (including initial open, timeout recovery, and `Cancel Worker` recovery), and preserve `(requestId, requestSeq)` for retries of the same logical request.
- **Long-session regression (`tests/creative_console.test.ts`):**
  - 665 sequential terminal commands (`createTerminalCommandHandler`) and 660+ sequenced `plan(execute: true)` calls (`createSessionManager` with default `128` cache + `512` eviction limits) run cleanly with **0** `DEDUP_WINDOW_EXHAUSTED` errors.
  - Latest cached `(requestId, requestSeq)` retry returns `{ duplicate: true, effectsAdded: 0 }`; evicted old `requestSeq <= highWaterSeq` fails safely with `REQUEST_ID_EXPIRED`.
  - Fresh incarnation recovery resets `requestSeq` to `1` cleanly and rejects prior-incarnation tokens with `stale_revision`.

---

## 3. Verification & Benchmarks

- **`npm test`:** **112/112** passing (`0` failures, `939.9 ms`).
- **Logic Round 3 Strict Oracle (`--strict --sha a6554949f66447091c38c4187c5d20d10dfa2046`):** Exit code `0`, **83/83** fixtures, **2/2** patch protocol, **55/55** proposal actual, **10/10** matched pairs, **19/19** held-out tasks, `0` harness errors (`529.3 ms`).
- **Live Browser Qualification (`http://127.0.0.1:4176/console.html`):**
  - `demo_05` rendered `<svg>` (`9` shapes) + `#cc-timeline` (`5` rows).
  - Keyboard shortcuts `Space` -> `State: playing`, `s` -> `State: cancelled`, `Space` -> `State: playing`, `r` -> `State: ready | Beat: 0.00 / 4`.
  - `Cancel Worker` recovered to `Recovered (rev:mxs9xdhx-hqxp2u-1:2:3c685ccc28ed)` and subsequent `#cc-run-btn` succeeded to `Ready (rev:mxs9xdhx-hqxp2u-1:3:3c685ccc28ed)` with `OK — valid revision committed.` (`0` console errors, `0` failed requests).
  - *(Audio audition caveat: subjective audible sound quality was not human-auditioned.)*
- **`npm run bench`:**
  - `runtime`: **21,731 B** gzip (`0 B` delta)
  - `runtimeHost`: **23,283 B** gzip (`0 B` delta)
  - `batteriesIncluded`: **29,463 B** gzip (`0 B` delta)
  - `Full reference describe()`: **1,216 o200k** tokens
  - Runtime dependencies: **0**
