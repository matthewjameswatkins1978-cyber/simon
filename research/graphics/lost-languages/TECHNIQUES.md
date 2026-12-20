# Mathematical Technique Catalogue

**Contract:** SIMON-VISUAL-RESEARCH-001 · Companion to `DOSSIER.md`, `SIMON-AUDIT.md`, `RECOMMENDATIONS.md`.

Each entry answers the nine contract questions:

1. **Math model** · 2. **Historical implementation** · 3. **Minimum computation** ·
4. **Artistic parameters** · 5. **Deterministic reproduction** · 6. **Musical
relationships** · 7. **Real-time suitability** · 8. **Modest hardware** ·
9. **Existing SIMON support / gap**.

Status labels follow `DOSSIER.md` ([DOC], [LIT], [INF], [REC], [HYP]).
"Cheap" / "O(N)" figures are analytical complexity, not hardware measurements.

---

## T01 · Oscillographic / Lissajous / beam trajectory

1. **Math:** `x(t)=A_x sin(a t + φ)`, `y(t)=A_y sin(b t + ψ)`; rational `a:b`
   closes into a Lissajous figure; phase difference rotates the figure. A vector
   beam instead plots polylines `(x_i,y_i)` refreshed above flicker rate with
   blanking between segments.
2. **History:** Laposky's photographed oscillons on analog oscilloscopes (1950s);
   phosphor persistence and beam intensity as material [DOC]. Vector/point
   displays on PDP-1/Spacewar era and subsequent vector tubes [DOC].
3. **Min compute:** O(samples) per frame; two multiply-add accumulators per
   oscillator sufficient (Minsky circle recurrence uses one add/shift per axis).
4. **Artistic parameters:** frequency ratio, phase, amplitude, offset, beam
   intensity/bloom, memory/afterglow, refresh/blanking rate, sample density.
5. **Determinism:** Exact for numerical sampling; cheap to reproduce bit-exactly
   with fixed step/phase. Continuous t can be rationalized by mapping beat
   position to phase `2π * (t/T)`.
6. **Musical:** Direct: ratios are intervals; phase = inversion/delay; two
   oscillators = dyad; beam traversal can be granular/gestural. It is *not*
   limited to audio-visualisation: ratios can be driven by any score structure.
7. **Real-time:** Excellent: two accumulators per voice, deterministic and
   instantly responsive to phase/ratio changes.
8. **Modest hardware:** Excellent (trivial CPU; vector/SVG output or fragment
   shader).
9. **SIMON:** Already possible as composition of `sin`/`cos`/`math.pi`
   (`std.gfx.apply_pt`, `std.scene.polyline`); `math.osc_*` provides exact
   damped oscillators. Study 01 uses harmonic orbits; Lissajous motion used in
   studies 05/06. **No new primitive needed** (agreeing with maths audit).

## T02 · Harmonic differential rotation (Whitney harmonic machinery)

1. **Math:** n elements at radii r_k (or phases) rotating at whole-number
   multiples of a base rate: `θ_k(t) = k ω t + φ_k`; all realign at
   `T = 2π/ω`. Connecting ordered points yields evolving stars/polygons; phase
   offsets and radii shape the family.
2. **History:** John Whitney's analog gun-director computer (*Catalog* 1961) and
   IBM 360 films (*Permutations*, *Matrix*, *Arabesque*), codified in *Digital
   Harmony* (1980) [DOC].
3. **Min compute:** O(n) per frame; one phase angle per rotor.
4. **Artistic parameters:** n, ratio set (1..n or polyrhythmic subsets), phase
   offsets, radius law, trail length/persistence, stroke/point weight.
5. **Determinism:** Exact; closure error measured `1.7e-15` for 7 rotors in
   `measurements.json`.
6. **Musical:** Harmonic series, canon, polymeter; independent visual lines can
   share the same ratio set or deliberately diverge.
7. **Real-time:** Excellent; controllers map naturally to ratio (discrete),
   phase (continuous), radius (continuous), trail (continuous).
