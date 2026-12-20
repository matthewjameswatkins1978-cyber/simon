# Mathematical foundations of distinctive computer art

**Mission:** SIMON-VISUAL-MATHS-001 · **Baseline:** SIMON v0.1.0, release merge
`9794085` · **Lane:** `research/mathematics/visual-maths/` · **Date:** 2026-12-20.

## 1. Answer to the central question

**Yes, but the leverage is in shared structure, not in more primitives.** A small
set of mathematical abstractions can generate music, imagery, colour, movement
and organic form independently when each medium reads the *same state* through
its own projection instead of one medium driving another.

The strongest candidate foundation found here is:

1. **Phase** — continuous or rational-time periodic state (rotors, harmonics,
   clocks), with exact closure when frequencies are commensurable.
2. **Lattice/index** — discrete cell, voice or event addresses plus deterministic
   hashing; order and index are as important as coordinates.
3. **Local rewriting/evolution** — a rule applied to symbols or neighbours
   (L-systems, cellular automata, reaction–diffusion).
4. **Accumulation** — recurrence with decay/feedback that gives memory and
   persistence.
5. **Correspondence** — arc-length or parameter matching between shapes and
   states (morphing, choreography, articulation).

Cross-cutting them are **exact rational time** for equality and loop boundaries
and **seeded deterministic randomness** for controlled disorder. These are not
five new APIs: v0.1.0 already exposes most of the arithmetic and temporal shell.
The proposed additions are deliberately narrow (RECOMMENDATIONS.md).

This is an experimentally supported research synthesis, not a theorem that five
structures suffice for all art. The prototypes show the mechanisms composing
across media, with definitions and independent numerical checks.

## 2. What the historical mathematics actually says

### 2.1 Harmonic motion is ratio, interference and phase — not a waveform lookup

Whitney's *Digital Harmony* describes differential dynamics: element 1 moves at
rate X, element 2 at 2X, element 3 at 3X, and so on; `RD` (radius differential)
and `TD` (theta differential) distribute elements in space and motion [W1]. His
1972 *Notes on Permutations* describes 281 points moving in independent orbits,
collapsing into rose curves when parameters reach whole-number ratios [W2].
That is the same mathematical object as a bank of rotors
`p_k(t) = r_k (cos(ω_k t + φ_k), sin(ω_k t + φ_k))`: integer ratios make a closed
figure; a detuning opens a rosette. The artistic resource is the transition
between consonance and drift, not a static curve.

### 2.2 Oscillographic figures are points sampled from a continuous phase space

Lissajous-type figures use `x=sin(a t+φ)`, `y=sin(b t+ψ)` (or a phase-shifted
single sinusoid). For integers `a,b`, the common period is `2π/gcd(a,b)` and the
continuous curve closes. On a discrete frame/event grid, closure requires the
grid step to divide that period. An irrational frequency ratio does not close;
it visits a dense subset of the rectangle in the idealised case. This is a
clean example of continuous motion that a bounded temporal model can sample
without pretending the grid *is* the curve.

### 2.3 Controlled disorder is a bounded perturbation of a rule

Molnár's documented practice starts with an exact grid and applies a small
controlled displacement or rotation, with occasional omissions [M1, M2]. In
mathematical form: `x_ij = c_ij + A·u_ij`, where `u_ij ∈ [-1,1]` is a seeded
deterministic field, or `θ_ij = D·u_ij` for rotating cells. The useful
parameters are displacement amplitude, boundedness, quantisation, spatial
correlation, and omission fraction — not a distribution-name choice. The core
is **bounding** and **reproducibility**; a per-cell hash already supplies both.

### 2.4 Recursive growth and local evolution are rule systems over state

Lindenmayer's 1968 filament models replace every symbol in parallel each
iteration [L1]. With a bracket turtle, a tiny grammar produces branching
morphology; Kawaguchi's 1982 morphological study explicitly generates shells,
horns and spiral plants from algorithmic spiral/ramification structures rather
than measured object data [K1]. Cellular automata and reaction–diffusion move
the rule from symbol rewriting to neighbourhood update. Pearson's 1993
Gray–Scott study is a canonical simple two-field continuous model producing
spots, stripes and irregular patterns from finite perturbations [P1]. These
systems are related by one abstraction — **bounded local state transition** —
although their cost, continuity and real-time suitability differ sharply.

