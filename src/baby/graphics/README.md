# Simon Baby Graphics (`baby.graphics`) — the programmable artist's workshop

An AI-first, human-friendly procedural artist's workshop for Simon.
**52 curated recipes across nine family modules and eight artistic
personalities** — adjustable processes with seeded, medium-appropriate
imperfection ("fingerprints, not sterile filters"), deterministic editable
SVG export, bounded host raster previews, and Artificial Eyes analysis.

Clean-room MIT · zero runtime dependencies · browser + Node pure ·
seed-reproducible · bounded (element AND time: the whole vocabulary
renders in ~51ms, see `tests/baby_graphics_bench.test.ts`).

## The eight artistic personalities

| Family | Recipes | What lives there |
|---|---|---|
| **INK** (9) | `ink_hatch`, `ink_stipple`, `ink_stipple_flow`, `ink_engrave`, `ink_guilloche`, `ink_guilloche_family`, `ink_scribble`, `ink_mesh`, `ink_spatter` | engraving, stipple, line-engraving, bank-note rosettes, automatism, woven mesh, flick spatter |
| **PRESS** (7) | `press_woodcut`, `press_riso`, `press_letterpress`, `press_bleed`, `press_paper`, `press_screen`, `press_emboss` | block contrast, misregistration, impression, ink spread, paper stock, screen separations, relief |
| **PIGMENT** (7) | `pigment_charcoal`, `pigment_graphite`, `pigment_gouache`, `pigment_wash`, `pigment_drybrush`, `pigment_smudge`, `pigment_glaze` | layered charcoal, pencil tooth, opaque gouache, watercolour wet-edge, bristle gaps, wet drag, oil glazing |
| **PIXEL** (6) | `pixel_dither`, `pixel_halftone`, `pixel_posterize`, `pixel_charset`, `pixel_plasma`, `pixel_maze` | Bayer dither, AM halftone, reduction bands, line-printer characters, noise plasma, 1-bit maze |
| **OPTICS** (9) | `optics_duotone`, `optics_grain`, `optics_bloom`, `optics_vignette`, `optics_tonecurve`, `optics_bokeh`, `optics_crossstar`, `optics_prism`, `optics_lightleak` | two-ink ramps, film grain, halation, falloff, darkroom curves, defocus, flares, chromatic split, light leaks |
| **FIELD** (3) | `field_flow`, `field_dla`, `field_phyllotaxis` | noise flow traces, Witten-Sander aggregation, Vogel spirals |
| **VECTOR** (4) | `vector_lsystem`, `vector_editorial`, `vector_specimen`, `vector_poster` | turtle growth, editorial grids, type specimens, posters |
| **GEOMETRY** (4) | `geometry_bauhaus`, `geometry_wallpaper`, `geometry_opart`, `geometry_goldenspiral` | constructivism, wallpaper groups, optical vibration, golden spirals |
| **PAGES** (2) | `editorial_plate`, `sleeve_spread` | the print-object set (also: poster + specimen above) |
| **3D** | `vector_project3d` | axonometric solids with flat lambert lighting (bounded, no engine) |

Supporting: perceptual colour (OKLab/OKLCH + palettes + WCAG contrast),
seeded noise, structured-imperfection primitives, keyframe/beat-domain
animation (`beat_to_frame`, `beat_keyframe_value`, `event_fold_value`,
`track_sample`), scene transforms (affine bake, tone curves, glazes,
bokeh, prism…), SVG export (`scene_svg`/`art_svg`/`scene_stats`), and
Artificial Eyes (`analyse_scene`, `clipped_indices` — measurements kept
strictly separate from artistic judgement).

Every recipe is fail-closed (bounded output, explicit `INVALID_ARGUMENT`
refusals), deterministic per seed, and follows the zero-identity rule
(zero amount = exact identity, structurally enforced).

## Map

- Family modules: `ink.ts`, `press.ts`, `pigment.ts`, `pixel.ts`,
  `optics.ts`, `field.ts`, `vector.ts`, `geometry.ts` (+ `pages.ts`,
  `animation.ts`, `color.ts`, `noise.ts`, `imperfection.ts`, `element.ts`,
  `svg.ts`, `eyes.ts`).
- `index.ts` — `BABY_GRAPHICS_CONTRIBUTION` (simon.baby.v1) for Antigravity
  to register centrally; versioned-id `implementationDigest` pins.
- Host: `src/host/baby-graphics-preview.ts` — granted raster capabilities
  (`gfx.render_preview_png`, `gfx.render_art_preview_png`; pure-TS PNG
  encoder, ≤512², 2 MiB bounds).

## Demonstrations (`examples/baby/graphics/`)

- **`generate.mjs`** — the layered editorial illustration (Toolglass) + 24fps
  signal animation + Artificial Eyes.
- **`collection/sleeve.mjs`** — the Harmonic Engraving record sleeve
  (front + back, layered).
- **`collection/velvet-funk.mjs` / `velvet-spiral.mjs`** — rhythm-driven
  composition from Pi Music's fold export + Pi Maths' cartridge (three
  lanes, one grid; the field evaluator REFUSES unless it matches the
  cartridge's hand-checked probe).
- **`preview.mjs`** — bounded raster previews; `collection/*.mjs` — the
  artwork/generator family (Quiet Machine, Growth Study, abstraction,
  samples).
- **`collection/review.mjs`** — the P5 collection review
  (`COLLECTION-REVIEW.md`: measurements vs judgement, strictly separate).

**Review guide: `examples/baby/graphics/ARTWORK-GUIDE.md`** (one place for
visual review) · consolidated receipt: `RECEIPT-002.md` (the bug ledger
lives there) · Stage B history: `STAGE-B-ACCEPTANCE.md` + `RECEIPT.md`.

## Provenance

OKLab matrices: Bjorn Ottosson (public domain). L-systems, wallpaper
groups, Bayer matrix, Witten-Sander, Vogel, guilloche: published
formalisms, clean-room code. Research anchors: `research/graphics` R1–R7
(d654d40). Interop: Pi Music fold/cartridge formats (canonical rationals),
Pi Maths control signals (frozen bundles).
