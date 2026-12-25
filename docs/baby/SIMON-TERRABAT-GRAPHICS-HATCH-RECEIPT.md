# SIMON-TERRABAT-GRAPHICS-HATCH — release-blocker repair receipt

Assignment: `LUCY-SIMON-TERRABAT-GRAPHICS-HATCH-20261225` (jobId
`SIMON-TERRABAT-GRAPHICS-HATCH`, attempt 1), including folded checkpoint delta
`LUCY-SIMON-TERRABAT-GRAPHICS-CHECKPOINT-DELTA-20261225`.

Branch: `baby/graphics-prefreeze-001` (prior head `aa04aa2ca1d5e6b0bf164f2212eb3cf37384a7f8`).
No main/integration/Maths/R1 pin edits (`baby/graphics-001` remains `3b11709…`); no merge/release.

Tested implementation pin: **`b78b8d96fb467a5ebbeb88c73c02ddb79d81555d`** (repair commit;
this receipt is a separate documentation commit).

## 1. TerraBat release blocker — unbounded hatch scan

`src/baby/graphics/element.ts` `hatchPolygon`:

- Rejects degenerate/zero-area/collinear polygons up front with structured
  `DataBoundaryError("INVALID_ARGUMENT", "hatchPolygon.poly must be a non-degenerate polygon with nonzero area")`
  (no even-odd hatch pairs can exist; previously looped until line cap/hang).
- Validates `spacing` finite and > 0 (guards direct helper use; callers also validate).
- Bounds scanlines BEFORE the loop: computes `spanY` and `rawLines = spanY / spacing`;
  non-finite/negative/`> MAX_HATCH_SCANS - 1` values (including subnormal spacing producing
  `Infinity`) throw structured `SIZE_LIMIT` with extent/spacing guidance; then checks
  `lines = floor(rawLines)+1` is a safe integer in `1..MAX_HATCH_SCANS` (`MAX_HATCH_SCANS = 4096`).
- Proportionate work accounting through existing evaluator hooks: optional `meter` arg
  (`PureFnContext`) burns fuel `max(1, lines * polygonEdges)` and allocates
  `2 + edges + min(lines, 500)` before scanning. All five consumers pass their existing
  `ctx`: `gfx.ink_hatch`, `gfx.ink_engrave`, `gfx.ink_mesh`, `gfx.press_woodcut`,
  `gfx.pigment_graphite`. Direct helper callers without meter remain supported.
- Checked other `hatchPolygon` consumers: all five now covered. No other analogous
  division-derived unbounded loop was found in Graphics; `pages.ts` body-line count is a
  fixed ratio bound.

Observed real SIMON calls (check valid; plan returns structured refusal, no timeout needed):

- Degenerate witness
  `gfx.ink_hatch([{x:0,y:0},{x:0,y:50},{x:0,y:100}],0,0,0.000001,1,1)`
  -> check valid, plan `{ok:false, error.code:"INVALID_ARGUMENT", /non-degenerate/}`.
- Valid triangle with spacing `0.000001` -> check valid, plan
  `{ok:false, error.code:"SIZE_LIMIT", /scan budget/}`.
- Direct helper: subnormal `5e-324`, tiny `1e-6`, horizontal collinear all refuse
  structured; exact boundary height 4095 spacing 1 accepted (output capped <=500);
  height 4096 spacing 1 refused SIZE_LIMIT.
- Normal deterministic output unchanged: rectangle 100x100 spacing 10 angle 0 yields the
  same 10 horizontal segments (`y = 5,15,…,95`, `x = 0..100`); normal outputs for all five
  consumers still emit and replay identically.

## 2. Folded checkpoint integrity delta — history count invariant

`src/baby/graphics/material.ts` `assertHistory` now requires
`count >= frames.length` (monotonic total pushes invariant; reset clears both to 0).
Violation throws structured `INVALID_ARGUMENT` naming `count` and expected minimum.

Regression: 4x4 field/trails/history maxFrames=2, one push, checkpoint JSON edited to
`history.count=0` with 1 frame -> direct `gfx.material_checkpoint_import` refuses
`INVALID_ARGUMENT` and a real SIMON check→plan of `gfx.material_checkpoint_import(<tampered JSON>)`
returns structured refusal `count must be >= frames.length`. Valid checkpoint roundtrip
and replay remain byte-identical.

## 3. Observed verification at `b78b8d9`

- `npm test` -> **610/610 pass**, 0 fail/skip (32,290 ms).
- `node --test dist/tests/baby_graphics_terrabat_safety.test.js` -> **5/5 pass**
  (includes real SIMON degenerate/tiny calls, boundary/subnormal checks, normal output
  determinism, consumer coverage, evaluator metering, checkpoint count invariant).
- No wall-time-fragile assertions; no new features/dependencies/ABI changes.

## 4. Remaining notes

- `MAX_HATCH_SCANS = 4096` is an explicit resource bound: very large regions with tiny
  spacing now fail `SIZE_LIMIT` instead of hanging; callers can increase spacing or reduce
  extent. Normal artwork ranges are unaffected.
- No R1 pin/integration/Maths writes; Mummy to be notified with exact tested pin/pushed
  head; no merge or release performed.