8. **Modest hardware:** Excellent.
9. **SIMON:** Already possible by composition (`0..n |> map` with `sin/cos` or
   `math.osc_step`); existing `gfx.mat_rotate`/`apply_pt` can place points.
   Study 01 demonstrates. **No new primitive.**

## T03 · Plotter/generative lattice systems (Molnár, Nake, Nees, Mohr, Sýkora)

1. **Math:** finite grid or motif cell; deterministic transform family
   (translation, rotation, scaling, permutation) composed with a constrained
   stochastic operator `x' = x + ε`, `ε ∈ [-a, a]` from seeded hash or bounded
   distribution; rule-based boundary selection / edge extension (Mohr cubes).
2. **History:** Nees's Zuse Graphomat Z64 + ALGOL (1965), Nake's Stuttgart
   plotter drawings (1965–66), Molnár's *machine imaginaire* + 1968 FORTRAN
   plotter, Mohr's cube/edge algorithms (P-021), Sýkora's 1965 Lines with
   Blažek [DOC].
3. **Min compute:** O(cells × motif complexity); no raster buffer required;
   vector segments only.
4. **Artistic parameters:** grid dimensions, motif, allowed transformations,
   probability/amplitude of variation, correlation/seed, selection rule, line
   weight/ink, axis of symmetry, order parameter by region.
5. **Determinism:** Fully deterministic with a seeded PRNG/hash; Molnár/Nees
   used pseudo-random number generators, giving reproducible plots for a seed.
6. **Musical:** grids ↔ metric grids; cell permutation ↔ sequence
   transformation; row-wise order gradients ↔ development/crescendo; seeded
   variation ↔ performance ornament bounded by rules.
7. **Real-time:** Good for modest cell counts; can be re-seeded/mutated live.
8. **Modest hardware:** Excellent (vector plotter was the original hardware).
9. **SIMON:** Already possible: `std.gfx` transforms, `rand.hash`/`rand.next`,
   `baby.graphics` geometry/ink/vector recipes, `gfx.jitter_pts`, `gfx.hash2`.
   Study 03 demonstrates bounded disorder (measured max 11.59 px ≤ 12 px).
   **Composition, not a new primitive.**

## T04 · Constrained stochastic composition / bounded disorder

1. **Math:** deterministic hash/PRNG `h(seed, lattice) -> [0,1)`; displacement
   `d = (2h-1)·a` with hard bound `|d| ≤ a`; optional smooth noise for
   correlated variation; weighting function `a(r)` creates order→disorder
   gradients.
2. **History:** Molnár's "1% disorder"; Nake's random variables; Nees's *Locken*
   (radius/length from random numbers); Sýkora's random line parameters;
   Bonačić's explicit preference for observable pseudo-random law over true
   randomness (and *Random 63* as the exception) [DOC].
3. **Min compute:** O(N) hashes; constant memory beyond output.
4. **Artistic parameters:** seed, amplitude/bound, distribution shape,
   correlation length, spatial/temporal gradient, rotation/size/colour coupling,
   proportion of deterministic cells.
5. **Determinism:** Exact; seed is a first-class value, enabling "seed 7 shows
   the bug" repair.
6. **Musical:** probability-weighted ornaments, humanised timing, aleatoric
   counterpoint, rule-bounded improvisation.
7. **Real-time:** Excellent — mutate seed/amplitude continuously; constraint
   prevents runaway chaos.
8. **Modest hardware:** Excellent.
9. **SIMON:** Already possible: `std.rand.hash/next/lowdisc_*`,
   `baby.graphics` `gfx.hash2/noise2/jitter_pts/misregister_offsets`;
   `gfx.noise2` smooth value noise. **No new primitive.**

## T05 · L-systems / bounded rewriting and turtle interpretation

1. **Math:** parallel string rewriting `S_{k+1} = ∏ φ(s_i)` for `s_i ∈ S_k`;
   turtle state `(x,y,θ)` with `F` draw, `f` move, `+/-` turn, `[`/`]` stack.
   Growth is exponential in iterations, so a hard length cap + truncation flag
   is mandatory.
