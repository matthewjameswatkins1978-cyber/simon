# SIMON-CONSOLIDATE-002 — Receipt

**Commission:** SIMON-CONSOLIDATE-002 (One Semantic Spine, Multiple Views)  
**Commissioner:** Lucy  
**Authority:** Matthew Watkins  
**Branch:** `architecture/semantic-foundations`  
**Reviewed Baseline:** `c15691c2fc202d44856fcdc50ff4ffe782328151` (`docs/SIMON-CONSOLIDATE-001A-ACCEPTANCE.md`)  
**Clean Implementation Commit (`<IMPL_SHA>`):** `00079449f75faff3c802283bc83271f00324b550`  
**Runtime Dependencies:** `0` (`package.json` has no `dependencies` field)

---

## 1. Stage 0 — Disposition of F03 and Source-Level Projection Defects

- **F03 (Evaluation-order sensitivity — `CLOSED`):**
  - **Before (`a8287f1`):** `{ a: 1 / x, b: sqrt(y) }` vs `{ b: sqrt(y), a: 1 / x }` on `(0, -1)` produced identical `semanticDigest`s while planning `DIVISION_BY_ZERO` vs `NON_FINITE_NUMBER`.
  - **Repair:** Driven by `isOrderSensitiveNode` / `projectOrderedFields` from [node_schema.generated.ts](file:///f:/Projects/simon/src/core/node_schema.generated.ts), [summary.ts](file:///f:/Projects/simon/src/core/summary.ts) (`SIMON_SEMANTICS_VERSION = "simon-sem/2"`) preserves source evaluation order for `RecordLit`, `RecordUpdateExpr`, `VariantCtorExpr`, and `namedArgs` while sorting order-insensitive pattern fields (`RecordPat`, `VariantPat`) and type/contract sets.
  - **After (`0007944`):** Both bodies produce distinct `semanticDigest`s and preserve `DIVISION_BY_ZERO` vs `NON_FINITE_NUMBER`.
- **Fail-closed depth cutoff (`CLOSED`):** `collectVariantTypes`, `projectPattern`, `projectBlock`, and `projectExpr` track `depthExceeded`; any cutoff degrades the summary to `analysisStatus: "budget_exhausted"`, `failureReasons: ["projection_depth_exceeded"]`, `costClass: "unknown"`, `semanticDigest: null`.
- **Incremental byte-charged serialization (`CLOSED`):** `serializeCanonicalBounded` charges `budget.charge("bytes", utf8ByteLength(chunk))` incrementally before appending each chunk, aborting on exhaustion without allocating an oversized JSON string.
- **Accurate `costClass` (`CLOSED`):** Added `CostClass = "constant_shape" | "input_dependent" | "unknown"`. `RecordUpdateExpr` and `text ==`/`!=` now mark `hasInputDependentCost = true` (`costClass: "input_dependent"`, `costBound: "UNKNOWN"`). Constant-shape pure functions report `costClass: "constant_shape"` and `costBound: "CONSERVATIVE"` (never implying an exact numeric fuel bound).

---

## 2. Accepted Changes, Simplification, and Narrowed Scope

- **Declarative Semantic Node Schema Pilot ([semantic_nodes.mjs](file:///f:/Projects/simon/schema/semantic_nodes.mjs) -> [gen-node-schema.mjs](file:///f:/Projects/simon/scripts/gen-node-schema.mjs) -> [node_schema.generated.ts](file:///f:/Projects/simon/src/core/node_schema.generated.ts)):**
  - Covers all 5 `Pattern` kinds, `LetStmt`, and all 21 `Expr` kinds (27 node descriptions) with `irTag`, `evalOrderSignificant`, `spanRole`, `grammarRule`, and `supportedRepresentations`.
  - **Narrowed scope:** Kept parser precedence, type inference, exhaustiveness, evaluation, and formatting explicit in TypeScript; no runtime schema interpreter.
- **Shared Callable Knowledge ([callables.ts](file:///f:/Projects/simon/src/core/callables.ts)):**
  - Eliminated duplicate capability-parameter constraint formatting between [describe.ts](file:///f:/Projects/simon/src/core/describe.ts) (`formatParam`) and [registry.ts](file:///f:/Projects/simon/src/library/registry.ts) (`capParamConstraints`), duplicate constraint presence checks in [summary.ts](file:///f:/Projects/simon/src/core/summary.ts), and hardcoded builtin-cost name lists in [registry.ts](file:///f:/Projects/simon/src/library/registry.ts) (`deriveBuiltinCostKind(b)`).
  - Explicitly tags provenance as `"declared" | "mechanically_derived" | "proven" | "unknown" | "trusted_host"`.
- **Contextual AI Discovery ([describe.ts](file:///f:/Projects/simon/src/core/describe.ts), [discovery.ts](file:///f:/Projects/simon/src/library/discovery.ts)):**
  - Added `describeCore(context)` (`255` `o200k` tokens vs `1,452` `o200k` tokens for full `describe()`).
  - Added `LibraryIndex.discoverContext(query)` + `formatContextualDiscoveryCompact(bundle)` returning compact core rules, ranked symbols/contracts, built-in and native types, optional revision-aware diagnostic guidance, and non-escalating authority summary (`229` `o200k` tokens, `1.24 ms`).
- **Optional Tooling & Embedded Profile ([embedded.ts](file:///f:/Projects/simon/src/embedded.ts), [check_with_summary.ts](file:///f:/Projects/simon/src/core/check_with_summary.ts)):**
  - Decoupled [summary.ts](file:///f:/Projects/simon/src/core/summary.ts) from `checkCore` / `checkAstCore` in [checker.ts](file:///f:/Projects/simon/src/core/checker.ts) using a type-only import (`import type { SummaryComputationInput }`).
  - `src/embedded.ts` (`./embedded` export) bundles at `41,650 B` gzip (`35,487 B` brotli), excluding `summary.ts`, AI docs, inspection, and discovery, while setting `summaryAvailability: "unavailable"` honestly and supporting on-demand `analyzeProgramSummaries(checked)`.

---

## 3. `ResourceBudget` Coverage

| Subsystem | Mechanism | Status |
|---|---|---|
| Pattern exhaustiveness (`src/core/exhaustiveness.ts`) | `ResourceBudget("exhaustiveness", { work, cells })` | Adopted |
| Function summary & canonical serialization (`src/core/summary.ts`) | `ResourceBudget("summary", { work, bytes })` | Adopted (`CONSOLIDATE-001A` / `002`) |
| Evaluator fuel & allocations (`src/core/eval.ts`) | `ResourceBudget("eval", { fuel, allocations })` | Adopted (`CONSOLIDATE-002`) |
| Module graph limits (`src/core/checker.ts`) | `ResourceBudget("module_graph", { modules, sourceBytes, astNodes })` | Adopted (`CONSOLIDATE-002`) |
| Lexer / Parser / REPL session history | Direct `Limits` bounds (`maxSourceBytes`, `maxAstNodes`, `maxHistory`) | Preserved (already bounded; no rewrite needed) |

---

## 4. Computational Economy (`00079449f75faff3c802283bc83271f00324b550`)

| Metric | `CONSOLIDATE-001A` (`a8287f1`) | `CONSOLIDATE-002` (`0007944`) |
|---|---:|---:|
| Core meaningful LOC | 8,852 | 9,215 (includes 27-entry generated schema + `callables.ts` + `check_with_summary.ts`) |
| `embedded` (browser ESM) | — | **41,650 B gzip / 35,487 B brotli** (`152,838 B` min) |
| `runtime` (browser ESM) | 43,592 B gzip | **45,290 B gzip / 38,413 B brotli** (`166,753 B` min) |
| `runtimeHost` (browser ESM) | 45,079 B gzip | **46,779 B gzip / 39,782 B brotli** (`172,352 B` min) |
| `coreHost` (browser ESM) | 49,059 B gzip | **51,734 B gzip / 43,857 B brotli** (`187,614 B` min) |
| `summaryTooling` standalone | 7,026 B gzip | **9,278 B gzip / 8,057 B brotli** (`31,252 B` min) |
| Full `describe()` vs `describeCore()` | 1,411 o200k | **1,452 o200k vs 255 o200k** (`discoveryCompactTokens = 229`, `1.24 ms`) |
| Runtime dependencies | 0 | **0** |

---

## 5. Qualification Results (Clean `<IMPL_SHA>`: `00079449f75faff3c802283bc83271f00324b550`)

| Check | Result | Scope / Separation |
|---|---|---|
| `npm test` | **183/183 pass, 0 fail** | Full production TypeScript suite (includes [consolidate_002.test.ts](file:///f:/Projects/simon/tests/consolidate_002.test.ts)) |
| `node dist/src/cli.js doctor` | **`ok: true`, 12 modules, 141 symbols, 0 issues** | Production CLI health check |
| Logic R3 strict oracle (`--strict --sha 0007944...`) | **83/83 fixtures, 55/55 proposal, 19/19 held-out, 0 harness errors** | Production SUT strict oracle |
| Logic R5 (`--sha 0007944...`) | **6/6 baseline probes pass; 36/36 reference-model fixtures** | `adapterEnabled: false` (reference model; production REPL tested via `npm test`) |
| Live AI model pilot | **`PENDING_MODEL_ACCESS`** | Zero paid inference; untrusted JS/Py fail closed |

*(All `F:\Projects\simon-research-*` worktrees preserved clean; `results.json` in `simon-research-logic` restored immediately via `git checkout`.)*

---

## 6. Remaining Limitations & Recommendations for `TEST-001`

1. **Numeric bounds:** Safe arithmetic (`+`, `-`, `*`) still conservatively reports `MAY_FAIL ("numeric_overflow")` until interval/range proofs are justified.
2. **Schema-driven `TEST-001` targets:** Use `SEMANTIC_NODE_SCHEMA`, `UnifiedCallableDescriptor`, `FunctionSummary` (`pure`, `failureBehavior`, `semanticDigest`), and `discoverContext` to drive contract-derived boundary tests, seeded property tests, and deterministic test receipts in `TEST-001`.

---

## 7. Lantern Keeper D1 Checkpoint Record

*(No Lantern Keeper D1 MCP tool is mounted in this session; record below for Lucy to persist.)*

- **Project / Commission:** `simon` / `SIMON-CONSOLIDATE-002`
- **Branch:** `architecture/semantic-foundations`
- **Clean Implementation SHA:** `00079449f75faff3c802283bc83271f00324b550`
- **Status:** `READY_FOR_INDEPENDENT_ACCEPTANCE` (`183/183` `npm test`, `doctor` ok, Logic R3 strict `83/83`, Logic R5 `6/6` baseline + `36/36` reference, `PENDING_MODEL_ACCESS`, `0` runtime deps).
