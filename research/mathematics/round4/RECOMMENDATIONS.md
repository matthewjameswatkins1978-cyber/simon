# RECOMMENDATIONS — SIMON-MATH-004

Exploratory round: these are ranked research recommendations, not ship mandates.
Kernel stays small; everything below is optional-library shaped.

## Adopt into the research programme (ranked)
1. **Parameter-as-coordinate inverse design (Spike C).** Highest value/effort ratio in
   the round: any parametric Round-3 field becomes fittable by slicing its ordinary
   dual gradient at parameter coordinates + a 3×3 (in general n×n) Gauss–Newton step.
   Recommend a `std.field` host service: `project(field, points)` (contour placement)
   and `fit(field, paramCoords, targets)`. Bounded iterations, explicit residuals.
2. **Phase-lattice world driver as a named pattern (Spike D).** A seeded coupled-
   oscillator lattice emitting (a) field parameters, (b) agent/flow inputs and
   (c) exact-rational note events from one state is a genuinely unified creative
   primitive — a candidate `std.phase` optional library. Ship the *driver*, not a
   game: mappings (which hubs → which parameters/pitches) stay author-chosen.
   Document the vortex middle regime: global sync needs strong coupling (here K=10
   at frequency spread ±0.3); K in between gives travelling waves, which may be the
   more interesting creative regime anyway.
3. **Grid DEC as the simulation-conservation library (Spike A).** If Simon gains any
   grid simulation (heat, diffusion, flow), implement it on incidence operators so
   mass conservation, `d²=0` and Stokes hold exactly and the `dt ≤ 1/4` bound is
   enforced by construction. Position it as flux/conservation discipline, not as a
   meshing or topology platform — no general simplicial machinery.
4. **Haar wavelet as a field-output codec (Spike B).** For rendered field images and
   transient/one-shot audio analysis: top-k Haar gives 0.097 relErr at 5% storage and
   beats smoothing denoisers on clicks/edges. Market it honestly as edges/transients.

## Reject / defer (with the evidence)
- **Wavelets as general sound synthesis/denoising**: measured worse than a moving
  average (and than the noisy input) on smooth tones. Defer smoother bases until a
  sound mission measures them against this baseline.
- **"Coupling strength = synchrony" as a UI metaphor**: false on lattices
  (vortex regime R≈0.01 at intermediate K). Expose R itself as the control/readout.
- **General constraint solver / general inverse problem machinery**: Gauss–Newton on
  dual gradients covered the tested design task in 4 iterations; a solver would be
  speculative infrastructure. Revisit only with a measured failure (non-convex
  families are the known risk).
- **Reaction–diffusion and full geometric algebra**: not spiked, by judgement not by
  failure — oscillator phases already cover morphogenesis+music, and specific group
  structures (circle/rotor) covered the geometry. First in queue if texture or 3-D
  missions arrive.

## Worst-case bounds summary (for hosts)
| Spike | Bound |
|---|---|
| DEC heat | stable iff `dt ≤ 1/4` (any grid, degree ≤ 4); state = vertices; mass conserved exactly |
| Haar | sizes must be powers of two; O(n) time/space; top-k selection O(n log n) as implemented |
| Projection | ≤ 24 Newton iterations, step ≤ 0.5, residual reported — failure is visible, never silent |
| fitCircle | ≤ 30 GN iterations, 3×3 solve; singular Jacobian aborts (null), does not guess |
| Phase world | 144 oscillators × fixed steps; per-step cost O(N); phases bounded by wrap; music onsets exact rationals, checked by Round-2 library |

## Limitations
Single-machine Node measurements; the phase world's "playability" is a replayed
input script with steering, not human play or a game loop; DEC is grid-only;
wavelet results are Haar-only; inverse design is demonstrated on one convex family.
All four spikes are libraries over Rounds 2–3 — none required kernel changes, which
is itself the strongest evidence for the field-tree foundation.
