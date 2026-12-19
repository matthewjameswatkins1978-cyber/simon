# RECEIPT — SIMON-BABY-GRAPHICS-001, Stage B first milestone

**Tested SHA** `2109308a110ef64b241f2ac0eeced593371c56e9` (clean tree; tests
re-run post-commit) · **branch** `baby/graphics-001` · baseline
`c758f22` (corrected shared baseline: SIMON-BABY-001B Step Zero + 001C
F01/F02 closure, verified on arrival: `baby_shared_step0` +
`audit_f01_f05` 15/15, full suite 262/262 before building).

## Deliverables (packet MINIMUM USEFUL FIRST IMPLEMENTATION)

1. **Eight curated recipes** across Ink (2), Press (2), Vector/Turtle (2),
   Geometry (2) — adjustable procedural processes with medium-appropriate
   seeded imperfection (`src/baby/graphics/{ink,press,vector,geometry}.ts`).
2. **Perceptual colour and palette helpers** — OKLab/OKLCH (Ottosson 2020,
   public domain; ported clean-room from research R1 `geom.js`), palette
   harmony, WCAG contrast (`color.ts`).
3. **Original editorial illustration for Toolglass** —
   `examples/baby/graphics/out/editorial-illustration.svg` (layered art:
   stipple atmosphere, woodcut block, two engraved L-system botanicals,
   cross-hatched ground, editorial typography; seeds fixed). Visually
   inspected via headless-Edge render (`out/editorial-illustration.png`).
4. **Short animated composition driven by an external signal** —
   `out/signal-frames/frame-00..05.svg`, 24 fps, keyframe track drives
   scale+rotation of a `p6m` wallpaper motif; frame 2 visually inspected
   (`out/frame-02.png`).
5. **Deterministic editable SVG export** — `gfx.scene_svg`/`gfx.art_svg`:
   byte-identical replay (tested), semantic shapes, `data-el` indices,
   named `data-layer` groups; layers never repaint the art background.
6. **Artificial Eyes analysis** — `gfx.analyse_scene` + `out/analysis.json`:
   separate labelled metrics (bboxes, overlaps, palette, WCAG contrast,
   legibility, edge density, negative space, quadrant weights, symmetry,
   focal area) with precision labels, warnings and explicit uncertainty;
   deliberately no aggregate quality score.

## Machine checks (all observed)

| Command | Result |
|---|---|
| `node --test dist/tests/baby_graphics_*.test.js` | **21/21 pass** at tested SHA |
| `node --test dist/tests/*.test.js` | **283/283 pass** (262 baseline + 21) |
| `node examples/baby/graphics/generate.mjs` | deterministic artifacts; reruns byte-identical |
| shared contract validation | all 8 `CreativeComponentContract`s pass `validateCreativeComponentContract` (0 errors); pins detect drift; projection integrates creative overlays; 4 Layer C examples `check` valid + `plan` ok in the interpreter |
| purity | no `node:*`, `eval`, `Function`, `require` in `src/baby/graphics/**` (static scan test) |

## Bugs found and fixed during demonstration (evidence-driven)

1. Seed guard inherited the coordinate cap (1e5) — safe-integer seeds like
   20261218 wrongly refused. Fixed + pinned by test.
2. `art_svg` layer groups painted opaque full-canvas backgrounds, wiping
   earlier layers (caught by visually inspecting the rendered PNG).
   Fixed: the art composite owns the background; pinned by test.
3. `ink_stipple` counted candidate grid cells against the 500-element cap
   instead of emitted elements. Fixed to cap emissions + a separate grid
   guard.

## Integration notes (for Antigravity)

- **Interpreter string limits**: default `maxStringLength` (8192) bounds
  SVG-as-text exports; hosts rendering full artwork must raise
  `limits.maxStringLength` (module cap: 200000). Examples fit defaults.
