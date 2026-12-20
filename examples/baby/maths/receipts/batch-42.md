# Batch 42 receipt — uniform stage table (`1a89008`)

Routine receipt under the new cadence: filed in the repository only; reaches
issue #4 in the consolidated batch-41–45 update.

Adds `FilterChainStageDescriptor`, `FilterChainFootprint` and
`filterChainFootprint(stages)` to `src/baby/maths/chain.ts`, composing the
shipped `filterChainDcSummary` validation with **no filtering arithmetic of
its own**.

- One frozen `{ index, op, biquadKind?, parameters, dcGain }` descriptor per
  stage; `parameters` echoes every numeric stage field except `sampleRateHz`
  (echoed, not derived); `dcGain` comes from the shipped DC summary stage
  gains.
- Returns frozen `{ kind, stageCount, sampleRateHz, stages }`; stage array,
  every descriptor and every parameters object frozen; deterministic.
- Refusals propagate unchanged from the DC summary (`EMPTY`, `BAD_COUNT`,
  `BAD_INPUT`, stage-parameter `RANGE`).

**Evidence (bundle fingerprint `8f2e94f6`, superseding `0f87ec45`):**
batch-24 chain → `lowpass{cutoffHz=4} dc 1.000000`,
`biquad/lowshelf{cutoffHz=12, q=√½, gainDb=6} dc 1.995262`,
`slewLimit{maxRatePerSecond=16} dc 1.000000`; `sampleRateHz` absent from
every parameters object.

**Tests:** `tests/baby_maths_chain.test.ts` T16 — five-stage mixed chain,
op/index order, parameter echo per kind, `biquadKind` only on biquad stages,
per-stage `dcGain` exact equality with `filterChainDcSummary`, frozen
record/array/descriptors/parameters, determinism, refusal matrix.
`mustExport` and Layer C docs extended; demo adds `chainFootprint` evidence
with two `verify.mjs` gates; README batch-42 section.

**Checks actually run:** `npm test` **632/632 pass** (was 631);
`verify.mjs` PASS.

Branch `baby/maths-001`, batch commit
`1a890088063d56748d232221745e8281f8f48725` (remote SHA verified by
`studio_ship`).
