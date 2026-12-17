# FINDINGS — research/graphics (SIMON-GRAPHICS-001)

Mechanism catalogue for a Simon graphics architecture. Evidence labels:
**[ESTABLISHED]** settled result elsewhere; **[EXPERIMENTAL]** demonstrated in
this lane with recorded evidence; **[HYPOTHESIS]** plausible, needs testing;
**[SPECULATION]** exploratory. Cost figures are *observed in this lane*
(reference JS implementation), not vendor claims.

Everything below assumes the SIMON-001 constraint set: pure bounded evaluation,
records/lists/nums only, no closures, no recursion, no ambient randomness,
output as action *values* the host validates. This forces one overarching
principle:

> **Graphics in Simon should be data all the way down.** Paths, transforms,
> palettes, symmetry groups, fields and animation tracks are records/lists the
> kernel can construct, inspect and repair; *drawing* is a host-side action at
> the very end. (Principle; design judgement, not yet an experiment.)

---

## 1. Path-as-data with the turtle as a pure fold — [ESTABLISHED] + [EXPERIMENTAL]

A turtle is a fold over a command list with state
`{x, y, heading, width, stack}`; its output is a list of segments
`{x1, y1, x2, y2, w}` — i.e. **path data**, not pixels. Logo/Turtle lineage is
well established (Abelson & diSessa 1981; Papert 1980).

- Evidence: demo 01 (L-system plant, 130 segments at default settings;
  screenshot `evidence/01-turtle-plus.png`); turtle fold and path emission run
  inside the tested `geom.js` ecosystem.
- Why it fits Simon: `fold` over lists is already a kernel builtin; stack push/pop
  is a list; segments are records. No closures or recursion needed (depth comes
  from bracket structure, iteration from `repeat`/`fold`).
- AI programmability: high. Turtle commands are a tiny alphabet; path records are
  trivially inspectable and patchable (`patchNode`-friendly).
- Cost: ~40 lines of mechanism; O(commands) time, O(segments) memory.

## 2. Affine transforms as 2×3 matrices (SVG-compatible records) — [ESTABLISHED] + [EXPERIMENTAL]

`{a, b, c, d, e, f}` mapping `(x,y) → (ax+cy+e, bx+dy+f)` — literally SVG/CSS
`matrix()`. Composition is 6 multiply-adds per pair; application is 4.

- Evidence: tests verify rotate(90°) exactness, associativity of `mul`, and
  `invert∘m = id` on sample points to 1e-9. Demos 01/03 use these throughout.
- Interop: serialises to SVG `transform` and CSS `transform` verbatim (demo 03
  stamps do exactly this).
- Shared with Music: affine maps on a *time* parameter (tempo maps, ritardando)
  have identical algebra — see Questions. Shared with Mathematics: group actions.
- Cost: ~35 lines; negligible runtime.

## 3. Cubic Bézier curves + de Casteljau + bounded adaptive flattening — [ESTABLISHED] + [EXPERIMENTAL]

Cubic Béziers as the single curve primitive; evaluation by Bernstein weights or
de Casteljau (numerically better); deterministic subdivision to polylines with
an explicit tolerance and hard depth/point caps.

- Evidence: tests verify de Casteljau midpoint == closed-form t=0.5 to 1e-12,
  and (property test) max deviation of 200 curve samples from the flattened
  polyline ≤ tolerance (0.25 user units in the run). Degenerate straight
  control polygons collapse to 2 points (no waste).
- Bounded by construction: subdivision stack depth ≤ 18, output ≤ 65,536 points
  — mappable to Simon limits (`maxListLength`).
- Why not quadratic-only: SVG and most literature standardise on cubics; one
  curve kind beats two (simplicity). Arcs can flatten to cubics at the host edge.
- Cost: ~50 lines; worst case O(2^depth) bounded by caps.

## 4. Signed distance fields with smooth CSG — [ESTABLISHED] + [EXPERIMENTAL]

A shape is `fn point -> num` (or, see §9, a *field expression tree* evaluated by
a pure interpreter). Union/intersection/difference = min/max/negate; organic
blending = polynomial `smin` (Quilez); repetition = arithmetic on the sample
point (`repeat1`).

