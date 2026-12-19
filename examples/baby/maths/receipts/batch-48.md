# Batch 48 receipt — control generators at the grid edges (`dbee723`)

Routine receipt under the new cadence: filed in the repository only; reaches
issue #4 in the consolidated batch-46–50 update.

Test-only pass (no source change): pins control-signal generator numerical
quality at both grid boundaries.

**Tests:** `tests/baby_maths_control.test.ts` C7, measured from the shipped
modules:

- **Minimal grid:** `steps: 1` → exactly 2 points through `wireOk` (frozen
  record/array/points, strictly increasing `t`, finite `t`/`x`/`envelope`,
  JSON round trip) for LFO, seeded jitter walk and ramp; ramp lands exactly
  on `to = 1`.
- **Maximal grid:** `steps = CONTROL_LIMITS.maxSteps` (4095) → 4096 finite
  points for LFO and jitter walk; seeded walk byte-identical across repeats
  at both edges.
- **Extreme-but-finite `dt`:** `1e-308` records `sampleRateHz` honestly at
  `1e308`; `1e-310` refuses `NON_FINITE` before any record exists.
- **Extreme carrier:** `freqHz = 1e300` at normalised amplitude stays
  finite.
- **Edge refusals hold:** `steps = maxSteps + 1` → `BAD_COUNT`, `dt = 0` →
  `BAD_DT`.

**Evidence (bundle fingerprint `b94e1ea4`, superseding `0d99a379`):**
`controlEdgeGrids` bundles `minPoints 2`, `maxPoints 4096`,
`maxStepsLimit 4095`, `tinyRate 1e308`, `tinyRefusal NON_FINITE`; two
`verify.mjs` gates.

**Checks actually run:** `npm test` **639/639 pass** (was 638);
`verify.mjs` PASS.

Branch `baby/maths-001`, batch commit
`dbee7235128654f411ea603b63a21620b66e5e0e` (remote SHA verified by
`studio_ship`).
