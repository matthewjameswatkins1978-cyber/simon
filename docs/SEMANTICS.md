# Simon Experimental Semantics (SIMON-001)

## 1. Values

- **`num`**: Finite IEEE-754 double-precision float. Negative zero (`-0`) is normalized to `0`. `NaN` and `±Infinity` are rejected at lex, eval, and host boundaries (`NON_FINITE_NUMBER`).
- **`bool`**: `true` or `false`. No truthiness or implicit coercion.
- **`text`**: Immutable UTF-16 string, bounded by `maxStringLength`.
- **`unit`**: Singleton `()` (`UNIT_VALUE`).
- **`list<T>`**: Frozen homogeneous array, bounded by `maxListLength`.
- **`{ k: T, ... }`**: Frozen null-prototype record. Reserved keys (`__proto__`, `constructor`, `prototype`, `__simon`) and duplicate keys are rejected.
- **`action`**: Frozen capability request `{ __simon: "action", capability, version, effect, args }`. Cannot be forged from external inputs, cannot appear in state or event types, and cannot be nested inside another action's arguments.

## 2. Numeric & Operator Semantics

- Arithmetic (`+`, `-`, `*`, `/`, `%`) requires `num -> num`. Division or modulo by `0` fails with `DIVISION_BY_ZERO`. Overflow to non-finite fails with `NON_FINITE_NUMBER`.
- `round(x)` uses JavaScript `Math.round(x)` (half toward `+Infinity`) with `-0` normalized to `0`.
- `sqrt(x)` requires `x >= 0`. `clamp(x, lo, hi)` requires `lo <= hi`.
- `++` concatenates `text ++ text -> text`.
- `==` and `!=` require compatible types and perform deep structural equality (charging fuel per element/field).
- `&&`, `||`, `!`, and `if cond { ... } else { ... }` require `bool`. `&&` and `||` short-circuit.

## 3. Declarations, Scoping & Recursion

- Top-level declarations: `type Name = TypeExpr`, `fn name(params) -> RetType { ... }`, `on event(params) -> RetType { ... }`.
- `type` aliases cannot be recursive (`RECURSIVE_TYPE_ALIAS`).
- Function names cannot shadow built-ins, and `let` bindings cannot shadow built-ins or declared functions.
- **Recursion**: A 3-color DFS over the static call graph (including named functions passed to `map`, `map_ctx`, `filter`, `filter_ctx`, `fold`) rejects all direct and mutual call cycles (`RECURSION_FORBIDDEN`).

## 4. Built-ins & Pure Libraries

Core built-ins are defined authoritatively in `src/core/builtins.ts`:
- **Combinators**: `map`, `map_ctx`, `filter`, `filter_ctx`, `fold`, `repeat`, `concat`, `flatten`, `range`, `reverse`, `slice`, `contains`, `zip_with`, `scan`, `rotate`, `interleave`, `cycle`, `euclid`
- **List**: `len`, `at`, `at_or`
- **Math**: `abs`, `min`, `max`, `clamp`, `floor`, `ceil`, `round`, `sqrt`, `sin`, `cos`
- **Text**: `num_to_text`, `bool_to_text`, `str_len`

Optional host-selected `PureLibrary` packs (`src/stdlib/`: `std.text`, `std.math`, `std.time`, `std.rand`, `std.gfx`, `std.music`) are registered via `Context.libraries`, cannot collide with host capabilities or contain `action` types, and are fuel/allocation metered.

## 5. Handlers & Failure Semantics

Handlers support three shapes:
1. **Stateless**: `on ev() -> list<action>` or `on ev(e: E) -> list<action>` (preserves input state).
2. **Event transition**: `on ev(e: E) -> { state: S, actions: list<action> }`.
3. **Stateful transition**: `on ev(s: S, e: E) -> { state: S, actions: list<action> }`.

### Failure Outcomes & Host Boundary Contract

