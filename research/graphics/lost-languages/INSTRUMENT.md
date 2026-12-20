# Portable SIMON Instrument — Performance Implications

**Contract:** SIMON-VISUAL-RESEARCH-001 · Workstream 6.
**Scope:** exploratory reasoning only; **no hardware design, procurement, or
performance claims**. No timing measurements were taken on Raspberry Pi,
display, audio interface or projector. Host Node timings elsewhere in this
collection are not portable performance evidence.

Likely exploratory target: Raspberry Pi-class computer, display/projector, MIDI
or custom physical controller, audio output. SIMON's kernel stays pure and
bounded; a **host performance shell** owns clock, devices, buffering and
rendering.

## 1. What is performable rather than merely configurable?

A parameter is performable when (a) it has a continuous or discrete live
control that changes the result *now*, (b) its effect is legible from the
audience's perspective, (c) changes can be reversed/reset without restarting,
and (d) modest controller resolution is enough. Historical lessons support
this: Bonačić's dynamic objects exposed start/stop/speed/pattern-read controls
(speed adjustable 0.1–5 s; binary pattern selection on the back panel)
[DOC]; Quantel Paintbox was explicitly a direct-manipulation instrument
(pressure-sensitive stylus, immediate mark) [DOC]; Whitney's harmonic ratios
are inherently tunable discrete/continuous relationships [DOC].

| Parameter | Why expressive live | Mechanism | Existing SIMON surface |
|---|---|---|---|
| **Order / disorder** | Moving a single "disorder" control from exact lattice to bounded jitter transforms the character continuously while preserving identity. | bounded hash jitter with amplitude `a∈[0,amax]`, optional spatial gradient | `std.rand.hash`, `gfx.hash2/jitter_pts`, scene transforms |
| **Density** | Number of active elements/voices/strokes changes energy and texture; can be rhythmic or continuous. | count/cap parameter, probability gates, onset density | `range/repeat`, `euclid`, `map/filter`, recipe controls |
| **Geometry / ratio** | Ratio sets (harmonic, Lissajous, polygon symmetry) reconfigure the whole image qualitatively when snapped, and glissando when continuous. | integer ratio selection + phase; symmetry group choice; transform tracks | `sin/cos`, `math.osc_*`, `std.gfx` matrices, `gfx.geometry_wallpaper` |
| **Mutation** | Advancing/changing seed or rule produces a new individual inside the same family; good for "variations" and live development. | deterministic seed increment / rule swap / LFSR taps change | `std.rand.*`, `gfx.*`, `seq.rewrite` candidate, LFSR candidate |
| **Persistence / memory** | Decay/trail length controls how much past remains visible — a distinctly time-based performance dimension (especially with feedback). | raster feedback decay/rotation/scale; vector trail history length | host persistent buffer candidate (raster); pure trail list (vector) |
| **Colour / palette** | Hue rotation, palette offset, palette selection change mood instantaneously; palette cycling is cheap. | OKLCH palette rotation/list shift; global hue/contrast control | `oklch_hex`, `mix_oklch`, `palette_harmony`, `rotate/cycle` |
| **Temporal relationships** | Phase offsets, polyrhythm, canon delay and tempo changes are immediately audible/visible and shared across music+image. | exact rational time, canon/euclid/rotate/stack, tempo map | `std.time`, `std.pattern`, `gfx.beat_keyframe_value` |
| **Coupling** | Choosing whether music and image share a state (LFSR/ratio/rhythm) or run independently is itself performable. | switch/invert shared projection, crossfade independent voices | data-level routing (visual voice + pattern tracks) |
| **Gate / articulation** | Muting/hitting/triggering visual events on beats creates phrasing and punch. | onset masks, Euclidean gates, event fold | `euclid`, `event_fold_value`, `pattern.onsets` |
| **Reset / phase-align** | Re-synchronising all rotors/voices to a phase (unison) is a strong dramatic gesture. | phase reset, canonical alignment at common period | pure function of t and phase |

