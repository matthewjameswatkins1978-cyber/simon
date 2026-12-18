# SIMON-LOGIC-006 — Findings

## 1. Production baseline 641045c has strong typed holes but no variants/modules yet

Pinned latest observed receipt `641045c` passes existing typed-hole return/record expectations,
`patchNode` repair, and canonical formatter checks (8/8 baseline probes), but rejects variant
declarations, `match`, `module`/`import`/`export`, and `Option<num>` with baseline parse/type
errors. Therefore this round delivers independent prototype/oracle evidence and portable
fixtures for Antigravity's upcoming LIBRARY-002/LANGUAGE-001 work; no SUT success is claimed.

## 2. Closed non-recursive variants + expected-type constructor resolution work well

Prototype proves a small design:
- `type Shape = | Circle { radius: num } | Rect { width: num, height: num }`
- Constructors resolve from expected variant type first, then unique tag; ambiguous imported tags
  produce `AMBIGUOUS_CONSTRUCTOR` with candidates/suggestions; recursive variant declarations are
  rejected `RECURSIVE_TYPE`.
- Payload constructors require exact declared fields (`MISSING_CONSTRUCTOR_FIELD`,
  `UNKNOWN_FIELD`, `TYPE_MISMATCH`), while nullary constructors (`None`, `Ready`) work in
  expressions and patterns.
- Built-in `Option<T>`/`Outcome<T>` reuse the same mechanism with no user generic syntax
  (`USER_GENERICS_UNSUPPORTED` for user-defined generic types; `MISSING_TYPE_CONTEXT` when an
  unannotated `Some`/`Ok` lacks expected type). This supports deferring user generics while
  providing safe optional/outcome values.

## 3. Exhaustive-match algorithm and witness diagnostics are independent-oracle verified

A matrix usefulness algorithm with constructor/field specialization handles nested patterns
(e.g., `Outer { inner: Inner }`) and produces:
- `NON_EXHAUSTIVE_MATCH` with missing witness (e.g., `Rect { width: _, height: _ }` or nested
  inner constructor);
- `DUPLICATE_MATCH_CASE` for duplicate constructor coverage;
- `UNREACHABLE_MATCH_CASE` for arms after wildcard/subsuming arm;
- pattern diagnostics for unknown tag/field, duplicate field/binding, non-variant scrutinee,
  branch type mismatch.

**400/400 independent finite-shape enumeration property cases agreed** across nested custom
variant and nested Option pattern subsets. This gives confidence the algorithm can be ported to
production with fixture support.

## 4. Module interfaces/linking are naturally bounded and capability-aware

Prototype offline linker implements:
- explicit `export` (private-by-default), explicit imports listed per alias with qualified access
  (`g.area(...)`, `ma.Shape`); importing private or non-imported symbols yields
  `PRIVATE_SYMBOL` / `SYMBOL_NOT_IMPORTED`; exported fn/type signatures cannot leak private
  local types (`PRIVATE_TYPE_IN_SIGNATURE`);
- host-resolved offline module table only; remote URL/path imports rejected
  `REMOTE_IMPORT_FORBIDDEN`; missing module `MODULE_NOT_FOUND`; cycles/self-cycles
  `MODULE_CYCLE`;
- canonical content digest `sha256(source)` recorded per module; optional hash prefix pin in
  import declarations checked (`MODULE_HASH_MISMATCH`); link digest over module digests/imports/
  exports;
- bounded total modules/source bytes/AST nodes/import depth (`MODULE_LIMIT_EXCEEDED`);
- transitive capability/effect accounting across imports (e.g., `ui.text` flows leaf→mid→main,
  `granted` reflects host grants; denied capability stays `granted:false`; declarations never
  grant authority).

This matches roadmap LIBRARY-002 requirements without requiring network/registry/version solver.

## 5. Typed-hole propagation needs span-bound expected types through new syntax

Prototype holes capture `{nodeId, name, moduleId, expectedType, span, scope}` and propagate:
- match arm expected type (function return or unified other arm when no outer annotation);
- constructor payload field type (including imported variant type fields and `Option<T>`
  instantiation);
- list element / record field expected type;
- imported function parameter type (cross-module `Shape` expected type);
- span-bound `patchHole` verifies current source slice equals `?name` (stale-hole guard),
  replaces and rechecks; cross-module patch `?s -> Circle { radius: 3 }` re-links and evaluates
  total 9.

Holes in match scrutinee remain `unknown` expected type (documented limitation; pattern tags
cannot infer scrutinee variant without annotation); holes in pattern position are malformed.

## 6. Cost and formatting evidence

- Representative variant construct + match test used 21 fuel, 2 allocations, depth 2; fuel and
  allocation caps fail with `FUEL_EXHAUSTED`/`ALLOCATION_LIMIT`.
- Formatter roundtrip/idempotence passed 18/18 valid modules/fixtures after preserving pattern
  bindings/nullary tags and parenthesizing constructor scrutinees.
- Prototype GBNF: 22 lines/1,500 chars; feature describe addition 778 chars / 168 o200k tokens
  (baseline `describe()` reference context remains 1,216 o200k). Not externally GBNF-validated;
  no production doc changes.

## 7. Negative / risk findings

- `641045c` cannot accept any new syntax, so production implementation must add lexer/parser/
  checker/formatter/GBNF/inspect/describe together; partial syntax (e.g., parser only) will fail
  typed-hole and module visibility invariants.
- Recursive variant types would make exhaustiveness/value domains infinite; reject initially
  (`RECURSIVE_TYPE`).
- Constructor tag ambiguity across imported modules requires either expected-type context or
  qualification; fixtures cover both.
- Offline module IDs must reject URL/path spellings early.
- Hash pins change when formatting changes source bytes; production should define canonical
  module digest source (e.g., canonical formatted module or exact source) and align pin
  semantics accordingly (prototype uses exact source).
