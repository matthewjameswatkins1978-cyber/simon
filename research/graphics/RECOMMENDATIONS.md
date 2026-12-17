# RECOMMENDATIONS — research/graphics (SIMON-GRAPHICS-001)

**Round 1 deliverable**: ranked shortlist of mechanisms, reproducible evidence,
rejected alternatives, and questions for the other research disciplines.
Evidence references are to `EXPERIMENTS.md` (E1–E3) and `FINDINGS.md` (§).

Evaluation criteria (founding packet): simplicity · expressive power · AI
programmability · performance · interoperability · licensing · maintainability.

---

## 1. Ranked shortlist

### Tier A — build the kernel vocabulary on these (all data-shaped, all proven this round)

| # | Mechanism | Evidence | Why it wins |
|---|---|---|---|
| 1 | **Path-as-data** (segments as records; turtle as a pure fold) | §1, demo 01, E2 | The central representation decision: outputs are inspectable/repairable data, SVG serialises at the host edge, and `fold`/lists already exist in the kernel. LLM↔SVG research (SOURCES 15) independently favours structured vector records over raw strings. |
| 2 | **Affine transforms as 2×3 records** (`{a,b,c,d,e,f}`, SVG `matrix()` shape) | §2, E1 tests 1–3 | One mechanism serves drawing, nesting, symmetry and animation; exact verified algebra; verbatim SVG/CSS interop; trivially serialisable Simon record. |
| 3 | **Deterministic seeded noise** (`hash2`, `valueNoise2`, seed is a value) | §6, E1 tests 12–13 | The only way to honour "deterministic, bounded" *and* generative art. Makes results reproducible and model-repairable ("seed 7 exhibits the bug"). |
| 4 | **Cubic Bézier + bounded adaptive flattening** | §3, E1 tests 4–6 | One curve kind; tolerance-bounded deterministic output; caps map onto `maxListLength`; de Casteljau is stable and later differentiable-friendly. |
| 5 | **SDF fields with smooth CSG** (`min/max/smin`, domain repetition) | §4, E2 (235k px/53 ms) | Highest expressive-power-to-cost ratio in the lane; pure `point→num`; degrades gracefully to vector outlines later and upgrades to 3D raymarching without a new representation. |

### Tier B — high value, one design question each

| # | Mechanism | Evidence | Open question |
|---|---|---|---|
| 6 | **OKLab/OKLCH colour** as `{L,a,b}` / `{L,C,h}` | §7, E1 tests 14–17, demo 04 | Needs `cbrt` (or `pow`) in the math builtins; otherwise plain arithmetic. |
| 7 | **L-systems as bounded rewriting** + turtle interpretation | §5, E1 tests 10–11 | Fuel cost of string growth needs a Simon-side measurement; caps already designed. |
| 8 | **Wallpaper/symmetry groups** as `{lattice, ops: list<transform>}` | §8, demo 03 | Express 2D ops in integer lattice coordinates to kill float drift; then it is just list-of-matrices. |

### Tier C — design now, build next round

| # | Mechanism | Status | Note |
|---|---|---|---|
| 9 | **Fields as data** (SDF expression trees, `eval_field(tree, pt)`) | §9 [HYPOTHESIS] | The no-closure-friendly shape for SDFs; also generalises to Music/Logic expression trees. Round 2 first experiment. |
| 10 | **Animation tracks as emitted data** (`{property, keys:[{t,value}]}`) | §10 [HYPOTHESIS] | Host owns time; Simon emits bounded keyframe data. Shares shape with Music envelopes — candidate shared mechanism. |
| 11 | **Constraint layout (Cassowary-style)** | §11 | Defer: solver cost/bounding is real. Start with `align`/`distribute` combinators over boxes. |

## 2. Foundational creative vocabulary (proposal)

Small, composable, record-shaped — human-writable, machine-repairable. All
shapes are valid Simon values today:

```
vec2        = { x: num, y: num }
transform   = { a: num, b: num, c: num, d: num, e: num, f: num }   // SVG matrix()
segment     = { kind: "line" | "quad" | "cubic", pts: list<vec2> }
path        = { segments: list<segment>, closed: bool }
style       = { stroke: color, fill: color, width: num }
color       = { L: num, C: num, h: num }                          // OKLCH
palette     = list<color>
field       = { kind: "circle" | "box" | "segment" | "smin" | "max"
                | "repeat_x" | ... , ...args }                    // tree (Tier C)
group       = { lattice: [vec2, vec2], ops: list<transform> }     // symmetry
track       = { property: text, keys: list<{ t: num, value: num }> }
```

Actions (host-executed capability values, per SIMON-001):

```
draw.path(path, style, transform)
draw.field(field, palette, transform)          // rasterised at host edge
draw.stamp(path_or_motif, group, transform)    // orbit stamping
draw.track(track, target)                      // animation data to host
```

Recipe style (what a model writes) — the demo-01 pipeline in miniature:

```
lsystem(axiom, rules, n)  →  fold(turtle)  →  segments  →  draw.path(...)
field_tree combinators    →  draw.field(...)
motif ++ group            →  draw.stamp(...)
```

This vocabulary deliberately mirrors what the four demos already execute.

## 3. Architecture sketch

- **Kernel (Simon)**: builds values — paths, transforms, fields, groups, tracks —
  with bounded pure functions; emits `draw.*` action values.
