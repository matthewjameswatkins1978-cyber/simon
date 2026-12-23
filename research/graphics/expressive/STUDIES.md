# STUDIES — The Living Canvas

Three original, working compositions built on the expressive mechanism library
in `lib/expressive.js` and `lib/studies.js`. All are layered, editable,
reproducible and visually inspected from actual rendered PNGs. Historical
directions were studied for underlying principles only; no existing artwork is
reproduced.

---

## 1. THE GESTURE

**Artistic direction:** abstract expressionism and ink/brushwork restraint —
gesture, weight, restrained negative space, decisive marks (Franz Kline's
black/white scale and sumi-e economy studied as principles: a few irreversible
marks, large deliberate emptiness, material weight). Original composition.

**Mechanism:** impulse-driven underdamped gesture for the two primary marks;
contractive fading memory for the pale residue (`memory-ghost`); correlated
value-noise for hand wobble and line weight; paper fibre/speckle grain.

**Mathematical model:** between impulses `x'' + 2γx' + ω0²x = 0` with
underdamped `ωd = sqrt(ω0² − γ²)`. Step update is the exact 2×2 transition
matrix. A velocity impulse (`dv`) launches a mark; a negative impulse creates
hesitation/overshoot; interruption resets both state components. Pressure and
width read the decay envelope and displacement magnitude; the memory ghost is
`m_i = ρ m_{i-1} + u_i` with `ρ = 0.965`.

**Composition:**

- Canvas 1600×1100, warm paper `#f1ece1`.
- **Primary mark:** a long, slightly rising sweep from the lower left toward the
  right-centre, heavy at the start, with a hesitation impulse at ~56% and a dry
  release. Max half-width 78 px; 150 samples; 26 bristle strands; paper-coloured
  dry streaks strongest where pressure falls.
- **Counter mark:** a near-vertical mark (max 56 px) crossing the primary,
  deliberately **interrupted** at 78% — the stroke is cut where the hand
  withdraws; nothing survives past the cut.
- **Memory ghost:** an offset, broken, low-opacity legacy of the primary sweep
  that fades with `ρ`; it stays legible as residue without competing.
- **Rust accent:** a small dry dab and a few controlled spatter specks in the
  upper-right negative space; a single ochre seal dot. Restraint: no further
  marks.
- **Layers:** `paper`, `memory-ghost`, `gesture-primary`, `gesture-counter`,
  `accent-rust`, `grain`.

**Parameters and failure conditions:** `ω0 > 0`, `0 ≤ γ < ω0` (overdamped
refuses `RANGE`), `dt > 0`, `steps ∈ [1,4095]`, event steps strictly increasing,
`|dv| ≤ 32`, interruption cannot carry `dv`; `ρ ∈ [0,1)`; seeds non-negative
safe integers. Output is peak-normalised into `[−1,1]` with the factor recorded
in the method line (never silent clamping).

**Visual inspection and corrections (first render → revised):**

- First render: ghost read as a solid pale-grey wedge; detached ink blob survived
  after the counter interruption; main strokes were mostly flat fills.
- Corrections: interruption sets widths to zero; ghost pressure/width lowered and
  gaps increased; added paper-coloured dry-brush streaks parameterised by local
  pressure; resolved composition so the rust accent sits alone in negative space.
- Inspected result: restrained asymmetric cluster in the left/lower-centre with
  generous right/top emptiness; dense black weight, dry internal striations,
  broken ghost residue and a single warm accent. 1,437 elements.

**Artifacts:** `artifacts/the-gesture.svg` (241,786 B), `artifacts/the-gesture.png`,
`artifacts/the-gesture.json`.
**Reproduce:** `node research/graphics/expressive/generate.mjs`, then render
with the documented Edge command in `EXPERIMENTS.md`.

---

## 2. THE IMPERFECT MACHINE

**Artistic direction:** constructivism / experimental print design / direct
animation — mechanical repetition acquiring individuality through drift,
misregistration, ink starvation, erosion and interruption (Moholy-Nagy
geometric tension, Norman McLaren material imperfection and progressive print
proofing studied as principles). Original four-plate glyph and proof sheet.

**Mechanism:** bounded correlated AR(1) drift (`φ = 0.9`, `σ = 0.052`,
`bound = 0.5`) sampled across 32 impressions; contractive memory (`ρ = 0.88`
with sparse ink loads) controlling ink retention; seeded misregistration per
plate (`gfx.misregister_offsets` analogue, spread growing `0.15 → 10.65 px`);
deterministic per-cell variation; localized torn-paper interruption.

**Composition:**