2. **History:** Lindenmayer's biological rewriting (1968); Prusinkiewicz &
   Lindenmayer *The Algorithmic Beauty of Plants* (1990); turtle graphics from
   Logo/Seymour Papert [DOC/LIT].
3. **Min compute:** O(|S_k|) per iteration, cap bounded; segments O(|S|).
4. **Artistic parameters:** axiom, rule table, iterations, angle, step/scale
   decay, branching variance, colour/weight by depth, cap/truncation policy.
5. **Determinism:** Exact; Study 02 reproduces the Fibonacci algae words and
   emits 512 segments from 3 rewrites.
6. **Musical:** recursive rhythmic/formal development, self-similar phrases,
   rule-based variation; rewrite depth ↔ formal section.
7. **Real-time:** Good with modest iteration caps; can precompute or bound by
   budget; incremental growth possible host-side.
8. **Modest hardware:** Excellent.
9. **SIMON:** Already present in `baby.graphics` `gfx.vector_lsystem` (iters
   0–5, rewrite cap) and `std.gfx.turtle_path` (pure fold over commands).
   Bounded generic rewriting (`seq.rewrite`) is a *small* candidate op (see
   `RECOMMENDATIONS.md`); for plant drawing existing recipes suffice.

## T06 · Procedural organic growth / recursive branching

1. **Math:** branching process: node state `(pos, direction, length, depth)`
   spawns children with `length' = ρ·length` (`ρ<1`), direction changed by
   bounded angle/noise; budget cap on node/segment count; optionally attraction,
   collision, DLA or differential growth.
2. **History:** Kawaguchi growth model (SIGGRAPH 1982) for fleshy 3D organic
   forms [DOC]; Witten–Sander DLA (1981); botanical L-systems [DOC/LIT].
3. **Min compute:** O(segments); 3D adds projection/lighting. DLA is O(particles
   × steps) and needs bounds.
4. **Artistic parameters:** branching factor, decay, angle spread, tropism,
   seed, cap, colour/depth gradient, pruning/merging, surface bloom.
5. **Determinism:** Exact with seeded hash; Study 02 emits 900 bounded segments.
6. **Musical:** growth rates as rhythmic augmentation, branch choice as
   ornamentation, depth as register/voice.
7. **Real-time:** Vector growth good; full 3D Kawaguchi-style surfaces and DLA
   are heavier and better host-side/offline.
8. **Modest hardware:** vector branching excellent; raster DLA moderate.
9. **SIMON:** `gfx.vector_lsystem`, `gfx.field_dla`, `gfx.field_phyllotaxis`,
   `gfx.field_flow`, `gfx.ink_guilloche`, `gfx.geometry_goldenspiral` already in
   `baby.graphics`. Study 02's branching is plain composition. **No new
   primitive for 2D; 3D organic meshes are out of scope (E).**

## T07 · Cellular automata / local operations / reaction–diffusion

1. **Math:** CA: `s_{t+1}(i,j) = F(s_t(N(i,j)))` on a finite lattice (e.g.
   Conway Life, elementary 1D CA, XOR/munching squares). Reaction–diffusion:
   coupled PDEs discretised to a grid (`∂u/∂t = D_u∇²u + f(u,v)`), Gray–Scott
   update, iteration budget.
2. **History:** von Neumann/Ulam CA; Conway Life (1970, publicised by Gardner);
   Knowlton's EXPLOR local operations (1970) [DOC]; Turing (1952) and Gray–Scott
   for RD [LIT]; Paul Brown's CA-derived generative works from the 1970s [DOC].
3. **Min compute:** CA O(cells) per generation, tiny per-cell arithmetic; RD
   O(cells × iterations) and memory 2 buffers; convergence slow/fragile.
4. **Artistic parameters:** rule/taps, lattice size, boundary conditions
   (wrap/clamp), initial seed/pattern, generations/iteration count, update
   order, colour map, diffusion/reaction constants.
