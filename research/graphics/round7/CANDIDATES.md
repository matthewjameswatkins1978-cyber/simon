# CANDIDATES — frontier and forgotten graphics algorithms (SIMON-GRAPHICS-007)

Eight mechanisms studied from the commission's map (2D vector paths, adaptive
flattening, robust predicates, curve intersection, tile/sparse-strip
rasterisation, distance fields, batching/instancing) comparing modern primary
research (2023–2026, incl. preprints/uncertainty) with overlooked historical
techniques (1960s–2000s). Novelty is never treated as evidence; every verdict
is by fit to Simon (small, bounded, deterministic, zero-dep) plus measured
results where prototyped. Licenses: all prototypes clean-room original (MIT
lane conventions); referenced works noted with their licenses where known.

## 1. Adaptive tolerance-bounded cubic flattening (convex-hull bound) — RECOMMEND (PROTOTYPED)

- **Domain:** `gfx.bezier_pts` and any path→segments work (motifs, Toolglass
  exhibits, Glass '78 sprites, complex SVG).
- **What:** replace user-guessed uniform `steps` with a geometric tolerance;
  recursive de Casteljau subdivision under a STRICT convex-hull bound
  (max distance from sub-curve to chord SEGMENT is attained at a control
  point — convexity, no fudge factor).
- **Evidence:** measured 0 tolerance misses on 160 seeded curves + 2 scenes ×
  3 tolerances vs 1–14 misses for naive/uniform baselines at matched budgets
  (`evidence/flatten-quality.json`); strictness was learned the hard way — the
  classic 3/4·line-distance shortcut is unsound for segment distance
  (negative result F1).
- **Failure modes:** cusps/loops (bounded by depth cap 32 + segment budget —
  tested); coordinates beyond 1e7 refused; tolerance outside [1e-4, 1e6]
  refused.
- **Licensing:** clean-room of classical technique (de Casteljau 1959;
  standard hull bound). No code copied (Kurbo is Apache-2.0/MIT but not used).
- **Integration contract:** `gfx.bezier_path(p0,p1,p2,p3,tol) -> list<pt>`,
  same types as `bezier_pts`, deterministic, fuel-metered, output-capped.
  `bezier_pts` stays for compatibility.

## 2. Exact squared Euclidean distance transform (lower envelope of parabolas) — RECOMMEND (PROTOTYPED)

- **Domain:** SDF sprites (Glass '78), AA edges/outlines (Toolglass),
  erosion/dilation, shape queries.
- **What:** Danielsson 1980 two-component mapping → Meijster et al. 2000
  linear-time scans → Felzenszwalb & Huttenlocher 2012 (Theory of Computing
  8:19): 1D lower-envelope-of-parabolas transform, two separable passes,
  EXACT squared Euclidean distances.
- **Evidence:** 0 diffs vs brute-force oracle on 50 seeded grids + large-grid
  spot checks; measured 9.3×/29.5×/366× speedup over brute force at
  32²/64²/128² with near-linear scaling to 256² (4.6 ms) —
  `evidence/sdf-scaling.json`.
- **Failure modes:** empty seed set refused; >4M cells refused; float64
  exactness requires a finite sentinel in integer range (found by test —
  INF=1e18 silently breaks the parabola arithmetic, F1).
- **Licensing:** published algorithm (ToC is open access); clean-room code.
- **Integration contract:** `gfx.sd_mask(rows) -> grid` (squared distances,
  bounded W·H) + `gfx.sd_sample(grid, x, y)`; or host-side precompute for
  sprite atlases (capability, not language sugar).

## 3. Cubic→quadratic conversion + tolerance-budgeted flattening (Kurbo-style) — DEFER

- Modern refinement of #1: approximate cubics by quadratics within ~10% of
  the tolerance budget (Kurbo `TO_QUAD_TOL`), flatten quads with tight error
  terms (docs.rs/kurbo; Go port `tela` documents the constants:
  minFlattenTolerance 1e-4, maxFlattenSegments 16384, safety factor).
- **Why defer:** at Simon's scale (≤512 segments) the hull-bound method already
  hits tolerance at matched cost; the extra machinery buys speed at
  renderer-scale workloads. Revisit if profiling shows flattening hot.

## 4. Sparse-strip / binned rendering (Vello CPU+GPU architecture) — DEFER (adopt the idea)

- Vello (linebender, 2023–2026) ships TWO renderer families on a **Sparse
  Strips** architecture: coarse stage buckets commands per strip with depth,
  fine stage resolves winding deltas per pixel with SIMD
  (ARCHITECTURE.md; vello_cpu docs). The compute renderer is the experimental
  family.
- **Why defer:** a renderer architecture is exactly what the commission says
  NOT to build ("not a renderer rewrite"). Adopted idea: order scene segments
  by strip/tile before emission for cache locality — a scene-side contract for
  later.

## 5. Euler-spiral stroke expansion, fully parallel (Levien & Uguray 2024) — DEFER (direction)

- "GPU-friendly Stroke Expansion", PACM CGIT 2024 (arXiv:2405.00127):
  stroke outlines via Euler-spiral approximation of parallel curves/evolutes,
  encoded for parallel processing. Uncertainty noted by the authors: offset
  results are within tolerance "with extremely high probability, not a strict
  guarantee" (kurbo PR #628).
- **Why defer:** stroking is a future Simon capability (segments already carry
  width); when scoped, prefer this over naive offsetting. Not needed by
  current exhibits.

## 6. Adaptive robust geometric predicates (Shewchuk 1997) — RECOMMEND (unprototyped)

- Exact orientation/incircle via adaptive floating-point expansions; the
  standard cure for intersection and clipping failures at near-degenerate
  configurations (which our own curve work will hit).
- **Why recommend without prototype:** small, self-contained, well-specified;
  prototype belongs with an actual curve-intersection workload (candidate 7).
  License: Shewchuk's code is public-domain — but clean-room the ~200 lines.

## 7. Fat-line / hybrid clipping curve intersection (Sederberg & Nishita 1990s; 2022 hybrid-clipping refinement) — DEFER

- Fat lines bound one curve while clipping the other; 2nd/4th-order
  convergence (Visual Computing 2022). Right tool when Simon grows
  boolean ops / hit-testing on curves.

## 8. A-buffer per-pixel coverage masks (Carpenter 1984) vs analytic line AA — REJECT (for now)

- The A-buffer's fragment masks gave object-precision AA in 1984; for Simon's
  current scale, SDF-based edge AA (candidate 2) achieves the same visual
  quality with one scalar grid and no per-pixel fragment lists. Rejected as
  redundant complexity; noted as history that modern tile renderers reinvented.

## Measured comparison summary (prototypes vs baselines)

| Scene × tolerance | Adaptive (P) | Naive line-test | Uniform (matched budget) |
|---|---|---|---|
| sprites × {0.1, 0.5, 2} | **0 misses** (1030/476/255 seg) | 1/2/4 misses | 12/14/1 misses |
| complex × {0.1, 0.5, 2} | **0 misses** (1623/746/381 seg) | 0/0/0 misses | 9/6/3 misses |

| Grid | Exact EDT | Brute force | Speedup | Diffs vs oracle |
|---|---|---|---|---|
| 32² | 1.0 ms | 9.4 ms | 9.3× | **0** |
| 64² | 1.1 ms | 33.3 ms | 29.5× | **0** |
| 128² | 1.5 ms | 556.9 ms | 366× | **0** |
| 256² | 4.6 ms | (quadratic) | — | spot-checked exact |