- **Planning failure** (`plan()` returns `{ ok: false, error, metrics }`): Unverified (`UNVERIFIED_PROGRAM`), incomplete (`?hole`), or invalid programs are refused before evaluation. Fuel exhaustion (including proportional `++` string fuel), division by zero, out-of-bounds index, DAG-amplified state/action payload exhaustion, or accessor/cyclic inputs abort planning cleanly with zero host side effects.
- **Plain-data host contract**: `run()` admits only plain objects (`Object.prototype` or `null` prototype), finite numbers, booleans, strings, `null`, and dense arrays of own data properties. Accessors (getters/setters), cyclic references, non-plain prototypes, and forbidden keys (`__proto__`, `constructor`, `prototype`, `__simon`) are rejected before action `0`. Validated arguments are deep-cloned and `Object.freeze`d before any executor runs. For cross-realm or untrusted JS inputs where an in-realm `Proxy` could exist, `runJson(planJson, ...)` enforces a pre-parse UTF-8 byte cap before `JSON.parse`.
- **Invalid or denied plan** (`run()` returns `status: "invalid_plan" | "denied"`): The host validates the entire plan incrementally against `maxPayloadBytes` before executing action `0`. On any violation, `executedCount` is `0` and `rolledBack` is `false`.
- **Stale event** (`run()` returns `status: "stale_event"`): By default (`generationCheck: "before_each_action"`), `expectedGeneration` is checked before validation and before each action `i`. If generation changes mid-batch at action `i`, execution stops immediately with `executedCount: i`, `failedIndex: i`, `unexecutedCount: total - i`, and `rolledBack: false`. Callers may opt into `generationCheck: "before_start"` for atomic-admission batch semantics.
- **First-action failure** (`run()` returns `status: "failed"`): Action `0` threw; `executedCount: 0`, `failedIndex: 0`, `rolledBack: false`.
- **Partial execution failure** (`run()` returns `status: "partial_failure"`): Actions `0..k-1` executed, action `k` threw. Execution stops immediately; `executedCount: k`, `failedIndex: k`, `unexecutedCount: total - k - 1`, `rolledBack: false`. The host never claims transactional rollback of external effects.

## 6. Default Resource Limits & Threat Model

| Limit | Default |
|---|---|
| `maxSourceBytes` | 32,768 |
| `maxNesting` | 32 |
| `maxAstNodes` | 2,000 |
| `maxFuel` | 50,000 |
| `maxCallDepth` | 32 |
| `maxListLength` | 2,000 |
| `maxRecordFields` | 64 |
| `maxStringLength` | 8,192 |
| `maxAllocations` | 10,000 |
| `maxActions` | 1,000 |
| `maxActionPayloadBytes` | 65,536 |
| `maxStateBytes` | 65,536 |
| `maxDiagnostics` | 50 |
| `maxModules` | 32 |
| `maxModuleDepth` | 8 |
| `maxTotalSourceBytes` | 131,072 |
| `maxTotalAstNodes` | 8,000 |
| `maxPatternWork` | 16,384 |

## 7. Native Module Linking & Authority Semantics (`SIMON-LIBRARY-002`)

- **Offline deterministic resolution**: `check()` and `checkAst()` resolve `import` declarations solely through the host-supplied `Context.moduleResolver` (`createMemoryModuleResolver(...)` or confined CLI `--module-dir`). Dynamic imports, URLs, relative paths, registries, and version solvers are rejected (`REMOTE_IMPORT_FORBIDDEN`).
- **DAG & cycle rejection**: Dependencies form a directed acyclic graph checked via 3-color DFS (`CYCLIC_MODULE_DEPENDENCY`). Diamond dependencies are memoized by canonical `moduleId` so shared modules are parsed, type-checked, and accounted once without exponential expansion.
- **Content digests & pinning**: Every linked module computes `sourceDigest` (`sha256:<hex>`) and `interfaceDigest` (`sha256:<hex>` over `interfaceVersion: 1`, sorted exported types, exported functions, and dependency interface digests). Inline `@ "sha256:..."` pins and host `expectedDigest` values are verified fail-closed (`MODULE_HASH_MISMATCH`). Root `CheckedProgram.revision` incorporates all linked dependency digests.
- **Privacy & collision safety**: Unexported `type` and `fn` declarations are invisible to consumers (`PRIVATE_SYMBOL`). Duplicate namespace aliases (`IMPORT_ALIAS_COLLISION`) and collisions with local declarations, built-ins, or host capabilities (`IMPORT_SYMBOL_COLLISION`) are rejected at check time.
- **Capability non-escalation**: Native modules cannot grant themselves host permissions. Any capability calls inside an imported module propagate transitively into `CheckedProgram.requiredCapabilities` (preserving module-attributed `Span`s) and remain governed by `Context.manifest` at check time and `HostGrants` in `run()`. Loading and checking modules execute zero host effects.

