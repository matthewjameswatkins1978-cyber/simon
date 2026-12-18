# SIMON-COMPUTE-001 — Implementation Receipt

- **Commission:** `SIMON-COMPUTE-001` (Intelligent Computation and Contextual Economy)
- **Branch:** `architecture/intelligent-compute`
- **Accepted Baseline (`language/expressive-economy`):** `b53dad8470c1a1188d468fdd3d92930a554c1c8b`
- **Clean Implementation SHA:** `c60ac5686840230b32705e841a17ad71674e4558`
- **Runtime Dependencies:** `0` (`package.json` has no `dependencies` field)
- **Live Model Accuracy:** `NOT_MEASURED` (`PENDING_MODEL_ACCESS` — no authorized local/paid model endpoint invoked)

---

## 1. Summary of Implemented Architecture

### 1.1 Contextual AI Discovery (`describeSlice()`)
- Added [`src/library/slice.ts`](../src/library/slice.ts), exported via [`src/library/index.ts`](../src/library/index.ts) and [`src/index.ts`](../src/index.ts), reusing `describeCore()`, `LibraryIndex` (`discoverContext`, `describeSymbol`, `availabilityOf`, `diagnoseWithContract`), `inspect()`, and `analyzeProgramSummaries()`.
- Computes deterministic transitive declaration closures over functions, handlers, imported module functions, referenced variant/alias types, and host capabilities using AST traversal and `FunctionSummary.directDependencies`.
- Exposes permission-aware capability states (`permitted`, `restricted`, `available`, `unavailable`), typed holes, diagnostic guidance, revision-aware `repairContext` for `patchNode()`, and explicit `maxDeclarations` / `maxBytes` / `maxDepth` truncation flags.

### 1.2 Opt-In Content-Addressed Value Reuse (`src/compute/memo.ts` & `src/core/`)
- Added `valueReuseEligible` to `FunctionSummary` ([`src/core/types.ts`](../src/core/types.ts), [`src/core/summary.ts`](../src/core/summary.ts)) without weakening `cacheEligible` (`PROVEN_TOTAL`) or `MAY_FAIL` / `mayFail` numerical overflow semantics.
- Added `PlanOptions` (`signal?: AbortSignal`, `computeHook?: PlanComputeHook`) and `PlanCallHeadroom` to `plan()` in [`src/core/eval.ts`](../src/core/eval.ts). Default `plan()` remains unchanged and does **not** activate memoization.
- Implemented [`src/compute/memo.ts`](../src/compute/memo.ts) (`ComputeMemoCache`, `createComputeMemoCache`, `planWithMemo`, `serializeCanonicalValueBounded`), exported via `"./compute"` in [`package.json`](../package.json).
- Keys bind `SIMON_COMPUTE_SEMANTIC_VERSION`, `summary.semanticDigest`, qualified function identity, value-size guard tuple (`maxListLength`, `maxRecordFields`, `maxStringLength`, `maxNesting`), and bounded canonical argument serialization (`sha256Hex`).
- Resource guard equivalence: `eval.ts` and `ComputeMemoCache` check `fuelRemaining`, `allocationsRemaining`, `callDepthRemaining`, and `AbortSignal` before accepting a hit; any guard mismatch declines reuse and falls back to normal uncached evaluation so `FUEL_EXHAUSTED`, `ALLOCATION_LIMIT`, `CALL_DEPTH_EXCEEDED`, `CANCELLED`, and size-limit errors match serial `plan()`.
- Semantic failures (`DIVISION_BY_ZERO`, `NON_FINITE_NUMBER`, etc.) and action-constructing functions are never cached.
- Bounded by `maxEntries` (LRU eviction), `maxRetainedBytes`, `maxKeyBytes`, `maxEntryBytes`, and `maxValueNodes`.

