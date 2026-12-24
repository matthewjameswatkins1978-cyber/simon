# SIMON-MATHS-CREATIVE-SUPPORT-003 — Specialist support maths

**Authority:** Matthew Watkins · **Coordinator:** Lucy
**Issue:** https://github.com/matthewjameswatkins1978-cyber/simon/issues/7 (Lane M)
**Worktree / branch:** `F:\Projects\simon-baby-maths`, `baby/maths-001`
**Baseline:** `c358c6d` (SIMON-BABY-MATHS-002 batch 50 receipt, 641 tests passing)
**Status:** implemented locally, full checks passing, pending commit/push receipt.

All work is additive inside the Maths write boundary (`src/baby/maths/*`,
`tests/baby_maths*.test.ts`, `examples/baby/maths/*`, `docs/baby/*`). No
existing export was removed or changed. Ownership boundaries agreed with the
other specialists: Sound owns theory implementations; Connect owns the
authoritative clock, transport and mapping state; Graphics owns stroke/scene,
mask policy and rendering. Maths supplies pure bounded numerical primitives
and checked oracles.

## Consumer requests and delivered APIs

### Baby Sound (`SIMON-SOUND-THEORY-INSTRUMENTS-002`)

- **Checked oracle artifact:** `examples/baby/maths/sound-theory-vectors.v1.json`
  with tuning ratio↔cents, Forte prime-form orientation + interval-class
  vectors, twelve-tone matrix/forms, and L1/Hamming voice-leading cost vectors.
  Conventions (C=0, Forte left-packed tie-break, matrix `M[r][c] =
  (P0[c]-P0[r]) mod 12`, top row P0/left column I0, labelled by first PC) are
  recorded in the file and exercised by `tests/baby_maths_sound_theory_vectors.test.ts`.
- **`src/baby/maths/correlation.ts`:**
  - `pearsonCorrelation(x, y)` → frozen `{kind,n,r,rSquared,precision,method,note}`;
    compensated means, scaled deviations, zero-variance refuses `RANGE`.
  - `autocorrelation(x, maxLag?)` → frozen `{kind,n,maxLag,lags,values,...}`;
    mean-centred biased sample autocorrelation
    `rho[k] = sum_{i=0}^{n-1-k} d[i]d[i+k] / sum_{i=0}^{n-1} d[i]^2`, with the
    shrinking-pair-count and correlated-lag caveats stated.
  - `meanConfidenceInterval(values, confidence=0.95)` → frozen
    `{n,confidence,mean,stdDev,standardError,degreesOfFreedom,criticalT,margin,low,high,...}`;
    two-sided Student-t interval, critical value via regularized incomplete
    beta + bisection, normality/independence caveat stated.
  - Bounds: 4096 samples, 1024 lags; confidence in `[0.5, 0.999999]`.

### Baby Connect (`SIMON-CONNECT-PERFORMANCE-002`)

- **`src/baby/maths/controlTransfer.ts`:**
  - `applyControlCurve(curve, x)` for `linear|exp|log|scurve` and
    `linear-inverse|exp-inverse|log-inverse|scurve-inverse`; total float64 →
    `[0,1]`, finite out-of-range clamps, `NaN → 0` documented fallback,
    `±Infinity → 0/1`. `exp = x²`, `log = √x`, `scurve = 3x²-2x³`; `scurve-inverse`
    is 60-step monotone bisection.
  - `smoothOnePole(prev, target, dtMs, tauMs)`: allocation-free exact step
    `prev + (target-prev)*(1-expm1(-dtMs/tauMs))`; inputs in `[0,1]`, output
    guaranteed inside the convex hull of prev/target; invalid/non-finite
    refuses explicitly.
  - `softPickupGate(normalizedInput, currentValue, tolerance=0.05)`: proximity
    gate matching Connect's existing 0.05 rule; non-finite/out-of-range fails
    closed. Mapping state remains Connect's.
