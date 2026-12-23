# SIMON-EXPRESSIVE-GRAPHICS-001 — The Living Canvas

**Joint commission:** `SIMON-EXPRESSIVE-001` · **Authority:** Matthew Watkins ·
**Commissioner / reviewer:** Lucy · **Graphics lane:** `research/expressive-graphics-001`
worktree `F:\Projects\simon-expressive-graphics` (baseline `2319cf5a40cd5f5755f67fbda7ddb44b8420f56d`).

> Art made possible by mathematics, not pictures that demonstrate mathematics.

This lane delivers **three original, reproducible graphics compositions**, a
small zero-dependency **expressive mechanism library** used by all three, and
the graphics + sound side of the joint **Third Instrument** experiment consuming
the mathematics lane's frozen `simon.expressive.control-bundle.v1` fixture.
Everything here is research-lane source, artifacts and evidence; no production
file, release baseline, `main` branch, dependency or license was touched.

## Read in this order

| Document | Contents |
|---|---|
| [`STUDIES.md`](STUDIES.md) | **Three compositions** — art direction, mechanism, mathematical model, composition, visual inspection and corrections, parameters/failure conditions, artifacts, reproduction. |
| [`MECHANISMS.md`](MECHANISMS.md) | Graphics-side expressive vocabulary — gesture, memory, drift, independent phase; formulas, parameter ranges, failure conditions, deterministic replay, costs, independent tests, multi-media applications. |
| [`THIRD-INSTRUMENT.md`](THIRD-INSTRUMENT.md) | Shared experiment with Mathematics and Sound: bundle provenance, independent projections, musical score, what emerged from the collaboration. |
| [`EXPERIMENTS.md`](EXPERIMENTS.md) | Reproduction commands, observed test/render/replay results, measured costs, visual-correction and bug log, known limitations and negative results. |
| [`RECOMMENDATIONS.md`](RECOMMENDATIONS.md) | Prioritised recommendations for SIMON, Post-Terminal and future portable audiovisual instruments; justified small extensions; rejected/deferred ideas. |
| [`RECEIPT.md`](RECEIPT.md) | SHA-bound completion receipt for Lucy, with separate mathematical/engineering/artistic judgements. |
| [`fixtures/PROVENANCE.md`](fixtures/PROVENANCE.md) | Exact origin/SHA of the shared mathematics bundle and the local conforming fixture. |

## Headline discoveries (graphics lane)

1. **Most of the expressive vocabulary is composition, not new machinery.** A
   restrained abstract-expressionist gesture study, a four-plate constructivist
   "progressive proof" and an independent visual counterpoint were built from
   the existing Baby Graphics mechanisms (deterministic hash/value noise,
   correlated line-weight profile, misregistration, ink/press/paper texture,
   OKLab-neutral palettes) plus existing Baby Maths control-point shape and
   rational time. No kernel syntax, runtime dependency or duplicated media
   representation was introduced.
2. **Screenprint-style erosion can be honest in pure vector form.** Rather than
   faking wear with a raster filter, the constructivist proof constructs the
   key plate, discs and bars as separable dashes/strips; contractive memory and
   the progression threshold then *omit* ink and add paper-coloured starvation
   bites. The result stays layered, editable and deterministic at 2,434 elements.
3. **Memory weight and memory retention are different jobs.** Using a
   resettable decay envelope as a slow visual weight produces sawtooth jumps at
   every ink load (observed: one-beat delta up to 0.88 on the local fixture).
   The visual weight was corrected to follow the **contractive memory state**
   (slow decay), while retention/threshold separately gates broken ink. This
   became the basis of a joint refinement with the mathematics lane
   (`retention` as a separate leaf signal).
4. **An independent visual rhythm reads clearly without beat flashes.** The
   counterpoint uses two exact rational cycles (5 and 7 per duration) plus
   seconds-based drift/phase; visual weight moves slowly with memory and the
   image can remain still while the musical score becomes restless. Exact
   rational sampling returns identical frames at any frame rate.
5. **Measured cost is modest.** Generation is pure Node, no GPU: Study 1
   1,437 elements / 21.7 ms, Study 2 2,434 elements / 58.5 ms, Study 3 hero
   469 elements + 20 frames + 20 s score / 304.7 ms, shared Third Instrument
   hero 488 elements + 8 frames + 8 s score / 138.5 ms on this machine
   (Node v24, 117 MB RSS). Re-running `generate.mjs` reproduced all 100
   deterministic files byte-identically.

