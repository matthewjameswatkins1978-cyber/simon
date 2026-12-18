# SIMON-MATH-007 — Round 7 Sources

All algorithms implemented from described principles in public literature and
primary historical papers; no code copied. Where modern secondary sources
(blog posts, docs) informed the *choice*, the underlying mathematics was
re-derived and measured independently (see EXPERIMENTS.md).

## Primary / historical

1. O. Buneman, "Time-reversible difference procedures", J. Comput. Phys. 1
   (1967) — the staggered kick-drift rotation law for the linear oscillator
   (arXiv citation chain: physics/9906009 discusses it; original JCP 1967).
2. S. Chin & C. Scuro, "Exact time-reversal invariance in linearized
   leapfrog integration", and the exact-evolution analysis of symplectic
   lattices — arXiv math-ph/0408004 (verifying paper for both laws used here).
3. H. Weyl, "Über die Gleichverteilung von Zahlen mod. eins", Math. Ann. 77
   (1916) — additive low-discrepancy (Kronecker/Weyl sequences).
4. W. Kahan, further techniques in summation (unpublished notes), 1965;
   N. Neumaier, "Rundungsfehleranalyse einiger Verfahren zur Summation
   endlicher Summen", ZAMM 54 (1974) — Kahan/Neumaier compensated summation.
5. CORDIC: J. Volder, "The CORDIC Trigonometric Computing Technique", IRE
   Trans. EC-8 (1959); J. Walther, "A unified algorithm for elementary
   functions", AFIPS 1971.
6. Halton: J. Halton "On the efficiency of certain quasi-random sequences of
   points in evaluating multi-dimensional integrals" (1960); van der Corput
   (1935) radical inverse.

## Modern / contemporary

7. M. Hochbruck & A. Ostermann, "Exponential integrators", Acta Numerica 19
   (2010) — the modern programme in which exact linear sub-steps + gentle
   kicks is formalised (used as the framing for R1/R7, not implementation).
8. Spiral/modified-frequency view of symplectic integrators applied to
   oscillator sampling: standard in the symplectic-integration literature
   (e.g. R. McLachlan notes); verified numerically here rather than cited
   for numbers.
9. The low-discrepancy claim set: Brent Roberts, "The Unreasonable Effectiveness
   of Quasirandom Sequences" (extremelearning.com.au, 2018) — secondary
   source; the R² constants (plastic constant generalisation of the golden
   ratio) were re-implemented from the algebra and the quality claims
   re-measured with our own star-discrepancy and MC oracles (one of which
   came out *against* the claim at N=1000; see FINDINGS.md).
10. B. Osgood's lecture notes / standard equidistribution theory for star
    discrepancy definitions (closed-box D* convention used in lds.mjs).

## Internal provenance

- Round 3 field trees (this lane) — the static-expression substrate that any
  `rotor` primitive would extend (RECOMMENDATIONS.md R5).
- Round 4 PhaseWorld (this lane) — kick-drift users that R2 upgrades.
- Round 6 `field-fit/1` contract (this lane) — the error-code discipline R1's
  `decay >= omega` rejection should follow.
- Round 5 `synth.mjs` WAV header layout, reused for `demo.mjs` (format-level
  reuse of our own original code from a prior round).

## Licencing

All code in this directory is original work by the Simon mathematics research
lane, MIT-compatible with lane licence; no third-party code or assets copied.
