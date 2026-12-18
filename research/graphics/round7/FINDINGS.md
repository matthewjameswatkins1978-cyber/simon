# FINDINGS — research/graphics/round7 (SIMON-GRAPHICS-007)

Frontier and forgotten graphics algorithms. **[EXPERIMENT]** = measured here;
**[ANALYSIS]** = reasoned from cited evidence. Two negative results are part
of the contribution.

## F1. Two textbook-shortcut traps, caught by oracles. [EXPERIMENT] (negative results)

1. **The classic 3/4·max-line-distance flatness shortcut is unsound for
   segment-Hausdorff.** It bounds distance to the chord's infinite LINE; the
   polyline quality metric is distance to the chord SEGMENT. When inner
   control points project beyond the chord span, the true deviation can exceed
   the bound (deterministic counter-example in `flatten.test.js`; the naive
   line-test missed tolerance by ~9× there). The sound substitute is the
   convex-hull bound: distance to a convex set is convex, so the curve's
   maximum distance to the chord segment is attained at a control point —
   strict, and in practice barely more expensive (near-equal segment counts).
   With the 3/4 shortcut, the first 100-curve run failed on curve 0.
2. **`INF = 1e18` sentinel silently breaks the distance-transform parabola
   arithmetic**: `f[q] + q*q` rounds `q*q` away at that magnitude, producing
   wrong envelopes that LOOK plausible. The fix is a finite sentinel inside
   float64 exact-integer range ((w+h)²+1). Caught by hand-derived cases.

Lesson recorded for the lane: **oracles must measure what the guarantee
claims** (the first oracle measured chord vertices against finite curve
samples and mislabeled sampling gap as error), and hand-derived fixtures beat
self-consistency checks.

## F2. Tolerance-guaranteed adaptive flattening beats both baselines at equal cost. [EXPERIMENT]

Method P (de Casteljau + hull bound) vs naive line-flatness vs production-style
uniform de Casteljau at matched segment budgets, over 160 seeded random
curves + two scenes (Glass '78-sized sprites, complex SVG-sized curves) ×
three tolerances: **0 tolerance misses for P in every configuration**; naive
missed 1–4× on small sprites; uniform missed 1–14×. Segment counts at matched
budgets are within ~1% (1030/1025/1024 etc.) — the guarantee is nearly free.
Build cost sub-2 ms per scene. This is the direct answer to production's
`gfx.bezier_pts(..., steps)` guesswork: a tolerance is the parameter users
can reason about; `steps` is not.

## F3. The exact EDT is a bigger win than expected at small sizes. [EXPERIMENT]

Danielsson→Meijster→Felzenszwalb-Huttenlocher exact squared Euclidean DT:
**0 differences vs brute force on 50 seeded grids** and large-grid spot
checks; speedup 9.3× at 32² rising to **366× at 128²** (quadratic brute force
vs near-linear envelope algorithm); 256² in 4.6 ms. For Glass '78 sprite
atlases and Toolglass AA this removes the temptation to approximate
(chamfer/Manhattan DTs) — exactness is cheap.

## F4. Historical techniques are not folklore: they are the efficient special cases. [ANALYSIS]

Bresenham (integer line stepping), forward differencing (polynomial stepping
at ~3 adds/point — kept as a measured baseline in `flatten.js`), scanline
bucketing, A-buffer coverage masks (Carpenter 1984), Danielsson's 1980
two-component mapping: each is the modern tile/compute renderer's inner loop
in disguise. Vello's Sparse Strips coarse/fine split (2023–2026) is
strip-ordered bucketing + analytic coverage; the 2024 Euler-spiral stroke
paper is classical differential geometry repackaged for parallelism. Simon
should adopt the small timeless primitives (F2, F3) and treat renderer
architectures as host-side concerns.

## F5. Integration posture: two friendly builtins, no new syntax. [ANALYSIS]

`gfx.bezier_path(p0,p1,p2,p3,tol)` and `gfx.sd_mask(rows)`(+`sd_sample`) are
ordinary pure-library functions with the same bounds discipline as existing
`gfx.*` (finite checks, caps, fuel). Complex work stays behind the curtain;
no grammar change; deterministic; host renders as before.

## Limitations (honest)

- Oracle curve sampling is finite: `curveToPoly` (the guarantee direction) is
  computed exactly (point-to-segment), but maxima can be slightly
  UNDER-estimated between samples; the sampled chord→curve direction carries
  up to half-a-sample-spacing over-estimation (reported separately as
  `polyToCurveSampled`, tests allow 1.5× slack with the reason labeled).
- Timings are this machine/Node (v24.19.0); quality results are exact and
  machine-independent. FD baseline recurrence is tested against direct
  evaluation (25 seeded curves) but not exhaustively.
- SDF prototype handles binary seeds only (signed/grayscale fields need the
  two-transform trick — small extension, not prototyped).
- No GPU work: crossover not proven at Simon's bounded scene sizes
  (commission: GPU only if crossover proven — DEFER).
