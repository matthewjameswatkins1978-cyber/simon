# SIMON-004 — Independent Review Repair Receipt (F01–F05)

**Branch:** `simon-004/language-foundation`  
**Inspected Baseline SHA:** `cd758327052e43ca1e51fd3f4ccf82c36b9495c0`  
**F01–F03 Repair Commit:** `1308be04939c0397818fe73ed4423380075252ae`  
**F04–F05 Repair Commit:** `9f84c477b65ae6bf73e93dfc83359c9bf888c157`  
**Receipt Commit:** HEAD of `simon-004/language-foundation` (not merged to `main`; `main` remains at `8e17c51fe07ce7e2bd64d1785ea44238e366b12a`)  
**Prior Receipt Retained:** `docs/SIMON-004-RECEIPT.md`

---

## 1. Finding Dispositions (F01–F05)

| ID | Finding | Disposition | Key Changes & Reproducer Verification |
|---|---|---|---|
| **F01** | Pipeline hygiene / typed holes | **RESOLVED** | Removed synthetic `__pipe_${expr.id}` scope bindings and AST ID reuse in `src/core/checker.ts` (`checkBuiltinCall` / `PipeExpr`) and `src/core/eval.ts` (`evalBuiltin` / `PipeExpr`) via `pipedFirst` pre-typed / pre-evaluated first-arg passing. Propagated first-parameter expected types to LHS `?hole` across user functions, pure libraries, and builtins (including combinators). Verified: `let __pipe_<id> = 99; 1 \|> max(__pipe_<id>)` returns `99`; `inspect()` reports `NumLit`; `?input \|> id()` reports `expectedType: "num"`. |
| **F02** | Formatter precedence, escapes & GBNF | **RESOLVED** | Updated `src/core/format.ts` with precedence-aware parenthesization for `PipeExpr`, `IfExpr`, `UnaryExpr`, `FieldAccess`, and `BinaryExpr`, plus `formatTextLit()` aligned with `src/core/lexer.ts` (`\u0008`, `\u000c`, control chars). Updated `exportGbnf()` in `src/core/describe.ts` to exclude capability calls from `pipe-target`, allow nested unary ops, match `IfExpr` primary placement, and exclude empty `{ ..s, }`, with an explicit syntax-only disclaimer. Verified: `(1 \|> id()) + 2` -> `3`, `(1 \|> box()).v` -> `1`, `-(1 \|> add1())` -> `-2`, and `\u0008`/`\u000c` strings round-trip identically. |
| **F03** | PureLibrary boundary & stdlib numerics | **RESOLVED** | Hardened `src/core/data.ts` (`NON_FINITE_NUMBER` on non-finite numbers, `onAlloc` container hook, defense-in-depth finite check in `exportBoundedJsonWithBudget`) and `src/core/eval.ts` (validated non-negative integer metering in `Tracker`, full `snapshotPlainValue` validation of `PureLibrary` returns). Hardened `src/stdlib/{text,math,rand,gfx,music}.ts` with preflight output bounds, proportional fuel, safe-integer checks, finite checks on matrix/trig intermediates, and `music.scale_degree_edo`. Verified: `gfx.mat_rotate(1e308)`, `gfx.mat_scale(1e308,1) \|> ...`, `rand.int(42, -1e308, 1e308)`, and `music.step_to_hz(100000, "12-edo")` all fail cleanly; custom `PureLibrary` contract/metering/DAG probes fail with zero emitted actions. |
| **F04** | Cross-media coherence, single source & lifecycle | **RESOLVED** | Updated `examples/exhibit_cross_media.simon` so one transformed Euclidean pattern `pat` drives geometry, music (explicit onset/rest policy on the rational beat clock), and animation keyframes (`scale`, `radius`, `rotation`, `color`). Removed duplicated `DEFAULT_SOURCE` from `exhibit/demo.ts`; added `scripts/build-exhibit.mjs` (`npm run build:exhibit`) to bundle `examples/exhibit_cross_media.simon` directly and regenerate `exhibit/evidence/motif_base.svg` and `motif_transformed.svg`. Implemented bounded `requestAnimationFrame` keyframe interpolation (`evaluateKeyframeAtBeat`) and single-session Web Audio cancellation/cleanup in `exhibit/demo.ts` and `exhibit/index.html`. Verified via unconfounded single-parameter oracles in `tests/exhibit.test.ts` and live browser DOM check. |
| **F05** | SVG attribute safety & DOM rendering | **RESOLVED** | Added `format?: "hex_color"` to `CapabilityParam` (`src/core/types.ts`, `src/core/data.ts`, `src/core/describe.ts`) and enforced strict `#rrggbb` + XML attribute escaping in `src/host/exhibit-capabilities.ts` (`gfx.segment`, `anim.keyframe`, `toSvg()`). Replaced `innerHTML` in `exhibit/demo.ts` with `document.createElementNS` SVG DOM construction. Verified: `'a" b="c'`, `'<script>'`, `'red'`, `'#fff'`, `'#gggggg'` fail at `check()`, `plan()`, and forged `run()` with zero host mutation. |

