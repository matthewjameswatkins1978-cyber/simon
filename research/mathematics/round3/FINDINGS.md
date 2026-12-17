# FINDINGS — SIMON-MATH-003: pure field expression trees

Question (integration register, Commission 3): can one bounded, non-recursive algebraic
tree unify 2D SDF graphics, musical control envelopes/modulators, animation, visualisation,
simulation and signal fields under one pure library without closures? **Yes — with a
primitive-operator tree, not a shape-kind tree.** Evidence below; all numbers measured
(`EXPERIMENTS.md`), Node v24.19.0, this machine.

## The representation that survived
A field is frozen plain-data arrays: `["mul", ["coord",0], ["sin", ["coord",1]]]`.
Two sorts only — scalar `S` and fixed vectors `V2|V3` — over input `R^n`, `n ≤ 4`
(`x, y, z, t` covers graphics, animation, signals; time is just a coordinate).
Nineteen operators total: constants/coordinates, `add sub mul div neg abs sin cos exp
sqrt min max clamp smin`, vector `vec vconst vadd vsub vneg vscale dot len comp`, and
one composition operator, `warp`. That closed set expresses every workload tried:

- **SDF graphics**: `smin(sdCircle, sdBox)` — named shapes are *constructors that expand
  to primitives* (`sdCircle` = `len(vec(x−cx, y−cy)) − r`), not node kinds.
- **Music/visual control**: the same tree at `n=1` is an envelope
  (`min(clamp(t/a), clamp((e−t)/(e−s)))`); at `n=3 (x,y,t)` it is an animated field.
- **Simulation/visualisation**: vector fields (a 2-D flow) are `V2` trees built from the
  same scalar operators; `dot`/`len` reduce them back to scalars (energy, speed).
- **Procedural composition**: `warp(f, g)` evaluates `f` at `g(p)` — domain warping,
  the standard procedural-graphics composition, is one node and composes with everything.

## Primitive tree vs shape-kind tree (the register's `{kind:"circle"|"box"|…}` sketch)
| | Primitive operators (this prototype) | Per-domain kinds |
|---|---|---|
| SDF scene size | 37 nodes / 380 B JSON | ~3 nodes — smaller for pure SDF scenes |
| Envelope, flow, warp, signals | same 19 ops, no additions | each domain adds kinds + evaluator cases in *every* host |
| New shape (capsule, ring, …) | library constructor, zero evaluator change | new kind, new case in tree/VM/tape/dual evaluators (4 places here) |
| Cross-domain composition | free (`warp`, `smin` of envelope-modulated SDF, …) | kinds do not compose across domains |

Verdict: kinds are sugar, primitives are the contract. Ship constructors for named
shapes (they read well and `describe()` can show the expansion); never let them into
the node set. This keeps the evaluator surface at 19 ops forever.

## Evaluation economy (measured, 65 536-point grid)
- Tree-walk is the reference semantics, not the engine: SSA register tape is
  **2.7× faster** on the SDF scene (0.80M vs 0.29M pts/s), stack VM 1.9×.
- Structural CSE is real money where subexpressions repeat: the shared-subexpression
  field compiles 17 nodes → 7 tape instructions and runs **2.7× faster** than the tree.
  Artists repeat subexpressions constantly (noise octaves, mirrored shapes), so CSE is
  the single highest-value optimisation — and it is structural hashing at compile time,
  not symbolic rewriting.
- Warp costs nothing special in the tape: the warped field is *inlined* against the
  warp's registers, so CSE crosses warp boundaries (33 nodes → 21 instructions).
- Fuel becomes exact: tape/VM cost is the static instruction count, knowable *before*
  evaluation. Tree-walk fuel is a dynamic counter. For Simon's fuel model the compiled
  forms give the host a hard, pre-computable bound per point.

## Differentiation: narrowly justified
Forward dual numbers only, scalar fields, one coordinate at a time (≤ 4 passes):
- Max dual error vs analytic gradient over 200 seeded points: **4.4e-16** (rounding
  level); central finite differences at h=1e-4: 3.3e-9 — and dual is **~2× faster**
  (0.13M vs 0.07M gradient-points/s) because FD pays 4 tree evaluations.
- The justified uses are concrete: SDF normals (gradient is a unit vector off-centre —
  tested), envelope slope, creative parameter tuning (extends Round 1's rank-1 finding).
- **Rejected**: vector Jacobians (no workload in the register needs one; cost is
  `dim ×` a vector-dual pass — revisit only with a deformation/physics demand),
  symbolic derivative trees and reverse mode (tape machinery; Round 1 rejection stands,
  reaffirmed: nothing here needed them). `abs/min/max/clamp` use branch/subgradient
  conventions at kinks, documented, never hidden.

## Numerical stability (designed-in, tested)
- `len` is `hypot`: `len(1e200, 1e200)` is finite where `sqrt(x²+y²)` returns `Infinity`
  (both facts asserted in tests). Overflow is designed out at the one place creative
  fields routinely hit it.
- `smin`'s blend radius `k` and `clamp`'s bounds are *finite constants baked into the
  node*, so no field-valued denominator can blow up the blend.
- Every operator checks its result: non-finite values and `sqrt(<0)` are **errors**
  (`NON_FINITE` / `DOMAIN`), never silent `Inf`/`NaN` propagating into a frame. The
  cost of this honesty is real: legitimate unbounded fields (raw `exp`) must be written
  `exp(clamp(x, −30, 30))` — we judge visible rejection better than a white frame.
- Constants enter only finite: `parseField('["const",1e999]')` is rejected at the
  boundary even though JSON itself parses it to `Infinity`.

## Bounds are part of the format
Depth ≤ 48, nodes ≤ 512, input dim ≤ 4, coordinates range-checked, sorts checked
(`V2` never silently meets `V3`), warp must be dimension-preserving. Untrusted JSON is
validated once by `parseField`; the compiled tape then runs with no per-node checks.
A 599-node balanced tree and a 60-deep chain are both rejected in tests.

## What this is not
No simplification, no normal forms, no equation solving, no symbolic derivatives, no
`eval`/`Function` anywhere — the tree is data, the evaluators are three small switches.
It is an evaluation contract, deliberately too weak to become a CAS.
