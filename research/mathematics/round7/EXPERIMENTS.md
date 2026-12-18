# SIMON-MATH-007 — Round 7 Experiments (method + reproducibility)

## Environment

- Node v24.19.0, Windows, plain ES modules, zero dependencies (project invariant).
- All prototypes and measurements in `research/mathematics/round7/`.
- Reproduction: `node --test research/mathematics/round7/round7.test.mjs`
  (20 tests) and `node research/mathematics/round7/bench.mjs` (all numbers in
  FINDINGS.md). Timings are comparative (best of 5 loops), single machine.

## Method notes

- **No trusted claims.** The two "burned-in" claims from literature that
  this round relies on — Buneman's rotation law for kick-drift leapfrog and
  Chin–Scuro's closed-form symplectic evolution — were *both verified
  numerically against independent oracles* rather than trusted (`round7.test.mjs`
  tests "velocity-Verlet == rotation by 2 asin(w dt/2)" and "kick-drift +
  corrected frequency == exact lattice").
- **Multiple independent oracles.** The damped cell was suspected broken
  (error 4.6e-2); an inline RK4 cross-check showed the cell was correct and
  the *hand analytic oracle* was wrong (missing the B sin(ω_d t) term that
  v0=0, γ>0 generates). Same story for kick-drift: the 5e-3 "error" was the
  staggered-lattice initial-velocity subtlety, not an algorithm bug.
  Consequence: this round's tests always check the analytic oracle against
  RK4 (or vice versa) somewhere independent.
- **float32 pipeline** emulated with `Math.fround` at every arithmetic step
  (baked matrix case) — an honest stand-in for WASM/fixed-precision targets,
  with the caveat that it is still running on an f64 machine (favourable
  cache/latency; drift behaviour itself is faithful).
- **Star discrepancy** implemented from the closed-box definition
  (sup over all box-corner candidates: (x_i, y_j) prefix counts plus b=1 and
  a=1 boundaries, per the step-function maximality argument). Validated on
  toy point sets with hand-computed values (single point at (0.5,0.5) → 0.75).
- **Seeded reproducibility**: every stream-based test pins seeds
  (splitmix32 with fixed seeds; Weyl sequences with explicit start vectors).

## Experiment log (chronological, including failures)

1. First quick check of the damped cell showed error 4.6e-2 → suspected cell
   bug. Diagnosis: hand oracle `e^{−γt}cos(ω_d t)` wrong for v0=0, γ>0.
   RK4 cross-check vindicated the cell. Lesson recorded in FINDINGS (§cautionary).
2. Kick-drift corrected-frequency law test initially failed with error 5e-3.
   Diagnosis: velocity on the staggered lattice needs initial value
   2 sin²(θ/2)/dt; with the right staggered start, the law held to 1.5e-12.
3. CORDIC first implementation returned errors ~1.7 — wrong scale-factor
   direction (gain product must be *divided out*, x₀ = 1/K accumulated per
   iteration count). Fixed with a cumulative-K table; accuracy 1e-15.
   (Documented because if we ever adopt a rotational-iteration algorithm,
   the "scale must match iteration count" trap is easy to re-hit.)
4. Explicit Euler anti-baseline test originally ran 1e5 steps; measured |x| =
   87.5 (growth is e^{t·ω²·dt/2}, slower than folklore suggests at short
   horizons). Extended to 1e6 steps to reach 5e21. The intermediate value is
   itself informative: divergence is *linear-exponential in time*, not
   instant.
5. During bench assembly, `neumaierSum` inline loops measured 3.25 ns/elem
   (parity with naive) in one micro-benchmark but 6.6 ns/elem in the final
   harness layout. Both reported; the slower number is treated as the honest
   upper bound (JIT inlining is layout-sensitive; never promise parity).
6. Star discrepancy: after implementing, Halton(2,3) was found to *beat* the
   R² sequence at N=1000 (contrary to the popular claim); retained as an
   honest wrinkle rather than tuning constants until the claim looked better.
7. `fround`-ed baked-matrix drift measured at two horizons (1e5, 1e6):
   8.7e-4 → 8.7e-3, i.e., linear; the 1e7 (minutes of audio) value is marked
   [Conjecture from measured linear law], not measured — a 1e7-loop run was
   considered unnecessary load for the claim being made.

## What counts as evidence here

- "[Measured]" = output of `bench.mjs` / `round7.test.mjs` / `demo.mjs` on
  this machine, reproducible from RECEIPT.md commands.
- "[Proof]" = derivations in FINDINGS/osc.mjs comments (Buneman rotation,
  spiral-flow change of variables) — short enough to check by hand.
- "[Conjecture]" = extrapolations from measured laws, labelled as such.
