# SIMON Graphics Capability and Gap Analysis

**Baseline audited:** SIMON v0.1.0, release merge `9794085`
(`origin/main`, accepted release). **Method:** read-only source inspection of
`origin/main` plus runtime probe against the built `dist/` in
`F:\Projects\simon` (its `src/`, `tests/` and `package.json` are byte-identical
to `origin/main`: `git diff --stat f612b65 origin/main -- src tests package.json`
produced no output). No released implementation file was modified.

Evidence files:
- `research/graphics/lost-languages/experiments/simon/harmonic_orbit_probe.simon`
- `.../evidence/simon-check.json`
- `.../evidence/simon-plan.json`

Observed probe result: `check` → status `valid`, revision
`sha256:79b0e382dfbefe45f6579aca9018b2d9be0bddcf1f0761d5e93d824d3c1e5566`;
`plan --event render --payload {"steps":8,"seed":7}` → `ok: true`, 8 scene
circle elements produced deterministically using `std.gfx.mat_rotate`,
`std.gfx.apply_pt`, `std.scene.circle`, `std.rand.hash`, `std.gfx.hsl_hex`,
`map_ctx`/`fold`/`clamp`.

---

## 1. What SIMON v0.1.0 actually provides (observed from source)

### Kernel model (relevant constraints)

- Pure, deterministic, statically typed; values are finite `num`s, `text`,
  `bool`, records, lists, closed variants, `Option`/`Outcome`; actions are
  validated host capability values. No closures, no recursion (call-graph
  cycles rejected), no ambient randomness, no mutable state, no `eval`.
- Built-in combinators already include `map`, `map_ctx`, `filter`, `filter_ctx`,
  `fold`, `repeat`, `concat`, `flatten`, `range`, `reverse`, `slice`, `contains`,
  `zip_with`, `scan`, `rotate`, `interleave`, `cycle`, `euclid`, `rat`, `hold`,
  list access and math (`abs,min,max,clamp,floor,ceil,round,sqrt,sin,cos`).
- **Consequence:** vectors, paths, grids, transforms, tracks, palettes, scores
  and rewrite tables are all naturally data; pure generation is well supported.
  Anything requiring a mutable framebuffer, unbounded iteration or arbitrary
  pixel access is host territory. This validates the founding "data all the way
  down" principle from `research/graphics/FINDINGS.md`.

### `std.gfx` (pure library, 16 functions)

`mat_id`, `mat_translate`, `mat_scale`, `mat_rotate` (degrees, bounded domain),
`mat_mul`, `mat_inv`, `apply_pt`, `turtle_path` (pure fold over
`{kind:"fwd"|"turn"|"pen", val}`), `bezier_pts`, `bezier_path` (adaptive
tolerance-bounded cubic flattening), `hsl_hex`, `sd_circle`, `sd_box`, `smin`,
`edt_mask` (binary grid → exact squared Euclidean distance transform),
`edt_sample`. Bounds: coordinates/angle caps, segment/depth caps, embedded EDT
cell cap (16384 in embedded context). R7 research mechanisms (flattening/EDT)
are now implemented here.

### `std.scene` (pure library, 15 functions)

`empty`, `circle`, `rect`, `line`, `polygon`, `polyline`, `text`, `style`,
`translate`, `rotate`, `scale`, `add`, `replace`, `clear`, `compose`. Scenes are
immutable `{kind:"scene", background, elements}` data with ≤500 elements, ≤256
points, hex colours. This is SIMON's editable vector scene substrate.

### `std.math` (12 functions)

`pi`, `tau`, `mod`, `lerp`, `atan2`, `step_symplectic_euler`,
`step_verlet_harmonic`, `osc_bake` (closed-form damped oscillator coefficients),
`osc_step` (advance without per-step trig), `osc_velocity`, `osc_renorm`,
`sum_compensated` (Neumaier). This means harmonic motion, damped oscillators,
spirals and phase systems already have exact, cheap, SIMON-native support.

### Time, randomness, pattern, music

- `std.time` (8): exact rational `rat`, `add/sub/mul/cmp/eq`, `to_ticks`,
  `in_window` — a shared musical/graphic timebase.
