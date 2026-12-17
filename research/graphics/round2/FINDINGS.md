# FINDINGS — research/graphics/round2 (SIMON-GRAPHICS-002)

**Objective:** prove a small, safe and meaningful visual/animation interpretation
of shared timed patterns. Labels: **[ESTABLISHED]** / **[EXPERIMENTAL]** (this
lane, evidence attached) / **[HYPOTHESIS]** / **[SPECULATION]**. All code is
original to this lane; see RECEIPT.md for provenance. This is a research
prototype — it makes **no claim about the state of the SIMON-004 implementation**
(which is under Antigravity's repair).

## 1. One transformed pattern genuinely drives the visual — [EXPERIMENTAL]

The pipeline is `segments → pattern → motifScene(pattern, seed, t) → buildSvg`.
`rotateLeft` / `reverse` change **only the segment list** (duration travels with
value); there is no visual-side transform anywhere in the renderer.

- Evidence: `timed.test.js` "F04 isolated transformation" — the motif's value
  sequence is *exactly* the rotated/reversed pattern sequence; same renderer
  cost; scenes differ iff patterns differ. Screenshots `round2-01-baseline.png`
  vs `round2-01-rotate.png` vs `round2-01-reverse.png` show visibly different
  pictures whose pattern panels and timestamp traces match the hand-derived
  fixture oracles (baseline onsets 0, 1/3, 1/2, 3/4, 13/12, 5/4, 3/2, 11/6, 2;
  rotate-left-2 onsets 0, 1/4, 7/12, 3/4, 1, 4/3, 3/2, 7/4, 25/12).
- The seed is an ordinary value (`hashInt(i, seed)`); same seed → same picture.

## 2. Exact rational time is load-bearing — [EXPERIMENTAL]

Onsets are exact prefix sums over safe-integer rationals with conservative
overflow rejection (loud `RATIONAL_OVERFLOW`, never a wrong answer).

- Evidence: 1/3+1/3+1/3 = 1 **exactly**; ten rational tenths = 1 exactly while
  ten float tenths measure 0.9999999999999999 (asserted in tests, recorded in
  `evidence/timeline-trace.json`). Fixture denominators reach 12 (onset 13/12),
  so any float drift would be visible in the trace.
- 3:4 cross-media coincidence oracle (thirds grid vs quarters grid meeting at
  t=1) is asserted exactly — the fixture shape is consumable by the Music lane
  (`{value, duration}` segments, prefix-sum onsets).
- Conservative overflow policy tested with `Number.MAX_SAFE_INTEGER` boundary
  pairs: additions/comparisons that could overflow are *refused*, matching the
  Math lane's "conservative rejection vs wrong answers" contract.

## 3. Fail-closed SVG emission kills the F05 class — [EXPERIMENTAL]

`buildSvg` accepts a scene **record** (never markup): strict `#rrggbb` (or
literal `none`) colours, per-element attribute allowlists, escaped text, finite
bounded numbers, preflight caps — and on any violation returns `{ok:false,
error}` with **no output whatsoever**.

- Evidence: the exact F05 probe `a" b="c` is refused (`COLOR_INVALID`, zero
  bytes emitted — test + `round2-02-safe-refused.png`); `<script>` labels are
  entity-escaped; `onclick`/`d`/`href`-style smuggle keys are refused
  (`ATTR_NOT_ALLOWED`); raw path `d` strings are structurally impossible
  (paths are point lists serialised by the library); NaN/negative/out-of-range
  numbers refused; caps (500 elements, 256 points, 64 chars, 64 KiB) preflighted.
- A hostile-batch property test (6 payload shapes) asserts every result is
  either a clean refusal or well-formed escaped output (stack-based
  well-formedness check on every emission).
- Design note: because the serializer is the *only* producer, inserting its
  output via `innerHTML` (the sink that was dangerous in the defective host
  code) is safe by construction — demonstrated live in `round2-02-safe-svg.html`.

## 4. Bounded playback with a single-session contract — [EXPERIMENTAL]

A playback session owns a **finite pre-synthesised frame plan** (28 frames for
the 9/4 s fixture at 12 fps; hard cap `maxFrames: 240`); `tick(hostMs)` only
indexes the plan — the host never synthesises unbounded frames. Clock is
injected (`performance.now` lives in the demo, never in the library — a
source-scan test asserts no `Date.now`/`Math.random`/I/O in `timed.js`).

- Evidence: tests cover monotone bounded ticks, terminal `finished` (no post-finish
  synthesis), `cancel` (terminal, subsequent ticks refused), deterministic
  `restart` (identical trace for identical clock), and **opening a session
  cancels the previous one** (reported as `cancelledPrevious`) — the
  repeated-click/no-leak contract the defective demo lacked.
- `round2-01-live.png` shows a real running session (state: running · session #1
  · frame 0/28 · t = 0.000s); frozen screenshots show the playhead mid-pattern.

## 5. Keyframe tracks are the shared envelope shape — [EXPERIMENTAL] + [HYPOTHESIS]

`deriveTrack` turns pattern segments into `{property, keys:[{t, value}]}` with
exact rational key times; interpolation is linear or ease-in-out (endpoints
exact, midpoint shared, monotone — tested). The shape is deliberately identical
to what the Music lane needs for envelopes/ADSR (one `track` record type).
[HYPOTHESIS]: this record becomes the shared Simon-wide animation/envelope
mechanism; needs Music-lane confirmation.

## 6. Honest limitations

- Rendering coordinates are float64 (exactness matters for *time*, not pixels);
  all coordinates are validated finite/bounded before emission.
- The prototype is JavaScript, not Simon source: Simon-side expressibility is
  argued from the data shapes (records/lists/nums only; no closures — the value
  selector registry is data, not function values), not proven in the kernel.
- Easing maths runs in float; only key times are exact.
- No audio: the music side is the Music lane's scope; this lane supplies the
  timeline fixture shape and the exact onset oracle.
- Headless screenshots prove rendering; interactive playback feel is left for
  human dogfood (see EXPERIMENTS.md).

## Cost observations

| Item | Observed |
|---|---|
| Library `timed.js` | ~470 lines incl. comments (rationals + patterns + tracks + playback + SVG) |
| Test suite | 32 tests, 0 fail, ~110 ms (node --test) |
| Fixture | 9 segments, total 9/4 s, 28-frame plan at 12 fps |
| SVG safety overhead | one regex + allowlist lookups per attribute; negligible vs DOM insertion |
