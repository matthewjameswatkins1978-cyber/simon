# SIMON-CONSOLIDATE-001 — Receipt

**Commission:** SIMON-CONSOLIDATE-001 (Semantic Integrity and Computational Resource Discipline)  
**Commissioner:** Lucy  
**Authority:** Matthew Watkins  
**Branch:** `architecture/semantic-foundations`  
**Baseline:** `evaluation/ai-pilot` @ `67bcc6a830d952f2b7c87581f3d62c6699ca0d03`  
**Stage 0 Commit:** `d7e2f58` (fail-closed legacy evaluation routes)  
**Implementation Commit (`<IMPL_SHA>`):** `9d5d2606d754a82f15e78f1b8009d3576caea8e0`  
**Runtime Dependencies:** `0` (`package.json` has no `dependencies` field)

---

## 1. Architectural Changes & Eliminated Duplications

### Stage 0 — Legacy Evaluation Route Closure (`d7e2f58`)
- Removed `node:vm` and `verifyJsInSandbox` from `benchmarks/eval_tasks.ts`. `verifyTaskForRepresentation` now fails closed with `kind: "isolation_unavailable"` for `js-untyped` and `js-validated` until a qualified external isolation backend is configured.
- Updated `benchmarks/harness.ts` (`RepresentationMetrics`, `runEvalSuite`) and `benchmarks/ai_pilot.ts` (`PilotConditionSummary`, `runAiPilot`) to separate `attemptedEvaluations` from `unavailableEvaluations`, exclude `isolation_unavailable` from `wilson95Eventual` denominators, and report `decodingConstraint: "prompt_only"` for `D_constrained_gbnf` (GBNF supplied as prompt text is not constrained decoding).
- Clarified in `benchmarks/ai_pilot.ts` that `killProcessTree` on POSIX kills only the direct PID (`process.kill(pid, "SIGKILL")`) whereas Windows uses `taskkill /T /F`, and `runBoundedChildProcess` enforces `maxOutputBytes` per stream (`stdout` and `stderr` independently) during execution.
- Preserved `PENDING_MODEL_ACCESS` with zero unauthorized/paid inference.

### Stage 1 — Shared `ResourceBudget` Mechanism (`src/core/budget.ts`)
- Introduced `ResourceBudget` with validated nonnegative safe-integer limits (`RangeError` on negative, non-integer, `NaN`, `Infinity`, or unsafe integers), explicit `charge(category, amount)` before expensive work/allocation, sticky exhaustion state, and `snapshot()`.
- Added `ProofOutcome = "PROVEN" | "REFUTED" | "UNKNOWN"` so bounded analyses never confuse exhausted analysis with mathematical proof.
- Refactored `ExhaustivenessBudget` in `src/core/exhaustiveness.ts` to delegate `stepWork` and `chargeCells` directly to a scoped `ResourceBudget("exhaustiveness", { work, cells })`.
- Exported `ResourceBudget`, `BudgetOutcome`, and `ProofOutcome` from `src/core/index.ts` and `src/runtime.ts`.

### Stage 2 — REPL Zero-History Repair (`src/repl/session.ts`)
- Fixed `r5-history-zero-budget`: `pushSnapshot` now retains `Math.max(1, limits.maxHistory)` snapshots so `maxHistory: 0` keeps the current committed revision active while retaining zero historical undo revisions (`canUndo === false`).
- `export`, `eval`, `inspect`, and `reset` remain functional at `maxHistory: 0`, dependency digests/closure remain intact, and `undo` fails cleanly with `validation_error`.

### Stage 3 — Canonical `TypeId` Representation (`src/core/types.ts`, `checker.ts`, `eval.ts`, `data.ts`)
- Added `BuiltinTypeFamily = "Option" | "Outcome"`, `TypeId = string`, optional `family?: BuiltinTypeFamily` on variant `SimonType` and `typeVariant(...)`, `variantFamilyId(t)`, `canonicalTypeId(t)`, `isOptionType(t)`, and `isOutcomeType(t)`.
- Eliminated `Option<` / `Outcome<` string-prefix special casing in `src/core/checker.ts` (`unwrap_or`, `ok_or`) and `src/core/eval.ts` (`valuesEqual`).
- Added `typeId: TypeId` to `ResolvedCtorMeta` and `typeId?: TypeId` to `VariantValue`.
- `eval.ts` attaches canonical `typeId` on all constructed variant values (including `at_opt` -> `"<builtin>:Option"`, `ok_or` -> `"<builtin>:Outcome"`), checks `val.typeId` in `matchPattern`, and compares `typeId` in `valuesEqual`.
- `src/core/data.ts` validates optional incoming `typeId` against `variantFamilyId(expected)` and stamps `typeId` on frozen variant snapshots.
- Same-named variant types in distinct modules (`mod.a:Box` vs `mod.b:Box`) have distinct `TypeId`s and are never assignable or equal.

