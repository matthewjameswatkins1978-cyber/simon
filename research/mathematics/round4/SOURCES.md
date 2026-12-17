# SOURCES — SIMON-MATH-004

Consulted 2026-12-17 via web search. Ideas cited; all code original, MIT-compatible
per packet. No downloads beyond search result pages.

## Coupled oscillators / morphogenesis
- Kuramoto, "Self-entrainment of a population of coupled non-linear oscillators",
  Int. Symp. Mathematical Problems in Theoretical Physics, Lecture Notes in Phys. 39,
  Springer, 1975. — the phase-only coupling model used in Spike D.
- Acebrón, Bonilla, Pérez Vicente et al., "The Kuramoto model: A simple paradigm for
  synchronization phenomena", Rev. Mod. Phys. 77, 137 (2005),
  doi:10.1103/RevModPhys.77.137 — synchrony transition, order parameter R.
- Turing, "The chemical basis of morphogenesis", Phil. Trans. R. Soc. B 237 (1952) —
  reaction–diffusion pattern formation; considered, not spiked (see FINDINGS).
- Pearson, "Complex Patterns in a Simple System", Science 261, 189–192 (1993),
  doi:10.1126/science.261.5118.189 — Gray–Scott pattern zoo; deferred candidate.
- Yokoi, Yamada, Nozaki, "Exact Phase Solutions of Nonlinear Oscillators on
  Two-dimensional Lattice", J. Phys. Soc. Jpn 73 (2003), doi:10.1143/JPSJ.73.358 —
  lattice phase waves, background for the observed intermediate-K vortex regime.

## Discrete exterior calculus
- Hirani, "Discrete Exterior Calculus", Caltech PhD thesis (2003),
  doi:10.7907/zhy8-v329 — incidence operators, discrete forms, Stokes by construction.

## Constraint projection
- Müller, Heidelberger, Hennix, Ratcliff, "Position Based Dynamics", J. Vis. Commun.
  Image Represent. 18 (2007), doi:10.1016/j.jvcir.2007.01.005 — constraint projection
  and pairwise separation passes adapted in Spike C.

## Wavelets
- Haar (1910) via standard orthonormal formulation; teaching treatments consulted
  (UPenn CIS wavelet image-compression notes; IAENG IJAM 36:1, arXiv:1010.4084) —
  averaging/differencing cascade, sparsity of edge-like content. Spike B's negative
  smooth-tone result is our own measurement, consistent with Haar's known
  piecewise-constant basis.

## Prior rounds (this repo)
- Round 2 (`round2/safelib.mjs`): safe-int rationals — music onset clock in Spike D.
- Round 3 (`round3/field.mjs`): field trees + forward-dual gradient — geometry,
  avoidance steering and Spike C's Jacobians.
