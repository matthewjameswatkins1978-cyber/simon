# RECEIPT — research/graphics/round4 (SIMON-GRAPHICS-004)

**Lane:** SIMON-GRAPHICS-004 (Register Commission 1 — Exact Lookahead AV
Synchronization Scheduler) · **Branch:** `research/graphics` · commissioned by
Lucy (authority Matthew), 2026-12-17. Rounds 1–3 preserved; everything
appended under `research/graphics/round4/` only.

## Exact tested SHA

`31fbaf77414c4fdcbcb6b44dae6fb8e5bd1f24a2` — all results below from a clean
worktree at exactly this commit (tests re-run post-commit on the identical
tree; `git status` empty).

## Reproducible commands and observed results

| Command | Result (observed) |
|---|---|
| `node --test "research/graphics/round4/prototypes/lib/*.test.js"` | **27 tests, 27 pass, 0 fail**, ~110 ms (hand-derived oracles) |
| `node --test "research/graphics/round3/prototypes/lib/*.test.js" "research/graphics/round4/prototypes/lib/*.test.js"` | **99 tests, 99 pass, 0 fail** (round 3 unmodified) |
| `node research/graphics/round4/prototypes/emit-artifacts.mjs` (×2) | `lookahead-trace.json` + `tempo-oracle.json`; byte-identical both runs; `deterministicRestart: true`; `differences: 0` |
| measurement server + headless Edge `--dump-dom` (EXPERIMENTS E4) | `evidence/measured-av-sync.json` (+ raw dump): drift −945 ppm / 83 ms residual (headless, quantized), **two-context divergence 18.7 ms / 8 s**, baseLatency 10 ms, rAF 0 late notes vs setInterval 1, conversion error 0, duplicates 0 |

## Strongest results (analysis vs experiment)

1. **[EXPERIMENT]** Exactly-once bounded lookahead against exact rational
   time: half-open window cursor + two-pass fail-closed validation; overlapping
   ticks, dense windows, bad notes and tempo changes all verified against
   hand-derived oracles; deterministic traces byte-identical; `stop()` leaves
   zero active engine nodes (the register's acceptance words, tested).
2. **[EXPERIMENT]** Tempo changes are exact data: 120→60 bpm continuity and
   round trips exact across segments (0 oracle differences); pause/resume/
   seek/setTempoMap preserve the musical position exactly and reschedule
   cleanly on the audio clock.
3. **[EXPERIMENT]** The measured structural hazards are real: two
   AudioContexts diverged 18.7 ms in 8 s (one engine per document is
   mandatory), and the host↔audio gap is quantized (render quanta 21.3 ms) —
   visual frames must derive from the audio clock (`av-sync.js`), with
   `estimateDrift` (recovers synthetic +100 ppm exactly) for calibration.
4. **[EXPERIMENT]** rational→audio conversion error 0 s at representable
   onsets (≤ ~1e-13 s analytical worst case): the 10 ms sync question is
   about clocks and lateness, not arithmetic.
5. **[ANALYSIS]** Scheduling vs audition kept strictly apart: no sound was
   played; audible sync remains human dogfood with an output-latency-aware
   measurement plan (RECOMMENDATIONS §human-dogfood).

## Deliverables (all under `research/graphics/round4/`)

`tempo-map.js`, `lookahead-scheduler.js`, `av-sync.js` (+ 27 tests),
`fake-audio-context.js` (deterministic test surface), `measurement/measure.html`
+ `serve.mjs` (real-time harness with delayed-load capture), `emit-artifacts.mjs`,
evidence (`measured-av-sync.json` + raw dump, `lookahead-trace.json`,
`tempo-oracle.json`), FINDINGS / EXPERIMENTS / RECOMMENDATIONS / README.

## Provenance

All code original to this lane (MIT lane conventions). Method references cited
in README (Wilson "A tale of two clocks" 2013; W3C Web Audio 1.1 2026-09-22 WD;
web-audio-api #340). Round-2/round-3 and the `F:\Projects\simon` worktree were
read-only (dependency surface pinned from `exhibit/lib/*.ts`). File mutations
via Threadmoth (10 certificates this round). No paid calls, downloads,
publication, merges, or production edits.

## Limits (honest)

Headless environment (null audio sink: outputLatency 0, quantized clock,
drift figure not a product number); one run per driver strategy; engine
cancellation is stopAll-granular (per-node crossfade is an engine-adapter
concern); pre-origin playback refused; **no audible audition performed**.

## Actionable handoff

- **Antigravity:** adopt the three contracts (RECOMMENDATIONS §1–3); the
  engine note carries both rationals and audio-seconds for direct TS
  adaptation; replace demo per-tick approximate audio with `tick(audioNow)`
  under rAF. Open questions (note shape / delivery format / tempo-map
  ownership) are in RECOMMENDATIONS §open-questions — the Workshop Board
  message is **UNSENT/PENDING** (bridge degraded) and needs relay or a retry.
- **Lucy:** independent acceptance = rerun the 27 tests (or 99 regression) at
  `31fbaf77414c4fdcbcb6b44dae6fb8e5bd1f24a2`, inspect
  `evidence/measured-av-sync.json`, and schedule the listening dogfood +
  real-hardware re-measurement before any audible-sync claim.