- **`src/baby/maths/clockEstimation.ts`:**
  - `estimateClockDriftTheilSen(observations, maxSamples=256)`: drop-in
    `DriftEstimate | DriftRefusal` field shape; median pairwise slope + median
    intercept; bounded to 512 observations (≤130,816 pairwise slopes); refusal
    codes `INSUFFICIENT_SAMPLES`, `NON_MONOTONIC`, `NON_FINITE`,
    `INVALID_WINDOW`.
  - `smoothBpmObservations(pairs, {convergenceWindowMs, maxSamples?})`: bounded
    recursive recency filter using `alpha = 1-exp(-ln(20)*dtMs/windowMs)`; a
    120→60 cut moves monotonically and leaves ≤5% old error after the explicit
    window; advisory output only, Connect's SharedClock stays authoritative.
    Refusal codes `INSUFFICIENT_SAMPLES`, `NON_FINITE`, `NON_MONOTONIC`,
    `NON_POSITIVE_BPM`, `INVALID_WINDOW`.
- Connect accepted these module names/exports and shapes on 24 Dec 2026; they
  are re-exported from `simon-lang/baby/maths` through `src/baby/maths/index.ts`.

### Baby Graphics (`SIMON-GRAPHICS-ART-ANIMATION-003`, first requested slice)

- **`src/baby/maths/curves.ts`:**
  - `resamplePolyline(points, {closed?, count?|spacing?|fractions?,
    startOffset?, includeTangents?})` → frozen `{points,totalLength,closed}`;
    accepts `{x,y}` objects (the shape returned by `gfx.bezier_path`).
  - Exactly one sampling mode; count/spacing/fractions semantics, closed
    no-duplicate-closure rule, explicit fraction 1 closure duplicate,
    duplicate-point/closure-marker handling, unwrapped monotone traversal
    distance, unit tangent (vertex average; outgoing fallback), left-hand
    normal `(-ty, tx)`.
  - Bounds: 4096 input/output points, coordinates/length ≤1e6. Codes:
    `EMPTY_PATH`, `DEGENERATE_PATH`, `SIZE_LIMIT`, `NON_FINITE`, `BAD_INPUT`.
- **`src/baby/maths/predicates.ts`:**
  - `orient2d(a,b,c,tol)` → determinant + sign with perpendicular-distance
    tolerance, echoed tolerance.
  - `segmentIntersection(a,b,c,d,tol)` → tagged `none | point |
    collinearOverlap` with parameters on both segments; tolerance classifies
    near-contact without snapping returned coordinates.
  - `polylineIntersections(a,b,{tol,closedA?,closedB?})` → bounded tagged list;
    ≤256 vertices/polyline, ≤4096 reported hits.
  - `polygonAreaAndWinding(polygon,tol)`, `pointInPolygon(point,polygon,tol)`
    (boundary-aware, strict inside flag, winding number), and
    `removeDegenerateEdges(points,{tol,closed?})` (reports removed indices,
    keeps original coordinates).
- **Deferred Graphics leads:** Poisson-disc/blue-noise sampling, critically
  damped spring trajectory, and OKLCH gamut mapping were not implemented in
  this slice; Graphics explicitly asked to start with arc-length sampling and
  robust segment intersections.

## Evidence

- `npm test`: **673/673 pass** (baseline 641 + 32 new test cases:
  correlation 5, Sound vectors 4, control transfer 5, clock estimation 5,
  curves 7, predicates 6). Full suite re-run after wiring/index changes.
- `npm run bench`: ran successfully; existing core/package footprint and
  token benchmarks output unchanged structure (no new runtime dependencies).
- Ad hoc local microbenchmarks (Node v24.22.3, Windows, `performance.now`,
  warmup; indicative only, not a committed benchmark):
  - `resamplePolyline` count 4096 over 1024 segments: ~0.75 ms/op
  - `orient2d`: ~0.0001 ms/op; crossing `segmentIntersection`: ~0.0007 ms/op
  - `pointInPolygon` 256 vertices: ~0.015 ms/op
  - `estimateClockDriftTheilSen` 256 observations: ~4.2 ms/op
  - `smoothBpmObservations` 256 pairs: ~0.008 ms/op
  - `pearsonCorrelation` n=4096: ~1.7 ms/op
  - `autocorrelation` n=4096 maxLag=1024: ~9.9 ms/op
  - `meanConfidenceInterval` n=4096: ~0.9 ms/op
- All outputs are frozen JSON-serialisable plain data; no runtime dependency,
  no `node:*` import in `src/`, no eval/Function/dynamic code generation in
  new source.
