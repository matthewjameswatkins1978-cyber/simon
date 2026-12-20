# SIMON-BABY-INTEGRATE-003 — Gate Closure & Stage C Batch 1 Receipt

**Commission:** `SIMON-BABY-INTEGRATE-003`  
**Branch:** `creative/baby-collection`  
**Previous integrated baseline:** `8e7248c4c9465a40e55ed1acc7cfa8eced62e3fd`  
**Clean integrated implementation SHA:** `70c3796a4494c79ea81640476a9bd79905c5b2d5`  
**Merged specialist commits (`--no-ff`):**
- `origin/baby/connect-001`: `e00c656a6bcc8881ed2c49b6849ef6a610383b44` (`connectBundleSection` helper & causality tests)
- `origin/baby/graphics-001`: `7ef5cb55068f1373faa2faed0a4454c03953b2d7d` (`eyes.ts` & graphics recipe updates)

---

## 1. Closure of Residual Acceptance Gates (`#issuecomment-7860521974`)

### I03 Residual — Host Execution Boundary, Entropy & Queue Semantics
- **Secure host entropy (`src/baby/shared/contracts.ts`):** Removed the `Date.now() / Math.random()` fallback from `generateUnpredictableSecret()`. When `globalThis.crypto?.getRandomValues` is unavailable, `new MediaHandleRegistry()` throws `HANDLE_ENTROPY_UNAVAILABLE` unless an explicit non-empty `sessionSecret` is provided; invalid `sessionSecret` throws `INVALID_HANDLE_REGISTRY_CONFIG`.
- **Canonicalization across all routes (`src/baby/connect/execute.ts`):**
  - Added `validateMediaHandlesContext()` before step 0 (`HANDLE_REFUSED` on malformed `sessionId` or `registry`).
  - Per-node input gathering now validates and canonicalizes media handles arriving from **all** routes — including wired upstream kernel outputs, queued events, external inputs, and defaults — before invoking any kernel or host kernel. Non-handle values on `audio_ref`/`raster_ref` ports are refused with `HANDLE_REFUSED`.
- **Ordered non-timed queue documentation (`src/baby/connect/execute.ts`):** Explicitly documented in the module header and `ExecuteRequest.events` that `events` feeds are ordered non-timed queues (sorted deterministically by `(time, priority, sourceNodeId, eventIndex)` and popped one item per step, not timestamp-synchronous delivery).
- **Deterministic analysis bundle:** Removed live `wavHandleId` / `pngHandleId` from `examples/baby/harmonic_engraving/out/analysis_bundle.json`; repeated `generate.mjs` runs produce identical SHA-256 (`4AC81FFD784D0BEDE108DE390CB0E8F7A5A1C677A3BDA88E7BE3143298B5C7F8`).

### I01 Residual — Distinct Versioned Manifest & True Portable Replay
- **Distinct adapter manifest (`examples/baby/harmonic_engraving/pipeline.mjs`):** Replaced altered-ID/name-hash contracts with `HARMONIC_ENGRAVING_MANIFEST` (`baby.demo.harmonic_engraving.maths_osc_adapter`, `baby.demo.harmonic_engraving.sound_brightness_adapter`, `baby.demo.harmonic_engraving.graphics_tone_adapter`), hashing canonical port schemas, parameter schemas, and upstream component digests.
- **Self-contained replay (`renderHarmonicEngravingFromCartridge` & `examples/baby/harmonic_engraving/replay.mjs`):** Replays strictly from a saved cartridge JSON string (persisted `seed`, `timebase`, `render.steps`, and node `params`) with zero outer in-memory state. Verified in-process and via fresh-process `node examples/baby/harmonic_engraving/replay.mjs`.
- **Honest storyboard labeling:** The 8 sampled 1-second interval SVG frames are explicitly labeled `samplingMode: "storyboard_1s_interval_8_of_192_frames"` rather than 24 fps rendered video.

---

## 2. Observed Qualification Evidence

- **`npm test`**: `531 / 531` passed, `0` failed, `0` skipped.
- **`node dist/src/cli.js doctor`**: `ok: true`, `modulesChecked: 14`, `symbolsChecked: 164`, `examplesChecked: 0`, `issues: []`.
- **`node dist/src/cli.js test examples/tests/creative_suite.json --seed 42`**: `5 / 5` passed (`45 ms`).
- **`npm run bench`**:
  - `embedded`: `44,220 B` gzip (`37,776 B` brotli)
  - `runtime`: `47,767 B` gzip (`40,715 B` brotli)
  - `coreHost`: `54,552 B` gzip (`46,365 B` brotli)
  - `cartridgeTooling`: `53,130 B` gzip (`45,048 B` brotli)
- **`generate.mjs` determinism (`seed = 42`)**: Two consecutive runs produced identical `analysis_bundle.json` SHA-256 (`4AC81FFD784D0BEDE108DE390CB0E8F7A5A1C677A3BDA88E7BE3143298B5C7F8`).
- **Fresh-process `replay.mjs` (`harmonic_engraving.cartridge.json`)**:
  - `traceHash`: `b9cfc8c309d8c4fe955b3e5bc56384833595ac4cfb2ccecc64cb416fe8f56bf3`
  - `wavSha256`: `10ea3184e3f1c8aea580abb56f2d3f6ad93b3e9b8e9d0ac3f65bff3a896afa45`
  - `midiSha256`: `c90d29ead9215bee33433ca2955f74f9d8f1e35660026fd675a7c5bf4ce2bdbe`
  - `heroSvgSha256`: `b544f7eb3c8200a5106bfe561e4ef55d55c01a31ec17bf826a169c252cbdcb49`
  - `pngSha256`: `065f169339bec638552f648484fe7a70da79561e6ebdb16a37cb1092fde7ee71`
  - `storyboardFrames`: 8 frames (`frameIndex` `0, 24, 48, 72, 96, 120, 144, 168`) matching primary SHA-256s; 4 component pins verified.

---

## 3. Stage C Batch 1 — Specialist Coordination Plan

With both residual gates closed and verified, Stage C Batch 1 proceeds in parallel under the standing commissions (`creative/baby-collection` @ `70c3796a4494c79ea81640476a9bd79905c5b2d5`):

- **Pi Music (`baby/sound-001`):** Longer original groove (intentional phrasing, bassline, drum character, and 12-bit sampler manipulation) usable as a portable Baby Sound + Connect instrument.
- **Pi Graphics (`baby/graphics-001`):** Distinctive editable record-sleeve / editorial illustration recipe and synchronised frame rendering driven by musical & mathematical signals.
- **Pi Mathematics (`baby/maths-001`):** Reusable mathematical controls (envelopes, attractors/fields, rhythmic/harmonic ratios) that cleanly drive both Sound and Graphics.
- **Pi Logic (`baby/connect-001`):** Approachable project creation, patching, and fresh-process reopening workflow (and timestamped event scheduling if needed beyond ordered non-timed queues).
