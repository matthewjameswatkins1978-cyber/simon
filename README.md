# Simon

An ultra-modern Lisp in philosophy, designed for artificial intelligence, with multimedia batteries included.

**Status:** Experimental kernel (`SIMON-002`). MIT-licensed (`LICENSE`). Not yet production-ready.

## What Simon Currently Implements

- **Zero-dependency core kernel** (`src/core/`): lexer, bounded parser, bidirectional static type checker, static call-graph cycle detector, fuel-metered AST evaluator, unified bounded plain-data boundary (`data.ts`), typed holes (`?name`), revision-bound node patching (`patchNode`), canonical formatter, GBNF exporter, and `describe()` pocket reference generator.
- **Immutable action values**: capability calls construct frozen action values without executing side effects during planning.
- **Elm-inspired state transitions**: `on event(state, event) -> { state, actions }` and stateless `on event(event) -> list<action>` handlers.
- **Hardened host capability boundary** (`src/host/`): manifest registry, incremental payload byte accounting, deep-frozen argument snapshots, per-action generation checks, explicit `runJson()` boundary, and in-memory reference capabilities for Turtle, Music, UI, and Data.
- **Language & composition experiments** (`src/experiments/`): Candidate B (indentation-based), Candidate C (S-expression), and a Lisp-inspired composition spike (`|>`, record shorthand, record update, cross-media pattern prototype).
- **Workloads, audit regressions & SIMON-003 harness** (`examples/`, `benchmarks/`, `tests/`): W1–W6 verified against independent TypeScript oracles, F01–F05 audit regression tests, and contamination-free SIMON-003 evaluation suite.

## Quickstart

Requires Node.js >= 22 (tested on Node v24.19.0).

```bash
npm install
npm test
npm run bench
```

## Documentation

- [Founding Design](docs/FOUNDING_DESIGN.md)
- [Experimental Semantics](docs/SEMANTICS.md)
- [Multimedia Architecture](docs/MULTIMEDIA_ARCHITECTURE.md)
- [Research Provenance](docs/RESEARCH.md)
- [Architectural Decisions](docs/DECISIONS.md)
- [Experimental Measurements](docs/EXPERIMENTS.md)
- [SIMON-001 Receipt](docs/SIMON-001-RECEIPT.md) · [SIMON-002 Receipt](docs/SIMON-002-RECEIPT.md)

## License

MIT License — `Copyright (c) 2026 Matthew Watkins`. See [LICENSE](LICENSE).
