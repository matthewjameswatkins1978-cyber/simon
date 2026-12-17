# FINDINGS — SIMON-MATH-005: inverse design & living worlds

Note on direction: **SIMON-REPL-001 was not found** in the main Simon repo or any
research lane at their current HEADs (searched 2026-12-17). The interactive prototype
below is therefore built to the packet's own spec — deterministic, replayable,
finite-work, stdin-drivable — which is the only defensible reading of a REPL direction.
Labels: **[Proof]**, **[Measured]**, **[Conjecture]** as before.

## 1. Damped inverse fitting beyond circles
Levenberg–Marquardt over parameter-coordinates (dual Jacobian, adaptive λ, bounded
retries) changes inverse design from a circle trick into a tool:

| Problem | LM (dual) | Undamped GN baseline | FD-Jacobian LM |
|---|---|---|---|
| Rotated ellipse, 24 targets | **CONVERGED rms 5.2e-14, 8 iters** | fails: rms 0.685, JtJ cond ~1e33 | — |
| Composite smin two-circle SDF, 28 targets | **CONVERGED rms 3.6e-14, 13 iters** | fails: rms 0.518, cond ∞ | CONVERGED rms 3.5e-14, 10 iters |
| Ellipse, arc-only targets (35% of contour) | status DEGENERATE path: cond 1.2e7, params visibly wrong (a=0.63 vs 1.1) — **flagged, not hidden** | — | — |
| Ellipse + seeded noise (amp 0.005) | rms floor 0.005-class, centre recovered within 0.05 | — | — |

- **[Measured]** Damping is not insurance, it is the difference: undamped Gauss–Newton
  fails on *both* non-trivial families from ordinary initialisations, because the
  (a, θ) and two-circle parameterisations are ill-scaled at the start (cond 1e33–∞).
- **[Measured, honest]** The FD Jacobian baseline is *competitive, even faster in wall
  time here* (12 ms vs 24 ms on composite; 2408 tree evals vs 2912 dual passes) and
  lands at the same rms. The dual's advantage is exactness (no step-size tuning, no
  truncation floor) — decisive for ill-conditioned Jacobians, invisible on these
  well-behaved ones. Recommendation: dual default, FD as cross-check — the opposite
  of a tribal claim.
- **[Measured]** Failure is now legible: fits return `CONVERGED | DEGENERATE |
  MAX_ITER | SINGULAR` with condition number and RMS history. Arc-only data fits the
  *points* (rms 1.3e-4) while the *parameters* are wrong — exactly the degeneracy a
  creative tool must surface rather than ship.
- **[Conjecture]** Warped-field families (warp amplitude as coordinates) fit the same
  way; the risk is local minima from phase-like parameters, untested.

## 2. Interactive phase world v2
`world2.mjs` is a pure engine: state advances only through `stepWorld2(state, input)`
with inputs `{move}`, `{poke: cell}`, `{K}`; `repl.mjs` drives it from stdin
(`step/move/poke/K/render/score/state/quit`, piped session tested). Per-tick cost
measured 0.04–0.07 ms — finite and small. Input logs replay **bit-identically**
(bytewise state comparison, not a hash claim).

Regimes are now perceptually distinct *by construction and by measurement*:
regime (from R) selects the pitch collection (incoherent = semitone cluster,
transitional = pentatonic, synchronised = major), hub local coherence sets velocity,
and a bass pulse (MIDI 36) exists **only** in the synchronised regime. Tests assert
the pitch-class sets per regime are exactly the declared collections. The score
renders to real audio via additive spectral synthesis (`synth.mjs`, the one added
mechanism): deterministic 10 s WAV, peak-normalised — synchrony is now listenable
(`artifacts/score.wav`), which also settles Round 4's wavelet question in practice:
smooth tones belong to spectral synthesis, not Haar.

**[Measured] Path dependence (new, and it corrects Round 4's framing):** switching
K→10 at tick 60 synchronises (R=0.999); switching at tick 200 or 400 — after the
lattice has settled into vortices — leaves R=0.005 after 700 ticks. The world has
hysteresis: *when* you couple matters as much as how much. Round 4's regime table
(K from t=0) is a special case, not the general behaviour.

## 3. Challenges to my own prior claims (measured corrections)
1. **"Mass conserved exactly" (Round 4) — imprecise.** Conservation is exact in exact
   arithmetic; in floats, drift after 2000 heat steps is formulation-dependent:
   vertex form 1.42e-13 vs edge-flux form 2.84e-14 (same solution to 4.4e-16).
   Corrected claim: *conservative up to floating summation; prefer edge-flux form,
   it drifts ~5× less, and state the tolerance with the result.*
2. **"Phase wrap is exact group integration" (Round 4) — conflation.** `wrap` is an
   exact group operation (asserted to 1e-15), but Euler stepping of θ̇ is first-order:
   error 6.9e-3 at dt=0.05 vs RK4 reference, halving with dt (3.5e-3, 1.8e-3) — a
   measured O(dt) integrator wearing an exact costume. In the drifting (non-locking)
   regime nothing hides it; in locking regimes attractors mask it, which is worse.
3. **Quantised hash ≠ identity (Round 4 receipt relied on it).** The 1e-6-quantised
   `worldHash` demonstrably collides: a sub-quantisation phase perturbation leaves
   it unchanged while the state differs. Round 5 ships `exactStateHash` (IEEE-754
   bytes) and `statesBitwiseEqual`; the collision and its fix are both tests.
   Hashes remain evidence, never proof — bitwise comparison is the identity claim.

## 4. What did not survive / was not done
- `smin`'s k **cannot** be a fitted parameter in the current field format (it is a
  node constant) — composite fitting holds k fixed. Making k a coordinate would need
  a Round-3 format change; flagged for Antigravity, not smuggled in.
- No reaction–diffusion again: spectral synthesis earned the "additional mechanism"
  slot because it makes the existing demo audible; RD still lacks a non-invented
  musical mapping.
