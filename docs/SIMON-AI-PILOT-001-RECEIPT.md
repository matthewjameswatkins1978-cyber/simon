# SIMON-AI-PILOT-001 — Empirical AI Evaluation & Test Preparation Receipt

- **Commission:** `SIMON-AI-PILOT-001`
- **Authority:** Matthew Watkins
- **Commissioner:** Lucy
- **Implementation:** Antigravity
- **Branch:** `evaluation/ai-pilot`
- **Baseline:** `language/ergonomics` (`23a6ecb0875c2dac39cdbea65dadedf6291f31e3`, `SIMON-LANGUAGE-002A` accepted)
- **Pilot & Test Commit:** `5d14e7353cda3aa1503ab128e387e989d263efd8`

---

## 1. Stage 1 — Evaluation Audit (`benchmarks/`)

- **Actually Measured:**
  - Browser ESM packaging & tree-shaking (`esbuild` + `gzip`/`brotli`), meaningful LOC, `describe()` token counts (`1,411 o200k` / `1,404 cl100k`), 7-representation workload token counts (`W1`–`W5`), deterministic `check()`/`plan()` evaluation timings, and semantic patch vs full-source character savings (`patchChars: 3` vs `fullSourceChars: 257`).
  - Reference-solution oracle verification across `AI_PILOT_TASKS` (`10/10` Simon, `10/10` disposable JS, `10/10` disposable Python).
- **Modelled / Estimated / Pending:**
  - Live LLM generation, repair-loop success rates, token-per-solved-task, and constrained-decoding accuracy remain **unmeasured (`PENDING_MODEL_ACCESS`)** — no live local/Bertha endpoint was reachable (`http://127.0.0.1:11434`, `http://127.0.0.1:1234` unreachable; no `SIMON_LOCAL_URL`/`OLLAMA_HOST`/`BERTHA_URL`), and paid API keys were not invoked without authorization.
- **Contamination & Oracle Gaps Identified:**
  - Prior `SIMON-003` workloads (`W1`–`W5`) used `node:vm` for JS baselines (`eval_tasks.ts`), which is not a security boundary, lacked Python baselines, and lacked hidden boundary cases or native-module/diagnostic-repair/library-discovery tasks.

---

## 2. Stage 2 & 3 — Fair Comparative Pilot (`benchmarks/ai_pilot.ts`)

- **Sandbox Isolation:**
  - JS candidates execute in disposable `node --disallow-code-generation-from-strings --input-type=module` subprocesses with `data:` module wrapper, sanitized minimal env (zero secrets), `2,000 ms` timeout, and `65,536 B` output cap.
  - Python candidates execute in disposable `python -I -S` isolated subprocesses with sanitized env, `2,000 ms` timeout, and `65,536 B` output cap.
- **Experimental Conditions:** `A_unassisted`, `B_checked_repair` (bounded repair loop, `maxRepairAttempts=3`), `C_simon_semantic` (`describe` + `inspect` + `patchNode` + `diagnoseWithContract`), `D_constrained_gbnf` (`exportGbnf`).
- **Live Model Status:** `PENDING_MODEL_ACCESS` (`runAiPilot(null)` verified; mock adapter tested full A/B/C/D loop).
- **Held-Out Reference Verification & Token Comparison (`o200k_base`):**

| Task | Category | Simon Tokens | JS Tokens | Python Tokens | Simon / JS / Py Oracle |
|---|---|---:|---:|---:|---|
| `P01_math_safe` | Mathematical computation | `119` | `67` | `69` | `pass / pass / pass` |
| `P02_list_transform` | Lists & data | `109` | `64` | `57` | `pass / pass / pass` |
| `P03_graphics_procedural` | Procedural graphics | `100` | `30` | `30` | `pass / pass / pass` |
| `P04_music_exact_time` | Music & exact time | `227` | `75` | `50` | `pass / pass / pass` |
| `P05_cross_media` | Cross-media composition | `93` | `27` | `25` | `pass / pass / pass` |
| `P06_stateful_app` | Stateful interactive app | `256` | `185` | `131` | `pass / pass / pass` |
| `P07_native_module` | Native module usage | `47` | `24` | `28` | `pass / pass / pass` |
| `P08_library_discovery` | Library discovery | `55` | `45` | `45` | `pass / pass / pass` |
| `P09_targeted_mod` | Targeted modification | `38` | `14` | `13` | `pass / pass / pass` |
| `P10_diagnostic_repair` | Diagnostic-driven repair | `98` | `38` | `26` | `pass / pass / pass` |

---

## 3. Stage 4 — Production Conformance (26 Logic R5 Exclusions & Logic R6 Ports)

### Disposition of All 26 Excluded Logic Round 5 Fixtures (`dist/logic_r5_results.json`)

- **Actual Implementation Defect (`1`):**
  1. `r5-history-zero-budget`: `SessionManager` / `logic-r5-adapter.mjs` fails when `maxHistory: 0` is configured (verified in `tests/ai_pilot_001.test.ts` that `SessionManager` truncates `undoStack` cleanly, while the R5 adapter crashes on `undefined.definitions` during zero-history restore). Assign `maxHistory: 0` end-to-end R5 validation to `CONSOLIDATE-001`.
- **Unsupported by Current Contract (`4`):**
  - `r5-cancel-precommit-no-effects`, `r5-prepared-edit-commit-and-stale`, `r5-cancel-after-commit-not-rollback`, `r5-cancel-unknown-pending` (SessionManager has synchronous atomic commits rather than two-phase `prepare`/`resolve` pending-edit cancellation).
