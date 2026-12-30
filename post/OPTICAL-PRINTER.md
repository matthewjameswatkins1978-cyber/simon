# POST · The Optical Instrument
**POST-OPTICAL-001 · 30 December 2026 · implementation candidate and design contract**

## Direction

POST is a visual instrument, not a DAW with a visualiser view, a film filter pack, or a collection of music-driven geometry screensavers. Its visual language should be as broad as experimental film, projection, printmaking, kinetic sculpture and optical illusion. Film is an artistic process; worn film is only one possible surface. Post can run clean, abstract, painterly, cinematic, tactile, violent in gesture, or almost motionless.

Matthew's new commission: expand the film laboratory, give the artist real spatial and temporal warping, and make some looks feel like a journey through the image. Do not make every look a tunnel; reserve immersive flight for material that rewards it. Treat light, texture, motion, and montage as instruments to be played. Sound is evidence, not the artwork.

## Repository grounding and preservation

Base: branch `post/ears-v01`, commit `b66c85dcfe8f98c980d35df0e6e7296148da365c`. It contains the complete audited Beta 28 integrated POST tree plus the Ears lab. This work extends that exact version, not the older Living Graphics branch. Do not force-reset an active Astra or Matthew checkout. The existing integrated and Ears branches remain untouched.

Retain the SIMON kernel and Baby Graphics/Maths/Connect, the existing tempo matcher and follow/clock authority, MIDI learn/routing, A/B decks, Living Ink, Pigment Field, film proxies, non-destructive Bucket and show assets, slots, private preview, queue/GO/CANCEL, Freeze, Blackout, recovery and Governor. No competing playback engine, no competing clock, no new dependency and no mandatory synthetic music. The visual-only pivot remains the target; the current older runtime still eagerly instantiates the groovebox/audio/synth graph. Remove those couplings in the separately gated visual-instrument migration, not by deleting the prior work.

**Tempo matcher is a keeper.** It supplies beat/phase and choice of quantisation for a scene when desired. Do not replace it with BPM from a new FFT, assume every piece is in 4/4, or treat BPM as the film motor. Ears is an evidence source for audio colour, attacks, balance, width, changing dynamics and texture. Tempo inference in Ears is an optional diagnostic. Program cues remain owned by the existing Connect scheduler, operator and explicit transport authority.

## Architecture

One cue-owned, data-only look, one render pipeline, one timing system. Preserve the current main render and preview. In the visual-only build, the high-level stack is:

1. **Material / source.** User-authorised stills and short movies; Baby Graphics art, generated ink, fields and procedural plates. Select a region/palette/mask. Decode bounded proxies before the take; use original file identity and immutable derived resources.
2. **Time laboratory.** Hold/step-print, forward/reverse, ping-pong, variable film motor, shutter sampling, layered past-frame exposures and slit/time displacement. The film motor expresses elapsed real/media time and an optional musical phase; it is not an independent clock. A slow pan/zoom should use damped state, not constant velocity.
3. **Spatial laboratory.** Transform cards below, before compositing. Preserve both stage-space and material-space masks. A scene may intentionally leave a calm boundary or travel outside it.
4. **Optical composite.** Bed, two decks, ghost/history and one optional mask/overlay. Film layer blending (Multiply/Screen/Overlay/Difference/etc.) is independent of the operator's A/B dissolve; a cue transition cannot accidentally change a layer's blend mode. Bound opacity/luminance when using high-contrast blends.
5. **Grade / contact print.** Extract 5–7 perceptual colours, keep shadow/midtone/subject/accent roles. Allow palette grafting across materials, lock palette to a selected material, selectively colour grade with masks and optional halation. A real perceptual LUT is a later GPU pass; do not confuse soft-light tint with LUT.
6. **Surface, not decoration.** Optional micro gate weave, sparse dust, grain, emulsion scratch, light leak and vignette. Every effect is independently bypassable; clean digital mode must still look excellent.
7. **Program protection.** Apply approved master output controls; Freeze and Blackout win. Program uses the admitted cue snapshot only; authoring never has its own stage output. Maintain shared render output across external projection, recording and operator monitor.

