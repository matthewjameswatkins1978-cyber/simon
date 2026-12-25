# baby.graphics — AI-First Capability Reference

Generated from the live contract table and the measured refusal probe
(this script over
`examples/baby/graphics/ai-first/probe-refusals.mjs`). No numbers here are recollected: every
`Refuses with` line was produced by calling the real implementation
with an out-of-range value. Where several parameters share one refusal line,
the validator stopped at the first violated boundary; each named check is
the implementation's own statement.
with an out-of-range value.

## How an AI discovers this instrument

1. **Discover by meaning.** The library ecosystem projects every one of
   the 132 pure functions into a catalogue entry
   (deterministic signature, domains, roles, authority) plus a semantic
   contract (typed parameters with meanings, guarantees, failure codes,
   cost). Family overlays deepen annotations where art direction matters.
2. **Read the contract, not the code.** Each entry below shows the
   signature, what it produces, and the refusal text the implementation
   itself emits for out-of-range input — the same `INVALID_ARGUMENT` /
   structured error shapes an operator sees at run time.
3. **Determinism = replay.** All functions are pure and seeded; identical
   inputs reproduce byte-identical scenes and SVG. There is no hidden
   clock: beat-time helpers take exact rationals from Connect/Sound data.
4. **Edit, don't regenerate.** Scenes are plain records with semantic
   element shapes; SVG export preserves layer groups, element order and
   indices, so an operator can address `data-el[i]` or a `data-layer`
   group rather than re-rendering the whole plate.
5. **Undo/replay status (honest).** Graphics is deterministic and
   side-effect free, so state is replayed by re-running seeds, but there
   is no revision-ledger/undo service yet — Connect and the host own
   transport and project state. This is an open integration
   requirement, not a claimed capability.

## Colour — hex / OKLab / OKLCH, mixing, palettes, contrast

Colour in and out of hex, OKLab and OKLCH with exact published-reference accuracy, deterministic OKLCH mixing, palette harmony and WCAG contrast. Hex must match #rrggbb everywhere; that is enforced before any conversion.

### gfx.rgb_hex

Convert sRGB components in [0,1] to a #rrggbb hex string

```
gfx.rgb_hex(r: num, g: num, b: num) -> text
```

Refuses with (measured):
- `r` → INVALID_ARGUMENT: gfx.rgb_hex.r must be finite within [-100000, 100000], got NaN
- `g` → INVALID_ARGUMENT: gfx.rgb_hex.g must be finite within [-100000, 100000], got NaN
- `b` → INVALID_ARGUMENT: gfx.rgb_hex.b must be finite within [-100000, 100000], got NaN

### gfx.hex_rgb

Convert a #rrggbb hex string to {r,g,b} in 0..1 sRGB

```
gfx.hex_rgb(hex: text) -> record{r,g,b}
```

Refuses with (measured):
- `hex` → INVALID_HEX_COLOR: gfx.hex_rgb.hex must be #rrggbb, got ''

### gfx.oklab_hex

Convert OKLab (L in [0,1]) to the nearest sRGB #rrggbb (clamped)

```
gfx.oklab_hex(L: num, a: num, b: num) -> text
```

Refuses with (measured):
- `L` → INVALID_ARGUMENT: gfx.oklab_hex.L must be finite within [-100000, 100000], got NaN
- `a` → INVALID_ARGUMENT: gfx.oklab_hex.a must be finite within [-100000, 100000], got NaN
- `b` → INVALID_ARGUMENT: gfx.oklab_hex.b must be finite within [-100000, 100000], got NaN

### gfx.hex_oklab

Convert a #rrggbb hex string to OKLab {L,a,b}

```
gfx.hex_oklab(hex: text) -> record{L,a,b}
```

Refuses with (measured):
- `hex` → INVALID_HEX_COLOR: gfx.hex_oklab.hex must be #rrggbb, got ''

### gfx.oklch_hex

Convert OKLCH (L in [0,1], C >= 0, h in degrees) to nearest sRGB #rrggbb (clamped)

```
gfx.oklch_hex(L: num, C: num, h: num) -> text
```

Refuses with (measured):
- `L` → INVALID_ARGUMENT: gfx.oklch_hex.L must be finite within [-100000, 100000], got NaN
- `C` → INVALID_ARGUMENT: gfx.oklch_hex.C must be finite within [-100000, 100000], got NaN
- `h` → INVALID_ARGUMENT: gfx.oklch_hex.h must be finite within [-100000, 100000], got NaN

### gfx.hex_oklch

Convert a #rrggbb hex string to OKLCH {L,C,h} with h in [0,360)

```
gfx.hex_oklch(hex: text) -> record{L,C,h}
```

Refuses with (measured):
- `hex` → INVALID_HEX_COLOR: gfx.hex_oklch.hex must be #rrggbb, got ''

### gfx.mix_oklch

Interpolate two hex colours in OKLCH (shortest hue arc, t in [0,1]) to sRGB hex

```
gfx.mix_oklch(hexA: text, hexB: text, t: num) -> text
```

Refuses with (measured):
- `hexA` → INVALID_HEX_COLOR: gfx.mix_oklch.hexA must be #rrggbb, got ''
- `hexB` → INVALID_HEX_COLOR: gfx.mix_oklch.hexA must be #rrggbb, got 'probe'
- `t` → INVALID_HEX_COLOR: gfx.mix_oklch.hexA must be #rrggbb, got 'probe'

### gfx.palette_harmony

Generate a seeded-free deterministic palette in OKLCH: scheme 'analogous'|'complementary'|'triadic'|'split'|'monochrome'; count in [2,16]

```
gfx.palette_harmony(baseHex: text, scheme: text, count: num) -> list<text>
```

Refuses with (measured):
- `baseHex` → INVALID_HEX_COLOR: gfx.palette_harmony.baseHex must be #rrggbb, got ''
- `scheme` → INVALID_HEX_COLOR: gfx.palette_harmony.baseHex must be #rrggbb, got 'probe'
- `count` → INVALID_HEX_COLOR: gfx.palette_harmony.baseHex must be #rrggbb, got 'probe'

### gfx.luminance

WCAG 2.x relative luminance of a #rrggbb colour

```
gfx.luminance(hex: text) -> num
```

Refuses with (measured):
- `hex` → INVALID_HEX_COLOR: gfx.luminance.hex must be #rrggbb, got ''

### gfx.contrast_wcag

WCAG 2.x contrast ratio between two colours (1..21)

```
gfx.contrast_wcag(hexA: text, hexB: text) -> num
```

Refuses with (measured):
- `hexA` → INVALID_HEX_COLOR: gfx.contrast_wcag.hexA must be #rrggbb, got ''
- `hexB` → INVALID_HEX_COLOR: gfx.contrast_wcag.hexA must be #rrggbb, got 'probe'

## Controlled randomness — hashing, value noise, seeded streams

Seeded, reproducible randomness. Identical seeds give bit-identical sequences; seeds are validated.

### gfx.hash2

Deterministic integer lattice hash in [0,1) for cell (x, y)

```
gfx.hash2(x: num, y: num, seed: num) -> num
```

Refuses with (measured):
- `x` → INVALID_ARGUMENT: gfx.hash2.x must be finite within [-100000, 100000], got NaN
- `y` → INVALID_ARGUMENT: gfx.hash2.y must be finite within [-100000, 100000], got NaN
- `seed` → INVALID_ARGUMENT: gfx.hash2.seed must be a non-negative safe integer, got NaN

### gfx.noise2

Smooth deterministic value noise in [0,1] at (x, y)

```
gfx.noise2(x: num, y: num, seed: num) -> num
```

Refuses with (measured):
- `x` → INVALID_ARGUMENT: gfx.noise2.x must be finite within [-100000, 100000], got NaN
- `y` → INVALID_ARGUMENT: gfx.noise2.y must be finite within [-100000, 100000], got NaN
- `seed` → INVALID_ARGUMENT: gfx.noise2.seed must be a non-negative safe integer, got NaN

### gfx.rand_seq

Bounded deterministic random sequence of n values in [0,1) (n <= 4096)

```
gfx.rand_seq(seed: num, n: num) -> list<num>
```

Refuses with (measured):
- `seed` → INVALID_ARGUMENT: gfx.rand_seq.seed must be a non-negative safe integer, got NaN
- `n` → INVALID_ARGUMENT: gfx.rand_seq.n must be finite within [-100000, 100000], got NaN

## Hand quality — line weight, jitter, paper, misregistration

The human-hand layer: smooth weight profiles around a base, seeded bounded jitter, paper grain and press misregistration offsets.

### gfx.line_weight_profile

Natural line-weight variation: n stroke widths around base, deviation up to variation (both px, n <= 1024), smooth 1D noise so neighbouring strokes co-vary

```
gfx.line_weight_profile(n: num, base: num, variation: num, seed: num) -> list<num>
```

Refuses with (measured):
- `n` → INVALID_ARGUMENT: gfx.line_weight_profile.n must be finite within [-100000, 100000], got NaN
- `base` → INVALID_ARGUMENT: gfx.line_weight_profile.base must be finite within [-100000, 100000], got NaN
- `variation` → INVALID_ARGUMENT: gfx.line_weight_profile.variation must be finite within [-100000, 100000], got NaN
- `seed` → INVALID_ARGUMENT: gfx.line_weight_profile.seed must be a non-negative safe integer, got NaN

### gfx.jitter_pts

Controlled irregular repetition: displace each point up to amp px with smooth correlated noise (endpoints anchor-free; amp in [0,1000])

```
gfx.jitter_pts(pts: list<record{x,y}>, amp: num, seed: num) -> list<record{x,y}>
```

Refuses with (measured):
- `pts` → INVALID_ARGUMENT: gfx.jitter_pts.pts must be a list of 1..256 points
- `amp` → INVALID_ARGUMENT: gfx.jitter_pts.pts must be a list of 1..256 points
- `seed` → INVALID_ARGUMENT: gfx.jitter_pts.pts must be a list of 1..256 points

### gfx.paper_grain

Paper texture / uneven absorption field: height x width grid of [0,1] smooth noise (<= 16384 cells), scale = noise cells across the width

```
gfx.paper_grain(width: num, height: num, scale: num, seed: num) -> list<list<num>>
```

Refuses with (measured):
- `width` → INVALID_ARGUMENT: gfx.paper_grain.width must be finite within [-100000, 100000], got NaN
- `height` → INVALID_ARGUMENT: gfx.paper_grain.height must be finite within [-100000, 100000], got NaN
- `scale` → INVALID_ARGUMENT: gfx.paper_grain.scale must be finite within [-100000, 100000], got NaN
- `seed` → INVALID_ARGUMENT: gfx.paper_grain.seed must be a non-negative safe integer, got NaN

### gfx.misregister_offsets

Printing misregistration: per-plate {dx,dy} offsets up to spread px and rotation up to spread/100 degrees (plates <= 32); plate 0 is the anchored key plate

```
gfx.misregister_offsets(plates: num, spread: num, seed: num) -> list<record{dx,dy,rot}>
```

Refuses with (measured):
- `plates` → INVALID_ARGUMENT: gfx.misregister_offsets.plates must be finite within [-100000, 100000], got NaN
- `spread` → INVALID_ARGUMENT: gfx.misregister_offsets.spread must be finite within [-100000, 100000], got NaN
- `seed` → INVALID_ARGUMENT: gfx.misregister_offsets.seed must be a non-negative safe integer, got NaN

## Ink — hatching, stipple, engraving, guilloche, scribble, spatter

Nine seeded mark-making processes that fill polygon regions with tone. Tone drives density, seed drives the wobble; output is an editable graphic_scene.

### gfx.ink_hatch

Engraving cross-hatching: hatch a polygon at tone in [0,1]; tone adds cross-hatch layers at rotating angles; natural line weights and ink-bleed endpoint jitter from the seed

