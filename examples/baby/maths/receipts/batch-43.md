# Batch 43 receipt — band-limit time-design summary (`65aef1c`)

Routine receipt under the new cadence: filed in the repository only; reaches
issue #4 in the consolidated batch-41–45 update.

Adds `BandLimitTimeDesign` and `bandLimitTimeDesign(lowCutoffHz,
highCutoffHz, sampleRateHz)` to `src/baby/maths/filter.ts`, composing shipped
helpers with **no filtering arithmetic of its own**.

- `spanOctaves` from `bandLimitSpanOctaves` (validates both corners in
  `(0, Nyquist)`, `low < high`, finite positive rate); one frozen
  `OnePoleTimeDesign` per corner from `onePoleTimeDesign`.
- Returns frozen `{ kind, lowCutoffHz, highCutoffHz, spanOctaves,
  sampleRateHz, lowCorner, highCorner }`; nested corners frozen;
  deterministic; refusals propagate unchanged as `RANGE`.
- **Honesty note:** corners designed independently — the cascade's realised
  crossover is not claimed (measured response stays in `bandLimitResponse`).

**Evidence (bundle fingerprint `4233d8f5`, superseding `8f2e94f6`):**
batch-28 design (`4..16 Hz` at `128 Hz`) → `spanOctaves 2`, low corner
`tau 39.789 ms` / `rise 87.425 ms`, high corner `tau 9.947 ms` /
`rise 21.856 ms`, low corner strictly slower.

**Tests:** `tests/baby_maths_filter.test.ts` T33 — frozen record/nested,
span equality with shipped helper and hand `log2(16/4)`, nested equality with
`onePoleTimeDesign`, hand `tau`/`rise`/`settling` closed forms, Nyquist
fractions, ordering, determinism, full `RANGE` matrix. `mustExport` and
Layer C docs extended; demo adds `bandTimeDesign` evidence with two
`verify.mjs` gates; README batch-43 section.

**Checks actually run:** `npm test` **633/633 pass** (was 632);
`verify.mjs` PASS.

Branch `baby/maths-001`, batch commit
`65aef1cebcb3c06708c9dde7fab8238d1fee2b5c` (remote SHA verified by
`studio_ship`).