### 2.5 Feedback and morphing are movement in state space

Burtnyk and Wein's 1971 key-frame system interpolated strokes between key
frames and allowed an interpolation law per cel, including separate laws for
horizontal and vertical components [B1]. This is not merely "tweening": it
shows that correspondence and timing are compositional choices. A mathematically
sound morph first matches contours (arc-length) and then interpolates matched
points. Affine feedback `p_{n+1} = d R(θ) s p_n + t + input` is a contractive
map when `|d·s| < 1`, with fixed point `(I-dsR)^{-1}(t+input)`; when image
sampling (zoom, blur, warping) is involved, the point map is only a model and
the pixel operator must be analysed separately.

## 3. Shared musical and visual structures — without forcing media into one another

The productive pattern is **shared state, independent projections**. In
`prototypes/harmonic.mjs`, one oscillator state `(a,b,t)` yields geometry
`(sin at, sin bt)`, a colour index, a musical step, and a choreographic angle
through separate functions. No medium converts another medium's output. This
preserves the mission requirement that imagery can exist without music, music
without imagery, and both can be related by counterpoint.

Two distinctions matter:

- **Shared clock is not shared meaning.** Exact rational time (`time.rat`,
  `pattern.*`) is sufficient for onset/loop agreement; media may still use
  different phase pickups, rates and transformation rules.
- **Correlation should be designed, not assumed.** If colour index, pitch and
  geometry all read the same scalar monotonically, the result is illustration
  rather than counterpoint. Independent projections using different aspects of
  the shared state (phase, radius, index, neighbour rule) give more room.

## 4. Original or non-obvious observations from this mission

1. **Closure is a discrete-grid property, not only a continuous one.** Two
   commensurable rotors close on a rational frame grid only when the grid
   resolution is compatible; testing only the continuous period hides temporal
   aliasing. Reference code separates `fundamentalPeriod` from `closedGrid`.
2. **Detune is a first-class visual control.** A tiny change from an integer
   ratio converts a closed Lissajous figure into a slowly precessing rosette;
   this is a stronger expressive gesture than an arbitrary parameter change
   because it uses the listener/viewer's expectation of closure.
3. **One bounded hash replaces a palette of "noise" functions for controlled
   disorder.** Seeded coordinate hashing plus explicit amplitude and quantise
   parameters covers per-cell tilt, corner displacement, omission and texture
   selection compositionally.
4. **Contraction is the safe boundary for point feedback.** `decay*scale < 1`
   guarantees a finite fixed point and fading memory; allowing `decay=1` with
   zoom >1 or unbounded translation creates divergence rather than persistence.
   Raster feedback can behave differently because resampling/blur are not
   represented by this simple matrix.
5. **Arc-length correspondence is a small, high-leverage missing operation.**
   Naive point-index interpolation of unequal contours gives non-uniform motion;
   resampling by cumulative length turns morphing into a reusable geometric
   operation and also distributes motion/events evenly along a path.
6. **CA and reaction–diffusion should not both become production kernel
   primitives.** Their shared component is a bounded neighbourhood update; at
   live raster sizes the host/renderer is the right owner. Small authored grids
   can be expressed as library recipes without enlarging the kernel.

## 5. Evidence and limits

- **Measured:** 18/18 reference tests pass; deterministic artifacts regenerate
  byte-for-byte (`EXPERIMENTS.md`). Host Node timings are in
  `artifacts/host-bench.json`; they are not Raspberry Pi, browser or GPU claims.
- **Verified:** v0.1.0 builtins and behaviours were inspected at the release
  tree; capability classification is in `AUDIT.md`.
- **Historical:** Whitney, Molnár, Lindenmayer, Kawaguchi, Burtnyk–Wein and
  Pearson claims are sourced in `BIBLIOGRAPHY.md`. Primary texts were not
  available for every work (for example Kawaguchi's full paper was paywalled);
  such cases are marked by abstract/metadata only.
- **Hypothesis:** that the five-part foundation yields a uniquely rich creative
  vocabulary is a design hypothesis supported by prototypes, not a proven
  universal claim.
- **Unavailable dependency:** Lantern Keeper live context was unavailable;
  repository/Git evidence was used instead. Graphics collaboration is recorded
  in `RECEIPT.md`.