- Export: `BABY_GRAPHICS_CONTRIBUTION` (`src/baby/graphics/index.ts`),
  overlays keyed by function name; registration is Antigravity-owned.
- Scene outputs are exact `std.scene` shapes (≤500 elements) — interop with
  `scene.*` and Toolglass unchanged.
- Escalation candidate (not requested): shared host font-metric capability
  if real typesetting is wanted beyond positioned scene text.

## Limits (honest)

- Visual character was inspected by machine render; **Stage B acceptance
  requires Matthew's visual review** (human dogfood, per packet).
- Text metrics in Artificial Eyes approximate glyph mass from character
  count and size (documented in report `uncertainty`).
- Timings not benchmarked this stage (bounded scenes render in ms range).
- Stage C deferred per packet: remaining 40 recipes, pigment fluid, photo
  optics, 3D, PDF/video export.

## Provenance

All code clean-room MIT (OKLab: Ottosson public domain; L-systems,
wallpaper groups: published formalisms, no code copied). Zero runtime
dependencies; no shared/core/other-framework files touched (write
boundaries respected: `src/baby/graphics/`, `tests/baby_graphics*.test.ts`,
`examples/baby/graphics/`).

## Reconciliation with SIMON-BABY-INTEGRATE-002 (evidence freshness)

Branch reconciled at `a2350da` (merged `8e7248c`, no conflicts) with the
eyes rebase (`93f5629`) and clip detector (`4cb632b`); integrated suite
**521/521**. Seed replay re-verified POST-MERGE: 25 artifacts byte-
identical with **zero hash drift** against the table above — deterministic
outputs survive shared-contract rebases. Harmonic Engraving animated frames
048/120 inspected (motif travels, harmonic curve morphs, engraving
character holds across the animation); hero PNG hash verified against the
INTEGRATE-002 receipt.
## Stage B hardening pass (composition + export validity + seed replay)

Composition tuned from visual review (headline clear of stipple; body copy
clear of botanicals; lighter single-layer engraved ground; paper colophon
strip behind the footer). Re-rendered and re-inspected after each change.

**Seed replay (full pipeline: generate.mjs + preview.mjs + swing-demo.mjs,
two complete runs each):** byte-identical across all 25 artifacts.
SHA-256 of the deterministic artifacts:

| Artifact | SHA-256 (prefix) |
|---|---|
| editorial-illustration.svg | `E90C86E5AF36E268…` |
| editorial-art.json | `269DAA95C9FBA5E5…` |
| editorial-scene.json | `DEAF31F89DB9BBC3…` |
| analysis.json | `28BA7B8807581587…` (regenerated by the P5 pass: new metrics) |
| editorial-illustration.png | `02B3AB2FE170283A…` |
| frame-02.png | `7A53053939B64F7C…` |
| frame-00.svg … frame-05.svg | `97D84F25E0559075…`, `1743AA578A83A4B3…`, `47160E2076633C65…`, `8E1DA53598341929…`, `1743AA578A83A4B3…`, `506C0BA4A0BFF937…` |
| preview-bauhaus.png | `469CBD5466B7DA93…` |
| preview-editorial.png | `5485579206491F1C…` |
| swing-analysis.json | `6DB7C557FF951C6C…` |
| swing-frame-00.png / swing-frame-07.png | `0A743733EEAAF610…`, `76113E4B710A503F…` |
| swing-00.svg … swing-07.svg | `679B08C5A2CA4978…`, `E312F0686D7C3487…`, `CBB38F322635E777…`, `C7D519E31AD40234…`, `481FAF51D5C56576…`, `69A9E5E7BAFAC195…`, `0167641A8E58F187…`, `96298995E9F8203A…` |

Frames 01 and 04 are identical BY DESIGN: the animation is value-driven
(the same external signal value maps to the same scene), not clock-driven.

**Export validity:** structural well-formedness test added (balanced root and
brackets, exact text escaping of <, >, &, quotes; stable data-el indices).
Full suite after hardening: **284/284**.
