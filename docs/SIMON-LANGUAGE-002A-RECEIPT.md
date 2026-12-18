# SIMON-LANGUAGE-002A — Dirty-State Reconciliation & Transitive Default Capability Closure Receipt

- **Commission:** `SIMON-LANGUAGE-002A`
- **Authority:** Matthew Watkins
- **Commissioner:** Lucy
- **Implementation:** Antigravity
- **Branch:** `language/ergonomics`
- **Baseline:** `e5ef29cb00c392cab270223834ad1e365e7c957b`
- **Clean Implementation & Regression Commit:** `732a7e4aff4c506623550394572f603183a61ff6`

---

## 1. Repairs Implemented

1. **Repair 1 — Reconciled `Option`/`Outcome` Naming & Structural Equality (`src/core/checker.ts`, `src/core/eval.ts`):**
   - Preserved and committed the previously uncommitted fixes in `src/core/checker.ts` (`unwrap_or` and `ok_or` recognizing both `"Option"`/`"Outcome"` and `"Option<..."`/`"Outcome<..."`) and `src/core/eval.ts` (`valuesEqual` matching `Option`/`Option<...>` and `Outcome`/`Outcome<...>` families).
   - Resolved the `e5ef29c` clean-archive test discrepancy so `npm test` passes against the clean committed revision (`git status --porcelain` empty).
2. **Repair 2 — Transitive Default Capability/Effect Restriction (`src/core/checker.ts`):**
   - Replaced the direct-only `inDefaultExpr` check with `fnDirectCaps`, `DefaultEffectCheck` (`directCaps` + `calledLocalFns`), `recordFnCallEffects`, and memoized cycle-safe `getTransitiveCaps(fnName)` over `callEdges` and imported module exports.
   - Default parameter expressions now reject `DEFAULT_VALUE_EFFECT_FORBIDDEN` for:
     - Direct capability calls (`turtle.forward(1)`).
     - Single-hop and multi-hop local helper chains.
     - Combinator callbacks (`map`, `filter`, `fold`, etc.) directly in defaults or via helpers.
     - Imported native module effectful functions (qualified, piped, selective import, or via helper).
     - Nested default chains (`fn g(a: action = step())`, `fn f(a: action = g())`).
   - `ModuleInterface.exportedFunctions` now records per-function transitive `requiredCapabilities` instead of module-wide union, so pure functions exported from mixed modules remain usable in cross-module defaults.

---

## 2. Verification Against Exact Clean Committed Revision (`732a7e4aff4c506623550394572f603183a61ff6`)

- **Clean working tree verified:** `git status --porcelain` returned empty prior to running clean-commit checks.
- **`npm test`:** `159 / 159` passed (`0` failed, `0` skipped, `1,022.83 ms`), including `3` new regression suites in [tests/language_002a.test.ts](file:///f:/Projects/simon/tests/language_002a.test.ts).
- **`node dist/src/cli.js doctor`:** `ok: true`, `modulesChecked: 12`, `symbolsChecked: 141`, `issues: []`.
- **Logic Round 3 strict oracle (`--strict --sha 732a7e4aff4c506623550394572f603183a61ff6`):** `83 / 83` fixtures, `2 / 2` patch protocol, `55 / 55` proposal fixtures, `10 / 10` matched pairs, `19 / 19` heldout SUT, `0` failures, `0` harness errors.
- **Logic Round 5 (`scripts/logic-r5-adapter.mjs`):** `36 / 36` reference model, `6 / 6` baseline checks, `10 / 36` direct `SessionManager` passes, `26 / 36` `NOT_APPLICABLE` exclusions (`adapterFixturesFailed: 26`, not claimed as passes).
- **`npm run bench`:**
  - Zero runtime dependencies (`package.json` has no `dependencies` field).
  - Meaningful LOC: Core `7,982` | Host `874` | Experiments `2,046`.
  - Browser ESM (`esbuild` minified): `runtime` `38,988 B` gzip (`33,266 B` brotli), `coreHost` `44,386 B` gzip (`37,852 B` brotli).
  - `describe()` tokens: `1,411 o200k` / `1,404 cl100k` (`4,170 chars`, `< 1,500` ceiling).

---

## 3. Remaining Limitations & Gate

1. **Lantern Keeper D1:** Not exposed in this session's toolset; checkpoint remains outstanding.
2. Stopped at the independent acceptance gate on `language/ergonomics`. `TEST-001` and architectural consolidation (`CONSOLIDATE-001`/`002`) have not been started.