---

## 2. Verification & Reproduction Commands

```bash
npm run build:exhibit
npm test
npm run bench
npm run eval:models
```

- **`npm run build:exhibit`**: exited `0`; regenerated `exhibit/demo.bundle.js`, `exhibit/evidence/motif_base.svg`, and `exhibit/evidence/motif_transformed.svg`.
- **`npm test`**: **63/63 tests passed**, 0 failed, 0 skipped (`node --test dist/tests/*.test.js`).
- **`npm run eval:models`**: `PENDING_MODEL_ACCESS` (API keys detected in environment, paid inference disabled by default; no local/Bertha endpoint configured).
- **Hygiene & invariants**:
  - `package.json`: zero `dependencies`, `"license": "MIT"`.
  - Zero `node:*`, `eval`, or `Function` in `src/core/`, `src/host/`, `src/stdlib/`, `src/runtime*.ts`, `src/core-host.ts`, `src/index.ts`.
  - Zero local machine paths (`Matmus`, `F:\Projects`, `C:\Users`) in tracked files.
  - `main` (`8e17c51fe07ce7e2bd64d1785ea44238e366b12a`) and all `research/*` branches/worktrees untouched.

---

## 3. Before-and-After Measurements (`npm run bench`)

| Artifact / Metric | Pre-Repair (`cd75832`) | Post-Repair (`9f84c47`) | Delta |
|---|---:|---:|---:|
| `runtime` (gzip) | 18,490 B | **18,873 B** | +383 B |
| `runtimeHost` (gzip) | 20,023 B | **20,394 B** | +371 B |
| `core` (gzip) | — | **22,243 B** | — |
| `coreHost` (gzip) | 23,014 B | **23,777 B** | +763 B |
| `treeShakenCheckPlanRun` (gzip) | 19,494 B | **19,866 B** | +372 B |
| `stdlibAll` (gzip) | 4,988 B | **5,621 B** | +633 B |
| `batteriesIncluded` (gzip) | 25,002 B | **25,877 B** | +875 B |
| `capabilities` (gzip) | — | **1,927 B** | — |
| `describe()` pocket ref | 1,158 o200k tokens | **1,158 o200k tokens** | 0 |
| W1–W5 A+ source tokens | 1,249 o200k (A) / 1,155 (B) | **1,249 o200k (A) / 1,155 (B)** | 0 |

> [!IMPORTANT]
> **Owner Budget Decision Needed:** `runtimeHost` is **20,394 B gzip** (+394 B above the 20,000 B decimal target, while `treeShakenCheckPlanRun` is **19,866 B** and `runtime` is **18,873 B**). The +371 B growth in `runtimeHost` comes directly from F01–F03/F05 security and correctness hardening (`snapshotPlainValue` pure-library validation, formatter precedence/escaping, `#rrggbb` validation). No unapproved budget waiver is claimed; Matthew's decision is requested on whether to accept ~20.4 KB gzip for `runtimeHost` or trim/split optional features further.

---

## 4. Browser Exhibit Verification (Observed Facts Only)

Served `exhibit/` on `http://127.0.0.1:4179/` and verified via the browser automation agent (`BROWSER_HOST_FACTS` confirmed `visited_origins: http://127.0.0.1:4179`, `blocked_origins: none`):
- **Console / page errors**: `0` across all interactions.
- **Initial render**: `#status` = `"status=ok | segments=5 | tones=5 | keyframes=8 | fuel=1668"`; 5 `<line>` elements; 1 `#anim-cursor` with initial `transform="translate(56.00, 0.00) rotate(45.0) scale(1.35)"`.
- **Playback animation**: 300 ms after clicking `#play-btn`, `data-playback-state="playing"`, `data-active-sessions="1"`, `data-anim-frames="52"`, `data-anim-beat="1.584"`, `#anim-cursor` `transform="translate(-22.35, 12.94) rotate(150.1) scale(0.72)"`.
- **Single-session & Stop**: rapid double-click on `#play-btn` kept `data-active-sessions="1"`; clicking `#stop-btn` reset `data-active-sessions="0"` and `data-playback-state="stopped"`.
- **Zero-hit policy**: setting `#hits` to `"0"` updated `#status` to `"status=ok | segments=0 | tones=0 | keyframes=8 | fuel=1113"`.
- **Audio limitation**: Web Audio oscillator nodes were scheduled by `demo.ts` without console errors, **but acoustic audio output was not heard or verified by this environment**.

---

## 5. Remaining Scope & Next Step

- **Simon-P syntax delta** (`docs/SIMON-004-SIMON-P-SYNTAX-DELTA.md`): remains staged and unimplemented until Lucy independently reviews and accepts these F01–F05 repairs.
- **Live model evaluation**: remains `PENDING_MODEL_ACCESS` pending local/Bertha endpoint or explicit paid-API authorization.
- **Merge gate**: Do NOT merge `simon-004/language-foundation` to `main` until Lucy accepts the repairs and Matthew confirms the bundle-budget disposition.
