# Recommendations for reusable primitives and shared structures

## 1. Decision rule

Add nothing to the kernel for a mechanism that is a short composition of
existing primitives. Prefer in this order: (1) documented recipes over release
builtins, (2) small pure-library operations on existing `num`/record/list types,
(3) host rendering capabilities, (4) kernel/type-system change only with
evidence that the smaller layers cannot carry it. This follows the mission's
"small collection, rich expression" criterion.

## 2. Immediate opportunities using existing SIMON v0.1.0 (no new primitive)

1. **Harmonic rotor bank.** For each voice, use `sin/cos` with integer velocity
   ratios and radius `1/h`; or use `math.osc_bake/step` where damping is wanted.
   Drive geometry, colour index, musical step and rotation from independent
   projections of the same phase. Stop at 6–8 voices on modest hosts.
2. **Lissajous / oscillographic trace.** Sample `(sin(a t+φ), sin(b t+ψ))` at
   rational frame times; use `time.rat` and `math.mod` for exact loop boundaries.
   Detune one frequency to get precession; keep the continuous period distinct
   from frame count.
3. **Controlled disorder.** Use `rand.hash(seed, cellId)` for a bounded base
   amplitude, multiply by spacing, optionally quantise with `round`/`floor`.
   Use a separate threshold hash for omissions and a separate seed/axis for
   cell rotation. Keep bounds explicit; do not accumulate jitter over frames.
4. **Palette cycling.** Compute an integer event index with `math.mod` and
   `time.rat`; index a palette list; convert with `gfx.hsl_hex`. Use fractional
   scrolling only if a continuous complement is desired.
5. **Point-map feedback.** Keep `{x,y}` state and apply a 2×3 affine matrix
   with scalar decay via `fold`/`scan`; require `decay*scale<1`. This gives
   fading orbits and fixed-point composition without framebuffer machinery.
6. **Geometric symmetry and choreography.** Use `gfx.mat_rotate/scale/translate`
   and `gfx.apply_pt`; enumerate `D_n` copies with `map(range(0,2n), ...)`.
   Time-dependent matrices give algorithmic choreography.
7. **Exact rhythmic/visual timing.** `pattern.euclid`, `pattern.rotate/reverse/
   canon`, `time.rat`, `time.to_ticks`, half-open windows already give a shared
   temporal algebra. Visuals need not use `pattern.note`'s musical fields;
   share timing/event ordering, not musical payload types.

## 3. Small, high-value pure-library extensions (recommended, in order)

### R1 — Arc-length path resampling / matching (`gfx.resample_path`)

**Definition.** For polyline `P_0…P_M`, cumulative lengths `L_0=0`,
`L_i=Σ||P_j-P_{j-1}||`; sample target lengths `L_{M}·k/(n-1)` and linearly
interpolate each segment. Closed contours wrap without duplicating the seam.

**Why it is not mere code golf.** It makes shape morphing well-defined for
unequal input densities and produces uniform motion distribution along a path.
Without it, point-index interpolation collapses dense samples locally and
creates jerky animation. The operation is used by morphing, path choreography,
camera travel and visual onset distribution.

**Form.** Pure function over existing `list<point>`: `(points, n, closed)` →
`list<point>`; no new value type. Bounded `n` (e.g. small host cap), `O(M+n)`.
Acceptance: exact L-path fixture, closed square vertices, zero-length path
returns identical point without NaN, endpoints exact, deterministic across
runs, in-Simon fuel/allocation test if exposed as a pure library function.

**Status.** Implemented as original JS reference in `control.mjs`, 2 tests.

### R2 — Bounded parallel symbol rewriting (`seq.rewrite`) bridging to turtle

**Definition.** Given an alphabet of symbols and a replacement map, each
iteration replaces every symbol simultaneously: `w_{k+1} = h(w_k)`. Symbols
with no rule are retained. Bracket symbols then map to turtle push/pop/turn
commands already consumed by `gfx.turtle_path`.

**Why small and reusable.** It is a bounded, deterministic rewrite operation
over existing strings/lists, not a full L-system or organic-growth engine. It
enables branching forms, morphogenetic notation, recursive text/ornament and
cell-replacement recipes with one pure function. It must cap iterations and
result length before allocation.

**Form.** `(axiom, rules, iterations, maxLength)` → string/list of symbols.
Acceptance: Fibonacci word, `F→F+F` count, deterministic cap refusal, empty
rules identity, turtle square fixture. The existing `gfx.turtle_path` should
remain the sole turtle interpreter; no new turtle API. If real-time 3D growth
requires mesh/rendering structures, delegate to host Graphics rather than
expanding this primitive.

**Status.** Implemented as original JS reference in `systems.mjs`; not wire
verified inside release (research only).

### R3 — Optional perceptual colour helper only if needed

Current `gfx.hsl_hex` is useful for mathematical hue indexing but HSL is not
perceptually uniform; equal hue steps are not equal perceived differences.
If Graphics' palette studies demonstrate a need, a small pure-library OKLab/
OKLCH conversion would be preferable to a large colour-management subsystem.
Do not add it speculatively; Graphics provides the visual evidence.

**Not recommended:** dedicated `lissajous`, `rotor_bank`, `dihedral`, `jitter`,
`feedback_point`, or `palette_cycle` builtins. Each is a short composition of
existing arithmetic/matrix/list primitives; recipes and examples should carry
them instead of new API surface. This is the strongest reuse finding of the
audit.

