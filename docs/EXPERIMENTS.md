# SIMON-001 Experimental Measurements

All measurements below were produced by running `npm test` and `npm run bench` on the committed implementation.

## 1. Source & Bundle Footprint

- **Core (`src/core/`)**: 2,974 meaningful LOC (3,201 total lines across 11 files).
  - `checker.ts`: 827 | `eval.ts`: 593 | `parser.ts`: 500 | `types.ts`: 366 | `lexer.ts`: 287 | `describe.ts`: 88 | `inspect.ts`: 81 | `format.ts`: 69 | `index.ts`: 66 | `hash.ts`: 61 | `builtins.ts`: 36.
- **Host (`src/host/`)**: 572 meaningful LOC.
- **Experiments (`src/experiments/`)**: 488 meaningful LOC.
- **Browser bundle (`esbuild` minified ESM, `platform: "browser"`)**:
  - `src/core/index.ts` alone: **55,464 B** minified | **16,900 B** gzip (level 9) | **14,753 B** brotli.
  - `src/core` + `src/host` (`src/index.ts`): **65,225 B** minified | **19,639 B** gzip (level 9) | **17,186 B** brotli.
- **Runtime dependencies**: **0** (`package.json` has no `dependencies` field).

## 2. AI Pocket Reference (`describe()`) BPE Token Size

| Context | Chars | `o200k_base` tokens | `cl100k_base` tokens |
|---|---:|---:|---:|
| Full reference manifest (11 capabilities) | 2,904 | 946 | 940 |
| Turtle-only manifest (5 capabilities) | 2,387 | 773 | 767 |

Both are well under the 1,500-token target.

## 3. Workloads W1–W5: Token & Execution Comparison

| Workload | Simon A (`o200k` / chars) | Simon B (`o200k` / chars) | Idiomatic JS (`o200k` / chars) | Median `plan()` (ms) | Fuel | Allocs | Actions |
|---|---:|---:|---:|---:|---:|---:|---:|
| W1 (Turtle star, 36 steps) | 112 / 354 | 91 / 287 | 118 / 374 | 0.1130 | 702 | 116 | 74 |
| W2 (Music pattern, 8 notes) | 198 / 640 | 180 / 564 | 111 / 376 | 0.1194 | 262 | 23 | 9 |
| W3 (Stateful counter) | 242 / 781 | 213 / 683 | 197 / 659 | 0.0321 | 67 | 9 | 4 |
| W4 (Oscillator, 50 steps) | 326 / 996 | 321 / 952 | 198 / 579 | 0.1859 | 2,546 | 60 | 2 |
| W5 (Data summary, 8 items) | 371 / 1,260 | 350 / 1,161 | 208 / 705 | 0.1420 | 378 | 40 | 2 |

Diagnostic payload for a single type error: **63** `o200k_base` tokens (**61** `cl100k_base`).

## 4. Iteration Style Comparison on W2

| Style | `o200k_base` tokens | Fuel used | Allocations |
|---|---:|---:|---:|
| Simon `map_ctx` | 198 | 262 | 23 |
| Simon `fold` + `concat` | 185 | 351 | 45 |
| Idiomatic JS `for` loop | 111 | N/A | N/A |

`fold` + `concat` saves 13 tokens compared to `map_ctx` with a separate `type Transform` alias, but consumes 34% more fuel and ~2x allocations because `concat` copies the accumulator list on every iteration.

## 5. Pending Model-Dependent Measurements

Live LLM generation and repair benchmarks (frontier model + local model / Bertha) are **PENDING_MODEL_ACCESS** because no live model endpoint is configured in this environment. The deterministic fixture suite, independent oracles, JS baselines, and `ModelAdapter` benchmark harness (`benchmarks/harness.ts`) are ready to run once a model endpoint is attached.
