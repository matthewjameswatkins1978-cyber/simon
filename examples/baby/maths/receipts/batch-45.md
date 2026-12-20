# Batch 45 receipt — band-limit response anchor summary (`1ba9e8e`)

Routine receipt under the new cadence: filed in the repository only; reaches
issue #4 in the consolidated batch-41–45 update.

Adds `BandLimitResponseSummary` and `bandLimitResponseSummary(lowCutoffHz,
highCutoffHz, sampleRateHz)` to `src/baby/maths/filter.ts`, composing shipped
helpers with **no filtering arithmetic of its own**.

- `spanOctaves` from `bandLimitSpanOctaves` (same corner/rate validation);
  gains from `bandLimitGain` at DC (exactly `0`), the geometric centre
  `sqrt(low*high)` and Nyquist; centre magnitude/phase/group-delay triple
  from `bandLimitResponse` (which refuses DC — phase and group delay are
  undefined there — so DC is gain only).
- `centerGain` and `centerMagnitude` come from different shipped helpers and
  agree within `1e-12`, not bit-identically.
- Refusals propagate unchanged as `RANGE`; frozen; deterministic.
- **Honesty note:** the geometric centre is a design parameter (batch 28),
  not a claimed peak of the realised cascade response.

**Evidence (bundle fingerprint `ee8d5712`, superseding `b23aac48`):**
batch-28 design (`4..16 Hz` at `128 Hz`) → `dcGain 0`, centre `8 Hz` gain
`0.728551` (magnitude `0.728551`), Nyquist gain `0.337116`, centre group
delay `1.6189` samples.

**Tests:** `tests/baby_maths_filter.test.ts` T34 — frozen record, span/centre
hand oracles, exact `dcGain === 0`, per-field equality with shipped
`bandLimitGain`/`bandLimitResponse`, gain-vs-magnitude within `1e-12`,
`seconds = samples / rate`, determinism, full `RANGE` matrix, second corner
pair. `mustExport` and Layer C docs extended; demo adds `bandRespSummary`
evidence with two `verify.mjs` gates; README batch-45 section.

**Checks actually run:** `npm test` **635/635 pass** (was 634);
`verify.mjs` PASS.

Branch `baby/maths-001`, batch commit
`1ba9e8e9df1a2b7cf1e783ab5631db090ada0487` (remote SHA verified by
`studio_ship`).
