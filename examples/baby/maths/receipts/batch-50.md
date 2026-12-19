# Batch 50 receipt — biquadControl on the minimal grid (`8b2996b`)

Routine receipt under the new cadence: filed in the repository only; reaches
issue #4 in the consolidated batch-46–50 update.

Test-only pass (no source change): completes minimal-grid control-filter
coverage with the biquad family, the one family not exercised in batch 49.

**Tests:** `tests/baby_maths_biquad.test.ts` T33, measured from the shipped
modules:

- **Wire honesty on 2 points:** exactly 2 finite points (`t`/`x`/
  `envelope`), frozen record **and** frozen control array with points **not**
  frozen (batch-18 contract, distinct from the other four families),
  preserved kind/precision/rate, generator suffix
  `lfo + biquad:lowpass2@4Hz Q0.7071067811865476`, non-empty method line,
  identical JSON round trip, envelope preserved point for point.
- **Edge parameters on two points:** `lowpass2 63.999 Hz q=32` and
  `peaking 1e-4 Hz q=32 +36 dB` stay finite with their own suffixes.
- **Determinism** at the edge; refusals fire on the minimal grid (Nyquist
  cutoff and `q = 33` → `RANGE`, `gainDb` on non-gain kind → `BAD_INPUT`).

**Evidence (bundle fingerprint `ce953b7f`, superseding `9d15b244`):**
`controlMinimalGrid` gains `biquadFinite`, `biquadGenerator`,
`biquadPointNotFrozen`; two additional `verify.mjs` gates.

**Checks actually run:** `npm test` **641/641 pass** (was 640);
`verify.mjs` PASS.

Branch `baby/maths-001`, batch commit
`8b2996b48598aa1064d7dfe3bd35305509a8ff93` (remote SHA verified by
`studio_ship`).
