# Experimental Measurements (SIMON-001 & SIMON-002)

All measurements below were produced by running `npm test` and `npm run bench`.

## 1. Source & Bundle Footprint (Before vs After SIMON-002)

| Metric | SIMON-001 (`0addfdb`) | SIMON-002 | Delta |
|---|---:|---:|---:|
| `src/core/checker.ts` meaningful LOC | 827 | 669 | -158 (-19.1%) |
| `src/core/eval.ts` meaningful LOC | 593 | 513 | -80 (-13.5%) |
| `src/core/data.ts` meaningful LOC | — | 314 | +314 (shared boundary) |
| Total `src/core/` meaningful LOC | 2,974 | 3,091 | +117 |
| `src/host/` meaningful LOC | 572 | 618 | +46 |
| `src/experiments/` meaningful LOC | 488 | 1,060 | +572 (S-expr + Lisp spike) |
| Runtime-only bundle (`check+plan`) gzip | — | **15,431 B** | (< 20 KB) |
| Core bundle (`src/core/index.ts`) gzip / brotli | 16,900 B / 14,753 B | **18,274 B / 15,935 B** | +1,374 B gzip (< 20 KB) |
| Core+Host bundle (`src/index.ts`) gzip / brotli | 19,639 B / 17,186 B | **21,028 B / 18,368 B** | +1,389 B gzip |
| Runtime dependencies | 0 | 0 | 0 |

## 2. AI Pocket Reference (`describe()`) BPE Token Size

| Context | Chars | `o200k_base` tokens | `cl100k_base` tokens |
|---|---:|---:|---:|
| Full reference manifest (11 capabilities) | 2,904 | 946 | 940 |
| Turtle-only manifest (5 capabilities) | 2,387 | 773 | 767 |

## 3. Fair Workload Token Comparison (`o200k_base`, W1–W5)

| Workload | Simon A (type / body) | Simon B | Cand. C (S-expr) | Lisp-Spike | Untyped JS | Validated JS |
|---|---:|---:|---:|---:|---:|---:|
| W1 (Turtle star) | 112 (0 / 97) | 91 | 100 | 89 | 118 | 163 |
| W2 (Music pattern) | 198 (33 / 150) | 180 | 178 | 144 | 111 | 204 |
| W3 (Stateful counter) | 242 (28 / 198) | 213 | 216 | 189 | 197 | 262 |
| W4 (Oscillator) | 326 (38 / 277) | 321 | 324 | 265 | 198 | 299 |
| W5 (Data summary) | 371 (45 / 314) | 350 | 355 | 318 | 208 | 282 |
| **Total (W1–W5)** | **1,249** | **1,155** | **1,173** | **1,005** | **832** | **1,210** |

**Key findings**:
- **Type contracts vs body**: Explicit `type` declarations account for 144 tokens (11.5%) of Simon A's total.
- **Lisp composition spike** (`|>`, `{ state, actions }`, `{ ..s, count: c }`): **1,005 tokens** (-19.5% vs Simon A, -16.9% vs Validated-boundary JS at 1,210 tokens, and +20.8% vs Untyped JS at 832 tokens).
- **Cross-media pattern prototype**: 1 shared numeric pattern (`[0, 2, 1, 3]`) produced 16 Turtle actions, 8 Music actions, and 8 Animation keyframes.

## 4. Pending Model-Dependent Measurements (SIMON-003)

Live LLM generation, comprehension, modification, and repair trials (frontier model + local Bertha model) remain **PENDING_MODEL_ACCESS** because no live model endpoint is configured in this environment. The contamination-free 10-task suite (`benchmarks/eval_tasks.ts`) and bounded repair harness (`benchmarks/harness.ts`) are ready for SIMON-003.
