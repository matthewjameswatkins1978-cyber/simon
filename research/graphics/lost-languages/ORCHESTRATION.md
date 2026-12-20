# Proposed Visual Orchestration Architecture

**Contract:** SIMON-VISUAL-RESEARCH-001 · Workstream 4.

The question is whether musical compositional concepts give useful abstractions
for visual composition without turning graphics into audio-visualisation or
forcing misleading terminology onto images. The recommendation is a **thin
shared temporal/combinatorial substrate with independent projections** — not a
unified "music + images" mega-object.

## 1. What genuinely benefits from shared abstractions

| Concept | Shared with music? | Why | Where it lives in SIMON v0.1.0 |
|---|---|---|---|
| Exact timebase | **Yes** | Rational beat positions, onsets, windows and durations are identical problems in both domains; float seconds drift. | `std.time` (`rat`, `add`, `mul`, `cmp`, `in_window`, `to_ticks`), `pattern.onsets`, `query_window` |
| Independent voices / tracks | **Yes** | Counterpoint is independent timelines over one clock. | `std.pattern.track`, `stack`, `arrange`, `canon`; for visuals: lists of timed visual events / layers |
| Motif + transformations | **Yes** | Transposition/inversion/retrograde/scaling on notes have exact geometric parallels (translate, rotate, reflect, scale, time-scale). | `std.pattern.rotate/reverse/transpose/invert/scale_time`; `std.gfx.mat_*`, `std.scene.translate/rotate/scale`, `gfx.transform_scene` |
| Repetition with phase/ratio | **Yes** | Polyphony, canon, Euclidean rhythm, harmonic ratios, Lissajous/harmonic orbits share ratio/onset algebra. | `euclid`, `canon`, `std.math.osc_*`, `sin/cos`; Study 01/04/06 |
| Seed / constrained variation | **Yes** | Deterministic variation keeps both music and image reproducible and mutation-controllable. | `std.rand.hash/next/common`, `gfx.hash2/noise2`, `gfx.jitter_pts` |
| Envelope / track shape | **Mostly yes** | A keyframe track `{t,value}` and a musical envelope are the same data shape; interpolation policy may differ by domain (log pitch vs linear position). | `gfx.keyframe_value/track_sample/beat_keyframe_value`, `event_fold_value`, `pattern` segments |
| Shared generative state | **Selectively yes** | When one mathematical sequence (e.g. LFSR/Galois field, Euclidean onset pattern, harmonic ratio set) is projected independently into pitch/rhythm and geometry/colour, the coupling is structural and observable. This is stronger than "map audio amplitude to size". | Not yet a named primitive; Study 08 shows an 8-bit LFSR driving both a 255-state lattice and a note sequence |
| Palette ↔ scale | **Useful analogy, not forced** | Both are bounded, perceptually spaced samples of a continuum; but colour has 3D space (L,C,h) with gamut limits and simultaneous contrast, pitch is roughly 1D with octave equivalence. Use as design heuristic only. | `baby.graphics` `oklch_hex/mix_oklch/palette_harmony` vs `std.music` scales/EDO |
| Phrasing / articulation / dynamics | **Partly** | Temporal grouping and emphasis transfer; "articulation" in graphics fragments into line quality, opacity, hardness, motion easing; "dynamics" into scale/density/contrast. Keep domain-specific parameter names rather than renaming them to musical terms. | `gfx.line_weight_profile`, `beat_keyframe_value`, `ink_*`/`press_*` media controls |
| Motion as continuous pitch | **No (avoid)** | Mapping scalar pitch directly to a single visual variable collapses the image to a meter and is the audio-visualisation trap. | Use independent projections of a shared structure or deliberately chosen cross-domain mappings |

## 2. What should stay distinct

- **Rendering / media**: surface, pigment, ink, paper, light/phosphor, pixel
  sampling, SVG/PNG encoding — these have no musical analogue and should not be
  forced into one.
- **Colour theory**: perceptual space, gamut, contrast/legibility, optical
  mixing — use colour parameters directly, not wrapped as "pitches".
- **Spatial composition**: frame, stage, camera/projection, coordinate systems.
  "Voice" can be a useful metaphor for independent layers, but the concrete type
  should be a **timed visual layer/voice with geometry/colour/media ports**, not
  a note list.