5. **Determinism:** Exact for fixed rule/seed/update order; RD sensitive to
   parameters and float details — deterministic on one implementation but
   fragile across precision/order changes.
6. **Musical:** CA state can index pitch/timbre/rhyhm rules (shared law);
   generations ↔ formal sections; RD texture ↔ timbre evolution.
7. **Real-time:** small CA grids yes; RD only offline or with strong caps; not
   in pure planning for unbounded time.
8. **Modest hardware:** CA fine (even 8-bit); RD needs care.
9. **SIMON:** CA/EXPLOR-like local operations are expressible as bounded folds
   over grids in pure Simon but verbose; RD would be a host-side persistent
   buffer capability (maths agrees). `baby.graphics` has grid-based raster
   recipes (dither/halftone/plasma/maze) but not general CA/RD.

## T08 · Parametric curves, Béziers, guilloche, epitrochoids

1. **Math:** polynomial/rational parametric curves; cubic Bézier via de
   Casteljau; epitrochoid/hypotrochoid `x=(R-r)cos t + d cos((R-r)/r t)` etc.;
   adaptive flattening with explicit tolerance and depth cap.
2. **History:** engine-turned guilloche / bank-note rosettes (18th–19th c.);
   Bézier/de Casteljau CAD (1960s–70s); plotter curve drawing; vector typography.
3. **Min compute:** O(samples) or adaptive O(1/tol); deterministic endpoints.
4. **Artistic parameters:** control points, tension, frequency ratio `(R-r)/r`,
   amplitude `d`, tolerance, stroke modulation, symmetry/closure.
5. **Determinism:** Exact; Study 07 uses 4 nested exact epitrochoid layers.
6. **Musical:** continuous pitch/phase envelopes, ratiometric harmony, curves as
   expressive phrasing (accelerando/ritardando maps).
7. **Real-time:** Excellent vector evaluation (SVG/host).
8. **Modest hardware:** Excellent.
9. **SIMON:** Already strong: `gfx.bezier_pts`, `gfx.bezier_path`,
   `std.scene.polyline`, `baby.graphics` `gfx.ink_guilloche`,
   `gfx.geometry_goldenspiral`, `gfx.palette_harmony`; `math.osc_bake/step` for
   closed-form damped oscillators. **Composition.**

## T09 · Signed distance fields and smooth CSG

1. **Math:** `d(p)` signed distance to shape (`sdCircle`, `sdBox`, `smin`/`smax`
   polynomial smooth union/intersection, domain repetition); implicit boundary
   `d=0`; contouring or shading by distance; extension to 3D raymarching via
   the same function tree.
2. **History:** distance-field/CSG traditions in CAD and implicit modelling;
   Quilez's modern formalisation and shader practice [DOC]; Loop–Blinn
   resolution-independent curve rendering [DOC]; maths lane field trees +
   dual-number gradients.
3. **Min compute:** O(pixels × expression tree) raster, or O(segments) when
   contouring; O(1) per point evaluation.
4. **Artistic parameters:** primitive parameters, `k` blend radius, repetition
   spacing, warp fields, threshold/bands, colour by distance, anti-aliasing.
5. **Determinism:** Exact per pixel with fixed sample grid; adaptive contour
   depends on tolerance but can be bounded.
6. **Musical:** field as shared scalar/vector control surface; thresholds as
   gates; smooth-min as blend/glissando; distance bands as registers.
7. **Real-time:** 2D shader/field preview yes; full 3D raymarch modest; host
   raster needed for pixels.
8. **Modest hardware:** 2D low-res easy; high-res/3D needs shader/GPU or caps.
9. **SIMON:** `std.gfx` exposes `sd_circle/sd_box/smin`; `baby.maths` provides
   stateless bounded field expression trees with forward-dual gradients (per
   maths audit and `src/baby/maths/field.ts`); `baby.graphics` uses distance/
   mask ideas. **No new kernel primitive**; host raster preview exists
   (`gfx.render_preview_png` ≤512², 2 MiB) but general field rendering is host.

## T10 · Symmetry groups, substitution tiling, wallpaper patterns

