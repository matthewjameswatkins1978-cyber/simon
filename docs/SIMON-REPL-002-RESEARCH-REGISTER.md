# SIMON-REPL-002 Research Integration Register

**Branch:** `repl/creative-console`  
**Baseline:** `8b5d98403070ab68aa51ed5e1008ec25471f3542` (`SIMON-REPL-001`)  
**Worktree policy:** All four research worktrees (`simon-research-logic`, `simon-research-mathematics`, `simon-research-graphics`, `simon-research-music`) were preserved untouched and read-only.

## Disposition Summary

| Lane & Commit | Mechanism / Proposal | Disposition | Implementation Location / Notes |
|---|---|---|---|
| Logic R5 (`1fe4baa`) | Monotonic anti-ABA revision tokens (`rev:<generation>:<contentHash>`) | **Adopted** | `src/repl/session.ts` (`makeRevisionToken`), `src/repl/protocol.ts` (`generation`, `contentHash`). Verified in `tests/creative_console.test.ts` (Risk 1). |
| Logic R5 (`1fe4baa`) | Bounded request-id idempotency cache & conflict rejection (`REQUEST_ID_CONFLICT`) | **Adopted** | `src/repl/session.ts` (`requestCache`, cap 128). Retries return `{ duplicate: true, effectsAdded: 0 }` without re-running effects. |
| Logic R5 (`1fe4baa`) | Bounded effect ledger & `commitStatus` / `hostEffectStatus` separation | **Adopted** | `src/repl/session.ts` (`effectLedger`, cap 256), `src/repl/protocol.ts`. Tested under partial host failure in `tests/creative_console.test.ts`. |
| Logic R5 (`1fe4baa`) | Envelope text escaping (ASCII control, ANSI ESC, Unicode bidi overrides) | **Adopted** | `src/repl/presentation.ts` (`escapeUnsafeText`). |
| Logic R5 (`1fe4baa`) | 36 standalone session oracle JS fixtures | **Adapted** | Core invariants translated into `tests/creative_console.test.ts` against Simon's `SessionManager`. |
| Graphics R4 (`5570e87` / `31fbaf7`) | Bounded lookahead audio scheduler (`>= 100 ms` lookahead, half-open beat window, `queueReplacement` at bar boundary) | **Adopted** | `exhibit/lib/lookahead-scheduler.ts` (`createLookaheadScheduler`, `beatToSeconds`, `secondsToBeat`). Verified via virtual-clock tests in `tests/creative_console.test.ts`. |
| Graphics R4 (`5570e87` / `31fbaf7`) | Single authoritative `AudioContext` per session, audio muted until trusted user gesture | **Adopted** | `exhibit/console.ts` (`createAudioGate`, `AudioContext` created only on trusted click). |
| Graphics R4 (`5570e87` / `31fbaf7`) | Retained immutable scene constructors + safe DOM rendering | **Adapted** | `src/stdlib/scene.ts` (`STD_SCENE`, 15 pure functions) + `exhibit/lib/safe-dom.ts` + `exhibit/console.ts` (`toSvgElements` tag-attribute filter). |
| Music R3 (`1dacaf9` / `b686358`) | Scale-relative chord builder (`scale_chord`) & minimal-motion voice leading (`voice_lead`) without assuming 12-EDO | **Adopted** | `src/stdlib/music.ts` (`music.scale_chord`, `music.voice_lead`). |
| Music R3 (`1dacaf9` / `b686358`) | Multi-track pattern arrangement (`pattern.chord`, `pattern.track`, `pattern.arrange`) | **Adopted** | `src/stdlib/pattern.ts` (`pattern.chord`, `pattern.track`, `pattern.arrange`), registered in `src/library/registry.ts`. |
| Music R3 (`1dacaf9` / `b686358`) | Metric accents & phrase contour shaping | **Deferred** | Planned for post-`LIBRARY-002` music library expansion once native module imports land. |
| Math R5 (`546abe4` / `9d759b9`) | LM-damped inverse fitting, phase-lattice engine, pure field expression trees (R3/R4) | **Deferred** | Kept out of core runtime; `std.scene` and `presentation.ts` stay clean and non-blocking for future optional `std.field` integration. |
| Math R5 (`546abe4` / `9d759b9`) | Claim hygiene (distinguish verified behaviour from estimated/unverified claims) | **Adopted** | Applied throughout `docs/SIMON-REPL-002-RECEIPT.md` and `src/library/` provenance fields. |
