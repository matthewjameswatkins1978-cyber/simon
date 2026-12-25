# SIMON-TERRABAT-MATHS-NUMERIC — Receipt (Maths lane, `baby/maths-001`)

**Authority:** Matthew (via Lucy). **Job:** SIMON-TERRABAT-MATHS-NUMERIC, attempt 1.
**Base:** successor of `94ac068` (SIMON-TERRABAT-MATHS-METER).

## Defects (reproduced exactly as reported, before fix)

1. **`maths.poisson_disc_sample` separation underflow.** `w = h = 1e-200`, `minDistance = 5e-201`:
   observed **accepted = 100** points with minimum pairwise `Math.hypot` distance **3.84e-203** —
   below `minDistance`, silently violating the documented `>= minDistance` guarantee.
   Root cause: `r2 = minDistance * minDistance` underflows to **0** (and `isFin(0)` passes), so
   `dx*dx + dy*dy < r2` can never fire. Attempting 100 points in a 1e-200 square with r = 5e-201
   is geometrically impossible (packing bound is ~4-9).
2. **`stats.histogram` span overflow loses an observation.** values `[-1e308, 0, 8e307, 1e308]`,
   `bins = 4`, `lo = -1e308`, `hi = 1e308`: observed counts `[2, 0, 0, 1]` = **3 of 4** — the
   8e307 observation was silently dropped. Root cause: `span = hi - lo` overflows to `Infinity`,
   `(v - lo)` overflows too, the bin index becomes `Inf/Inf = NaN`, and the count vanishes —
   violating the documented "counted, not dropped" contract.

## Fixes (scale-safe; normal behavior bit-identical)

- **`src/baby/maths/poisson.ts`:** when `r2` has underflowed to 0, `fits` compares with
  scale-safe `Math.hypot(dx, dy) < minDistance`; normal scales keep the exact squared path
  (zero behavior change away from the degenerate case).
- **`src/baby/maths/stats.ts`:** when `v - lo` or `span` is non-finite, the bin index falls
  back to a normalised form that cannot overflow — `t = (v/s - lo/s) / (hi/s - lo/s)` with
  `s = max(|lo|, |hi|)` — plus a non-finite-index guard so every in-range value lands in
  exactly one bin. Normal inputs keep the original expression bit-identically.

Chosen "scale-safe" over "structured refusal" in both cases: the inputs are finite and
in-range; refusing valid work would be worse than handling it correctly.

## Evidence (observed)

| Scenario | Before | After |
| --- | --- | --- |
| poisson 1e-200/5e-201 | accepted **100**, min pairwise **3.84e-203** (violation) | accepted **4**, min pairwise **5.07e-201** >= r, exhausted=false (frontier emptied naturally) |
| histogram ±1e308 span | counts **[2,0,0,1]** = 3/4 (observation lost) | counts **[1,0,1,2]** = **4/4** conserved (scale-safe binning: -1e308→bin0, 0→bin2, 8e307→bin3, 1e308→bin3) |

Tests (`tests/baby_maths_numeric.test.ts`, N1–N5, **genuine check/plan**):
- N1 pairwise-hypot regression through the SIMON surface: all pairs >= minDistance at underflow
  scale, packing bounded (< 100), wrapper agrees with the direct engine. **Red before fix**
  (accepted 100), green after.
- N2 conservation regression through the SIMON surface: `counts + under + over == 4`, exact
  scale-safe bins. Red before fix (3 of 4), green after.
- N3 meter accounting preserved: plan `fuelUsed` still meets the precharge floors
  (poisson >= 32 + 4*9 + 24*100 + 2*5000; histogram >= 16 + 4*4 + 4*4).
- N4 normal behavior preserved: normal-scale plan replays bit-identically, stays dense,
  matches the direct engine; normal histogram binning unchanged (`[1..4]` into 2 bins = [2, 2]).
- N5 conservation across mixed extreme/normal cases (±MAX_VALUE, subnormal spans).

Full suite: **713/713 pass** (`npm test`; 708 before + 5 new), `npm run build` clean.
Normal-behavior preservation is structural: both fixes branch only on the degenerate
condition (`r2 === 0` / non-finite difference), leaving the original arithmetic untouched
elsewhere — and the pre-existing PD/stats suites stay green.

## Known limits

- Poisson at subnormal-but-nonzero `r2` (minDistance ~1e-162) retains the squared path;
  a pair within one ulp of `minDistance` could in principle round the wrong way at that
  scale. The assigned case (`r2 == 0`) is fully fixed; this residual corner is ulp-scale.
- The scale-safe histogram fallback may place a value within one ulp of a bin edge one bin
  away from the naive formula; normal spans are bit-identical.

## Pins

- Implementation + tests commit and receipt commit: `git log` on `baby/maths-001`;
  the verified pushed head is in the `job/complete.v1` receipt to Lucy and the Mummy handoff.
- Commands: `npm run build` (clean), `npm test` (**713/713**), bug-probe script
  (before/after table above).
