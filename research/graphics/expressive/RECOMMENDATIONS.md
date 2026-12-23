# RECOMMENDATIONS — SIMON, Post-Terminal, portable audiovisual instruments

Recommendations are separated into (A) small justified SIMON extensions worth
considering, (B) Post-Terminal / presentation use, (C) portable audiovisual
instrument contracts, and (D) rejected/deferred ideas. Nothing here is a
commitment or a production change; this lane only delivers research work.

## A. SIMON and Baby frameworks

### Immediate, low-risk (composition and docs first)

1. **Make the expressive examples discoverable.** Add a small gallery under
   Baby Graphics/Sound examples showing the three studies' mechanisms using
   existing recipes (`ink_hatch`, `press_riso`, `ink_spatter`,
   `misregister_offsets`, `line_weight_profile`, `beat_keyframe_value`,
   `analyse_scene`) — most of the visual vocabulary already exists.
2. **Adopt `simon.expressive.control-bundle.v1` as a shared data contract, not a
   kernel type.** It is plain JSON: tempo `{n,d}`, optional rational events and
   `baby.maths.control-signal.v1` leaves. Consumers resample independently.
   Keep flattened (local) and grouped (maths) shapes resolved through one reader
   (`channelSignal`) and validate every leaf (already implemented in this lane's
   research validator; port with tests if adopted).
3. **Keep the state/retention separation.** Memory consumers need both the
   contractive state (`x/y`, for persistent weight/shape) and the retention
   scalar (`rho^(time since last drive)`, for erosion/thresholds). Do not
   collapse them into one envelope: the resettable envelope produces sawtooth
   jumps inappropriate for slow visual weight (measured: 0.88 one-beat delta in
   the first version).

### Small justified library extensions (propose, do not assume approved)

| Candidate | Shape | Bounds / refusals | Why justified |
|---|---|---|---|
| `gfx.brush_ribbon` (or host helper) | points, widths, pressure, seed, bristles, dryColor, dryThreshold → `graphic_scene` layer | points ≥ 2, widths match, element cap 900, positive seed | Vector brush/dry-brush texture used across Study 1/3; composing raw polygons is verbose. |
| `gfx.plate_erosion` / richer `press_riso` | plates + drift/memory/retention parameters → eroded scene | reuse existing plate limits; no raster buffer | Turns `press_riso` into a time/erosion-aware print process without new media payload. |
| `control.bundle_sample` host/pure helper | bundle + rational beat + channel → `{x,envelope}` | validates schema + leaves, exact rational seconds | Repeated across Maths/Graphics/Sound/Connect; tiny and deterministic. |
| `gfx.expressive` recipes | a few composed recipes (gesture mark, progressive proof, counterpoint frame) | fixed element caps, seeds required | Reusable recipes rather than new primitives. |

**Do not add:** new kernel syntax/keywords for curves, a unified audio-visual
scene node, arbitrary raster buffers as kernel values, or a mandatory event-to-
visual mapping.

### Sound

- Keep the independent sparse score projection (tempo + optional events); it
  already produces a musical result from the same bundle without tying every
  visual change to a note.
- If a production `sound_from_bundle` helper is added, cap polyphony/events/
  duration exactly as `lib/sound.js` does (16 / 2048 / 30 s) and keep
  deterministic per-event noise seeding.

## B. Post-Terminal / presentation

- **Treat layered SVG/JSON/WAV as the primary durable artifacts**; PNG/MP4 are
  derived views. Keep named layers (`paper`, plates, wear, tear, type, etc.) so
  a curator/designer can edit and regenerate.
- **Precompute frames for slow or offline pieces** (counterpoint 20 frames /
  shared 8 frames) and let a host play them at any rate; exact rational
  sample maps mean a faster host can interpolate by requesting more frames
  without changing composition.
- **Preserve the visual-correction log** in the receipt; the first counterpoint
  passed tests but looked like a UI gradient/comb, and only rendering revealed
  it. Dogfood contact sheets and full-size images before acceptance.
- **Offer a "score mode" and "gallery mode"**: score mode keeps the small
  beat/caption annotation for study; gallery mode omits annotation for
  exhibition.
- **Do not claim performance from Node timings.** Post-Terminal should set
  explicit frame budgets and graceful degradation (precomputed frames → SVG
  stills) rather than assuming real-time GPU/Canvas performance.

## C. Future portable audiovisual instruments

1. **Two clocks, honestly separated:** exact rational musical transport beat
   and an independent monotonic seconds clock for non-beat processes (drift,
   phase, physical control). Pure functions take `(bundle, beat)` or
   `(bundle, tSec)`; the host owns the wall clock and frame sampling.
2. **One expressive control bundle, independent projections:** gesture / memory
   / drift / phase channels plus optional rational events. Graphics maps to
   weight/erosion/registration; sound maps to sparse articulation; lighting/DMX
   (Connect adapter) maps to intensity/position/colour — none is forced to match
   the other's event timing.
3. **Host-owned, bounded state only where genuinely needed:** a persistent
   raster buffer is a host capability for feedback/accumulation, not a kernel
   value; this lane demonstrates that substantial expressive print/animation
   work needs no raster buffer at all.
4. **Graceful degradation ladder:** live pure frame evaluation → precomputed
   frames → stills/score JSON; never silently switch providers or stall the show.
5. **Deterministic replay as an instrument feature:** fixed seeds, exact
   rational time, byte-identical generated outputs; record hashes in the receipt
   so rehearsal/performance evidence can be compared.
6. **Physical control mapping:** pressure/velocity → gesture channel; fader/knob
   → memory decay/threshold or drift bound; pad/trigger → impulse or interruption;
   phase reset → explicit unison gesture. Keep mapping host-side and inspectable.

## D. Rejected / deferred ideas

- **Rejected:** a single mandatory visual-music object or per-beat flash
  trigger; raster feedback as a dependency for all studies; per-artist effect
  libraries; new kernel syntax; an npm dependency; copying historical artworks.
- **Deferred:** true raster accumulation/feedback for Study 3 (could be a host
  option, not required); real-time WebGL/Canvas viewer with live sliders;
  lighting/DMX/Spout/Syphon adapters (Connect/host responsibility); physical
  plotter/robot output; production builtin registration and licensing decisions
  (Matthew/Lucy).