- **Instrument/controller mapping**: physical knobs map to expressive parameters
  (order, density, divergence, persistence, hue) — controller semantics are not
  musical semantics even when both drive the same engine.

## 3. Proposed minimal architecture

Keep kernel outputs as **pure data**; keep the host responsible for time,
rasterisation, audio and devices. Reuse existing SIMON types wherever possible.

```
                         ┌──────────────────────────────┐
                         │   Shared time / combinator    │
                         │  std.time (exact rationals)   │
                         │  std.pattern (events, canon,  │
                         │  euclid, windows)             │
                         └──────────────┬───────────────┘
                                        │ timed events/onsets
          ┌─────────────────────────────┼─────────────────────────────┐
          │ music projection            │                             │ visual projection
          ▼                             │                             ▼
┌──────────────────────┐                │                 ┌───────────────────────────┐
│ std.music + baby.sound│               │                 │ visual_voice (proposed)    │
│ pitch/timbre/score    │               │                 │  layers of timed motif/    │
│ → audio host          │               │                 │  transform/colour events   │
└──────────────────────┘                │                 │  → SVG / raster host       │
                                        │                 └─────────────┬─────────────┘
                         ┌──────────────┴───────────────┐               │
                         │  Optional shared state source │◄──────────────┘
                         │  LFSR / Euclid / ratio set /  │
                         │  noise field / keyframe track │
                         └───────────────────────────────┘
```

### Visual voice record (proposed, never mandatory)

```text
visual_voice = {
  name: text,
  events: list<TimedVisualEvent>,     // exact rational onset/duration
  transform_track: Track | none,      // optional global/voice transform envelope
  palette: list<hex or OKLCH>,        // optional; palette cycling = list rotation
  seed: num                           // deterministic variation, if any
}
TimedVisualEvent =
  { onset: Rat, duration: Rat,
    motif: MotifRef | inline,
    transform: Mat2D | TransformTrack,
    style: Style | StyleTrack,
    tags: list<text> }                // e.g. voice/section/controller binding
```

All of these are ordinary records/lists/numbers; `Rat` is `{n,d}`, `Mat2D` is
the existing `{a,b,c,d,tx,ty}` shape. A **composition** can produce:
- music only (pattern/music score),
- imagery only (visual voice events),
- both from a shared state source (same LFSR/ratio/rhythm data projected
  separately),
- independent counterpoint (different projections, shared clock),
- physical/lighting instructions (same timed events with a spatial/lighting
  projection; Study 06 JSON is a small example).

**Important:** this record shape is a design proposal for future work, not an
implemented API. The immediate recommendation is to express it with existing
records and existing functions first.

## 4. Example: shared structure vs forced mapping

Study 08 (Galois counterpoint) demonstrates two **independent projections** of
one 8-bit LFSR state stream:
- visual projection: state bits → 2D lattice column colours/positions;
- musical projection: selected bits/state values → pitch degree and Euclidean
  onset gating.
The correlation is structural and inspectable; the image is not an oscilloscope
of the audio, and either projection could be performed alone.

Study 04 demonstrates **counterpoint** without a shared state generator:
geometry turns on a 3-cycle of the beat while colour turns on an independent
2-cycle; an Euclidean onset ruler provides the common metric frame. The two
voices are related (same clock, chosen periods) but not merged.

## 5. Performance semantics (host-owned)

- **Time:** exact rational beat position from `std.time`; host maps beats →
  wall-clock with a tempo map (see prior R4 lookahead scheduler research). Visual
  frames sample the same beat position as audio events; frame rate is a host
  presentation detail, not a kernel concept.
- **Determinism:** For a given beat position, seed and score, the pure visual
  state must be identical. Host frame scheduling and raster timing may vary;
  exported frames/SVG and event traces are the reproducible artifacts.
- **Live control:** controller inputs become bounded parameter changes
  (order/disorder amplitude, density, phase, palette offset, persistence decay,
  mutation seed) — see `INSTRUMENT.md`.
- **Voice independence:** each visual voice can be sampled or frozen
  independently; a host can mute/replace a voice without changing others (as
  with musical tracks).