### 1.3 Concurrency Foundation Contract (`src/compute/schedule.ts`)
- Implemented [`src/compute/schedule.ts`](../src/compute/schedule.ts) (`planDeterministicWaves`, `mergeWaveResults`, `simulateShuffledWaveSchedule`) defining deterministic topological wave planning, sequential splitting of non-`parallelEligible` tasks, canonical `id`-ordered result merging, and first-error-wins canonical precedence.
- No production worker scheduling or background concurrency is enabled.

### 1.4 Embedded & Profile Isolation
- `src/embedded.ts` and `src/runtime.ts` do not import `src/compute/` or `src/library/slice.ts`.
- All new modules (`src/compute/*.ts`, `src/library/slice.ts`) contain zero `node:*` imports, `eval`, or `Function`.

---

## 2. Verification Results (Run Against `c60ac5686840230b32705e841a17ad71674e4558`)

### 2.1 Automated Production Tests (`npm test`)
- **Result:** **220 / 220 passed**, `0` failed, `0` skipped (`npm run build && node --test dist/tests/*.test.js`).
- Includes all 210 baseline tests plus 10 new tests in [`tests/compute_001.test.ts`](../tests/compute_001.test.ts) covering:
  - `describeSlice()` transitive closure, capability authority, holes, truncation, and all 12 Logic R7 declaration-closure oracles.
  - `valueReuseEligible` vs `cacheEligible` (`MAY_FAIL` preservation).
  - Seeded serial-equivalence (results, actions, `fuelUsed`, `allocationsUsed`, `maxCallDepthReached`).
  - ABA edit reverts, semantic failure non-caching, action exclusion, native module update invalidation.
  - Every resource guard (`maxFuel`, `maxAllocations`, `maxCallDepth`, `maxListLength`, `AbortSignal`).
  - LRU `maxEntries` / `maxRetainedBytes` eviction, oversized key/value rejection, and forged `CheckedProgram` rejection.
  - `planDeterministicWaves` validation and 50-seed `simulateShuffledWaveSchedule` canonical result & error-precedence determinism.
  - Embedded/runtime isolation, zero `node:*`/`eval`/`Function`, zero runtime dependencies.

### 2.2 CLI Checks
- `node dist/src/cli.js doctor`: `ok: true`, `modulesChecked: 12`, `symbolsChecked: 145`, `issues: []`.
- `node dist/src/cli.js test examples/tests/creative_suite.json --seed 42`: `5/5 passed` (`gfx_turtle_box`, `music_exact_rhythm`, `math_domain_refusal`, `prop_abs_nonneg`, `game_counter_sm`).

### 2.3 Independent Logic Conformance (Run on `c60ac5686840230b32705e841a17ad71674e4558`)
- **Logic Round 3 (`--strict`):**
  - `fixturesPassed`: **83 / 83** (`fixturesFailed: 0`, `fixturesNotImplemented: 0`)
  - `patchProtocolPassed`: **2 / 2**
  - `proposalActualPassed`: **55 / 55** (`proposalMatchedPairsActualEqual: 10 / 10`)
  - `heldoutSutPassed`: **19 / 19** (`heldoutSutFailed: 0`)
  - `harnessErrors`: `0`
  - `modelAccuracy`: `NOT_MEASURED`
- **Logic Round 5:**
  - Reference model: `fixturesPassed: 36 / 36`, `baselineChecksPassed: 6 / 6`, `harnessErrors: 0`.
  - Production adapter: `adapterEnabled: false` (26 R5 fixtures remain excluded from the R5 runner adapter; 10 R5 fixtures are directly verified in `tests/test_001.test.ts` and `tests/consolidate_001.test.ts`).
- `F:\Projects\simon-research-logic` restored clean via `git checkout -- .`; all 4 research worktrees remain untouched.

---

## 3. Bundle Sizes & Footprint (`npm run bench`)

