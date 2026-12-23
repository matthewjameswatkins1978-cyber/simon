# EXPERIMENTS — reproduction, observed checks, costs, bug log

All commands run from `F:\Projects\simon-expressive-graphics` with Node v24.22.3
and PowerShell 7. Edge and ffmpeg are view-only host tools, not project
dependencies; the library itself has zero runtime dependencies.

## 1. Reproduce

### 1.1 Automated tests

```powershell
node --test research/graphics/expressive/lib/expressive.test.js
```

**Observed:** `22` tests, `22` pass, `0` fail (~520 ms). Checks cover: deterministic
primitives/noise bounds, exact rational time and 5:7 phases, gesture analytic
oracle/interruption/failures, memory recurrence vs closed form/decay/failures,
drift recurrence/bounds/correlation/failures, phase independence, bundle
validation (including grouped nested leaves), Baby Graphics analogue bounds,
vector/SVG layering/determinism, three studies determinism/structure, imperfect
machine interruption frames, counterpoint exact frames/no-snap, sound score/WAV
determinism/bounds/failures, and the cross-media independence check.

### 1.2 Deterministic artifact generation

```powershell
node research/graphics/expressive/generate.mjs
```

**Observed (this machine):**

| Deliverable | Elements | Time | Output |
|---|---|---|---|
| THE GESTURE | 1,437 | 21.7 ms | SVG 241,786 B |
| THE IMPERFECT MACHINE | 2,434 | 58.5 ms | SVG 288,497 B; 12 frame SVGs |
| COUNTERPOINT FOR THE EYE (local fixture) | 469 (hero) | 304.7 ms | hero SVG 72,617 B; 20 frame SVGs; 20 s WAV 1,764,044 B |
| THE THIRD INSTRUMENT (shared maths bundle) | 488 (hero) | 138.5 ms | hero SVG 75,977 B; 8 frame SVGs; 8 s WAV 705,644 B |
| Total generated invocation | 50 files | ~520 ms generation | 5,949,144 B generated artifacts |

Generator reports `fixtures: shared bundle sha256 0a1a4af80e06f8ca85774b5c8885d711deba455cde00f8cca6251cacabd72ef`.

### 1.3 Render SVG → PNG (headless Edge, view-only)

Example pattern used for every presentation SVG and animation frame:

```powershell
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless --disable-gpu `
  --hide-scrollbars --force-device-scale-factor=1 "--window-size=1600,1100" `
  "--screenshot=F:\Projects\simon-expressive-graphics\research\graphics\expressive\artifacts\the-gesture.png" `
  "file:///F:/Projects/simon-expressive-graphics/research/graphics/expressive/artifacts/the-gesture.svg"
```

Sizes used: hero studies 1600×1100 (`the-gesture`, `the-imperfect-machine`),
counterpoint hero and third-instrument 1600×1000, imperfect-machine frames
1200×900, counterpoint/shared frames 1600×1000. PNGs were rendered and visually
inspected (see §3).

### 1.4 Preview films and contact sheets (ffmpeg, view-only)

```powershell
cd research/graphics/expressive/artifacts
ffmpeg -y -loglevel error -framerate 2 -i frames/imperfect-machine/frame-%02d.png `
  -c:v libx264 -pix_fmt yuv420p -movflags +faststart the-imperfect-machine-preview.mp4
ffmpeg -y -loglevel error -framerate 1 -i frames/counterpoint/frame-%02d.png `
  -i counterpoint-for-the-eye.wav -c:v libx264 -pix_fmt yuv420p -r 4 -c:a aac -shortest counterpoint-for-the-eye-preview.mp4
ffmpeg -y -loglevel error -framerate 1 -i frames/third-instrument/frame-%02d.png `
  -i shared/third-instrument.wav -c:v libx264 -pix_fmt yuv420p -r 4 -c:a aac -shortest shared/third-instrument-preview.mp4
ffmpeg -y -loglevel error -framerate 2 -i frames/imperfect-machine/frame-%02d.png -vf "scale=400:-1,tile=4x3" -frames:v 1 the-imperfect-machine-contact-sheet.png
ffmpeg -y -loglevel error -framerate 1 -i frames/counterpoint/frame-%02d.png -vf "scale=320:-1,tile=5x4" -frames:v 1 counterpoint-for-the-eye-contact-sheet.png
ffmpeg -y -loglevel error -framerate 1 -i frames/third-instrument/frame-%02d.png -vf "scale=400:-1,tile=4x2" -frames:v 1 shared/third-instrument-contact-sheet.png
```

**Observed durations (ffmpeg):** imperfect-machine preview 6.00 s, 2 fps,
1200×900, H.264; counterpoint preview 20.00 s, 4 fps, 1600×1000 video + mono AAC
44.1 kHz audio; shared preview 8.00 s, 4 fps, 1600×1000 + mono AAC audio.

### 1.5 Replay determinism

Two full `generate.mjs` runs were hashed across all files in `artifacts/`
excluding `measurements.json` (which contains machine-local timings):
**100 deterministic files byte-identical, zero drift**; PNG/MP4/contact-sheet
files were unchanged because the regenerated SVGs/JSON/WAV were identical.

## 2. Measured resource costs

From `artifacts/measurements.json` (machine-local Node v24; not a Pi/GPU claim):

- Generation timings: Study 1 21.7 ms; Study 2 58.5 ms; Study 3 304.7 ms;
  shared 138.5 ms.
