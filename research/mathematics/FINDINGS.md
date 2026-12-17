# FINDINGS — SIMON-MATH-001

## The shared abstraction (Established + Experimental evidence)
Graphics, music, animation and simulation in Simon are all **bounded sequences transformed by composable functions**: turtle steps, note patterns, keyframe samples, integrator traces. Simon's `list<T>` + `map/fold/repeat` already is that calculus. The highest-leverage mathematics is therefore not a new type system but a small set of *sequence/field/shape algebras* that plug into lists and records:

1. **Derivatives as values (dual numbers)** — sensitivity of any creative parameter (tuning a curve, easing, physical parameter) for free, exactly, in ~14 lines.
2. **Structure-preserving time-stepping** — named integrators so simulations don't silently gain/lose energy.
3. **Pattern algebra** — maximally-even (Euclidean) rhythms, rotation/reversal/interleave: the same ops generate musical rhythm, tiling, dithering and step sequencing.
4. **Shape algebra (SDFs)** — shapes as scalar fields combined by min/max/smooth-min; resolution-independent graphics from arithmetic Simon already has.
5. **Exact discrete quantities (rationals)** — rhythm ratios, pitch ratios (3:2, 5:4), frame timing: quantities where *equality* matters and floats lie (`0.1+0.2 != 0.3` reproduced in tests).
6. **Rotors in 2D (restricted geometric algebra)** — one sandwich product replaces matrix/trig bookkeeping for rotation+reflection and composes cleanly; full GA does not survive the cost test (below).

## Per-area verdicts
| Area (packet) | Verdict | Why (one line) |
|---|---|---|
| Applied category theory | Adopt as design discipline, **reject as runtime** | Simon's combinators already are the useful fragment (functor-like `map`, fold/catamorphism); Catlab-scale machinery violates "tiny". |
| Geometric algebra | **Adopt 2D rotors only**; reject full GA/CGA | Cl(2,0) rotor = 4 floats, ~20 lines; CGA multivector = 32 components in 3D with representation-dominated cost (Dorst et al.). |
| Computational topology | Reject (Round 1) | Persistent homology needs simplicial complexes + matrix reduction; no founding-discipline workload in W1–W6 needs it. Revisit if mesh/scan data arrives. |
| Discrete differential geometry / DEC | Reject (Round 1) | Needs meshes, dual complexes, Hodge stars (Hirani); Simon has no mesh type. SDFs give 80% of the creative payoff at 1% of the machinery. |
| Automatic differentiation | **Adopt forward dual numbers**; reject reverse AD | Forward = pure arithmetic, no tape, fits fuel model; reverse needs a recorded graph (Baydin et al.) — hostile to bounded, inspectable plans. |
| Constraint solving / optimisation | Reject general solver; adopt *interval bounds* as library idea | A SAT/SMT/LP solver dwarfs Simon's kernel; dual numbers already give gradient-free creative tuning + local descent. |
| Dynamical systems | **Adopt named symplectic integrators** | Reproduced: explicit Euler energy ×10^108 in 100k steps; symplectic Euler (already in W4!) bounded at 2.6% max relative error. |
| Stochastic processes | **Adopt seeded hash PRNG only** | Determinism is a founding principle; splitmix32 gives reproducible "randomness" for generative art/music in ~10 lines. Reject distributions zoo for now. |
| Modern numerical representations | Reject posits/unums | No JS/hardware support; Simon runs on IEEE doubles everywhere. Would break interoperability for speculative gain. |
| Exact rational + dimensional analysis | **Adopt rationals for discrete time/ratio**; units as checker-level hypothesis | BigInt rationals are exact and cheap enough at pattern scale (measured); runtime units cost a type-system change — flag for language lane, don't prototype blind. |
| Combinatorics / pattern mathematics | **Adopt** (Euclidean rhythms + sequence ops) | One mechanism, three disciplines (music rhythm, visual tiling, sequencing). |
| Efficient mathematical computation | Adopt *specialisation* principle | GA literature's real lesson: generate specialised scalar code (which Simon's scalar `num` forces anyway) rather than generic multivector engines. |

## Non-obvious findings
- **W4 is already symplectic** (Experimental evidence, code inspection): `next_pos` uses `next_vel`. The risk is a future "simplification" to explicit Euler destroying long-run behaviour invisibly. Naming the method in docs/examples is a near-zero-cost safeguard.
- **RK4 is not the safe default it appears to be** (Established; consistent with our short-horizon data): its energy error is smallest at moderate horizons but grows ~linearly forever, while Verlet's is bounded. For *open-ended creative simulation* bounded beats accurate-then-drifting.
- **Rational arithmetic's win is equality, not magnitude** (Experimental evidence): float error after 3600 additions of 1/3 was only 6.4e-12 — but `rat(1,3)*3 == 1` *exactly*, forever, which is what rhythm/pitch/loop-boundary logic actually tests.