1. **Math:** finite group `G` of isometries (e.g. p1,p2,pm,p4m,p6m) acting on a
   motif; lattice basis `b1,b2`; orbit `{g(m) + lattice}`; ensure symmetry by
   construction. Substitution tilings rewrite tiles by geometric rules.
2. **History:** crystallography/wallpaper groups (17 groups); ornamental
   guilloche; Molnár/Nees/Mohr symmetry and grid series; Islamic geometric
   patterns and decorative traditions; computer plotter symmetry work [DOC/LIT].
3. **Min compute:** O(|G| × copies × motif); integer lattice coordinates avoid
   float drift when composing isometries.
4. **Artistic parameters:** group, lattice vectors, motif, orbit subset
   (fundamental domain), colour permutation under group elements, motif
   mutation, symmetry breaking.
5. **Determinism:** Exact integer isometries; float only at final basis map.
6. **Musical:** canons and retrograde/inversion/transposition (group action on
   motif); tiling ↔ rhythmic tiling; Vuza/canon leads.
7. **Real-time:** Excellent.
8. **Modest hardware:** Excellent.
9. **SIMON:** `baby.graphics` `gfx.geometry_wallpaper` p4m/p6m; `std.gfx`
   transforms + `baby.graphics` `gfx.ink_guilloche_family`; existing
   `pattern.canon/rotate/reverse/invert/transpose` mirror the same algebra.
   **Composition.**

## T11 · Framebuffer persistence, feedback and accumulation

1. **Math:** state update on a grid:
   `B_{t+1}(p) = decay · B_t(A p + b) + S_t(p)` (bilinear sampling for
   sub-pixel affine maps), optional clipping/saturation and colour map;
   equivalent to an iterated affine dynamical system with memory.
2. **History:** oscilloscope/cathode phosphor persistence; video feedback
   (Paik, Vasulkas, 1960s–70s); Rutt/Etra scan processor (1973) re-timing
   scans; framebuffer accumulation in early paint/3D systems [DOC/LIT].
3. **Min compute:** O(W×H) per frame with bilinear sample; can run at low
   resolution; memory 2 float grids.
4. **Artistic parameters:** affine map (rotation, scale, translation), decay
   (Δ/τ), input impulse shape/motion, saturation/clamp, colour LUT, resolution,
   step rate.
5. **Determinism:** Exact for fixed grid/precision/step order; our Study 05
   verifies determinism and boundedness (final max 0.865, mean 0.0086).
6. **Musical:** decay ↔ envelope release; feedback ↔ ostinato/canon; impulse
   path ↔ melody; frame rate ↔ tempo; accumulation of events ↔ harmonic build-up.
7. **Real-time:** Yes at modest resolutions on Pi-class hardware (analytical;
   **no Pi measurement claimed**); needs host persistent buffer and frame clock.
8. **Modest hardware:** low-res (e.g. 160×120–320×240) plausible; full HD
   feedback needs GPU/host.
9. **SIMON:** **Not a kernel value type** (large mutable raster). Kernel can
   compute the parameters/affine path as pure data; host capability should own
   the persistent buffer and expose bounded frames/PNGs (maths agrees). Study 05
   is a host-side JS demonstration, not a SIMON implementation.

## T12 · Palette cycling, indexed colour, colour interference

1. **Math:** pixel/index `i -> palette[(i + offset(t)) mod M]`; palette lookup
   table; colour mixing via perceptual space (OKLab/OKLCH) or optical
   subtraction/halftone; misregistration = per-layer offset/rotation.
2. **History:** indexed-colour framebuffers and LUT cycling (1980s paint/demo
   culture) [DOC/LIT]; Quantel Paintbox 24-bit colour + direct stylus [DOC];
   print/riso/screen separation and halftone [DOC/LIT]; Hockney's electronic
   colour [DOC].
3. **Min compute:** O(pixels) to display, O(1) per palette change if host
   supports LUT; vector equivalent rotates colour lists.
