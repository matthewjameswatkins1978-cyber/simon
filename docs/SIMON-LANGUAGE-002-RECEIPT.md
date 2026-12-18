# SIMON-LANGUAGE-002 — Language Ergonomics & Semantic Consolidation Receipt

- **Commission:** `SIMON-LANGUAGE-002`
- **Authority:** Matthew Watkins
- **Commissioner:** Lucy
- **Implementation:** Antigravity
- **Branch:** `language/ergonomics`
- **Baseline:** `language/expressive-foundations` (`63ed85d9411a67279ac432baa3fd298feca9464b`, `SIMON-LANGUAGE-001A` accepted)
- **Stage 1–3 Commit:** `34d9ac3`
- **Stage 4 Implementation & Tests Commit:** `86f7e7c4daf69937b8a47500ac46521a58ed5bde`

---

## 1. Final Syntax & Semantic Decisions

1. **Named & Default Arguments (`src/core/types.ts`, `parser.ts`, `checker.ts`, `eval.ts`, `modules.ts`):**
   - **Parameter syntax:** `fn draw_rect(width: num, height: num, color: text = "ink") -> list<action>`. Required parameters must precede defaulted parameters (`REQUIRED_PARAM_AFTER_DEFAULT`); handler parameters forbid defaults (`HANDLER_DEFAULT_FORBIDDEN`).
   - **Call-site syntax:** Positional arguments followed by named arguments `name: expr` (`POSITIONAL_AFTER_NAMED` if reversed). Works for local functions, qualified module functions (`lib.fn(...)`), piped calls (`10 |> add_scaled(bias: 4)`), and pure standard-library functions (`math.lerp(b: 100, a: 0, t: 0.25)`). Host capabilities and core built-ins remain positional-only (`NAMED_ARGS_UNSUPPORTED`).
   - **Deterministic evaluation & scope:** Supplied positional and named arguments are evaluated left-to-right in source order exactly once; defaults are evaluated lazily only when omitted, in an **empty local scope** inside the callee's defining module (`DEFAULT_VALUE_EFFECT_FORBIDDEN` rejects capability calls in defaults; recursion through defaults is rejected via `callEdges`).
   - **Module interface digests:** `ExportedFnParamInfo` records `hasDefault` and canonical `defaultSource`, included in `interfaceDigest`.
2. **Ergonomic `Option`/`Outcome`/List Primitives & Destructuring (`src/core/builtins.ts`, `checker.ts`, `eval.ts`):**
   - Added `at_opt(list<T>, index: num) -> Option<T>`, `unwrap_or(Option<T>|Outcome<T>, fallback: T) -> T`, and `ok_or(Option<T>, message: text) -> Outcome<T>`.
   - Verified nested record destructuring (`let { pos: { x, y }, tag } = obj`) and `Option<T>`/`Outcome<T>` structural equality.
3. **Numerical Semantics Formalization (`docs/SEMANTICS.md` Section 9):**
   - Finite IEEE-754 `num` with `-0` normalized to `+0`, fail-fast `DIVIDE_BY_ZERO` / `DOMAIN_ERROR` / `NON_FINITE_NUMBER`, half-to-`+∞` rounding, strict equality without coercion, one authoritative safe-integer rational representation (`rat(n, d)` / `1/4r` in `src/core/rational.ts`), and explicit unit guidance without a full dimensional type system.
4. **AI-First Toolchain Integration (`format.ts`, `describe.ts`, `inspect.ts`, `structured_ir.ts`, `contract.ts`, `registry.ts`, `discovery.ts`):**
   - Canonical formatting, Structured IR (`["call_named", ...]` / `["cap_named", ...]` / `[name, type, default]`), `exportGbnf()` (`arg-item`), `inspect()` `hasDefault`/`defaultSource`, `ParamContract.optional`/`defaultValue`, and 8 new diagnostic codes in `diagnoseWithContract()`.

---

## 2. Research Dispositions

Consulted local read-only research worktrees (`simon-research-logic` R6, `simon-research-mathematics` R6, `simon-research-graphics` R6, `simon-research-music` R5):

