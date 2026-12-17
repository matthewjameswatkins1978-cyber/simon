# Simon

An experimental, tiny, embeddable, AI-first programming language kernel.

**Status:** Experimental kernel (`SIMON-001`). Not production-ready.

## What Simon Currently Implements

- **Zero-dependency core kernel** (`src/core/`): lexer, bounded recursive-descent/Pratt parser, bidirectional static type checker, static call-graph cycle detector, fuel-metered AST evaluator, typed holes (`?name`), revision-bound node patching, canonical formatter, GBNF exporter, and `describe()` pocket reference generator.
- **Immutable action values**: capability calls such as `turtle.turn(170)` construct frozen action values without executing side effects during planning.
- **Elm-inspired state transitions**: `on event(state, event) -> { state, actions }` and stateless `on event(event) -> list<action>` handlers.
- **Host capability boundary** (`src/host/`): manifest registry, independent untrusted-plan validator and sequential executor (`run`), and in-memory reference capabilities for Turtle graphics, music patterns, UI widgets, and data emission.
- **Surface syntax experiment** (`src/experiments/syntax_b.ts`): indentation-based Candidate B syntax lowering to the same `Program` AST and checked via the shared checker.
- **Six deterministic workloads & benchmark harness** (`examples/`, `benchmarks/`, `tests/`): W1–W6 verified against independent TypeScript oracles.

## What Simon Does Not Implement

- Production compiler, bytecode VM, WebAssembly or native backends.
- Package manager, full LSP/IDE, or Toolglass production integration.
- General mutation, unbounded loops, recursion, closures, classes, or ambient I/O.

## Quickstart

Requires Node.js >= 22 (tested on Node v24.19.0).

```bash
npm install
npm test
npm run bench
```

## Public API Overview

```ts
import {
  describe,
  check,
  inspect,
  patchNode,
  plan,
  REFERENCE_MANIFEST,
  createCombinedReferenceHost,
  run,
} from "./src/index.js";
```

See [docs/FOUNDING_DESIGN.md](docs/FOUNDING_DESIGN.md), [docs/SEMANTICS.md](docs/SEMANTICS.md), [docs/EXPERIMENTS.md](docs/EXPERIMENTS.md), and [docs/SIMON-001-RECEIPT.md](docs/SIMON-001-RECEIPT.md).

## Licensing

No software license has been applied yet. Public visibility does not grant an open-source license; licensing awaits Matthew Watkins's decision.