```
gfx.ink_hatch(region: list<record{x,y}>, tone: num, angleDeg: num, spacing: num, weight: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.ink_hatch.region must be a list of 3..256 points
- `tone` → INVALID_ARGUMENT: gfx.ink_hatch.region must be a list of 3..256 points
- `angleDeg` → INVALID_ARGUMENT: gfx.ink_hatch.region must be a list of 3..256 points
- `spacing` → INVALID_ARGUMENT: gfx.ink_hatch.region must be a list of 3..256 points
- `weight` → INVALID_ARGUMENT: gfx.ink_hatch.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.ink_hatch.region must be a list of 3..256 points

### gfx.ink_stipple

Etching/stipple linework: seeded dots and short strokes at density following tone in [0,1]; bounding grid is deterministic from the seed

```
gfx.ink_stipple(region: list<record{x,y}>, tone: num, dotSize: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.ink_stipple.region must be a list of 3..256 points
- `tone` → INVALID_ARGUMENT: gfx.ink_stipple.region must be a list of 3..256 points
- `dotSize` → INVALID_ARGUMENT: gfx.ink_stipple.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.ink_stipple.region must be a list of 3..256 points

### gfx.ink_engrave

Line-engraving shading (bank-note/plate engraving): contour lines whose WEIGHT follows the tone gradient — tone is built by engraved line thickness, the way a burin shades; segments split per line for smooth weight travel

```
gfx.ink_engrave(region: list<record{x,y}>, tone0: num, tone1: num, angleDeg: num, spacing: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.ink_engrave.region must be a list of 3..256 points
- `tone0` → INVALID_ARGUMENT: gfx.ink_engrave.region must be a list of 3..256 points
- `tone1` → INVALID_ARGUMENT: gfx.ink_engrave.region must be a list of 3..256 points
- `angleDeg` → INVALID_ARGUMENT: gfx.ink_engrave.region must be a list of 3..256 points
- `spacing` → INVALID_ARGUMENT: gfx.ink_engrave.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.ink_engrave.region must be a list of 3..256 points

### gfx.ink_guilloche

Guilloche rosette (engine-turned security printing, 18th century): an epitrochoid polyline whose precision carries a seeded hand-engraved micro-variation; lobes sets the petal count, turns the winding

```
gfx.ink_guilloche(cx: num, cy: num, radius: num, lobes: num, turns: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `cx` → INVALID_ARGUMENT: gfx.ink_guilloche.cx must be finite within [-100000, 100000], got NaN
- `cy` → INVALID_ARGUMENT: gfx.ink_guilloche.cy must be finite within [-100000, 100000], got NaN
- `radius` → INVALID_ARGUMENT: gfx.ink_guilloche.radius must be finite within [-100000, 100000], got NaN
- `lobes` → INVALID_ARGUMENT: gfx.ink_guilloche.lobes must be finite within [-100000, 100000], got NaN
- `turns` → INVALID_ARGUMENT: gfx.ink_guilloche.turns must be finite within [-100000, 100000], got NaN
- `seed` → INVALID_ARGUMENT: gfx.ink_guilloche.seed must be a non-negative safe integer, got NaN

### gfx.ink_guilloche_family

Guilloche family stack (bank-note ornament): nested rosettes at shrinking radii with per-ring engraved variation - the security-printing plate of interlocking engine-turned rings

```
gfx.ink_guilloche_family(cx: num, cy: num, radius: num, lobes: num, rings: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `cx` → INVALID_ARGUMENT: gfx.ink_guilloche_family.cx must be finite within [-100000, 100000], got NaN
- `cy` → INVALID_ARGUMENT: gfx.ink_guilloche_family.cy must be finite within [-100000, 100000], got NaN
- `radius` → INVALID_ARGUMENT: gfx.ink_guilloche_family.radius must be finite within [-100000, 100000], got NaN
- `lobes` → INVALID_ARGUMENT: gfx.ink_guilloche_family.lobes must be finite within [-100000, 100000], got NaN
- `rings` → INVALID_ARGUMENT: gfx.ink_guilloche_family.rings must be finite within [-100000, 100000], got NaN
- `seed` → INVALID_ARGUMENT: gfx.ink_guilloche_family.rings must be an integer in [0,6], got 8

### gfx.ink_scribble

Automatic drawing (surrealist automatism): one continuous scribble that wanders on momentum-carrying noise inside the region - energy in [0,1] sets how wildly the hand travels

```
gfx.ink_scribble(region: list<record{x,y}>, energy: num, steps: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.ink_scribble.region must be a list of 3..256 points
- `energy` → INVALID_ARGUMENT: gfx.ink_scribble.region must be a list of 3..256 points
- `steps` → INVALID_ARGUMENT: gfx.ink_scribble.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.ink_scribble.region must be a list of 3..256 points

### gfx.ink_stipple_flow

Flow-density stipple: dot density follows a smooth noise field - tone varies through the drawing itself (the pointillist technique of shading by dot clustering)

```
gfx.ink_stipple_flow(region: list<record{x,y}>, scale: num, dotSize: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.ink_stipple_flow.region must be a list of 3..256 points
- `scale` → INVALID_ARGUMENT: gfx.ink_stipple_flow.region must be a list of 3..256 points
- `dotSize` → INVALID_ARGUMENT: gfx.ink_stipple_flow.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.ink_stipple_flow.region must be a list of 3..256 points

### gfx.ink_mesh

Engraver's mesh: two interlaced hatch families crossed at +-angle - the woven screen tint of plate engraving (weave alternates segments where the families cross)

```
gfx.ink_mesh(region: list<record{x,y}>, spacing: num, angleDeg: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.ink_mesh.region must be a list of 3..256 points
- `spacing` → INVALID_ARGUMENT: gfx.ink_mesh.region must be a list of 3..256 points
- `angleDeg` → INVALID_ARGUMENT: gfx.ink_mesh.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.ink_mesh.region must be a list of 3..256 points

### gfx.ink_spatter

Ink spatter (the flicked-pen/etched-plate technique): seeded droplets with power-distributed sizes and occasional flick tails - controlled accident as a drawing process

```
gfx.ink_spatter(region: list<record{x,y}>, density: num, size: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.ink_spatter.region must be a list of 3..256 points
- `density` → INVALID_ARGUMENT: gfx.ink_spatter.region must be a list of 3..256 points
- `size` → INVALID_ARGUMENT: gfx.ink_spatter.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.ink_spatter.region must be a list of 3..256 points

## Press — woodcut, riso, letterpress, screen, emboss, paper, bleed

Seven print processes from carved-band woodcut through riso misregistration, letterpress, screen separations, emboss relief and paper stock.

### gfx.press_woodcut

Woodcut/linocut block contrast: tone bands across the polygon, stroke weight rising with darkness; seeded gouge irregularity on every band

```
gfx.press_woodcut(region: list<record{x,y}>, tone: num, bands: num, angleDeg: num, weight: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.press_woodcut.region must be a list of 3..256 points
- `tone` → INVALID_ARGUMENT: gfx.press_woodcut.region must be a list of 3..256 points
- `bands` → INVALID_ARGUMENT: gfx.press_woodcut.region must be a list of 3..256 points
- `angleDeg` → INVALID_ARGUMENT: gfx.press_woodcut.region must be a list of 3..256 points
- `weight` → INVALID_ARGUMENT: gfx.press_woodcut.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.press_woodcut.region must be a list of 3..256 points

### gfx.press_riso

Screenprint/riso multi-plate print: seeded misregistration offsets per plate, uneven ink opacity from paper absorption, and optional paper-grain dots (grain in [0,1]); plate 0 stays registered

```
gfx.press_riso(plates: list<record{scene,hex}>, spread: num, grain: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `plates` → INVALID_ARGUMENT: gfx.press_riso.plates must be a list of 2..8 layers
- `spread` → INVALID_ARGUMENT: gfx.press_riso.plates must be a list of 2..8 layers
- `grain` → INVALID_ARGUMENT: gfx.press_riso.plates must be a list of 2..8 layers
- `seed` → INVALID_ARGUMENT: gfx.press_riso.plates must be a list of 2..8 layers

### gfx.press_letterpress

Letterpress impression: each inked element presses into the paper - a paper-toned deboss copy sits behind it, and ink opacity varies with press pressure

```
gfx.press_letterpress(scene: record{kind,background,elements}, pressure: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_HEX_COLOR: scene.background must be #rrggbb, got 'x'
- `pressure` → INVALID_ARGUMENT: gfx.press_letterpress.scene must be a graphic_scene
- `seed` → INVALID_ARGUMENT: gfx.press_letterpress.scene must be a graphic_scene

### gfx.press_bleed

Riso/screen ink bleed: every filled shape spreads into the stock - a grown, faintly offset halo of its own ink behind it (spread is uneven: offset is seeded)

```
gfx.press_bleed(scene: record{kind,background,elements}, amount: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_HEX_COLOR: scene.background must be #rrggbb, got 'x'
- `amount` → INVALID_ARGUMENT: gfx.press_bleed.scene must be a graphic_scene
- `seed` → INVALID_ARGUMENT: gfx.press_bleed.scene must be a graphic_scene

### gfx.press_paper

Paper material overlay: fibrous strokes and speckles across the sheet - the stock itself as texture (fiber in [0,1] sets how raw the paper feels); lay it over artwork as a top layer

```
gfx.press_paper(width: num, height: num, fiber: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `width` → INVALID_ARGUMENT: gfx.press_paper.width must be finite within [-100000, 100000], got NaN
- `height` → INVALID_ARGUMENT: gfx.press_paper.height must be finite within [-100000, 100000], got NaN
- `fiber` → INVALID_ARGUMENT: gfx.press_paper.fiber must be finite within [-100000, 100000], got NaN
- `seed` → INVALID_ARGUMENT: gfx.press_paper.seed must be a non-negative safe integer, got NaN

### gfx.press_screen

Multi-ink screen separation (print-shop screen angles): two halftone layers at the classic 15 and 75 degree angles in two inks - the moire-disciplined overprint look of proper colour separation

```
gfx.press_screen(region: list<record{x,y}>, tone: num, hexA: text, hexB: text, cell: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.press_screen.region must be a list of 3..256 points
- `tone` → INVALID_ARGUMENT: gfx.press_screen.region must be a list of 3..256 points
- `hexA` → INVALID_ARGUMENT: gfx.press_screen.region must be a list of 3..256 points
- `hexB` → INVALID_ARGUMENT: gfx.press_screen.region must be a list of 3..256 points
- `cell` → INVALID_ARGUMENT: gfx.press_screen.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.press_screen.region must be a list of 3..256 points

### gfx.press_emboss

Emboss relief: filled shapes press up out of the stock - a light bevel edge and a dark shadow edge offset behind each form (print finishing as tonal structure; amount in [0,1]; zero is identity)

```
gfx.press_emboss(scene: record{kind,background,elements}, amount: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_HEX_COLOR: scene.background must be #rrggbb, got 'x'
- `amount` → INVALID_ARGUMENT: gfx.press_emboss.scene must be a graphic_scene
- `seed` → INVALID_ARGUMENT: gfx.press_emboss.scene must be a graphic_scene

## Pigment — charcoal, wash, drybrush, smudge, glaze, graphite, gouache

Media personalities that build tone by layering: charcoal stacks, wash carries wet-edge darkening, glaze multiplies.

### gfx.pigment_charcoal

Charcoal tone built from layered broken strokes: jittered short marks with smooth weight variation and low per-pass opacity, density following tone in [0,1], scale is the stroke length in px

```
gfx.pigment_charcoal(region: list<record{x,y}>, tone: num, scale: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.pigment_charcoal.region must be a list of 3..256 points
- `tone` → INVALID_ARGUMENT: gfx.pigment_charcoal.region must be a list of 3..256 points
- `scale` → INVALID_ARGUMENT: gfx.pigment_charcoal.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.pigment_charcoal.region must be a list of 3..256 points

### gfx.pigment_wash

Watercolour wash with wet-edge darkening: nested jittered insets of the region at falling opacity (uneven absorption), plus a darker pigment edge on the outer boundary — the material character of a drying wash

```
gfx.pigment_wash(region: list<record{x,y}>, tone: num, layers: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.pigment_wash.region must be a list of 3..256 points
- `tone` → INVALID_ARGUMENT: gfx.pigment_wash.region must be a list of 3..256 points
- `layers` → INVALID_ARGUMENT: gfx.pigment_wash.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.pigment_wash.region must be a list of 3..256 points

### gfx.pigment_drybrush

Dry brush: dragged strokes that skip - each stroke is a chain of bristle segments with seeded gaps where the brush lost contact, tone in [0,1] sets how much ink the bristles carry

```
gfx.pigment_drybrush(region: list<record{x,y}>, tone: num, scale: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.pigment_drybrush.region must be a list of 3..256 points
- `tone` → INVALID_ARGUMENT: gfx.pigment_drybrush.region must be a list of 3..256 points
- `scale` → INVALID_ARGUMENT: gfx.pigment_drybrush.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.pigment_drybrush.region must be a list of 3..256 points

### gfx.pigment_smudge

Wet smudge: the whole image drags softly along a smooth noise flow - fingers through wet pigment (amount in [0,1]; zero is identity; displacements are smooth so forms bend rather than break)

```
gfx.pigment_smudge(scene: record{kind,background,elements}, amount: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_HEX_COLOR: scene.background must be #rrggbb, got 'x'
- `amount` → INVALID_ARGUMENT: gfx.pigment_smudge.scene must be a graphic_scene
- `seed` → INVALID_ARGUMENT: gfx.pigment_smudge.scene must be a graphic_scene

### gfx.pigment_glaze

Painter's glazing: translucent layers of DIFFERENT pigments laid over each other - each inset layer travels the OKLab ramp so the colours mix where they overlap (the oil-glazing technique)

```
gfx.pigment_glaze(region: list<record{x,y}>, hexA: text, hexB: text, layers: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.pigment_glaze.region must be a list of 3..256 points
- `hexA` → INVALID_ARGUMENT: gfx.pigment_glaze.region must be a list of 3..256 points
- `hexB` → INVALID_ARGUMENT: gfx.pigment_glaze.region must be a list of 3..256 points
- `layers` → INVALID_ARGUMENT: gfx.pigment_glaze.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.pigment_glaze.region must be a list of 3..256 points

### gfx.pigment_graphite

Graphite pencil tone: fine parallel strokes whose weight and opacity are modulated by the paper tooth (smooth tonal ramps of pencil work, distinct from hatching's structural lines)

```
gfx.pigment_graphite(region: list<record{x,y}>, tone: num, angleDeg: num, spacing: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.pigment_graphite.region must be a list of 3..256 points
- `tone` → INVALID_ARGUMENT: gfx.pigment_graphite.region must be a list of 3..256 points
- `angleDeg` → INVALID_ARGUMENT: gfx.pigment_graphite.region must be a list of 3..256 points
- `spacing` → INVALID_ARGUMENT: gfx.pigment_graphite.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.pigment_graphite.region must be a list of 3..256 points

### gfx.pigment_gouache

Gouache: OPAQUE irregular wash - single pigment laid in 1..3 crisp-edged patches (high opacity, dry-edged jitter), the opposite physics of translucent watercolour

```
gfx.pigment_gouache(region: list<record{x,y}>, hex: text, tone: num, layers: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.pigment_gouache.region must be a list of 3..256 points
- `hex` → INVALID_ARGUMENT: gfx.pigment_gouache.region must be a list of 3..256 points
- `tone` → INVALID_ARGUMENT: gfx.pigment_gouache.region must be a list of 3..256 points
- `layers` → INVALID_ARGUMENT: gfx.pigment_gouache.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.pigment_gouache.region must be a list of 3..256 points

## Pixel/process — dither, halftone, posterize, charset, plasma, maze

Integer-matrix and procedural raster processes; Bayer thresholds are pinned empty/full/mixed and halftone modulates dot area with tone.

### gfx.pixel_dither

Ordered-dither raster shading: a tone gradient quantised by the Bayer 4x4 threshold matrix into square cells inside a polygon (early-computer-art raster); tone0/tone1 are the gradient ends, cell is the raster cell size

```
gfx.pixel_dither(region: list<record{x,y}>, tone0: num, tone1: num, cell: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.pixel_dither.region must be a list of 3..256 points
- `tone0` → INVALID_ARGUMENT: gfx.pixel_dither.region must be a list of 3..256 points
- `tone1` → INVALID_ARGUMENT: gfx.pixel_dither.region must be a list of 3..256 points
- `cell` → INVALID_ARGUMENT: gfx.pixel_dither.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.pixel_dither.region must be a list of 3..256 points

### gfx.pixel_halftone

Amplitude-modulated halftone (the newspaper process): rotated dot grid inside a polygon with dot RADIUS following the tone gradient — tone lives in dot size, distinct from ordered dithering's threshold marks

```
gfx.pixel_halftone(region: list<record{x,y}>, tone0: num, tone1: num, cell: num, angleDeg: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.pixel_halftone.region must be a list of 3..256 points
- `tone0` → INVALID_ARGUMENT: gfx.pixel_halftone.region must be a list of 3..256 points
- `tone1` → INVALID_ARGUMENT: gfx.pixel_halftone.region must be a list of 3..256 points
- `cell` → INVALID_ARGUMENT: gfx.pixel_halftone.region must be a list of 3..256 points
- `angleDeg` → INVALID_ARGUMENT: gfx.pixel_halftone.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.pixel_halftone.region must be a list of 3..256 points

### gfx.pixel_posterize

Limited-palette posterize (reduction printing): the tone gradient quantised into flat bands of the two-ink OKLab ramp - screen-print reduction with hard band edges, no gradients

```
gfx.pixel_posterize(region: list<record{x,y}>, tone0: num, tone1: num, bands: num, hexA: text, hexB: text, cell: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.pixel_posterize.region must be a list of 3..256 points
- `tone0` → INVALID_ARGUMENT: gfx.pixel_posterize.region must be a list of 3..256 points
- `tone1` → INVALID_ARGUMENT: gfx.pixel_posterize.region must be a list of 3..256 points
- `bands` → INVALID_ARGUMENT: gfx.pixel_posterize.region must be a list of 3..256 points
- `hexA` → INVALID_ARGUMENT: gfx.pixel_posterize.region must be a list of 3..256 points
- `hexB` → INVALID_ARGUMENT: gfx.pixel_posterize.region must be a list of 3..256 points
- `cell` → INVALID_ARGUMENT: gfx.pixel_posterize.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.pixel_posterize.region must be a list of 3..256 points

### gfx.pixel_charset

Character-matrix rendering (line-printer/teletype art, 1960s-70s): the tone gradient printed as density characters from the classic ramp ' .:-=+*#%@' at a grid inside the region

```
gfx.pixel_charset(region: list<record{x,y}>, tone0: num, tone1: num, cell: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.pixel_charset.region must be a list of 3..256 points
- `tone0` → INVALID_ARGUMENT: gfx.pixel_charset.region must be a list of 3..256 points
- `tone1` → INVALID_ARGUMENT: gfx.pixel_charset.region must be a list of 3..256 points
- `cell` → INVALID_ARGUMENT: gfx.pixel_charset.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.pixel_charset.region must be a list of 3..256 points

### gfx.pixel_plasma

Plasma field (the early-computer-art demo): a smooth value-noise field quantised to cells coloured on the two-ink OKLab ramp - retro digital texture as a genuine noise-field process

```
gfx.pixel_plasma(region: list<record{x,y}>, scale: num, cell: num, hexA: text, hexB: text, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.pixel_plasma.region must be a list of 3..256 points
- `scale` → INVALID_ARGUMENT: gfx.pixel_plasma.region must be a list of 3..256 points
- `cell` → INVALID_ARGUMENT: gfx.pixel_plasma.region must be a list of 3..256 points
- `hexA` → INVALID_ARGUMENT: gfx.pixel_plasma.region must be a list of 3..256 points
- `hexB` → INVALID_ARGUMENT: gfx.pixel_plasma.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.pixel_plasma.region must be a list of 3..256 points

### gfx.pixel_maze

Computer-art maze (the 1-bit classics): a perfect maze grown by randomised depth-first search, walls printed as line segments - the 'Amazing' era of maze art as a genuine process

```
gfx.pixel_maze(size: num, cell: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `size` → INVALID_ARGUMENT: gfx.pixel_maze.size must be finite within [-100000, 100000], got NaN
- `cell` → INVALID_ARGUMENT: gfx.pixel_maze.cell must be finite within [-100000, 100000], got NaN
- `seed` → INVALID_ARGUMENT: gfx.pixel_maze.seed must be a non-negative safe integer, got NaN

## Optics — duotone, grain, bloom, vignette, tonecurve, bokeh, prism, lightleak

Camera/optical pass effects inside the bounded preview; bloom halates only bright fills and vignette lays no ink at tone zero.

### gfx.optics_duotone

Photographic duotone plate: tone gradient dithered (Bayer 4x4) into raster cells whose colour travels the hexA->hexB ramp in OKLab — luminance mapped between two inks

```
gfx.optics_duotone(region: list<record{x,y}>, tone0: num, tone1: num, hexA: text, hexB: text, cell: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.optics_duotone.region must be a list of 3..256 points
- `tone0` → INVALID_ARGUMENT: gfx.optics_duotone.region must be a list of 3..256 points
- `tone1` → INVALID_ARGUMENT: gfx.optics_duotone.region must be a list of 3..256 points
- `hexA` → INVALID_ARGUMENT: gfx.optics_duotone.region must be a list of 3..256 points
- `hexB` → INVALID_ARGUMENT: gfx.optics_duotone.region must be a list of 3..256 points
- `cell` → INVALID_ARGUMENT: gfx.optics_duotone.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.optics_duotone.region must be a list of 3..256 points

### gfx.optics_grain

Film-grain tonal treatment: seeded luminance modulation of every ink opacity (amount in [0,1]); grain lives in the emulsion — per element, reproducible, never a global filter

```
gfx.optics_grain(scene: record{kind,background,elements}, amount: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_HEX_COLOR: scene.background must be #rrggbb, got 'x'
- `amount` → INVALID_ARGUMENT: gfx.optics_grain.scene must be a graphic_scene
- `seed` → INVALID_ARGUMENT: gfx.optics_grain.scene must be a graphic_scene

### gfx.optics_bloom

Photographic bloom/halation: bright filled shapes bleed light — a soft translucent halo is laid behind each high-luminance fill (amount in [0,1]); the emulsion glow of overexposed highlights

```
gfx.optics_bloom(scene: record{kind,background,elements}, amount: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_HEX_COLOR: scene.background must be #rrggbb, got 'x'
- `amount` → INVALID_ARGUMENT: gfx.optics_bloom.scene must be a graphic_scene
- `seed` → INVALID_ARGUMENT: gfx.optics_bloom.scene must be a graphic_scene

### gfx.optics_vignette

Photographic vignette: the frame corners fall off - nested translucent corner shapes darken the edges the way a lens does (amount in [0,1]; seeded corner asymmetry like real optics)

```
gfx.optics_vignette(scene: record{kind,background,elements}, amount: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_HEX_COLOR: scene.background must be #rrggbb, got 'x'
- `amount` → INVALID_ARGUMENT: gfx.optics_vignette.scene must be a graphic_scene
- `seed` → INVALID_ARGUMENT: gfx.optics_vignette.scene must be a graphic_scene

### gfx.optics_tonecurve

Darkroom tone curve: element opacities are re-exposed through a print curve - 'scurve' (contrast), 'fade' (lifted blacks) or 'crush' (deep shadows); amount in [0,1], zero is identity

```
gfx.optics_tonecurve(scene: record{kind,background,elements}, curve: text, amount: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_ARGUMENT: gfx.optics_tonecurve.curve must be scurve|fade|crush, got 'probe'
- `curve` → INVALID_ARGUMENT: gfx.optics_tonecurve.scene must be a graphic_scene
- `amount` → INVALID_ARGUMENT: gfx.optics_tonecurve.scene must be a graphic_scene
- `seed` → INVALID_ARGUMENT: gfx.optics_tonecurve.scene must be a graphic_scene

### gfx.optics_bokeh

Bokeh defocus: bright highlights scatter into soft-edged discs at seeded offsets - the out-of-focus highlight ghosts of fast lenses (amount in [0,1]; zero is identity)

```
gfx.optics_bokeh(scene: record{kind,background,elements}, amount: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_HEX_COLOR: scene.background must be #rrggbb, got 'x'
- `amount` → INVALID_ARGUMENT: gfx.optics_bokeh.scene must be a graphic_scene
- `seed` → INVALID_ARGUMENT: gfx.optics_bokeh.scene must be a graphic_scene

### gfx.optics_crossstar

Cross-star diffraction flare: bright highlights grow four-point star spikes - the stopped-lens flare of night photography (amount in [0,1]; zero is identity)

```
gfx.optics_crossstar(scene: record{kind,background,elements}, amount: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_HEX_COLOR: scene.background must be #rrggbb, got 'x'
- `amount` → INVALID_ARGUMENT: gfx.optics_crossstar.scene must be a graphic_scene
- `seed` → INVALID_ARGUMENT: gfx.optics_crossstar.scene must be a graphic_scene

### gfx.optics_prism

Chromatic aberration (prism split): bright shapes leave warm and cool fringes at small opposing offsets - the colour fringing of light through glass (amount in [0,1]; zero is identity)

```
gfx.optics_prism(scene: record{kind,background,elements}, amount: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_HEX_COLOR: scene.background must be #rrggbb, got 'x'
- `amount` → INVALID_ARGUMENT: gfx.optics_prism.scene must be a graphic_scene
- `seed` → INVALID_ARGUMENT: gfx.optics_prism.scene must be a graphic_scene

### gfx.optics_lightleak

Film light leak: warm halation bleeds in from a seeded frame edge - the accidental exposure of analogue photography as a tonal treatment (amount in [0,1]; zero is identity)

```
gfx.optics_lightleak(scene: record{kind,background,elements}, amount: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_HEX_COLOR: scene.background must be #rrggbb, got 'x'
- `amount` → INVALID_ARGUMENT: gfx.optics_lightleak.scene must be a graphic_scene
- `seed` → INVALID_ARGUMENT: gfx.optics_lightleak.scene must be a graphic_scene

## Field — flow tracing, DLA growth, phyllotaxis

Procedural field processes: noise-field flow lines, diffusion-limited aggregation with pinned connectivity, golden-angle phyllotaxis.

### gfx.field_flow

Flow-field particle traces: count particles advected along a smooth value-noise direction field (scale = field wavelength in px), integrated for steps steps and printed as polylines

```
gfx.field_flow(region: list<record{x,y}>, scale: num, steps: num, count: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `region` → INVALID_ARGUMENT: gfx.field_flow.region must be a list of 3..256 points
- `scale` → INVALID_ARGUMENT: gfx.field_flow.region must be a list of 3..256 points
- `steps` → INVALID_ARGUMENT: gfx.field_flow.region must be a list of 3..256 points
- `count` → INVALID_ARGUMENT: gfx.field_flow.region must be a list of 3..256 points
- `seed` → INVALID_ARGUMENT: gfx.field_flow.region must be a list of 3..256 points

### gfx.field_dla

Diffusion-limited aggregation (Witten-Sander 1981): particles random-walk until they touch the growing cluster — the classic dendritic generative form, integrated cell by cell on a size x size grid (size <= 96, particles <= 480)

```
gfx.field_dla(size: num, particles: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `size` → INVALID_ARGUMENT: gfx.field_dla.size must be finite within [-100000, 100000], got NaN
- `particles` → INVALID_ARGUMENT: gfx.field_dla.particles must be finite within [-100000, 100000], got NaN
- `seed` → INVALID_ARGUMENT: gfx.field_dla.seed must be a non-negative safe integer, got NaN

### gfx.field_phyllotaxis

Phyllotaxis spiral (Vogel's model of sunflower heads): n-th seed at angle n x 137.5 degrees and radius sqrt(n) - the plant growth law as generative art, with seeded organic variation

```
gfx.field_phyllotaxis(cx: num, cy: num, count: num, spread: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `cx` → INVALID_ARGUMENT: gfx.field_phyllotaxis.cx must be finite within [-100000, 100000], got NaN
- `cy` → INVALID_ARGUMENT: gfx.field_phyllotaxis.cy must be finite within [-100000, 100000], got NaN
- `count` → INVALID_ARGUMENT: gfx.field_phyllotaxis.count must be finite within [-100000, 100000], got NaN
- `spread` → INVALID_ARGUMENT: gfx.field_phyllotaxis.spread must be finite within [-100000, 100000], got NaN
- `seed` → INVALID_ARGUMENT: gfx.field_phyllotaxis.seed must be a non-negative safe integer, got NaN

## Vector/turtle — L-systems, editorial layouts, specimens, 3D projection

Generative vector structure: L-system plants, editorial grids, specimen ladders and axonometric 3D projection with flat lighting and painter order.

### gfx.vector_lsystem

L-system turtle drawing: F draws, f moves, +/- turns, [ ] branches; iters in [0,5], rewrite capped at 4096 chars; seeded step/angle irregularity gives organic line character

```
gfx.vector_lsystem(axiom: text, rules: list<record{from,to}>, iters: num, angleDeg: num, stepLen: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `axiom` → INVALID_ARGUMENT: gfx.vector_lsystem.axiom must be 1..16 chars
- `rules` → INVALID_ARGUMENT: gfx.vector_lsystem.iters must be an integer in [0,5], got 8
- `iters` → INVALID_ARGUMENT: gfx.vector_lsystem.iters must be finite within [-100000, 100000], got NaN
- `angleDeg` → INVALID_ARGUMENT: gfx.vector_lsystem.iters must be an integer in [0,5], got 8
- `stepLen` → INVALID_ARGUMENT: gfx.vector_lsystem.iters must be an integer in [0,5], got 8
- `seed` → INVALID_ARGUMENT: gfx.vector_lsystem.iters must be an integer in [0,5], got 8

### gfx.vector_editorial

Editorial grid layout: headline, accent rule, column text massing (body rules with ragged right edges) and a figure block on a proportioned page; negative space is deliberate

```
gfx.vector_editorial(width: num, height: num, columns: num, margin: num, title: text, accentHex: text, inkHex: text, paperHex: text, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `width` → INVALID_ARGUMENT: gfx.vector_editorial.width must be finite within [-100000, 100000], got NaN
- `height` → INVALID_ARGUMENT: gfx.vector_editorial.height must be finite within [-100000, 100000], got NaN
- `columns` → INVALID_ARGUMENT: gfx.vector_editorial.columns must be finite within [-100000, 100000], got NaN
- `margin` → INVALID_ARGUMENT: gfx.vector_editorial.margin must be finite within [-100000, 100000], got NaN
- `title` → INVALID_ARGUMENT: gfx.vector_editorial.title must be 1..64 chars
- `accentHex` → INVALID_HEX_COLOR: gfx.vector_editorial.accentHex must be #rrggbb, got ''
- `inkHex` → INVALID_HEX_COLOR: gfx.vector_editorial.accentHex must be #rrggbb, got 'probe'
- `paperHex` → INVALID_HEX_COLOR: gfx.vector_editorial.accentHex must be #rrggbb, got 'probe'
- `seed` → INVALID_HEX_COLOR: gfx.vector_editorial.accentHex must be #rrggbb, got 'probe'

### gfx.vector_specimen

Type-specimen sheet: hero letterform, a descending size ladder with tracking labels, and density rows — the typographic specimen as layered editable art

```
gfx.vector_specimen(letter: text, name: text, accentHex: text, inkHex: text, paperHex: text, seed: num) -> record{kind,width,height,background,layers}
```

Refuses with (measured):
- `letter` → INVALID_ARGUMENT: gfx.vector_specimen.letter must be 1..2 chars
- `name` → INVALID_ARGUMENT: gfx.vector_specimen.letter must be 1..2 chars
- `accentHex` → INVALID_ARGUMENT: gfx.vector_specimen.letter must be 1..2 chars
- `inkHex` → INVALID_ARGUMENT: gfx.vector_specimen.letter must be 1..2 chars
- `paperHex` → INVALID_ARGUMENT: gfx.vector_specimen.letter must be 1..2 chars
- `seed` → INVALID_ARGUMENT: gfx.vector_specimen.letter must be 1..2 chars

### gfx.vector_poster

Poster composition: one dominant seeded geometric form, bold title lockup, accent bar and footer - the printed poster as layered editable art (the print-object set: sleeve, editorial, specimen, poster)

```
gfx.vector_poster(title: text, subtitle: text, accentHex: text, inkHex: text, paperHex: text, seed: num) -> record{kind,width,height,background,layers}
```

Refuses with (measured):
- `title` → INVALID_ARGUMENT: gfx.vector_poster.title must be 1..40 chars
- `subtitle` → INVALID_ARGUMENT: gfx.vector_poster.subtitle must be 1..72 chars
- `accentHex` → INVALID_HEX_COLOR: gfx.vector_poster.accentHex must be #rrggbb, got ''
- `inkHex` → INVALID_HEX_COLOR: gfx.vector_poster.accentHex must be #rrggbb, got 'probe'
- `paperHex` → INVALID_HEX_COLOR: gfx.vector_poster.accentHex must be #rrggbb, got 'probe'
- `seed` → INVALID_HEX_COLOR: gfx.vector_poster.accentHex must be #rrggbb, got 'probe'

### gfx.vector_project3d

Simple 3D: a solid (box|pyramid|prism) under axonometric projection with flat lighting - yaw/pitch rotate the model, faces shade by lambert dot against the key light, painter's order draws back faces first (bounded, no 3D engine)

```
gfx.vector_project3d(cx: num, cy: num, size: num, yaw: num, pitch: num, shape: text, faceHex: text, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `cx` → INVALID_ARGUMENT: gfx.vector_project3d.cx must be finite within [-100000, 100000], got NaN
- `cy` → INVALID_ARGUMENT: gfx.vector_project3d.cy must be finite within [-100000, 100000], got NaN
- `size` → INVALID_ARGUMENT: gfx.vector_project3d.size must be finite within [-100000, 100000], got NaN
- `yaw` → INVALID_ARGUMENT: gfx.vector_project3d.yaw must be finite within [-100000, 100000], got NaN
- `pitch` → INVALID_ARGUMENT: gfx.vector_project3d.pitch must be finite within [-100000, 100000], got NaN
- `shape` → INVALID_HEX_COLOR: gfx.vector_project3d.faceHex must be #rrggbb, got 'probe'
- `faceHex` → INVALID_HEX_COLOR: gfx.vector_project3d.faceHex must be #rrggbb, got ''
- `seed` → INVALID_HEX_COLOR: gfx.vector_project3d.faceHex must be #rrggbb, got 'probe'

## Geometry — Bauhaus composition, wallpapers, op-art, golden spiral

Compositional generators: tension-checked Bauhaus scenes, p4m/p6m wallpaper tilings, op-art warping and the golden spiral.

### gfx.geometry_bauhaus

Bauhaus/constructivist composition: circle, rect, triangle and bars on a thirds-grid with seeded placement; tension in [0,1] pushes elements off-balance along a diagonal

```
gfx.geometry_bauhaus(width: num, height: num, palette: list<text>, tension: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `width` → INVALID_ARGUMENT: gfx.geometry_bauhaus.width must be finite within [-100000, 100000], got NaN
- `height` → INVALID_ARGUMENT: gfx.geometry_bauhaus.height must be finite within [-100000, 100000], got NaN
- `palette` → INVALID_ARGUMENT: gfx.geometry_bauhaus.palette must be 2..8 hex colours
- `tension` → INVALID_ARGUMENT: gfx.geometry_bauhaus.palette must be 2..8 hex colours
- `seed` → INVALID_ARGUMENT: gfx.geometry_bauhaus.palette must be 2..8 hex colours

### gfx.geometry_wallpaper

Wallpaper symmetry: tile the motif polygon under group p4m (8 square symmetries) or p6m (12 hexagonal); reps in [1,6]; seeded micro-rotation gives hand-set tile character

```
gfx.geometry_wallpaper(motif: list<record{x,y}>, lattice: text, cellSize: num, reps: num, hex: text, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `motif` → INVALID_ARGUMENT: gfx.geometry_wallpaper.motif must be a list of 3..12 points
- `lattice` → INVALID_ARGUMENT: gfx.geometry_wallpaper.motif must be a list of 3..12 points
- `cellSize` → INVALID_ARGUMENT: gfx.geometry_wallpaper.motif must be a list of 3..12 points
- `reps` → INVALID_ARGUMENT: gfx.geometry_wallpaper.motif must be a list of 3..12 points
- `hex` → INVALID_ARGUMENT: gfx.geometry_wallpaper.motif must be a list of 3..12 points
- `seed` → INVALID_ARGUMENT: gfx.geometry_wallpaper.motif must be a list of 3..12 points

### gfx.geometry_opart

Op-art rings (1960s optical art): nested rings whose radii warp sinusoidally per lobe and per ring - the progressive phase shift vibrates the eye; warp in [0,1], lobes sets the wave count

```
gfx.geometry_opart(cx: num, cy: num, radius: num, rings: num, warp: num, lobes: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `cx` → INVALID_ARGUMENT: gfx.geometry_opart.cx must be finite within [-100000, 100000], got NaN
- `cy` → INVALID_ARGUMENT: gfx.geometry_opart.cy must be finite within [-100000, 100000], got NaN
- `radius` → INVALID_ARGUMENT: gfx.geometry_opart.radius must be finite within [-100000, 100000], got NaN
- `rings` → INVALID_ARGUMENT: gfx.geometry_opart.rings must be finite within [-100000, 100000], got NaN
- `warp` → INVALID_ARGUMENT: gfx.geometry_opart.warp must be finite within [-100000, 100000], got NaN
- `lobes` → INVALID_ARGUMENT: gfx.geometry_opart.lobes must be finite within [-100000, 100000], got NaN
- `seed` → INVALID_ARGUMENT: gfx.geometry_opart.seed must be a non-negative safe integer, got NaN

### gfx.geometry_goldenspiral

Golden spiral: the Fibonacci square subdivision with its quarter-circle spiral - the classical mathematical form drawn as construction squares plus the arc through them

```
gfx.geometry_goldenspiral(cx: num, cy: num, size: num, squares: num, seed: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `cx` → INVALID_ARGUMENT: gfx.geometry_goldenspiral.cx must be finite within [-100000, 100000], got NaN
- `cy` → INVALID_ARGUMENT: gfx.geometry_goldenspiral.cy must be finite within [-100000, 100000], got NaN
- `size` → INVALID_ARGUMENT: gfx.geometry_goldenspiral.size must be finite within [-100000, 100000], got NaN
- `squares` → INVALID_ARGUMENT: gfx.geometry_goldenspiral.squares must be finite within [-100000, 100000], got NaN
- `seed` → INVALID_ARGUMENT: gfx.geometry_goldenspiral.seed must be a non-negative safe integer, got NaN

## Pages — editorial plates and record sleeves

Two page-level compositions with layered typography, deliberate bleed control and recorded collision metrics via Artificial Eyes.

### gfx.editorial_plate

Reusable editorial illustration plate: headline/deck hierarchy, accent rule, ragged body massing, a seeded hatched figure panel with a geometric form — layered editable art with deliberate negative space

```
gfx.editorial_plate(width: num, height: num, headline: text, deck: text, accentHex: text, inkHex: text, paperHex: text, seed: num) -> record{kind,width,height,background,layers}
```

Refuses with (measured):
- `width` → INVALID_ARGUMENT: gfx.editorial_plate.width must be finite within [-100000, 100000], got NaN
- `height` → INVALID_ARGUMENT: gfx.editorial_plate.width must be in [100,10000], got 8
- `headline` → INVALID_ARGUMENT: gfx.editorial_plate.width must be in [100,10000], got 8
- `deck` → INVALID_ARGUMENT: gfx.editorial_plate.width must be in [100,10000], got 8
- `accentHex` → INVALID_ARGUMENT: gfx.editorial_plate.width must be in [100,10000], got 8
- `inkHex` → INVALID_ARGUMENT: gfx.editorial_plate.width must be in [100,10000], got 8
- `paperHex` → INVALID_ARGUMENT: gfx.editorial_plate.width must be in [100,10000], got 8
- `seed` → INVALID_ARGUMENT: gfx.editorial_plate.width must be in [100,10000], got 8

### gfx.sleeve_spread

Reusable record-sleeve spread: front (title lockup, seeded p6m lattice focal mass with deliberate bleed, harmonic halo, hatch band) and back (tracklist typography, credits, stipple panel) — layered editable art

```
gfx.sleeve_spread(title: text, subtitle: text, tracks: list<text>, accentHex: text, inkHex: text, paperHex: text, seed: num) -> record{front,back}
```

Refuses with (measured):
- `title` → INVALID_ARGUMENT: gfx.sleeve_spread.title must be 1..40 chars
- `subtitle` → INVALID_ARGUMENT: gfx.sleeve_spread.subtitle must be 1..72 chars
- `tracks` → INVALID_ARGUMENT: gfx.sleeve_spread.tracks must be 1..12 lines
- `accentHex` → INVALID_ARGUMENT: gfx.sleeve_spread.tracks must be 1..12 lines
- `inkHex` → INVALID_ARGUMENT: gfx.sleeve_spread.tracks must be 1..12 lines
- `paperHex` → INVALID_ARGUMENT: gfx.sleeve_spread.tracks must be 1..12 lines
- `seed` → INVALID_ARGUMENT: gfx.sleeve_spread.tracks must be 1..12 lines

## SVG export + beat-time animation — deterministic, editable, byte-stable

Scenes and layered art export to deterministic SVG: stable element order, fixed float formatting, escaped text, data-el indices, explicit font-family=serif. Same scene always yields byte-identical output. Beat-time helpers convert exact rationals from Connect/Sound data; there is no hidden clock.

### gfx.art_svg

Deterministic editable SVG for layered art: every layer becomes a named <g data-layer> group so illustrations stay editable after export

```
gfx.art_svg(art: record{kind,width,height,background,layers}) -> text
```

Refuses with (measured):
- `art` → INVALID_ARGUMENT: gfx.art_svg.art must be an art composite

### gfx.keyframe_value

Evaluate a keyframe track at a frame: ease 'linear'|'hold'|'cosine'; clamps outside the key range; at most 256 keys

```
gfx.keyframe_value(keys: list<record{frame,value,ease}>, frame: num) -> num
```

Refuses with (measured):
- `keys` → INVALID_ARGUMENT: gfx.keyframe_value.keys must be 1..256 keys
- `frame` → INVALID_ARGUMENT: gfx.keyframe_value.keys must be 1..256 keys

### gfx.transform_scene

Bake an affine transform into scene geometry (text keeps its x/y translation); every frame stays an editable graphic_scene

```
gfx.transform_scene(scene: record{kind,background,elements}, m: record{a,b,c,d,tx,ty}) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_ARGUMENT: gfx.transform_scene.m.a must be finite within [-100000, 100000], got undefined
- `m` → INVALID_ARGUMENT: gfx.transform_scene.scene must be a graphic_scene

### gfx.track_sample

Evaluate a keyframe track at a wall time (frame = fps * tSec), for external-signal-driven animation

```
gfx.track_sample(keys: list<record{frame,value,ease}>, fps: num, tSec: num) -> num
```

Refuses with (measured):
- `keys` → INVALID_ARGUMENT: gfx.track_sample.keys must be 1..256 keys
- `fps` → INVALID_ARGUMENT: gfx.track_sample.keys must be 1..256 keys
- `tSec` → INVALID_ARGUMENT: gfx.track_sample.keys must be 1..256 keys

### gfx.beat_to_frame

Exact rational beat position (quarter-beats at tempoBpm) to fractional frame at fps; the conversion chain uses shared Timebase rational arithmetic

```
gfx.beat_to_frame(beat: record{n,d}, tempoBpm: record{n,d}, fps: num) -> num
```

Refuses with (measured):
- `beat` → INVALID_RATIONAL: Invalid rational { n: undefined, d: undefined }
- `tempoBpm` → INVALID_RATIONAL: Invalid rational { n: undefined, d: undefined }
- `fps` → INVALID_RATIONAL: Invalid rational { n: undefined, d: undefined }

### gfx.beat_keyframe_value

Evaluate a beat-domain keyframe track at a beat position: rhythm-driven animation for baby.sound/baby.connect signals; ease linear|hold|cosine; at most 256 keys

```
gfx.beat_keyframe_value(keys: list<record{beat,value,ease}>, tempoBpm: record{n,d}, fps: num, beat: record{n,d}) -> num
```

Refuses with (measured):
- `keys` → INVALID_ARGUMENT: gfx.beat_keyframe_value.keys must be 1..256 keys
- `tempoBpm` → INVALID_ARGUMENT: gfx.beat_keyframe_value.keys must be 1..256 keys
- `fps` → INVALID_ARGUMENT: gfx.beat_keyframe_value.keys must be 1..256 keys
- `beat` → INVALID_ARGUMENT: gfx.beat_keyframe_value.keys must be 1..256 keys

### gfx.frames_for_beats

Whole frames covering a positive beat span at constant tempo (half-open render window, rounded up); bounded scheduling for hosts

```
gfx.frames_for_beats(beats: record{n,d}, tempoBpm: record{n,d}, fps: num) -> num
```

Refuses with (measured):
- `beats` → INVALID_RATIONAL: Invalid rational { n: undefined, d: undefined }
- `tempoBpm` → INVALID_RATIONAL: Invalid rational { n: undefined, d: undefined }
- `fps` → INVALID_RATIONAL: Invalid rational { n: undefined, d: undefined }

### gfx.event_fold_value

Step-fold of {beat, value} events (e.g. baby.sound onsets/velocity) evaluated at a beat position: value of the last event at-or-before the beat, 0 before the first event; ties at the same beat resolve to the later event; at most 1024 events

```
gfx.event_fold_value(events: list<record{beat,value}>, tempoBpm: record{n,d}, fps: num, beat: record{n,d}) -> num
```

Refuses with (measured):
- `events` → INVALID_ARGUMENT: gfx.event_fold_value.events must be 1..1024 events
- `tempoBpm` → INVALID_ARGUMENT: gfx.event_fold_value.events must be 1..1024 events
- `fps` → INVALID_ARGUMENT: gfx.event_fold_value.events must be 1..1024 events
- `beat` → INVALID_ARGUMENT: gfx.event_fold_value.events must be 1..1024 events

### gfx.analyse_scene

Artificial Eyes: bounded structural and visual analysis (bboxes, overlaps, palette, contrast, legibility, edge density, negative space, quadrant weights, symmetry, focal area) as separate labelled metrics — never a single quality score

```
gfx.analyse_scene(scene: record{kind,background,elements}, subjectId: text) -> record{subjectId,framework,kind,metrics,descriptors,warnings,uncertainty}
```

Refuses with (measured):
- `subjectId` → INVALID_ARGUMENT: gfx.analyse_scene.scene must be a graphic_scene

## Programmable composition — layers, stamps, contact sheets, showreels

The bounded presentation engine: named transparent layers with affine placement and opacity, stamps along paths with explicit tangent alignment, numbered contact sheets for inspection, and script-free SVG showreels (SMIL discrete frames, editable geometry preserved; non-looping reels freeze on the last frame and frame 1 doubles as the static poster).

### gfx.scene_opacity

Multiply every element opacity in an editable scene by a bounded factor; geometry and paint order are preserved

```
gfx.scene_opacity(scene: record{kind,background,elements}, factor: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_ARGUMENT: gfx.scene_opacity.factor must be in [0,1], got 8
- `factor` → INVALID_ARGUMENT: gfx.scene_opacity.scene must be a graphic_scene

### gfx.svg_composite

Compose named editable scenes as SVG groups with opacity and affine placement; transparent layers, deterministic output, <=24 layers and <=2000 elements

```
gfx.svg_composite(width: num, height: num, background: text, layers: list<record{name,scene,opacity,matrix}>) -> text
```

Refuses with (measured):
- `width` → INVALID_ARGUMENT: gfx.svg_composite.width must be finite within [-100000, 100000], got NaN
- `height` → INVALID_ARGUMENT: gfx.svg_composite.height must be finite within [-100000, 100000], got NaN
- `background` → INVALID_HEX_COLOR: gfx.svg_composite.background must be #rrggbb, got ''
- `layers` → INVALID_HEX_COLOR: gfx.svg_composite.background must be #rrggbb, got 'probe'

### gfx.svg_stamp

Place an editable stamp scene along a polyline as SVG groups; tangent alignment is explicit, placement deterministic and bounded

```
gfx.svg_stamp(width: num, height: num, background: text, path: list<record{x,y}>, stamp: record{kind,background,elements}, step: num, scale: num, rotate: bool) -> text
```

Refuses with (measured):
- `width` → INVALID_ARGUMENT: gfx.svg_stamp.width must be finite within [-100000, 100000], got NaN
- `height` → INVALID_ARGUMENT: gfx.svg_stamp.height must be finite within [-100000, 100000], got NaN
- `background` → INVALID_HEX_COLOR: gfx.svg_stamp.background must be #rrggbb, got ''
- `path` → INVALID_HEX_COLOR: gfx.svg_stamp.background must be #rrggbb, got 'probe'
- `stamp` → INVALID_HEX_COLOR: gfx.svg_stamp.background must be #rrggbb, got 'probe'
- `step` → INVALID_HEX_COLOR: gfx.svg_stamp.background must be #rrggbb, got 'probe'
- `scale` → INVALID_HEX_COLOR: gfx.svg_stamp.background must be #rrggbb, got 'probe'

### gfx.svg_contact_sheet

Lay out up to 64 editable scenes as a deterministic numbered SVG contact sheet for render inspection and review

```
gfx.svg_contact_sheet(scenes: list<record{kind,background,elements}>, sceneWidth: num, sceneHeight: num, thumbWidth: num, thumbHeight: num, columns: num, gap: num, background: text) -> text
```

Refuses with (measured):
- `scenes` → INVALID_ARGUMENT: gfx.svg_contact_sheet.scenes must contain 1..64 scenes
- `sceneWidth` → INVALID_ARGUMENT: gfx.svg_contact_sheet.scenes must contain 1..64 scenes
- `sceneHeight` → INVALID_ARGUMENT: gfx.svg_contact_sheet.scenes must contain 1..64 scenes
- `thumbWidth` → INVALID_ARGUMENT: gfx.svg_contact_sheet.scenes must contain 1..64 scenes
- `thumbHeight` → INVALID_ARGUMENT: gfx.svg_contact_sheet.scenes must contain 1..64 scenes
- `columns` → INVALID_ARGUMENT: gfx.svg_contact_sheet.scenes must contain 1..64 scenes
- `gap` → INVALID_ARGUMENT: gfx.svg_contact_sheet.scenes must contain 1..64 scenes
- `background` → INVALID_ARGUMENT: gfx.svg_contact_sheet.scenes must contain 1..64 scenes

### gfx.svg_showreel

Create a script-free silent SVG animation from editable scenes: deterministic discrete frame timing, optional loop, <=64 frames

```
gfx.svg_showreel(scenes: list<record{kind,background,elements}>, width: num, height: num, fps: num, background: text, loop: bool) -> text
```

Refuses with (measured):
- `scenes` → INVALID_ARGUMENT: gfx.svg_showreel.scenes must contain 1..64 scenes
- `width` → INVALID_ARGUMENT: gfx.svg_showreel.scenes must contain 1..64 scenes
- `height` → INVALID_ARGUMENT: gfx.svg_showreel.scenes must contain 1..64 scenes
- `fps` → INVALID_ARGUMENT: gfx.svg_showreel.scenes must contain 1..64 scenes
- `background` → INVALID_ARGUMENT: gfx.svg_showreel.scenes must contain 1..64 scenes

## Gesture — pressure-stroked marks, resampling, intersections

Pressure as a first-class mark parameter: variable-width stroke outlines (2..128 points; one pressure or one per point in [0,1]; zero pressure keeps an 8% hairline), Maths-backed arc-length resampling and robust segment/self intersections. Pressure means stylus force/envelope scale, not audio velocity.

### gfx.stroke_outline

Closed variable-width outline for a pressure stroke; 2..128 samples, one or per-point pressures in [0,1], deterministic averaged normals

```
gfx.stroke_outline(points: list<record{x,y}>, pressures: list<num>, width: num) -> list<record{x,y}>
```

Refuses with (measured):
- `points` → INVALID_ARGUMENT: gfx.stroke_outline.points must be a list of 2..128 points
- `pressures` → INVALID_ARGUMENT: gfx.stroke_outline.points must be a list of 2..128 points
- `width` → INVALID_ARGUMENT: gfx.stroke_outline.points must be a list of 2..128 points

### gfx.stroke_svg

Editable SVG path for a variable-width pressure stroke, suitable for a named composition layer or direct scene authoring

```
gfx.stroke_svg(points: list<record{x,y}>, pressures: list<num>, width: num, color: text, opacity: num) -> text
```

Refuses with (measured):
- `points` → INVALID_ARGUMENT: gfx.stroke_svg.points must be a list of 2..128 points
- `pressures` → INVALID_ARGUMENT: gfx.stroke_svg.points must be a list of 2..128 points
- `width` → INVALID_ARGUMENT: gfx.stroke_svg.points must be a list of 2..128 points
- `color` → INVALID_ARGUMENT: gfx.stroke_svg.points must be a list of 2..128 points
- `opacity` → INVALID_ARGUMENT: gfx.stroke_svg.points must be a list of 2..128 points

### gfx.stroke_scene

Pressure stroke as an editable std.scene-compatible polygon on a transparent scene; bounded to 256 outline points

```
gfx.stroke_scene(points: list<record{x,y}>, pressures: list<num>, width: num, color: text, opacity: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `points` → INVALID_ARGUMENT: gfx.stroke_scene.points must be a list of 2..128 points
- `pressures` → INVALID_ARGUMENT: gfx.stroke_scene.points must be a list of 2..128 points
- `width` → INVALID_ARGUMENT: gfx.stroke_scene.points must be a list of 2..128 points
- `color` → INVALID_ARGUMENT: gfx.stroke_scene.points must be a list of 2..128 points
- `opacity` → INVALID_ARGUMENT: gfx.stroke_scene.points must be a list of 2..128 points

### gfx.stroke_scene_even

Arc-length-even pressure stroke via Maths resamplePolyline; deterministic tangents/normals and editable polygon output

```
gfx.stroke_scene_even(points: list<record{x,y}>, pressures: list<num>, width: num, color: text, opacity: num, count: num, closed: bool) -> record{kind,background,elements}
```

Refuses with (measured):
- `points` → INVALID_ARGUMENT: gfx.stroke_scene_even.points must be a list of 2..128 points
- `pressures` → INVALID_ARGUMENT: gfx.stroke_scene_even.points must be a list of 2..128 points
- `width` → INVALID_ARGUMENT: gfx.stroke_scene_even.points must be a list of 2..128 points
- `color` → INVALID_ARGUMENT: gfx.stroke_scene_even.points must be a list of 2..128 points
- `opacity` → INVALID_ARGUMENT: gfx.stroke_scene_even.points must be a list of 2..128 points
- `count` → INVALID_ARGUMENT: gfx.stroke_scene_even.points must be a list of 2..128 points

### gfx.path_resample

Equal-arc-length path samples from Maths with unwrapped distance and unit tangent/left-normal data; 1..256 samples

```
gfx.path_resample(points: list<record{x,y}>, count: num, closed: bool) -> list<record{x,y,distance,tangentX,tangentY,normalX,normalY}>
```

Refuses with (measured):
- `points` → INVALID_ARGUMENT: gfx.path_resample.points must be a list of 2..256 points
- `count` → INVALID_ARGUMENT: gfx.path_resample.points must be a list of 2..256 points

### gfx.path_intersections

Bounded segment intersections between editable polylines using Maths predicates; overlap hits report their midpoint

```
gfx.path_intersections(a: list<record{x,y}>, b: list<record{x,y}>, tol: num, closedA: bool, closedB: bool) -> list<record{x,y,segmentA,segmentB,kind}>
```

Refuses with (measured):
- `a` → INVALID_ARGUMENT: gfx.path_intersections.a must be a list of 2..128 points
- `b` → INVALID_ARGUMENT: gfx.path_intersections.a must be a list of 2..128 points
- `tol` → INVALID_ARGUMENT: gfx.path_intersections.a must be a list of 2..128 points

### gfx.path_self_intersections

Non-adjacent self-intersections of an editable path; filters duplicate/shared-vertex pairs deterministically

```
gfx.path_self_intersections(points: list<record{x,y}>, tol: num, closed: bool) -> list<record{x,y,segmentA,segmentB,kind}>
```

Refuses with (measured):
- `points` → INVALID_ARGUMENT: gfx.path_self_intersections.points must be a list of 3..128 points
- `tol` → INVALID_ARGUMENT: gfx.path_self_intersections.points must be a list of 3..128 points

## Generative sampling — Poisson-disc stipple, critically damped springs

Adapted from canonical Maths (no private reimplementation): Poisson-disc stipple scenes with honest exhaustion diagnostics; spring trajectories with explicit smoothTime/response semantics and settledStep=null until settled. Negative maxSpeed disables the cap rather than lying silently.

### gfx.poisson_disc

Consume Maths' deterministic bounded Poisson-disc sampling; returns points, accepted, attempts and honest exhaustion without a private Graphics sampler

```
gfx.poisson_disc(width: num, height: num, minDistance: num, seed: num, maxPoints: num, maxAttempts: num, toroidal: bool) -> record{points,accepted,attempts,exhausted}
```

Refuses with (measured):
- `width` → INVALID_ARGUMENT: gfx.poisson_disc.width must be finite within [-100000, 100000], got NaN
- `height` → INVALID_ARGUMENT: gfx.poisson_disc.height must be finite within [-100000, 100000], got NaN
- `minDistance` → INVALID_ARGUMENT: gfx.poisson_disc.minDistance must be finite within [-100000, 100000], got NaN
- `seed` → INVALID_ARGUMENT: gfx.poisson_disc.seed must be finite within [-100000, 100000], got NaN
- `maxPoints` → INVALID_ARGUMENT: gfx.poisson_disc.maxPoints must be finite within [-100000, 100000], got NaN
- `maxAttempts` → INVALID_ARGUMENT: gfx.poisson_disc.maxAttempts must be finite within [-100000, 100000], got NaN

### gfx.poisson_stipple_scene

Editable stipple scene from Maths Poisson-disc points; refuses rather than truncating above the 500-element scene cap

```
gfx.poisson_stipple_scene(width: num, height: num, minDistance: num, seed: num, maxPoints: num, maxAttempts: num, toroidal: bool, radius: num, fill: text, opacity: num, background: text) -> record{kind,background,elements}
```

Refuses with (measured):
- `width` → INVALID_ARGUMENT: gfx.poisson_stipple_scene.width must be finite within [-100000, 100000], got NaN
- `height` → INVALID_ARGUMENT: gfx.poisson_stipple_scene.height must be finite within [-100000, 100000], got NaN
- `minDistance` → INVALID_ARGUMENT: gfx.poisson_stipple_scene.minDistance must be finite within [-100000, 100000], got NaN
- `seed` → INVALID_ARGUMENT: gfx.poisson_stipple_scene.seed must be finite within [-100000, 100000], got NaN
- `maxPoints` → INVALID_ARGUMENT: gfx.poisson_stipple_scene.maxPoints must be finite within [-100000, 100000], got NaN
- `maxAttempts` → INVALID_ARGUMENT: gfx.poisson_stipple_scene.maxAttempts must be finite within [-100000, 100000], got NaN
- `radius` → INVALID_ARGUMENT: gfx.poisson_stipple_scene.radius must be finite within [-100000, 100000], got NaN
- `fill` → INVALID_HEX_COLOR: gfx.poisson_stipple_scene.fill must be #rrggbb, got ''
- `opacity` → INVALID_HEX_COLOR: gfx.poisson_stipple_scene.fill must be #rrggbb, got 'probe'
- `background` → INVALID_HEX_COLOR: gfx.poisson_stipple_scene.fill must be #rrggbb, got 'probe'

### gfx.spring_trajectory

Consume Maths' exact fixed-dt critically-damped spring; response scales omega; maxSpeed<0 disables the cap; unsettled is represented by settledStep=-1

```
gfx.spring_trajectory(from: num, to: num, velocity0: num, smoothTime: num, dt: num, steps: num, response: num, maxSpeed: num) -> record{xs,vs,dt,steps,settledStep,precision,method,clamped,clampedCount,clampedSteps,positionTolerance,velocityTolerance}
```

Refuses with (measured):
- `from` → INVALID_ARGUMENT: gfx.spring_trajectory.from must be finite within [-100000, 100000], got NaN
- `to` → INVALID_ARGUMENT: gfx.spring_trajectory.to must be finite within [-100000, 100000], got NaN
- `velocity0` → INVALID_ARGUMENT: gfx.spring_trajectory.velocity0 must be finite within [-100000, 100000], got NaN
- `smoothTime` → INVALID_ARGUMENT: gfx.spring_trajectory.smoothTime must be finite within [-100000, 100000], got NaN
- `dt` → INVALID_ARGUMENT: gfx.spring_trajectory.dt must be finite within [-100000, 100000], got NaN
- `steps` → INVALID_ARGUMENT: gfx.spring_trajectory.steps must be finite within [-100000, 100000], got NaN
- `response` → INVALID_ARGUMENT: gfx.spring_trajectory.response must be finite within [-100000, 100000], got NaN
- `maxSpeed` → INVALID_ARGUMENT: gfx.spring_trajectory.maxSpeed must be finite within [-100000, 100000], got NaN

## Music-responsive graphics — Sound fold adapter and pulse

Graphics never imports Sound. A versioned structural adapter validates a Sound animation fold from JSON (sha256 digest, exact rational beat timing, bars/events/contour/phrase boundaries) and samples pulse with explicit rational attack/release.

### gfx.music_fold_import_json

Parse and validate a captured baby.sound.animation_fold.v1 JSON object into Graphics' narrow immutable sampling fold; <=1,000,000 chars

```
gfx.music_fold_import_json(json: text) -> record{kind,contract,sourceContract,sourceDigest,profileId,deterministic,bpm,beatsPerBar,extentBeats,bars,events,contour,phrases,sections}
```

Refuses with (measured):
- `json` → INVALID_ARGUMENT: gfx.music_fold_import_json.json: expected 1..1000000 characters

### gfx.music_fold_sample

Sample bar phase, harmony, event gate/velocity, onset pulse, contour, phrase and supplied section at an exact rational quarter-beat; no transport or clock

```
gfx.music_fold_sample(fold: record{kind,contract,sourceContract,sourceDigest,profileId,deterministic,bpm,beatsPerBar,extentBeats,bars,events,contour,phrases,sections}, beat: record{n,d}) -> record{beat,extentBeats,inRange,barIndex,barPhase,beatInBar,harmonicTension01,rootMotionSemi,eventIndex,eventAgeBeats,eventGate,velocity01,onsetStrength01,pulse01,register01,contourSlope,contour,voiceLeadingCost,recurrence01,phraseIndex,phrasePhase,sectionIndex,sectionPhase,articulation,chordSymbol,mode}
```

Refuses with (measured):
- `fold` → INVALID_ARGUMENT: gfx.music_fold_sample.fold: expected a normalised graphics music fold (import Sound data first)
- `beat` → INVALID_ARGUMENT: gfx.music_fold_sample.fold: expected a normalised graphics music fold (import Sound data first)

### gfx.music_pulse

Bounded deterministic onset envelope at a rational beat; explicit attack/release <=64 beats, velocity-weighted, no wall-clock state

```
gfx.music_pulse(fold: record{kind,contract,sourceContract,sourceDigest,profileId,deterministic,bpm,beatsPerBar,extentBeats,bars,events,contour,phrases,sections}, beat: record{n,d}, attackBeats: record{n,d}, releaseBeats: record{n,d}) -> num
```

Refuses with (measured):
- `fold` → INVALID_ARGUMENT: gfx.music_pulse.fold: expected a normalised graphics music fold (import Sound data first)
- `beat` → INVALID_ARGUMENT: gfx.music_pulse.fold: expected a normalised graphics music fold (import Sound data first)
- `attackBeats` → INVALID_ARGUMENT: gfx.music_pulse.fold: expected a normalised graphics music fold (import Sound data first)
- `releaseBeats` → INVALID_ARGUMENT: gfx.music_pulse.fold: expected a normalised graphics music fold (import Sound data first)

### gfx.music_fold_extent

Exact rational extent derived only from supplied bars, event durations, sections and phrase boundaries; not an invented musical duration

```
gfx.music_fold_extent(fold: record{kind,contract,sourceContract,sourceDigest,profileId,deterministic,bpm,beatsPerBar,extentBeats,bars,events,contour,phrases,sections}) -> record{n,d}
```

Refuses with (measured):
- `fold` → INVALID_ARGUMENT: gfx.music_fold_extent.fold: expected a normalised graphics music fold (import Sound data first)

### gfx.music_fold_frames

Whole frame count covering the fold extent at integer fps (1..240), rounded up and capped at 100,000 for bounded rendering

```
gfx.music_fold_frames(fold: record{kind,contract,sourceContract,sourceDigest,profileId,deterministic,bpm,beatsPerBar,extentBeats,bars,events,contour,phrases,sections}, fps: num) -> num
```

Refuses with (measured):
- `fold` → INVALID_ARGUMENT: gfx.music_fold_frames.fold: expected a normalised graphics music fold (import Sound data first)
- `fps` → INVALID_ARGUMENT: gfx.music_fold_frames.fold: expected a normalised graphics music fold (import Sound data first)

## Performance controls — Connect-friendly blackout, freeze, pose

Connect-aligned performance surface: blackoutLevel (Connect's exact spelling) scales a display-only editable group; visual freeze holds raw output while Connect time continues; sampled pose commands ({id, beat n/d, x, y, pressure, phase}) are Graphics-owned; discovery uses Connect's param-registry v1 envelope. Graphics never calls media-stop authority.

### gfx.performance_controls_from_json

Validate Connect ConsoleStateSnapshot JSON structurally; preserves visualFrozen/blackoutLevel intent without importing Connect

```
gfx.performance_controls_from_json(json: text) -> record{contract,visualFrozen,blackoutLevel,stopAllMediaIssued,holding}
```

Refuses with (measured):
- `json` → SIZE_LIMIT: performance controls must contain 1..1000000 characters

### gfx.visual_blackout

Apply output-only blackout as an editable SVG group; level 0 preserves the original SVG byte-for-byte

```
gfx.visual_blackout(svg: text, level: num) -> text
```

Refuses with (measured):
- `svg` → SIZE_LIMIT: blackoutSvg.svg exceeds the performance SVG budget
- `level` → INVALID_ARGUMENT: blackoutSvg.svg must be a complete <svg>...</svg> document

### gfx.visual_performance_frame

Resolve Connect freeze/blackout against raw live/held SVG; clock and music continue while the held frame remains unchanged

```
gfx.visual_performance_frame(liveSvg: text, heldSvg: text, controlsJson: text) -> record{svg,heldSvg,frozen,blackoutLevel}
```

Refuses with (measured):
- `liveSvg` → INVALID_JSON: performance controls is not valid JSON: Unexpected token 'p', "probe" is not valid JSON
- `heldSvg` → INVALID_JSON: performance controls is not valid JSON: Unexpected token 'p', "probe" is not valid JSON
- `controlsJson` → SIZE_LIMIT: performance controls must contain 1..1000000 characters

### gfx.pose_commands_sample

Sample the latest bounded Graphics-owned pose command per scene at an exact rational beat; no raw pointer authority

```
gfx.pose_commands_sample(commands: list<record{contract,id,beat,x,y,pressure,phase}>, beat: record{n,d}) -> list<record{id,beat,x,y,pressure,phase,ageBeats,active}>
```

Refuses with (measured):
- `commands` → INVALID_RATIONAL: Invalid rational { n: undefined, d: undefined }
- `beat` → INVALID_RATIONAL: Invalid rational { n: undefined, d: undefined }

### gfx.pose_param_specs

Dynamic pose.<sceneId>.x/y/pressure/phase ParamSpec entries in [0,1] for Connect discovery and mapping

```
gfx.pose_param_specs(sceneId: text) -> list<record{id,label,kind,unit,min,max,defaultValue,disconnectPolicy,description}>
```

Refuses with (measured):
- `sceneId` → INVALID_ARGUMENT: sceneId must be 1..64 word/dot/colon/hyphen characters

### gfx.pose_param_snapshot

Connect param-registry.v1 envelope containing the scene's sampled-pose controls, ready for registration/fromSnapshot

```
gfx.pose_param_snapshot(sceneId: text) -> record{schema,params,controls}
```

Refuses with (measured):
- `sceneId` → INVALID_ARGUMENT: sceneId must be 1..64 word/dot/colon/hyphen characters

### gfx.pose_param_values

Resolve pose parameter values at the current exact beat; x/y/pressure sample and phase returns a non-latching momentary pulse

```
gfx.pose_param_values(sceneId: text, commands: list<record{contract,id,beat,x,y,pressure,phase}>, beat: record{n,d}) -> list<record{id,value}>
```

Refuses with (measured):
- `sceneId` → INVALID_ARGUMENT: sceneId must be 1..64 word/dot/colon/hyphen characters
- `commands` → INVALID_RATIONAL: Invalid rational { n: undefined, d: undefined }
- `beat` → INVALID_RATIONAL: Invalid rational { n: undefined, d: undefined }

## Live typed named parameter bindings — per-frame binding, Connect envelopes

Stateless per-frame binding of typed normalized parameters to editable scene fields: opacity for every element and radius for circles, with explicit output ranges, safe defaults and static-edit separation. gfx.live_param_snapshot emits Connect param-registry.v1 ParamSpecs; gfx.live_envelope_values structurally validates Connect live-envelope v1 named parameter events; gfx.live_scene_apply and gfx.live_frame apply values deterministically with visual freeze/blackout and byte-identical replay/restore. Connect remains the sole clock/ParamRegistry owner; recipes are not multiplied.

### gfx.live_bindings

Machine-readable catalogue of typed live-bindable named parameters for a scene (element opacity, circle radius); normalized [0,1] with explicit output ranges and static-edit separation

```
gfx.live_bindings(scene: record{kind,background,elements}) -> list<record{contract,id,label,kind,unit,min,max,defaultValue,disconnectPolicy,description,mode,target,outputRange,baseValue,staticEditOp}>
```

Refuses with (measured):
- `scene` → INVALID_ARGUMENT: gfx.live_bindings.scene.background must be #rrggbb or "none"

### gfx.live_param_snapshot

Connect param-registry.v1 envelope (params only) for a scene's live typed named parameters, ready for Connect registration/discovery

```
gfx.live_param_snapshot(scene: record{kind,background,elements}) -> record{schema,params,controls}
```

Refuses with (measured):
- `scene` → INVALID_ARGUMENT: gfx.live_param_snapshot.scene.background must be #rrggbb or "none"

### gfx.live_scene_apply

Stateless per-frame live binding: apply typed normalized {id,value} updates to a copied scene (absolute opacity/radius); never mutates the input or regenerates a recipe

```
gfx.live_scene_apply(scene: record{kind,background,elements}, values: list<record{id,value}>) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_ARGUMENT: gfx.live_scene_apply.scene.background must be #rrggbb or "none"
- `values` → INVALID_ARGUMENT: gfx.live_scene_apply.scene must be a graphic_scene

### gfx.live_envelope_values

Validate Connect live-envelope v1 JSON (kind parameter with named target), keep the highest transport epoch (stale lower epochs dropped), and return latest normalized values per target in Connect's deterministic comparator order

```
gfx.live_envelope_values(events: text) -> list<record{id,value}>
```

Refuses with (measured):
- `events` → SIZE_LIMIT: gfx.live_envelope_values.events must contain 1..1000000 characters

### gfx.live_frame

Complete per-frame live step: apply typed named values, render deterministic SVG, then resolve Connect visualFrozen/blackout against held raw output; deterministic replay/restore

```
gfx.live_frame(scene: record{kind,background,elements}, values: list<record{id,value}>, width: num, height: num, heldSvg: text, controlsJson: text) -> record{contract,liveScene,svg,heldSvg,frozen,blackoutLevel,applied}
```

Refuses with (measured):
- `scene` → INVALID_ARGUMENT: gfx.live_frame.scene.background must be #rrggbb or "none"
- `values` → INVALID_ARGUMENT: gfx.live_frame.scene must be a graphic_scene
- `width` → INVALID_ARGUMENT: gfx.live_frame.scene must be a graphic_scene
- `height` → INVALID_ARGUMENT: gfx.live_frame.scene must be a graphic_scene
- `heldSvg` → INVALID_ARGUMENT: gfx.live_frame.scene must be a graphic_scene
- `controlsJson` → INVALID_ARGUMENT: gfx.live_frame.scene must be a graphic_scene

## Material field, liquid light and temporal seam — bounded explicit state

Bounded explicit-state 2D material field (<=40x40, <=1024 cells) with deterministic seed, economically bounded gesture injection, Heat/Viscosity/Diffusion/Agitation/Flow controls (normalized [0,1] with documented actual mappings/units), silent liquid-light recipe in three OKLab palettes, persistent trails using Maths expSmooth feedback, bounded field history (<=4 frames), explicit reset/clear and deterministic JSON checkpoint/restore. The host/Connect owns clocks, display/brightness/flash safety and physical installation safety; no strobe defaults, no real-time/physical-accuracy claims; reaction-diffusion deferred.

### gfx.material_controls

Machine-readable semantic control definitions for the material field: Heat, Viscosity, Diffusion, Agitation and Flow with normalized ranges, defaults and actual output mappings/units

```
gfx.material_controls() -> list<record{contract,name,field,label,unit,min,max,defaultValue,outputMin,outputMax,outputUnit,description}>
```

### gfx.material_field_create

Create a deterministic bounded 2D material field (density, heat, flow) with seeded soft pigment pools; grid dims 4..40 and <=1024 cells

```
gfx.material_field_create(width: num, height: num, seed: num, heat: num) -> record{contract,version,width,height,step,seed,density,heat,flowX,flowY}
```

Refuses with (measured):
- `width` → INVALID_ARGUMENT: gfx.material_field_create.width must be finite within [-100000, 100000], got NaN
- `height` → INVALID_ARGUMENT: gfx.material_field_create.height must be finite within [-100000, 100000], got NaN
- `seed` → INVALID_ARGUMENT: gfx.material_field_create.seed must be a non-negative safe integer, got NaN
- `heat` → INVALID_ARGUMENT: gfx.material_field_create.heat must be finite within [-100000, 100000], got NaN

### gfx.material_step

One bounded material step: gesture injection, buoyancy/agitation/viscosity, semi-Lagrangian advection with uniform flow bias and explicit 5-point diffusion; deterministic explicit state with elapsed step counter

```
gfx.material_step(field: record{contract,version,width,height,step,seed,density,heat,flowX,flowY}, controls: record{heat,viscosity,diffusion,agitation,flow}, gestures: list<record{x,y,radius,ink,heat,force}>) -> record{contract,version,width,height,step,seed,density,heat,flowX,flowY}
```

Refuses with (measured):
- `field` → INVALID_ARGUMENT: gfx.material_step.field.contract must be 'baby.graphics.material_field.v1'
- `controls` → INVALID_ARGUMENT: gfx.material_step.field.contract must be 'baby.graphics.material_field.v1'
- `gestures` → INVALID_ARGUMENT: gfx.material_step.field.contract must be 'baby.graphics.material_field.v1'

### gfx.material_liquid_light

Silent liquid-light recipe: render a material field as <=400 editable luminous circles in one of three OKLab palettes (laminar, plume, caustic); smooth opacity, no strobe defaults

```
gfx.material_liquid_light(field: record{contract,version,width,height,step,seed,density,heat,flowX,flowY}, style: text, width: num, height: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `field` → INVALID_ARGUMENT: gfx.material_liquid_light.field.contract must be 'baby.graphics.material_field.v1'
- `style` → INVALID_ARGUMENT: gfx.material_liquid_light.field.contract must be 'baby.graphics.material_field.v1'
- `width` → INVALID_ARGUMENT: gfx.material_liquid_light.field.contract must be 'baby.graphics.material_field.v1'
- `height` → INVALID_ARGUMENT: gfx.material_liquid_light.field.contract must be 'baby.graphics.material_field.v1'

### gfx.material_trails_create

Create zeroed persistent-trail state matching a material field grid for feedback/decay composition

```
gfx.material_trails_create(field: record{contract,version,width,height,step,seed,density,heat,flowX,flowY}) -> record{contract,width,height,values}
```

Refuses with (measured):
- `field` → INVALID_ARGUMENT: gfx.material_trails_create.field.contract must be 'baby.graphics.material_field.v1'

### gfx.material_trails_step

Advance persistent trails one frame with one-pole decay (Maths expSmooth semantics): persistence in [0,0.99], bounded and deterministic

```
gfx.material_trails_step(trails: record{contract,width,height,values}, field: record{contract,version,width,height,step,seed,density,heat,flowX,flowY}, persistence: num) -> record{contract,width,height,values}
```

Refuses with (measured):
- `trails` → INVALID_ARGUMENT: gfx.material_trails_step.trails.contract must be 'baby.graphics.material_trails.v1'
- `field` → INVALID_ARGUMENT: gfx.material_trails_step.trails.contract must be 'baby.graphics.material_trails.v1'
- `persistence` → INVALID_ARGUMENT: gfx.material_trails_step.trails.contract must be 'baby.graphics.material_trails.v1'

### gfx.material_trails_reset

Clear persistent trails to zero on the same bounded grid (explicit reset)

```
gfx.material_trails_reset(trails: record{contract,width,height,values}) -> record{contract,width,height,values}
```

Refuses with (measured):
- `trails` → INVALID_ARGUMENT: gfx.material_trails_reset.trails.contract must be 'baby.graphics.material_trails.v1'

### gfx.material_history_create

Create empty bounded material-frame history for a field grid; maxFrames integer 1..4

```
gfx.material_history_create(field: record{contract,version,width,height,step,seed,density,heat,flowX,flowY}, maxFrames: num) -> record{contract,width,height,maxFrames,count,frames}
```

Refuses with (measured):
- `field` → INVALID_ARGUMENT: gfx.material_history_create.field.contract must be 'baby.graphics.material_field.v1'
- `maxFrames` → INVALID_ARGUMENT: gfx.material_history_create.field.contract must be 'baby.graphics.material_field.v1'

### gfx.material_history_push

Push a field snapshot into bounded history (oldest evicted above maxFrames) with monotonic total count; pure and deterministic

```
gfx.material_history_push(history: record{contract,width,height,maxFrames,count,frames}, field: record{contract,version,width,height,step,seed,density,heat,flowX,flowY}) -> record{contract,width,height,maxFrames,count,frames}
```

Refuses with (measured):
- `history` → INVALID_ARGUMENT: gfx.material_history_push.history.contract must be 'baby.graphics.material_history.v1'
- `field` → INVALID_ARGUMENT: gfx.material_history_push.history.contract must be 'baby.graphics.material_history.v1'

### gfx.material_history_reset

Clear material history frames and count while keeping grid dimensions and maxFrames

```
gfx.material_history_reset(history: record{contract,width,height,maxFrames,count,frames}) -> record{contract,width,height,maxFrames,count,frames}
```

Refuses with (measured):
- `history` → INVALID_ARGUMENT: gfx.material_history_reset.history.contract must be 'baby.graphics.material_history.v1'

### gfx.material_trails_scene

Render persistent trails as a transparent editable layer (<=400 circles) for compositing with liquid-light scenes via gfx.svg_composite/scene_opacity

```
gfx.material_trails_scene(trails: record{contract,width,height,values}, field: record{contract,version,width,height,step,seed,density,heat,flowX,flowY}, style: text, width: num, height: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `trails` → INVALID_ARGUMENT: gfx.material_trails_scene.trails.contract must be 'baby.graphics.material_trails.v1'
- `field` → INVALID_ARGUMENT: gfx.material_trails_scene.trails.contract must be 'baby.graphics.material_trails.v1'
- `style` → INVALID_ARGUMENT: gfx.material_trails_scene.trails.contract must be 'baby.graphics.material_trails.v1'
- `width` → INVALID_ARGUMENT: gfx.material_trails_scene.trails.contract must be 'baby.graphics.material_trails.v1'
- `height` → INVALID_ARGUMENT: gfx.material_trails_scene.trails.contract must be 'baby.graphics.material_trails.v1'

### gfx.material_checkpoint_create

Bundle field, trails and history on the same grid into one explicit deterministic checkpoint state record

```
gfx.material_checkpoint_create(field: record{contract,version,width,height,step,seed,density,heat,flowX,flowY}, trails: record{contract,width,height,values}, history: record{contract,width,height,maxFrames,count,frames}) -> record{contract,field,trails,history}
```

Refuses with (measured):
- `field` → INVALID_ARGUMENT: gfx.material_checkpoint_create.field.contract must be 'baby.graphics.material_field.v1'
- `trails` → INVALID_ARGUMENT: gfx.material_checkpoint_create.field.contract must be 'baby.graphics.material_field.v1'
- `history` → INVALID_ARGUMENT: gfx.material_checkpoint_create.field.contract must be 'baby.graphics.material_field.v1'

### gfx.material_checkpoint_export

Deterministic canonical JSON checkpoint export for bundled material field, trails and history state

```
gfx.material_checkpoint_export(checkpoint: record{contract,field,trails,history}) -> text
```

Refuses with (measured):
- `checkpoint` → INVALID_ARGUMENT: gfx.material_checkpoint_export.checkpoint.contract must be 'baby.graphics.material_checkpoint.v1'

### gfx.material_checkpoint_import

Validate and restore a bundled material checkpoint from JSON text; rejects malformed, non-finite, oversize or out-of-range state deterministically

```
gfx.material_checkpoint_import(json: text) -> record{contract,field,trails,history}
```

Refuses with (measured):
- `json` → SIZE_LIMIT: gfx.material_checkpoint_import.json must contain 1..4000000 characters

## Named-part edits and selection — inspect, change, insert, remove, select

Targeted art edits on named parts: read one element by its stable index (the order SVG stamps data-el), patch individual fields inside a copied scene, insert at an index with documented defaults, remove, and select indices through plain-data criteria (shape list, hex fill/stroke, content substring, opacity bounds, axis windows). Shapes never mutate silently: a shape change is refused and must be remove+insert.

### gfx.get_element

Return one scene element copied by stable index (the same order SVG export stamps data-el) for inspection before a targeted edit

```
gfx.get_element(scene: record{kind,background,elements}, index: num) -> record{shape,x,y,x1,y1,x2,y2,cx,cy,r,width,height,strokeWidth,size,opacity,fill,stroke,content,transform,points}
```

Refuses with (measured):
- `scene` → INVALID_ARGUMENT: gfx.get_element.index must be an integer index 0..-1, got 8
- `index` → INVALID_ARGUMENT: gfx.get_element.scene must be a graphic_scene

### gfx.edit_element

Replace named element fields by index in a copied scene: targeted art edit without regenerating the plate; fails closed on unknown fields, shape changes or invalid values

```
gfx.edit_element(scene: record{kind,background,elements}, index: num, patch: record{}) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_ARGUMENT: gfx.edit_element.index must be an integer index 0..-1, got 8
- `index` → INVALID_ARGUMENT: gfx.edit_element.scene must be a graphic_scene
- `patch` → INVALID_ARGUMENT: gfx.edit_element.scene must be a graphic_scene

### gfx.remove_element

Remove one element by index in a copied scene; later indices keep their relative order, so re-select after removal

```
gfx.remove_element(scene: record{kind,background,elements}, index: num) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_ARGUMENT: gfx.remove_element.index must be an integer index 0..-1, got 8
- `index` → INVALID_ARGUMENT: gfx.remove_element.scene must be a graphic_scene

### gfx.insert_element

Insert one element at an insertion point in a copied scene; missing fields take the documented element defaults (strokeWidth 1.5, size 14, opacity 1)

```
gfx.insert_element(scene: record{kind,background,elements}, index: num, element: record{}) -> record{kind,background,elements}
```

Refuses with (measured):
- `scene` → INVALID_ARGUMENT: gfx.insert_element.index must be an insertion point 0..0, got 8
- `index` → INVALID_ARGUMENT: gfx.insert_element.scene must be a graphic_scene
- `element` → INVALID_ARGUMENT: gfx.insert_element.scene must be a graphic_scene

### gfx.select_elements

Indices of elements matching plain-data criteria (shape list, fill/stroke hex, content substring, opacity bounds, axis windows); missing criteria impose no constraint

```
gfx.select_elements(scene: record{kind,background,elements}, criteria: record{shape,fill,stroke,contentIncludes,minOpacity,maxOpacity,withinX,withinY}) -> list<num>
```

Refuses with (measured):
- `criteria` → INVALID_ARGUMENT: gfx.select_elements.scene must be a graphic_scene

## Artificial Eyes — measured observation, never a beauty score

Bounded structural analysis: element/bbox facts, palette, WCAG contrast and text obstruction, negative space, quadrant weight, symmetry and clipped-index crop detection — each metric labelled with exact/approximate precision plus explicit uncertainty notes.

### gfx.clipped_indices

Artificial Eyes clipping check: indices of elements whose bounding box extends beyond the [0..width]x[0..height] export canvas (silent crop detector); empty list when everything is inside

```
gfx.clipped_indices(scene: record{kind,background,elements}, canvasWidth: num, canvasHeight: num) -> list<num>
```

Refuses with (measured):
- `canvasWidth` → INVALID_ARGUMENT: gfx.clipped_indices.scene must be a graphic_scene
- `canvasHeight` → INVALID_ARGUMENT: gfx.clipped_indices.scene must be a graphic_scene

## Bounded raster preview — the inspection surface

The host preview renders deterministic PNG previews inside explicit bounds (about 512x512 / 262,144 px and a ~2 MiB PNG) behind host grants. Text renders as a mass-block approximation — SVG remains the typographic source of truth.

## Remaining pure primitives (2)

### gfx.scene_svg

Deterministic editable SVG for a graphic_scene: stable order, fixed float formatting, semantic shapes, data-el indices; same scene always yields byte-identical SVG

```
gfx.scene_svg(scene: record{kind,background,elements}, width: num, height: num) -> text
```

Refuses with (measured):
- `width` → INVALID_ARGUMENT: gfx.scene_svg.scene must be a graphic_scene
- `height` → INVALID_ARGUMENT: gfx.scene_svg.scene must be a graphic_scene

### gfx.scene_stats

Cheap preview statistics [elementCount, uniqueColours, totalStrokeLength, bboxWidth, bboxHeight]

```
gfx.scene_stats(scene: record{kind,background,elements}) -> list<num>
```
