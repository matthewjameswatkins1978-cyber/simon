# SIMON v0.1.0 mathematics capability audit

**Method.** Read-only inspection of accepted release `v0.1.0` at merge
`9794085` via `git show v0.1.0:<path>`. No production file was changed and no
release qualification suite was rerun. Source anchors are release-relative.

## 1. Verified release inventory relevant to visual mathematics

### Core kernel (`src/core/builtins.ts`, release `v0.1.0`)

- Arithmetic/trigonometry: `abs`, `min`, `max`, `clamp`, `floor`, `ceil`,
  `round`, `sqrt`, `sin`, `cos`; exact rational constructor `rat`.
- Sequence/combinator shell: `map`, `map_ctx`, `filter`, `fold`, `repeat`,
  `concat`, `flatten`, `range`, `reverse`, `slice`, `zip_with`, `scan`, `rotate`,
  `interleave`, `cycle`, `euclid`, `hold`.
- No general recursion, unbounded loop, mutation or dynamic code generation.

Consequence: bounded generation, recurrence traces and event structures can be
composed without new syntax. Spatial neighbour access and arc-length search are
awkward in pure combinators, which is where the few gaps below arise.

### Pure libraries (`src/stdlib/`)

| Library | Verified relevant functions | Consequence |
|---|---|---|
| `std.math` | `pi`, `tau`, `mod`, `lerp`, `atan2`; exact oscillation cells `osc_bake`, `osc_step`, `osc_velocity`, `osc_renorm`; `step_symplectic_euler`, `step_verlet_harmonic`; `sum_compensated` | Harmonic rotation/spiral and stable stepping already exist; no new oscillator primitive justified. |
| `std.rand` | `next` and `int` (Mulberry32 state threading); `hash(seed,x)`; `lowdisc_1d` (golden); `lowdisc_2d` (plastic-constant R²) | Seeded disorder and low-discrepancy sampling already covered. |
| `std.time` | exact rationals `rat`, `add`, `sub`, `mul`, `cmp`, `eq`, `to_ticks`, `in_window` | Exact loop/onset identity and polyrhythm available. |
| `std.pattern` | note/rest segments, onsets, rotate, reverse, transpose, invert, `euclid`, query window, stack, with_pitches, scale_time, canon, chord, track, arrange | A real event algebra already crosses music and visuals. |
| `std.gfx` | 2×3 affine matrices (`mat_id/translate/scale/rotate/mul/inv/apply_pt`), `turtle_path`, `bezier_pts`, adaptive `bezier_path`, `hsl_hex`, `sd_circle`, `sd_box`, `smin`, `edt_mask`, `edt_sample` | Symmetry, vector paths, curve flattening, SDF fields, EDT and HSL already exist. |
| `std.scene` | circles, rectangles, lines, polygons, polylines, text; style; translate/rotate/scale; add/replace/clear/compose; bounds: 500 elements, 256 points/element | Declarative scene composition exists but has no pixel/framebuffer feedback or native batch instance type. |

### Baby Maths host/library layer (`src/baby/maths/`)

Verified exports include: `runOscillator`, `oscControlSignal`,
`phasePlanePoints`; `lfoControl`, `adsrControl`, `rampControl`,
`jitterWalkControl`, `dampedControl`; `sampleFieldLowDisc`; `sampleUniform`,
`sampleNormal`; field tree validation/evaluation, SSA tape compiler, forward
dual gradient and `fitField`; vector/matrix operations `rotation2`, `rotate2`;
complex arithmetic and roots of unity; FFT/correlation/convolution/filtering;
spectrogram/analysis/explain/export helpers. Limits are explicit (for example
field max depth 48, max 512 nodes, max fuel 100,000). These are TypeScript API
exports, not necessarily all Simon source-facing capabilities; host wiring
determines exposure.

### Baby Graphics/Sound context

Release notes list 52 Baby Graphics recipes, rational-time animation folds,
SVG export and Artificial Eyes analysis, and Baby Sound synthesis/rendering.
This maths audit did not re-audit those graphics/audio libraries (Graphics owns
the graphics audit); their existence means several aesthetic effects are host
recipes over the above primitives rather than new maths.