- **Adopted:** Named/default parameter rules, empty-scope pure defaults, `at_opt`/`ok_or`/`unwrap_or` pipeline ergonomics, formal finite/rational numerical contract alignment, and creative domain demos.
- **Adapted:** Kept host capabilities and core built-ins positional-only (`NAMED_ARGS_UNSUPPORTED`) to avoid silently altering existing capability contracts.
- **Deferred (Non-Scope):** General concurrency scheduler, custom GC, unrestricted recursion, remote package registry, full dimensional type system, and `TEST-001` (awaiting acceptance).

---

## 3. Stage 6 Optimization Compatibility

- Values remain deeply frozen and immutable (`VariantValue`, records, lists).
- Default expressions are pure and side-effect-free, evaluated in an empty scope with explicit call-graph edges.
- Evaluation order is strictly deterministic, keeping pure functions and combinators eligible for future parallel execution, incremental memoization by `CheckedProgram.revision`, and structural sharing.

---

## 4. Qualification & Computational Economy

### Production SUT Results (Separate from Prototypes/Exclusions)

- **`npm test`:** `156 / 156` passed (`0` failed, `0` skipped, `1,159.68 ms`), including `7` new tests in [tests/language_002.test.ts](file:///f:/Projects/simon/tests/language_002.test.ts) and all `6` demos in [examples/ergonomics/](file:///f:/Projects/simon/examples/ergonomics/configurable_shape.simon) (plus Browser REPL worker Demo 6).
- **`node dist/src/cli.js doctor`:** `ok: true`, `modulesChecked: 12`, `symbolsChecked: 141`, `issues: []`.
- **Logic Round 3 strict oracle (`--strict --sha 86f7e7c4daf69937b8a47500ac46521a58ed5bde`):** `83 / 83` fixtures, `2 / 2` patch protocol, `55 / 55` proposal fixtures, `10 / 10` matched pairs, `19 / 19` heldout SUT, `0` failures, `0` harness errors.
- **Logic Round 5 (`scripts/logic-r5-adapter.mjs`):** `36 / 36` reference model, `6 / 6` baseline checks, `10 / 36` direct `SessionManager` passes, `26 / 36` `NOT_APPLICABLE` exclusions (`adapterFixturesFailed: 26`).

### Research Prototype Corpus (Non-SUT Reference Only)

- **Logic Round 6:** `72 / 72` prototype fixtures, `400 / 400` property tests, `18 / 18` format checks, `8 / 8` baseline checks.

### `npm run bench` & Token Economy

- **Runtime dependencies:** `0` (`package.json` has no `dependencies` field).
- **Meaningful LOC:** Core `7,926` | Host `874` | Experiments `2,046`.
- **Browser ESM bundles (`esbuild` minified):** `runtime` `38,679 B` gzip (`32,965 B` brotli), `coreHost` `44,089 B` gzip (`37,596 B` brotli).
- **AI Reference `describe()`:** `1,411 o200k` / `1,404 cl100k` tokens (`4,170 chars`, `< 1,500` ceiling).
- **Before vs After Example Token Comparison (`o200k_base`):** Equivalent musical + safe-list program dropped from `140` tokens to `99` tokens (`-29.3%`).

---

## 5. Remaining Limitations & Readiness for `TEST-001`

1. Host capabilities and core built-ins require positional arguments (`NAMED_ARGS_UNSUPPORTED`).
2. `std.*` pure libraries are invoked by short library prefix (e.g. `math.lerp(...)`, `text.trim(...)`) matching `PureLibrary` declarations.
3. No paid model inference calls were run (`PENDING_MODEL_ACCESS`).
4. **Lantern Keeper D1:** Not exposed in this session's toolset; checkpoint remains outstanding.

**Readiness:** `language/ergonomics` is clean, verified (`156/156` tests, `83/83` Logic R3 strict, `simon doctor` `ok: true`), and ready for Lucy's independent acceptance before beginning `TEST-001`.
