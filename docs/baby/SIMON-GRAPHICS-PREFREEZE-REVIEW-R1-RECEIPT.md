# SIMON-GRAPHICS-PREFREEZE-REVIEW-R1 — boundary repair receipt

Assignment: `LUCY-SIMON-GRAPHICS-PREFREEZE-REVIEW-R1-20261224` (jobId
`SIMON-GRAPHICS-PREFREEZE-REVIEW-R1`, attempt 1). Branch: `baby/graphics-prefreeze-001`
(prior pushed head `61e8f6621345b00c1a6cc2874ce259803699a2fd`, tested implementation
`1722f2b2c61080ded881e1853daca950a3ff5b50`). No R1 `baby/graphics-001` (`3b11709…`),
integration, Maths or shared files touched; no merge/release.

Tested implementation pin: **`228620f38a9d23b4dca98d855c9b5cf0e30f6e24`** (repair commit;
this receipt is a separate documentation commit).

## F01 — style gate own-enum check

`parseStyle` in `src/baby/graphics/material.ts` now uses an explicit enum check
(`raw === "laminar" | "plume" | "caustic"`), never `in` on the frozen palette object.
Inherited object names (`constructor`, `toString`, `__proto__`) now fail closed with
structured `DataBoundaryError("INVALID_ARGUMENT", "...style must be one of laminar, plume, caustic")`
for both `gfx.material_liquid_light` and `gfx.material_trails_scene`.

Test corrected/enhanced: the previous unknown-style assertion passed a scene instead of a
field; it now uses a valid material field and checks the `style` message. New regression
test covers all three inherited names on both renderers with valid field/trails state.

## F02 — sparse gesture/history arrays

- `parseGestures` now explicitly rejects sparse array holes (`i in raw` check) with
  structured `INVALID_ARGUMENT` before mapping; no hole can become `undefined` in the
  injection loop or raw TypeError.
- `assertHistory` now explicitly rejects sparse `frames` holes with structured
  `INVALID_ARGUMENT` before mapping; no holes can turn into JSON `null` on export/import.
- Tests cover sparse gestures (hole at index 0/1), sparse history through
  `materialHistoryPush`, `materialHistoryReset`, `materialCheckpointCreate`, and a
  `[null]` history frame through `materialCheckpointImport` (structured refusal, never raw
  TypeError).
- Dense valid inputs are unchanged: re-running the demo reproduced identical state SVG
  hashes, feedback/composite SVG and checkpoint roundtrip; only noisy timing fields change
  when regenerated, so the previously committed evidence JSON was retained.

## F03 — pure evaluator fuel/resource accounting

Material functions are wrapped at the `PureFnContract.impl` boundary with a meter adapter
using the existing `PureFnContext.burnFuel`/`alloc` hooks (no shared ABI/core edits):

- fuel/alloc proportional to cells / frames / emitted elements / JSON text length:
  field create `~cells*3`, step `~cells*6 + gestures`, alloc `4+cells*4`; trails
  create/reset `~cells`, step `~cells*3`; history create/push/reset proportional to
  `cells*4*(1+frames)`; liquid/trails scenes proportional to emitted circles (<=400);
  control descriptors proportional to 5; checkpoint export/import proportional to
  JSON length and state cells/frames.
- Repeated expensive material calls now stack against the evaluator's existing `maxFuel`
  and `maxAllocations` budgets and stop with `FUEL_EXHAUSTED`/`ALLOCATION_LIMIT`, while one
  call remains bounded by fixed caps. Direct TS exports remain pure and bypass the
  evaluator meter by design; interpreter calls always receive the meter context. A unit
  test checks the meter callbacks receive proportional fuel/alloc and that legacy
  lightweight ctx stubs remain safe.
- Documented in `docs/baby/MATERIAL-FIELD-AND-TEMPORAL-SEAM.md` §8. No shared ABI change
  was required.

## Docs counts

Feature doc `MATERIAL-FIELD-AND-TEMPORAL-SEAM.md` stale counts corrected to observed
**605/605** full suite and **16/16** targeted material tests (plus F03/review sections).

## Observed evidence at `228620f`

- `npm test` -> **605/605 pass**, 0 fail/skip (23,983 ms).
- `node --test dist/tests/baby_graphics_material.test.js` -> **16/16 pass**.
- `node examples/baby/graphics/material-liquid-light.mjs` -> 3 distinct state SVGs,
  feedback 15 steps/history 4, checkpoint roundtrip/restore identical; state SVG hashes
  unchanged from `1722f2b`.
- No changes to R1 `baby/graphics-001` (`3b11709…` unchanged), integration, Maths or other
  owners; zero runtime dependencies preserved; no new features/scope.

## Remaining notes

- F03 metering is post-work within the bounded per-call caps and uses existing evaluator
  budgets; direct TS callers outside the evaluator are intentionally unmetered, matching
  existing pure-library convention.
- No further deferred extras changed from the pre-freeze receipt (reaction-diffusion,
  mask/blend ABI, refraction/sediment, real-time host integration deferred; host owns
  clocks/display/physical safety).
