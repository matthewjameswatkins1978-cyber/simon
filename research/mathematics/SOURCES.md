# SOURCES — SIMON-MATH-001

All sources consulted 2026-12-17 via web search. No purchases, no large downloads. Licensing: papers/books are cited as ideas; no code was copied. Prototype code in `prototypes/` is original, MIT per packet.

## Automatic differentiation
- Baydin, Pearlmutter, Radul, Siskind, "Automatic Differentiation in Machine Learning: a Survey", JMLR 18(153), 2018. https://jmlr.org/papers/v18/17-468.html — Established: forward mode = dual-number arithmetic; reverse mode needs a tape (relevant to rejecting reverse AD for Simon).
- Hoffmann, "A Hitchhiker's Guide to Automatic Differentiation", 2016. https://arxiv.org/abs/1411.0583 — dual-number formulation.

## Geometric algebra
- Doran, Lasenby, Lasenby, "Conformal Geometry, Euclidean Space and Geometric Algebra", 2002. https://arxiv.org/abs/cs/0203026 — why CGA unifies Euclidean ops, and (implicitly) its 32-component cost in 3D.
- Dorst, Fontijne, Mann, *Geometric Algebra for Computer Science*, 2007 (and Eurographics 2004 tutorial, Hildenbrand et al.) — implementation cost is dominated by multivector representation; generated/specialised code is the standard remedy.
- Matsantonis, Hildenbrand, Lasenby, "The Cost of the Characteristic Multivector", Adv. Appl. Clifford Algebras, 2026 — cutting-edge evidence that GA cost questions are still about specialisation, not the algebra.

## Rhythm / pattern mathematics
- Toussaint, "The Euclidean Algorithm Generates Traditional Musical Rhythms", BRIDGES 2005. https://archive.bridgesmathart.org/2005/bridges2005-47.html — Bjorklund/Euclidean rhythms; Established.
- Bjorklund, "The Theory of Rep-Rate Pattern Generation in the SNS Timing System", Los Alamos, 2003 (via Toussaint).

## Integrators / dynamical systems
- Hairer, Lubich, Wanner, *Geometric Numerical Integration* (Springer) — symplectic methods conserve a modified Hamiltonian; energy error bounded, not merely small. Established textbook result.
- Comparative long-run oscillator evidence: diferansiyel.com (2025) and physicskit gallery — RK4 energy error grows ~linearly and overtakes Verlet at long horizons; reproduced qualitatively in our prototype at short horizon (EXPERIMENTS.md).

## Numbers: rationals, intervals, posits, exact reals
- Johansson, "Arb: Efficient Arbitrary-Precision Midpoint-Radius Interval Arithmetic", 2016. https://arxiv.org/abs/1611.02831
- Tang et al., "A Cross-Platform Benchmark for Interval Computation Libraries", 2021. https://arxiv.org/abs/2110.06215 — interval support is non-standard in mainstream languages.
- Fateman, "Computation with the Extended Rational Numbers and an Application to Interval Arithmetic", UC Berkeley — rational+interval tradition in CAS/Lisp.
- Gustafson, *The End of Error* / posit standard (2019+); critical coverage via Next Platform (2019) and Unum literature — posits lack mainstream hardware/language support; relevant to rejection.
- Rival (Pancheckha et al.), Racket — interval arithmetic for robust error estimation in practice.

## Compositional / structural mathematics
- Fong & Spivak, *An Invitation to Applied Category Theory* (2019); AlgebraicJulia/Catlab.jl — compositional modelling is real and valuable as a *design discipline*; Catlab's scale (a Julia CAS) is evidence against embedding it in a tiny runtime.
- Hirani, "Discrete Exterior Calculus", Caltech PhD thesis 2003; Bell & Hirani, "PyDEC", ACM TOMS 2012 — DEC needs simplicial meshes + Hodge stars; power/cost mismatch for Simon now.

## Signed distance fields (practice source)
- Quilez, distance-function corpus (iquilezles.org) — de facto standard SDF combinator algebra (min/max/smooth-min); Established practice, not a paper.
