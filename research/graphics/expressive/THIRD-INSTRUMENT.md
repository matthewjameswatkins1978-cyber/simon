# THE THIRD INSTRUMENT — shared experiment

**Joint principle:** one deterministic expressive control bundle
(`simon.expressive.control-bundle.v1`) supplied by the Mathematics lane is
interpreted independently by Graphics and Sound. Neither discipline is forced
into the other's representation, and no event stream is a nightclub-style
audio-visualiser trigger map.

## Frozen mathematics artifact

| Field | Value |
|---|---|
| Source | `F:\Projects\simon-expressive-mathematics\research\mathematics\expressive\artifacts\counterpoint-bundle.json` |
| Mathematics branch / commit | `research/expressive-maths-001` @ `2ccdbbc5c249597bedddf7583a121db37a7b73ab` |
| Schema | `simon.expressive.control-bundle.v1` |
| Seed / duration / grid / tempo | `2026` · `8 s` · `60 Hz` · `84/1 BPM` |
| Total beats | `8` |
| SHA-256 | `0a1a4af80e06f8ca85774b5c8885d711deba455cde00f8cca6251cacabd72ef` (504,499 B pretty JSON; compact 260,954 B) |
| Copy in this lane | `fixtures/shared-control-bundle.json` (hash verified identical to peer artifact) |
| Channels | grouped leaves: `gesture.{x,velocity}`, `memory.{x,y,retention}`, `drift` leaf, `phase.{x,y}` — each unchanged `baby.maths.control-signal.v1`, 481 points |
| Sparse events | `enter` beat 0 · `ask` 13/4 · `suspend` 19/4 · `turn` 27/4 · `release` 31/4 (exact rational `{n,d}`) |

The local conforming fixture (`fixtures/local-control-bundle.json`) is generated
by `lib/studies.js` for the standalone 20 s Counterpoint study and uses
**flattened** channels (`channels.gesture` is the leaf signal), while the maths
fixture uses **grouped** channels. Both shapes resolve under `channelSignal`
and are validated leaf-by-leaf as of the peer's review note.

## Graphics interpretation (independent projection)

`buildCounterpointFrame(bundle, frameIndex, frameCount, { title })` and
`buildCounterpointHero(bundle, beat, { title })` are pure functions of rational
beat/time. For the shared bundle they produce:

- **Field:** 30 organic vertical ivory strokes; height/weight modulated by
  independent seconds-based phase, contractive memory state and value noise —
  never by the event stream.
- **Memory weight:** two overlapping horizontal dry-brush smears whose
  thickness/opacity follows `memory.x` (contractive state), so `suspend`/`release`
  produce slow changes in visual weight rather than a flash.
- **Drift ghost:** teal ghost field displaced by `drift` (bounded correlated
  imperfection).
- **Independent markers:** rust disc on 5 cycles over total beats, ochre disc on
  7 cycles over total beats, exact rational phases (`cyclePhaseExact`), different
  vertical lanes; they can cross while the music is elsewhere.
- **Gesture mark:** sparse ivory dry-brush dash whose size/weight/opacity follows
  the gesture envelope; absent when the envelope is in stillness.
- **Title:** `THE THIRD INSTRUMENT`.

Output: `artifacts/shared/third-instrument.svg` / `.png` (hero at beat 15/2),
8 frames at 1 s (`frames/third-instrument/frame-00..07.svg/.png`), 8 s mono WAV,
8 s MP4 preview with audio, contact sheet, JSON manifest.

## Sound interpretation (independent projection)

`lib/sound.js` is a pure offline mono 16-bit PCM renderer mirroring selected
Baby Sound factory-preset semantics (FM plucked bell, additive warm pad, sub
bass, attack/decay/sustain/release, feedback-delay space, deterministic LCG noise,
peak-safe normalisation). It reads **only** the bundle's rational tempo and
sparse `events` (and optional fallback skeleton when no events exist); it does
not read the graphics or raster output.

Mapping for the shared bundle:

| Event | Beat | Sound voices |
|---|---|---|
| `enter` | 0 | two-note warm pad (root + fifth) |
| `ask` | 13/4 | plucked FM bell |
| `suspend` | 19/4 | two-note warm pad |
| `turn` | 27/4 | plucked FM bell |
| `release` | 31/4 | pad root + pad fifth + bell root+12 + bell root+19 (resolution) |

Result: 10 score events, 8 s, 44.1 kHz mono, peak `0.425`, RMS `0.0877`,
0 clipped samples, polyphony peak ≤ 16 (tested), 705,644 B WAV, SHA-256
`665de3f485247f4e0742dcddb43c1bef128e490cb4c150bbf866987c48da6334` (in
`shared/third-instrument.json`). The image is still in the early seconds while
the sound begins its sparse phrase; the later release adds chordal weight while
the visual weight has already been slowly drifting with the contractive memory
state — chamber independence, not identical events.

The standalone 20 s Counterpoint study uses its own conforming bundle with a
more explicit contrast: a restless passage of nine quiet off-beat soft plucks
between beats 10–16 while the visual field stays nearly still, and a musical
resolution at beat 24 that adds a sustained pad + bell while the visual weight
slowly responds (peak `0.493`, RMS `0.0708`, 33 score events, 0 clipped).

## What emerged from collaborating (neither lane began with it)

> **Mathematics supplied a separate `retention` signal and a trace-level erosion
> closed form after Graphics asked for deterministic erosion without a per-pixel
> loop; Graphics found that a resettable decay envelope is unsuitable as slow
> visual weight and must be separated from the contractive memory state — a
> distinction neither lane began with.**

Concretely:

1. Graphics' artistic problem — "deterministic but non-repeating-looking erosion
   across a large field without per-pixel cost; expose retention and erosion
   threshold so old marks fade into broken ink rather than uniform opacity" —
   led Mathematics to add a separate `retention` leaf (`rho^(time since last
   drive)`) and `metrics.erodedSamples`, and to document the sparse-drive
   closed form `p_k = Σ_{j≤k} rho^(k−j) R(angle)^(k−j) u_j` (≤64 events,
   O(events) per queried step).
2. Having validated the first counterpoint render, Graphics found that using the
   **envelope** (which resets to 1 on every drive) as visual weight produced
   sawtooth jumps (observed one-beat delta 0.88 on the local fixture). Graphics
   switched visual weight to the contractive memory state while using retention
   for ghost/erosion — the same state/retention separation the maths lane had
   just introduced for erosion. The peer review also caught that the bundle
   validator checked only primary `x` leaves; Graphics now validates every
   nested leaf (`gesture.velocity`, `memory.y/.retention`, `phase.y`) and tests
   the grouped shape.
3. Both lanes converged on exact rational beat/event representation and seconds-
   based independent phase without forcing a shared media payload.

## Separate judgements (required by the commission)

- **Mathematical correctness:** mechanism definitions, bounds and exact
  rational arithmetic are independently tested in `lib/expressive.test.js`
  (22/22 pass) and by the mathematics lane's own suite; the bundle hash matches
  the frozen mathematics artifact. The shared bundle validates including every
  nested leaf.
- **Engineering reliability:** pure ESM, zero runtime dependencies, deterministic
  replay (100 deterministic files byte-identical across two runs), bounded
  element/WAV/event limits, no network/wall-clock/ambient randomness in the
  generator, 0 clipped audio samples, 8 s/20 s MP4 and WAV durations match.
- **Artistic judgement:** Matthew retains final judgement. The three studies are
  distinct, finished-looking boundedly; the third remains somewhat score/
  oscilloscope-like in character and is acknowledged as an artistic tension,
  not a technical failure. No claim of perceptual quality is made from metrics.