4. **Artistic parameters:** palette entries, cycle rate/order, index map,
   simultaneous contrast, hue/lightness/chroma path, layer offsets, gamut
   clipping, dither matrix.
5. **Determinism:** Exact for explicit palette + index data; perceptual
   conversions deterministic within float tolerance (OKLab round-trip verified
   in prior lane).
6. **Musical:** palette as scale; cycling as ostinato; hue/lightness as
   timbre/register; Euclidean rhythms can gate palette steps (Study 04).
7. **Real-time:** Excellent (palette changes are cheap).
8. **Modest hardware:** Excellent (historically designed for low memory).
9. **SIMON:** Vector palette-as-data already possible: `gfx.hsl_hex`,
   `baby.graphics` `oklch_hex/mix_oklch/palette_harmony`, list `rotate/cycle`;
   print/optics/pixel recipes cover dither/halftone/duotone/misregistration.
   Only **raster LUT cycling** needs a host framebuffer.

## T13 · Raster displacement and scanline manipulation

1. **Math:** warp coordinates `p' = p + D(p, t)` where `D` may depend on
   luminance, row index, noise or another image; scanline retiming shifts/
   stretches rows in time; glitch = corrupted addressing/clock.
2. **History:** Rutt/Etra scan processor (1972–75) displacing scan raster with
   signal [DOC]; Sandin Image Processor patching video signals [DOC]; Jamie
   Fenton *Digital TV Dinner* (1978) framing a console crash [DOC]; later
   shader/demoscene displacement.
3. **Min compute:** O(pixels) per frame; per-row displacement is O(H) params.
4. **Artistic parameters:** displacement field, amplitude/frequency, direction,
   feedback coupling, row/column quantisation, mask/source, update rate.
5. **Determinism:** Exact for fixed grid and warp function; analogue feedback
   had analogue noise/temperature drift (historical works are not bit-reproducible
   from parameters alone — reconstruction is [REC]).
6. **Musical:** scanline displacement as pitch-vibrato/tremolo visual analogue;
   row displacement sequence as rhythmic pattern; shared noise field for both.
7. **Real-time:** Yes host-side at reduced resolution; GPU ideal.
8. **Modest hardware:** low-res host raster plausible; full-res needs GPU.
9. **SIMON:** **Host-side raster capability**; kernel can provide displacement
   field parameters (noise/warp) and frame timing. No core primitive needed.

## T14 · Morphing / shape interpolation / keyframe animation

1. **Math:** correspondence between key shapes (ordered vertices/strokes or
   parametric correspondence), then `S(t) = interp(S0,S1,w(t))` per coordinate
   with easing `w(t)`; separate interpolation laws per cel/stroke; skeleton
   handles add dynamics.
2. **History:** Burtnyk & Wein NRC key-frame animation (1971) with per-cel
   interpolation laws, used in Foldes's *Hunger* (1974) [DOC]; CTG's
   *Running Cola is Africa!* and early shape interpolation [DOC]; later
   computer morphing.
3. **Min compute:** O(vertices × frames); cheap for vector drawings.
4. **Artistic parameters:** key shapes, vertex correspondence/order, easing
   curve, timing/duration, per-part delay/overshoot, arc/arclength vs linear
   parameterization, intermediate topology.
5. **Determinism:** Exact; correspondence choice is the main creative decision.
6. **Musical:** portamento/glissando, rhythmic interpolation, phrase
   transformation, crossfade/development.
7. **Real-time:** Excellent for modest vertex counts; requires
   arclength-preserving sampling for natural motion (maths recommends
   `gfx.resample_path` as small pure op).
8. **Modest hardware:** Excellent.
9. **SIMON:** Partly already: point interpolation via `math.lerp`, keyframe
   tracks via `baby.graphics` `gfx.keyframe_value/track_sample/
   beat_keyframe_value/transform_scene`, `std.gfx.bezier_path`. **Gap:**
   arclength resampling/correspondence helper is small and high value.

## T15 · Algorithmic choreography (movement/space instructions)

