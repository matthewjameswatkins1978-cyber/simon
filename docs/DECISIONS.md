# Architectural Decisions (SIMON-001)

1. **Explicit `fn` signatures + inferred `let` bindings**: Function and handler parameters/returns require type annotations so `check()` provides exact diagnostics and `describe()`/signatures stay unambiguous, while local `let` bindings infer their types to save tokens.
2. **Named functions + `map_ctx` / `filter_ctx` instead of closures**: Avoids closure environment capture, simplifies static 3-color DFS recursion checking, and lets combinators pass extra context records cleanly.
3. **Distinct `++` operator for text concatenation**: Keeps `+` strictly numeric (`num + num -> num`) with zero implicit coercion.
4. **Unforgeable `unit` and `action` tags + null-prototype records**: Using `__simon` as a reserved/forbidden key makes `UNIT_VALUE` and `ActionValue` impossible to forge from Simon literals or external JSON inputs, while keeping records as plain frozen null-prototype objects.
5. **Shared `Program` AST and `checkAst()` for Candidate A & Candidate B**: Both brace-delimited Candidate A and indentation-based Candidate B lower to the exact same AST and share 100% of type checking and evaluation.
6. **Zero-dependency pure-TypeScript SHA-256**: Implemented FIPS 180-4 SHA-256 in `src/core/hash.ts` using `TextEncoder` so `checked.revision` works synchronously in both browsers and Node without `node:crypto`.
7. **Honest LOC reporting alongside <20 KB compressed bundle**: `src/core/` is 2,974 meaningful lines (higher than the 600–1,200 aspiration due to thorough validation, diagnostics, and pure SHA-256), while the minified browser bundle is 16,900 B gzipped (14,753 B brotli). We chose clarity and safety over artificial line-compression.