**Threat model**: Untrusted programs and untrusted plans are assumed adversarial. Pure evaluation cannot access host handles or ambient JS objects. For browser embeddings, running `check()` + `plan()` inside a dedicated Web Worker with a wall-clock `terminate()` watchdog provides hard preemption against pathological inputs, while the main-thread host remains the sole policy and capability-execution authority.

## 8. Closed Variants, `match`, and Destructuring Semantics (`SIMON-LANGUAGE-001`)

- **Closed non-recursive variants**: Variant declarations (`type T = | C1 { ... } | C2`) form tagged immutable sums. Self-referential or mutually recursive variant definitions are rejected statically (`RECURSIVE_VARIANT_TYPE`), and user-defined generic parameters remain rejected (`USER_GENERICS_UNSUPPORTED`).
- **Built-in `Option<T>` and `Outcome<T>`**: `Option<T>` (`Some(value: T)` / `None`) and `Outcome<T>` (`Ok(value: T)` / `Err(message: text)`) are built-in parameterized variants. Constructors require target-type context when their type parameter cannot be inferred locally (`MISSING_TYPE_CONTEXT`).
- **Immutable value & equality boundary**: Runtime `VariantValue` instances (`{ __simon: "variant", type, tag, fields }`) are deeply frozen, support structural `==` / `!=` over matching type, tag, and fields, and are validated fail-closed across `snapshotPlainValue` in `src/core/data.ts`.
- **Pattern-matrix exhaustiveness & single evaluation (`SIMON-LANGUAGE-001A`)**: `src/core/exhaustiveness.ts` implements Maranget pattern-matrix usefulness (`isPatternUseful`) and witness construction (`findMissingWitness`) with wildcard-row subsumption, unconstrained-column elimination, sparse record field specialization, and constructor-signature completeness checks over variants, closed records, `bool`, and infinite literal domains (`num`, `text`). Aggregate analysis work and matrix cell allocations are bounded by `Limits.maxPatternWork` (`16,384` steps, `maxRowCells = maxWork * 4`); exceeding the budget fails closed with `MATCH_ANALYSIS_LIMIT` rather than silently assuming coverage or reachability. Match scrutinees are evaluated exactly once per `match` expression, arms do not fall through, and typed holes (`?h`) inside match branches receive bound pattern variables in scope.
- **Cross-module variant exports**: Exported variants (`export type ...`) carry their `VariantCtorSig` signatures in `ModuleInterface.exportedTypes` (`kind: "variant"`) and deterministic `interfaceDigest`.
- **Concurrency & memory readiness (Stage 6)**: Variant values and match expressions remain 100% pure, immutable, JSON/structured-clone friendly, and free of hidden effects or closures, preserving deterministic execution and future structural sharing.

## 9. Numerical Semantics, Exact Rationals, and Units (`SIMON-LANGUAGE-002`)

