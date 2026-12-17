# FINDINGS — SIMON-MATH-004: exploratory frontier

Epistemic discipline used throughout: **[Proof]** = exact identity/bound argued and
machine-checked on integer or symbolic cases; **[Measured]** = observed in `bench.mjs`/
tests on this machine (Node v24.19.0); **[Conjecture]** = plausible, unproven, labelled.
Negative results are reported with the same prominence as positive ones.

## Spike A — Discrete Exterior Calculus on grids (DEC)
- **[Proof]** With incidence operators `d0` (vertices→edges) and `d1` (edges→faces) on a
  rectangular complex, `d1∘d0 = 0` holds *exactly* (integer 0-forms telescope to 0 in
  floating point), the discrete Stokes identity (Σ face circulations = boundary
  circulation) holds to 1e-9 for random forms, and Euler characteristic `V−E+F = 1`.
- **[Proof]** The DEC/graph heat flow conserves total mass exactly (symmetric Laplacian)
  and obeys a maximum principle under the explicit bound `dt ≤ 1/4` (Gershgorin:
  λmax ≤ 2·max-degree = 8 ⇒ stability for `dt ≤ 2/λmax`); the bound is enforced by an
  exception, not a comment.
- **[Measured]** 33×33 vertices × 500 steps in ~14 ms — plenty fast at creative scale.
- **Honest limit:** on a regular grid the DEC Laplacian *is* the graph Laplacian; DEC
  buys exact conservation/identity guarantees and a flux language shared by simulation
  and visualisation, not raw accuracy or speed. It also needs a mesh: Simon has none,
  so this is a grid-specialised optional library, not a kernel primitive.

## Spike B — Haar wavelets: one multiscale primitive for image fields and sound
- **[Proof]** Orthonormal Haar: perfect reconstruction (≤5.6e-16) and exact energy
  preservation (Parseval), 1-D and 2-D, same code path.
- **[Measured, positive]** A rendered SDF field image compresses well: top-5% of
  coefficients → relative L2 error 0.097; same-budget approximation-only (coarsest
  block) → 0.259. Top-25% → 0.013. Field images have edges; Haar likes edges.
- **[Measured, positive]** Transient audio (held levels + clicks): Haar top-16
  denoising relErr 0.231 vs moving-average 0.324 vs noisy 0.480.
- **[Measured, NEGATIVE]** Smooth two-tone audio: Haar top-16 = 0.392, *worse than the
  noisy signal* (0.326) and far worse than a moving average (0.140). Haar's
  piecewise-constant basis leaks on smooth oscillation. **Wavelets are not a universal
  sound primitive**; they are an edges/transients primitive. A synthesis claim would
  need smoother bases (e.g. Daubechies/spectral), untested here — [Conjecture] a
  cosine/spectral basis would invert the tone result, as Round-1's sequence calculus
  already suggests.

## Spike C — constraint projection & inverse design on field trees
- **[Measured]** Newton level-set projection (`p -= f/|∇f|²·∇f`, dual gradient from
  Round 3, clamped steps, ≤24 iterations) puts 14 scattered points onto an
  `smin`-SDF contour with residual < 1e-9; interleaved PBD-style separation keeps
  min pairwise distance > 0.2 at residual < 1e-6. This is contour *placement* —
  the missing half of SDF rendering (extraction) and of layout/design tools.
- **[Measured]** Inverse design works startlingly well: treating shape parameters as
  extra field coordinates `(x, y, cx, cy, r)` and slicing the ordinary gradient gives
  a Gauss–Newton Jacobian for free; circle parameters are recovered from 24 contour
  points to 9 decimals in **4 iterations** (~4 ms), rms 1.9e-14. No symbolic
  derivatives, no solver library, ~60 lines.
- **[Conjecture]** The same trick fits any parametric field family whose parameters
  are baked as coordinates (ellipse axes, smin k, warp amplitudes) — the parameter-
  as-coordinate view turns Round-3's gradient into a general inverse-design engine.
  Unproven beyond the circle; non-convex families will need damping/restarts.

## Spike D — flagship: one phase lattice, three media (phaseworld)
A 12×12 Kuramoto lattice (torus, nearest-neighbour coupling, seeded frequencies)
drives, from the *same* phase state: SDF geometry whose circle centres ride hub
phases (Round-3 field trees), an agent steered by a replayed input script that avoids
the living geometry via its dual gradient, and a musical score whose onsets are exact
rationals (`step × 1/20`, Round-2 safe-int arithmetic; first events `1/5, 9/20, 1/1…`).
Deterministic replay is bit-identical (FNV hash over quantised phases, asserted).
- **[Measured]** Regimes over 600 steps: `K=0` R=0.066 (incoherent), `K=2.2` R=0.094,
  `K=4` R=0.012 — the lattice forms phase waves/vortices, *not* global synchrony —
  and `K=10` R=0.999 (full synchrony). Local coupling has a topological middle
  regime; "more coupling ⇒ more sync" is false in between. Geometry visibly differs
  between frames in all regimes (asserted), and the agent ends 0.21 from its goal in
  every regime, i.e. the world stays navigable while it moves.
- **[Measured, sobering]** Music event *count* is nearly regime-independent
  (18–21 events); what synchrony changes is onset *patterning* (periodic vs clustered),
  not density. One-system-many-media does not automatically mean one perceptually
  obvious coupling — mapping design, not mathematics, decides salience. [Conjecture]
  mapping hub *order parameter* to tempo/harmony (not just crossings to notes) would
  make synchrony audible.
- Phase integration note: advancing phase by `wrap(θ + dt·θ̇)` is exact integration
  on the circle group (the Lie-group structure does the work); no drift accumulates
  in the phase variable itself — the honest reason oscillators are cheaper to keep
  honest than positions.

## Cross-spike synthesis (the frontier claim)
Three of the four spikes point at one design principle for Simon beyond Round 3:
**fields + their gradients + one discrete structure (incidence or lattice) are enough.**
Fields describe *where things are*; dual gradients make them *designable in reverse*;
incidence/lattice operators give *exact conservation and synchrony* that raw per-point
evaluation cannot promise. Wavelets are the odd one out: a representation for field
*output* (rendering/compression/transient sound), valuable but orthogonal.
Reaction–diffusion/Gray–Scott was deliberately not spiked: the oscillator lattice
already supplies morphogenesis with a natural music coupling (phase→pitch), whereas
Gray–Scott patterns would need an invented sonification. It remains the first
candidate if a texture-generation mission appears. Geometric algebra beyond Round-1
rotors was likewise not re-spiked: nothing in these workloads needed it, and the
phase world's circle-group observation suggests *specific* group structures
(rotations, phases) beat general GA machinery at Simon's scale.
