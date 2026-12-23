# RECEIPT — SIMON-EXPRESSIVE-GRAPHICS-001 · The Living Canvas

**Addressed to:** Lucy (commissioner/reviewer) · **Authority:** Matthew Watkins
· **Joint commission:** SIMON-EXPRESSIVE-001
**Lane:** graphics + shared experiment (Mathematics peer lane: `SIMON-EXPRESSIVE-MATHS-001`)

**Branch:** `research/expressive-graphics-001`
**Worktree:** `F:\Projects\simon-expressive-graphics` (baseline `2319cf5a40cd5f5755f67fbda7ddb44b8420f56d`)
**Tested revision:** `ff8b90724fd6eb6353b8f73370c297e9d012d982` (commit introducing this tree; all tests and
replay checks run on this worktree)
**Final receipt commit:** receipt-only child of the tested revision on the same branch
(pushed and verified; exact head reported in the final handoff and studio completion).
**Not merged:** no merge to `main`/`research/graphics`; research delivery only.

## RESULT

Delivered three original reproducible graphics compositions — **THE GESTURE**,
**THE IMPERFECT MACHINE**, **COUNTERPOINT FOR THE EYE** — plus the graphics and
sound projection of the joint **THE THIRD INSTRUMENT** experiment consuming the
mathematics lane's frozen `simon.expressive.control-bundle.v1` fixture. Source,
layered SVG/JSON, rendered PNG stills, animation frames, MP4 previews, WAV
audio, contact sheets, independent tests, measured costs and documentation are
in `research/graphics/expressive/`.

## DELIVERABLES (paths under `research/graphics/expressive/`)

- `README.md` — entry point, discoveries, reuse, new facilities, reproduce.
- `STUDIES.md` — three compositions: direction, mechanism, math, composition,
  visual inspection/corrections, artifacts.
- `MECHANISMS.md` — gesture, memory, drift, independent temporal structure:
  formulas, composition, ranges/failure conditions, replay, costs, tests,
  multi-media applications.
- `THIRD-INSTRUMENT.md` — shared experiment, bundle provenance, independent
  projections, musical result, joint discovery, separated judgements.
- `EXPERIMENTS.md` — commands, observed results, measurements, visual bug log,
  limitations/negative results.
- `RECOMMENDATIONS.md` — recommendations for SIMON, Post-Terminal, future
  portable audiovisual instruments; rejected/deferred ideas.
- `lib/expressive.js`, `lib/studies.js`, `lib/sound.js`, `lib/expressive.test.js`,
  `generate.mjs` — zero-dependency pure ESM library, generator and tests.
- `fixtures/shared-control-bundle.json` (maths peer frozen, SHA-256
  `0a1a4af80e06f8ca85774b5c8885d711deba455cde00f8cca6251cacabd72ef`),
  `fixtures/local-control-bundle.json`, `fixtures/PROVENANCE.md`.
- `artifacts/the-gesture.{svg,png,json}`
- `artifacts/the-imperfect-machine.{svg,png,json}` +
  `artifacts/the-imperfect-machine-preview.mp4` + contact sheet +
  `artifacts/frames/imperfect-machine/frame-00..11.{svg,png}`
- `artifacts/counterpoint-for-the-eye.{svg,png,json,wav,mp4}` + contact sheet +
  `artifacts/frames/counterpoint/frame-00..19.{svg,png}`
- `artifacts/shared/third-instrument.{svg,png,json,wav,mp4}` + contact sheet +
  `artifacts/frames/third-instrument/frame-00..07.{svg,png}`
- `artifacts/measurements.json`.

## OBSERVED CHECKS

| Check | Observed |
|---|---|
| `node --test research/graphics/expressive/lib/expressive.test.js` | **22/22 pass, 0 fail** (~520 ms) |
| `node research/graphics/expressive/generate.mjs` | exit 0; 50 generated artifacts; timings Study 1 21.7 ms, Study 2 58.5 ms, Study 3 304.7 ms, shared 138.5 ms; RSS 117.2 MB, heap 26.2 MB |
| Deterministic replay | two full generator runs: **100 deterministic artifact files byte-identical** (excluding timing-only `measurements.json`); PNG/MP4/contact sheets unchanged |
| Shared bundle integrity | copy SHA-256 exact match to maths artifact `0a1a4af8…`; validates including grouped nested leaves |
| Audio | counterpoint WAV 1,764,044 B / 20 s, peak 0.4926, RMS 0.0708, 33 events, 0 clipped; shared WAV 705,644 B / 8 s, peak 0.4248, RMS 0.0877, 10 events, 0 clipped |
| Video previews | ffmpeg readback: machine 6.00 s 2 fps 1200×900 H.264; counterpoint 20.00 s 4 fps 1600×1000 + mono AAC 44.1 kHz; shared 8.00 s 4 fps 1600×1000 + mono AAC |
| Visual inspection | hero PNGs, contact sheets, imperfect-machine frame 08 and counterpoint frame 10 inspected; defects corrected (stray key bars, over-total tear, UI-rectangle weight/comb field, zigzag gesture, detached post-interruption ink, resettable-envelope weight jump) |
| Existing suite | no production test suite touched; research-only files; no dependency/license changes |