| Artifact / Profile | Raw (B) | Min (B) | Gzip (B) | Brotli (B) |
| --- | ---: | ---: | ---: | ---: |
| `embedded` | 296,235 | 162,190 | 44,159 | 37,635 |
| `runtime` | 321,732 | 176,477 | 47,652 | 40,614 |
| `runtimeHost` | 331,401 | 182,074 | 49,209 | 41,931 |
| `summaryTooling` | 57,381 | 35,549 | 10,137 | 8,811 |
| `computeTooling` (`src/compute/index.ts`) | 98,950 | 55,082 | 16,539 | 14,526 |
| `testingTooling` | 410,682 | 232,625 | 61,060 | 51,979 |
| `core` | 346,582 | 193,636 | 52,951 | 44,999 |
| `coreHost` | 356,251 | 199,233 | 54,445 | 46,247 |
| `batteriesIncluded` (`src/index.ts`) | 503,625 | 283,801 | 78,212 | 65,682 |
| `treeShakenCheckPlanRun` | — | 179,658 | 48,403 | 41,195 |

- Core meaningful LOC: `9,775` | Host: `874` | Experiments: `2,055`.
- Packaging ceilings preserved (`runtime < 48,000 B` gzip, `coreHost < 55,000 B` gzip).

---

## 4. Contextual Discovery Token Economy (12 Logic R7 Tasks)

Measured with `gpt-tokenizer` (`o200k_base`) against `describe({ manifest: REFERENCE_MANIFEST })` (`4,251 chars`, `1,447 o200k tokens`):

- **Mean `describeSlice()` declaration slice (`includeCoreReference: false`):** `128.75 o200k tokens` (range: `101–187 tokens`, `272–452 chars`)
- **Mean token reduction vs full reference:** **91.10%**
- Live model task accuracy under sliced vs full context remains **`NOT_MEASURED`** (`PENDING_MODEL_ACCESS`).

---

## 5. Memoization Crossover Measurements

Measured on `c60ac5686840230b32705e841a17ad71674e4558` (Node v24.19.0):

| Workload | Serial (ms) | `always` (ms) | `auto` (ms) | `auto` Stats |
| --- | ---: | ---: | ---: | --- |
| Small cheap (`inc(x) = x + 1`, 200×3 calls) | 10.278 | **13.887** (loses) | 8.921 | 0 stores, 600 `skippedPolicy`, 0 B |
| Expensive pure (`heavy(200)` `fold(range(0,200))`, 50×2 calls) | 38.369 | 6.046 | **4.075** | 99 hits, 1 store, 200 `skippedPolicy`, 133 B |
| Creative (`phrase_sum(80)` `map`+`fold`, 100×2 calls) | 52.098 | 10.623 | **6.961** | 199 hits, 2 stores, 160 `skippedPolicy`, 266 B |
| Cold → Warm → v2 → ABA revert (`heavy(200)`) | — | — | 3.288 → 0.058 → 0.068 | Reuses v1 entry on ABA revert (266 B) |

**Where optimisation loses:**
- For trivial functions (`inc(x) = x + 1`, fuel < `autoMinFuel = 16`), `"always"` caching is **~35% slower** than serial (`13.887 ms` vs `10.278 ms`) because canonical value serialization + SHA-256 lookup costs `8.031 ms` across 599 hits.
- `"auto"` policy (`autoMinFuel = 16`) avoids storing fixed-cost trivial functions (`EXACT` cost bound), preserving fast serial execution on cheap helpers while capturing ~7.5×–9.4× speedups on heavier pure `fold`/`map` workloads with minimal retained memory (`133–266 B` vs `21–27 KB` under `"always"`).

---

## 6. Known Limitations & Next Action

1. **Live LLM accuracy (`NOT_MEASURED`):** No live model calls were run (`PENDING_MODEL_ACCESS`). Token savings from `describeSlice()` are measured on deterministic outputs, not live generation pass rates.
2. **Production worker scheduling deferred:** `src/compute/schedule.ts` provides the deterministic wave-scheduling contract and shuffled simulator only; actual multi-worker execution is deferred to a future commission.
3. **Recommended Next Action:** Stop for Lucy's independent acceptance of `SIMON-COMPUTE-001` on `architecture/intelligent-compute`. Do not merge to `main` or begin `CREATIVE-001` before acceptance.
