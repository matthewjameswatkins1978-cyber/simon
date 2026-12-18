# SIMON-ERGONOMICS-001 — Expressive Economy and Semantic Consistency Receipt

- **Commission:** `SIMON-ERGONOMICS-001`
- **Branch:** `language/expressive-economy`
- **Reviewed Baseline (`SIMON-TEST-001A`):** `930dca9d001f6d6e03852c8f100377349c1fcb28` (`docs/SIMON-TEST-001A-ACCEPTANCE.md`)
- **Stage 0 Closure Commit (`F07–F09`):** `bf38ce4`
- **Clean Implementation SHA:** `3b38f39443dbac0ec1e31379408d2d31a7e30da3`
- **Runtime Dependencies:** `0`
- **Live Model Evaluation:** `PENDING_MODEL_ACCESS` (no paid API calls; reference-solution token measurements are reported separately and not presented as LLM generation performance)

---

## 1. Implementation Summary

### Stage 0 — Mandatory Testing Closure (`F07`–`F09`)
- **F07 (Non-vacuous suite success):** Updated `runTestSuite` in `src/testing/runner.ts` so empty suites (`total === 0`) and suites with `untested > 0` report `status: "untested"` rather than `"passed"`, with an explicit `untestedNotice`.
- **F08 (Strict array vs record discrimination):** Updated `deepEqual` in `src/testing/runner.ts` with `if (Array.isArray(a) !== Array.isArray(b)) return false;` so lists and records never compare equal top-level or nested.
- **F09 (Structured `invalid_spec` on malformed inputs):** Added `validateExpectationSpec` and strengthened `validateTestSuiteSpec` in `src/testing/describe.ts` (re-exported in `src/testing/index.ts`), plus shape validation inside `runTestSuite` and `src/cli.ts` (`simon test`), so malformed containers (`cases: {}`), unknown expectation kinds, non-function `predicate`/`invariant` callbacks, and empty `steps` produce structured `invalid_spec` reports without crashing while preserving the trusted TypeScript callback boundary.

### Stage 1 — Consistent Named Arguments
- **Single authoritative registry:** Added canonical `paramNames` (matching `arity` 1-for-1) to every `BuiltinSpec` in `src/core/builtins.ts`, and `namedArgsSupported` / `namedArgsUnsupportedReason` + `hasValidUniqueParamNames()` to `UnifiedCallableDescriptor` in `src/core/callables.ts`. No secondary signature registry was introduced.
- **Checker & Evaluator (`src/core/checker.ts`, `src/core/eval.ts`):**
  - Extended `resolveCallArgs` to handle built-ins (`checkBuiltinCall`) and host capability constructors (`CapCallExpr`) alongside user functions, imported native module functions, and pure libraries.
  - Preserved deterministic left-to-right single evaluation of supplied call-site arguments (`posArgs` then `namedArgs`), typed-hole inference (direct & piped), scalar capability constraints (`CAPABILITY_ARG_*`), `NESTED_ACTION_FORBIDDEN`, and `PIPE_CAPABILITY_FORBIDDEN`.
  - Positional variant constructors (`Some(v)`, `Ok(v)`) and malformed capability manifests with duplicate/invalid parameter names reject named arguments (`NAMED_ARGS_UNSUPPORTED`) with clear diagnostics in `src/core/checker.ts` and `src/library/discovery.ts`.
  - Updated `src/core/summary.ts` (`analyzeAndProjectCall`) so built-in callback dependency tracking and canonical `semanticDigest`s account for `ResolvedCallPlan` bindings and call-site named argument order.
- **Superseded Test Assertions:** In `tests/language_002.test.ts`, the two obsolete assertions expecting `NAMED_ARGS_UNSUPPORTED` on `turtle.forward(distance: 10)` and `abs(x: -5)` were replaced with genuine `NAMED_ARGS_UNSUPPORTED` assertions on `Some(value: 5)` and a custom manifest with duplicate parameter names.

### Stage 2 — Option and Outcome Composition
- Extended `map` and `map_ctx` in `src/core/builtins.ts`, `src/core/checker.ts`, `src/core/eval.ts`, and `src/core/summary.ts` to support `Option<A>` and `Outcome<A>` in addition to `list<A>` (constant-shape cost for `Option`/`Outcome`, rejecting `action` payloads via `NESTED_ACTION_FORBIDDEN`).
- Added 4 short-circuiting pure built-in combinators using canonical `Option<T>` / `Outcome<T>` type identity:
  - `and_then(value, f)` (`Option<A>|Outcome<A>`, `fn(A) -> Option<B>|Outcome<B>`)
  - `map_err(value, f)` (`Outcome<T>`, `fn(text) -> text`)
  - `or_else(value, f)` (`Option<T>|Outcome<T>`, `fn() -> Option<T> | fn(text) -> Outcome<T>`)
  - `unwrap_or_else(value, f)` (`Option<T>|Outcome<T>`, `fn() -> T | fn(text) -> T`, delayed fallback vs eager `unwrap_or`)