- **Host**: validates and executes actions; owns rasterisation (canvas/SVG/WebGL),
  time, export (SVG/PDF/PNG), and any capability like file saving.
- **Export-first**: SVG is the canonical interchange (path data + `matrix()` +
  `oklch()` map 1:1 from the vocabulary). Raster is a renderer, not the source of
  truth. Loop–Blinn / SDF shading is a future *renderer* behind the same data.
- **3D without a 3D engine**: fields extend to 3D for raymarched stills; meshes,
  scene graphs and material systems stay out of scope (see rejections).

## 4. Rejected alternatives (with reasons)

| Alternative | Verdict | Reason |
|---|---|---|
| Full 3D engine / scene graph (Three.js-style) | **Reject for Simon core** | Huge surface, retained mutable state, dependency gravity — contradicts tiny/bounded/embeddable. 3D arrives as field extension only. |
| Geometric algebra rotors as the primary transform representation | **Reject as primary** | Mathematically beautiful (slerp for free) but adds an algebraic vocabulary cost for humans and models; 2×3 matrices match SVG interop exactly. Rotors may return as an optional module. |
| Raw SVG/XML strings as the internal representation | **Reject** | Verbose, fragile for model repair (LLM4SVG research agrees); records serialise to SVG at the boundary instead. |
| Raster-only / supersampled rendering as the source of truth | **Reject** | Resolution-dependent, not inspectable; SDF raster is a *renderer* of data, not the data. |
| Iterative simulation in-kernel (reaction–diffusion, physics) | **Reject for core** | Convergence/parameter fragility breaks bounded deterministic planning; possible later as budgeted host-side field synthesiser. |
| Differentiable/neural rendering (diffvg-class) | **Reject for core** | Nondeterministic, heavyweight dependencies; monitor as ecosystem only. |
| Constraint solver in the kernel (Round 1) | **Defer** | Worst-case bounds and solver size are out of proportion; align/distribute combinators first. |
| Ambient RNG capability for generative art | **Reject** | Breaks reproducibility and the no-ambient-authority law; seeded pure hash replaces it (Tier A #3). |
| Two curve kinds (quadratic + cubic) | **Reject** | One kind (cubic) covers the design space; quads convert at the host edge. Simplicity wins. |

## 5. Shared mechanisms with Music, Mathematics, Logic

- **Transforms = actions on parameter domains.** Affine maps (Tier A #2) apply to
  geometry *and* to time (tempo maps). One vocabulary, two disciplines.
- **Orbits = repetition with structure.** Wallpaper groups (Tier B #8) and
  musical canons/tiling rhythms are translation orbits of a motif; the
  group-orbit guarantee (symmetry by construction) transfers verbatim.
- **Palettes ↔ scales.** OKLCH palettes and pitch scales are bounded,
  well-spaced samples of perceptual spaces (§7).
- **Rewriting and trees.** L-systems (Tier B #7) are term rewriting; field
  expression trees (Tier C #9) are expression trees — the same "combinator tree
  as data" idea should be shared with Logic's evaluator and Music's effect
  chains.
- **Tracks.** Keyframe tracks (Tier C #10) = envelopes; Music's ADSR and
  graphics' animation curves should be one data shape.

## 6. Questions for the other disciplines

**To Music:**
1. Do envelope/ADSR data and graphics animation tracks unify as one `track`
   shape (`{property, keys}`)? Same interpolation policies?
2. Is the palette↔scale analogy usable as a design rule (perceptually uniform
   spacing in both), or does musical consonance add structure we lack in colour?
3. Canons as 1D group orbits: do rhythm-tiling results (e.g. Vuza canons)
   suggest symmetry-group tooling for Music?

**To Mathematics:**
1. Exact-arithmetic policy: floating 2×3 matrices drift under repeated
   composition. Should group ops stay integer in lattice coordinates (as demo 03
   does) and touch floats only at the basis map?
2. Is there a small exact representation for rotation by 30/45/60° that avoids
   both drift and symbolic-algebra weight (for symmetry groups + turtle angles)?
3. Which properties of de Casteljau subdivision matter for *bounded* flattening
   error proofs (we verified empirically; want the theorem statement)?

**To Logic:**
1. Bounded rewriting (L-systems with caps) vs bounded evaluation (Simon's fuel):
   one shared mechanism for "expand with a budget and report truncation"?
2. Field trees as first-order terms: does Logic's evaluator want to share the
   `eval_field(tree, point)` interpreter shape (pattern match on `kind`)?
3. Constraint layout (Cassowary) is linear arithmetic + priorities — is that in
   Logic's Round 1 scope, or should graphics keep it host-side?

**To all (cross-cutting):** should `noise2(x, y, seed)` be a kernel builtin
(cheap, pure, deterministic) or a host capability? Graphics argues builtin.

## 7. Round 2 candidates (this lane)

1. `.simon` ports of Tier A mechanisms with fuel measurements (especially
   `eval_field` trees — Tier C #9).
2. SVG export function with golden-file tests against reference renderers.
3. Track/animation prototype (host-side interpolation) and its Music overlap.
4. Exact group-op representations (integer lattice coordinates) extended to all
   17 wallpaper groups.
5. Optional: reaction–diffusion as a budgeted host-side field synthesiser.
