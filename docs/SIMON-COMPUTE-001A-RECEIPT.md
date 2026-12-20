# SIMON-COMPUTE-001A — Implementation Receipt

- **Commission:** `SIMON-COMPUTE-001A` (Computational Equivalence and Contextual Completeness)
- **Branch:** `architecture/intelligent-compute`
- **Review Baseline:** `f0f231f2cdc902f1f93160036e5041f78cf545ea` (`docs/SIMON-COMPUTE-001-INDEPENDENT-REVIEW.md`)
- **Clean Implementation SHA:** `0b54d34440986e5b8ebe93f191535719e6cf1758`
- **Runtime Dependencies:** `0` (`package.json` has no `dependencies` field)
- **Live Model Accuracy:** `NOT_MEASURED` (`PENDING_MODEL_ACCESS`)

---

## 1. Independent Review Findings Closed

### 1.1 F01 — Memoisation Resource Equivalence
- **Reproduction:**
  ```simon
  fn make(n: num) -> list<num> = range(0,n)
  on run(n: num) -> list<action> = [turtle.forward(if make(n) == make(n) {1} else {0})]
  ```
  Previously, `make` had `valueReuseEligible: true` and returned a shared frozen list on cache hits, causing `valuesEqual` pointer-identity shortcut (`a === b`) to drop warm fuel from `48` to `38` and succeed at `maxFuel = 47` where serial execution failed with `FUEL_EXHAUSTED`.
- **Repair ([`src/core/summary.ts`](../src/core/summary.ts), [`src/compute/memo.ts`](../src/compute/memo.ts)):**
  - Restricted `FunctionSummary.valueReuseEligible` strictly to functions whose parameters and return type are scalar primitives (`num | bool | text | unit`), while preserving `cacheEligible` (`PROVEN_TOTAL`) and `MAY_FAIL` / `mayFail` unchanged.
  - Added runtime scalar checks (`isScalarSimonValue`) on both arguments (`beforeCall`) and results (`afterCall`) in `ComputeMemoCache`, incrementing `skippedIneligible` on any compound value.
  - Added `areLimitsValid(limits)` validation and included `maxActionPayloadBytes` and `maxStateBytes` in the cache key guard tuple alongside `maxListLength`, `maxRecordFields`, `maxStringLength`, `maxNesting`.
  - Added `estimatedPayloadBytes` (explicitly documented as UTF-8 encoded key+value payload bytes + fixed entry metadata, not V8 JS heap footprint).
- **Verified Outcome:** For Lucy's counterexample (`payload: 10`), `make` has `valueReuseEligible: false`; serial fuel = `48`, cold cached fuel = `48`, warm cached fuel = `48`, and at `maxFuel = 47` both serial and warm cached fail with `FUEL_EXHAUSTED`.

### 1.2 F02 — Contextual Declaration Completeness
- **Reproduction:** Imported functions via module aliases (`import opt.helper as h` -> `h.keep_pos(x)`), `RecordUpdateExpr` base references, depth-limited traversals (`maxDepth = 0`), and unknown targets (`nonexistent_fn`) previously omitted dependencies silently without truncation/incomplete status, and `repairContext.patchContract` omitted the required `revision` argument.
- **Repair ([`src/library/slice.ts`](../src/library/slice.ts), [`src/library/index.ts`](../src/library/index.ts), [`src/index.ts`](../src/index.ts)):**
  - Added authoritative module-scoped resolution (`resolveBindingInModule`) consulting `linkedModules.get(currentModId)?.fnBindings`, local functions, and module functions before falling back to builtins/pure libraries.
  - Updated `collectExprRefs` to resolve `CapCallExpr`, `CallExpr`, `FieldAccess` (named module callbacks), `Ident` (named callbacks), and `RecordUpdateExpr.base` + `fields`, plus `TypeExpr` references on signatures and declarations.
  - Added explicit `completeness: "complete" | "truncated" | "incomplete"`, `unresolvedTargets: readonly string[]`, `truncated.depthTruncated: boolean`, and counted depth-skipped unvisited dependencies into `truncated.omittedDeclarations`.
  - Added `callableContracts: readonly SliceCallableContract[]` and `budget: SliceBudgetInfo` (`maxBytes`, `compactTextBytes`, `coreReferenceBytes`, `totalPromptBytes`).
  - Corrected `repairContext.patchContract` to `"patchNode(checked, revision, nodeId, replacementSource) requires exact checked.revision"`.

---

## 2. Verification Results (Run Against `0b54d34440986e5b8ebe93f191535719e6cf1758`)