1. **Math:** time-parameterised trajectories `p_i(t)` (Lissajous, orbits,
   keyframes, noise fields), onset/phase relations, spatial transforms, collision/
   bounds constraints; output as score/markers.
2. **History:** Analívia Cordeiro *M3×3* (1973) and *The Programming
   Choreographer* (1977) [DOC]; Mohr's algorithmic rotation/extensions;
   kinetic/light art (Bonačić public installations on Zagreb façades; New
   Tendencies lumino-kinetic works) [DOC]; later computational dance.
3. **Min compute:** O(performers × samples) for trajectories; vector/markdown
   score is tiny.
4. **Artistic parameters:** number of performers, ratios/phases, spatial scale/
   orientation, onset rhythms (Euclid), speed, path family, lighting coupling.
5. **Determinism:** Exact; samples/beat grid can be emitted as JSON/score.
6. **Musical:** rhythm, polyrhythm, counterpoint, canon, phrasing, dynamics —
   directly shared via exact rational time.
7. **Real-time:** Yes (trajectory evaluation cheap); physical output needs
   host/controller layer.
8. **Modest hardware:** Excellent for score/light; robotics/projection need
   external systems.
9. **SIMON:** Already expressible in `std.time`/`std.pattern` + `std.gfx`/
   `std.scene` transforms; Study 06 emits SVG + JSON score via plain JS. A host
   performance adapter (MIDI/DMX/projection) is external (E).

## T16 · Finite-field / LFSR shared pattern (Galois counterpoint)

1. **Math:** linear feedback shift register over GF(2):
   `s_{n+1} = (s_n >> 1) XOR (lsb(s_n) ? taps : 0)`, maximal-length polynomial
   of degree m gives period `2^m - 1` and visits every non-zero state. More
   generally Galois-field polynomial evaluation produces 2D/3D patterns with
   algebraic symmetry; bit fields can drive pixels, pitches, rhythms and
   timbres simultaneously.
2. **History:** Bonačić's *G.F.E 32-S* (1969–70, 1,024 pixel field, 274-year
   repeat at 2 s) and *GF.E (16,4)* (three Galois field generators, 1,048,576
   patterns, 64 sound oscillators) [DOC]; LFSR/PRBS hardware in computing and
   communications; finite-field algebra [DOC/LIT].
3. **Min compute:** O(1) per state step (few bit ops); pattern display O(cells);
   one register of m bits yields enormous period.
4. **Artistic parameters:** polynomial/taps, bit width/seed, mapping bits to
   pixel/geometry/pitch/rhythm/timbre, update rate (0.1–5 s in Bonačić), grid
   layout, colour map, observer controls (start/stop/read pattern).
5. **Determinism:** Exact integer arithmetic; Study 08 verifies period 255 and
   255 distinct states for 8-bit taps 0xB8.
6. **Musical:** **Strongest shared-structure candidate:** same sequence indexes
   pitch, rhythm, and visual pattern; period gives long-form architecture;
   finite-field symmetries give harmonic/timbral order.
7. **Real-time:** Excellent: tiny CPU, immediately interactive (change taps/seed/
   mapping/rate live).
8. **Modest hardware:** Excellent (Bonačić used custom discrete hardware).
9. **SIMON:** Not yet a named primitive, but trivially expressible in pure
   bitwise? Simon has arithmetic (`%`, `floor`) and list ops; an 8-bit LFSR step
   is ~6 arithmetic operations, so **composition is possible**; a tiny builtin
   (`math.lfsr_step` or similar) would prevent error-prone reimplementation and
   make it a first-class shared law. Candidate small extension; Study 08 is
   original JS demonstration. **[REC]**

## T17 · Hybrid painted surface / pseudo-CGI line craft / texture mapping

1. **Math:** procedural texture fields (value noise, grain), layered alpha
   compositing, stroke/dash modulation, misregistration offsets, halftone/
   dither matrices; geometric construction drawn over/under texture; 3D texture
   mapping is coordinate interpolation + lookup.
