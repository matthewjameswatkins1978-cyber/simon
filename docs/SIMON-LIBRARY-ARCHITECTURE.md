# SIMON-LIBRARY-ARCHITECTURE
## Semantic Library Foundations, Audit, and Integration Assessment

**Commission:** `SIMON-LIBRARY-001`  
**Branch:** `library/semantic-foundations` (branched from `00f29f40fd90efe1b8ec118d657f9d4ffc47bbe6`)  
**Governing Principle:** *Unify the meaning, not necessarily the storage.*

---

## 1. Stage One: Existing Architecture Audit

| Mechanism | Current Location | Disposition | Notes |
|---|---|---|---|
| Built-in registration | `src/core/builtins.ts` (`BUILTINS`, `BUILTIN_MAP`) | **Reuse unchanged** | Single source of truth for combinators, list helpers, math, rationals, text. |
| Pure stdlib registration | `src/stdlib/*.ts` (`PureLibrary`, `ALL_STD_LIBRARIES`) | **Reuse unchanged** | 7 modules (`std.text`, `std.math`, `std.time`, `std.rand`, `std.gfx`, `std.music`, `std.pattern`) with `PureFnContract`. |
| Type signatures & assignability | `src/core/types.ts` (`SimonType`, `isAssignable`, `typeToString`) | **Reuse unchanged** | Used directly by discovery type-compatibility matching. |
| Capability declarations | `src/host/registry.ts`, `reference-capabilities.ts`, `exhibit-capabilities.ts` | **Reuse unchanged** | `CapabilityManifest`, `CapabilityContract`, scalar bounds (`min`, `max`, `integer`, `format`, `enum`). |
| Host authority & grants | `src/host/runner.ts` (`HostGrants`, `run()`) | **Reuse unchanged** | `allowedCapabilities`, `allowedEffects`, `maxActions`, `maxPayloadBytes`. |
| Resource accounting | `src/core/eval.ts` (`Tracker`, `Limits`) | **Reuse unchanged** | Fuel, allocations, call depth, action/payload caps; `PureEvalContext` for stdlib. |
| Diagnostics & spans | `src/core/types.ts` (`Diagnostic`, `Span`), `checker.ts` | **Small adaptation (layered)** | `diagnoseWithContract()` wraps `Diagnostic` with contract failure codes and conservative `RepairKind`. |
| `describe()` & `exportGbnf()` | `src/core/describe.ts` | **Reuse unchanged** | Pocket AI reference stays under 1,500 tokens (`1,216 o200k`). |
| Symbol inspection & patching | `src/core/inspect.ts` (`inspect`, `patchNode`) | **Reuse unchanged** | Revision-bound structural edits and offset-based node inspection. |
| Typed holes | `src/core/checker.ts` (`HoleInfo`) | **Reuse unchanged** | Expected-type propagation into `?hole` including `@` and `hold()`. |
| Source provenance | `src/core/eval.ts` (`ActionValue.sourceSpan`, `PlanSuccess.actionSpans`) | **Reuse unchanged** | Preserves expression spans across `plan()` and worker boundaries. |
| Worker execution & bundles | `exhibit/worker.ts`, `exhibit/lib/*`, `package.json` | **Reuse unchanged** | Added `./library` and `./library/docs` subpath exports without touching `src/runtime.ts`. |
| Unified semantic contracts, discovery, validation | `src/library/` (`contract.ts`, `registry.ts`, `discovery.ts`, `validate.ts`, `docs.ts`) | **Genuinely missing (implemented)** | Layered metadata (A/B/C), authority-aware discovery, contract validation. |
| Native Simon module syntax & import resolution | — | **Outside commission (`SIMON-LIBRARY-002`)** | `ModuleKind = "native_simon"` reserves the slot without adding syntax now. |

---

## 2. Unified Semantic Contract & Layered Economy

### 2.1 Three-Layer Metadata Model
1. **Layer A — Minimal Catalogue (`CatalogueModule`, `CatalogueEntry` in `src/library/contract.ts`):**
   - Stable `moduleId`, `version`, deterministic `digest` (`sha256` via `src/core/hash.ts`), `moduleKind` (`core_builtin | native_simon | host_pure | host_capability`), `symbolId` (`<moduleId>#<name>`), `symbolKind`, `signature`, `paramTypes`, `returnType`, `domains`, `roles`, and `authority`.
2. **Layer B — Semantic Contract (`SemanticContract` in `src/library/contract.ts`):**
   - Parameter meanings and constraints (derived from `CapabilityParam` where present), behavioural `guarantees`, `invariants`, `failureCodes`, quantitative `CostContract` (`kind`, `fuelFormula`, `allocationsFormula`, `outputBound`, `refusalConditions`, `measured`), and `CompositionProfile` (`pure`, `pipeFriendly`, `deterministic`).
