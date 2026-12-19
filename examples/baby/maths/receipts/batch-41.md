# Batch 41 receipt — one-call chain analysis (`3ee40e6`)

Routine receipt under the new cadence: filed in the repository only; reaches
issue #4 in the consolidated batch-41–45 update.

Adds `FilterChainAnalysis` and `filterChainAnalysis(freqsHz, stages,
maxSamples = 512)` to `src/baby/maths/chain.ts`, a frozen one-call
composition of the shipped chain analyses with **no filtering arithmetic of
its own**.

- Validates the stage list through shipped `filterChainDcSummary`, reports
  shipped `FilterChainCapabilities`, then runs `filterChainFrequencySummary`
  only when `supportsResponse` (all-LTI) and `filterChainStepResponse` only
  when `supportsStepResponse` (nonzero DC); the other field is `null`.
- Returns frozen `{ kind, stageCount, sampleRateHz, capabilities, dcSummary,
  frequencySummary, stepResponse }`; nested records frozen; deterministic.
- **Capability-first parameter semantics:** `freqsHz` validated only when the
  frequency summary runs, `maxSamples` only when the step runs; parameters
  for skipped analyses are ignored (documented and tested). Stage list/rate/
  stage-parameter refusals always propagate from the DC summary first.

**Evidence (bundle fingerprint `0f87ec45`, superseding `2084f264`):**
time-varying batch-24 chain → `frequencySummary null`, step final
`1.995262...` = `dcSummary.chainDcGain`; all-LTI highpass chain → 3 frequency
points, `stepResponse null`, `dcGain 0`.

**Tests:** `tests/baby_maths_chain.test.ts` T15 — both capability branches
(both run / step-only / frequency-only), frozen nested records, exact equality
with shipped helpers, capability-first parameter semantics, stage-list
refusals, determinism. `mustExport` and Layer C docs extended; demo adds
`chainAnalysis` evidence with two `verify.mjs` gates; README batch-41 section.

**Checks actually run:** `npm test` **631/631 pass** (was 630);
`verify.mjs` PASS.

Branch `baby/maths-001`, batch commit `3ee40e6f4ace19e2a1ead6a558e09df3277f3787` (remote SHA verified by `studio_ship`).