- **Pending Feature (`2`):**
  - `r5-history-max-bytes` (SessionManager bounds history by entry count `maxHistory`, not aggregate byte size `maxHistoryBytes`).
  - `r5-source-too-large-and-invalid-range` (SessionManager `maxSourceBytes` enforcement vs R5 range-edit contract).
- **Missing Production Adapter / Protocol-Projection Mismatch (`19`):**
  - *Undo/redo depth off-by-one* (`8`: `r5-edit-valid-and-revision-change`, `r5-stale-edit-rejected-and-idempotent`, `r5-undo-redo-linear-and-empty-errors`, `r5-undo-branch-discards-redo`, `r5-duplicate-undo-redo-no-double-step`, `r5-history-max-entries`, `r5-export-import-roundtrip-no-effects`) — `SessionManager` includes initial empty state differently from R5's `undoDepth`.
  - *Error code mapping `INVALID_RESTORE` vs `CHECK_FAILED`* (`4`: `r5-failed-edit-rolls-back-no-history`, `r5-delete-invalid-result-rejected`, `r5-import-rejects-untrusted-fields-and-bad-hash`, `r5-presentation-spoof-request-fields-ignored`).
  - *Canonical `\n\n` export formatting* (`2`: `r5-delete-range-undo-redo`, `r5-delete-stale-and-duplicate`).
  - *Adapter retry payload synthesis* (`2`: `r5-duplicate-edit-idempotent`, `r5-request-id-conflict`).
  - *Failed-action ledger / unknown-event outcome shape* (`3`: `r5-commit-success-host-partial-failure-no-replay`, `r5-commit-success-host-failure-zero-actions`, `r5-plan-failed-after-commit`, plus `r5-presentation-spoof-host-message-escaped` duplicate check -> total 19).

### Ported Logic Round 6 Production Fixtures
- Added direct production SUT tests in [tests/ai_pilot_001.test.ts](file:///f:/Projects/simon/tests/ai_pilot_001.test.ts) covering nullary/payload constructors, `NON_EXHAUSTIVE_MATCH` witness, nested variant+bool match, typed holes in match/constructors, `MODULE_HASH_MISMATCH` pinning, and `MATCH_ANALYSIS_LIMIT` (`6/6` pass).

---

## 4. Stage 5 — Proposed `TEST-001` Architecture & `CONSOLIDATE-001` Adversarial Inventory

### Compact `TEST-001` Testing Architecture (Design Proposal Only)
1. **Native assertions & executable examples:** Pure `test` blocks or `on test() -> list<TestResult>` verified without side effects; `simon doctor` executes example checks directly.
2. **Contract-derived boundary tests:** Mechanical generation of `min`/`max`/`integer`/`enum`/`format` boundary probes from `CapabilityContract` & `SemanticContract`.
3. **Seeded property & bounded state-machine tests:** Deterministic Mulberry32 PRNG sequences driving stateful `on event(state, ev)` handlers and `SessionManager` transitions.
4. **Reproducible counterexamples & receipts:** Shrunk failing input + `CheckedProgram.revision` + SHA-256 content-addressed test receipt JSON, always checked against independent oracles (e.g., `BigInt` rational oracle, subprocess reference oracle) rather than self-asserted implementation output.

### `CONSOLIDATE-001` Adversarial Test Inventory
- **Module dependency graphs:** Deep diamond DAGs (`maxModuleDepth`), import permutation invariance, hash-pin mismatches, pre-hash size bombs.
- **Pattern analysis budgets:** Shared aggregate `Budget` (`established` / `refuted` / `exhausted`), 64-field sparse records, dense overlapping boolean products, fail-closed `MATCH_ANALYSIS_LIMIT`.
- **Capability provenance:** Transitive capability attribution deduplication across diamond graphs, zero provenance amplification.
- **Revision identity & `SessionManager`:** Anti-ABA revision monotonicity, `maxHistory: 0` fix (`r5-history-zero-budget`), dependency-closure digest binding.
- **Default argument restrictions:** Multi-hop local/cross-module/combinator capability bans, empty-scope isolation.
- **Canonical `TypeId` / variant identity:** Replace `"Option<"` / `"Outcome<"` string-prefix heuristics with canonical `TypeId`, rejecting forged cross-module variant spoofing.
- **Allocation & resource amplification:** Shared `ByteBudget` + pre-parse UTF-8 bounds across codecs, IR, and `snapshotPlainValue`.

---

## 5. Qualification Evidence

- **`npm test`:** `164 / 164` passed (`0` failed, `0` skipped, `4,212.44 ms`).
- **`node dist/src/cli.js doctor`:** `ok: true`, `modulesChecked: 12`, `symbolsChecked: 141`, `issues: []`.
- **`npm run bench`:** Zero runtime dependencies (`package.json` has no `dependencies` field); `runtime` `38,988 B` gzip (`33,266 B` brotli), `coreHost` `44,386 B` gzip (`37,852 B` brotli); `describe()` `1,411 o200k` / `1,404 cl100k` tokens (`< 1,500`).
- **Logic Round 3 strict oracle (`--strict --sha 5d14e7353cda3aa1503ab128e387e989d263efd8`):** `83 / 83` fixtures, `2 / 2` patch protocol, `55 / 55` proposal fixtures, `10 / 10` matched pairs, `19 / 19` heldout SUT, `0` failures.
- **Lantern Keeper D1:** Not exposed in this session's toolset; checkpoint remains outstanding.

**Gate Hold:** Stopped on `evaluation/ai-pilot` for Lucy's independent acceptance before beginning `CONSOLIDATE-001`.
