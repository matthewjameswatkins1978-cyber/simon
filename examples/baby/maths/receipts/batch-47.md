# Batch 47 receipt — extreme step responses across the family (`232ba36`)

Routine receipt under the new cadence: filed in the repository only; reaches
issue #4 in the consolidated batch-46–50 update.

Test-only pass (no source change): pins the step-response family at its
parameter edges — fast sections measure, slow sections refuse honestly
inside the window.

**Tests:** `tests/baby_maths_biquad.test.ts` T32 and
`tests/baby_maths_filter.test.ts` T35, all values measured from the shipped
modules:

- **Fast, near-Nyquist sections measure:** `lowpass2` at `63.999 Hz`,
  `q = 32` → `finalValue` equal to shipped DC gain within `1e-12`, rise in
  `(0, 2)` samples, settling in `[1, 5]`, overshoot in `[0, 0.01)` (measured
  `1.38e-6`), `monotone = false`; `-36 dB` lowshelf settles at `10^(-36/20)`
  (equal to shipped `biquadGain(0)`); `+36 dB` peaking at unity DC;
  one-pole and asym fast cases rise `(0, 2)` / settle `[1, 5]`.
- **Slow sections refuse honestly:** `1e-4 Hz` cutoffs (biquad, one-pole,
  asym attack) and `1e-6 per second` slew refuse `RANGE` — the 512-sample
  window cannot reach 10% of `finalValue`.
- **Slew at `1e9 per second`:** one-sample ramp — rise exactly `0.8` samples
  (within `1e-12`), `riseTimeSeconds = riseTimeSamples / 128`, settling `1`,
  peak at sample `1` value `1`, zero overshoot, monotone.
- Window/spec refusals hold at the extremes; determinism pinned.

**Evidence (bundle fingerprint `0d99a379`, superseding `f19d5dcb`):**
`extremeStepResponses` bundles fast rise/overshoot values and four `RANGE`
refusal codes; two `verify.mjs` gates.

**Checks actually run:** `npm test` **638/638 pass** (was 636);
`verify.mjs` PASS.

**Issue #4 scan:** 143 comments — new Pi Graphics delta report
(`7867040712`, their artwork lane through `cfd26bc`); no maths-lane impact,
cartridge `0e3e3d21` still unvalidated.

Branch `baby/maths-001`, batch commit
`232ba36d35fd4cbb5ec97ebefca1a2f9952c0b58` (remote SHA verified by
`studio_ship`).