Use the existing visual resource cache, film.mjs slice identity, show.mjs validation, registry IDs and patch/Score. Prepare descriptors and expensive computations outside the hot frame path. Under pressure drop authoring/thumbnail refresh first, refuse new expensive cues, and only use a performer-approved fallback. Sample-time, media position, shared beat, render deadlines and actual presentation latency are separate quantities.

## Warp library — serious visual vocabulary

Initial families are represented by independently selectable modes in the candidate. Expand as bounded parameterised operations, not a growing pile of bespoke presets.

| Family | Optical operation | Musical and manual control |
|---|---|---|
| Lens / anamorphic | Barrel/pincushion, cylindrical stretch, shear, skew, focus and perspective, chromatic edge displacement | Slow dynamics for curvature; pressure/velocity for depth; operator picks focal centre |
| Flexible film | Waves, buckled paper, ribbon and elastic grid deformation, turbulent field displacement | Envelope changes tension; transients inject a displacement impulse, dissipate through spring/damping |
| Material displacement | Luma/edge map, directional gradient, block contours, masks, multi-scale texture field | The image itself determines where movement occurs; quiet regions hold against bright/busy material |
| Fold / fragment | Mirror seam, repeated cutouts, angular fold, cellular partition, torn-paper offset, recursive print | MIDI-held notes or manual accent select sections; use a global contrast cap |
| Slit/time | Scan bands take frames from different source positions; history echo/step print | Stereo balance biases direction; onset may re-anchor the motor; phrase holds are allowed |
| Optical flow | Estimate motion in short clip during preparation and advect local regions along it; confidence mask, no flow across cuts | Slow sustained harmonic material pushes the existing motion; manual reverse, hold or offset |
| Flight | Fly through layered revisions of the active material; recursive ink planes, cutaway fields, layered collage and optical corridors | Route camera pace, heading, roll, depth and bend to separate sources; fixed/manual camera possible |
| Program-space warp | Apply a bounded spatial transformation to the composited picture after deck mixing | Explicit scene setting, no surprise manipulation of another deck or cue |

Warp orders matter. For example, slit-scan then a curved lens differs from lens then slit-scan. Start with one spatial warp per look and one temporal treatment; add a second slot only where an artistic test shows real value. Preserve focus of subject and material edges. Do not permanently modify the user's asset.

### Optical Flight

A proper immersive family, not a neon visualizer preset. A clip, photograph, evolving Living Ink plate or pigment field becomes the material of a navigable optical space. Use a continuous virtual pose along a seeded path (position, forward velocity, yaw/pitch/roll, acceleration and safe bounds); place recurring planes, sheets, ribbons, procedural patterned surfaces and portals in coherent depth. Preserve visual parallax, an identifiable centre of travel, depth and a sense of approach. The flight can be slow and vast or an elaborate roller-coaster-like journey.

Modes to develop:
- **Print tunnel:** repeating actual paper/ink surfaces recede into depth; approach a new image on a phrase or GO.
- **Ribbon canyon:** flow along folded curved patterns, with the material as the wall rather than a pasted overlay.
- **Liquid passage:** travel through irregular shifting texture fields; camera is independent of material advection.
- **Optical architecture:** perspective through geometry/light, repeating lines/planes and irregular vanishing points based on Baby Graphics recipes.
- **Flight path:** record and edit a camera gesture in Score; play it against a track, or improvise with controller and foot controls.

Separate **travel speed**, **path curvature/roll**, **depth/spacing**, **material motion**, and **reactivity**. Do not link every camera axis to a single loudness value. Provide fixed horizon, centre crop, reduced motion, gentle acceleration, settle/stop, and explicit manual freeze. Keep rapid brightness alternation and high-contrast flicker disabled by default; no full-field strobes or positive/negative toggles in the initial renderer. Audience safety remains an operating constraint, especially with large projectors and rapid motion. Operator can instantaneously Blackout.

## Audio mapping — music is not an EDM drum loop

