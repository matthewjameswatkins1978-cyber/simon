# SIMON-LANGUAGE-001A — Pattern Matching Soundness & Performance Repair Receipt

- **Commission:** `SIMON-LANGUAGE-001A`
- **Authority:** Matthew Watkins
- **Commissioner:** Lucy
- **Implementation:** Antigravity
- **Branch:** `language/expressive-foundations`
- **Baseline:** `09c3283650969663f4b8b2cbddb315a1e3d174c3`
- **Implementation & Regression Commit:** `e3863179fdbf95e10139cac6b6c0f94ba6292d25`

---

## 1. Reproduction Evidence (F01 & F02)

- **F01 — Exhaustiveness & Unreachable Soundness on Wide Records:**
  - Prior `src/core/exhaustiveness.ts` flattened *all* record fields in `sortedRecordKeys(t.fields)` before checking depth and returned `null` from `findMissingWitness` / `true` from `isPatternUseful` when `depth > maxDepth (32)`.
  - On a 33-field flat record `R` (`a00..a31: num, z: num`), `match r { { z: 0 } => 1 }` consumed 33+ depth levels on `record` expansion, exhausted `maxDepth`, and silently returned `null` (`check()` returned `valid`, then `plan()` failed at runtime with `NON_EXHAUSTIVE_MATCH`).
  - Similarly, `match r { _ => 1, { z: 0 } => 2 }` exhausted `maxDepth` inside `isPatternUseful` and returned `true`, silently accepting an unreachable second arm.
- **F02 — Exponential Checker Work on Boolean Product Records:**
  - Prior `findMissingWitness` / `isPatternUseful` eagerly expanded every `bool` field of a record into `{true, false}` even when all rows were wildcards (`_ => 1`), requiring $O(2^N)$ recursive calls for $N$ boolean fields (measured by Lucy at ~3,357 ms for 23 bools).

---

## 2. Implementation Decisions

