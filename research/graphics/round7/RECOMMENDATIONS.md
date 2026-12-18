# RECOMMENDATIONS — exceptional graphics mechanisms for Simon
(SIMON-GRAPHICS-007 · to Lucy / Antigravity · friendly API, no new syntax)

## 1. Ship the two prototyped mechanisms (RECOMMEND)

1. **`gfx.bezier_path(p0, p1, p2, p3, tol) -> list<pt>`** — adaptive
   flattening under the strict convex-hull bound; `tol` is the parameter
   users can reason about (a distance), replacing `steps` guessing. Keep
   `gfx.bezier_pts` for compatibility (it is now the *uniform* fast path).
   Bounds: tol ∈ [1e-4, 1e6]; coordinates ≤ 1e7; ≤4096 segments; fuel-metered
   like existing gfx builtins. Evidence: 0 tolerance misses vs 1–14 for
   baselines at matched cost (`evidence/flatten-quality.json`).
2. **`gfx.sd_mask(rows) -> grid` + `gfx.sd_sample(grid, x, y) -> num`** —
   exact squared Euclidean distance transform (lower envelope of parabolas).
   Bounds: W·H ≤ 4M cells; binary seeds; grid is list<list<num>> in Simon
   data terms (or a host capability for sprite atlases — Glass '78).
   Evidence: 0 diffs vs brute force; 366× at 128²; 256² in 4.6 ms.

Both are pure deterministic builtins with caps — no syntax, no ambient
authority, small code (≈2.4k approx tokens total behind the curtain).

## 2. Adopt-by-policy items (RECOMMEND, small)

- **Robust predicates (Shewchuk adaptive orientation)** when curve
  intersection/clipping lands (candidate 6) — clean-room the ~200 lines.
- **Strip/tile-ordered emission** for scene batching (the Vello lesson):
  sort emitted segments by coarse bucket before handing to the host renderer;
  a host-side contract change, not language work.
- **Euler-spiral stroke expansion (2024)** as the chosen direction when
  stroking is scoped (candidate 5), with its documented probability-not-
  -guarantee caveat.

## 3. DEFER/REJECT (with reasons)

- Kurbo-style cubic→quad tolerance budgeting (3): marginal at ≤512-segment
  scale; revisit if profiling demands.
- Full sparse-strip/binned renderer (4): explicitly out of scope ("not a
  renderer rewrite"); host-side architecture.
- Fat-line curve intersection (7): pair with the robust-predicate work when
  booleans/hit-testing arrive.
- A-buffer coverage masks (8): superseded at our scale by SDF edge AA (2).

## 4. Design lessons worth keeping (from the negative results)

- Bound what the metric measures: a line-distance bound does NOT bound
  segment distance (FINDINGS F1.1). Prefer strict hull/convexity bounds with
  measured proof over "standard" fudge factors.
- Keep sentinel arithmetic inside exact-integer range (F1.2).
- Oracles must measure the guarantee's direction exactly; label sampled
  approximations as such.

## 5. Glass '78 / Toolglass fit

- Toolglass exhibits: `bezier_path` gives crisp resizable motifs at any zoom
  (tolerance scales with view); `sd_mask/sd_sample` gives cheap AA edges and
  outline effects without per-pixel machinery.
- Glass '78: sprite SDF atlases (exact, 366× faster than naive at build),
  forward-differencing retained as the cheap uniform stepper for tight loops.

## Human dogfood (not machine-verifiable)

- Visual A/B of motif exhibits at 3 tolerances (the SVG artifact in evidence
  shows the shape of the difference); listen/feel of live exhibits unaffected
  (no runtime timing changes proposed).