- `std.rand` (5): deterministic Mulberry32 `next`/`int`, 32-bit `hash(seed,x)`,
  golden-ratio `lowdisc_1d`, Roberts R2 `lowdisc_2d`. **No ambient randomness.**
- `std.pattern` (17): timed segments `note/rest/total_duration/onsets/rotate/
  reverse/transpose/invert/euclid/query_window/stack/with_pitches/scale_time/
  canon/chord/track/arrange` — already an orchestration vocabulary (voices,
  canon, Euclidean rhythm, transposition/inversion, windowing).
- `std.music` (14): scale degrees, EDO/just intonation conversions, `scale_chord`,
  `voice_lead` etc. Shared with graphics through ratios/time, not through a
  monolithic audio-visual object.
- `std.text` (6).

### `baby.graphics` (pure library, **81 functions**, observed from built dist)

Declared as 52 curated recipes across families plus support functions:

| Family / support | Functions (names as in source) |
|---|---|
| Colour (10) | `rgb_hex`, `hex_rgb`, `oklab_hex`, `hex_oklab`, `oklch_hex`, `hex_oklch`, `mix_oklch`, `palette_harmony`, `luminance`, `contrast_wcag` |
| Noise/sequence (3) | `hash2`, `noise2`, `rand_seq` |
| Imperfection (4) | `line_weight_profile`, `jitter_pts`, `paper_grain`, `misregister_offsets` |
| Ink (9) | `ink_hatch`, `ink_stipple`, `ink_engrave`, `ink_guilloche`, `ink_guilloche_family`, `ink_scribble`, `ink_stipple_flow`, `ink_mesh`, `ink_spatter` |
| Press (7) | `press_woodcut`, `press_riso`, `press_letterpress`, `press_bleed`, `press_paper`, `press_screen`, `press_emboss` |
| Pigment (7) | `pigment_charcoal`, `pigment_wash`, `pigment_drybrush`, `pigment_smudge`, `pigment_glaze`, `pigment_graphite`, `pigment_gouache` |
| Pixel (6) | `pixel_dither`, `pixel_halftone`, `pixel_posterize`, `pixel_charset`, `pixel_plasma`, `pixel_maze` |
| Optics (9) | `optics_duotone`, `optics_grain`, `optics_bloom`, `optics_vignette`, `optics_tonecurve`, `optics_bokeh`, `optics_crossstar`, `optics_prism`, `optics_lightleak` |
| Field (3) | `field_flow`, `field_dla`, `field_phyllotaxis` |
| Vector / 3D (5) | `vector_lsystem`, `vector_editorial`, `vector_specimen`, `vector_poster`, `vector_project3d` |
| Geometry (4) | `geometry_bauhaus`, `geometry_wallpaper`, `geometry_opart`, `geometry_goldenspiral` |
| Pages (2) | `editorial_plate`, `sleeve_spread` |
| SVG/export (3) | `scene_svg`, `art_svg`, `scene_stats` |
| Animation (7) | `keyframe_value`, `transform_scene`, `track_sample`, `beat_to_frame`, `beat_keyframe_value`, `frames_for_beats`, `event_fold_value` |
| Analysis/Eyes (2) | `analyse_scene`, `clipped_indices` |

Key properties observed: deterministic per seed, explicit bounds/refusals,
zero runtime dependencies, browser+Node pure; OKLab/OKLCH perceptual colour;
L-systems/wallpaper/guilloche/DLA/phyllotaxis/flow; print and pigment media
models; SVG export; beat-domain animation helpers; structural/visual analysis
kept separate from judgement (`Artificial Eyes`).

### Other frameworks and host capabilities relevant to graphics