## 2. Mechanism classification (summary)

| Mechanism | Class | Evidence / explanation |
|---|---|---|
| Differential rotor bank, Lissajous figures | A/B | `sin/cos`, lists, `math.mod`; damped 2D cell already exact. |
| Parametric curves and SDF fields | A | `gfx.bezier_*`, `gfx.sd_*`, field trees with dual gradients. |
| Symmetry / affine transforms | A/B | 2×3 matrices; `D_n` orbits via `map`; no group helper needed. |
| Tessellation / substitution lattices | B | nested `range`/`map` + records; no dedicated tile type needed. |
| Controlled disorder | A/B | `rand.hash/next` + arithmetic + quantise; jitterWalk host helper exists. |
| Low-discrepancy coverage | A | `rand.lowdisc_1d/2d`; field sampler in Baby Maths. |
| Exact rhythm/polyrhythm | A | rational time + Euclidean pattern + event stack/canon. |
| Palette cycling | A/B | `math.mod` + list index + `gfx.hsl_hex`; perceptual space partial. |
| Shape morphing | C | `math.lerp` exists, but arc-length correspondence and closed-contour sampling absent. |
| Point feedback recurrence | B | `scan/fold` for generated data; no dedicated feedback primitive needed. |
| Raster/framebuffer persistence | D/E | Scene elements are declarative; no frame-buffer sample/accumulate contract. Host Canvas/shader/GPU is natural owner. |
| L-system expansion | C | `gfx.turtle_path` consumes commands but no bounded parallel-substitution primitive/string rewriting over symbols. |
| Kawaguchi-style spiral branching | B/C | rotors + turtle/affine transforms; full historical algorithm not in release. |
| Conway-style CA | C (small), E (raster scale) | 2D grids representable but neighbour update/indexing and repeated state live in host/recipe. |
| Reaction–diffusion | C/D (small authored), E (live raster) | Field trees are stateless pointwise; iterative grid state and tight stencil loops are architectural. |
| Chaotic maps/attractors | B/C | low-dimensional maps via `fold/scan`; vector stepping and high-rate integration better host-side. |
| IFS/fractal subdivision | B/C | affine maps + bounded map/fold; deep recursion out of scope. |
| Algorithmic choreography | A/B | matrices + patterns + rational time already sufficient. |

## 3. Numerical/determinism findings relevant to extension decisions

- Release oscillation cells reject invalid regimes (`omega0<=0`, `gamma>=omega0`,
  non-positive `dt`, angle `omega0*dt>2^26`) and keep state records explicit.
  A vector bank should reuse per-rotor cells or direct `sin/cos` for static
  harmonic drawing; no new exact-cell format is required for commensurable
  visualization.
- `rand.next/int/hash` require safe integers; `rand.hash` hashes
  `(seed, integer x)` only. For 2D cells, `prototypes/control.mjs` uses a
  two-coordinate hash; without it, users must encode `(i,j)` into one integer,
  which is serviceable but error-prone at large grids. Recipe guidance, not a
  kernel change, is proportionate.
- `gfx.mat_inv` rejects `|det|<1e-12`; affine morphing/feedback should keep
  scale bounded away from singular maps.
- Scene and pattern operations carry explicit caps (500 scene elements, 256
  polygon points, 512 arranged events, etc.). Mathematical density should be
  reduced to a bounded set of visual events rather than circumvented.

## 4. Gap statement

The release does not lack a mathematical kernel. It lacks:

1. a small reusable **arc-length path correspondence** operation (morphing and
   even motion distribution);
2. a bounded **symbol rewrite / turtle interpretation bridge** for L-systems
   (if users should author them in Simon rather than precompute host-side);
3. an explicit **host rendering/accumulation contract** for raster feedback,
   CA and reaction–diffusion at live scale.

Items 1–2 are small pure-library candidates. Item 3 is architectural and should
be scoped with Graphics/host evidence, not smuggled in as math builtins.