- Evidence: tests verify known distances (sdCircle(3,4)−5 = 0 exactly; sdBox
  face distance 1 exactly) and the smin bound
  `min(a,b) − k/4 ≤ smin(a,b,k) ≤ min(a,b)`; demo 02 evaluates 235,200 points in
  **53 ms single-threaded JS** with live blend/repeat/band controls.
- Expressive power vs cost: the demo scene (~20 lines of recipe) produces
  blended, repeated, contoured organic forms — the highest ratio of visual result
  to mechanism in the whole lane.
- Determinism: one evaluation per pixel; no accumulation, no iteration count to
  tune (unlike reaction–diffusion, see §11).
- 3D path without a 3D engine: the same functions extend to `point3` and
  raymarch later; the 2D rasterisation case is just a bounded double loop.
- Cost: primitives ~5 lines each, smin 4 lines; raster cost O(pixels × tree).

## 5. L-systems / parallel rewriting as bounded iterative folds — [ESTABLISHED] + [EXPERIMENTAL]

Rewrite a string for a fixed iteration count with a rule table; interpret the
result with a turtle. Simon cannot recurse, but rewriting is iteration — one
`fold` per round over the current string.

- Evidence: tests reproduce Lindenmayer's algae Fibonacci words exactly
  (A, AB, ABA, ABAAB, ABAABABA, ABAABABAABAAB); explicit `maxLen` cap is
  enforced and *reported* (truncation is a value, not a crash). Demo 01 renders
  the classic branching plant from 2 rules.
- AI programmability: rules are a record literal; tiny source, huge output —
  ideal for model-generated recipes with bounded explosion (caps keep planning
  fuel-safe).
- Cost: O(string length × iterations), both caller-bounded.

## 6. Deterministic seeded hash / value noise — [ESTABLISHED] + [EXPERIMENTAL]

Generative art needs "randomness", but Simon must stay deterministic and have no
ambient authority. Resolution: a pure integer hash `hash2(x, y, seed) -> [0,1)`
and smooth `valueNoise2`, where **the seed is an ordinary value**.

- Evidence: tests verify determinism, range, seed-sensitivity, and continuity
  across lattice lines (smoothstep interpolation, |Δ| < 1e-5 at joins). Demo 01
  uses `(seed, step)` hashing for branch jitter — same seed, same plant.