## Deliverables

### Three graphics compositions

| # | Title | Art direction | Mechanism | Artifacts |
|---|---|---|---|---|
| 1 | **THE GESTURE** | Abstract expressionism / sumi-e restraint (Kline line-weight and negative space studied, original marks only) | Impulse-driven underdamped gesture + fading memory ghost; dry-brush vector ribbons | `artifacts/the-gesture.svg` / `.png` / `.json` |
| 2 | **THE IMPERFECT MACHINE** | Constructivism / progressive proof sheet / direct animation (Moholy-Nagy composition, McLaren material wear studied, original motif only) | Bounded correlated drift + contractive memory + delayed interruption | `artifacts/the-imperfect-machine.svg` / `.png` / `.json`, 12-frame `frames/imperfect-machine/`, `.mp4` preview, contact sheet |
| 3 | **COUNTERPOINT FOR THE EYE** | Time-based chamber counterpoint (Riley optical rhythm and graphic-score principles, not beat-flash VJ visuals) | Independent exact 5:7 cycles, seconds-based drift/phase, slow memory weight, sparse gesture marks | `artifacts/counterpoint-for-the-eye.svg` / `.png` / `.json`, 20-frame `frames/counterpoint/`, 20 s `.wav`, `.mp4` preview, contact sheet |
| ★ | **THE THIRD INSTRUMENT** (shared) | Chamber-music audiovisual composition from the maths bundle | Same bundle → graphics weight/erosion/registration + independent sparse sound | `artifacts/shared/third-instrument.svg` / `.png` / `.json` / `.wav` / preview `.mp4`, 8-frame `frames/third-instrument/` |

### Source

```
research/graphics/expressive/
  README.md, STUDIES.md, MECHANISMS.md, THIRD-INSTRUMENT.md,
  EXPERIMENTS.md, RECOMMENDATIONS.md, RECEIPT.md
  lib/expressive.js        zero-dep pure mechanism, bundle, SVG, vector library
  lib/studies.js           three compositions + shared consumer + local fixture
  lib/sound.js             pure offline mono WAV renderer mirroring Baby Sound presets
  lib/expressive.test.js   22 node:test checks
  generate.mjs             deterministic artifact generator
  fixtures/shared-control-bundle.json   maths peer frozen bundle (sha256 0a1a4af8…)
  fixtures/local-control-bundle.json    generated local conforming bundle
  artifacts/               SVGs, PNGs, WAVs, MP4 previews, JSON manifests, measurements
```

## Existing facilities reused

| Existing facility | Source | How it is reused here |
|---|---|---|
| `hash2`, `valueNoise2`, `mulberry32` | `simon-baby-graphics/src/baby/graphics/noise.ts` | Exact deterministic lattice/noise/stream formulas implemented in `lib/expressive.js` (same constants) for all texture, jitter and sounds. |
| `gfx.line_weight_profile` | `imperfection.ts` | Correlated line-weight variation reused as the pattern for bristle/width variation (`lineWeightProfile`). |
| `gfx.misregister_offsets` | `imperfection.ts` | Per-plate `{dx,dy,rot}` offsets, plate 0 anchored, reused for the four-plate machine (`misregisterOffsets`). |
| `gfx.jitter_pts` | `imperfection.ts` | Correlated point displacement reused for hand wobble in strokes (`jitterPoints`). |
| `gfx.press_riso` / `gfx.press_paper` / `gfx.press_bleed` / `gfx.ink_hatch` / `gfx.ink_engrave` / `gfx.ink_spatter` principles | `press.ts`, `ink.ts`, `pigment.ts` | Misregistration + uneven ink + paper grain + broken-ink/erosion + controlled spatter embodied in vector brush/plate generators. |
| `gfx.beat_keyframe_value`, `gfx.track_sample`, `gfx.event_fold_value`, `gfx.scene_svg`, `gfx.art_svg`, `gfx.analyse_scene` | `animation.ts`, `svg.ts`, `eyes.ts` | Timing model (pure function of beat/time), layered SVG export and named metrics reuse the same conventions; this lane's `artSvg` matches layered named groups and stable float formatting. |
| `baby.maths.control-signal.v1` control points `{t,x,envelope}` | `simon-baby-maths/src/baby/maths/control.ts`, `motion.ts` | All mechanism outputs and the shared bundle use this exact point shape; exact underdamped cell and contractive/affine memory principles follow the existing maths lane. |
| Rational beat time | `simon` stdlib `std.time`, `round4/round2` rational time work | Exact rational `{n,d}` beats, `cyclePhaseExact`, and `beatToSeconds`; no accumulated float frame time. |
| Baby Sound preset semantics | `simon-baby-graphics/src/host/baby-sound-render.ts`, `presets.ts` | `lib/sound.js` mirrors FM pluck, additive pad, sub bass, attack/decay/sustain/release, feedback-delay space, deterministic LCG noise and peak-safe normalisation for the shared experiment. |
| Prior Lost Languages / Rounds 1–7 research | `research/graphics/` | Layered editable SVG, byte-identical replay, independent math tests, measured benchmarks and negative-result honesty. |