### Stage 4 & 5 — Inferred `FunctionSummary` & Content-Addressed `semanticDigest`
- Added `CostBoundKind = "EXACT" | "CONSERVATIVE" | "UNKNOWN"`, `FunctionParamSummary`, and `FunctionSummary` to `src/core/types.ts`, `src/core/modules.ts`, `src/core/index.ts`, and `src/runtime.ts`.
- `src/core/checker.ts` computes `FunctionSummary` in acyclic topological order across checked local and imported functions (covering calls, pipelines, named-function combinators, and default-value capability restrictions):
  - `id`, `moduleId`, `name`, `exported`, `params` (`name`, `typeId`, `hasDefault`), `returnTypeId`
  - `directDependencies`, `transitiveDependencies`, `capabilities`
  - `pure` vs `constructsActions` (distinct from host effect execution)
  - `mayFail` & `failureReasons` (`division_by_zero`, `domain_arithmetic`, `index_bounds`, `parse_failure`, `outcome_return`, `dependency_failure`)
  - `costBound` (`EXACT` for closed non-list/non-purelib computation, `CONSERVATIVE` for bounded list/higher-order combinators, `UNKNOWN` for cycles or external `PureLibrary` calls)
  - `cacheEligible` (`pure && !mayFail`) and `parallelEligible` (`pure && !constructsActions`)
  - `semanticDigest`: `sha256:${sha256Hex(...)}` over canonical function meaning, parameter/return `TypeId`s, default expressions, capabilities, and direct dependency `semanticDigest`s (invariant to comments/whitespace; invalidated by semantic or upstream dependency changes).
- Surfaced `functionSummaries` on `CheckedProgram`, `LinkedModule`, and `inspect(checked, { kind: "summary" })`.

### Future Content-Addressed Execution Requirements (Documented, Not Implemented Here)
Any future incremental invalidation, semantic caching, selective test execution, automatic parallelism, or deterministic replay engine built on `FunctionSummary` and `semanticDigest` must preserve:
1. **Authority non-escalation:** Only functions with `capabilities.length === 0 && !constructsActions` may be memoized or parallelized without host action tracking; action-constructing functions must preserve deterministic action ordering and host capability manifests.
2. **Resource accounting:** Cache hits must still charge or preserve deterministic resource accounting bounds where required by host policy.
3. **Revision integrity:** Cache keys must bind `semanticDigest` + canonical `TypeId`s + dependency closure digests, never bare function names or mutable source revisions.

---

## 2. Seeded Adversarial & Property Verification (`tests/consolidate_001.test.ts`)

Added deterministic seeded suite (`mulberry32`) covering:
- `ResourceBudget` limit validation, zero-budget rejection, charge-before-work, and sticky exhaustion.
- REPL `maxHistory: 0` and `maxHistory: 1` boundary preservation of committed revisions, dependency identity, `export`, `eval`, and `undo` rejection.
- Cross-module same-named variant `TypeId` collision rejection and `data.ts` boundary `typeId` validation.
- `FunctionSummary` purity, capability propagation, failure propagation, `costBound` classification (`EXACT` / `CONSERVATIVE`), `semanticDigest` comment invariance, and upstream dependency invalidation.
- Seeded adversarial diamond module graphs (`seed = 100..109`), deduplicated capability provenance spans, `MATCH_ANALYSIS_LIMIT` budget exhaustion, and transitive default-argument capability restriction.

---

## 3. Qualification Results (Clean `<IMPL_SHA>`: `9d5d2606d754a82f15e78f1b8009d3576caea8e0`)

