# SIMON-TERRABAT-MATHS-METER — Receipt (Maths lane, `baby/maths-001`)

**Authority:** Matthew (via Lucy). **Job:** SIMON-TERRABAT-MATHS-METER, attempt 1.
**TerraBat finding:** all maths callable wrappers ignored `ctx`; 100 `maths.stats_quantile`
calls over a permuted 2000-element list reported fuel 2606 / alloc 2 under `maxFuel 3000`
while performing 100 copies and sorts (single call: 2012). Bounded per-call but repeated
work unaccounted.

## Fix

`src/baby/maths/callables.ts` — every one of the 16 wrappers now **precharges the evaluator
budget** through the existing `PureFnContext` (`burnFuel`/`alloc`), proportional to validated
input size, cell counts and iteration bounds, before the engine runs. No core ABI change:
`PureFnContext` is the existing interface; the evaluator already routed it to the budget
tracker (`core/eval.ts` `invokePureLibFn`).

Cost model (fuel ≈ elementary steps, matching the evaluator's own import metering;
allocations ≈ heap objects) — fulfils the `fuelFormula` each overlay already declared:

| Callable | Fuel | Alloc |
| --- | --- | --- |
| `stats_summarize` / `stats_quantile` | `16 + 2n + n·ceil(log2 n)` | `n + 8` / `n + 1` |
| `stats_percentiles` | sort fuel `+ 4p` | `n + p + 1` |
| `stats_histogram` | `16 + 4n + 4b` | `b + 4` |
| `stats_sample_uniform` / `_normal` | `16 + 4n` / `16 + 8n` | `n + 1` |
| `curves_resample` | `16 + 4m + 8c` | `2m + 3c + 4` |
| `predicates_orient2d` | `8` | `1` |
| `predicates_polygon_area` / `point_in_polygon` | `16 + 6m` / `16 + 8m` | `2` |
| `predicates_remove_degenerate_edges` | `16 + 4m` | `m + 2` |
| `poisson_disc_sample` | `32 + 4·cells + 24P + 2A` | `cells + P + 4` |
| `spring_trajectory` | `16 + 8s` | `2s + 8` |
| `gamut_map_oklch` | `64 + 24·32` (bisection ceiling) | `2` |
| `gamut_is_in_srgb` / `gamut_oklch_srgb` | `16` | `1` |

Key semantics:

- **Only in-range arguments meter.** An out-of-range argument meters 0 and falls through to
  the engine's own structured refusal (RANGE / BAD_INPUT / SIZE_LIMIT / ...) unchanged —
  metering never preempts an authoritative refusal and never throws `INVALID_METERING`
  (all charges integralised and non-negative).
- **Structured refusals on exhaustion** are the evaluator's existing `FUEL_EXHAUSTED` /
  `ALLOCATION_LIMIT`.
- **Direct trusted TypeScript behavior preserved:** the engine modules take no ctx and are
  unmetered; only the SIMON surface meters.
- Per-callable overlays carry the metering guarantee (universal, via the overlay factory).

## Evidence (observed)

TerraBat's exact shape (`on go(e: {values: list<num>})`, 100 distinct lets,
permuted 2000-element list):

| Scenario | Before | After |
| --- | --- | --- |
| 1 call, `maxFuel 3000` | ok=true, fuel 2012, alloc 2 | `FUEL_EXHAUSTED` (honest cost 28,023 — one 2000-element sort genuinely exceeds a 3000 budget) |
| 100 calls, `maxFuel 3000` | **ok=true, fuel 2606, alloc 2** (the gap) | `FUEL_EXHAUSTED` |
| 1 call, `maxFuel 40000` | ok=true (under-accounted) | ok=true, fuel 28,028, alloc 2,003 |
| 100 calls, `maxFuel 40000` | ok=true (under-accounted) | `FUEL_EXHAUSTED` at call 2 (54,045 > 40,000) |

Tests (`tests/baby_maths_metering.test.ts`, M1–M6):
- M1 repeated calls hit `FUEL_EXHAUSTED` while one succeeds; single-call fuel > 25k (the sort is accounted);
- M2 repeated calls hit `ALLOCATION_LIMIT` while one succeeds;
- M3 the valid default-budget examples plan unchanged (default `maxFuel 50000`);
- M4 direct trusted TS engine calls stay unmetered;
- M5 impl precharge is proportional (fuel ratio > 15× from n=100 → n=2000) and integrally safe;
- M6 out-of-range arguments meter nothing (≤ 16 fuel) and keep the engine's own refusal code.

Full suite: **708/708 pass** (`npm test`; 702 before + 6 new), `npm run build` clean.

## Known limits

- Poisson worst case (`maxAttempts = 1e6`) demands ~2M fuel — honest (the engine may do
  that many attempts); default-budget callers lower `maxAttempts` or raise `maxFuel` via
  plan limits.
- A single `stats_quantile` over a 2000-element list now costs ~28k of the default 50k
  budget: intentional — that is roughly what 2000 element-copies plus 22k comparisons cost.

## Pins

- Implementation + tests commit and this receipt commit: see `git log` on `baby/maths-001`;
  the verified pushed head is recorded in the `job/complete.v1` receipt to Lucy.
- Exact commands: `npm run build` (clean), `npm test` (**708/708**), probe script
  reproducing TerraBat's numbers (before: 2606/2/2012; after: table above).
