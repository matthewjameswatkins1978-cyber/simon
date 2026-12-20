# Batch 40 receipt — biquad extreme Q/cutoff numerics (`ef41707`)

Posted to issue #4 as comment `7866357442` (before the cadence change).

Numerical-quality pass on the two-pole section at extreme Q and cutoff.

- **Source (`src/baby/maths/biquad.ts`):** RBJ numerators now evaluate
  `1 - cos w0` / `1 + cos w0` through half-angle identities (`2sin²(w0/2)` /
  `2cos²(w0/2)`), with `cos w0` as `1 - 2sin²(w0/2)`, so the central
  coefficient no longer cancels to 0 where `Math.cos(w0)` rounds to 1.
  Degenerate guard tests the half-angle term with an honest message. Shelf
  formulas keep their published RBJ shape — a `d = 1 - cos w0` rewrite
  measured no anchor improvement and was **reverted** before shipping.
- **Measured effect:** `lowpass2` at cutoff `1e-6 Hz`, `q = √½`: normalised
  `b0` matches the half-angle closed form `sin²(w0/2)/(1 + α)` exactly
  (pinned `< 1e-9`); the plain `1 - cos(w0)` path is ~1.4% off there. Below
  the old cancellation edge (~`3e-7 Hz` @128 Hz) cutoffs are now refused by
  the z-plane stability check — still `RANGE`, still before any coefficient
  escapes.

**Tests:** `tests/baby_maths_biquad.test.ts` T31 — extreme-grid finiteness
(8 kinds × fc `{1e-4, 0.5, 63.999}` × q `0.01…32`), every non-refusing probe
finite, phase-normalised and delay-consistent, refusals limited to documented
zero-numerator `RANGE`; explicit refusal table at `fc 0.5`, `q 32`;
shelf/peaking DC/Nyquist anchors within `1e-3` (measured worst `8.46e-5`,
highshelf `-36 dB`, `fc 1e-4`, `q 0.04`); tiny-cutoff numerator accuracy;
determinism.

**Evidence (bundle fingerprint `2084f264`, superseding `f4ce79e4`):**
`biquadExtremeNumerics` with `tinyRel = 0`, `anchorWorstRel = 8.46e-5` plus
witness, four documented `RANGE` refusal codes; two `verify.mjs` gates.

**Checks actually run:** `npm test` **630/630 pass** (was 629);
`verify.mjs` PASS; remote push verified.

Branch `baby/maths-001`, remote-verified
`ef41707ca3b148284860141c48b9486179eee4da`.
