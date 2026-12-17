# SOURCES — SIMON-MATH-005

No new external downloads this round; methods are standard published algorithms,
applied to this repo's Rounds 2–4 machinery. All code original, MIT-compatible.

- Levenberg, "A method for the solution of certain non-linear problems in least
  squares", Quart. Appl. Math. 2 (1944); Marquardt, "An Algorithm for Least-Squares
  Estimation of Nonlinear Parameters", SIAM J. Appl. Math. 11 (1963) — damped
  Gauss–Newton (LM) used in `fit2.mjs`.
- Nocedal & Wright, *Numerical Optimization* (Springer, 2006) — LM trust-region
  interpretation, conditioning of JᵀJ, degeneracy diagnostics.
- Kuramoto (1975) and Acebrón et al., Rev. Mod. Phys. 77 (2005) — oscillator lattice
  (Rounds 4–5; vortex/hysteresis behaviour on lattices is the known topological-defect
  regime, cf. Yokoi et al. 2003, cited Round 4).
- Müller et al., "Position Based Dynamics" (2007), doi:10.1016/j.jvcir.2007.01.005 —
  projection machinery whose outputs supply composite-fit targets.
- Hirani, "Discrete Exterior Calculus" (Caltech, 2003) — the conservation claim
  re-examined in Challenge 1 (formulation-dependent floating drift is our measurement).
- Roads, *The Computer Music Tutorial* (MIT Press, 1996) — additive spectral
  synthesis with exponential decay envelopes, as implemented in `synth.mjs`.
- Prior rounds in this repo: Round 2 safe-int rationals (onsets), Round 3 field
  trees + dual gradients (fitting Jacobians, geometry), Round 4 DEC / projection /
  phase world (the claims challenged here, in `round4/FINDINGS.md`).
- SIMON-REPL-001: **not found** in `F:/Projects/simon` or the research lanes at the
  HEADs current on 2026-12-17; recorded here so the gap is visible, not papered over.