- **Finite IEEE-754 `num`**: Every `num` runtime value must be finite (`Number.isFinite`). Overflow to `±Infinity` or `NaN` (including `1 / 0`, `sqrt(-1)`, `1e308 * 10`) fails deterministically (`DIVIDE_BY_ZERO`, `DOMAIN_ERROR`, `NON_FINITE_NUMBER`). Negative zero `-0` is normalized to `+0` (`-0 == 0` and `num_to_text(-0) == "0"`).
- **Rounding & conversions**: `round(x)` rounds half toward `+∞` (`Math.round`); `floor`, `ceil` follow IEEE-754 finite integer rounding. `num_to_text` formats decimal text without `-0`. No implicit numeric/text/bool coercion exists.
- **Strict equality & ordering**: `==` / `!=` require identical static types (with `Option<T>`/`Outcome<T>` structural equality) and structural equality; `< <= > >=` operate on `num` only.
- **One authoritative exact rational representation**: `1/4r` literals and `rat(n, d)` construct normalized `{ n: num, d: num }` safe-integer rationals (`|n|, d <= Number.MAX_SAFE_INTEGER`, `d > 0`, `gcd(|n|, d) = 1`) via `src/core/rational.ts`. Exact rational arithmetic lives in `std.time`; `std.pattern` uses it for beat durations without creating competing rational types.
- **Units & domain conventions**: Musical beats (exact rational `{ n, d }`), seconds/Hz (finite `num`), angles in radians (`sin`/`cos` in `builtins.ts`, `math.atan2`), and degrees (`turtle.turn`, `gfx` transforms) are documented in semantic contracts and capability schemas; transparent `type` aliases do not enforce dimensional units statically.

## 10. Named & Default Arguments Semantics (`SIMON-LANGUAGE-002` & `SIMON-ERGONOMICS-001`)

- **Evaluation order**: At every call site (`CallExpr`, `CapCallExpr`, `PipeExpr`) for user functions, native module functions, pure libraries, core built-ins, and host capability constructors, pipe LHS (if any) is evaluated once, positional arguments are evaluated left-to-right once, named arguments are evaluated left-to-right in call-site source order once, and omitted defaulted parameters are evaluated lazily in an empty local scope inside the callee's defining module. Positional variant constructors (`Some(v)`, `Ok(v)`) and capabilities with invalid/duplicate manifest parameter names reject named arguments (`NAMED_ARGS_UNSUPPORTED`).
- **Transitive pure-default enforcement (`SIMON-LANGUAGE-002A`)**: Default expressions cannot invoke host capabilities directly or transitively through local helpers, combinator callbacks (`map`, `filter`, `fold`, `and_then`, `map_err`, `or_else`, `unwrap_or_else`, etc.), or imported native module functions (`DEFAULT_VALUE_EFFECT_FORBIDDEN`). Exported functions in `ModuleInterface.exportedFunctions` report their per-function transitive `requiredCapabilities`, so pure functions exported from mixed modules remain usable in defaults.
- **Cross-module interface digests**: `ModuleInterface.exportedFunctions` and `interfaceDigest` include `hasDefault` and canonical `defaultSource` for every parameter.

## 11. Option & Outcome Composition (`SIMON-ERGONOMICS-001`)

- **`map` / `map_ctx` on `Option<A>` / `Outcome<A>`**: Maps `Some(v)` / `Ok(v)` via a named pure function (or context-passing function), short-circuiting `None` / `Err(m)` without invoking the callback. Payloads containing `action` values are rejected (`NESTED_ACTION_FORBIDDEN`).
- **`and_then(value, f)`**: Monadic chaining for `Option<A>` (`f: fn(A) -> Option<B>`) and `Outcome<A>` (`f: fn(A) -> Outcome<B>`), short-circuiting `None` / `Err(m)`.
- **`map_err(value, f)`**: Maps `Err(m)` via `f: fn(text) -> text` on `Outcome<T>`, short-circuiting `Ok(v)`.
- **`or_else(value, f)` & `unwrap_or_else(value, f)`**: Lazy recovery (`or_else` returns `Option<T>` / `Outcome<T>`, `unwrap_or_else` extracts `T`) using `fn() -> ...` for `Option<T>` and `fn(text) -> ...` for `Outcome<T>`, short-circuiting `Some(v)` / `Ok(v)`. Contrast with eager `unwrap_or(value, fallback)` where `fallback` is always evaluated.
