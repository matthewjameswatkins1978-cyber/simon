# Research Foundations & Provenance (SIMON-001)

| Source | Mechanisms Investigated | Adopted in SIMON-001 | Rejected / Deferred | Fit & Implementation Cost |
|---|---|---|---|---|
| **Pepin** | Checker-derived semantic snapshots, typed holes, revision-bound node patching, structured diagnostics | Typed holes (`?name`), `valid`/`incomplete`/`invalid` states, `inspect()`, `patchNode()` with `sha256:` revision guard | Full incremental compiler, tagged unions, exhaustive match | High fit; ~80 LOC in `inspect.ts` + hole tracking in `checker.ts` |
| **Tethers** | Capability contracts, planning vs execution split, host-owned authority, fail-closed validation | Manifest contracts (`version`, `effect`, bounds), pure `plan()`, separate untrusted `run()` with pre-execution validation & `rolledBack: false` | Durable replay/trail store, stdio gate process | Core architectural spine; ~240 LOC in `src/host/` |
| **Toolglass (Tortoise)** | Bounded procedural turtle drawing, deterministic rendering, limit enforcement | `TURTLE_CAPABILITIES` + in-memory `createTurtleHost()` matching Tortoise geometry & limits | Sandboxed iframe DOM runner (host-specific) | Reference workload W1; zero coupling in `src/core/` |
| **Mog** | Compact AI-facing spec, explicit capability sandbox | Compact `describe()` (<1,000 BPE tokens) derived from runtime tables | Native QBE compilation | Confirmed small-spec viability |
| **ilo** | AI token economy & prefix/reference compactness | Measured BPE token counts (`o200k_base`, `cl100k_base`) for `describe()` & W1–W5 | Specialized shorthand symbols | Guided Candidate A vs B comparison |
| **X07 & Edict** | Canonical form, node-addressed editing, avoiding ambiguous syntax | `format()`, `patchNode()`, single effect mechanism | JSON-AST-only surface syntax | Textual syntax + node patching keeps human & AI readability |
| **AILANG** | Explicit effect tags, pure functional core | Explicit `effect` metadata on capabilities, pure evaluator | Algebraic effect handlers, Z3 SMT proofs | Too heavy for tiny embeddable kernel |
| **Hazel** | Typed incomplete programs | Hole expected-type & scope capture without cascading errors | Live evaluation around holes | Refusing execution on incomplete programs is safer for SIMON-001 |
| **Lua & Wren** | Lightweight embeddable interpreter architecture | Self-contained zero-dep interpreter & clean embedding API | Bytecode VM, mutable tables, coroutines | Bytecode VM deferred until profiling justifies it |
| **CEL & Starlark** | Restricted host-controlled deterministic computation | Non-recursive bounded evaluation, no ambient authority | Dynamic typing (Starlark) | Static checking catches AI errors before `plan()` |
| **Elm** | Immutable state transitions (`state + event -> next_state + actions`) | `on event(s, e) -> { state, actions }` | TEA runtime/virtual DOM | Cleanest fit for W3/W4 stateful workloads |
| **Scheme** | Small compositional core | Expression-oriented blocks, `map`/`filter`/`fold` | First-class closures, `call/cc`, macros | Named functions + `map_ctx` avoid closure complexity |
| **APL, J & K** | Expressive bulk list transformations | `map`, `filter`, `fold`, `range`, `repeat`, `flatten` | Implicit rank polymorphism | Explicit named combinators are clearer for modest models |
| **Joy & Forth** | Economical composition | Minimalist kernel philosophy | Concatenative stack syntax | Stack shuffling increases AI reasoning burden |
| **TidalCycles & Strudel** | Composable musical patterns | W2 pitch/time/velocity transformation workload | Continuous rational time streams | Discrete note action lists fit W2 cleanly |
| **Wasmtime & Erlang** | Resource metering & bounded execution | Fuel-metered AST/combinator evaluation + allocation/depth/size caps | Preemptive actor scheduler | Deterministic fuel + host Web Worker termination |