- Why not `Math.random`-style capability: reproducibility is a founding
  principle; seeded pure functions also make AI repair tractable ("seed 7 gives
  the bug").
- Hypothesis: a `noise2` builtin (or host capability) will be the single most
  used generative primitive after transforms. [HYPOTHESIS] until a Simon-side
  port is measured for fuel cost.

## 7. OKLab/OKLCH colour as plain numbers — [ESTABLISHED] + [EXPERIMENTAL]

Colour = `{L, a, b}` or polar `{L, C, h}`; conversions are two cube roots and
3×3 matrices (Ottosson 2020). Interpolate in OKLCH (shortest hue arc).

- Evidence: round-trip sRGB↔OKLab within 2e-6 (float64 floor measured at
  1.293e-6); published red constants reproduced to 1e-4. Demo 04 measures
  midpoint lightness error: naive sRGB −0.119/−0.047/−0.078 vs OKLCH
  +0.019/+0.033/… — and the OKLCH residual is **sRGB gamut clamping + 8-bit
  quantisation**, not interpolation error (measured, stated in the demo).
- Simplicity: all operations are the arithmetic Simon already has
  (`sqrt/sin/cos` + `^3` via multiplication; `cbrt` would be one new builtin or
  `pow(x, 1/3)` — see Questions).
- Interop: CSS Color 4 speaks OKLab/OKLCH natively; SVG output can carry
  `oklch()` values.
- Shared with Music: a palette is a bounded, well-spaced sample of a perceptual
  space — the exact structural role of a scale in pitch space.

## 8. Symmetry groups as finite lists of transforms — [ESTABLISHED] + [EXPERIMENTAL]

A wallpaper group = `{ lattice: [b1, b2], ops: list<transform> }`. Stamping a
motif through every isometry × lattice copy yields a pattern whose symmetry is
**invariant by construction** (union of a group orbit).

- Evidence: demo 03 (p1/p2/pm/p4m/p6m), p4m = 8 ops × 81 copies = 1,296 stamped
  strokes (`evidence/03-symmetry.png`); group ops displayed as 2×3 records.
- Mathematical weight, engineering cost: the 17-group classification is a hard
  theorem we get for free; implementation is a list + the same `mul/apply` as §2.
- Precision caution [EXPERIMENTAL note]: compute isometries in *integer lattice
  coordinates* and map through one basis (as demo 03 does) to avoid float drift
  composing 2×3 matrices repeatedly.
- Shared with Mathematics: group actions, orbits, fundamental domains. Shared
  with Music: canons are translation orbits of a motif in 1D.

## 9. Fields as data (SDF expression trees), not function values — [HYPOTHESIS]

Simon has no closures, so an SDF cannot be "a function value" easily. But a
field can be a **record tree**: `{ kind: "circle", center, r }`,
`{ kind: "smin", k, left, right }`, `{ kind: "repeat_x", spacing, inner }`,
evaluated by one bounded pure interpreter (`fn eval_field(tree, point) -> num`).

- Status: the demo used plain JS functions; the tree design is inferred from
  Simon's no-closure rule and is the strongest candidate for the kernel-side
  representation. Needs a fuel-cost experiment in Round 2.
- AI programmability: a tree is a syntactic value — models can generate, inspect
  and patch it node-by-node; repairs are local. This generalises the pattern
  "combinator trees as data" to Music (event/effect trees) and Logic
  (expressions).

## 10. Animation as emitted tracks; host owns time — [HYPOTHESIS]

Simon plans are bounded and event-driven; unbounded time cannot live in the
kernel. Proposal: Simon emits `track` values
`{ property, keys: [{ t, value }] }` (keyframe data, bounded lists); the host
interpolates over wall-clock time and keeps authority.

- Status: no prototype this round. Cheap to test (linear interpolation is 3
  lines). Rejected alternative: putting a `t` loop in kernel programs — breaks
  boundedness/purity model.
- Shared with Music: note envelopes and graphics animation tracks are the same
  data shape — strong candidate for a shared Simon-wide mechanism.

## 11. Frontier & neighbours (surveyed, not adopted)

- **Reaction–diffusion / Turing patterns** [ESTABLISHED science, unprototyped]:
  extraordinary organic patterning (Turing 1952; Gray–Scott), but iterative
  solvers are slow to converge and parameter-fragile — poor fit for bounded
  planning. Round 2 candidate as a *host-side* field synthesiser with fixed
  iteration budget.
- **Differentiable vector graphics (diffvg, Li et al. 2020)** [ESTABLISHED
  frontier]: bridges raster/vector via autodiff; powerful for learning-based
  editing but nondeterministic and dependency-heavy — explicitly not kernel
  material; watch as ecosystem.
- **LLM↔SVG research (LLM4SVG/SVGen/Chat2SVG, 2024–25)** [ESTABLISHED frontier]:
  evidence that semantic, structured vector tokens beat raw path strings for
  model generation/editability — supports the path-records-over-SVG-strings
  decision (§1).
- **Geometric algebra rotors** [ESTABLISHED maths]: cleanest rotation
  interpolation (slerp falls out), but a whole new algebraic vocabulary for
  humans and models; 2×3 matrices win on simplicity/interop. Keep rotors as an
  optional advanced module, not the core representation.
- **Constraint layout (Cassowary)** [ESTABLISHED engineering]: incremental
  linear constraint solving is the right tool for UI layout, but a solver is a
  large mechanism with hard-to-bound worst cases. Defer; start with
  align/distribute combinators over boxes.

---

## Cost summary (observed)

| Mechanism | Mechanism LOC (geom.js) | Measured cost |
|---|---|---|
| Affine 2×3 | ~35 | composition 6 madds; exact tests |
| Bézier + flatten | ~50 | tolerance-bound verified on 200 samples |
| SDF + smin + repeat | ~35 | 235,200 px in 53 ms (JS, 1 thread) |
| L-system rewrite | ~20 | O(n·iters), cap enforced |
| Hash / value noise | ~25 | O(1) per sample, deterministic |
| OKLab/OKLCH | ~70 | round-trip ≤ 2e-6; red const ≤ 1e-4 |
| Turtle fold | ~30 (demo 01) | 130 segments from 2 rules × 4 rounds |

The complete reference implementation is ~275 lines including comments. The
entire foundations layer for Simon graphics — transforms, curves, fields,
grammars, noise, colour — is smaller than one typical rendering dependency.
