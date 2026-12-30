# SIMON creative authoring audit · 30 December 2026

**A house style, not a house preset.** A reader should recognise the care taken over lettering, colour and an explanatory caption while the process varies with the subject.

## Publication boundary

The [Toolglass workshop](https://toolglass.co.uk/simon/), [merged PR 178](https://github.com/matthewjameswatkins1978-cyber/Toolglass/pull/178) and [editorial workflow](https://github.com/matthewjameswatkins1978-cyber/Toolglass/blob/main/docs/SIMON-EDITORIAL-WORKFLOW.md) specify a static poster first, with an optional sandboxed Greyhound 0.1 exhibit. Source, controls, raw hashes and generated output are reviewed in Toolglass. Keep the existing pinned worker and the magazine's verification steps. No authoring bundle belongs in the reader page.

I checked the published Interference Press source in the development kernel and the standalone browser. The line-only profile reuses the existing exhibit contract, limits the manifest and grants to gfx.segment, validates the complete plan, and sends numeric geometry through the existing SVG renderer. Geometry comes from the program. No JavaScript reimplementation of the picture is needed.

The external fixture gave 90 segments at phase 0, angle 7 and pitch 4.6. Phases 0 and 1 crossed with angles 1 and 18 and spacings 3 and 7 produced eight different SVGs. Restoring defaults produced the same SVG as the first run. These checks establish source-level compatibility for this study. They do not compare authoring SVG bytes with the published poster, qualify a new reader runtime, or authorise deployment.

## What is useful today

The [Tortoise contract](https://github.com/matthewjameswatkins1978-cyber/Toolglass/blob/main/lib/tortoise/INTERFACE.md), its studio and source examples offer a useful comparison. The Countess uses contours and directed hatching for portrait detail. The Prompt uses sparse ruled marks as a halo. Syntax Railway and Patent Plate use drawing as explanation. Tortoise separates collected geometry from ink and weight choices, groups matching styles, and supports very dense plates. Retain that workflow for existing work. Do not embed its reader-supplied JavaScript runner in SIMON.

The development [Baby Graphics registry](../src/baby/graphics/index.ts) exposes 132 callables. The default REPL includes the standard libraries and console capabilities. The optional Baby library is separate. A capability listed below as available in Baby still needs an explicit authoring import, discovery, metering and an output contract before it can be used at the prompt.

| Process | Reuse now | Next editorial test and gap |
| --- | --- | --- |
| Pen and engraving | ink_hatch, ink_stipple_flow, ink_engrave, line_weight_profile | Draw the shadow beneath a folded sheet using changing hatch direction. Keep hatch density and ink independent. Dense grouped paths need a higher-level representation before Tortoise-scale detail is practical. |
| Printmaking | press_woodcut, press_riso, press_bleed, pixel_halftone, misregister_offsets | Print a two-ink cutaway diagram. Expose each separation and a registration control. Preserve label positions when moving the ink. |
| Drawing | stroke_outline, path_resample, pigment_charcoal, pigment_graphite | Compare light and heavy strokes along one path. Author a pressure curve numerically first. Pen capture and editable stroke handles remain separate browser work. |
| Optical art | gfx.segment, geometry_opart, vector_project3d, path_intersections | Loom exercises independent phase and turn. The magazine plate exercises another geometry. Add labelled construction layers so the reader can see why interference appears. |
| Pigment | pigment_wash, pigment_glaze, pigment_smudge, material_step | A wash uses inset edges. The material solver already includes diffusion. Test a constrained wet edge against the simpler wash before adding another simulation. |
| Photographic processes | optics_duotone, optics_grain, optics_tonecurve, optics_vignette and pixel operations | Existing effects work on scenes and regions. A general permissioned photographic input, decoded pixel limits, masks, non-destructive collage and source credits are missing from this authoring surface. |

## First optional integration

Start with an ink-and-print module and a single editable diagram, using the existing contracts. Expose only the selected family, including its parameter types, seed, units, costs and refusals. Measure browser load and rendering separately. Reuse the existing scene inspection and clipping checks. Keep precise type and diagram geometry in SVG. The bounded Baby raster preview represents text by its approximate mass, so it cannot verify typography. Check the exported plate at actual column width with human eyes.

A second test should make a completely different illustration from the same subject using pressure strokes or a wash. Compare repeatability, composability, legibility and editing time. Defer any player expansion until separately versioned fixtures demonstrate a clear need and pass the magazine's independent checks.

## Browser evidence

The standalone Chrome check sampled 21 warm evaluations of Orbit's melody on the development PC. One run measured 8 ms median and 10 ms at the 95th percentile for the worker request. This excludes initial load and display refresh. A Web Audio analyser measured nonzero samples. Failed input retained the earlier SVG and active playback. Cancellation, recovery, revision rejection, prompts, SVG decoding, resized PNG rasterisation, five sketches and four console cartridge replays are covered by the browser and Node checks. A measured signal does not establish listening quality or live performance latency.

Remaining authoring limits include a single-page preview with zoom and full screen, playback-driven mark highlighting, numeric plate controls applied on change, and session snapshots. There is no general animation editor, separate projector window, photographic asset pipeline or fully interactive layer editor in this build.