The research lane has no runtime dependency on the compiled Baby frameworks, so
these mechanisms are implemented as pure ESM adapters under `lib/` rather than
cross-repo imports; `REUSE` is exact-formula and behavior correspondence, not a
claim that the production builtins were called directly.

## Justified new facilities (research prototype only)

- **`simon.expressive.control-bundle.v1` consumer** (`validateControlBundle`,
  `sampleSignal`, `sampleChannelAtBeat`, `frameBeat`, `cyclePhaseExact`): reads
  the shared maths bundle (grouped channels) and the local flattened fixture
  without forcing a single media representation. Validates every nested leaf.
- **Expressive mechanism projections** (`gestureControl`, `memoryControl`,
  `driftControl`, `phaseControl`): exact underdamped transition matrix,
  contractive memory with closed-form oracle, bounded correlated AR(1) drift,
  seconds-based orthogonal phase; each bounded and testable.
- **Vector dry-brush ribbon + separable plate machinery** (`brushStroke`,
  `artSvg`, `machineGlyph` composition): produces layered editable SVG with
  dry-brush streaks, broken ink, memory ghosts and plate erosion without a
  raster buffer or new SIMON syntax.
- **Offline mono WAV score renderer** (`lib/sound.js`): bounded, deterministic,
  zero-dependency sound projection for the shared experiment; no new audio
  engine claim.

No new kernel syntax, npm dependency, paid service or production hook was added.

## Reproduce

From `F:\Projects\simon-expressive-graphics` (PowerShell 7):

```powershell
# 1. tests (22 checks)
node --test research/graphics/expressive/lib/expressive.test.js

# 2. regenerate all deterministic SVG/JSON/WAV artifacts + measurements
node research/graphics/expressive/generate.mjs

# 3. render PNG frames / MP4 previews / contact sheets (view-only Edge + ffmpeg)
#    Exact commands and observed durations are in EXPERIMENTS.md.
```

The exact Edge/ffmpeg commands used, observed checks, replay hashes and the
visual-correction log are in [`EXPERIMENTS.md`](EXPERIMENTS.md).

## Known limitations and negative results (summary)

- Vector-only output: strokes are layered polygon/polyline ribbons, not true
  pigment/paper physics; paper texture is sparse fibre/speckle vector marks.
- The counterpoint still visually references a score/field of vertical strings;
  independent reviewer and peer feedback noted it can read closer to a
  timeline/oscilloscope than a chamber-like audiovisual instrument. The revised
  organic ink field and brush-smear weight soften this, but artistic judgement
  belongs to Matthew/Lucy; recorded honestly as a live tension.
- Sound is a mono offline approximation of selected Baby Sound presets, not a
  sample-accurate copy of the production renderer; polyphony cap 16, duration
  cap 30 s, peak-normalised.
- SVG text uses viewer fonts (`Helvetica Neue`/Arial fallback, Georgia); glyph
  shapes can differ slightly between machines though SVG bytes are identical.
- Timings are machine-local Node measurements, not Pi/GPU/projector performance
  claims. No hardware or lighting/DMX output was implemented in this lane.
- No licensing file or package license field was created (per repository
  invariant; Matthew's approval would be required).

## Joint collaboration

See [`THIRD-INSTRUMENT.md`](THIRD-INSTRUMENT.md). One sentence for the joint
account: *Mathematics supplied a separate retention signal and trace-level
erosion closed form after Graphics asked for deterministic erosion without a
per-pixel loop; Graphics found that resettable envelopes are unsuitable as slow
visual weight and must be separated from contractive memory state — a
distinction neither lane began with.*