- Process memory after generation: RSS 117.2 MB, heapUsed 26.2 MB.
- Generated artifacts count 50 (SVG/JSON/WAV/frames), 5,949,144 bytes.
- Audio:
  - counterpoint-for-the-eye.wav 1,764,044 B (20 s, 44.1 kHz mono 16-bit),
    peak 0.4926, RMS 0.0708, 33 score events, 0 clipped;
  - shared/third-instrument.wav 705,644 B (8 s, 44.1 kHz mono 16-bit),
    peak 0.4248, RMS 0.0877, 10 score events, 0 clipped.
- Element counts: Study 1 1,437; Study 2 2,434 (key 1,329; vermilion 349;
  blue 152; ochre 66; wear 142; paper 240; tear 6; marks/type 20; grain 130);
  Study 3 hero 469; shared hero 488. All below the 2,600 element cap.
- SVG sizes: 241,786 B / 288,497 B / 72,617 B / 75,977 B; all below the
  1,500,000 char export cap.
- PNG sizes: gesture 118,842 B; machine 223,010 B; counterpoint 96,820 B;
  shared 93,403 B.
- Preview sizes: machine MP4 185,311 B; counterpoint MP4 515,689 B; shared MP4
  209,919 B. Contact sheets: machine 434,713 B; counterpoint 247,222 B; shared
  138,046 B.

## 3. Visual inspection and corrections

Actual PNGs were inspected (not just generated): both hero stills, revised
counterpoint/shared stills, the three contact sheets, `frame-08` of the imperfect
machine and `frame-10` of the counterpoint.

**Corrections driven by looking:**

1. **The Imperfect Machine — stray full-height bars.** Key-column polygon
   vertices mixed local and global `y`, drawing tall black bars through title and
   grid. Fixed polygon construction; glyph enlarged 112→124 px.
2. **The Imperfect Machine — tear too total.** Original tear blanked a full
   column across all four rows. Localized to cells 14 and 22, narrowed to a
   jagged band with displaced ink still visible at the edges; confirmed in hero
   and animation frames 8/9.
3. **Counterpoint — UI-rectangle weight and comb field.** Replaced the solid
   rectangle/rule striations with two overlapping dry-brush horizontal smears
   driven by contractive memory state; replaced straight lines with organic
   slightly curved strokes + companion bristles; smoothed the gesture mark from
   a jagged trace into a tapered dry-brush dash. Contact sheet confirms slow
   field breathing, independent markers, sparse gestures.
4. **Counterpoint — memory weight jump.** Discovered the decay envelope resets to
   1 at each memory drive (sawtooth, observed one-beat delta 0.88); switched
   visual weight to contractive `memory.x` so resolution produces slow change;
   tests updated to check no single-beat snap and sparse weight changes.
5. **The Gesture — detached ink after interruption / solid ghost.** Interruption
   now zeroes widths (clean cut); ghost pressure/width reduced and gaps increased;
   added paper-coloured dry streaks so ink reads as broken material.

**Visual judgement still open:** the dark counterpoint/third-instrument
compositions retain a vertical-string/score visual language that can read closer
to a timeline/oscilloscope than a warm chamber scene. This is recorded as an
artistic tension for Matthew/Lucy, not hidden.

## 4. Known limitations and negative results

- **Research-only, no production merge.** No kernel syntax, no new dependency,
  no production builtin registration, no licensing file/field.
- **Pure vector approximation.** Brush ribbons and paper fibres are layered
  polygons/polylines; there is no true pigment simulation, raster feedback or
  physical press model. Element caps bound complexity; very fine textures would
  exceed the 2,600 cap.
- **Sound is an independent approximation.** `lib/sound.js` mirrors selected
  Baby Sound preset semantics but is not the production `renderBabyScore`
  implementation; mono only, 30 s cap, 16-voice cap, peak normalisation to 0.95.
  It consumes bundle tempo/events, not the production audio engine. The
  mathematics peer separately rendered their own WAVs via the existing Baby
  Sound engine.
- **Artistic judgement vs metrics.** Scene metrics are element/geometry/size
  counts, not aesthetic scores. The first counterpoint version passed every test
  while reading poorly visually — evidence that tests do not replace looking.
- **Text/font portability.** SVG bytes are deterministic; rendered text glyphs
  depend on viewer fonts (`Helvetica Neue`, Arial/Georgia fallback). The MP4/PNG
  evidence uses the fonts present on this machine.
- **Timings are local.** Node v24 measurements on this workstation; no Pi, GPU,
  projector or browser-frame-rate measurement. SVG→PNG conversion takes roughly
  a few seconds per batch via headless Edge (not measured per frame; view-only
  step, excluded from library cost claims).
- **No lighting/DMX/Spout/Syphon output.** Out of scope here; recommendations
  route production adapters to Connect/host.
- **Rejected ideas:** new kernel keywords/DSL for expressive curves; a single
  forced audio-visual payload; pixel/raster feedback dependency for all three
  studies; per-beat flash triggers; copying historical artworks; adding an npm
  dependency.
- **Bundle shape inconsistency (documented, not hidden):** local fixture is
  flattened, shared fixture is grouped; both are valid under the reader and
  validator, and the difference is stated in `THIRD-INSTRUMENT.md` /
  `fixtures/PROVENANCE.md`.

## 5. Other checks

- Shared fixture hash equality with peer artifact verified by SHA-256.
- Audio WAV headers (RIFF/WAVE/fmt/data), exact frame lengths, deterministic
  byte-for-byte render across two calls (test).
- MP4/contact-sheet generation commands observed to exit 0; durations/sizes read
  back with ffmpeg.
- `git status` before commit: only `research/graphics/expressive/` untracked
  (fixtures, library, generator, docs, artifacts), no unrelated changes.