Parameters that are **poorly suited** to live physical control: raw per-pixel
addresses, large seed tables, full scene graph edits, deep rewrite iterations —
these are compositional/preparation-time decisions, not performance gestures.

## 2. Mapping physical controls (conceptual only)

- **Continuous knobs/sliders/faders** → order amplitude, phase, decay,
  density, hue/lightness, master intensity, crossfade between voices.
- **Rotary encoders / discrete steps** → ratio/symmetry selection, rule/tap
  selection, palette selection, mode/state reset.
- **Pads/buttons/triggers** → gates/onsets, phase reset, freeze/release
  persistence, seed step (next variation).
- **Pressure/velocity** → stroke weight/density/opacity or feedback gain (the
  Paintbox lesson: pressure is expressive when it affects a material-like
  parameter).
- **MIDI clock / transport** → shared rational beat position; audio and visual
  voices sample the same clock.

Controller mapping should remain a **host configuration**, not baked into kernel
programs; default mappings should be inspectable and easily switched (workshop
preference).

## 3. Deterministic timing and graceful degradation

**Deterministic timing**
- Use exact rational beat positions (`std.time`) as the schedule source; map to
  wall clock in the host. Avoid accumulating float frame time for structural
  events; compute visual state as a pure function of beat/time where possible.
- Separate "structural time" (beat/event onsets, ratio phases) from "frame
  sampling time" (presentation). Two displays at different frame rates should
  show the same image at the same beat position.
- For raster feedback (a stateful recurrence), fix step order and precision and
  record the frame step with the output; deterministic on fixed host/GPU path
  but not guaranteed bit-identical across GPUs/drivers.

**Resource limitations (analysis, not measured)**
- Pure vector/SVG generation (Studies 01–04, 06–08) is O(elements); element
  counts should be capped (e.g. ≤500 scene elements, bounded segments) using
  existing SIMON limits; SVG/raster export can be offline or precomputed.
- Raster feedback (Study 05) is O(W×H) per frame with bilinear sampling; a low
  internal resolution (e.g. 160×120–320×240) upscaled to display is the modest
  hardware route. No claim is made that a specific Pi model achieves a specific
  frame rate; that requires measurement.
- Reaction–diffusion / DLA / large particle fields are heavier; keep them
  offline/precomputed or capped, never unbounded in the kernel.

**Graceful degradation ladder**
1. Live vector/scene path (cheapest, highest timing determinism) — SVG/canvas
   from pure events.
2. Reduced raster/feedback preview (lower resolution, fewer steps, capped decay
   memory) with explicit visual acceptance of coarser output.
3. Precomputed frame sequence / SVG contact sheets when live compute is
   insufficient; performance controls switch between precomputed variations
   rather than simulating in real time.
4. Static score/instruction output (Study 06 JSON) can still drive lighting or
   physical movement if rendering fails.

**What must never happen:** silently switching to a metered/paid inference or
external service; unbounded loops stalling the show; losing the exact score
state when the renderer slows down.

## 4. Expressive priority for a future instrument

From the historical cases and our studies, the highest-value performable
parameters are (ranked):

1. **Order ↔ disorder** (Molnár/Sýkora/Nees; immediately legible)
2. **Phase / ratio / counterpoint** (Whitney/Lissajous/Bonačić; shared with
   music, cheap to compute)
3. **Persistence / decay** (video feedback/phosphor; unique time-based
   expressivity, needs host buffer)
4. **Palette / hue cycling** (Paintbox/indexed colour; cheap, strong mood)
5. **Mutation / seed** (generative variation; good for development sections)
6. **Density / gating** (Euclidean rhythm/onset; ties visual phrasing to music)

A portable instrument should first nail (1), (2), (4), (6) with pure vector
scenes, and only then invest in host raster feedback (3). That ordering maximises
expressive range per unit of implementation risk.