- Preserved recursion cycle checks, transitive pure-default capability enforcement, and `FunctionSummary` failure/dependency propagation through all new combinators.

### Stage 3 — Before/After Practical Domain Measurements (Reference Solutions)
All 6 pairs execute cleanly and match identical independent behavioral oracles:

| Pair | Before (chars / o200k / cl100k / AST / fuel / alloc) | After (chars / o200k / cl100k / AST / fuel / alloc) | Notes |
| --- | --- | --- | --- |
| `musical_phrase` | 119 / 57 / 57 / 24 / 25 / 3 | 187 / 75 / 75 / 24 / 25 / 3 | Named capability args clarify `pitch/start/duration/velocity` at zero runtime cost |
| `graphics_geometry` | 128 / 49 / 49 / 28 / 22 / 3 | 160 / 62 / 62 / 28 / 22 / 3 | Named `clamp` & `turtle.move/forward` preserve AST/fuel/alloc parity |
| `optional_config` | 247 / 86 / 86 / 43 / 22 / 3 | 239 / 83 / 83 / 39 / 19 / 4 | `map` + `unwrap_or_else` pipeline removes `match` boilerplate and saves 4 AST nodes |
| `safe_math` | 438 / 172 / 172 / 97 / 42 / 4 | 354 / 139 / 139 / 80 / 37 / 5 | `and_then` + `map` + `unwrap_or` removes nested `match` (−19% tokens, −17 AST nodes) |
| `game_state_event` | 136 / 57 / 57 / 29 / 20 / 2 | 155 / 63 / 63 / 29 / 20 / 2 | Named `ui.badge(slot, label, tone)` preserves runtime/AST parity |
| `recoverable_failure` | 364 / 131 / 131 / 71 / 26 / 4 | 405 / 133 / 133 / 72 / 25 / 6 | Pipeline `map_err |> or_else |> unwrap_or_else` avoids nested `match` arms |

*(Note: Reference-solution token counts reflect compact readability vs explicit parameter naming; they do not measure live LLM accuracy.)*

### Stage 4 — Toolchain Consistency
- Added `"pipe"` lowering to `irToAst` in `src/experiments/structured_ir.ts`.
- Updated `src/core/describe.ts` (staying `< 1500` tokens on both `o200k` and `cl100k`), `src/library/registry.ts`, `src/library/docs.ts` (with executable examples for all 4 new combinators), `src/library/discovery.ts`, `docs/LANGUAGE_GUIDE.md`, and `docs/SEMANTICS.md`.

---

## 2. Qualification Results (on clean implementation SHA `3b38f39443dbac0ec1e31379408d2d31a7e30da3`)

| Check | Result | Scope / Notes |
| --- | --- | --- |
| `npm test` | **210/210 passed** | Includes all 200 prior tests + 10 new `tests/ergonomics_001.test.ts` Stage 0–4 tests |
| `node dist/src/cli.js doctor` | **ok: true** | 12 modules, 145 symbols, 0 issues |
| `node dist/src/cli.js test examples/tests/creative_suite.json --seed 42` | **5/5 passed** | Verified in human-readable mode |
| Logic R3 strict (`--strict --sha 3b38f39443dbac0ec1e31379408d2d31a7e30da3`) | **83/83 passed** | 55/55 proposal, 10/10 matched pairs, 19/19 held-out, 2/2 patch protocol, 0 harnessErrors |
| Logic R5 (`--sha 3b38f39443dbac0ec1e31379408d2d31a7e30da3`) | **36/36 reference-model**, **6/6 baseline** | `adapterEnabled: false` (reference-model oracle; production R5 tests remain in `tests/test_001.test.ts`) |

---

## 3. Computational Economy (`npm run bench`)

| Metric | Before (`TEST-001A`) | After (`ERGONOMICS-001`) | Delta |
| --- | --- | --- | --- |
| `embedded` gzip / brotli | 41,649 B / 35,532 B | **43,722 B / 37,258 B** | +2,073 B gzip (+4.98%) |
| `runtime` gzip / brotli | 45,090 B / 38,490 B | **47,233 B / 40,321 B** | +2,143 B gzip (+4.75%) |
| `coreHost` gzip / brotli | 51,833 B / 44,084 B | **53,941 B / 45,804 B** | +2,108 B gzip (+4.07%) |
| `summaryTooling` gzip | 9,651 B | **10,120 B** | +469 B gzip |
| `testingTooling` gzip | 56,194 B | **60,604 B** | +4,410 B gzip |
| Core / Host meaningful LOC | 9,309 / 874 | **9,659 / 874** | +350 / 0 LOC |
| Full `describe()` tokens | 1,452 o200k / 1,438 cl100k | **1,447 o200k / 1,433 cl100k** (4,251 chars) | −5 tokens (`< 1,500` preserved) |
| `describeCore()` / `discoverContext` | — | **300 / 136** tokens (`o200k` & `cl100k`) | Compact contextual discovery |
| Runtime dependencies | 0 | **0** | Unchanged |

---

## 4. Next Step

Stop for Lucy's independent acceptance on `language/expressive-economy` before beginning `COMPUTE-001`.
