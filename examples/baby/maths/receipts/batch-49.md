# Batch 49 receipt — control filters on the minimal 2-point grid (`08c146e`)

Routine receipt under the new cadence: filed in the repository only; reaches
issue #4 in the consolidated batch-46–50 update.

Test-only pass (no source change): pins every control-filter family on the
smallest admissible grid (`steps: 1` → 2 points) with edge parameters.

**Tests:** `tests/baby_maths_filter.test.ts` T36, measured from the shipped
modules:

- **All four families stay finite and keep the wire:** one-pole, band-limit,
  asym smoothing and slew limiting each return exactly 2 points with finite
  `t`/`x`/`envelope`, frozen record, preserved kind/precision/rate, generator
  stage suffix (`lfo + onePole:lowpass@4Hz`, `lfo + bandLimit:0.0001..63.999Hz`,
  `lfo + asymSmooth:63.999/0.0001Hz`, `lfo + slewLimit:1000000000/s`),
  non-empty method line, identical JSON round trip.
- **Per-family freeze contracts hold at the edge:** one-pole/band-limit/
  asym/slew freeze record + points but not the array (batch contract).
- **Extreme parameters on two points:** `1e-6`/`1e9 per second` slew rates
  and `1e-4`/`63.999 Hz` corners stay finite; huge-rate slew passes the
  second sample through exactly, tiny-rate moves at most one `maxStep`.
- **Envelope preserved point for point** through every family; determinism
  pinned; stage refusals (Nyquist cutoff, negative slew rate) still fire
  `RANGE` on the minimal grid.

**Evidence (bundle fingerprint `9d15b244`, superseding `b94e1ea4`):**
`controlMinimalGrid` bundles finiteness flags, pass-through equality,
envelope flag and all four generator suffixes; two `verify.mjs` gates.

**Checks actually run:** `npm test` **640/640 pass** (was 639);
`verify.mjs` PASS.

Branch `baby/maths-001`, batch commit
`08c146e037a3554cb58b50e2ea010cb9be75bc0a` (remote SHA verified by
`studio_ship`).