## 4. Architectural item (investigate only; no production change now)

### A1 — Host-owned persistent raster/lattice capability

**Need.** Raster video feedback, full-resolution CA and reaction–diffusion
require reading a previous frame/grid and writing the next. v0.1 scenes are
declarative element lists; Baby Maths field trees are stateless pointwise
expressions. Neither is a persistent grid/pixel buffer contract.

**Recommended placement.** Host capability pack (e.g. host-side renderer step
with ping-pong buffers, explicit dimensions, seed, boundary condition, frame
budget), not kernel syntax and not a generic RD/CA primitive. It can expose a
small neutral operation: allocate bounded grid/frame, step once with a named
host implementation, sample/read for display, reset/clear. All heavy loops
live in host code; Simon plans/parameters remain deterministic and bounded.

**Evidence needed before commitment.** Graphics visual study proving the effect
is worth it; measured target-device cost; headless deterministic frame tests;
no regression to existing Scene/SVG purity. Until then, author small CA/RD
grids offline or via external host experiments.

## 5. Shared musical and visual structures

| Structure | Share? | Recommendation |
|---|---|---|
| Rational onsets, cycle length, pickup, loop phase | **Yes** | Share exact timing records/functions, not medium-specific payloads. |
| Event sequence and transformation (rotate/reverse/canon/stack) | **Yes** | Reuse combinator/pattern algebra; visuals can map events to transforms/colours without pretending to be notes. |
| Seeded lattice/hash and bounded disorder | **Yes** | One seedable coordinate field; each medium reads different coordinates/axes. |
| Harmonic ratios/rotors | **Yes** | Share frequency tuples/phase bank; geometry, pitch, colour and movement project independently. |
| Lattice/substitution rule | **Yes** | Same rewriting/coordinate structure can index visual tiles and musical sequence variants. |
| Continuous phase and discrete grid | **Yes** | Keep both explicit: rational grid times plus continuous phase evaluation; never assume one is the other. |
| Phrase/voice/counterpoint semantics | **Partly** | Share timing/transformation; keep articulation, timbre, shape/colour semantics separate. Do not force musical types onto visual elements or vice versa. |
| Feedback/raster image state | **No direct share** | Only shared clock/parameters; visual persistence has no musical equivalent except audio delay, which is host DSP. |

The practical contract is **shared mathematical state + independent
projection functions**. Music does not have to drive visuals and visuals do not
have to drive music; both can be absent or present, and multiple media can
observe the same state with different latency/phase offsets.

## 6. Prioritised roadmap proposal

| Priority | Item | Scope / dependency | Acceptance evidence |
|---|---|---|---|
| **P0** | Document harmonic, disorder, palette and event recipes using v0.1 | Docs/examples only; depends on Graphics visual priorities | Executable examples using release APIs; human visual check by Graphics |
| **P1** | `gfx.resample_path` pure library | Small pure op; existing point/list types | Exact fixtures above; no kernel change |
| **P1** | Bounded `seq.rewrite` + existing turtle path | Small pure op; no new turtle API | Fibonacci/L-system fixtures; cap refusals |
| **P2** | Host persistent raster/lattice capability | Architectural; requires Graphics study and hardware benchmarks | Frame/state determinism, memory/budget, fallback test |
| **P2** | Perceptual palette helper (OKLab/OKLCH) | Only if colour study establishes need | Reference conversion vs known samples; visual assessment |
| **P3** | Real-time RD/CA performance qualification on Raspberry Pi | Host optimisation, typed arrays, lower resolution options | Actual Pi measurements; graceful degradation test |

## 7. Rejected / deferred ideas (with reasons)

- **More oscillator/rotor primitives:** existing `math.osc_*`, `sin/cos`, vectors
  and matrices already cover the mathematics; duplicates would enlarge `describe()`.
- **Dedicated CA or reaction–diffusion kernel APIs:** specialised algorithms
  with high loop cost; host capability is the correct layer if live raster is
  needed. Small offline reference experiments are sufficient meanwhile.
- **Full L-system/plant modelling or 3D organic engine:** requires data/mesh,
  recursion and rendering policy beyond SIMON's small kernel; Kawaguchi-style
  2D/2.5D branching can be expressed from rewrite + turtle + rotors.
- **General IFS/fractal recursion engine:** bounded affine substitution covers
  artistic basics; kernel recursion is a language change, not a maths primitive.
- **Constraint solvers, full geometric algebra, CORDIC, smooth wavelets:** prior
  mathematics rounds already measured/argued rejection; this visual study
  found no new case reversing them.
- **Raster feedback hidden inside scalar maths:** conflates point-map dynamics
  with pixel resampling/filtering and would hide host costs/authority.

## 8. Questions for Graphics / challenges invited

1. Does `gfx.resample_path` solve a real artistic need in morphing/choreography,
   or is host-side Graphics flattening/morphing already sufficient?
2. Which historical technique in your dossier most needs a mathematical
   reference/oracle next: palette cycling, framebuffer feedback, or Kawaguchi
   growth reconstruction?
3. Is HSL hue cycling artistically adequate for palette work, or does a
   perceptual colour study justify R3?
4. Do you want joint visual studies rendered from `artifacts/*.json`? If so,
   assign the artifact path/owner explicitly before coexistence edits; Maths
   will not render into your research tree unilaterally.
