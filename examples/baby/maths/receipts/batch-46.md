# Batch 46 receipt — numerical quality at extreme chain stage parameters (`c6c92b7`)

Routine receipt under the new cadence: filed in the repository only; reaches
issue #4 in the consolidated batch-46–50 update.

Test-only pass (no source change): pins how the chain helpers behave when
every stage sits at its documented parameter edge — cutoffs `1e-4`/`63.999`
Hz at 128 Hz, `q` `0.01`/`32`, gains `±36 dB`, slew rates `1e-6`/`1e9` per
second, extreme asym corners, and the 16-stage cap with maximum shelf gains.

**Tests:** `tests/baby_maths_chain.test.ts` T18 —

- **Sample path:** 12-stage extreme chain over a bounded sinusoid → frozen
  64-value finite array, deterministic; alternating `±1.7e308` refuses
  `RANGE` at sample 1 (batch-11 per-sample guard on the chain path).
- **Control path:** extreme stages keep every control x finite and preserve
  the envelope exactly, point for point.
- **Response:** LTI extreme chain at interior 8 Hz finite, phase in
  `(-π, π]`, `groupDelaySeconds = groupDelaySamples / 128` exactly;
  documented vanishing-numerator refusals fire at DC and Nyquist.
- **Step:** slow extreme chain (`1e-4 Hz` corners) refuses `RANGE` honestly
  (512-sample window cannot reach 10% of the DC product) while its DC
  summary stays finite; near-Nyquist chain measures with `finalValue`
  exactly equal to the shipped DC product, rise `< 5` samples, settling in
  `[1, 10]`, overshoot in `[0, 0.1)`.
- **DC product:** 16 stacked `+36 dB` lowshelves → finite
  `chainDcGain = 6.310e28`.

**Evidence (bundle fingerprint `f19d5dcb`, superseding `ee8d5712`):**
`chainExtremeNumerics` bundles finiteness flags, the `RANGE` slow-step
refusal, `fastStepFinalEqualsDc`, and the 16-shelf DC gain; two `verify.mjs`
gates.

**Checks actually run:** `npm test` **636/636 pass** (was 635);
`verify.mjs` PASS.

Branch `baby/maths-001`, batch commit
`c6c92b79a553691ce9247165356850f26c732e65` (remote SHA verified by
`studio_ship`).