Use the existing tempo matcher and Ears once integrated. One input adapter per selected microphone/line, authorised track or external source. A single stereo mix is evidence of sound characteristics, not guaranteed instrument/stem identity. Ingest without monitoring microphone through audible output. Route native MIDI velocity/notes/expression separately; silence/manual remain playable.

- Fast envelope -> density or gentle exposure, local exciter. Slower energy -> global breath/trajectory.
- Onset -> one mark, slice, cut permission, spatial impulse; retrigger guard, rate ceiling and decay, not every transient triggering a whole-screen flash.
- Centroid, flatness -> warmth/texture selectively and with attack/release smoothing.
- Stereo balance/width -> directional warp, ghost split or spatial bias, not automatic camera roll.
- Sustained harmonic context/novelty -> slow palette/montage eligibility only when confidence and source evidence warrant it. Chroma is not dissonance; do not label a chord or tension without validation. Use MIDI explicit note data and curated phrase markers where possible.
- Existing tempo matcher -> pulse/beat timing where opted in; accept manual tap/hold/GO and known recorded-track markers. Silent/stale audio safely releases response through a time constant. Accept variable meter, free timing, non-quantised scores, and long quiet stretches.

For each mapping use units, input and target identity, depth, signed range, curve, attack/release, confidence/freshness, safe neutral values and precedence. Store the seed, recipe/asset/version, selected calibration, time basis and input trace or track sidecar. Seed alone cannot reproduce a live performance in the absence of input trace, exact cue/gesture timing and initial state. For recorded music, analyse once in preparation and cache a versioned sidecar; no external protected media fetch.

## Desk

One workspace, not a second visualizer mode. Retain a clearly separated Program and Private Preview, cue stack, Bucket and private edit/arm/Take. Full-bleed clean stage output and secondary monitor always show the same committed Program. Auto-hiding operator panels never alter live state. Mouse/keyboard-native controls first, not ornamental imitation hardware. Use direct manipulation of a centre/plane/warp handles with meaningful axes; keyboard navigation and Tab focus, native sliders and editable values; route the same parameters to external MIDI controls. Store/recall complete looks; palette lock and seed lock are actual state and visible, not unrelated window switches. Resolve keyboard collisions with existing safety keys, studio shortcuts and browser accessibility before assigning digits/Space/L.

The compact optical panel in the Film tab is the provisional first slice, not the final design. It is a treatment of the whole cue and has native select/range controls: look, warp method, Wear, Warp depth, Exposure, Palette wash, Music response. An Untreated option is the legacy path. A subsequent dedicated *Optics* workspace should make Time/Shutter, camera pose/path and palette source editable directly in a preview, alongside existing A/B and cue operations. Keep only controls that have genuine visual consequences.

## First implementation on this branch

- `optical.mjs`: strict versioned data-only look; original bounded Canvas2D renderer, five spatial families (lens bands, flexible ribbon, mirrored fold, static-material edge-driven strips, layered flight); seeded sparse surface wear, restrained optical overlap and simple palette tint. Existing 640x360 proxy surface and single render path, no new decoder or runtime dependency.
- `materials.mjs`: perceptual OKLab quantile palette and edge row/column descriptors from a single 64x36 sample at admission, not frame-rate image analysis. The first-frame fingerprint is only the beginning; per-clip sampled time-series, proper masks/halation and palette source selection still to build.
- `jam.mjs`: optional look-owned processing of the actual A/B composition (including generated visual sources), shared by Program, preview and outgoing dissolve. Cue cloning, preview equivalence and show-state restore carry the optical configuration. Current stage defaults to Untreated for existing shows. New edits are private until normal Take/GO. Freeze/Blackout remain in existing outer compose branch. Parameter changes are host validated through the ordinary command port. Preview/Program use current shared runtime time; the legacy transport is still audio-driven, so independently animated silent stage and fully deterministic replay require the pivot.
- The current adapter uses legacy band levels and onset pulse as a coarse provisional response; `earsOptical` is a tested adapter contract, **not wired to live PCM**. Keep tempo.mjs unchanged. The small initial renderer deliberately does not claim real 3D perspective, true frame-history/slit time displacement, calibrated attack/release, real LUT/halation, or dynamic flight paths. It is an inexpensive reference for the desired effects, not the final GPU renderer.
- Desktop resource manifest adds the module; offline bundler resolves the existing local ES-module pattern. No Windows package or browser release built here.