- Canvas 1600×1100, paper `#eee7d6`; 8×4 grid of 32 impressions with generous
  outer margin; registration crosses, crop corners, plate swatches, small
  constructivist title/colophon typography.
- **Motif:** a machine glyph built from separable parts of four plates:
  **key** (dark `#1b1917`: frame dashes, column bar, diagonal brace, segmented
  circle), **vermilion** (`#b5412b`: horizon-strip disc + bar), **blue**
  (`#234a66`: segmented horizontal band + teeth), **ochre** (`#c49a2c`: split
  triangle + corner tick).
- **Progression:** cells 0→31 increase drift, misregistration spread, plate
  rotation/scale variation and erosion. Ink starvation skips segments/dashes and
  adds paper-coloured bite marks on filled shapes. Individuality emerges
  gradually: early cells are nearly exact, late cells differ in every plate.
- **Interruption:** cells 14 and 22 (column 6, rows 1–2) are displaced and
  crossed by a jagged paper-coloured tear with a thin shadow edge; displaced ink
  remains visible at the edges. The interruption is deliberately local, not a
  global reset.
- **Layers:** `paper`, `key-plate`, `vermilion-plate`, `blue-plate`,
  `ochre-plate`, `ink-wear`, `interruption-tear`, `marks-and-type`, `grain`.

**Parameters and failure conditions:** same drift/memory/misregistration bounds
as `MECHANISMS.md`; grid/progression fixed to 32 impressions; plate offsets ≤
spread px and rotation ≤ spread/100 deg; element cap 2,600 enforced by `artSvg`.
Zero spread is identity; `φ ≥ 1`, negative `σ`, non-positive bound, bad seeds
refuse `RANGE`/`BAD_SEED`.

**Direct-animation preview (`buildImperfectMachineFrame`, 12 frames @ 2 fps → 6 s):**

- Six glyphs in a 3×2 field on a larger ground; frames 0–7 accumulate drift,
  misregistration, rotation and wear; frames 8–9 fire the **interruption** (right
  column displaced behind a pale jagged tear, header reads `INTERRUPTION`);
  frames 10–11 continue eroded. No recovery/reset is faked.

**Visual inspection and corrections:**

- First render exposed a real software bug: stray full-height black bars from a
  key-column polygon whose intermediate vertices used local instead of global
  `y`; fixed, and the glyph enlarged 112 → 124 px.
- First tear design blanked an entire column across all four rows (too total,
  looked like a missing column rather than an interruption); localized to two
  cells and narrowed to a jagged band with displaced fragments visible.
- Inspected result: the proof reads left-to-right/top-to-bottom as a clean machine
  slowly acquiring individuality; colour plates visibly separate; the tear reads
  as a physical interruption; typography is restrained and legible. 2,434
  elements (key plate 1,329; vermilion 349; blue 152; ochre 66; wear 142).

**Artifacts:** `artifacts/the-imperfect-machine.svg` (288,497 B), `.png`, `.json`,
`frames/imperfect-machine/frame-00..11.svg` + `.png`,
`artifacts/the-imperfect-machine-preview.mp4` (6.0 s, 2 fps, 1200×900),
`artifacts/the-imperfect-machine-contact-sheet.png`.

---

## 3. COUNTERPOINT FOR THE EYE

**Artistic direction:** a time-based visual voice with its own rhythm that
anticipates/contradicts/suspends/complements musical structure without flashing
on the beat (Riley optical instability and experimental graphic scores studied
as principles, not imitated). Visual weight is treated like harmonic tension:
slow, cumulative, restrained.

**Bundle:** local conforming `simon.expressive.control-bundle.v1` (20 s, 60 Hz,
96 BPM, 32 beats) for the standalone study; grouped shared maths bundle for the
Third Instrument (8 s, 84 BPM, 8 beats). Both are read through the same
`sampleChannelAtBeat` path; local fixture channels are flattened, shared fixture
channels are grouped (`gesture.x/.velocity`, `memory.x/.y/.retention`,
`phase.x/.y`, leaf `drift`) — both resolve explicitly.

**Mechanism mapping (independent projections, not identical events):**

| Channel | Visual interpretation |
|---|---|
| `gesture.x / envelope` | Sparse decisive dry-brush mark weight/opacity; absent in stillness; never triggered per beat. |
| `memory.x / envelope` | Slow contractive state drives the thickness/opacity of a horizontal dry-brush ink weight; retention separately informs ghost/erosion. |
| `drift.x` | Misregistration offset of the teal ghost field (up to ~18 px); slow correlated wander, not rhythmic motion. |
| `phase.x` | Seconds-based independent field modulation; not derived from beats. |
| exact rational cycles | Two marker systems cycle **5 and 7 times** across the total duration (5:7), computed with exact integer rational arithmetic (`cyclePhaseExact`). |
| musical events (optional) | Sound uses sparse rational score events; visuals do **not** fire on them. |