1. **Aggregate Analysis Budget (`Limits.maxPatternWork` in [src/core/types.ts](file:///f:/Projects/simon/src/core/types.ts)):**
   - Added `maxPatternWork: 16_384` (and `maxRowCells = maxWork * 4`) via `ExhaustivenessBudget` (`createExhaustivenessBudget`) shared across `checkAst` / `checkSingleModule` in [src/core/checker.ts](file:///f:/Projects/simon/src/core/checker.ts).
   - Exceeding `workUsed > maxWork` or `cellsAllocated > maxRowCells` fails **closed** with `budget_exhausted` and emits `MATCH_ANALYSIS_LIMIT` (WHAT/WHY/WHERE/next steps, wired into `diagnoseWithContract()` in [src/library/discovery.ts](file:///f:/Projects/simon/src/library/discovery.ts)). Incomplete analysis is never confused with proven coverage.
2. **Maranget Pattern-Matrix Algorithm ([src/core/exhaustiveness.ts](file:///f:/Projects/simon/src/core/exhaustiveness.ts)):**
   - **Wildcard-row subsumption:** Any row of all `WILD_CELL` immediately yields `exhaustive` / `unreachable` in $O(\text{cols})$.
   - **Unconstrained column elimination:** Columns that are all `wild` across every row (and `query` for `isPatternUseful`) are dropped without specialization and restored with `WILD_CELL` in witnesses.
   - **Sparse record specialization:** Records only specialize the sorted `activeKeys` actually matched non-wild in at least one row (or `query`), eliminating unnecessary width expansion on wide shallow records (`33`–`64` fields).
   - **Finite-domain completeness (`variant`, `bool`):** Only specializes across all constructors when `presentTags.size === totalConstructors`; otherwise recurses once on `defaultMatrix(rows)` and synthesizes the first missing constructor/boolean witness.

---

## 3. Complexity & Wall-Clock Measurements (F02 Wildcard Bool Scaling)

Measured directly against compiled `dist/src/index.js` and `dist/src/core/exhaustiveness.js` (`match x { _ => 1 }` over records of $N$ `bool` fields):

| Boolean Fields ($N$) | `check()` Status | `check()` Wall-Clock | `findMissingWitness` `workUsed` / `cellsAllocated` | `isPatternUseful` `workUsed` / `cellsAllocated` |
|---:|---|---:|---:|---:|
| 8 | `valid` | `7.634 ms` (cold JIT) | `1` / `0` (`exhaustive`) | `1` / `0` (`unreachable`) |
| 16 | `valid` | `0.664 ms` | `1` / `0` (`exhaustive`) | `1` / `0` (`unreachable`) |
| 24 | `valid` | `0.642 ms` | `1` / `0` (`exhaustive`) | `1` / `0` (`unreachable`) |
| 32 | `valid` | `0.577 ms` | `1` / `0` (`exhaustive`) | `1` / `0` (`unreachable`) |
| 64 | `valid` | `1.140 ms` | `1` / `0` (`exhaustive`) | `1` / `0` (`unreachable`) |

---

## 4. Regression, Conformance & Bundle Results

- **`npm test`:** `149 / 149` passed (`0` failed, `0` skipped, `938.50 ms`), including `8` new tests in [tests/language_001a.test.ts](file:///f:/Projects/simon/tests/language_001a.test.ts):
  - F01 Repro 1 (33-field record missing arm rejected at `check()` with `NON_EXHAUSTIVE_MATCH`).
  - F01 Repro 2 (33-field record `_ => 1, { z: 0 } => 2` rejected with `UNREACHABLE_MATCH_CASE`).
  - 64-field wide records with late constrained fields (missing, exhaustive, unreachable).
  - Nested variants and mixed variant/record/bool matrices.
  - 3-bool product types (complete 8-arm exhaustive, unreachable 9th arm, missing combination witness, wildcard subsumption).
  - F02 wildcard scaling across `8, 16, 24, 32, 64` bool fields (`workUsed <= 2`, `< 50 ms`).
  - `maxPatternWork` budget exhaustion (`MATCH_ANALYSIS_LIMIT` fail-closed + `diagnoseWithContract()` guidance).
  - Ported Logic Round 6 production fixtures across all 6 categories (`variants_constructors`, `exhaustive_match`, `option_outcome`, `typed_holes`, `module_interfaces`, `resource_costs`).
- **`node dist/src/cli.js doctor`:** `ok: true`, `modulesChecked: 12`, `symbolsChecked: 138`, `issues: []`.
- **Logic Round 3 strict oracle (`--strict --sha e3863179fdbf95e10139cac6b6c0f94ba6292d25`):** `83 / 83` fixtures, `2 / 2` patch protocol, `55 / 55` proposal fixtures, `10 / 10` matched pairs, `19 / 19` heldout SUT, `0` failures, `0` harness errors.
- **Logic Round 5 (`scripts/logic-r5-adapter.mjs`):** `36 / 36` reference model, `6 / 6` baseline checks, `10 / 36` direct `SessionManager` passes, `26 / 36` `NOT_APPLICABLE` exclusions (`adapterFixturesFailed: 26`, not claimed as passes).
- **`npm run bench`:**
  - Zero runtime dependencies (`package.json` has no `dependencies` field).
  - Meaningful LOC: Core `7,517` | Host `874` | Experiments `1,980`.
  - Browser ESM (`esbuild` minified): `runtime` `35,914 B` gzip (`30,698 B` brotli), `coreHost` `42,297 B` gzip (`36,088 B` brotli).
  - `describe()` tokens: `1,342 o200k` / `1,335 cl100k` (`< 1,500`).

---

## 5. Outstanding Limitations

1. Adversarial pattern matrices with complete constructor coverage across many nested boolean/variant columns still hit `maxPatternWork` (`16,384` steps) and fail closed with `MATCH_ANALYSIS_LIMIT` (adjustable via `limits.maxPatternWork`).
2. **Lantern Keeper D1:** Not exposed in this session's toolset; checkpoint remains outstanding.

**Entry Gate Hold:** Stopped on `language/expressive-foundations` for Lucy's independent acceptance. `SIMON-LANGUAGE-002` (`language/ergonomics`) has not been started.
