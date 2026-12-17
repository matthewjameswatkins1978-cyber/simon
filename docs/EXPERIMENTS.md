# Experimental Measurements (SIMON-001, SIMON-002 & SIMON-003)

All measurements below were produced by running `npm test` and `npm run bench`.

## 1. Modular Packaging & Bundle Footprint (SIMON-003)

Measured via `esbuild` (`platform: "browser"`, `format: "esm"`, `bundle: true`) + `zlib.gzipSync` (level 9) + `zlib.brotliCompressSync`:

| Distribution / Entry Point | Raw (B) | Minified (B) | Gzip (B) | Brotli (B) |
|---|---:|---:|---:|---:|
| `simon-lang/runtime` (`src/runtime.ts`) | 90,102 | 50,264 | **15,622** | 13,615 |
| `simon-lang/runtime-host` (`src/runtime-host.ts`) | 99,771 | 55,850 | **17,142** | 14,940 |
| `simon-lang/core` (`src/core/index.ts`) | 100,140 | 57,465 | **18,274** | 15,935 |
| `simon-lang/core-host` (`src/core-host.ts`) | 109,809 | 63,052 | **19,762** | 17,251 |
| `simon-lang/capabilities` (`src/host/reference-capabilities.ts`) | 8,319 | 4,974 | **1,927** | 1,690 |
| `simon-lang` batteries-included (`src/index.ts`) | 116,336 | 66,917 | **21,028** | 18,368 |
| Tree-shaken `{ check, plan, run }` from `src/index.ts` | — | 54,238 | **16,616** | 14,483 |

Separating reference capabilities (`simon-lang/capabilities`) from minimal Core + Host (`simon-lang/core-host`) brings Core + Host to **19,762 B gzipped** (< 20 KB target).

## 2. AI Pocket Reference (`describe()`) BPE Token Size

| Context | Chars | `o200k_base` tokens | `cl100k_base` tokens |
|---|---:|---:|---:|
| Full reference manifest (11 capabilities) | 2,904 | 946 | 940 |
| Turtle-only manifest (5 capabilities) | 2,387 | 773 | 767 |

## 3. Seven-Representation Workload Token Comparison (`o200k_base`, W1–W5)

| Workload | Simon A | Simon B | Cand. C (S-expr) | Lisp-Spike | Cand. D (IR JSON) | Untyped JS | Validated JS |
|---|---:|---:|---:|---:|---:|---:|---:|
| W1 (Turtle star) | 112 | 91 | 100 | 89 | 179 | 118 | 163 |
| W2 (Music pattern) | 198 | 180 | 178 | 144 | 300 | 111 | 204 |
| W3 (Stateful counter) | 242 | 213 | 216 | 189 | 374 | 197 | 262 |
| W4 (Oscillator) | 326 | 321 | 324 | 265 | 513 | 198 | 299 |
| W5 (Data summary) | 371 | 350 | 355 | 318 | 562 | 208 | 282 |
| **Total (W1–W5)** | **1,249** | **1,155** | **1,173** | **1,005** | **1,928** | **832** | **1,210** |

**Observations**:
- **Simon IR (Candidate D)** eliminates parsing ambiguity and lowers cleanly to `Program`, but raw JSON syntax consumes **1,928 tokens** (+54% over Simon A, +92% over Lisp-Spike).
- **Lisp-Spike** (`|>`, record shorthand, `{ ..s, k: v }`) remains the most token-compact Simon representation at **1,005 tokens** (-19.5% vs Simon A, -16.9% vs Validated JS).
- **Semantic patching vs full regeneration** (`runSemanticWorkflowDemo`): repairing `?angle` in W6 via `fillHole` emits **3 chars** vs **257 chars** for full-source regeneration.

## 4. Live Model Trials (`SIMON-003`)

Live model trials are **PENDING_MODEL_ACCESS** in this session:
- Local endpoints (`SIMON_LOCAL_URL`, `OLLAMA_HOST`, `BERTHA_URL`): none configured.
- Paid API keys (`OPENAI_API_KEY`, `GEMINI_API_KEY`, `NEBIUS_API_KEY`): present in environment, but metered API inference is disabled by default (not authorized without explicit `--allow-paid`).
- Run `npm run eval:models -- --local-url <url> --model <id> --trials 3` when Bertha/local model access is available.