## Acceptance gates

**0. First branch qualification:** Run existing pure and browser tests on the true base and new branch. Verify legacy show manifests load unchanged; show optical fields round-trip and invalid fields are refused. Run new test module. Rehearse private preset/warp selection, queue and modify private look afterwards, ensure queued copy remains unchanged. Verify Program, Freeze, Blackout, external monitor, operator reload and Save/Load. Test render failure and resource manifest/offline package. Inspect actual output for all presets at intended resolution and preview scales. Do not release until browser/Windows checks pass.

**1. Visual-only runtime:** Retain the previous pivot contract. Extract/park internal sound production; clock can advance with no audio engine. Inputs selectable, independent; connect Ears with measured source timestamps, calibration, smoothing and stale release. Prove existing Tempo and Cue behavior, not a second scheduler. Wire shared parameter IDs and mappings to the visual-only desk. Test manual/no audio, authorised live recording, MIDI and external playback.

**2. Materials and time:** Prepare 5–7-colour palette, local luminance/edge mask and sampled clip fingerprints; retain originals and derive media proxies. Extend to 2–15s only with actual memory budget. Existing proxy is 640x360x4 bytes: 96 frames ~84 MiB before decoder/GPU/extra surfaces; 360 frames ~316 MiB per clip. Do not unconditionally expand frame arrays. Use bounded cache/ring/low-resolution temporal buffers, predecoding when warranted, and correctly model reverse and seeking. True time displacement is frame-index/history dependent. Add deterministic film motor, inertia and attack/release, gating/scheduling from existing markers, layer compositing and palette locking.

**3. GPU spatial/optical renderer:** Profile Canvas2D independently. Use GPU where measured need warrants it, prefer WebGL2 before mandatory WebGPU. Build bounded mesh/shader operators, real linear-light compositing, perceptual LUT, luminance-targeted halation, texture-driven warps, temporal sampling and flight with coherent depth. Prepare all programs and surfaces privately; limit pass count, texture allocations and readbacks. No arbitrary shader/script import. Context loss holds safe frame then rebuilds; preserve immediate Blackout.

**4. Performance studies:** original/user-authorised assets, not copies of named artworks. Use:
- solo acoustic guitar/voice: slow exposure, attack marks, no needless fake beat;
- jazz / swing / odd meter: independent pulse matcher, phrase-held montage and flexing film;
- classical dynamics: large-scale visual structure, colour drift, silence and sustained bow/voice;
- rock/funk: onset density, rhythmic warp, varied band textures;
- electronic: permit intentional precise beats but not the default;
- no audio: hand-played Flight paths, liquid textures and silent gallery operation.
Use legal local recordings where available, synthetic original diagnostic signals for known feature truth, no unprovided protected work. Evaluate visual quality muted as well as with music, not only responsiveness. Test different image contents: portraits, irregular drawings, black-white high contrast, photography, short film and artificial fields.

**5. Pi and show resilience:** Desktop first, then actual Pi/WPE hardware qualification. Measure render deadlines, memory/GPU/cache, capture/source age and latency, two displays, thermal load, uninterrupted 30-minute mixed-input shows. Start 720p/30fps simple scenes, 1080p/60 as demonstrated; never equate proxy duration or average fps with venue readiness.

## Local evidence

Node v24.24.0: `node --test post/optical.test.mjs` passed five tests, including strict look validation/serialization, Ears contract mapping, perceptual descriptor edge behavior, deterministic bounded plan and all modes' bounded mock canvas calls with state restoration. `node post/film.test.mjs` passed unchanged existing slice/gating assertions. `node --check` passed for modified JS modules. Mock canvas calls do not prove visual quality or correct browser compositing. Chromium launcher references a missing binary in the execution environment; full browser and Windows package checks were not performed. No claim of physical device, Pi, media decoder, venue, or full regression qualification. Keep this a draft branch pending acceptance.