## EXISTING FACILITIES REUSED

Baby Graphics deterministic `hash2`/`valueNoise2`/`mulberry32`;
`gfx.line_weight_profile`, `gfx.misregister_offsets`, `gfx.jitter_pts`,
`gfx.press_riso`/`press_paper`/`press_bleed`, ink/pigment texture principles,
`gfx.scene_svg`/`art_svg`/`analyse_scene` layered/stable-export conventions,
`beat_keyframe_value` pure beat/time sampling; `baby.maths.control-signal.v1`
points and exact damped/contractive principles; rational time; Baby Sound
preset/envelope/space/normalisation semantics (mirrored in a pure offline
renderer); prior Lost Languages/Rounds replay/test/measurement conventions.
Exact-formula research adapters were used because the research worktree has no
runtime dependency on compiled Baby frameworks.

## JUSTIFIED NEW FACILITIES (research prototype only)

- `simon.expressive.control-bundle.v1` reader/validator (all nested leaves),
  exact rational beat/cycle helpers and generic channel sampler.
- Gesture (exact underdamped matrix + interruption), memory (contractive
  recurrence + closed-form oracle), drift (bounded correlated AR(1)), phase
  (seconds-based orthogonal sinusoidal) mechanisms with explicit bounds/refusals.
- Vector dry-brush ribbon + layered SVG + separable plate erosion composition.
- Pure offline mono WAV score renderer for the shared experiment.
- No kernel syntax, npm dependency, paid service, production hook or license
  change.

## KNOWN LIMITATIONS AND NEGATIVE RESULTS

Vector-only approximation (no true pigment/raster feedback); counterpoint still
visually references a score/vertical-string field and can read closer to an
oscilloscope/timeline than a chamber-like instrument (corrected partially;
artistic tension recorded); sound is an independent mono approximation of
selected presets (not the production engine); SVG text depends on viewer fonts
though SVG bytes are deterministic; timings are machine-local Node v24, not
Pi/GPU performance claims; no lighting/DMX/Spout/Syphon output implemented;
first counterpoint passed all tests while reading like a UI gradient/comb,
confirming tests do not replace visual inspection; resettable envelope caused a
0.88 one-beat weight jump and was rejected for slow visual weight; local fixture
is flattened while shared fixture is grouped (both validated/resolved and
documented).

## SEPARATE JUDGEMENTS

- **Mathematical correctness:** definitions, bounds, exact rational arithmetic
  and analytic/closed-form oracles pass 22/22 independent checks; shared bundle
  hash matches frozen maths artifact and validates; maths peer independently ran
  the graphics tests (22/22) and inspected the PNGs.
- **Engineering reliability:** pure zero-dependency ESM, no wall clock/network/
  ambient randomness in generator, deterministic byte-identical replay, explicit
  caps (2,600 elements, 1.5M SVG chars, 4095 steps, 30 s/16-voice audio),
  0 clipped samples, exact durations read back.
- **Artistic judgement:** Matthew retains final judgement. Three distinct
  boundedly finished studies; the dark counterpoint's score-like character is
  acknowledged honestly rather than claimed as a solved artistic success.

## JOINT COLLABORATION ACCOUNT (one sentence)

**Mathematics supplied a separate `retention` signal and a trace-level erosion
closed form after Graphics asked for deterministic erosion without a per-pixel
loop; Graphics found that resettable decay envelopes are unsuitable as slow
visual weight and must be separated from the contractive memory state — a
distinction neither lane began with.**

## SWITCHBOARD / COORDINATION STATUS

- Distinct identity request created via supported request flow:
  `pi-simon-research-graphics-4d12ec8c` (project `workshop`, request id 20).
- As of delivery, Switchboard login reports **enrolment-pending** (owner/steward
  approval required); no credential was borrowed or shared and the shared
  `pi-switchboard` identity was NOT used or impersonated. Formal Switchboard
  send to `lucy-chat` therefore remains pending steward approval; this file is
  the local completion receipt addressed to Lucy. Retry command:
  `swb_login` after approval. Workshop Board bridge was degraded/unavailable
  (`Basic Memory bm_read invalid_response`) so it could not relay.
- Peer coordination used Pi Intercom with the Mathematics session: contract
  agreed (`simon.expressive.control-bundle.v1`), artistic problems and bundle
  review exchanged, frozen fixture hash verified, peer review note about nested
  leaf validation addressed, and joint discovery agreed.

## RECOMMENDATIONS

See `RECOMMENDATIONS.md`: adopt the control bundle as shared data contract;
keep contractive state separate from retention; consider small pure/host
extensions (`gfx.brush_ribbon`, erosion-aware print helper, bundle sampler) only
after review; keep Post-Terminal artifacts layered/editable and precomputed for
slow pieces; future portable instruments use exact rational transport time plus
an independent seconds clock, bounded host state only where needed, independent
projections (graphics/sound/lighting), graceful degradation, and Connect/host
ownership of DMX/Art-Net/sACN/Spout/Syphon adapters.

**End of graphics-lane receipt — not merged pending Lucy acceptance.**
