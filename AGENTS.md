# AGENTS.md — Simon Repository Guide

## Core Invariants

1. **Zero runtime dependencies**: `package.json` must never have a `dependencies` field.
2. **Browser + Node purity**: `src/core/` and `src/host/` must never import `node:*` modules and must never use `eval`, `Function`, or dynamic code generation.
3. **Single source of truth**: Built-in signatures and `describe()` documentation derive from `src/core/builtins.ts` and the active `CapabilityManifest`.
4. **Host-owned authority**: `plan()` never executes side effects. The host (`src/host/runner.ts`) re-validates every proposed plan before executing action `0`.
5. **Licensing & provenance**: Simon is MIT-licensed (`LICENSE`, `Copyright (c) 2026 Matthew Watkins`, `"license": "MIT"` in `package.json`). Do not add third-party code without verifying license compatibility and preserving upstream notices.
6. **Evidence over claims**: Only report test counts, LOC, bundle sizes, and token counts directly observed from `npm test` and `npm run bench`.

## Commands

- `npm run build` — compile TypeScript (`tsc`)
- `npm test` — build and run all automated tests (`node --test dist/tests/*.test.js`)
- `npm run bench` — build and run footprint, BPE token, and execution benchmarks

## Current Creative Commission (18 December 2026)

Read [SIMON-BABY-001](docs/SIMON-BABY-001.md) and [assignment #4](https://github.com/matthewjameswatkins1978-cyber/simon/issues/4) before creative-library changes. Audit reuse and propose gated work first; preserve the accepted CREATIVE-002B baseline and the invariants above. Baby Sound, Baby Graphics, Baby Maths and Baby Connect are optional composable façades, not a core-language rewrite. No implementation of advanced scope before design acceptance.
