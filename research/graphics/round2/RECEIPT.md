# RECEIPT — research/graphics/round2 (SIMON-GRAPHICS-002)

**Lane:** SIMON-GRAPHICS-002 · **Branch:** `research/graphics` · **Round 1 preserved** (no file outside `research/graphics/round2/` touched).

## Exact tested SHA

`3d5b742a8b7cd7c3141d843d88c30786b4b2cb0e` — all test/observation results below
were produced on a clean worktree at exactly this commit (tests re-run
post-commit on the identical tree; `git status` empty).

## Commands and actual results

| Command | Result (observed) |
|---|---|
| `node --test research/graphics/round2/prototypes/lib/timed.test.js` | **32 tests, 32 pass, 0 fail**, 105 ms |
| `node research/graphics/round2/prototypes/emit-artifacts.mjs` | 4 SVGs + `timeline-trace.json`; re-run byte-identical (SHA-256 sets compared across two runs) |
| headless Edge screenshots × 6 (commands in `EXPERIMENTS.md` E3) | all captured and inspected as images (see `evidence/*.png`) |

## Strongest results (analysis vs experiment)

1. **[EXPERIMENT]** F04 isolation pattern proven in miniature: with
   `rotateLeft(2)` or `reverse` as the *only* change to pattern data, the
   derived visual differs exactly as the hand-derived fixture oracles predict
   (values, durations and exact onsets), while total duration and the
   (value,duration) multiset stay invariant — no visual-side transform exists
   in the renderer's API (`motifScene(pattern, seed, t)`).
2. **[EXPERIMENT]** Exact rational time: 1/3+1/3+1/3 = 1 exactly; ten float
   tenths measured 0.9999999999999999 vs ten rational tenths = 1; fixture
   onsets reach denominator 12 (13/12) with byte-stable traces; 3:4 coincidence
   asserted exactly.
3. **[EXPERIMENT]** F05 fix contract: the original probe `a" b="c` is refused
   with **zero output** (fail-closed); `<script>` labels entity-escaped;
   attribute smuggle (onclick, raw `d`) structurally refused; caps preflighted;
   every accepted emission verified well-formed by a stack-based checker;
   hostile batch (6 payloads) yields only clean refusals or clean escaped output.
4. **[EXPERIMENT]** Bounded playback: finite pre-synthesised 28-frame plan
   (9/4 s at 12 fps), terminal finish, terminal cancel, deterministic restart,
   single-session with reported cancellation of the previous session; the
   library contains no ambient clock/randomness (source-scan test).
5. **[ANALYSIS]** Advice for Antigravity F04/F05 with concrete contracts and
   this lane's tests as ready-made negative/positive fixtures
   (`RECOMMENDATIONS.md` §1–2); one-source rule demonstrated (fixture consumed
   by tests, both demos and the artifact generator).

## Deliverables (all under `research/graphics/round2/`)

- `fixtures/timeline-fixture.js` — shared timed-pattern fixture with
  hand-derived expected onsets/transforms (independent oracle).
- `prototypes/lib/timed.js` — rationals, patterns, tracks, playback, safe SVG.
- `prototypes/lib/timed.test.js` — 32 tests.
- `prototypes/emit-artifacts.mjs` — deterministic evidence generator.
- `prototypes/demos/round2-01-motif.html`, `round2-02-safe-svg.html`.
- `evidence/` — 6 inspected screenshots, 4 generated SVGs, `timeline-trace.json`.
- `FINDINGS.md`, `RECOMMENDATIONS.md`, `EXPERIMENTS.md`, this receipt.

## Provenance

All code original to this lane (written for this packet; MIT lane conventions).
No third-party implementation copied; no GPL/AGPL material. Method references:
rational arithmetic on safe integers (standard technique, conservative overflow
rejection), SVG/XML attribute escaping per W3C XML rules, smoothstep easing
(standard). Fixture data invented for this packet. Pinned inputs read via
`git show` at `9a8b2b6` (Round 2 packets), `1a81d9d` (independent review — F04/F05
text), `18e89ed` (Round 1 synthesis), `cd75832` (implementation inspected
read-only: `exhibit-capabilities.ts`, `demo.ts`). No paid API calls; no new
dependencies; no merge; nothing written outside the lane.

## Limitations (honest)

- JavaScript research prototype, not Simon source; Simon-side fuel/expressibility
  untested (Round 3).
- Coordinates float64; exactness policy applies to time, not pixels.
- Easing maths in float; only key times exact.
- No audio (Music lane scope); interactive feel not machine-verified — human
  dogfood below.
- Screenshots prove rendering occurred; they are not a substitute for watching
  the animation run ("do not claim seen until observed" — the headless captures
  are observations of rendered frames, and live playback is dogfood).

## Actionable handoff

- **Antigravity:** adopt RECOMMENDATIONS.md §1–2 contracts; reuse this lane's
  tests as fixture patterns for F04/F05 regression.
- **Music lane:** consume `fixtures/timeline-fixture.js` shape
  (`{value, duration}` + exact prefix-sum onsets); confirm transform invariants.
- **Math lane:** confirm/differentially test conservative overflow policy
  against the exact time oracle.
- **Human dogfood:** open `round2-01-motif.html`, press play/pause/cancel/restart
  and switch variants (watch the single-session status line); run the hostile
  probes in `round2-02-safe-svg.html`.
