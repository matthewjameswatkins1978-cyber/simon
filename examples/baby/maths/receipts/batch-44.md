# Batch 44 receipt — control-path run summary (`5787a78`)

Routine receipt under the new cadence: filed in the repository only; reaches
issue #4 in the consolidated batch-41–45 update.

Adds `FilterChainControlSummary` and `filterChainControlSummary(signal,
stages)` to `src/baby/maths/chain.ts` — a pure field projection of shipped
`filterChainControl` with **no filtering arithmetic of its own**.

- Reports frozen `{ kind: "filterChainControlSummary", stageCount,
  sampleRateHz, pointCount, generator, method }`: the chain-suffixed
  generator identity and full chained method string, without the filtered x
  values.
- Refusals propagate unchanged from `filterChainControl`; deterministic.
- **Contract nuance pinned by tests:** control-path stage rates come from the
  grid unless a stage states its own (batch-20 contract), so missing or
  mismatched stage `sampleRateHz` are **not** refusals here, unlike the
  sample path; the summary reports the grid rate.

**Evidence (bundle fingerprint `b23aac48`, superseding `4233d8f5`):**
§9r chain (`bandLimit 2..24 Hz`, `asymSmooth 2/12 Hz`, `slewLimit 24/s` on
the seeded jitter walk) → `stageCount 3`, `pointCount 33` at `128 Hz`,
generator `jitter-walk + bandLimit:2..24Hz + asymSmooth:2/12Hz +
slewLimit:24/s`, method prefix `filter chain (3 stages in order; …)`.

**Tests:** `tests/baby_maths_chain.test.ts` T17 — every field exactly equal
to the shipped run's own shape, frozen record, determinism, refusal matrix
(empty stages `EMPTY`, unknown op `BAD_INPUT`, cutoff bounds `RANGE`, empty
control record `EMPTY`), grid-derived-rate acceptance. `mustExport` and
Layer C docs extended; demo adds `chainControlSummary` evidence with two
`verify.mjs` gates; README batch-44 section.

**Checks actually run:** `npm test` **634/634 pass** (was 633);
`verify.mjs` PASS.

Branch `baby/maths-001`, batch commit
`5787a78b6637e52986460b08fd39a1877d620e87` (remote SHA verified by
`studio_ship`).
