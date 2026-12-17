# SIMON-REPL-ARCHITECTURE
## Transactional Interactive Session Engine & Presentation Foundations

**Commission:** `SIMON-REPL-001`  
**Branch:** `repl/transactional-sessions` (branched from `3fd3898324d23f05c79106953fde2199e2672be6`)  
**Guiding Principle:** *Immediate creation. Progressive complexity. Small computational kernel. Rich creative vocabulary. Self-describing semantic interface.*

---

## 1. Source Audit & Reuse Register

| Existing Mechanism | Disposition | Adaptation | Reason |
|---|---|---|---|
| `src/core/checker.ts` (`check`, `checkAst`) | **Reuse directly** | None | Single source of truth for static typing, bounds, and diagnostics. |
| `src/core/eval.ts` (`plan`) | **Reuse directly** | None | Bounded, deterministic pure evaluation and action planning. |
| `src/core/inspect.ts` (`inspect`, `patchNode`) | **Reuse directly** | None | Summary/capabilities/holes inspection and revision-bound patching. |
| `src/core/hash.ts` (`sha256Hex`) | **Reuse directly** | None | Content-addressed session revision digests. |
| `src/host/runner.ts` (`run`, `HostGrants`) | **Reuse directly** | None | Authoritative capability/effect grant enforcement on `plan(execute: true)`. |
| `src/library/` (`createLibraryIndex`, `format*Compact`) | **Adapt** | Added compact text formatters, `ContractProvenance`, and `revision` on `diagnoseWithContract` | Reduces discovery tokens by 60–75% using the exact same authoritative metadata. |
| `exhibit/lib/bounded-runner.ts` (`createBoundedRunner`) | **Reuse directly** | None | Provides single-in-flight worker execution, timeout/cancel `terminate()`, and bounded plain-data validation for the browser REPL. |
| `src/cli.ts` | **Adapt** | Added `simon repl` subcommand | Preserves existing `check`/`format`/`inspect`/`plan`/`patch` CLI commands. |

---

## 2. Transactional Session Architecture (`src/repl/`)

```text
Human (Terminal CLI / Browser UI)   |   External AI (Programmatic API)
                 \                  |                  /
                  +-------- Structured Protocol -------+
                             (src/repl/protocol.ts)
                                    |
                    Transactional Session Engine
                            (src/repl/session.ts)
                   /                |                \
     Presentation Contracts   Semantic Discovery   Simon Kernel
     (src/repl/presentation)    (src/library/)    (check / plan / run)
```

### 2.1 Ordinary Simon Lowering & Transactional Guarantees
- **No second interpreter / no hidden mutable globals:** Session cells (`let`, `fn`, `type`, `on`) lower directly to ordinary Simon declarations (`buildExportSource` / `inferExprTypeAndCheck`) and execute via `check()` + `plan()`.
- **Transactional commits:** Every mutating operation (`define`, `replace`, `delete`) validates bounds and typechecks the candidate module before pushing a `RevisionSnapshot` (`sha256:` over exported source). Any failure preserves the previous valid revision unchanged.
- **Undo / Redo:** Restores source snapshots without replaying historical host effects. Divergent edits truncate the redo tail.
- **Effects & Authority:** Pure `eval` never executes host side effects. Explicit `plan(..., { execute: true })` runs actions through `run(planned, manifest, grants, executors)` and reports `effectOutcome` separately from source revision commits.
- **Resource Discipline (`DEFAULT_SESSION_LIMITS`):** `maxSessions=16`, `maxSourceBytes=65536`, `maxDefinitions=128`, `maxHistory=64`, `maxRetainedResultBytes=65536`, `maxDiagnostics=32`, `maxExportBytes=65536`.

---

## 3. Presentation Contract Foundation (`src/repl/presentation.ts`)

- Registered `PresentationRole`s: `scalar`, `record`, `table`, `sequence`, `scene`, `geometry`, `musical_pattern`, `timeline`, `animation`, `mathematical_field`, `simulation_trace`.
- **Anti-accidental-rendering guard:** Rich roles (`scene`, `musical_pattern`, `mathematical_field`) require explicit tag fields (`kind: "scene" | "musical_pattern" | "field"`) plus schema validation and capability checks (`gfx.segment`, `music.tone`). An ordinary untagged record like `{ background: "#111318", elements: [] }` resolves to `record` and never triggers graphical or audio rendering.
- **Headless fallback:** Every presentation contract provides `textFallback(value)` so terminal and headless AI clients always receive a structured summary.

---

## 4. Evaluation Strategy Assessment

Measured whole-program re-evaluation latency (`src/repl/session.ts`):
- Small expression eval: **0.693 ms**
- Multi-library `std.pattern` eval: **0.833 ms**
- Definition replace: **0.270 ms**
- Invalid edit rejection: **0.324 ms**

Whole-program re-evaluation is sub-millisecond across all tested interactive workloads; a reactive dependency graph is **not** warranted and remains deferred.

---

## 5. Research Integration Readiness (`SIMON-REPL-002` & Beyond)

Reviewed latest parked research across all four lanes (all worktrees preserved untouched):

| Lane | Commit | Key Mechanisms | Readiness & Disposition for `SIMON-REPL-002` |
|---|---|---|---|
| **Logic (R4)** | `febf1de` | Checked structural recursion & totality vs folds/scans | **Deferred / Not adopted in core:** Keep bounded folds/scans in production language; session engine requires no recursion. |
| **Graphics (R4)** | `5570e87` (tested `31fbaf7`) | Exact tempo maps, bounded lookahead AV scheduler, audio-master sync, deterministic cancellation | **Ready to adapt in `SIMON-REPL-002`:** `SessionManager` already separates `plan()` from `run()` and supports `interrupt` + `SharedClock` + `AudioGate` in `exhibit/lib/`. |
| **Music (R3)** | `1dacaf9` (tested `b686358`) | Scale-aware metric accents, phrase contours, explicit tuning, harmonic progressions, voice leading | **Ready as `std.music`/`std.pattern` extensions:** Fits `musical_pattern` presentation contract with explicit `tuning` field. |
| **Mathematics (R3 & R4)** | `a9590a4`, `91e329a` (tested `b3614d3`) | Bounded field expression trees, forward AD, inverse design, DEC/Haar wavelets, coupled oscillators | **Ready via `mathematical_field` contract:** Tagged `{ kind: "field", sort, dim, root }` fits `PresentationRegistry` cleanly without core syntax changes. |
