# SIMON-02-R1-GRAPHICS — targeted repair receipt (R1-F02 / R1-F03)

Assignment: `LUCY-SIMON-02-R1-GRAPHICS-20261224` (jobId `SIMON-02-R1-GRAPHICS`, attempt 1).
Branch: `baby/graphics-001`; previous tested head `35b3a95e1fd662e498e562996fe6353145d46249`
(reference base for this slice). Worktree verified clean before edits; no branch switch,
no artwork/feature expansion, no Maths/Connect/shared edits, no new dependencies.

Tested implementation pin: **`f96205cff3ba7e805faf9e9c625bb3cb66d53aa6`**
(this receipt is a separate documentation commit).

## 1. R1-F02 admission parity (Graphics envelope adapter)

Reviewed Lucy independent-review witness set against Graphics live adapter
(`gfx.live_envelope_values` in `src/baby/graphics/live.ts`) and agreed with Connect's
current R1 repair constants (`LIVE_ENVELOPE_LIMITS` in Connect
`live-envelope.ts`) and Sound `validateRealtimeEvent` limits.

Changed in `f96205c`:

- Added exported `LIVE_ENVELOPE_LIMITS` mirror in Graphics (structural adapter keeps
  no Connect import boundary):
  - `maxSourceIdLength: 128`
  - `maxIdLength: 128`
  - `maxPriorityMagnitude: 1e6`
  - `maxBlockFrames: 8192` (`offsetInBlock`)
  - `maxStaleAfterFrames: 480000`
- Consumed named `parameter` events now validate:
  - `sourceId` non-empty string, length <= 128
  - optional `id` string length <= 128
  - optional `offsetInBlock` non-negative safe integer <= 8192
  - optional `staleAfterFrames` non-negative safe integer <= 480000
  - optional `priority` finite number with magnitude <= 1e6 (signed allowed)
  - optional `arrivalOrder` signed safe integer
  - `epoch` optional non-negative safe integer; highest-epoch filtering retained
  - `target` 1..256 chars; `key` absent when target present; `value` finite
- Non-parameter/control kinds (including valid `mute` with `target`) and key-addressed
  parameter events remain ignored; Connect owns their full validation and mute state.
- Staleness default `4800` frames remains host/Connect-owned: Graphics has no clock and
  does not age-filter.

Malformed witness results (now all structured `INVALID_ARGUMENT` refusals):
`sourceId:""`, `sourceId` length 129, `id:"x".repeat(1024)`, `id:7`,
`staleAfterFrames:-1`, `staleAfterFrames:480001`, `staleAfterFrames:1.5`,
`priority:1e12`, `priority:-1e12`, `offsetInBlock:8193`, `offsetInBlock:-1`,
`offsetInBlock:1.5`, `arrivalOrder:1.5`, `target:""`, target length 257, non-finite value.

Valid boundaries accepted: `sourceId` 128 chars, `id` 128 chars, `offsetInBlock:8192`,
`staleAfterFrames:480000`, `priority:±1e6`, `arrivalOrder:-5`, `value:-1.5`.

## 2. R1-F03 lossless signed envelope projection

Graphics consumes JSON wire envelopes directly (no SIMON numeric absence sentinel in
`gfx.live_envelope_values`), so signed presence is inherently lossless:

- `value:-1` (base review witness `target:"sound.pan", value:-1`) extracts as
  `{"id":"sound.pan","value":-1}` — not dropped or mistaken for absence.
- Signed `priority:-1` and `arrivalOrder:-1` round-trip and participate in Connect's
  comparator: `priority:-1` sorts before `0`; `arrivalOrder:-1` wins the same
  offset/priority/seq tiebreak before `1`.
- Graphics normalized bindings still enforce `[0,1]` at `gfx.live_scene_apply`:
  a `value:-1` envelope for `graphics.element.0.opacity` is extracted losslessly and then
  refused at apply with `INVALID_ARGUMENT` ("finite number in [0,1]") — no silent clamp.
- Explicit absence remains absent keys (no sentinel collision); optional field absence
  behavior unchanged from `35b3a95`.

## 3. Fixture and cross-framework parity

- Connect canonical fixture `tests/fixtures/live-envelope-v1-fixture.json` is unchanged
  from `baf9954` through Connect `0f49867` / local `8314301`; 19 envelopes all pass Connect
  `validateLiveEnvelope` (`null`) and Graphics extraction returns
  `[{"id":"sound.cutoff","value":0.75}]` (same as prior review).
- Inline equivalent canonical cases in `tests/baby_graphics_live.test.ts` now include
  both adversarial R1-F02 witnesses and valid signed/boundary R1-F03 witnesses, so parity
  stays regression-pinned without adding a duplicate fixture file to the Graphics branch.
- Coordination: message sent to Connect (`SIMON-02-CONNECT-REVIEW-R1`) and Mummy;
  Limits mirror Connect's current `LIVE_ENVELOPE_LIMITS` + Sound validator bounds. Connect's
  R1 pin was not yet pushed at the time this Graphics implementation slice was tested; if
  Connect's final limits/fixture differ, Graphics constant mirror and inline cases are the
  single place to update.

## 4. Evidence at `f96205c`

- `npm test` → **589/589 pass**, 0 fail/skip (26,454 ms).
- `node --test dist/tests/baby_graphics_live.test.js dist/tests/baby_graphics_contribution.test.js`
  → **21/21 pass** (includes new R1-F02/F03 test; all 10 examples execute in real Simon).
- `node examples/baby/graphics/live-bindings-demo.mjs` → deterministic replay, freeze,
  blackout, restore all true.
- Existing 118-operation catalogue, 8 recipes, named edits, freeze/blackout replay and
  `gfx.live_*` descriptors preserved; no new ops/art/deps.

## 5. Remaining risks

1. Resolved — final Connect R1 pin `0ccf68ae564a17cc69a7a2481e2ba03e58b3c906` confirmed the
   exact mirrored limits and unchanged fixture (see §6); no Graphics code change was needed.
2. Graphics adapter validates only consumed named `parameter` events; other kinds remain
   Connect validation authority (including `mute` target ignored).
3. Host staleness policy (default 4800 frames) is not applied here by design; caller /
   Connect `LiveEnvelopeSourceGate` owns it.
4. Mirror constants are a structural-boundary duplicate of Connect/Sound limits; a future
   shared cross-framework constant could consolidate them without changing behavior.

## 6. Final Connect R1 pin confirmation (post-test verification)

Connect published final R1 pin `0ccf68ae564a17cc69a7a2481e2ba03e58b3c906`
(`baby/connect-001`, pushed, Connect npm test 620/620). Verified read-only against that
pin's build and fixture:

- Graphics `LIVE_ENVELOPE_LIMITS` equals Connect `LIVE_ENVELOPE_LIMITS` exactly:
  `{maxSourceIdLength:128, maxIdLength:128, maxPriorityMagnitude:1000000,
  maxBlockFrames:8192, maxStaleAfterFrames:480000}`.
- Canonical fixture blob is unchanged (`ea662be1a40c9bf27d6dcb68c20836b8d7a444df` at both
  `baf9954` and `0ccf68a`), 19 envelopes, 0 validation failures, Graphics extraction
  `[{"id":"sound.cutoff","value":0.75}]`.
- Connect confirmed no further limit/fixture changes are planned; inline adversarial/boundary
  cases remain the Graphics-owned regression set. Tested implementation pin remains
  `f96205cff3ba7e805faf9e9c625bb3cb66d53aa6`.
