# Architectural Decisions (SIMON-001 & SIMON-002)

1. **Explicit `fn` signatures + inferred `let` bindings**: Function and handler parameters/returns require type annotations so `check()` provides exact diagnostics and `describe()`/signatures stay unambiguous, while local `let` bindings infer their types to save tokens.
2. **Named functions + `map_ctx` / `filter_ctx` instead of closures**: Avoids closure environment capture, simplifies static 3-color DFS recursion checking, and lets combinators pass extra context records cleanly.
3. **Distinct `++` operator for text concatenation**: Keeps `+` strictly numeric (`num + num -> num`) with zero implicit coercion.
4. **Unforgeable `unit` and `action` tags + null-prototype records**: Using `__simon` as a reserved/forbidden key makes `UNIT_VALUE` and `ActionValue` impossible to forge from Simon literals or external JSON inputs, while keeping records as plain frozen null-prototype objects.
5. **Shared `Program` AST and `checkAst()` for Candidate A, B, and C**: Brace-delimited Candidate A, indentation-based Candidate B, and S-expression Candidate C all lower to the exact same AST and share 100% of type checking and evaluation.
6. **Zero-dependency pure-TypeScript SHA-256**: Implemented FIPS 180-4 SHA-256 in `src/core/hash.ts` using `TextEncoder` so `checked.revision` works synchronously in both browsers and Node without `node:crypto`.
7. **Honest LOC reporting alongside <20 KB compressed core bundle**: `src/core/` is 3,091 meaningful lines (2,974 in SIMON-001), while the minified browser bundle of `src/core` is 18,274 B gzipped (15,431 B for runtime-only `check+plan`). We chose clarity, unified validation, and safety over artificial line-compression.
8. **Unified bounded plain-data boundary (`src/core/data.ts`)**: Consolidated duplicated validation, constraint checking, accessor/cycle rejection, incremental byte accounting, and DAG-safe export into one shared module used by `checker.ts`, `eval.ts`, and `host/runner.ts`.
9. **WeakSet `CheckedProgram` authenticity (`VALID_CHECKED_PROGRAMS`)**: `plan()` and `patchNode()` verify that a `CheckedProgram` originated from `check()`/`checkAst()` rather than a forged object literal.
10. **Per-action generation check by default (`before_each_action`)**: `run()` checks `expectedGeneration` before each action `i`, stopping before stale actions with honest partial-execution reporting (`rolledBack: false`).
11. **Isolated Lisp composition spike & S-expr Candidate C**: Kept `|>`, record shorthand, `{ ..r, k: v }`, cross-media patterns, and S-expressions in `src/experiments/` pending SIMON-003 live model trials before freezing a canonical syntax.
12. **MIT License**: Adopted the MIT License (`Copyright (c) 2026 Matthew Watkins`) with Matthew's approval.