- `src/baby/maths/` provides **bounded, stateless field expression trees**
  (`src/baby/maths/field.ts`: immutable JSON-serialisable scalar/vector field
  trees, validation/fuel caps, forward-dual gradients) plus vectors/matrices,
  oscillators, control/signal/sample/biquad/fit tools. (Cross-checked with the
  maths lane's SIMON-VISUAL-MATHS-001 audit.)
- Host capabilities in `src/host/exhibit-capabilities.ts`: `gfx.segment`
  (styled 2D line segment action), `music.tone`, `anim.keyframe`; plus console
  host capabilities (`console.draw_circle/rect/line`, `play_tone`, `clear`).
- Host raster: `src/host/baby-graphics-preview.ts` grants bounded pure-TS PNG
  previews (`gfx.render_preview_png`, `gfx.render_art_preview_png`, ≤512²,
  ≤2 MiB) — a preview path, not a general framebuffer.
- `src/greyhound/` exists as a separate player/runtime integration (0.1) for
  exhibit playback; it is not a general-purpose real-time graphics engine in the
  kernel and its performance was not measured here.
- `docs/baby/ARCHITECTURE.md`, `docs/MULTIMEDIA_ARCHITECTURE.md`,
  `docs/LANGUAGE_GUIDE.md`, `docs/CARTRIDGE_API.md` describe contracts and
  boundaries.

---

## 2. Classification of historical techniques against v0.1.0

The classification follows the contract's A–F scheme. "Existing mechanism"
names actual v0.1.0 functions where verified.

| Technique (from `TECHNIQUES.md`) | Class | Evidence / route | Genuine gap, if any |
|---|---|---|---|
| T01 Lissajous / oscillographic curves | **A** | `sin`/`cos` + `std.scene.polyline` / `gfx.segment`; `math.pi`; Study 01/05/06 | None; do not add a keyword |
| T02 Harmonic differential rotation (Whitney) | **A** | `sin/cos` or `math.osc_*`, `std.gfx.mat_rotate/apply_pt`, `map`/`fold`; Study 01 + SIMON probe | None |
| T03 Plotter/generative lattice systems | **A/B** | `std.gfx` transforms + `std.rand.hash`/`next` + `std.scene`; `baby.graphics` `jitter_pts`, geometry/ink recipes; Study 03 | None; composition |
| T04 Bounded stochastic composition | **A** | `std.rand.hash/next/lowdisc_1d/2d`, `gfx.hash2/noise2/jitter_pts/rand_seq`; Study 03 | None; already first-class |
| T05 L-systems / rewriting + turtle | **A** | `gfx.vector_lsystem`, `std.gfx.turtle_path`; Study 02 | Generic bounded rewrite (`seq.rewrite`) only if wanted beyond plant recipes — small candidate, not required |
| T06 Procedural organic growth (2D/vector) | **A/B** | `gfx.vector_lsystem`, `field_dla`, `field_phyllotaxis`, `field_flow`; Study 02 composition | Full 3D Kawaguchi meshes → **E/D** (external/out of core) |
| T07 Cellular automata / EXPLOR local ops | **B** (pure bounded) / **C** (host buffer) | Bounded grids are lists of lists; `fold`/`scan`/`map_ctx` express local updates; no CA primitive in stdlib | A tiny bounded grid-update helper or host persistent buffer if live; reaction–diffusion → **E host capability** |
| T08 Bézier / guilloche / epitrochoid | **A** | `gfx.bezier_pts/bezier_path`, `scene.polyline`, `ink_guilloche(_family)`, `geometry_goldenspiral`; Study 07 | None |
| T09 SDF + smooth CSG | **A/B** | `gfx.sd_circle/sd_box/smin`; `baby.maths` bounded field trees + dual gradients; host preview raster | General host field/raster renderer **E/D**; kernel field tree already exists (maths) |
| T10 Symmetry groups / wallpaper | **A** | `gfx.geometry_wallpaper` (p4m/p6m); `std.gfx` matrices; `pattern.canon/rotate/reverse/invert/transpose` | Other 15 wallpaper groups would be data recipes, not core |
| T11 Framebuffer persistence / feedback | **D/E** | Study 05 is JS host prototype; kernel can compute affine path/impulse data as pure values | **Genuine gap:** no persistent bounded raster buffer capability in SIMON core/host API (only still preview PNG). Host-owned extension candidate |
| T12 Palette cycling / indexed colour | **B** for vectors / **D/E** for raster LUT | Vector palette rotation via `rotate`/`cycle` + `oklch_hex/mix_oklch/palette_harmony`; print/optics recipes for interference; Study 04 | Raster indexed-LUT cycling needs host framebuffer |
| T13 Raster displacement / scanline | **D/E** | Kernel can supply warp fields/noise/time data; `gfx.noise2` | Host raster/shader capability; not kernel |
| T14 Morphing / keyframe interpolation | **B** (mostly) + **C** small | `math.lerp`, `gfx.bezier_path`, `gfx.keyframe_value/track_sample/transform_scene`; no arclength resampling helper | `gfx.resample_path` (arclength/correspondence) is a small high-value pure op (maths agrees) |
| T15 Algorithmic choreography | **A/B** | `std.time` rationals, `std.pattern` onsets/canon/euclid, `std.gfx` transforms, scene data; Study 06 emits JSON score | Physical output (MIDI/DMX/robotics) → **E** external host |
| T16 Finite-field / LFSR shared pattern | **C** (small) / **B** possible | Expressible with arithmetic + list ops, but awkward/error-prone; Study 08 verifies LFSR-8 period 255 | **Genuine small gap:** no named deterministic finite-field/LFSR step primitive; candidate small extension |
| T17 Hybrid painted surface / pseudo-CGI | **A** | `baby.graphics` ink/press/pigment/pixel/optics, `paper_grain`, `misregister_offsets`, `line_weight_profile`, SVG export, OKLCH; Study 07 | Image-input/texture mapping from external bitmaps → **E** host asset capability (procedural surfaces already strong) |
| T18 Early polygonal/NPR 3D | **A** (axonometric) / **D/E** (general 3D) | `gfx.vector_project3d`; matrices can be composed for simple 3D | Full 3D engine/mesh/scene graph → **E**, not core |
| T19 Light sculpture / physical space | **E** (data in SIMON) | Timed score/instruction records; Study 06 JSON | Hardware/protocol control external; no hardware design here |

---

## 3. Genuine architectural gaps (not terminology differences)

1. **Persistent bounded raster/feedback state (host).** SIMON is pure and
   immutable; a video-feedback/scanline/palette-cycling instrument needs a
   host-owned persistent buffer across frames with explicit bounds (size,
   decay, frame budget). Today there is still-image preview PNG, not a general
   accumulating frame capability. This is a real architecture boundary, not a
   missing keyword. Study 05 shows the mechanism and cost profile.
2. **Runtime performance/control binding (host).** The kernel can compute
   scores and scene frames; live musical control of visual parameters (order,
   density, mutation, decay, palette, geometry) requires a host clock/controller
   mapping layer. This is likely a Greyhound/host concern, not a kernel
   primitive. No performance claims on Pi-class hardware are made here.
3. **Small pure helpers where composition exists but is awkward.**
   `gfx.resample_path` (arclength-parameterised path sampling for natural
   morph/motion; suggested by maths audit and consistent with our T14) and a
   bounded generic rewrite primitive (`seq.rewrite`) bridging to
   `turtle_path` (T05) are small, general, data-shaped ops. They are *optional*
   ergonomics, not missing expressive classes.
4. **Finite-field/LFSR shared law (tiny pure op candidate).** T16 is
   composable from arithmetic, but a small bounded `step` function would make
   the Bonačić-style shared image/sound law reusable across music and graphics
   without ad-hoc bit fiddling. It must stay a pure function over finite
   integers with explicit bit-width/taps contract.
5. **What is *not* a gap.**
   - Lissajous, harmonic rotors, bounded jitter, palette-as-data, Euclidean
     polyrhythm, symmetry operations, Bézier curves, SDF primitives, OKLab
     colour, seeded noise, keyframe tracks, SVG export, print/pigment media:
     all already present or short compositions.
   - A separate "visual music" subsystem is unnecessary; rational time,
     patterns, transforms and tracks already provide the shared substrate.
   - Per-artist or per-effect keywords would fragment a small vocabulary;
     reject.

## 4. Relationship to prior lane research

Rounds 1–7 in `research/graphics/` proposed and prototyped paths, affine
transforms, Béziers, SDF, L-systems, seeded noise, OKLab, symmetry groups,
field trees, tracks, AV sync, cartridges and R7 flattening/EDT. Observed in
v0.1.0: these ideas are now present across `std.gfx`, `std.math`, `std.rand`,
`std.time`, `std.pattern`, `std.scene` and `baby.graphics`/`baby.maths`.
This audit therefore treats prior prototyped mechanisms as **already
implemented or superseded**; new recommendations focus only on remaining
gaps and on expressive composition.