2. **History:** Rod Lord's hand-drawn lith/acetate line art with lighting gels
   (1981) [DOC]; Terrahawks hand-drawn CGI imitation [DOC/LIT]; Knightmare
   painted backdrops + chromakey + Spaceward Supernova [DOC]; Quantel Paintbox
   direct painting/layers/colour [DOC]; Schwartz's combined computer/hand film
   [DOC]; printmaking (woodcut/riso/engraving/guilloche) traditions [DOC/LIT].
3. **Min compute:** SVG vector strokes O(strokes); raster texture O(pixels);
   no general engine needed.
4. **Artistic parameters:** stroke weight/jitter, grain/paper, palette/ink
   layers, misregistration, opacity/glaze, clipping/mattes, line quantisation
   (short straight segments to imply curves), glow/gel colour.
5. **Determinism:** Exact with seeded hash; SVG output stable; raster depends on
   renderer but pure pixel loops deterministic.
6. **Musical:** timbre ↔ texture/medium; articulation ↔ line/dash; dynamics ↔
   density/weight; phrase ↔ layered gesture.
7. **Real-time:** SVG scene generation fast; raster textures require host.
8. **Modest hardware:** Excellent.
9. **SIMON:** Strong existing support in `baby.graphics`: ink/press/pigment/
   pixel/optics recipes, `paper_grain`, `misregister_offsets`,
   `line_weight_profile`, SVG export (`scene_svg`, `art_svg`), OKLab/OKLCH.
   Study 07 demonstrates an original hybrid. **Composition; no new primitive.**

## T18 · Early polygonal / non-photorealistic 3D rendering

1. **Math:** 3D points → affine projection (orthographic/axonometric/
   perspective), hidden-line removal (BSP/backface), flat/Lambert shading, depth
   cueing; non-photorealistic = sacrificing geometric fidelity for line/plane
   rhythm.
2. **History:** CTG computer movies/icons (1968–69) [DOC]; Mohr's cube
   transformations drawn as 2D projections [DOC]; Kawaguchi's growth surfaces
   (1982) [DOC]; early vector wireframes/SIGGRAPH polygon systems [LIT].
3. **Min compute:** O(vertices+edges) vector wireframe; raster fill O(pixels).
4. **Artistic parameters:** projection type, viewing angles, line emphasis,
   hidden-line policy, shading model, surface granularity, colour.
5. **Determinism:** Exact for fixed projection/matrix.
6. **Musical:** rotation rates ↔ harmonic ratios; projection angle ↔ register/
   timbre; wireframe rhythm ↔ polyphony.
7. **Real-time:** Vector 3D excellent; polygon raster moderate; full 3D engine
   out of scope.
8. **Modest hardware:** wireframe/axonometric excellent.
9. **SIMON:** `baby.graphics` has `gfx.vector_project3d` (box/pyramid/prism
   axonometric + flat lighting); `std.gfx` matrices extend to 3D by hand. Good
   enough for expressive 3D; a full mesh engine is **E** (external/out of core).

## T19 · Light sculpture / physical spatial composition

1. **Math:** spatial point/beam/light arrangements; time-indexed intensity and
   colour fields; geometry in 3D/room coordinates; coupling to sound.
2. **History:** Bonačić's public LED façades *DIN. PR 18* (1969, Zagreb) and
   later installations [DOC]; New Tendencies lumino-kinetic works [DOC/LIT];
   laser/light shows and kinetic art [LIT].
3. **Min compute:** depends on fixture count; control data tiny.
4. **Artistic parameters:** fixture positions, colour/intensity fields, timing,
   spatial mapping, audience interaction, persistence/afterglow.
5. **Determinism:** Exact data score; physical light may vary by hardware.
6. **Musical:** spatial counterpoint, rhythmic lighting, harmonic colour.
7. **Real-time:** Data generation easy; hardware protocol layer external.
8. **Modest hardware:** controller/embedded output plausible; no hardware
   measurements claimed.
9. **SIMON:** Emit pure timed data/instruction records (Study 06 JSON score
   pattern); actual DMX/LED/relay output belongs to an external host/integration
   (E). No hardware design in this mission.