3. **Layer C — Extended Documentation (`ExtendedDoc` in `src/library/docs.ts`):**
   - Optional human/AI explanations, composition notes, diagnostic hints, and `ExecutableExample` records. Exposed via separate `./library/docs` export so execution-only `runtime` and Layer A+B `library` never pay its bundle cost.

### 2.2 Authority & Availability Separation
Discovery resolves each symbol's `AvailabilityState` without ever mutating `CapabilityManifest` or `HostGrants`:
- `"loaded"` — active in current checker/evaluator (`core_builtin` or in `loadedLibraries`).
- `"available"` — exists in ecosystem (`host_pure` / `native_simon`), not yet loaded.
- `"permitted"` — `host_capability` present in active `manifest` AND granted in `HostGrants` (`allowedCapabilities` + `allowedEffects`).
- `"restricted"` — `host_capability` known, but missing `manifest` entry or `HostGrants` permission.
- `"unavailable"` — absent from active `manifest`.

### 2.3 Discovery & Diagnostic Guidance (`src/library/discovery.ts`)
- `listModules(filter?)` — compact Layer A summary per module with availability.
- `searchSymbols(query)` — deterministic, bounded (`limit` default 8) search that **prioritizes actual type compatibility** (`isAssignable` on `inputType`/`outputType`: `exact` > `assignable`) before domain/role/keyword relevance, with `symbolId` tie-breaking.
- `describeSymbol(symbolId, { docs? })` — returns Layer A+B by default; Layer C only when `docs` is explicitly supplied.
- `diagnoseWithContract(diagnostic, symbolName?)` — answers *what*, *where*, *why*, *expected*, and *next steps*, assigning a conservative `RepairKind` (`syntactic` | `type_valid` | `contract_validated` | `behaviour_preserving`, never claiming `behaviour_preserving` from static checks alone).

### 2.4 Validation Foundation (`src/library/validate.ts`)
`validateLibraryEcosystem()` (`simon doctor` foundation) verifies:
- Unique `moduleId` / `symbolId` and deterministic module digests.
- Zero signature/type drift against live `BUILTINS`, `PureLibrary[]`, and `CapabilityManifest[]`.
- Authority consistency (pure modules cannot claim capability authority; capability modules must require grants).
- Presence of `CostContract` on every symbol.
- Live `check()` (and optional `plan()`) verification of all Layer C `ExecutableExample` programs under only their declared libraries and capabilities.

---

## 3. Comparative Research Synthesis

| System | Licence / Provenance | Mechanism Studied | Disposition | Reasoning |
|---|---|---|---|---|
| **WebAssembly Component Model / WIT** | Apache-2.0 (Bytecode Alliance) | Explicit typed interfaces (`world` / `interface`) separating capability imports from pure computation | **Adapted** | Influenced `ModuleKind` (`host_pure` vs `host_capability`) and explicit authority declarations without adopting Wasm binary ABI. |
| **Unison** | MIT | Content-addressed definitions & stable hashes (`#hash`) | **Adapted** | Influenced deterministic `computeModuleDigest` (`sha256` over canonical signatures) and stable `symbolId`s; kept human-readable names as primary. |
| **CUE** | Apache-2.0 | Lattice-based constraints unified with types | **Adapted (lightweight)** | Influenced separating machine-checkable `ParamContract.constraints` from prose; rejected full lattice unification in core to keep checker tiny. |
| **Starlark** | BSD-3-Clause (Bazel) | Deterministic, bounded, non-Turing-complete embedded language with hermetic modules | **Aligned / Adopted** | Validates Simon's no-ambient-authority, no-unbounded-loops design and deterministic module loading. |
| **ML-family Modules (OCaml/SML)** | Various | Signature vs structure separation (`sig` vs `struct`) | **Adapted** | Influenced separating Layer A/B contracts from implementation storage ("unify the meaning, not necessarily the storage"). |
| **Racket** | MIT / Apache-2.0 | Multi-layer module metadata & `scribble` docs separated from runtime | **Adapted** | Influenced isolating Layer C (`./library/docs`) from runtime and core library bundles. |
| **AILANG** | Research / AI-first | Effect-typed, machine-readable diagnostics for LLM repair | **Adapted** | Influenced `ContractDiagnosticGuidance` and `RepairKind` hierarchy. |

---

## 4. `SIMON-MATH-003` Field Expression Trees Assessment

