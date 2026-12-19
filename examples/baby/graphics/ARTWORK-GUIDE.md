# Artwork Guide — SIMON-BABY-GRAPHICS-002 (for Matthew's visual review)

One place to look at everything the workshop has produced, with what to
look for. Regenerate any of it with the commands at the bottom. Measurements
versus judgement: numbers live in `COLLECTION-REVIEW.md`; the notes below
are taste, not metrics.

## The seven major artworks (`examples/baby/graphics/out/collection/`)

| File | What it is | What to look for |
|---|---|---|
| `sleeve-front.png` / `sleeve-back.png` | The record sleeve for Harmonic Engraving | title lockup vs negative space; the star-lattice bleed is deliberate; back has the four-stage tracklist |
| `quiet-machine.png` | Editorial plate: a printing press as mechanism diagram | callout hierarchy; the densest page in the collection — appropriate for a mechanism feature |
| `abstraction-01.png` | Constructive Interference No. 1 | golden-section horizon, paper-notch figure, jittered bars as fingerprints |
| `growth-study.png` | Twelve L-system specimens from one seed family | variation IS the subject (specimen-plate airiness) |
| `velvet-funk-hero.png` | The printed groove (318 velocity marks + accent stamps) | the 1/80 house push visible in the mark clustering |
| `velvet-spiral-hero.png` | Three lanes: Sound fold + Maths cartridge + Graphics | the damped spiral draws itself in; tiles rotate on the LFO |
| `expressive-machine.png` | The Expressive Machine (three-lane: Pi Music MIDI2-001 §7) | five labelled data bands — articulation kinds as mark character, microtonal bends as deviation from the pitch reference, the dynamic contour, the groove-push strip (metadata until applyGroove lands), bass weight + drum accents |

## Animated audiovisual work

- `velvet-frames/` (12) + `spiral-frames/` (12): groove printing itself
  to each playhead; spiral drawing on; value-driven motion (frames 01/04
  identical BY DESIGN — same signal value, same scene).
- On `creative/baby-collection`: the integrated **Velvet Funk AV preview**
  (`examples/baby/velvet_funk/out/velvet_funk_preview.mp4` + `.wav`, 40ms
  measured A/V sync) — all four frameworks.

## Process samples (one process each — the 52-recipe vocabulary)

`media-sample` (Bayer dither + charcoal) · `optics-field-sample` (duotone
ramp + flow traces) · `wash-dla-sample` (watercolour wet-edge + Witten-Sander
aggregates) · `engrave-specimen-sample` (line-weight travel + type specimen)
· `halftone-bloom-sample` (AM halftone + halation) · `family-dry-poster-
sample` (guilloche stack + dry brush + reduction bands) · `charset-poster-
sample` (line-printer characters + poster) · `plasma-phyllotaxis-sample`
(noise field + Vogel spiral) · `scribble-opart-sample` (automatism line +
optical stack, smudged) · `maze-bokeh-sample` (1-bit maze + defocus ghosts)
· `screen-stipple-sample` (15/75 separations + pointillist flow) ·
`golden-mesh-glaze-sample` (true golden spiral + weave + glazing) ·
`graphite-gouache-sample` (pencil tooth + opaque gouache) ·
`spatter-leak-emboss-sample` (flick spatter + film leak + relief) ·
`project3d-sample` (axonometric solids with flat lighting)

Every sample was inspected at creation; several were corrected by looking
(the bug ledger is in `RECEIPT-002.md` §4).

## Regenerate + inspect

```
npm run build
node --test dist/tests/*.test.js            # 545/545 expected
node examples/baby/graphics/collection/review.mjs   # refresh P5 numbers
node examples/baby/graphics/collection/samples/samples.mjs  # regenerate all 16 samples
# then open any out/collection/*.png, or re-render an SVG via a browser

**Reproducibility:** every committed output regenerates byte-identically
from committed generators (full replay across all generators proven:
111 artifacts, two complete runs, zero drift). The *-view.png and
frame-*.png files are browser renders of the committed SVGs (commands
above).
```

## Where things stand

- Artifacts: `RECEIPT-002.md` (49 verified recipes + deliverables table).
- Integration: `creative/baby-collection` @ `dd284dc`; Graphics delta through
  `d9fb267` ready for pull (noted on issue #4).
- Gates: your artistic verdict here, Lucy's independent qualification,
  Antigravity's integration pulls.
