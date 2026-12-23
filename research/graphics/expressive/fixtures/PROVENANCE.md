# Fixture provenance

## `shared-control-bundle.json`

- **Origin:** mathematics peer lane `SIMON-EXPRESSIVE-MATHS-001`
  (`F:\Projects\simon-expressive-mathematics`, branch
  `research/expressive-maths-001`, committed/tested revision
  `2ccdbbc5c249597bedddf7583a121db37a7b73ab`).
- **Source path:** `research/mathematics/expressive/artifacts/counterpoint-bundle.json`.
- **Copy:** exact byte copy into this graphics worktree; no edits.
- **SHA-256:** `0a1a4af80e06f8ca85774b5c8885d711deba455cde00f8cca6251cacabd72ef`.
- **Size:** 504,499 bytes pretty-printed JSON; compact structural size 260,954 B.
- **Schema:** `simon.expressive.control-bundle.v1`, seed 2026, 8 s, 60 Hz,
  84 BPM, totalBeats 8, 5 sparse rational events, grouped channels
  (`gesture.{x,velocity}`, `memory.{x,y,retention}`, `drift` leaf signal,
  `phase.{x,y}`) with 481 points per leaf.
- **Validation here:** `validateControlBundle` checks every nested leaf and the
  event ordering; `artifacts/shared/third-instrument.json` records the hash.

## `local-control-bundle.json`

- **Origin:** generated deterministically by
  `research/graphics/expressive/lib/studies.js` (`localFixtureBundle()`) and
  written by `generate.mjs`.
- **Purpose:** standalone 20 s Counterpoint study (20 s, 60 Hz, 96 BPM, 32
  beats, 5 + 16 + 9 sparse rational events).
- **Shape:** flattened channels (each channel is a leaf signal) — intentionally
  different from the grouped shared fixture; both resolve under
  `channelSignal`/`validateControlBundle`. Mentioned in THIRD-INSTRUMENT.md so
  the contract drift is explicit.
- **Deterministic:** same bytes on every run (hash recorded in
  `artifacts/measurements.json` / reproduction log; no wall clock).