Reviewed `F:\Projects\simon-research-mathematics\research\mathematics\round3` (HEAD `a9590a4`, tested `4b2caa48929606876994112e0e8d696c37253371`, 12/12 tests passing):
- **Core Idea:** A validated 19-operator pure data tree (`parseField`, sorts `S|V2|V3`, `inputDim <= 4`, `depth <= 48`, `nodes <= 512`, finite constants, `warp` composition, SSA tape compilation with structural CSE, optional forward dual scalar gradient).
- **Semantic Contract Fit:**
  - Fits `host_pure` (`std.field`) cleanly without kernel syntax changes (`SimonValue` records/lists).
  - **Structured data & composition:** `ParamContract` can declare `depth <= 48`, `nodes <= 512`, and sort compatibility (`S|V2|V3`).
  - **Numerical domains & failures:** `CostContract.refusalConditions` maps directly to `NON_FINITE`, `DOMAIN` (e.g. `div` by zero, `smin k <= 0`), and `parseField` rejections (`["const", 1e999]`).
  - **Two-tier cost model:** Compilation (`tree -> SSA tape`) is `O(nodes)` with static instruction count `I`; evaluation over `P` points is `I * P` (preflightable before evaluation). Forward dual gradient is `<= inputDim` passes.
- **Recommendation:** Adopt in a future `std.field` pure library + optional host-side rasterizer/evaluator capability, keeping the 19-operator primitive vocabulary and exposing `sd_circle`/`sd_box`/`smin` as tree-building constructors. Do **not** implement during `SIMON-LIBRARY-001`.

---

## 5. Reference Application Fit: Glass ’78 & Toolglass

- **Glass ’78:** A modern fantasy home computer host can expose distinct `CapabilityManifest` modules (e.g. `cap.glass.video`, `cap.glass.audio4`, `cap.glass.input`) alongside pure libraries (`std.math`, `std.pattern`, `std.gfx`, `std.rand`). An AI agent can:
  1. Query `listModules()` to see which hardware capabilities are `permitted` vs `restricted`.
  2. Use `searchSymbols({ domain: "graphics", outputType: TYPE_ACTION })` to discover sprite/tile emitters without loading an entire manual.
  3. Query `describeSymbol(..., { docs })` only for the selected symbols, keeping context under ~500–700 tokens per symbol.
- **Toolglass:** Independent browser exhibits only bundle the specific `std/*` subpaths they use (`std.pattern` 3.3 KB gzip, `std.music` 2.5 KB gzip, `std.gfx` 2.6 KB gzip) and never need `src/library/docs.ts` at runtime, preserving worker isolation, `SharedClock`, `safe-dom`, and `AudioGate`.

---

## 6. Native Simon Module Projection & Portable Cartridge Boundary (`SIMON-LIBRARY-002`)

- **Implemented (`SIMON-LIBRARY-002`)**:
  - `projectNativeSimonModule(linkedOrChecked, meta?, overlays?)` in `src/library/registry.ts` projects exported types (aliases and closed variant constructors) and exported functions from a `LinkedModule` or linked `CheckedProgram` into `CatalogueModule` (`moduleKind: "native_simon"`) and `SemanticContract` entries. Private definitions are never exposed.
  - Exported variant types project individual constructor entries (`SymbolKind: "constructor"`, `outputType` = the variant type, plus `typeVariant` metadata in `inspect({ kind: "modules" })`), making constructors directly discoverable via `searchSymbols()`.
  - `diagnoseWithContract()` in `src/library/discovery.ts` covers `NON_EXHAUSTIVE_MATCH`, `UNREACHABLE_MATCH_CASE`, `UNKNOWN_CONSTRUCTOR`, `AMBIGUOUS_CONSTRUCTOR`, `MISSING_TYPE_CONTEXT`, and `PATTERN_TYPE_MISMATCH` with deterministic `why` and `repairConfidence` guidance.
  - Pure native modules report `authority: { kind: "pure", requiresGrant: false }`; capability-using native modules report `authority: { kind: "capability", requiresGrant: true }` with `requiredCapabilities` propagated from the linked module graph.
  - Native function costs default to `kind: "unmeasured"`, `measured: false` (`fuelFormula: "unknown (bounded by runtime maxFuel)"`) rather than fabricated static estimates.
  - `src/cli.ts` exposes `simon doctor` (`validateLibraryEcosystem()`) and `--module-dir` / `--module` offline resolution.
- **Future Portable Cartridge Boundary (`CARTRIDGE-001`, informed by `SIMON-GRAPHICS-006`)**:
  - A portable cartridge JSON bundle will package `source`, pinned `modules` (`moduleId`, `version`, `sourceDigest`, `interfaceDigest`), initial `state`, `seed`, bounded non-executable `assets`, `presentation`, `author`/`license`, requested `capabilities`, and `resources` limits.
  - The host validates integrity digests, path confinement, and resource bounds fail-closed before loading; cartridge declarations only *request* capabilities and never grant or escalate host permissions. Implementation is deferred to `CARTRIDGE-001`.