**Composition (1600×1000, warm black ground `#12110f`):**

- Organic field of 30 vertical ivory strokes: slight lean/curve, varying height
  and weight from independent phase + memory + noise; faint companion bristles.
- Teal drift-ghost field behind it, displaced by correlated drift.
- A horizontal dry-brush luminous ink weight near the centre, two overlapping
  smears whose height/opacity follows slow contractive memory (resolution →
  gradual change of visual weight, not a colour explosion).
- Two independent markers: rust disc on the 5-cycle and ochre disc on the 7-cycle
  (different vertical lanes), with faint concentric awareness rings and a short
  orbit trace; they meet/cross rarely and never reset per beat.
- Sparse ivory gesture mark driven by gesture envelope; absent in stillness.
- Restrained score annotation: title and `BEAT / CYCLES 5:7 / DRIFT / MEMORY`.
- **Layers:** `ground`, `drift-ghost`, `ink-field`, `memory-weight`,
  `counterpoint-markers`, `gesture-marks`, `grain`.

**Rhythm proof (tests):** at quarter duration (8 of 32 beats) the exact cycle
phases are `1/4` and `3/4` (5:7) rather than beat-periodic; memory weight has no
single-beat snap (max beat delta < 0.5 on the local fixture) and only sparse
beats carry > 0.12 change; gesture marks appear only where the envelope is
active. Frames sample exact rational beats; identical frames at any frame count.

**Musical result (local fixture, 20 s WAV, mono 44.1 kHz):** sparse FM plucked
notes, a warm two-note pad entering/answering, and a `resolution` at beat 24
that adds a slow pad + bell pair while the image weight has already begun its
slow response. A beat-restless passage of nine quiet off-beat soft plucks
(`pluck_soft`) between beats 10 and 16 overlaps a visually still field. Peak
0.493, RMS 0.0708, 0 clipped samples, 33 score events, 16-voice polyphony cap.

**Visual inspection and corrections:**

- First render: the memory weight looked like a grey UI rectangle with rules,
  the field was a stark comb of straight vertical lines, and the gesture mark
  zig-zagged like an oscilloscope trace. Independent peer feedback agreed the
  dark compositions could read as timeline rather than chamber music.
- Corrections: weight rebuilt as two overlapping dry-brush horizontal smears;
  field gained organic lean/curvature and companion bristles; gesture mark became
  a smooth tapered dry-brush dash; memory weight now follows contractive memory
  state (`m.x`) rather than the resettable envelope (which caused sawtooth jumps);
  title/caption kept subtle. Contact sheet of all 20 frames and frame 10 were
  inspected: the field breathes slowly, markers wander independently, no frame
  flashes on a beat.
- Remaining honest tension: the vertical-string field still reads as a visual
  score/kinetic drawing more than a warm chamber scene. Recorded as an artistic
  judgement item for Lucy/Matthew, not hidden as a technical claim.

**Artifacts:** `artifacts/counterpoint-for-the-eye.svg` (72,617 B), `.png`,
`.json`; `frames/counterpoint/frame-00..19.svg` + `.png`;
`artifacts/counterpoint-for-the-eye.wav` (1,764,044 B);
`artifacts/counterpoint-for-the-eye-preview.mp4` (20.0 s, 1600×1000, 4 fps,
with audio); `artifacts/counterpoint-for-the-eye-contact-sheet.png`.

---

## THE THIRD INSTRUMENT (shared experiment)

See [`THIRD-INSTRUMENT.md`](THIRD-INSTRUMENT.md). The same
`buildCounterpointFrame`/`buildCounterpointHero` and `renderBundleAudio` paths
consume the mathematics lane's frozen grouped bundle (sha256
`0a1a4af80e06f8ca85774b5c8885d711deba455cde00f8cca6251cacabd72ef`) and write
`artifacts/shared/third-instrument.*` (hero, 8 frames, 8 s WAV, 8 s MP4 preview,
contact sheet, JSON manifest).

---

## Reproduction

```powershell
node --test research/graphics/expressive/lib/expressive.test.js
node research/graphics/expressive/generate.mjs
# then the documented Edge / ffmpeg commands in EXPERIMENTS.md
```

All three studies are pure functions of fixed seeds/inputs; regenerating gives
byte-identical SVG/JSON/WAV (and unchanged PNG/MP4/contact-sheet bytes) as
recorded in `EXPERIMENTS.md`.
