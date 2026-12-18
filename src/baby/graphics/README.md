# Simon Baby Graphics (`baby.graphics`) — Stage B

An AI-first, human-friendly procedural artist's workshop for Simon.
Eight curated recipes across four artistic families, structured
imperfection as a first-class capability ("fingerprints, not sterile
filters"), deterministic editable SVG export, and Artificial Eyes analysis.

Clean-room MIT · zero runtime dependencies · browser + Node pure ·
seed-reproducible · bounded output.

## The eight curated recipes

| Family | Recipe | Character |
|---|---|---|
| Ink | `gfx.ink_hatch` | Engraving cross-hatching honouring tone via layered directions; natural line weights; ink-bleed jitter |
| Ink | `gfx.ink_stipple` | Etching/stipple linework; seeded dots and short strokes at tone-driven density |
| Press | `gfx.press_woodcut` | Woodcut/linocut block contrast; posterised bands with gouge irregularity |
| Press | `gfx.press_riso` | Screenprint/riso multi-plate printing; seeded misregistration + uneven ink absorption + paper grain |
| Vector/Turtle | `gfx.vector_lsystem` | L-system turtle botanical/architectural linework; seeded growth irregularity |
| Vector/Turtle | `gfx.vector_editorial` | Typographic/grid editorial layout; ragged column massing; deliberate negative space |
| Geometry | `gfx.geometry_bauhaus` | Constructivist composition; thirds grid with diagonal tension parameter |
| Geometry | `gfx.geometry_wallpaper` | Wallpaper-group `p4m`/`p6m` symmetry tiling; hand-set tile wobble |

Supporting mechanisms: perceptual colour (OKLab/OKLCH, palette harmony,
WCAG contrast), seeded noise (`gfx.hash2/noise2/rand_seq`), structured
imperfection (`gfx.line_weight_profile/jitter_pts/paper_grain/misregister_offsets`),
animation (`gfx.keyframe_value/track_sample/transform_scene`), export
(`gfx.scene_svg/art_svg/scene_stats`), and Artificial Eyes
(`gfx.analyse_scene`).

All recipes are **adjustable procedural processes** (tone, density, weight,
tension, misregistration…), pure and deterministic for identical
`(inputs, params, seed)`; every failure is a clean `INVALID_ARGUMENT`
refusal at explicit bounds (≤500 elements per scene, ≤256 points, bounded
grids and tracks).

## Map

- `color.ts` — OKLab/OKLCH (Ottosson 2020 matrices, public domain; ported
  from research/graphics R1 `geom.js`), palettes, WCAG contrast.
- `noise.ts` — deterministic hash2/value noise/mulberry32 streams.
- `imperfection.ts` — structured imperfection primitives (the fingerprints).
- `ink.ts`, `press.ts`, `vector.ts`, `geometry.ts` — the eight recipes.
- `element.ts` — canonical `std.scene`-shaped element builders + polygon
  scanline clipper (single source of truth for scene records).
- `svg.ts` — deterministic editable SVG export (byte-identical replay;
  layers are named `<g data-layer>` groups; the art composite owns the
  background).
- `animation.ts` — keyframe tracks (linear/hold/cosine) + affine scene baking.
- `eyes.ts` — Artificial Eyes: separate labelled metrics (never one score),
  explicit precision/warnings/uncertainty.
- `index.ts` — `BABY_GRAPHICS_CONTRIBUTION` (simon.baby.v1) for Antigravity
  to register centrally; recipe contracts carry semantic controls
  (`density`, `weight`, `contrast`, `movement`, `roughness`, `growth`) and
  real implementation digests.

## Demonstration (`examples/baby/graphics/`)

```
npm run build
node examples/baby/graphics/generate.mjs   # editorial illustration + signal animation + analysis
node examples/baby/graphics/preview.mjs    # bounded raster previews (host capability)
node examples/baby/graphics/swing-demo.mjs # rhythm-driven artwork (Pi Music interop shape)
```

- `out/editorial-illustration.svg` — layered editorial illustration from
  Ink+Press+Vector recipes (`out/editorial-art.json` keeps the editable
  layered composite).
- `out/signal-frames/` — 6 frames at 24 fps driven by an external keyframe
  signal.
- `out/swing-frames/` + `out/swing-frame-*.png` — 2-bar swing groove drives
  ink tone (step `gfx.event_fold_value`) and motif rotation (cosine
  `gfx.beat_keyframe_value`); the groove is the exact Pi Music
  `eventsForGraphicsFold` shape.
- `out/preview-*.png` — bounded host rasterizer output (text renders as
  glyph-mass blocks, see `src/host/baby-graphics-preview.ts`).
- `out/analysis.json`, `out/swing-analysis.json` — Artificial Eyes reports
  and per-frame signal/stats evidence.

Fixed seeds; reruns are byte-identical. **Stage B review guide:
`examples/baby/graphics/STAGE-B-ACCEPTANCE.md`.**

## Integration notes for Antigravity (Stage B handoff)

1. **String limits**: the interpreter's default `maxStringLength` (8192)
   bounds any SVG exported as Simon `text`. Full-size artwork exports need
   the host context to raise `limits.maxStringLength` (≥200000, the module's
   own hard cap). The Layer C examples are deliberately sized to run under
   default limits.
2. **Registration**: export `BABY_GRAPHICS_CONTRIBUTION` through the shared
   registration path; overlays key by function name (`"gfx.ink_hatch"`) and
   carry `CreativeComponentContract`s that pass
   `validateCreativeComponentContract` with zero errors.
3. **Scene interop**: all outputs are exact `std.scene` record shapes
   (≤500 elements) and pipe through `scene.*` functions unchanged.
4. **Escalation candidate** (per packet ATTENTION): if font metrics for
   genuine typesetting are wanted beyond the current approximate text
   massing, a shared host font-metric capability contract would be needed —
   not requested here; current text is exact-positioned scene text.

## Artistic notes

Imperfection is medium-appropriate by construction: ink wobble and weight
variation belong to the Ink family; gouge roughness to Press woodcuts;
plate misregistration and absorption to Riso; growth irregularity to
L-systems; hand-set tile wobble to wallpaper groups. Every irregularity is
seeded — the same seed prints the same plate tomorrow.