### 2.1 Automated Tests (`npm test`)
- **Result:** **223 / 223 passed**, `0` failed, `0` skipped.
- [`tests/compute_001.test.ts`](../tests/compute_001.test.ts) includes:
  - F01 counterexample (`48/48/48` fuel and `maxFuel=47` `FUEL_EXHAUSTED`).
  - F01 negative controls: compound argument aliasing, record return/order, nested scalar-over-compound (`check_eq`), `PureLibrary` version invalidation, and all 5 resource guards (`maxFuel`, `maxAllocations`, `maxCallDepth`, `maxListLength`, `AbortSignal`).
  - F02 regressions: alias imports (`opt.helper as h`), selective imports (`opt.rec { update_base }`), named module callbacks (`map(xs, h.keep_pos)`), `RecordUpdateExpr` base dependencies, `maxDepth: 0` `depthTruncated`, unknown target `unresolvedTargets` + `completeness: "incomplete"`, and 4-arg `patchNode` signature.
  - Strengthened all 12 Logic R7 declaration-closure oracles to verify full required transitive declarations and callable contracts.

### 2.2 CLI & Conformance
- `node dist/src/cli.js doctor`: `ok: true`, `modulesChecked: 12`, `symbolsChecked: 145`, `issues: []`.
- `node dist/src/cli.js test examples/tests/creative_suite.json --seed 42`: **5 / 5 passed** (`33 ms`).
- **Logic R3 (`--strict`):** `83/83` fixtures passed, `55/55` proposal actual passed (`10/10` matched pairs), `19/19` held-out SUT passed, `0` harness errors.
- **Logic R5:** `36/36` reference-model fixtures passed, `6/6` baseline checks passed, `adapterEnabled: false` (26 R5 fixtures remain excluded from the R5 runner adapter; 10 covered in production tests). `F:\Projects\simon-research-logic` restored clean via `git checkout -- .`.

---

## 3. Bundle Sizes (`npm run bench`)

| Profile | Raw (B) | Min (B) | Gzip (B) | Brotli (B) |
| --- | ---: | ---: | ---: | ---: |
| `embedded` | 296,235 | 162,190 | 44,159 | 37,635 |
| `runtime` | 321,997 | 176,701 | 47,700 | 40,721 |
| `runtimeHost` | 331,666 | 182,298 | 49,254 | 42,018 |
| `summaryTooling` | 57,646 | 35,768 | 10,184 | 8,852 |
| `computeTooling` | 100,315 | 56,002 | 16,715 | 14,671 |
| `testingTooling` | 410,947 | 232,849 | 61,119 | 51,986 |
| `core` | 346,847 | 193,860 | 52,987 | 45,003 |
| `coreHost` | 356,516 | 199,457 | 54,479 | 46,310 |
| `batteriesIncluded` | 511,053 | 287,032 | 78,989 | 66,381 |
| `treeShakenCheckPlanRun` | — | 179,882 | 48,454 | 41,254 |

- Core meaningful LOC: `9,784` | Host: `874` | Experiments: `2,055`.

---

## 4. Token & Crossover Measurements (Post-Repair)

### 4.1 Contextual Slice Token Economy (12 Logic R7 Tasks, `o200k_base`)
- Full `describe()` reference: `4,251 chars` (`1,447 tokens`).
- Declaration + callable-contract slice (`includeCoreReference: false`): mean **`176.92 tokens`** (`118–280 tokens`, **87.77% reduction** vs full `describe()`).
- **Equivalent self-contained prompt** (`describeCore()` + `compactText`) vs (`describe()` + full program source): mean **`432.92 tokens`** vs **`1,501.50 tokens`** (**71.17% reduction**).

### 4.2 Scalar Memoisation Crossover (Node v24.19.0)
| Workload | Serial (ms) | `always` (ms) | `auto` (ms) | `auto` Stats (`estimatedPayloadBytes`) |
| --- | ---: | ---: | ---: | --- |
| `inc(x) = x + 1` (200×3 calls) | 5.195 | **10.050** (loses) | 8.337 | 0 stores, 600 `skippedPolicy`, 0 B |
| `heavy(200)` (`fold(range(0,200))`, 50×2 calls) | 25.870 | 5.724 | **3.687** | 99 hits, 1 store, 200 `skippedPolicy`, 133 B |
| `phrase_sum(80)` (`map`+`fold`, 100×2 calls) | 34.802 | 6.409 | **4.334** | 199 hits, 1 store, 160 `skippedPolicy`, 133 B |
| `check_eq(20)` (scalar over compound `make`) | 1.830 | 2.436 | 2.006 | 199 hits, 1 store, 4 `skippedIneligible`, 131 B |

---

## 5. Remaining Limitations & Next Action

1. **Scalar-only memoisation scope:** Functions taking or returning compound values (`list`, `record`, `variant`) are excluded from opt-in value reuse (`valueReuseEligible: false`) to preserve exact `valuesEqual` pointer-identity fuel equivalence without changing serial fuel semantics.
2. **Live model accuracy (`NOT_MEASURED`):** Remains `PENDING_MODEL_ACCESS`.
3. **Next Action:** Stop for Lucy's targeted acceptance of `SIMON-COMPUTE-001A` on `architecture/intelligent-compute` before beginning `CREATIVE-001`.