| Check | Result | Scope / Separation |
|---|---|---|
| `npm test` | **171/171 pass, 0 fail** | Full production TypeScript test suite |
| `node dist/src/cli.js doctor` | **`ok: true`, 12 modules, 141 symbols, 0 issues** | Production CLI health check |
| Logic R3 strict oracle (`--strict --sha 9d5d2606...`) | **83/83 fixtures, 55/55 proposal, 19/19 held-out, 0 harness errors** | Production SUT oracle |
| Logic R5 (`--sha 9d5d2606...`) | **6/6 baseline probes pass; 36/36 reference-model fixtures** | `adapterEnabled: false` (reference model; production REPL/zero-history verified via `npm test`) |
| Live AI model pilot | **`PENDING_MODEL_ACCESS`** | No paid API calls; untrusted JS/Py fail closed (`isolation_unavailable`) |

*(Note: `F:\Projects\simon-research-logic` was restored via `git checkout -- research/logic/round3/results.json` and `research/logic/round5/results.json` immediately after running the external oracles; no research worktree was modified.)*

---

## 4. Computational Economy (`npm run bench` at `9d5d2606d754a82f15e78f1b8009d3576caea8e0`)

- **Meaningful LOC:** Core `8384` | Host `874` | Experiments `2046`
- **Browser ESM Bundle Sizes:**
  - `runtime`: raw `272,797 B`, min `148,742 B`, gzip `40,918 B`, brotli `34,861 B`
  - `runtimeHost`: min `154,338 B`, gzip `42,409 B`
  - `core`: min `160,084 B`, gzip `44,803 B`
  - `treeShakenCheckPlanRun`: min `152,035 B`, gzip `41,665 B`
  - `capabilities`: min `5,176 B`, gzip `2,004 B`
  - `stdlibAll`: min `45,423 B`, gzip `11,960 B`
- **Pocket Reference Token Counts:** Full `describe()` `1411` `o200k` / `1404` `cl100k` (`4170` chars); Turtle-only `1238` `o200k` / `1231` `cl100k`.
- **Runtime Dependencies:** `0`.

---

## 5. Research Integration Register

| Research Worktree / Round | Status / Finding | Disposition in `CONSOLIDATE-001` |
|---|---|---|
| `simon-research-logic` Round 6 (`493daf1`) | Closed variants, exhaustive match, `Option`/`Outcome`, module interfaces, resource costs | **Adopted** canonical `TypeId` + family separation (`Option`/`Outcome`) and `ResourceBudget`-backed exhaustiveness limits; **Deferred** user generics (`USER_GENERICS_UNSUPPORTED`). |
| `simon-research-logic` Round 5 (`1fe4baa`) | Transactional session oracle, `r5-history-zero-budget` | **Adopted** `maxHistory: 0` active-revision retention repair in `src/repl/session.ts`. |
| `simon-research-mathematics` Round 6 (`de26fe1`) | `field-fit/1` pre-work budget gating, data-level failure values, static cost bound separation | **Adopted** charge-before-work `ResourceBudget` pattern and `mayFail` / `costBound` summary classification; **Deferred** `field-fit/1` runtime kernel addition. |
| `simon-research-graphics` Round 6 (`a7f2024`) | `simon-cartridge/0.1` content digests, fail-closed verify, zero-authority boundary | **Adopted** content-addressed `semanticDigest` discipline and fail-closed boundary checks (`data.ts` `typeId`); **Deferred** full `CARTRIDGE-001` container format. |
| `simon-research-music` Round 5 (`a6d7bbe`) | Native musical vocabulary pack, 0-action pure helpers, `SessionManager` dogfood | **Adopted** distinction between pure computation (`pure: true`) and capability-action construction (`constructsActions`) in `FunctionSummary`. |

---

## 6. Known Limitations & Recommendations for `CONSOLIDATE-002` / `TEST-001`

1. **Per-stream output limits & POSIX PID termination:** `runBoundedChildProcess` in `benchmarks/ai_pilot.ts` enforces `maxOutputBytes` per stream and kills direct PID on POSIX; full process-group/cgroup isolation awaits an external qualified `IsolationBackend`.
2. **Scoped `ResourceBudget` coverage:** `ResourceBudget` is now active in `exhaustiveness.ts`; migrating lexer/parser/eval/module-graph counters onto scoped `ResourceBudget` instances can proceed incrementally in `CONSOLIDATE-002` without breaking existing `Limits` contracts.
3. **Readiness for `TEST-001`:** `FunctionSummary` (`pure`, `mayFail`, `semanticDigest`, `canonicalTypeId`) and seeded adversarial generators provide the foundation needed for native contract-derived boundary tests, seeded property tests, and selective test invalidation in `TEST-001`.
